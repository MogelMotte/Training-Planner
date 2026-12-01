/**
 * ScStw-Zeitmessung (Protokoll V2, https://github.com/Itsblue/scstw-proto-spec):
 * BLE-Kennungen, Dekodieren der Protobuf-Nachrichten und Umrechnen der Bahn-Ergebnisse
 * in das Run-Modell der App. Reiner Code ohne Browser-APIs – auf dem Server und in Tests nutzbar.
 *
 * Die Kamera-Station liest nur mit (Race full state lesen + Benachrichtigungen),
 * sie schreibt nie auf die Command-Characteristic.
 */

export const SCSTW_DEVICE_NAME = 'ScStw';
export const SCSTW_SERVICE = '97ed638a-690f-4ce4-bb12-d9c4e0010000';
export const SCSTW_RACE_STATE = '97ed638a-690f-4ce4-bb12-d9c4e0010001';
export const SCSTW_SYSTEM_INFO = '97ed638a-690f-4ce4-bb12-d9c4e0010004';

/** Startsequenz: alle Zeiten der Zeitmessung laufen ab Beginn der Startsequenz (3 Pieptöne). */
export const START_SEQUENCE_MS = 3000;

export const RACE_STATES = [
	'IDLE',
	'IDLE_CLEAR_TO_START',
	'STARTING',
	'RUNNING',
	'FINISHED',
	'FINISHED_MUTED'
] as const;
export type RaceState = (typeof RACE_STATES)[number];

export const LANE_STATES = [
	'IDLE',
	'IDLE_FOOT_DOWN',
	'READY_FOOT_DOWN',
	'RUNNING_FOOT_DOWN',
	'RUNNING',
	'FALSE_START',
	'FALSE_START_TIE',
	'WILDCARD',
	'FINISHED',
	'FINISHED_WINNER',
	'FINISHED_TIE',
	'FALL',
	'DISABLED'
] as const;
export type LaneState = (typeof LANE_STATES)[number] | 'UNKNOWN';

/** Modus laut `LaneExtraState` (oneof). Ohne Zusatzzustand: klassischer Wettkampfmodus. */
export type RaceMode =
	'training_classic' | 'competition_classic' | 'relay' | 'start_on_release' | 'unknown';

export const SUPPORTED_MODES: RaceMode[] = ['training_classic', 'competition_classic'];
export const isSupportedMode = (m: RaceMode) => SUPPORTED_MODES.includes(m);

export const MODE_LABELS: Record<RaceMode, string> = {
	training_classic: 'Training klassisch',
	competition_classic: 'Wettkampf klassisch',
	relay: 'Staffel',
	start_on_release: 'Training „Start beim Loslassen“',
	unknown: 'Unbekannter Modus'
};

export interface LaneSnapshot {
	state: LaneState;
	/** Rohwert ab Beginn der Startsequenz in ms, 0 = noch nicht gemessen */
	reactionTime: number;
	/** Kletterzeit ab drittem Piepton in ms, 0 = noch nicht gemessen */
	climbingTime: number;
	extra: 'none' | 'training_classic' | 'relay' | 'start_on_release';
	/** Training klassisch: Zeit wurde nach einem Fehlstart nur berechnet */
	timeIsCalculated: boolean;
}

export interface RaceSnapshot {
	state: RaceState | 'UNKNOWN';
	lanes: LaneSnapshot[];
	/** Renn-Timer in ms (läuft ab Beginn der Startsequenz) */
	currentTime: number;
	mode: RaceMode;
}

// ---------------------------------------------------------------------------------------
// Minimaler Protobuf-Leser (nur was die ScStw-Nachrichten brauchen)
// ---------------------------------------------------------------------------------------

type Field = { no: number; wire: number; value: number | Uint8Array };

function readVarint(buf: Uint8Array, pos: number): [number, number] {
	let result = 0;
	let shift = 1;
	for (let i = 0; i < 10; i++) {
		if (pos >= buf.length) throw new Error('Protobuf: Varint abgeschnitten');
		const b = buf[pos++];
		result += (b & 0x7f) * shift;
		if (!(b & 0x80)) return [result, pos];
		shift *= 128;
	}
	throw new Error('Protobuf: Varint zu lang');
}

function fields(buf: Uint8Array): Field[] {
	const out: Field[] = [];
	let pos = 0;
	while (pos < buf.length) {
		const [key, p1] = readVarint(buf, pos);
		pos = p1;
		const no = Math.floor(key / 8);
		const wire = key & 7;
		if (wire === 0) {
			const [v, p2] = readVarint(buf, pos);
			out.push({ no, wire, value: v });
			pos = p2;
		} else if (wire === 2) {
			const [len, p2] = readVarint(buf, pos);
			if (p2 + len > buf.length) throw new Error('Protobuf: Feld abgeschnitten');
			out.push({ no, wire, value: buf.subarray(p2, p2 + len) });
			pos = p2 + len;
		} else if (wire === 5) {
			pos += 4; // fixed32 – kommt hier nicht vor, überspringen
		} else if (wire === 1) {
			pos += 8; // fixed64 – überspringen
		} else throw new Error(`Protobuf: unbekannter Wire-Typ ${wire}`);
	}
	return out;
}

const num = (f: Field | undefined) => (f && typeof f.value === 'number' ? f.value : 0);
const bytes = (f: Field | undefined) =>
	f && f.value instanceof Uint8Array ? f.value : new Uint8Array();

function decodeLane(buf: Uint8Array): LaneSnapshot {
	const fs = fields(buf);
	const stateNo = num(fs.find((f) => f.no === 1));
	const extraField = fs.find((f) => f.no === 4);
	let extra: LaneSnapshot['extra'] = 'none';
	let timeIsCalculated = false;
	if (extraField) {
		const ex = fields(bytes(extraField));
		const which = ex.find((f) => f.wire === 2);
		if (which?.no === 1) {
			extra = 'training_classic';
			timeIsCalculated = num(fields(bytes(which)).find((f) => f.no === 2)) === 1;
		} else if (which?.no === 2) extra = 'relay';
		else if (which?.no === 3) extra = 'start_on_release';
	}
	return {
		state: LANE_STATES[stateNo] ?? 'UNKNOWN',
		reactionTime: num(fs.find((f) => f.no === 2)),
		climbingTime: num(fs.find((f) => f.no === 3)),
		extra,
		timeIsCalculated
	};
}

/** Modus aus den Zusatzzuständen der Bahnen ableiten. */
export function modeOf(lanes: LaneSnapshot[]): RaceMode {
	const kinds = new Set(lanes.map((l) => l.extra));
	if (kinds.has('start_on_release')) return 'start_on_release';
	if (kinds.has('relay')) return 'relay';
	if (kinds.has('training_classic')) return 'training_classic';
	return lanes.length ? 'competition_classic' : 'unknown';
}

/** `RaceFullState` (bare Protobuf, wie von der BLE-Characteristic geliefert). */
export function decodeRaceFullState(data: Uint8Array | ArrayBuffer | DataView): RaceSnapshot {
	const buf =
		data instanceof Uint8Array
			? data
			: data instanceof DataView
				? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
				: new Uint8Array(data);
	const fs = fields(buf);
	const lanes = fs.filter((f) => f.no === 2).map((f) => decodeLane(bytes(f)));
	return {
		state: RACE_STATES[num(fs.find((f) => f.no === 1))] ?? 'UNKNOWN',
		lanes,
		currentTime: num(fs.find((f) => f.no === 3)),
		mode: modeOf(lanes)
	};
}

/** `SystemInfo` → Name, Version und Schlüssel-Fingerprints (zur Wiedererkennung der Anlage). */
export function decodeSystemInfo(data: Uint8Array | ArrayBuffer | DataView) {
	const buf =
		data instanceof Uint8Array
			? data
			: data instanceof DataView
				? new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
				: new Uint8Array(data);
	const app = fields(bytes(fields(buf).find((f) => f.no === 1)));
	const text = (f: Field | undefined) => new TextDecoder().decode(bytes(f));
	return {
		name: text(app.find((f) => f.no === 1)),
		version: text(app.find((f) => f.no === 2)),
		sha256: text(app.find((f) => f.no === 3)),
		publicKeyDigests: app.filter((f) => f.no === 4).map((f) => text(f))
	};
}

// ---------------------------------------------------------------------------------------
// Bahn-Ergebnisse → Run-Modell der App
// ---------------------------------------------------------------------------------------

/** Endzustände einer Bahn (Bahn ist fertig, nichts ändert sich mehr). */
export const TERMINAL_LANE_STATES: LaneState[] = [
	'FALSE_START',
	'FALSE_START_TIE',
	'WILDCARD',
	'FINISHED',
	'FINISHED_WINNER',
	'FINISHED_TIE',
	'FALL',
	'DISABLED'
];
export const isTerminalLane = (s: LaneState) => TERMINAL_LANE_STATES.includes(s);

/** Bahn ohne Kletterversuch (Fehlstart oder Wildcard) */
export const isNoClimbLane = (s: LaneState) =>
	s === 'FALSE_START' || s === 'FALSE_START_TIE' || s === 'WILDCARD';

export type EndReason =
	'finished' | 'aborted' | 'timeout' | 'interrupted' | 'unsupported' | 'manual';

export type RunResultStatus = 'valid' | 'fall' | 'false_start' | 'unfinished';

export interface LaneResult {
	/** 0 = Bahn A, 1 = Bahn B */
	lane: number;
	state: LaneState;
	status: RunResultStatus;
	timeMs: number | null;
	reactionMs: number | null;
	note: string | null;
	/** Nicht sicher, ob auf dieser Bahn überhaupt jemand geklettert ist */
	uncertain: boolean;
}

export const laneName = (lane: number) => (lane === 0 ? 'A' : lane === 1 ? 'B' : String(lane + 1));

/**
 * Reaktionszeit relativ zum dritten Piepton: Rohwert − 3000 ms (laut Spezifikation).
 * 0 heißt „nicht gemessen“ → null. Negativ = vor dem Signal losgelassen (Fehlstart).
 */
export function reactionFromRaw(raw: number): number | null {
	if (!raw) return null;
	return raw - START_SEQUENCE_MS;
}

const END_NOTES: Record<EndReason, string> = {
	finished: 'Kein Ergebnis von der Zeitmessung',
	aborted: 'Lauf abgebrochen (Zeitmessung zurückgesetzt)',
	timeout: 'Kein Ergebnis bis zum automatischen Stopp',
	interrupted: 'Neuer Lauf gestartet, bevor ein Ergebnis kam',
	unsupported: 'Aufnahme beendet: Modus nicht unterstützt',
	manual: 'Aufnahme von Hand gestoppt'
};

/**
 * Ergebnis einer Bahn. `null` = Bahn nimmt nicht teil (deaktiviert).
 * Erfundene Zeiten gibt es nicht: fehlt ein Wert, bleibt er leer.
 */
export function laneResult(l: LaneSnapshot, lane: number, reason: EndReason): LaneResult | null {
	if (l.state === 'DISABLED') return null;
	const reactionMs = reactionFromRaw(l.reactionTime);
	const base = { lane, state: l.state, reactionMs, uncertain: false };
	switch (l.state) {
		case 'FINISHED':
		case 'FINISHED_WINNER':
		case 'FINISHED_TIE':
			return l.climbingTime > 0
				? { ...base, status: 'valid', timeMs: l.climbingTime, note: null }
				: { ...base, status: 'unfinished', timeMs: null, note: 'Ziel ohne Zeit gemeldet' };
		case 'FALL':
			return { ...base, status: 'fall', timeMs: null, note: null };
		case 'FALSE_START':
		case 'FALSE_START_TIE': {
			const calc = l.climbingTime > 0 && l.timeIsCalculated;
			return {
				...base,
				status: 'false_start',
				// im Training läuft man nach einem Fehlstart oft weiter: Zeit nur, wenn die Anlage sie liefert
				timeMs: l.climbingTime > 0 ? l.climbingTime : null,
				note: calc ? 'Zeit nach Fehlstart berechnet' : null
			};
		}
		case 'WILDCARD':
			return {
				...base,
				status: 'unfinished',
				timeMs: null,
				note: 'Wildcard – Fehlstart auf der anderen Bahn',
				// ohne Reaktionszeit lässt sich nicht sagen, ob hier jemand stand
				uncertain: reactionMs === null
			};
		default: {
			const neverStarted = l.state === 'IDLE' && !l.reactionTime && !l.climbingTime;
			// Automatischer Stopp nach der eingestellten Kletterzeit: wer noch „läuft“, ist gestürzt
			// (die Zeitmessung bekommt einen Sturz nicht immer mit, z. B. allein im Training)
			if (reason === 'timeout' && !neverStarted)
				return {
					...base,
					status: 'fall',
					timeMs: null,
					note: 'Automatisch gestoppt – als Sturz gewertet'
				};
			// Nicht abgeschlossen (Abbruch, von Hand gestoppt, …)
			return {
				...base,
				status: 'unfinished',
				timeMs: null,
				note: END_NOTES[reason],
				uncertain: neverStarted
			};
		}
	}
}

/** Alle teilnehmenden Bahnen eines Rennens. */
export function raceLaneResults(s: RaceSnapshot, reason: EndReason): LaneResult[] {
	return s.lanes.map((l, i) => laneResult(l, i, reason)).filter((r): r is LaneResult => r !== null);
}
