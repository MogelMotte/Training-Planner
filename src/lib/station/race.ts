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
 *   nicht unterstützter Modus → sofort; spätestens 15 s nach Kletterbeginn (einstellbar).
 * - Zwischenzustände können fehlen (Benachrichtigungen werden zusammengefasst, Verbindung kann
 *   abreißen) – erkannt wird über Zustand und Renn-Timer, nicht über einzelne Übergänge.
 */
import {
	isNoClimbLane,
	isTerminalLane,
	isSupportedMode,
	raceLaneResults,
	START_SEQUENCE_MS,
	type EndReason,
	type LaneResult,
	type RaceMode,
	type RaceSnapshot
} from './scstw.ts';

export const POST_ROLL_MS = 1000;
/** Längste Aufnahme: spätestens 15 s nach Kletterbeginn wird gestoppt (einstellbar 3–15 s) */
export const CLIMB_TIMEOUT_MS = 15_000;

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

/** Ab so viel Rückstand gilt ein kleinerer Renn-Timer als neues Rennen (sonst Messrauschen) */
const TIMER_RESET_MS = 4000;

export class RaceRecorder {
	private current: Current | null = null;
	private prev: { state: string; timer: number } | null = null;
	private armed = false;
	private timeoutMs: number;
	/** ausgeschaltete Bahnen (Index 0 = A, 1 = B): werden ignoriert, als wären sie deaktiviert */
	private off = new Set<number>();

	constructor(
		private readonly opts: {
			newId?: () => string;
			postRollMs?: number;
			timeoutMs?: number;
		} = {}
	) {
		this.timeoutMs = opts.timeoutMs ?? CLIMB_TIMEOUT_MS;
	}

	/** Automatisch stoppen nach so vielen ms Kletterzeit (z. B. nach einem nicht gemeldeten Sturz) */
	setTimeoutMs(ms: number) {
		this.timeoutMs = Math.min(CLIMB_TIMEOUT_MS, Math.max(1000, ms));
	}

	/** Bahnen an/aus (z. B. nur eine Bahn belegt). Wirkt sofort, auch auf die laufende Aufnahme. */
	setLanes(lanes: { a: boolean; b: boolean }) {
		this.off = new Set([...(lanes.a ? [] : [0]), ...(lanes.b ? [] : [1])]);
	}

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

	onSnapshot(raw: RaceSnapshot, now: number): RecorderCommand[] {
		const out: RecorderCommand[] = [];
		const s: RaceSnapshot = this.off.size
			? {
					...raw,
					lanes: raw.lanes.map((l, i) => (this.off.has(i) ? { ...l, state: 'DISABLED' } : l))
				}
			: raw;
		const prev = this.prev;
		// Timer 0 heißt im Protokoll „nicht gesetzt“ – dann den letzten Wert behalten
		this.prev = { state: s.state, timer: s.currentTime || (prev?.timer ?? 0) };
		const cur = this.current;

		// Neues Rennen, obwohl Reset/Start verpasst wurden:
		// - Startsequenz beginnt erneut, während noch ein Lauf aufgenommen wird
		// - oder der Timer ist deutlich kleiner – sowohl als zuletzt gemeldet als auch als die seit
		//   Aufnahmebeginn vergangene Zeit (einzelne Ausreißer/fehlende Werte teilen kein Video)
		const startedAgain =
			s.state === 'STARTING' && prev !== null && prev.state !== 'STARTING' && !!cur;
		const timerRestarted =
			ACTIVE.has(s.state) &&
			s.currentTime > 0 &&
			prev !== null &&
			s.currentTime + TIMER_RESET_MS < prev.timer &&
			(!cur || s.currentTime + TIMER_RESET_MS < now - cur.startedAt);

		if (cur) {
			if (!isSupportedMode(s.mode) && s.lanes.length) {
				out.push(this.finish(now, 'unsupported'));
			} else if (timerRestarted || startedAgain || (s.state === 'STARTING' && cur.finished)) {
				out.push(this.finish(now, cur.finished ? 'finished' : 'interrupted'));
			} else if (s.state === 'IDLE' || s.state === 'IDLE_CLEAR_TO_START') {
				// Zurückgesetzt: vorhandene Ergebnisse sichern, sofort beenden
				out.push(this.finish(now, cur.finished ? 'finished' : 'aborted'));
			} else {
				cur.last = s;
				cur.lastTimer = Math.max(cur.lastTimer, s.currentTime);
				// Kletterbeginn nur mit gesetztem Timer berechnen
				if (s.state === 'RUNNING' && cur.climbStartAt === null && s.currentTime > 0)
					cur.climbStartAt = now - Math.max(0, s.currentTime - START_SEQUENCE_MS);
				const participating = s.lanes.filter((l) => l.state !== 'DISABLED');
				// Bahn ausgeschaltet: fertig, sobald alle eingeschalteten Bahnen fertig sind
				// (die Zeitmessung wartet sonst auf die leere Bahn)
				const activeDone =
					this.off.size > 0 &&
					participating.length > 0 &&
					participating.every(
						// nach einem Fehlstart wird im Training oft weitergeklettert → abwarten
						(l) =>
							isTerminalLane(l.state) && l.state !== 'FALSE_START' && l.state !== 'FALSE_START_TIE'
					);
				if ((DONE.has(s.state) || activeDone) && !cur.finished) {
					cur.finished = s;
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
				startedAgain ||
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
		if (now >= climbStart + this.timeoutMs)
			return [this.finish(now, cur.finished ? 'finished' : 'timeout')];
		return [];
	}

	/** Von außen beenden (von Hand, Kamera-Fehler, Seite wird verlassen …). */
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
