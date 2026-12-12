package app.speedplanner.station

import java.util.UUID

/**
 * Aufnahme-Steuerung – reine Logik ohne Kamera/Bluetooth (entspricht src/lib/station/race.ts).
 *
 * - Start, sobald die Startsequenz beginnt (STARTING) – nur wenn die Station scharf ist.
 * - Ende: alle Bahnen fertig → 1 s Nachlauf; nur Fehlstarts/Wildcards → sofort;
 *   Zurücksetzen (IDLE) → sofort; neues Rennen → vorheriges abschließen;
 *   nicht unterstützter Modus → sofort; nach der eingestellten Kletterzeit (Zeitlimit).
 * - Zwischenzustände können fehlen – erkannt wird über Zustand und Renn-Timer.
 */
data class RaceRecording(
    val id: String,
    val startedAt: Long,
    val mode: RaceMode,
    val endReason: EndReason,
    val lanes: List<LaneResult>,
    val raceState: String
)

sealed class RecorderCommand {
    data class Start(val id: String, val startedAt: Long) : RecorderCommand()
    data class Stop(val recording: RaceRecording) : RecorderCommand()
}

class RaceRecorder(
    private val newId: () -> String = { UUID.randomUUID().toString() },
    private val postRollMs: Long = POST_ROLL_MS
) {
    companion object {
        const val POST_ROLL_MS = 1000L
        /** Längste Aufnahme: spätestens 15 s nach Kletterbeginn (einstellbar 3–15 s) */
        const val CLIMB_TIMEOUT_MS = 15_000L
        /** Ab so viel Rückstand gilt ein kleinerer Timer als neues Rennen (sonst Messrauschen) */
        const val TIMER_RESET_MS = 4000L
        private val ACTIVE = setOf("STARTING", "RUNNING")
        private val DONE = setOf("FINISHED", "FINISHED_MUTED")
        private val ACTIVE_LANE_DONE = setOf("WILDCARD", "FINISHED", "FINISHED_WINNER", "FINISHED_TIE", "FALL")
    }

    private class Current(
        val id: String,
        val startedAt: Long,
        val mode: RaceMode,
        var last: RaceSnapshot?,
        var finished: RaceSnapshot?,
        var lastTimer: Long,
        var climbStartAt: Long?,
        var stopAt: Long?,
        var reason: EndReason?
    )

    private data class Prev(val state: String, val timer: Long)

    private var current: Current? = null
    private var prev: Prev? = null
    private var armed = false
    private var timeoutMs = CLIMB_TIMEOUT_MS
    /** ausgeschaltete Bahnen (0 = A, 1 = B): werden behandelt, als wären sie deaktiviert */
    private var off = emptySet<Int>()

    /** Bahnen an/aus (z. B. nur eine Bahn belegt). Wirkt sofort, auch auf die laufende Aufnahme. */
    fun setLanes(a: Boolean, b: Boolean) {
        off = buildSet {
            if (!a) add(0)
            if (!b) add(1)
        }
    }

    val recording get() = current != null
    val recordingId get() = current?.id

    fun setTimeoutMs(ms: Long) {
        timeoutMs = ms.coerceIn(1000L, CLIMB_TIMEOUT_MS)
    }

    /** Scharf = Teilnehmer verbunden, Kamera bereit, Zeitmessung verbunden. Betrifft nur neue Starts. */
    fun setArmed(value: Boolean) {
        armed = value
    }

    /** Verbindung zur Zeitmessung verloren: laufende Aufnahme läuft weiter (Zeitlimit greift). */
    fun onDisconnect() {
        prev = null
    }

    fun onSnapshot(raw: RaceSnapshot, now: Long): List<RecorderCommand> {
        val out = ArrayList<RecorderCommand>()
        val s = if (off.isEmpty()) raw else raw.copy(
            lanes = raw.lanes.mapIndexed { i, l -> if (i in off) l.copy(state = "DISABLED") else l }
        )
        val p = prev
        // Timer 0 heißt „nicht gesetzt“ – dann den letzten Wert behalten
        prev = Prev(s.state, if (s.currentTime > 0) s.currentTime else (p?.timer ?: 0))
        val cur = current

        val startedAgain = s.state == "STARTING" && p != null && p.state != "STARTING" && cur != null
        val timerRestarted = s.state in ACTIVE &&
            s.currentTime > 0 &&
            p != null &&
            s.currentTime + TIMER_RESET_MS < p.timer &&
            (cur == null || s.currentTime + TIMER_RESET_MS < now - cur.startedAt)

        if (cur != null) {
            if (!s.mode.supported && s.lanes.isNotEmpty()) {
                out.add(finish(EndReason.UNSUPPORTED))
            } else if (timerRestarted || startedAgain || (s.state == "STARTING" && cur.finished != null)) {
                out.add(finish(if (cur.finished != null) EndReason.FINISHED else EndReason.INTERRUPTED))
            } else if (s.state == "IDLE" || s.state == "IDLE_CLEAR_TO_START") {
                out.add(finish(if (cur.finished != null) EndReason.FINISHED else EndReason.ABORTED))
            } else {
                cur.last = s
                cur.lastTimer = maxOf(cur.lastTimer, s.currentTime)
                if (s.state == "RUNNING" && cur.climbStartAt == null && s.currentTime > 0)
                    cur.climbStartAt = now - maxOf(0L, s.currentTime - ScStw.START_SEQUENCE_MS)
                val participating = s.lanes.filter { it.state != "DISABLED" }
                // Bahn ausgeschaltet: fertig, sobald alle eingeschalteten Bahnen fertig sind
                // (nach einem Fehlstart wird im Training oft weitergeklettert → abwarten)
                val activeDone = off.isNotEmpty() && participating.isNotEmpty() &&
                    participating.all { it.state in ACTIVE_LANE_DONE }
                if ((s.state in DONE || activeDone) && cur.finished == null) {
                    cur.finished = s
                    val noClimb = participating.isNotEmpty() && participating.all { isNoClimbLane(it.state) }
                    cur.stopAt = now + (if (noClimb) 0L else postRollMs)
                    cur.reason = EndReason.FINISHED
                }
            }
        }

        // Neue Aufnahme nur beim Beginn eines Rennens (nicht mitten hinein nach einem Reconnect)
        val raceBegins = s.state in ACTIVE && (
            timerRestarted || startedAgain ||
                (s.state == "STARTING" && (if (p == null) s.currentTime < 2500 else p.state !in ACTIVE))
            )
        if (current == null && armed && s.mode.supported && raceBegins) {
            val startedAt = now - minOf(s.currentTime, ScStw.START_SEQUENCE_MS)
            val c = Current(
                id = newId(),
                startedAt = startedAt,
                mode = s.mode,
                last = s,
                finished = null,
                lastTimer = s.currentTime,
                climbStartAt = if (s.state == "RUNNING")
                    now - maxOf(0L, s.currentTime - ScStw.START_SEQUENCE_MS) else null,
                stopAt = null,
                reason = null
            )
            current = c
            out.add(RecorderCommand.Start(c.id, startedAt))
        }
        out.addAll(tick(now))
        return out
    }

    /** Regelmäßig aufrufen (z. B. alle 100 ms): Nachlauf und Zeitlimit. */
    fun tick(now: Long): List<RecorderCommand> {
        val cur = current ?: return emptyList()
        val stopAt = cur.stopAt
        if (stopAt != null && now >= stopAt) return listOf(finish(cur.reason ?: EndReason.FINISHED))
        val climbStart = cur.climbStartAt ?: (cur.startedAt + ScStw.START_SEQUENCE_MS)
        if (now >= climbStart + timeoutMs)
            return listOf(finish(if (cur.finished != null) EndReason.FINISHED else EndReason.TIMEOUT))
        return emptyList()
    }

    /** Von außen beenden (von Hand, Kamera-Fehler …). */
    fun stop(reason: EndReason): List<RecorderCommand> =
        if (current != null) listOf(finish(reason)) else emptyList()

    private fun finish(reason: EndReason): RecorderCommand {
        val cur = current!!
        current = null
        val snapshot = cur.finished ?: cur.last
        val why = if (cur.finished != null) EndReason.FINISHED else reason
        return RecorderCommand.Stop(
            RaceRecording(
                id = cur.id,
                startedAt = cur.startedAt,
                mode = cur.mode,
                endReason = why,
                lanes = snapshot?.let { raceLaneResults(it, why) } ?: emptyList(),
                raceState = snapshot?.state ?: "UNKNOWN"
            )
        )
    }
}
