package app.speedplanner.station

import android.bluetooth.BluetoothDevice
import android.content.Context
import androidx.camera.core.Camera
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.ContextCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import org.json.JSONObject

/**
 * Steuerung der Kamera-Station: verbindet Zeitmessung (Bluetooth), Renn-Logik, Kamera,
 * Server und Upload-Warteschlange. Der Zustand ist für die Oberfläche beobachtbar (Compose).
 */
class StationController(private val context: Context, private val scope: CoroutineScope) :
    TimingConnection.Listener {

    val api = StationApi(context)
    val queue = UploadQueue(context)
    private val recorder = RaceRecorder()
    val timing = TimingConnection(context, this)
    private val prefs = context.getSharedPreferences("station", Context.MODE_PRIVATE)

    // --- Zustand für die Oberfläche ----------------------------------------------------
    var status by mutableStateOf<StationStatus?>(null)
    var statusOkAt by mutableLongStateOf(0L)
    var statusError by mutableStateOf<String?>(null)
    var timingStatus by mutableStateOf(TimingConnection.Status.GETRENNT)
    var timingName by mutableStateOf<String?>(null)
    var timingError by mutableStateOf<String?>(null)
    val foundDevices = mutableStateListOf<Pair<BluetoothDevice, String>>()
    var snapshot by mutableStateOf<RaceSnapshot?>(null)
    var cameraReady by mutableStateOf(false)
    var cameraError by mutableStateOf<String?>(null)
    var recordingSince by mutableStateOf<Long?>(null)
    var lastResult by mutableStateOf<RaceRecording?>(null)
    val notices = mutableStateListOf<String>()
    var queueItems by mutableStateOf(listOf<QueueItem>())
    var uploadingId by mutableStateOf<String?>(null)
    var uploadProgress by mutableFloatStateOf(0f)
    var now by mutableLongStateOf(System.currentTimeMillis())

    var stopAfterS by mutableIntStateOf(prefs.getInt("stopAfter", 15).coerceIn(3, 15))
        private set
    var simulation by mutableStateOf(prefs.getBoolean("simulation", false))
        private set
    /** 4:3 = ganzer Sensor (mehr Bild), sonst 16:9 */
    var fullSensor by mutableStateOf(prefs.getBoolean("fullSensor", true))
        private set

    /** Bahnen an/aus – ausgeschaltete Bahnen werden nicht zugeordnet */
    var laneA by mutableStateOf(prefs.getBoolean("laneA", true))
        private set
    var laneB by mutableStateOf(prefs.getBoolean("laneB", true))
        private set

    // Zoom (CameraX: unter 1× = Weitwinkel, wenn das Handy ihn hat)
    var zoom by mutableFloatStateOf(1f)
    var zoomMin by mutableFloatStateOf(1f)
    var zoomMax by mutableFloatStateOf(1f)
    var camera: Camera? = null
    var videoCapture: VideoCapture<Recorder>? = null

    val participants get() = (status?.athletes ?: 0) + (status?.groups ?: 0)
    val statusFresh get() = statusOkAt > 0 && now - statusOkAt < 120_000
    val timingReady get() = simulation || timingStatus == TimingConnection.Status.VERBUNDEN
    val unsupportedMode get() = snapshot?.let { it.mode != RaceMode.UNKNOWN && !it.mode.supported } == true
    val armed
        get() = statusFresh && status?.armed == true && participants > 0 && timingReady &&
            cameraReady && !unsupportedMode && status?.timingConflict != true
    val recording get() = recordingSince != null

    // --- Start -------------------------------------------------------------------------

    fun start() {
        recorder.setTimeoutMs(stopAfterS * 1000L)
        recorder.setLanes(laneA, laneB)
        queue.releaseStuck()
        refreshQueue()
        prefs.getString("timingAddress", null)?.let { if (!simulation) timing.connectAddress(it) }
        scope.launch {
            while (isActive) {
                now = System.currentTimeMillis()
                recorder.setArmed(armed)
                handle(recorder.tick(now))
                delay(100)
            }
        }
        scope.launch {
            while (isActive) {
                pollStatus()
                delay(8000)
            }
        }
        scope.launch {
            while (isActive) {
                uploadNext()
                delay(3000)
            }
        }
        scope.launch {
            while (isActive) {
                pollRemote()
                delay(1500)
            }
        }
    }

    // --- Fernsteuerung (verbundene Handys: Stopp, Zoom, Bahnen) ------------------------

    private suspend fun pollRemote() {
        // nur wenn jemand verbunden ist – sonst kann ohnehin niemand fernsteuern
        if (participants == 0) return
        val state = JSONObject()
            .put("recording", recording)
            .put("recordingSince", recordingSince ?: JSONObject.NULL)
            .put("armed", armed)
            .put("camera", cameraReady)
            .put(
                "timing",
                if (!timingReady) JSONObject.NULL else if (simulation) "Simulation" else (timingName ?: "Zeitmessung")
            )
            .put("zoom", if (camera != null && zoomMax > zoomMin) zoom.toDouble() else JSONObject.NULL)
            .put("zoomMin", zoomMin.toDouble())
            .put("zoomMax", zoomMax.toDouble())
            .put("lanes", JSONObject().put("a", laneA).put("b", laneB))
        val commands = try {
            api.poll(state)
        } catch (_: Exception) {
            return
        }
        for (c in commands) when (c.command) {
            "stop" -> if (recording) {
                stopNow()
                notify("Aufnahme per Fernsteuerung gestoppt.")
            }
            "zoom" -> c.value?.toFloatOrNull()?.let { if (it > 0f) setZoomRatio(it) }
            "lanes" -> c.value?.let {
                try {
                    val v = JSONObject(it)
                    updateLanes(v.optBoolean("a", true), v.optBoolean("b", true))
                } catch (_: Exception) {
                    // ungültig
                }
            }
        }
    }

    fun updateLanes(a: Boolean, b: Boolean) {
        if (!a && !b) return
        laneA = a
        laneB = b
        recorder.setLanes(a, b)
        prefs.edit().putBoolean("laneA", a).putBoolean("laneB", b).apply()
    }

    fun stopAll() {
        handle(recorder.stop(EndReason.INTERRUPTED))
        timing.disconnect()
    }

    private suspend fun pollStatus() {
        try {
            status = api.status(timing.info?.id, timing.info?.name)
            statusOkAt = System.currentTimeMillis()
            statusError = null
        } catch (e: ApiException) {
            statusError = e.message
        } catch (e: Exception) {
            statusError = e.message ?: "Server nicht erreichbar"
        }
    }

    fun notify(text: String) {
        notices.add(0, text)
        while (notices.size > 4) notices.removeAt(notices.size - 1)
        scope.launch {
            delay(20_000)
            notices.remove(text)
        }
    }

    // --- Einstellungen -----------------------------------------------------------------

    fun updateStopAfter(seconds: Int) {
        stopAfterS = seconds.coerceIn(3, 15)
        recorder.setTimeoutMs(stopAfterS * 1000L)
        prefs.edit().putInt("stopAfter", stopAfterS).apply()
    }

    fun updateSimulation(on: Boolean) {
        simulation = on
        prefs.edit().putBoolean("simulation", on).apply()
    }

    fun updateFullSensor(on: Boolean) {
        if (recording) return
        fullSensor = on
        prefs.edit().putBoolean("fullSensor", on).apply()
    }

    fun updateServer(url: String) {
        api.server = url
        status = null
        statusOkAt = 0
        scope.launch { pollStatus() }
    }

    fun setZoomRatio(value: Float) {
        val z = value.coerceIn(zoomMin, zoomMax)
        zoom = z
        camera?.cameraControl?.setZoomRatio(z)
        prefs.edit().putFloat("zoom", z).apply()
    }

    fun savedZoom() = prefs.getFloat("zoom", 1f)

    // --- Zeitmessung -------------------------------------------------------------------

    fun scan() {
        foundDevices.clear()
        timingError = null
        timing.startScan()
    }

    fun connectTo(device: BluetoothDevice) {
        prefs.edit().putString("timingAddress", device.address).apply()
        timing.connect(device)
    }

    fun disconnectTiming() {
        prefs.edit().remove("timingAddress").apply()
        timing.disconnect()
    }

    override fun onSnapshot(s: RaceSnapshot) {
        snapshot = s
        handle(recorder.onSnapshot(s, System.currentTimeMillis()))
    }

    override fun onStatus(status: TimingConnection.Status, name: String?, error: String?) {
        timingStatus = status
        timingName = timing.info?.name ?: name
        if (error != null) timingError = error
        if (status == TimingConnection.Status.VERBUNDEN) {
            timingError = null
            scope.launch { pollStatus() }
        }
    }

    override fun onDeviceFound(device: BluetoothDevice, name: String) {
        if (foundDevices.none { it.first.address == device.address }) foundDevices.add(device to name)
    }

    override fun onLost() {
        recorder.onDisconnect()
        snapshot = null
    }

    // --- Aufnahme ----------------------------------------------------------------------

    private class Active(val id: String, var recording: Recording?) {
        var discard: String? = null
        var result: RaceRecording? = null
        var finalized = false
        var failed: String? = null
        var stoppedAt = 0L
    }

    private val active = HashMap<String, Active>()

    private fun handle(cmds: List<RecorderCommand>) {
        for (c in cmds) when (c) {
            is RecorderCommand.Start -> startRecording(c.id, c.startedAt)
            is RecorderCommand.Stop -> stopRecording(c.recording)
        }
    }

    /** Von Hand stoppen (z. B. Sturz, den die Zeitmessung nicht meldet) */
    fun stopNow() = handle(recorder.stop(EndReason.MANUAL))

    private fun startRecording(id: String, startedAt: Long) {
        val vc = videoCapture
        if (vc == null) {
            handle(recorder.stop(EndReason.INTERRUPTED))
            return
        }
        uploadJob?.cancel() // Upload pausieren, damit die Aufnahme flüssig bleibt
        val a = Active(id, null)
        active[id] = a
        val file = queue.videoFile(id)
        try {
            a.recording = vc.output
                .prepareRecording(context, FileOutputOptions.Builder(file).build())
                .start(ContextCompat.getMainExecutor(context)) { event ->
                    if (event is VideoRecordEvent.Finalize) {
                        if (event.hasError() && !file.exists()) a.failed = "Aufnahme fehlgeschlagen (${event.error})."
                        a.finalized = true
                        finish(a)
                    }
                }
        } catch (e: Exception) {
            active.remove(id)
            notify("Aufnahme konnte nicht gestartet werden: ${e.message}")
            handle(recorder.stop(EndReason.INTERRUPTED))
            return
        }
        recordingSince = startedAt
        lastResult = null
        val mode = snapshot?.mode ?: RaceMode.UNKNOWN
        scope.launch {
            try {
                if (!api.begin(id, startedAt, mode)) {
                    a.discard = "Beim Start war niemand verbunden – Aufnahme verworfen."
                    handle(recorder.stop(EndReason.ABORTED))
                }
            } catch (_: Exception) {
                // offline: wird beim Upload nachgeholt (es zählt trotzdem die Startzeit)
            }
        }
    }

    private fun stopRecording(result: RaceRecording) {
        recordingSince = null
        val a = active[result.id] ?: return
        a.result = result
        a.stoppedAt = System.currentTimeMillis()
        a.recording?.stop()
        if (a.finalized) finish(a)
    }

    /** Erst wenn beides da ist: Ergebnis (Renn-Logik) und fertige Datei (Kamera) */
    private fun finish(a: Active) {
        val r = a.result ?: return
        if (!a.finalized) return
        active.remove(a.id)
        val file = queue.videoFile(a.id)
        fun drop(msg: String) {
            file.delete()
            notify(msg)
        }
        a.discard?.let { return drop(it) }
        lastResult = r
        a.failed?.let { return drop(it) }
        if (r.lanes.isEmpty()) return drop("Keine aktive Bahn im Rennen – Aufnahme verworfen.")
        val hasData = r.lanes.any { it.timeMs != null || it.reactionMs != null }
        if (!hasData && a.stoppedAt - r.startedAt < 2000)
            return drop("Sehr kurze Aufnahme ohne Ergebnis – nicht gespeichert.")
        if (!file.exists() || file.length() == 0L) return drop("Die Aufnahme ist leer – bitte Kamera prüfen.")
        queue.add(r)
        refreshQueue()
    }

    // --- Uploads -----------------------------------------------------------------------

    private var uploadJob: Job? = null

    fun refreshQueue() {
        queueItems = queue.list()
    }

    private fun uploadNext() {
        if (uploadJob?.isActive == true || recording) return
        val next = queue.list().firstOrNull { it.state == "wartet" && it.nextAttemptAt <= System.currentTimeMillis() }
            ?: return
        uploadJob = scope.launch {
            uploadingId = next.id
            uploadProgress = 0f
            try {
                uploadItem(context, api, queue, next) { uploadProgress = it }
            } finally {
                uploadingId = null
                refreshQueue()
            }
        }
    }

    fun retry(item: QueueItem) {
        queue.write(item.copy(state = "wartet", nextAttemptAt = 0, error = null))
        refreshQueue()
    }

    fun delete(item: QueueItem) {
        queue.remove(item.id)
        refreshQueue()
    }

    // --- Simulation (Test ohne Zeitmessung) --------------------------------------------

    private var simStart = 0L
    private fun simLane(state: String, climb: Long = 0, reaction: Long = 0, extra: String = "training_classic") =
        LaneSnapshot(state, reaction, climb, extra, false)

    fun sim(kind: String) {
        val t = System.currentTimeMillis() - simStart
        fun send(state: String, lanes: List<LaneSnapshot>, time: Long) =
            onSnapshot(RaceSnapshot(state, lanes, time, modeOf(lanes)))
        when (kind) {
            "start" -> {
                simStart = System.currentTimeMillis()
                send("STARTING", listOf(simLane("READY_FOOT_DOWN"), simLane("READY_FOOT_DOWN")), 0)
            }
            "run" -> send("RUNNING", listOf(simLane("RUNNING", 0, 3180), simLane("RUNNING", 0, 3210)), t)
            "finish" -> send(
                "FINISHED", listOf(simLane("FINISHED", 6123, 3180), simLane("FINISHED", 7001, 3210)), t
            )
            "falsestart" -> send("FINISHED", listOf(simLane("FALSE_START", 0, 2950), simLane("WILDCARD")), t)
            else -> send("IDLE", listOf(simLane("IDLE"), simLane("IDLE")), 0)
        }
    }
}
