/**
 * Aufnahme-Steuerung der Kamera-Station – rein logisch, ohne Kamera und Bluetooth,
 * damit sie mit simulierten Zustandsfolgen getestet werden kann.
 *
 * Eingaben: Rennzustände der Zeitmessung (`onSnapshot`) und regelmäßige Zeit-Ticks (`tick`).
 * Ausgaben: Befehle „Aufnahme starten“ und „Aufnahme beenden (mit Ergebnis)“.
 *
 * Regeln (siehe Anforderungen, Abschnitt 6):
 * - Start, sobald die Startsequenz beginnt (STARTING) – nur wenn die Station scharf ist.
 * - Ende: alle Bahnen fertig → 1 s Nachlauf; nur Fehlstarts/Wildcards → sofort;
 *   Zurücksetzen (IDLE) → sofort; neues Rennen → vorheriges abschließen;
 *   nicht unterstützter Modus → sofort; spätestens 40 s nach Kletterbeginn.
 * - Zwischenzustände können fehlen (Benachrichtigungen werden zusammengefasst, Verbindung kann
 *   abreißen) – erkannt wird über Zustand und Renn-Timer, nicht über einzelne Übergänge.
 */
import {
	isNoClimbLane,
	isSupportedMode,
	raceLaneResults,
	START_SEQUENCE_MS,
	type EndReason,
	type LaneResult,
	type RaceMode,
	type RaceSnapshot
} from './scstw.ts';

export const POST_ROLL_MS = 1000;
export const CLIMB_TIMEOUT_MS = 40_000;

export interface RaceRecording {
	id: string;
	/** Beginn der Aufnahme (Uhrzeit der Station, ms seit 1970) */
	startedAt: number;
	mode: RaceMode;
	endReason: EndReason;
	lanes: LaneResult[];
	/** Letzter gesehener Rennzustand (zur Nachvollziehbarkeit) */
	raceState: string;
}

export type RecorderCommand =
	{ type: 'start'; id: string; startedAt: number } | { type: 'stop'; recording: RaceRecording };

interface Current {
	id: string;
	startedAt: number;
	mode: RaceMode;
	/** letzter Zustand mit Bahn-Informationen (nicht IDLE) */
	last: RaceSnapshot | null;
	finished: RaceSnapshot | null;
	lastTimer: number;
	climbStartAt: number | null;
	stopAt: number | null;
	reason: EndReason | null;
}

const ACTIVE = new Set(['STARTING', 'RUNNING']);
const DONE = new Set(['FINISHED', 'FINISHED_MUTED']);

export class RaceRecorder {
	private current: Current | null = null;
	private prev: { state: string; timer: number } | null = null;
	private armed = false;

	constructor(
		private readonly opts: {
			newId?: () => string;
			postRollMs?: number;
			timeoutMs?: number;
		} = {}
	) {}

	get recording() {
		return this.current !== null;
	}

	get recordingId() {
		return this.current?.id ?? null;
	}

	/** Scharf = Teilnehmer verbunden, Kamera bereit, Zeitmessung verbunden. Betrifft nur neue Starts. */
	setArmed(armed: boolean) {
		this.armed = armed;
	}

	/** Verbindung zur Zeitmessung verloren: laufende Aufnahme läuft weiter (Zeitlimit greift). */
	onDisconnect() {
		this.prev = null;
	}

	onSnapshot(s: RaceSnapshot, now: number): RecorderCommand[] {
		const out: RecorderCommand[] = [];
		const prev = this.prev;
		this.prev = { state: s.state, timer: s.currentTime };
		const cur = this.current;

		// Ein laufendes Rennen mit kleinerem Timer = neues Rennen (Reset dazwischen verpasst)
		const timerRestarted = ACTIVE.has(s.state) && prev !== null && s.currentTime + 500 < prev.timer;

		if (cur) {
			if (!isSupportedMode(s.mode) && s.lanes.length) {
				out.push(this.finish(now, 'unsupported'));
			} else if (timerRestarted || (s.state === 'STARTING' && cur.finished)) {
				out.push(this.finish(now, cur.finished ? 'finished' : 'interrupted'));
			} else if (s.state === 'IDLE' || s.state === 'IDLE_CLEAR_TO_START') {
				// Zurückgesetzt: vorhandene Ergebnisse sichern, sofort beenden
				out.push(this.finish(now, cur.finished ? 'finished' : 'aborted'));
			} else {
				cur.last = s;
				cur.lastTimer = Math.max(cur.lastTimer, s.currentTime);
				if (s.state === 'RUNNING' && cur.climbStartAt === null)
					cur.climbStartAt = now - Math.max(0, s.currentTime - START_SEQUENCE_MS);
				if (DONE.has(s.state) && !cur.finished) {
					cur.finished = s;
					const participating = s.lanes.filter((l) => l.state !== 'DISABLED');
					const noClimb =
						participating.length > 0 && participating.every((l) => isNoClimbLane(l.state));
					cur.stopAt = now + (noClimb ? 0 : (this.opts.postRollMs ?? POST_ROLL_MS));
					cur.reason = 'finished';
				}
			}
		}

		// Neue Aufnahme nur beim Beginn eines Rennens (nicht mitten hinein nach einem Reconnect)
		const raceBegins =
			ACTIVE.has(s.state) &&
			(timerRestarted ||
				(s.state === 'STARTING' &&
					(prev === null ? s.currentTime < 2500 : !ACTIVE.has(prev.state))));
		if (!this.current && this.armed && isSupportedMode(s.mode) && raceBegins) {
			const startedAt = now - Math.min(s.currentTime, START_SEQUENCE_MS);
			this.current = {
				id: this.opts.newId?.() ?? crypto.randomUUID(),
				startedAt,
				mode: s.mode,
				last: s,
				finished: null,
				lastTimer: s.currentTime,
				climbStartAt:
					s.state === 'RUNNING' ? now - Math.max(0, s.currentTime - START_SEQUENCE_MS) : null,
				stopAt: null,
				reason: null
			};
			out.push({ type: 'start', id: this.current.id, startedAt });
		}
		out.push(...this.tick(now));
		return out;
	}

	/** Regelmäßig aufrufen (z. B. alle 100 ms): Nachlauf und Zeitlimit. */
	tick(now: number): RecorderCommand[] {
		const cur = this.current;
		if (!cur) return [];
		if (cur.stopAt !== null && now >= cur.stopAt)
			return [this.finish(now, cur.reason ?? 'finished')];
		const climbStart = cur.climbStartAt ?? cur.startedAt + START_SEQUENCE_MS;
		if (now >= climbStart + (this.opts.timeoutMs ?? CLIMB_TIMEOUT_MS))
			return [this.finish(now, cur.finished ? 'finished' : 'timeout')];
		return [];
	}

	/** Von außen beenden (Kamera-Fehler, Seite wird verlassen, Modus nicht unterstützt …). */
	stop(now: number, reason: EndReason = 'aborted'): RecorderCommand[] {
		return this.current ? [this.finish(now, reason)] : [];
	}

	private finish(_now: number, reason: EndReason): RecorderCommand {
		const cur = this.current!;
		this.current = null;
		const snapshot = cur.finished ?? cur.last;
		const why = cur.finished ? 'finished' : reason;
		return {
			type: 'stop',
			recording: {
				id: cur.id,
				startedAt: cur.startedAt,
				mode: cur.mode,
				endReason: why,
				lanes: snapshot ? raceLaneResults(snapshot, why) : [],
				raceState: snapshot?.state ?? 'UNKNOWN'
			}
		};
	}
}
