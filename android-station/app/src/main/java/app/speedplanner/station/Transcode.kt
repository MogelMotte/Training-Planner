package app.speedplanner.station

import android.content.Context
import android.net.Uri
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.FrameDropEffect
import androidx.media3.effect.ScaleAndRotateTransformation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.File
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

/** Grenzen des Servers (wie src/lib/video/limits.ts der Web-App) */
object VideoLimits {
    const val MAX_LONG_SIDE = 1920
    const val MAX_SHORT_SIDE = 1080
    const val MAX_FPS = 60.0
    const val FPS_TOLERANCE = 0.6

    fun fits(width: Int, height: Int, fps: Double) =
        maxOf(width, height) <= MAX_LONG_SIDE && minOf(width, height) <= MAX_SHORT_SIDE &&
            fps <= MAX_FPS + FPS_TOLERANCE

    /** Zielgröße: verkleinern bis es passt (nie vergrößern), gerade Pixelzahlen für H.264 */
    fun target(width: Int, height: Int): Pair<Int, Int> {
        val scale = minOf(
            1.0,
            MAX_LONG_SIDE.toDouble() / maxOf(width, height),
            MAX_SHORT_SIDE.toDouble() / minOf(width, height)
        )
        fun even(n: Int) = maxOf(2, ((n * scale) / 2).toInt() * 2)
        return even(width) to even(height)
    }
}

/**
 * Video auf höchstens Full HD / 60 FPS bringen (H.264-MP4, ohne Ton), falls es größer ist.
 * Breite/Höhe sind die angezeigte Größe (also mit Drehung). Läuft komplett auf dem Handy.
 */
@androidx.annotation.OptIn(markerClass = [UnstableApi::class])
suspend fun transcodeToLimits(
    context: Context,
    input: File,
    output: File,
    width: Int,
    height: Int,
    fps: Double
) = withContext(Dispatchers.Main) {
    // Gleichmäßig verkleinern – ein Faktor statt Zielmaße, damit die Drehung (hochkant/quer)
    // keine Rolle spielt (vorher wurde ein gedrehtes Bild in den falschen Rahmen gestaucht)
    val scale = minOf(
        1f,
        VideoLimits.MAX_LONG_SIDE.toFloat() / maxOf(width, height),
        VideoLimits.MAX_SHORT_SIDE.toFloat() / minOf(width, height)
    )
    val videoEffects = buildList {
        add(ScaleAndRotateTransformation.Builder().setScale(scale, scale).build())
        if (fps > VideoLimits.MAX_FPS + VideoLimits.FPS_TOLERANCE)
            add(FrameDropEffect.createDefaultFrameDropEffect(VideoLimits.MAX_FPS.toFloat()))
    }
    val item = EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(input)))
        .setRemoveAudio(true)
        .setEffects(Effects(emptyList(), videoEffects))
        .build()
    suspendCancellableCoroutine { cont ->
        val transformer = Transformer.Builder(context)
            .setVideoMimeType(MimeTypes.VIDEO_H264)
            // ordentliche Bitrate statt sparsamer Standardwerte
            .setEncoderFactory(
                DefaultEncoderFactory.Builder(context)
                    .setRequestedVideoEncoderSettings(VideoEncoderSettings.Builder().setBitrate(14_000_000).build())
                    .build()
            )
            .addListener(object : Transformer.Listener {
                override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                    if (cont.isActive) cont.resume(Unit)
                }

                override fun onError(
                    composition: Composition,
                    exportResult: ExportResult,
                    exportException: ExportException
                ) {
                    if (cont.isActive) cont.resumeWithException(
                        ApiException("Video konnte nicht verkleinert werden: ${exportException.message}", 422)
                    )
                }
            })
            .build()
        output.delete()
        transformer.start(item, output.absolutePath)
        // Transformer darf nur auf dem Hauptthread bedient werden
        cont.invokeOnCancellation { android.os.Handler(android.os.Looper.getMainLooper()).post { transformer.cancel() } }
    }
}
