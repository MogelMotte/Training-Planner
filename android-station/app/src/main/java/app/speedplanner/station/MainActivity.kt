package app.speedplanner.station

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.os.Build
import android.os.Bundle
import android.view.MotionEvent
import android.view.ScaleGestureDetector
import android.view.Surface
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.AspectRatio
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FallbackStrategy
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.VideoCapture
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.lifecycleScope
import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

private val Accent = Color(0xFFFF6B1A)
private val Bg = Color(0xFF0B0D10)
private val Surface1 = Color(0xFF15181D)
private val Surface2 = Color(0xFF1E2228)
private val Muted = Color(0xFF9AA3AE)
private val Ok = Color(0xFF22C55E)
private val Warn = Color(0xFFF59E0B)
private val Danger = Color(0xFFEF4444)
private val Rec = Color(0xFFDC2626)

class MainActivity : ComponentActivity() {
    private lateinit var station: StationController
    private var permissionsGranted by mutableStateOf(false)

    private val askPermissions =
        registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
            permissionsGranted = hasPermissions()
        }

    private fun neededPermissions(): Array<String> {
        val list = mutableListOf(Manifest.permission.CAMERA)
        if (Build.VERSION.SDK_INT >= 31) {
            list += Manifest.permission.BLUETOOTH_SCAN
            list += Manifest.permission.BLUETOOTH_CONNECT
        } else list += Manifest.permission.ACCESS_FINE_LOCATION
        return list.toTypedArray()
    }

    private fun hasPermissions() = neededPermissions().all {
        ContextCompat.checkSelfPermission(this, it) == PackageManager.PERMISSION_GRANTED
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Bildschirm bleibt an, solange die Station läuft
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        station = StationController(applicationContext, lifecycleScope)
        permissionsGranted = hasPermissions()
        if (!permissionsGranted) askPermissions.launch(neededPermissions())
        station.start()
        setContent {
            MaterialTheme(
                colorScheme = darkColorScheme(
                    primary = Accent,
                    onPrimary = Color.Black,
                    background = Bg,
                    surface = Surface1,
                    onSurface = Color.White,
                    onBackground = Color.White
                )
            ) {
                // Grundfarbe für alle Texte: weiß auf dunklem Hintergrund
                androidx.compose.material3.Surface(color = Bg, contentColor = Color.White) {
                    StationScreen(station, permissionsGranted) { askPermissions.launch(neededPermissions()) }
                }
            }
        }
    }

    override fun onDestroy() {
        if (isFinishing) station.stopAll()
        super.onDestroy()
    }
}

// ---------------------------------------------------------------------------------------
// Kamera
// ---------------------------------------------------------------------------------------

@SuppressLint("ClickableViewAccessibility")
@Composable
private fun CameraPreview(station: StationController, modifier: Modifier) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val view = LocalView.current
    val configuration = LocalConfiguration.current
    val previewView = remember {
        PreviewView(context).apply {
            scaleType = PreviewView.ScaleType.FIT_CENTER
            implementationMode = PreviewView.ImplementationMode.COMPATIBLE
        }
    }
    var preview by remember { mutableStateOf<Preview?>(null) }

    DisposableEffect(lifecycleOwner) {
        val future = ProcessCameraProvider.getInstance(context)
        var provider: ProcessCameraProvider? = null
        future.addListener({
            try {
                val p = future.get()
                provider = p
                // Immer 16:9 in echtem Full HD (1920×1080): genau das, was der Server annimmt –
                // kein Umrechnen auf dem Handy, also volle Schärfe und schneller Upload.
                // (4:3 lieferte beim Pixel 1920×1440, das musste umgerechnet werden und wurde unscharf.)
                val ratio = AspectRatio.RATIO_16_9
                @Suppress("DEPRECATION")
                val pv = Preview.Builder().setTargetAspectRatio(ratio).build()
                pv.setSurfaceProvider(previewView.surfaceProvider)
                // H.264-MP4 mit hoher Bitrate – scharf genug zum Hineinzoomen in der Analyse
                val recorder = Recorder.Builder()
                    .setQualitySelector(QualitySelector.from(Quality.FHD, FallbackStrategy.lowerQualityThan(Quality.FHD)))
                    .setTargetVideoEncodingBitRate(16_000_000)
                    .setAspectRatio(ratio)
                    .build()
                val vc = VideoCapture.withOutput(recorder)
                p.unbindAll()
                val cam = p.bindToLifecycle(lifecycleOwner, CameraSelector.DEFAULT_BACK_CAMERA, pv, vc)
                preview = pv
                station.camera = cam
                station.videoCapture = vc
                station.cameraReady = true
                station.cameraError = null
                cam.cameraInfo.zoomState.observe(lifecycleOwner) { z ->
                    station.zoom = z.zoomRatio
                    station.zoomMin = z.minZoomRatio
                    station.zoomMax = z.maxZoomRatio
                }
                val z = cam.cameraInfo.zoomState.value
                if (z != null) cam.cameraControl.setZoomRatio(station.savedZoom().coerceIn(z.minZoomRatio, z.maxZoomRatio))
            } catch (e: Exception) {
                station.cameraReady = false
                station.cameraError = "Kamera konnte nicht gestartet werden: ${e.message}"
            }
        }, ContextCompat.getMainExecutor(context))
        onDispose {
            station.cameraReady = false
            station.videoCapture = null
            station.camera = null
            provider?.unbindAll()
        }
    }

    // Handy gedreht: Aufnahme in der neuen Lage
    LaunchedEffect(configuration.orientation, preview) {
        val rotation = view.display?.rotation ?: Surface.ROTATION_0
        preview?.targetRotation = rotation
        station.videoCapture?.targetRotation = rotation
    }

    Box(modifier.clip(RoundedCornerShape(16.dp)).background(Color.Black)) {
        AndroidView(
            factory = {
                val detector = ScaleGestureDetector(it, object : ScaleGestureDetector.SimpleOnScaleGestureListener() {
                    override fun onScale(d: ScaleGestureDetector): Boolean {
                        station.setZoomRatio(station.zoom * d.scaleFactor)
                        return true
                    }
                })
                previewView.setOnTouchListener { _, e: MotionEvent ->
                    detector.onTouchEvent(e)
                    true
                }
                previewView
            },
            modifier = Modifier.fillMaxSize()
        )
        // Status oben links
        Text(
            when {
                station.recording -> "● Aufnahme"
                station.armed -> "Bereit – startet automatisch"
                else -> "Nicht bereit"
            },
            color = if (station.armed && !station.recording) Color.Black else Color.White,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier
                .padding(10.dp)
                .clip(RoundedCornerShape(50))
                .background(if (station.recording) Rec else if (station.armed) Ok else Color(0x99000000))
                .padding(horizontal = 10.dp, vertical = 4.dp)
        )
        // Zoom: aktuelle Stufe + Schnellwahl (z. B. 0,7× · 1× · 2×)
        Row(
            Modifier.align(Alignment.BottomCenter).padding(bottom = if (station.recording) 72.dp else 12.dp)
                .clip(RoundedCornerShape(50)).background(Color(0x8C000000)).padding(4.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            val stops = buildList {
                if (station.zoomMin < 0.95f) add(station.zoomMin)
                add(1f)
                if (station.zoomMax >= 2f) add(2f)
            }
            for (z in stops) {
                val active = kotlin.math.abs(station.zoom - z) < 0.05f
                Text(
                    fmtZoom(z),
                    color = if (active) Color.Black else Color.White,
                    fontWeight = FontWeight.Bold,
                    fontSize = 13.sp,
                    modifier = Modifier
                        .clip(CircleShape)
                        .background(if (active) Color.White else Color.Transparent)
                        .clickable { station.setZoomRatio(z) }
                        .padding(horizontal = 10.dp, vertical = 6.dp)
                )
            }
            if (stops.none { kotlin.math.abs(station.zoom - it) < 0.05f })
                Text(
                    fmtZoom(station.zoom), color = Accent, fontWeight = FontWeight.Bold, fontSize = 13.sp,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                )
        }
        if (station.recording) {
            Button(
                onClick = { station.stopNow() },
                colors = ButtonDefaults.buttonColors(containerColor = Rec, contentColor = Color.White),
                modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 14.dp)
            ) { Text("■  Aufnahme stoppen", fontWeight = FontWeight.Black, fontSize = 16.sp) }
        }
        if (!station.cameraReady) {
            Text(
                station.cameraError ?: "Kamera wird gestartet …",
                color = Color.White, modifier = Modifier.align(Alignment.Center).padding(24.dp)
            )
        }
    }
}

private fun fmtZoom(z: Float) = String.format(Locale.GERMAN, "%.1f×", z)

private fun qrBitmap(text: String, size: Int = 480): ImageBitmap {
    val m = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, size, size, mapOf(EncodeHintType.MARGIN to 1))
    val pixels = IntArray(size * size) { i ->
        if (m.get(i % size, i / size)) android.graphics.Color.BLACK else android.graphics.Color.WHITE
    }
    val bmp = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    bmp.setPixels(pixels, 0, size, 0, 0, size, size)
    return bmp.asImageBitmap()
}

// ---------------------------------------------------------------------------------------
// Bildschirm
// ---------------------------------------------------------------------------------------

@Composable
private fun StationScreen(station: StationController, permissions: Boolean, askPermissions: () -> Unit) {
    Column(Modifier.fillMaxSize().background(Bg)) {
        if (station.recording) RecordingBanner(station)
        if (!permissions) {
            Column(Modifier.padding(24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Kamera und Bluetooth erlauben", fontWeight = FontWeight.Bold, fontSize = 20.sp)
                Text(
                    "Die Station braucht die Kamera zum Filmen und Bluetooth, um die Zeitmessung zu beobachten.",
                    color = Muted
                )
                Button(onClick = askPermissions) { Text("Erlauben") }
            }
            return@Column
        }
        BoxWithConstraints(Modifier.fillMaxSize()) {
            if (maxWidth > maxHeight) {
                // quer: Vorschau links, Bedienung rechts
                Row(Modifier.fillMaxSize().padding(8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    CameraPreview(station, Modifier.weight(0.62f).fillMaxHeight())
                    Panel(station, Modifier.weight(0.38f).fillMaxHeight())
                }
            } else {
                // hochkant: Vorschau oben, Bedienung darunter (scrollbar)
                Column(Modifier.fillMaxSize().padding(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    CameraPreview(station, Modifier.fillMaxWidth().weight(0.58f))
                    Panel(station, Modifier.fillMaxWidth().weight(0.42f))
                }
            }
        }
    }
}

@Composable
private fun RecordingBanner(station: StationController) {
    val since = station.recordingSince ?: return
    val ms = maxOf(0L, station.now - since)
    Row(
        Modifier.fillMaxWidth().background(Rec).padding(vertical = 8.dp, horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.Center
    ) {
        Text(
            "AUFNAHME  %02d:%02d".format(ms / 60000, (ms / 1000) % 60),
            color = Color.White, fontWeight = FontWeight.Black, fontSize = 22.sp, fontFamily = FontFamily.Monospace
        )
        Spacer(Modifier.width(12.dp))
        Button(
            onClick = { station.stopNow() },
            colors = ButtonDefaults.buttonColors(containerColor = Color.White, contentColor = Rec)
        ) { Text("■ Stopp", fontWeight = FontWeight.Bold) }
    }
}

@Composable
private fun Card(content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(Surface1).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
        content = content
    )
}

@Composable
private fun Panel(station: StationController, modifier: Modifier) {
    Column(
        modifier.verticalScroll(rememberScrollState()),
        verticalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        for (n in station.notices) {
            Text(
                n, color = Warn, fontSize = 13.sp,
                modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                    .background(Color(0x22F59E0B)).padding(10.dp)
            )
        }
        JoinCard(station)
        ChecklistCard(station)
        station.lastResult?.let { LastResultCard(it) }
        TimingCard(station)
        SettingsCard(station)
        UploadsCard(station)
        if (station.simulation) SimulationCard(station)
        Text(
            "Aufgenommen wird nur, wenn jemand verbunden ist. Jedes Video zeigt beide Bahnen und ist 3 Tage " +
                "für die beim Start verbundenen Personen und ihre Coaches sichtbar.",
            color = Muted, fontSize = 11.sp, modifier = Modifier.padding(4.dp)
        )
    }
}

@Composable
private fun JoinCard(station: StationController) {
    Card {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("Verbinden", fontWeight = FontWeight.Bold)
            Text("${station.status?.athletes ?: 0} einzeln · ${station.status?.groups ?: 0} Tr.", color = Muted, fontSize = 13.sp)
        }
        val token = station.status?.joinToken
        if (!token.isNullOrBlank()) {
            val url = station.api.joinUrl(token)
            val qr = remember(url) { qrBitmap(url) }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Image(qr, contentDescription = "QR-Code zum Verbinden", modifier = Modifier.size(150.dp).clip(RoundedCornerShape(10.dp)))
                Text(
                    "Eine Person scannt und wählt „Alle im Training“ – dann bekommen alle Teilnehmenden " +
                        "die Videos. Der Code wechselt alle paar Minuten.",
                    color = Muted, fontSize = 12.sp
                )
            }
        } else {
            Text(station.statusError ?: "Code wird geladen …", color = Muted, fontSize = 13.sp)
        }
    }
}

@Composable
private fun Check(ok: Boolean, text: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(Modifier.size(10.dp).clip(CircleShape).background(if (ok) Ok else Warn))
        Text(text, fontSize = 13.sp)
    }
}

@Composable
private fun ChecklistCard(station: StationController) {
    Card {
        val s = station.status
        Check(
            station.statusFresh && station.participants > 0,
            if (station.participants > 0) "${s?.athletes ?: 0} einzeln · ${s?.groups ?: 0} Training(s) (alle) verbunden"
            else "Niemand verbunden – QR-Code scannen"
        )
        Check(
            station.timingReady && s?.timingConflict != true && !station.unsupportedMode,
            when {
                s?.timingConflict == true -> "Diese Zeitmessung nutzt schon eine andere Station"
                station.unsupportedMode -> "Modus nicht unterstützt: ${station.snapshot?.mode?.label}"
                station.simulation -> "Testmodus (ohne Zeitmessung)"
                station.timingStatus == TimingConnection.Status.VERBUNDEN ->
                    "Zeitmessung verbunden${station.timingName?.let { " ($it)" } ?: ""}"
                station.timingStatus == TimingConnection.Status.GETRENNT -> "Zeitmessung nicht verbunden"
                else -> "Verbinde mit Zeitmessung …"
            }
        )
        Check(station.cameraReady, if (station.cameraReady) "Kamera bereit · Zoom ${fmtZoom(station.zoomMin)}–${fmtZoom(station.zoomMax)}" else (station.cameraError ?: "Kamera nicht bereit"))
        Check(station.statusFresh, if (station.statusFresh) "Server erreichbar" else (station.statusError ?: "Verbinde mit Server …"))
        station.snapshot?.let { Text("Rennen: ${it.state} · ${it.mode.label}", color = Muted, fontSize = 11.sp) }
    }
}

@Composable
private fun LastResultCard(r: RaceRecording) {
    Card {
        Text("Letztes Rennen", color = Muted, fontSize = 12.sp)
        Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            for (l in r.lanes) {
                Column {
                    Text(laneName(l.lane), fontWeight = FontWeight.Black, fontSize = 20.sp)
                    Text(resultLabel(l), fontWeight = FontWeight.ExtraBold, fontSize = 20.sp, fontFamily = FontFamily.Monospace)
                    l.reactionMs?.let { Text("RT ${fmtMs(it)}", color = Muted, fontSize = 12.sp) }
                }
            }
        }
    }
}

private fun fmtMs(ms: Long): String {
    val sign = if (ms < 0) "-" else ""
    val a = kotlin.math.abs(ms)
    return "$sign${a / 1000}.${(a % 1000).toString().padStart(3, '0')}"
}

private fun resultLabel(l: LaneResult) = when (l.status) {
    "valid" -> l.timeMs?.let { fmtMs(it) } ?: "–"
    "fall" -> "Fall"
    "false_start" -> "Fehlstart"
    else -> "Ohne Ergebnis"
}

@Composable
private fun TimingCard(station: StationController) {
    Card {
        Text("Zeitmessung (ScStw)", fontWeight = FontWeight.Bold)
        Text(
            "Die Station hört per Bluetooth mit, wann ein Lauf startet und endet – so filmt sie jeden Lauf " +
                "automatisch und übernimmt Zeit und Reaktionszeit.",
            color = Muted, fontSize = 12.sp
        )
        when {
            station.simulation -> Text("Testmodus aktiv – keine Zeitmessung nötig.", fontSize = 13.sp)
            !station.timing.available -> Text("Dieses Gerät hat kein Bluetooth.", color = Danger)
            !station.timing.enabled -> Text("Bitte Bluetooth am Handy einschalten.", color = Warn)
            station.timingStatus == TimingConnection.Status.VERBUNDEN -> {
                Text("✓ Verbunden mit „${station.timingName ?: "Zeitmessung"}“", color = Ok, fontWeight = FontWeight.Bold)
                OutlinedButton(
                    onClick = { station.disconnectTiming() },
                    enabled = !station.recording,
                    modifier = Modifier.fillMaxWidth()
                ) { Text("Trennen") }
            }
            station.timingStatus == TimingConnection.Status.VERBINDE ||
                station.timingStatus == TimingConnection.Status.NEU_VERBINDEN -> {
                Text("Verbinde mit „${station.timingName ?: "Zeitmessung"}“ …", color = Warn)
                OutlinedButton(onClick = { station.disconnectTiming() }, modifier = Modifier.fillMaxWidth()) {
                    Text("Abbrechen")
                }
            }
            else -> {
                Text(
                    "1. Zeitmessung einschalten.  2. Auf „Zeitmessung suchen“ tippen.  3. Die gefundene Anlage antippen.",
                    fontSize = 13.sp
                )
                Button(onClick = { station.scan() }, modifier = Modifier.fillMaxWidth()) {
                    Text(if (station.timingStatus == TimingConnection.Status.SUCHE) "Suche läuft …" else "Zeitmessung suchen")
                }
                for ((device, name) in station.foundDevices) {
                    OutlinedButton(onClick = { station.connectTo(device) }, modifier = Modifier.fillMaxWidth()) {
                        Text("„$name“ verbinden")
                    }
                }
                if (station.timingStatus != TimingConnection.Status.SUCHE && station.foundDevices.isEmpty())
                    Text("Noch keine Zeitmessung gefunden.", color = Muted, fontSize = 12.sp)
            }
        }
        station.timingError?.let { Text(it, color = Danger, fontSize = 12.sp) }
        Text(
            "Die Station liest nur mit – sie steuert die Zeitmessung nicht und ändert keine Einstellungen.",
            color = Muted, fontSize = 11.sp
        )
    }
}

@Composable
private fun SettingsCard(station: StationController) {
    Card {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
            Text("Automatisch stoppen", color = Muted, fontSize = 13.sp)
            Text("nach ${station.stopAfterS} s", fontWeight = FontWeight.Bold, fontFamily = FontFamily.Monospace)
        }
        Slider(
            value = station.stopAfterS.toFloat(),
            onValueChange = { station.updateStopAfter(it.toInt()) },
            valueRange = 3f..15f,
            steps = 11
        )
        Text(
            "Kletterzeit ab dem Startsignal. Wer dann noch klettert, wird als Sturz gewertet.",
            color = Muted, fontSize = 11.sp
        )
        Text("Bahnen filmen", color = Muted, fontSize = 13.sp)
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            for ((name, on) in listOf("A" to station.laneA, "B" to station.laneB)) {
                val toggle = {
                    if (name == "A") station.updateLanes(!station.laneA, station.laneB)
                    else station.updateLanes(station.laneA, !station.laneB)
                }
                if (on) {
                    Button(onClick = toggle, modifier = Modifier.weight(1f)) {
                        Text("Bahn $name · an", color = Color.White, fontWeight = FontWeight.Bold)
                    }
                } else {
                    OutlinedButton(onClick = toggle, modifier = Modifier.weight(1f)) {
                        Text("Bahn $name · aus", color = Muted)
                    }
                }
            }
        }
        Text(
            "Nur eine Bahn belegt? Die andere ausschalten – sie wird nicht zugeordnet und die Aufnahme stoppt, " +
                "sobald die aktive Bahn fertig ist. Geht auch vom Handy aus (Auto-Record → Kamera fernsteuern).",
            color = Muted, fontSize = 11.sp
        )
        Text(
            "Aufnahme in Full HD (1920×1080). Mehr Bild: auf 0,7× zoomen (Weitwinkel) – mit zwei Fingern " +
                "im Bild oder unten auf die Zoomstufe tippen.",
            color = Muted, fontSize = 11.sp
        )

        var showMore by remember { mutableStateOf(false) }
        TextButton(onClick = { showMore = !showMore }) { Text(if (showMore) "Weniger" else "Weitere Einstellungen") }
        if (showMore) {
            var url by remember { mutableStateOf(station.api.server) }
            OutlinedTextField(
                value = url, onValueChange = { url = it }, singleLine = true,
                label = { Text("Server-Adresse") }, modifier = Modifier.fillMaxWidth()
            )
            OutlinedButton(onClick = { station.updateServer(url) }, enabled = url != station.api.server) {
                Text("Adresse speichern")
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Switch(checked = station.simulation, onCheckedChange = { station.updateSimulation(it) })
                Text("Testmodus (ohne Zeitmessung)", fontSize = 13.sp)
            }
            Text("Version ${BuildConfig.VERSION_NAME}", color = Muted, fontSize = 11.sp)
        }
    }
}

@Composable
private fun UploadsCard(station: StationController) {
    Card {
        Text("Uploads${if (station.queueItems.isNotEmpty()) " (${station.queueItems.size})" else ""}", fontWeight = FontWeight.Bold)
        if (station.queueItems.isEmpty()) Text("Alles hochgeladen.", color = Muted, fontSize = 13.sp)
        val clock = remember { SimpleDateFormat("HH:mm:ss", Locale.GERMAN) }
        for (q in station.queueItems) {
            Column(
                Modifier.fillMaxWidth().clip(RoundedCornerShape(10.dp)).background(Surface2).padding(10.dp),
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    Text(clock.format(Date(q.recording.startedAt)), fontWeight = FontWeight.Bold, fontSize = 13.sp)
                    Text(
                        when {
                            station.uploadingId == q.id && station.uploadProgress < 0f -> "Wird verkleinert …"
                            station.uploadingId == q.id -> "Hochladen ${(station.uploadProgress * 100).toInt()} %"
                            q.state == "fehler" -> "Fehler"
                            q.state == "verworfen" -> "Verworfen"
                            station.recording -> "Wartet (nach dem Rennen)"
                            q.error != null -> "Neuer Versuch gleich"
                            else -> "Wartet"
                        },
                        color = if (q.state == "fehler") Danger else Muted, fontSize = 13.sp
                    )
                }
                q.error?.let { Text(it, color = Muted, fontSize = 12.sp) }
                if (q.state == "fehler" || q.state == "verworfen" || q.error != null) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (q.state != "verworfen") TextButton(onClick = { station.retry(q) }) { Text("Nochmal") }
                        TextButton(onClick = { station.delete(q) }) {
                            Text(if (q.state == "verworfen") "Ausblenden" else "Löschen", color = Danger)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SimulationCard(station: StationController) {
    Card {
        Text("Testmodus", fontWeight = FontWeight.Bold)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            OutlinedButton(onClick = { station.sim("start") }) { Text("Start") }
            OutlinedButton(onClick = { station.sim("run") }) { Text("Läuft") }
            OutlinedButton(onClick = { station.sim("finish") }) { Text("Ziel") }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            OutlinedButton(onClick = { station.sim("falsestart") }) { Text("Fehlstart") }
            OutlinedButton(onClick = { station.sim("reset") }) { Text("Abbruch") }
        }
        Spacer(Modifier.height(2.dp))
    }
}
