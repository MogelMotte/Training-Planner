package app.speedplanner.station

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Matrix
import android.media.MediaMetadataRetriever
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.RandomAccessFile

/**
 * Lokale Warteschlange: jede Aufnahme liegt als MP4 + JSON im App-Speicher, bis sie hochgeladen
 * ist – auch über Neustart und Netzausfall hinweg. Nichts wird stillschweigend verworfen.
 */
data class QueueItem(
    val recording: RaceRecording,
    val file: File,
    /** wartet | laedt | fehler | verworfen */
    val state: String,
    val attempts: Int,
    val nextAttemptAt: Long,
    val error: String?
) {
    val id get() = recording.id
}

class UploadQueue(context: Context) {
    val dir = File(context.filesDir, "aufnahmen").apply { mkdirs() }

    fun videoFile(id: String) = File(dir, "$id.mp4")
    private fun metaFile(id: String) = File(dir, "$id.json")

    fun add(recording: RaceRecording) {
        write(QueueItem(recording, videoFile(recording.id), "wartet", 0, 0, null))
    }

    fun write(item: QueueItem) {
        val o = JSONObject()
            .put("recording", item.recording.toJson())
            .put("state", item.state)
            .put("attempts", item.attempts)
            .put("nextAttemptAt", item.nextAttemptAt)
            .put("error", item.error ?: JSONObject.NULL)
        val tmp = File(dir, "${item.id}.json.tmp")
        tmp.writeText(o.toString())
        tmp.renameTo(metaFile(item.id))
    }

    fun list(): List<QueueItem> = dir.listFiles { f -> f.name.endsWith(".json") }
        ?.mapNotNull { f ->
            try {
                val o = JSONObject(f.readText())
                val rec = raceRecordingFromJson(o.getJSONObject("recording"))
                QueueItem(
                    rec, videoFile(rec.id), o.optString("state", "wartet"), o.optInt("attempts"),
                    o.optLong("nextAttemptAt"), if (o.isNull("error")) null else o.optString("error")
                )
            } catch (e: Exception) {
                null
            }
        }
        ?.sortedBy { it.recording.startedAt } ?: emptyList()

    fun remove(id: String) {
        videoFile(id).delete()
        metaFile(id).delete()
    }

    /** Nach einem Absturz mitten im Upload: wieder freigeben */
    fun releaseStuck() {
        for (item in list()) if (item.state == "laedt") write(item.copy(state = "wartet", nextAttemptAt = 0))
    }

    /** 5 s, 10 s, 20 s … höchstens 5 Minuten */
    fun backoff(attempts: Int) = minOf(5 * 60_000L, 5000L shl maxOf(0, attempts - 1).coerceAtMost(6))
}

/** Bildgröße (wie angezeigt, also mit Drehung) und Vorschaubild eines Videos */
data class VideoInfo(val width: Int, val height: Int, val durationMs: Long, val fps: Double, val thumbnail: ByteArray?)

fun readVideoInfo(file: File): VideoInfo {
    val r = MediaMetadataRetriever()
    try {
        r.setDataSource(file.absolutePath)
        val w = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH)?.toIntOrNull() ?: 0
        val h = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT)?.toIntOrNull() ?: 0
        val rot = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION)?.toIntOrNull() ?: 0
        val dur = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0
        // Bildrate aus Bildanzahl/Dauer (ab Android 9), sonst Aufnahme-Rate, sonst 30
        val frames = if (android.os.Build.VERSION.SDK_INT >= 28)
            r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT)?.toLongOrNull() else null
        val fps = when {
            frames != null && frames > 0 && dur > 0 -> frames * 1000.0 / dur
            else -> r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_CAPTURE_FRAMERATE)?.toDoubleOrNull() ?: 30.0
        }
        val turned = rot == 90 || rot == 270
        val width = if (turned) h else w
        val height = if (turned) w else h

        var thumb: ByteArray? = null
        val frame = r.getFrameAtTime(minOf(500_000L, dur * 500), MediaMetadataRetriever.OPTION_CLOSEST_SYNC)
        if (frame != null) {
            var bmp: Bitmap = frame
            // je nach Android-Version kommt das Bild schon gedreht oder noch nicht
            val needsTurn = (width > height) != (bmp.width > bmp.height) && rot != 0
            if (needsTurn) {
                val m = Matrix().apply { postRotate(rot.toFloat()) }
                bmp = Bitmap.createBitmap(bmp, 0, 0, bmp.width, bmp.height, m, true)
            }
            val scale = 640f / maxOf(bmp.width, bmp.height)
            if (scale < 1f)
                bmp = Bitmap.createScaledBitmap(bmp, (bmp.width * scale).toInt(), (bmp.height * scale).toInt(), true)
            var quality = 80
            while (true) {
                val out = ByteArrayOutputStream()
                bmp.compress(Bitmap.CompressFormat.JPEG, quality, out)
                if (out.size() <= 550 * 1024 || quality <= 40) {
                    thumb = out.toByteArray()
                    break
                }
                quality -= 15
            }
        }
        return VideoInfo(width, height, dur, Math.round(fps * 100) / 100.0, thumb)
    } finally {
        try {
            r.release()
        } catch (_: Exception) {
        }
    }
}

/**
 * Eine Aufnahme hochladen: anlegen → Vorschaubild → Teile (je 20 MB) → fertig.
 * Ergebnis steht danach in der Warteschlange (gelöscht, verworfen oder mit Fehler zum Wiederholen).
 */
suspend fun uploadItem(
    context: android.content.Context,
    api: StationApi,
    queue: UploadQueue,
    item: QueueItem,
    onProgress: (Float) -> Unit
) {
    val attempt = item.copy(state = "laedt", attempts = item.attempts + 1)
    queue.write(attempt)
    try {
        if (!item.file.exists()) throw ApiException("Videodatei fehlt auf dem Gerät.", 400)
        var info = readVideoInfo(item.file)
        // Größer als Full HD / 60 FPS (z. B. 1920×1440 bei 4:3)? Erst auf dem Handy verkleinern.
        if (!VideoLimits.fits(info.width, info.height, info.fps)) {
            onProgress(-1f) // Anzeige: „Wird auf Full HD gebracht …“
            val tmp = File(item.file.parentFile, "${item.id}.fullhd.mp4")
            transcodeToLimits(context, item.file, tmp, info.width, info.height, info.fps)
            if (!tmp.exists() || tmp.length() == 0L) throw ApiException("Umwandeln auf Full HD fehlgeschlagen.", 422)
            item.file.delete()
            tmp.renameTo(item.file)
            info = readVideoInfo(item.file)
            onProgress(0f)
        }
        val size = item.file.length()
        val fps = minOf(info.fps, VideoLimits.MAX_FPS)
        val init = api.initUpload(item.recording, size, info.width, info.height, fps)
        if (init.discarded) {
            item.file.delete()
            queue.write(attempt.copy(state = "verworfen", error = init.reason ?: "Vom Server verworfen."))
            return
        }
        if (!init.done) {
            info.thumbnail?.let { api.uploadThumb(item.id, it) }
            RandomAccessFile(item.file, "r").use { raf ->
                var sent = 0L
                var n = 1
                while (sent < size) {
                    val len = minOf(init.partSize, size - sent).toInt()
                    val buf = ByteArray(len)
                    raf.seek(sent)
                    raf.readFully(buf)
                    api.uploadPart(item.id, n, buf)
                    sent += len
                    n++
                    onProgress(sent.toFloat() / size)
                }
            }
            api.complete(item.id)
        }
        queue.remove(item.id)
    } catch (e: kotlinx.coroutines.CancellationException) {
        // pausiert (z. B. weil ein Rennen startet) – gleich danach weiter
        queue.write(attempt.copy(state = "wartet", attempts = item.attempts, nextAttemptAt = 0))
        throw e
    } catch (e: Exception) {
        val retry = e !is ApiException || e.retryable
        queue.write(
            attempt.copy(
                state = if (retry) "wartet" else "fehler",
                nextAttemptAt = System.currentTimeMillis() + queue.backoff(attempt.attempts),
                error = e.message ?: "Unbekannter Fehler"
            )
        )
    }
}
