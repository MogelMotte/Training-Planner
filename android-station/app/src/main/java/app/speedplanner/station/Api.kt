package app.speedplanner.station

import android.content.Context
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.concurrent.TimeUnit

/** Fehler der Station-API; status 0 = keine Verbindung */
class ApiException(message: String, val status: Int) : Exception(message) {
    /** Später nochmal versuchen lohnt sich (Netz, Server ausgelastet) */
    val retryable get() = status == 0 || status == 429 || status >= 500
}

data class StationIdentity(val id: String, val secret: String)

data class StationStatus(
    val athletes: Int,
    val groups: Int,
    val armed: Boolean,
    val timingConflict: Boolean,
    val joinToken: String
)

/**
 * Zugriff auf die Station-Schnittstellen der Speed-Planner-Web-App (/api/station/…).
 * Die App braucht kein Benutzerkonto: Sie meldet sich als Station an (ID + geheimer Schlüssel).
 */
class StationApi(private val context: Context) {
    private val prefs = context.getSharedPreferences("station", Context.MODE_PRIVATE)
    private val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(120, TimeUnit.SECONDS)
        .writeTimeout(120, TimeUnit.SECONDS)
        .build()

    var server: String
        get() = (prefs.getString("server", null) ?: BuildConfig.DEFAULT_SERVER).trimEnd('/')
        set(value) {
            prefs.edit().putString("server", value.trim().trimEnd('/')).apply()
            // neue Adresse → neue Identität (die alte gehört zum alten Server)
            forgetIdentity()
        }

    private var identity: StationIdentity? = loadIdentity()

    private fun loadIdentity(): StationIdentity? {
        val id = prefs.getString("id", null) ?: return null
        val secret = prefs.getString("secret", null) ?: return null
        return StationIdentity(id, secret)
    }

    fun forgetIdentity() {
        prefs.edit().remove("id").remove("secret").apply()
        identity = null
    }

    private suspend fun ensureIdentity(): StationIdentity {
        identity?.let { return it }
        val body = call("POST", "/api/station/registrieren", json = JSONObject(), auth = false)
        val id = StationIdentity(body.getString("id"), body.getString("secret"))
        prefs.edit().putString("id", id.id).putString("secret", id.secret).apply()
        identity = id
        return id
    }

    private val jsonType = "application/json".toMediaType()

    /** HTTP-Aufruf; liefert das JSON-Ergebnis oder wirft ApiException */
    private suspend fun call(
        method: String,
        path: String,
        json: JSONObject? = null,
        body: RequestBody? = null,
        auth: Boolean = true
    ): JSONObject = withContext(Dispatchers.IO) {
        val builder = Request.Builder()
            .url(server + path)
            // Die Web-App erlaubt Schreibzugriffe nur von der eigenen Adresse (Schutz vor fremden Seiten)
            .header("Origin", server)
        if (auth) {
            val id = identity ?: throw ApiException("Station nicht angemeldet.", 401)
            builder.header("x-station", "${id.id}:${id.secret}")
        }
        val requestBody = body ?: json?.toString()?.toRequestBody(jsonType)
        builder.method(method, requestBody ?: if (method == "GET") null else ByteArray(0).toRequestBody())
        val response = try {
            http.newCall(builder.build()).execute()
        } catch (e: IOException) {
            throw ApiException("Keine Internetverbindung.", 0)
        }
        response.use { res ->
            val text = res.body?.string() ?: ""
            val obj = try {
                if (text.isBlank()) JSONObject() else JSONObject(text)
            } catch (e: Exception) {
                JSONObject()
            }
            if (!res.isSuccessful) {
                throw ApiException(obj.optString("message").ifBlank { "Fehler ${res.code}" }, res.code)
            }
            obj
        }
    }

    /** Aufruf mit Station-Identität; bei unbekannter Station einmal neu anmelden */
    private suspend fun authed(
        method: String,
        path: String,
        json: JSONObject? = null,
        body: RequestBody? = null
    ): JSONObject {
        ensureIdentity()
        return try {
            call(method, path, json, body)
        } catch (e: ApiException) {
            if (e.status != 401) throw e
            forgetIdentity()
            ensureIdentity()
            call(method, path, json, body)
        }
    }

    suspend fun status(timingId: String?, timingName: String?): StationStatus {
        val res = authed(
            "POST", "/api/station/status",
            JSONObject().put("timingId", timingId ?: JSONObject.NULL).put("timingName", timingName ?: JSONObject.NULL)
        )
        val p = res.optJSONObject("participants")
        return StationStatus(
            athletes = p?.optInt("athletes") ?: 0,
            groups = p?.optInt("groups") ?: 0,
            armed = res.optBoolean("armed"),
            timingConflict = res.optBoolean("timingConflict"),
            joinToken = res.optString("joinToken")
        )
    }

    data class RemoteCommand(val command: String, val value: String?)

    /** Zustand für die Fernsteuerung melden und offene Befehle abholen */
    suspend fun poll(state: JSONObject): List<RemoteCommand> {
        val res = authed("POST", "/api/station/befehle", JSONObject().put("state", state))
        val arr = res.optJSONArray("commands") ?: return emptyList()
        return (0 until arr.length()).map {
            val c = arr.getJSONObject(it)
            RemoteCommand(c.optString("command"), if (c.isNull("value")) null else c.optString("value"))
        }
    }

    fun joinUrl(token: String) = "$server/station/beitreten?code=${java.net.URLEncoder.encode(token, "UTF-8")}"

    /** Rennen hat begonnen: Zugriff zum Startzeitpunkt festhalten. false = niemand verbunden. */
    suspend fun begin(id: String, startedAt: Long, mode: RaceMode): Boolean {
        val res = authed(
            "POST", "/api/station/aufnahmen/start",
            JSONObject().put("id", id).put("startedAt", startedAt).put("mode", mode.apiName)
        )
        return res.optBoolean("accepted", true)
    }

    data class InitResult(val done: Boolean, val discarded: Boolean, val reason: String?, val partSize: Long)

    suspend fun initUpload(r: RaceRecording, size: Long, width: Int, height: Int, fps: Double): InitResult {
        val lanes = JSONArray()
        for (l in r.lanes) {
            lanes.put(
                JSONObject()
                    .put("lane", l.lane)
                    .put("state", l.state)
                    .put("status", l.status)
                    .put("timeMs", l.timeMs ?: JSONObject.NULL)
                    .put("reactionMs", l.reactionMs ?: JSONObject.NULL)
                    .put("note", l.note ?: JSONObject.NULL)
                    .put("uncertain", l.uncertain)
            )
        }
        val res = authed(
            "POST", "/api/station/aufnahmen",
            JSONObject()
                .put("id", r.id)
                .put("startedAt", r.startedAt)
                .put("mode", r.mode.apiName)
                .put("endReason", r.endReason.apiName)
                .put("raceState", r.raceState)
                .put("lanes", lanes)
                .put("sizeBytes", size)
                .put("width", width)
                .put("height", height)
                .put("fps", fps)
        )
        return InitResult(
            done = res.optBoolean("done"),
            discarded = res.optBoolean("discarded"),
            reason = if (res.has("reason")) res.optString("reason") else null,
            partSize = res.optLong("partSize", 20L * 1024 * 1024)
        )
    }

    suspend fun uploadThumb(id: String, jpeg: ByteArray) {
        authed("PUT", "/api/station/aufnahmen/$id/vorschau", body = jpeg.toRequestBody("image/jpeg".toMediaType()))
    }

    suspend fun uploadPart(id: String, n: Int, data: ByteArray) {
        authed(
            "PUT", "/api/station/aufnahmen/$id/teil/$n",
            body = data.toRequestBody("application/octet-stream".toMediaType())
        )
    }

    suspend fun complete(id: String) {
        authed("POST", "/api/station/aufnahmen/$id/fertig")
    }
}

/** Aufnahme ↔ JSON (für die lokale Warteschlange) */
fun RaceRecording.toJson(): JSONObject {
    val lanes = JSONArray()
    for (l in this.lanes) lanes.put(
        JSONObject()
            .put("lane", l.lane).put("state", l.state).put("status", l.status)
            .put("timeMs", l.timeMs ?: JSONObject.NULL)
            .put("reactionMs", l.reactionMs ?: JSONObject.NULL)
            .put("note", l.note ?: JSONObject.NULL)
            .put("uncertain", l.uncertain)
    )
    return JSONObject()
        .put("id", id).put("startedAt", startedAt).put("mode", mode.name)
        .put("endReason", endReason.name).put("raceState", raceState).put("lanes", lanes)
}

fun raceRecordingFromJson(o: JSONObject): RaceRecording {
    val lanes = ArrayList<LaneResult>()
    val arr = o.getJSONArray("lanes")
    for (i in 0 until arr.length()) {
        val l = arr.getJSONObject(i)
        lanes.add(
            LaneResult(
                lane = l.getInt("lane"),
                state = l.getString("state"),
                status = l.getString("status"),
                timeMs = if (l.isNull("timeMs")) null else l.getLong("timeMs"),
                reactionMs = if (l.isNull("reactionMs")) null else l.getLong("reactionMs"),
                note = if (l.isNull("note")) null else l.getString("note"),
                uncertain = l.optBoolean("uncertain")
            )
        )
    }
    return RaceRecording(
        id = o.getString("id"),
        startedAt = o.getLong("startedAt"),
        mode = RaceMode.valueOf(o.getString("mode")),
        endReason = EndReason.valueOf(o.getString("endReason")),
        lanes = lanes,
        raceState = o.getString("raceState")
    )
}
