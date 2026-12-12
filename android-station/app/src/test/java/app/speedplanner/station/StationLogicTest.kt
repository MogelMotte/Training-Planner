package app.speedplanner.station

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.ByteArrayOutputStream

/** Gleiche Fälle wie src/lib/station/station.spec.ts der Web-App */
class StationLogicTest {
    // --- kleiner Protobuf-Schreiber für Testdaten ---
    private fun varint(out: ByteArrayOutputStream, v: Long) {
        var x = v
        while (true) {
            if (x and 0x7f.inv().toLong() == 0L) {
                out.write(x.toInt()); return
            }
            out.write(((x and 0x7f) or 0x80).toInt())
            x = x ushr 7
        }
    }
    private fun num(no: Int, v: Long) = ByteArrayOutputStream().also { varint(it, (no shl 3).toLong()); varint(it, v) }.toByteArray()
    private fun msg(no: Int, b: ByteArray) =
        ByteArrayOutputStream().also { varint(it, ((no shl 3) or 2).toLong()); varint(it, b.size.toLong()); it.write(b) }.toByteArray()

    private fun laneBytes(state: String, reaction: Long = 0, climb: Long = 0, training: Boolean = true): ByteArray {
        var b = num(1, ScStw.LANE_STATES.indexOf(state).toLong())
        if (reaction > 0) b += num(2, reaction)
        if (climb > 0) b += num(3, climb)
        if (training) b += msg(4, msg(1, ByteArray(0)))
        return b
    }
    private fun raceBytes(state: String, lanes: List<ByteArray>, time: Long): ByteArray {
        var b = num(1, ScStw.RACE_STATES.indexOf(state).toLong())
        for (l in lanes) b += msg(2, l)
        if (time > 0) b += num(3, time)
        return b
    }
    private fun snap(state: String, lanes: List<ByteArray>, time: Long = 0) = decodeRaceFullState(raceBytes(state, lanes, time))

    private fun rec(): RaceRecorder {
        var n = 0
        return RaceRecorder(newId = { "rec-${++n}" }).also { it.setArmed(true) }
    }
    private fun stops(c: List<RecorderCommand>) = c.filterIsInstance<RecorderCommand.Stop>().map { it.recording }
    private fun starts(c: List<RecorderCommand>) = c.filterIsInstance<RecorderCommand.Start>()

    @Test
    fun dekodiertBahnenZeitenModus() {
        val s = snap("FINISHED", listOf(laneBytes("FINISHED", 3140, 5700), laneBytes("DISABLED")), 9800)
        assertEquals("FINISHED", s.state)
        assertEquals(9800L, s.currentTime)
        assertEquals(RaceMode.TRAINING_CLASSIC, s.mode)
        assertEquals(5700L, s.lanes[0].climbingTime)
        assertEquals(140L, reactionFromRaw(s.lanes[0].reactionTime))
    }

    @Test
    fun zweiBahnenMitNachlauf() {
        val r = rec()
        assertEquals(1, starts(r.onSnapshot(snap("STARTING", listOf(laneBytes("READY_FOOT_DOWN"), laneBytes("READY_FOOT_DOWN")), 50), 1000)).size)
        r.onSnapshot(snap("FINISHED", listOf(laneBytes("FINISHED_WINNER", 3140, 5700), laneBytes("FINISHED", 3180, 6400)), 9500), 12_100)
        assertTrue(r.tick(12_900).isEmpty())
        val done = stops(r.tick(13_100)).single()
        assertEquals(EndReason.FINISHED, done.endReason)
        assertEquals(listOf(5700L, 6400L), done.lanes.map { it.timeMs })
        assertEquals(listOf(140L, 180L), done.lanes.map { it.reactionMs })
    }

    @Test
    fun zeitlimitIstSturz() {
        val r = rec()
        r.setTimeoutMs(10_000)
        r.onSnapshot(snap("STARTING", listOf(laneBytes("READY_FOOT_DOWN"), laneBytes("DISABLED")), 10), 0)
        r.onSnapshot(snap("RUNNING", listOf(laneBytes("RUNNING", 3160), laneBytes("DISABLED")), 3010), 3000)
        assertTrue(r.tick(12_900).isEmpty())
        val done = stops(r.tick(13_010)).single()
        assertEquals(EndReason.TIMEOUT, done.endReason)
        assertEquals("fall", done.lanes[0].status)
    }

    @Test
    fun timerAussetzerTeilenNicht() {
        val r = rec()
        r.onSnapshot(snap("STARTING", listOf(laneBytes("READY_FOOT_DOWN"), laneBytes("READY_FOOT_DOWN")), 10), 0)
        r.onSnapshot(snap("RUNNING", listOf(laneBytes("RUNNING", 3100), laneBytes("RUNNING", 3150)), 5000), 5000)
        val a = r.onSnapshot(snap("RUNNING", listOf(laneBytes("RUNNING", 3100), laneBytes("RUNNING", 3150))), 5300)
        val b = r.onSnapshot(snap("RUNNING", listOf(laneBytes("FINISHED", 3100, 4800), laneBytes("RUNNING", 3150)), 3500), 7900)
        assertTrue((a + b).isEmpty())
        assertEquals("rec-1", r.recordingId)
    }

    @Test
    fun fehlstartOhneWeitereBahnStopptSofort() {
        val r = rec()
        r.onSnapshot(snap("STARTING", listOf(laneBytes("READY_FOOT_DOWN"), laneBytes("DISABLED")), 10), 0)
        val done = stops(r.onSnapshot(snap("FINISHED", listOf(laneBytes("FALSE_START", 2900), laneBytes("DISABLED")), 2900), 2900)).single()
        assertEquals("false_start", done.lanes[0].status)
        assertEquals(-100L, done.lanes[0].reactionMs)
    }

    @Test
    fun ohneTeilnehmerKeineAufnahme() {
        val r = rec()
        r.setArmed(false)
        assertTrue(r.onSnapshot(snap("STARTING", listOf(laneBytes("READY_FOOT_DOWN")), 10), 0).isEmpty())
    }

    @Test
    fun startBeimLoslassenNichtUnterstuetzt() {
        val lane = num(1, ScStw.LANE_STATES.indexOf("READY_FOOT_DOWN").toLong()) + msg(4, msg(3, ByteArray(0)))
        val s = decodeRaceFullState(raceBytes("STARTING", listOf(lane), 10))
        assertEquals(RaceMode.START_ON_RELEASE, s.mode)
        assertTrue(rec().onSnapshot(s, 0).isEmpty())
    }

    @Test
    fun vonHandStoppen() {
        val r = rec()
        r.onSnapshot(snap("STARTING", listOf(laneBytes("READY_FOOT_DOWN"), laneBytes("DISABLED")), 10), 0)
        val done = stops(r.stop(EndReason.MANUAL)).single()
        assertEquals(EndReason.MANUAL, done.endReason)
        assertEquals("unfinished", done.lanes[0].status)
    }

    @Test
    fun bahnAusgeschaltetStopptNachAktiverBahn() {
        val r = rec()
        r.setLanes(a = true, b = false)
        assertEquals(1, starts(r.onSnapshot(snap("STARTING", listOf(laneBytes("READY_FOOT_DOWN"), laneBytes("IDLE")), 50), 1000)).size)
        r.onSnapshot(snap("RUNNING", listOf(laneBytes("RUNNING", 3140), laneBytes("IDLE")), 3300), 4250)
        r.onSnapshot(snap("RUNNING", listOf(laneBytes("FINISHED", 3140, 5700), laneBytes("IDLE")), 8800), 9750)
        assertTrue(r.tick(10_500).isEmpty())
        val rec = stops(r.tick(10_800)).single()
        assertEquals(EndReason.FINISHED, rec.endReason)
        assertEquals(listOf(0), rec.lanes.map { it.lane })
        assertEquals(5700L, rec.lanes[0].timeMs)
    }
}
