package app.speedplanner.station

/**
 * ScStw-Zeitmessung (BLE, Protokoll V2) – nur lesen.
 * Entspricht src/lib/station/scstw.ts der Web-App.
 */
object ScStw {
    const val SERVICE = "97ed638a-690f-4ce4-bb12-d9c4e0010000"
    const val RACE_STATE = "97ed638a-690f-4ce4-bb12-d9c4e0010001"
    const val SYSTEM_INFO = "97ed638a-690f-4ce4-bb12-d9c4e0010004"
    const val CCCD = "00002902-0000-1000-8000-00805f9b34fb"
    const val DEVICE_NAME = "ScStw"

    /** Startsequenz: alle Zeiten laufen ab Beginn der Startsequenz (3 Pieptöne). */
    const val START_SEQUENCE_MS = 3000L

    val RACE_STATES = listOf(
        "IDLE", "IDLE_CLEAR_TO_START", "STARTING", "RUNNING", "FINISHED", "FINISHED_MUTED"
    )
    val LANE_STATES = listOf(
        "IDLE", "IDLE_FOOT_DOWN", "READY_FOOT_DOWN", "RUNNING_FOOT_DOWN", "RUNNING",
        "FALSE_START", "FALSE_START_TIE", "WILDCARD", "FINISHED", "FINISHED_WINNER",
        "FINISHED_TIE", "FALL", "DISABLED"
    )
}

enum class RaceMode(val apiName: String, val label: String, val supported: Boolean) {
    TRAINING_CLASSIC("training_classic", "Training klassisch", true),
    COMPETITION_CLASSIC("competition_classic", "Wettkampf klassisch", true),
    RELAY("relay", "Staffel", false),
    START_ON_RELEASE("start_on_release", "Training „Start beim Loslassen“", false),
    UNKNOWN("unknown", "Unbekannter Modus", false)
}

data class LaneSnapshot(
    val state: String,
    /** Rohwert ab Beginn der Startsequenz in ms, 0 = nicht gemessen */
    val reactionTime: Long,
    /** Kletterzeit in ms, 0 = nicht gemessen */
    val climbingTime: Long,
    /** none | training_classic | relay | start_on_release */
    val extra: String,
    val timeIsCalculated: Boolean
)

data class RaceSnapshot(
    val state: String,
    val lanes: List<LaneSnapshot>,
    /** Renn-Timer in ms ab Beginn der Startsequenz (0 = nicht gesetzt) */
    val currentTime: Long,
    val mode: RaceMode
)

data class SystemInfo(
    val name: String,
    val version: String,
    val sha256: String,
    val publicKeyDigests: List<String>
)

// ---------------------------------------------------------------------------------------
// Minimaler Protobuf-Leser
// ---------------------------------------------------------------------------------------

private class Field(val no: Int, val wire: Int, val num: Long, val bytes: ByteArray?)

private fun readVarint(buf: ByteArray, start: Int): Pair<Long, Int> {
    var result = 0L
    var shift = 0
    var pos = start
    repeat(10) {
        if (pos >= buf.size) throw IllegalArgumentException("Protobuf: Varint abgeschnitten")
        val b = buf[pos++].toInt() and 0xff
        result = result or ((b and 0x7f).toLong() shl shift)
        if (b and 0x80 == 0) return result to pos
        shift += 7
    }
    throw IllegalArgumentException("Protobuf: Varint zu lang")
}

private fun fields(buf: ByteArray): List<Field> {
    val out = ArrayList<Field>()
    var pos = 0
    while (pos < buf.size) {
        val (key, p1) = readVarint(buf, pos)
        pos = p1
        val no = (key ushr 3).toInt()
        val wire = (key and 7).toInt()
        when (wire) {
            0 -> {
                val (v, p2) = readVarint(buf, pos)
                out.add(Field(no, wire, v, null))
                pos = p2
            }
            2 -> {
                val (len, p2) = readVarint(buf, pos)
                val end = p2 + len.toInt()
                if (end > buf.size) throw IllegalArgumentException("Protobuf: Feld abgeschnitten")
                out.add(Field(no, wire, 0, buf.copyOfRange(p2, end)))
                pos = end
            }
            5 -> pos += 4
            1 -> pos += 8
            else -> throw IllegalArgumentException("Protobuf: unbekannter Wire-Typ $wire")
        }
    }
    return out
}

private fun List<Field>.num(no: Int) = firstOrNull { it.no == no && it.wire == 0 }?.num ?: 0L
private fun List<Field>.bytes(no: Int) = firstOrNull { it.no == no && it.wire == 2 }?.bytes ?: ByteArray(0)

private fun decodeLane(buf: ByteArray): LaneSnapshot {
    val fs = fields(buf)
    var extra = "none"
    var timeIsCalculated = false
    val extraField = fs.firstOrNull { it.no == 4 && it.wire == 2 }
    if (extraField?.bytes != null) {
        val which = fields(extraField.bytes).firstOrNull { it.wire == 2 }
        when (which?.no) {
            1 -> {
                extra = "training_classic"
                timeIsCalculated = fields(which.bytes ?: ByteArray(0)).num(2) == 1L
            }
            2 -> extra = "relay"
            3 -> extra = "start_on_release"
        }
    }
    val stateNo = fs.num(1).toInt()
    return LaneSnapshot(
        state = ScStw.LANE_STATES.getOrElse(stateNo) { "UNKNOWN" },
        reactionTime = fs.num(2),
        climbingTime = fs.num(3),
        extra = extra,
        timeIsCalculated = timeIsCalculated
    )
}

fun modeOf(lanes: List<LaneSnapshot>): RaceMode {
    val kinds = lanes.map { it.extra }.toSet()
    return when {
        "start_on_release" in kinds -> RaceMode.START_ON_RELEASE
        "relay" in kinds -> RaceMode.RELAY
        "training_classic" in kinds -> RaceMode.TRAINING_CLASSIC
        lanes.isNotEmpty() -> RaceMode.COMPETITION_CLASSIC
        else -> RaceMode.UNKNOWN
    }
}

fun decodeRaceFullState(data: ByteArray): RaceSnapshot {
    val fs = fields(data)
    val lanes = fs.filter { it.no == 2 && it.wire == 2 }.map { decodeLane(it.bytes ?: ByteArray(0)) }
    val stateNo = fs.num(1).toInt()
    return RaceSnapshot(
        state = ScStw.RACE_STATES.getOrElse(stateNo) { "UNKNOWN" },
        lanes = lanes,
        currentTime = fs.num(3),
        mode = modeOf(lanes)
    )
}

fun decodeSystemInfo(data: ByteArray): SystemInfo {
    val app = fields(fields(data).bytes(1))
    fun text(f: Field?) = f?.bytes?.toString(Charsets.UTF_8) ?: ""
    return SystemInfo(
        name = text(app.firstOrNull { it.no == 1 && it.wire == 2 }),
        version = text(app.firstOrNull { it.no == 2 && it.wire == 2 }),
        sha256 = text(app.firstOrNull { it.no == 3 && it.wire == 2 }),
        publicKeyDigests = app.filter { it.no == 4 && it.wire == 2 }.map { text(it) }
    )
}

// ---------------------------------------------------------------------------------------
// Bahn-Ergebnisse
// ---------------------------------------------------------------------------------------

enum class EndReason(val apiName: String, val note: String) {
    FINISHED("finished", "Kein Ergebnis von der Zeitmessung"),
    ABORTED("aborted", "Lauf abgebrochen (Zeitmessung zurückgesetzt)"),
    TIMEOUT("timeout", "Kein Ergebnis bis zum automatischen Stopp"),
    INTERRUPTED("interrupted", "Neuer Lauf gestartet, bevor ein Ergebnis kam"),
    UNSUPPORTED("unsupported", "Aufnahme beendet: Modus nicht unterstützt"),
    MANUAL("manual", "Aufnahme von Hand gestoppt")
}

data class LaneResult(
    /** 0 = Bahn A, 1 = Bahn B */
    val lane: Int,
    val state: String,
    /** valid | fall | false_start | unfinished */
    val status: String,
    val timeMs: Long?,
    val reactionMs: Long?,
    val note: String?,
    val uncertain: Boolean
)

fun laneName(lane: Int) = when (lane) {
    0 -> "A"
    1 -> "B"
    else -> (lane + 1).toString()
}

fun reactionFromRaw(raw: Long): Long? = if (raw == 0L) null else raw - ScStw.START_SEQUENCE_MS

fun isNoClimbLane(state: String) =
    state == "FALSE_START" || state == "FALSE_START_TIE" || state == "WILDCARD"

fun laneResult(l: LaneSnapshot, lane: Int, reason: EndReason): LaneResult? {
    if (l.state == "DISABLED") return null
    val reactionMs = reactionFromRaw(l.reactionTime)
    fun r(status: String, timeMs: Long?, note: String?, uncertain: Boolean = false) =
        LaneResult(lane, l.state, status, timeMs, reactionMs, note, uncertain)
    return when (l.state) {
        "FINISHED", "FINISHED_WINNER", "FINISHED_TIE" ->
            if (l.climbingTime > 0) r("valid", l.climbingTime, null)
            else r("unfinished", null, "Ziel ohne Zeit gemeldet")
        "FALL" -> r("fall", null, null)
        "FALSE_START", "FALSE_START_TIE" -> {
            val calc = l.climbingTime > 0 && l.timeIsCalculated
            r(
                "false_start",
                if (l.climbingTime > 0) l.climbingTime else null,
                if (calc) "Zeit nach Fehlstart berechnet" else null
            )
        }
        "WILDCARD" -> r(
            "unfinished", null, "Wildcard – Fehlstart auf der anderen Bahn",
            uncertain = reactionMs == null
        )
        else -> {
            val neverStarted = l.state == "IDLE" && l.reactionTime == 0L && l.climbingTime == 0L
            // Automatischer Stopp: wer noch „läuft“, ist gestürzt
            if (reason == EndReason.TIMEOUT && !neverStarted)
                r("fall", null, "Automatisch gestoppt – als Sturz gewertet")
            else r("unfinished", null, reason.note, uncertain = neverStarted)
        }
    }
}

fun raceLaneResults(s: RaceSnapshot, reason: EndReason): List<LaneResult> =
    s.lanes.mapIndexedNotNull { i, l -> laneResult(l, i, reason) }
