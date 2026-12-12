import { describe, expect, it } from 'vitest';
import { RaceRecorder, type RecorderCommand } from './race.ts';
import {
	decodeRaceFullState,
	decodeSystemInfo,
	LANE_STATES,
	RACE_STATES,
	reactionFromRaw,
	type LaneState,
	type RaceSnapshot
} from './scstw.ts';

// --- kleiner Protobuf-Schreiber für Testnachrichten -----------------------------------
const varint = (n: number) => {
	const out: number[] = [];
	do {
		let b = n % 128;
		n = Math.floor(n / 128);
		if (n) b |= 0x80;
		out.push(b);
	} while (n);
	return out;
};
const vField = (no: number, v: number) => (v ? [...varint(no * 8), ...varint(v)] : []);
const lField = (no: number, bytes: number[]) => [
	...varint(no * 8 + 2),
	...varint(bytes.length),
	...bytes
];

type Mode = 'training' | 'competition' | 'sor';
function lane(state: LaneState, reaction = 0, climbing = 0, mode: Mode = 'training', calc = false) {
	const extra =
		mode === 'training'
			? lField(4, lField(1, vField(2, calc ? 1 : 0)))
			: mode === 'sor'
				? lField(4, lField(3, vField(1, 1200)))
				: [];
	return [
		...vField(1, LANE_STATES.indexOf(state as (typeof LANE_STATES)[number])),
		...vField(2, reaction),
		...vField(3, climbing),
		...extra
	];
}
function race(state: (typeof RACE_STATES)[number], lanes: number[][], timer = 0) {
	return new Uint8Array([
		...vField(1, RACE_STATES.indexOf(state)),
		...lanes.flatMap((l) => lField(2, l)),
		...vField(3, timer)
	]);
}
const snap = (state: (typeof RACE_STATES)[number], lanes: number[][], timer = 0): RaceSnapshot =>
	decodeRaceFullState(race(state, lanes, timer));

describe('ScStw-Protokoll', () => {
	it('dekodiert RaceFullState mit Bahnen, Zeiten und Modus', () => {
		const s = snap(
			'FINISHED',
			[lane('FINISHED_WINNER', 3152, 5610), lane('FINISHED', 3201, 6012)],
			9800
		);
		expect(s.state).toBe('FINISHED');
		expect(s.mode).toBe('training_classic');
		expect(s.currentTime).toBe(9800);
		expect(s.lanes.map((l) => [l.state, l.reactionTime, l.climbingTime])).toEqual([
			['FINISHED_WINNER', 3152, 5610],
			['FINISHED', 3201, 6012]
		]);
	});

	it('erkennt Modi: Wettkampf, Start beim Loslassen', () => {
		expect(snap('IDLE', [lane('IDLE', 0, 0, 'competition')]).mode).toBe('competition_classic');
		expect(snap('IDLE', [lane('IDLE', 0, 0, 'sor')]).mode).toBe('start_on_release');
	});

	it('dekodiert SystemInfo', () => {
		const app = [
			...lField(1, [...new TextEncoder().encode('ScStw')]),
			...lField(2, [...new TextEncoder().encode('1.4.0')]),
			...lField(4, [...new TextEncoder().encode('abc123')])
		];
		expect(decodeSystemInfo(new Uint8Array(lField(1, app)))).toMatchObject({
			name: 'ScStw',
			version: '1.4.0',
			publicKeyDigests: ['abc123']
		});
	});

	it('rechnet Reaktionszeiten laut Spezifikation um (Rohwert − 3000 ms)', () => {
		expect(reactionFromRaw(3127)).toBe(127);
		expect(reactionFromRaw(2950)).toBe(-50);
		expect(reactionFromRaw(0)).toBeNull();
	});
});

// --- Aufnahme-Logik -----------------------------------------------------------------
function recorder() {
	let n = 0;
	const r = new RaceRecorder({ newId: () => `rec-${++n}` });
	r.setArmed(true);
	return r;
}
const starts = (cmds: RecorderCommand[]) => cmds.filter((c) => c.type === 'start');
const stops = (cmds: RecorderCommand[]) =>
	cmds.flatMap((c) => (c.type === 'stop' ? [c.recording] : []));

describe('Aufnahme starten und beenden', () => {
	it('Zwei Bahnen: Start bei STARTING, A früher fertig, Ende 1 s nach B', () => {
		const r = recorder();
		const two = (a: number[], b: number[]) => [a, b];
		expect(
			r.onSnapshot(
				snap('IDLE_CLEAR_TO_START', two(lane('IDLE_FOOT_DOWN'), lane('IDLE_FOOT_DOWN'))),
				0
			)
		).toEqual([]);
		expect(
			starts(
				r.onSnapshot(
					snap('STARTING', two(lane('READY_FOOT_DOWN'), lane('READY_FOOT_DOWN')), 50),
					1000
				)
			)
		).toEqual([{ type: 'start', id: 'rec-1', startedAt: 950 }]);
		r.onSnapshot(snap('RUNNING', two(lane('RUNNING', 3140), lane('RUNNING', 3180)), 3300), 4250);
		// A fertig, B läuft noch → weiter aufnehmen
		expect(
			r.onSnapshot(
				snap('RUNNING', two(lane('FINISHED', 3140, 5700), lane('RUNNING', 3180)), 8800),
				9750
			)
		).toEqual([]);
		expect(r.tick(12_000)).toEqual([]);
		r.onSnapshot(
			snap(
				'FINISHED',
				two(lane('FINISHED_WINNER', 3140, 5700), lane('FINISHED', 3180, 6400)),
				9500
			),
			12_100
		);
		expect(r.tick(12_900)).toEqual([]); // Nachlauf
		const [rec] = stops(r.tick(13_100));
		expect(rec).toMatchObject({ id: 'rec-1', endReason: 'finished', mode: 'training_classic' });
		expect(rec.lanes.map((l) => [l.lane, l.status, l.timeMs, l.reactionMs])).toEqual([
			[0, 'valid', 5700, 140],
			[1, 'valid', 6400, 180]
		]);
	});

	it('Eine Bahn: deaktivierte Bahn wird nicht zum Run', () => {
		const r = recorder();
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('DISABLED')], 10), 0);
		r.onSnapshot(
			snap('FINISHED', [lane('FINISHED_WINNER', 3120, 5500), lane('DISABLED')], 8600),
			8600
		);
		const [rec] = stops(r.tick(9700));
		expect(rec.lanes).toHaveLength(1);
		expect(rec.lanes[0]).toMatchObject({ lane: 0, status: 'valid', timeMs: 5500, reactionMs: 120 });
	});

	it('Fehlstart: sofort beenden, Reaktionszeit negativ, keine erfundene Zeit', () => {
		const r = recorder();
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('DISABLED')], 10), 0);
		const [rec] = stops(
			r.onSnapshot(snap('FINISHED', [lane('FALSE_START', 2900), lane('DISABLED')], 2900), 2900)
		);
		expect(rec.lanes[0]).toMatchObject({ status: 'false_start', reactionMs: -100, timeMs: null });
	});

	it('Fehlstart einer Bahn, andere klettert: Nachlauf wie normal', () => {
		const r = recorder();
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('READY_FOOT_DOWN')], 10), 0);
		expect(
			stops(
				r.onSnapshot(
					snap('FINISHED', [lane('FALSE_START', 3050), lane('FINISHED', 3200, 6100)], 9200),
					9200
				)
			)
		).toEqual([]);
		const [rec] = stops(r.tick(10_300));
		expect(rec.lanes.map((l) => l.status)).toEqual(['false_start', 'valid']);
	});

	it('Abbruch (Reset während des Laufs): sofort beenden, Bahnen ohne Ergebnis', () => {
		const r = recorder();
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('DISABLED')], 10), 0);
		r.onSnapshot(snap('RUNNING', [lane('RUNNING', 3150), lane('DISABLED')], 4000), 4000);
		const [rec] = stops(r.onSnapshot(snap('IDLE', [lane('IDLE'), lane('DISABLED')]), 6000));
		expect(rec.endReason).toBe('aborted');
		expect(rec.lanes[0]).toMatchObject({ status: 'unfinished', reactionMs: 150, timeMs: null });
	});

	it('Zeitlimit: höchstens 15 s ab Kletterbeginn, gilt als Sturz, keine Zeit erfunden', () => {
		const r = recorder();
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('DISABLED')], 10), 0);
		r.onSnapshot(snap('RUNNING', [lane('RUNNING', 3160), lane('DISABLED')], 3010), 3000);
		r.setTimeoutMs(60_000); // mehr als 15 s geht nicht
		expect(r.tick(17_900)).toEqual([]);
		const [rec] = stops(r.tick(18_010));
		expect(rec.endReason).toBe('timeout');
		expect(rec.lanes[0]).toMatchObject({ status: 'fall', timeMs: null, reactionMs: 160 });
	});

	it('Fall wird als Fall übernommen', () => {
		const r = recorder();
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('DISABLED')], 10), 0);
		r.onSnapshot(snap('FINISHED', [lane('FALL', 3170, 0), lane('DISABLED')], 6000), 6000);
		const [rec] = stops(r.tick(7100));
		expect(rec.lanes[0]).toMatchObject({ status: 'fall', timeMs: null, reactionMs: 170 });
	});

	it('Neues Rennen während des Nachlaufs: altes abschließen, neues starten', () => {
		const r = recorder();
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('DISABLED')], 10), 0);
		r.onSnapshot(snap('FINISHED', [lane('FINISHED', 3100, 5000), lane('DISABLED')], 8000), 8000);
		const cmds = r.onSnapshot(
			snap('STARTING', [lane('READY_FOOT_DOWN'), lane('DISABLED')], 20),
			8500
		);
		expect(stops(cmds)[0]).toMatchObject({ id: 'rec-1', endReason: 'finished' });
		expect(starts(cmds)).toHaveLength(1);
	});

	it('Verpasste Übergänge: neuer Timer bei laufender Aufnahme = neues Rennen, Daten nicht vermischt', () => {
		const r = recorder();
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('DISABLED')], 10), 0);
		r.onSnapshot(snap('RUNNING', [lane('RUNNING', 3100), lane('DISABLED')], 9000), 9000);
		// FINISHED, Reset und neuer Start wurden nicht empfangen
		const cmds = r.onSnapshot(
			snap('RUNNING', [lane('RUNNING', 3200), lane('DISABLED')], 3400),
			14_000
		);
		const [old] = stops(cmds);
		expect(old).toMatchObject({ id: 'rec-1', endReason: 'interrupted' });
		expect(old.lanes[0]).toMatchObject({ status: 'unfinished', reactionMs: 100 });
		expect(starts(cmds)[0]).toMatchObject({ id: 'rec-2' });
	});

	it('Timer-Aussetzer (0 oder kleine Rücksprünge) teilen das Video nicht', () => {
		const r = recorder();
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('READY_FOOT_DOWN')], 10), 0);
		r.onSnapshot(snap('RUNNING', [lane('RUNNING', 3100), lane('RUNNING', 3150)], 5000), 5000);
		// Meldung ohne Timer (Protobuf lässt 0 weg) und ein kleiner Rücksprung
		const a = r.onSnapshot(snap('RUNNING', [lane('RUNNING', 3100), lane('RUNNING', 3150)]), 5300);
		const b = r.onSnapshot(
			snap('RUNNING', [lane('FINISHED', 3100, 4800), lane('RUNNING', 3150)], 3500),
			7900
		);
		expect([...a, ...b]).toEqual([]);
		expect(r.recordingId).toBe('rec-1');
		r.onSnapshot(
			snap('FINISHED', [lane('FINISHED', 3100, 4800), lane('FINISHED', 3150, 5600)], 8600),
			8600
		);
		const done = stops(r.tick(9700));
		expect(done).toHaveLength(1);
		expect(done[0].lanes.map((l) => l.timeMs)).toEqual([4800, 5600]);
	});

	it('Startsequenz beginnt erneut während einer Aufnahme: altes beenden, neues starten', () => {
		const r = recorder();
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('DISABLED')], 10), 0);
		r.onSnapshot(snap('RUNNING', [lane('RUNNING', 3100), lane('DISABLED')], 6000), 6000);
		const cmds = r.onSnapshot(
			snap('STARTING', [lane('READY_FOOT_DOWN'), lane('DISABLED')], 40),
			9000
		);
		expect(stops(cmds)[0]).toMatchObject({ id: 'rec-1', endReason: 'interrupted' });
		expect(starts(cmds)[0]).toMatchObject({ id: 'rec-2' });
	});

	it('Einstellbares Zeitlimit (z. B. 10 s nach Kletterbeginn)', () => {
		const r = recorder();
		r.setTimeoutMs(10_000);
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('DISABLED')], 10), 0);
		r.onSnapshot(snap('RUNNING', [lane('RUNNING', 3160), lane('DISABLED')], 3010), 3000);
		expect(r.tick(12_900)).toEqual([]);
		const [rec] = stops(r.tick(13_010));
		expect(rec).toMatchObject({ endReason: 'timeout' });
		expect(rec.lanes[0]).toMatchObject({
			status: 'fall',
			timeMs: null,
			note: 'Automatisch gestoppt – als Sturz gewertet'
		});
	});

	it('Von Hand stoppen: Aufnahme endet, keine neue im selben Lauf', () => {
		const r = recorder();
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('DISABLED')], 10), 0);
		r.onSnapshot(snap('RUNNING', [lane('RUNNING', 3160), lane('DISABLED')], 5000), 5000);
		const [rec] = stops(r.stop(6000, 'manual'));
		expect(rec).toMatchObject({ id: 'rec-1', endReason: 'manual' });
		expect(rec.lanes[0]).toMatchObject({
			status: 'unfinished',
			note: 'Aufnahme von Hand gestoppt'
		});
		expect(
			r.onSnapshot(snap('RUNNING', [lane('RUNNING', 3160), lane('DISABLED')], 7000), 7000)
		).toEqual([]);
		expect(r.recording).toBe(false);
	});

	it('Reconnect mitten im Rennen: keine neue Aufnahme, laufende geht weiter', () => {
		const r = recorder();
		// Verbindung erst während RUNNING → nicht mittendrin starten
		expect(
			r.onSnapshot(snap('RUNNING', [lane('RUNNING', 3100), lane('DISABLED')], 5000), 0)
		).toEqual([]);
		r.onSnapshot(snap('IDLE', [lane('IDLE'), lane('DISABLED')]), 8000);
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('DISABLED')], 30), 9000);
		r.onDisconnect();
		// nach dem Reconnect derselbe Lauf (Timer läuft weiter) → keine zweite Aufnahme
		const cmds = r.onSnapshot(
			snap('RUNNING', [lane('RUNNING', 3150), lane('DISABLED')], 4000),
			13_000
		);
		expect(starts(cmds)).toEqual([]);
		expect(r.recordingId).toBe('rec-1');
	});

	it('Nicht scharf (keine Teilnehmer): keine Aufnahme; laufende wird normal beendet', () => {
		const r = recorder();
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('DISABLED')], 10), 0);
		r.setArmed(false); // letzter Teilnehmer geht während der Aufnahme
		r.onSnapshot(snap('FINISHED', [lane('FINISHED', 3100, 5000), lane('DISABLED')], 8000), 8000);
		expect(stops(r.tick(9100))).toHaveLength(1);
		r.onSnapshot(snap('IDLE', [lane('IDLE'), lane('DISABLED')]), 10_000);
		expect(
			r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('DISABLED')], 10), 11_000)
		).toEqual([]);
	});

	it('Start beim Loslassen: keine Aufnahme; Wechsel während Aufnahme beendet sie', () => {
		const r = recorder();
		expect(r.onSnapshot(snap('STARTING', [lane('RUNNING_FOOT_DOWN', 0, 0, 'sor')], 10), 0)).toEqual(
			[]
		);
		r.onSnapshot(snap('IDLE', [lane('IDLE')]), 1000);
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN')], 10), 2000);
		const [rec] = stops(r.onSnapshot(snap('RUNNING', [lane('RUNNING', 0, 0, 'sor')], 4000), 6000));
		expect(rec.endReason).toBe('unsupported');
		// zurück im unterstützten Modus → wieder aufnahmebereit
		r.onSnapshot(snap('IDLE', [lane('IDLE')]), 7000);
		expect(
			starts(r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN')], 10), 8000))
		).toHaveLength(1);
	});

	it('Wildcard ohne Reaktionszeit wird als „unsicher“ markiert, nicht verworfen', () => {
		const r = recorder();
		r.onSnapshot(snap('STARTING', [lane('READY_FOOT_DOWN'), lane('READY_FOOT_DOWN')], 10), 0);
		const [rec] = stops(
			r.onSnapshot(snap('FINISHED', [lane('FALSE_START', 2800), lane('WILDCARD')], 2800), 2800)
		);
		expect(rec.lanes).toHaveLength(2);
		expect(rec.lanes[1]).toMatchObject({ status: 'unfinished', uncertain: true });
	});
});

describe('Bahn ausgeschaltet', () => {
	it('Bahn B aus: nur A wird zugeordnet, Stopp sobald A fertig ist', () => {
		const r = recorder();
		r.setLanes({ a: true, b: false });
		const two = (a: number[], b: number[]) => [a, b];
		r.onSnapshot(snap('IDLE_CLEAR_TO_START', two(lane('IDLE_FOOT_DOWN'), lane('IDLE'))), 0);
		expect(
			starts(r.onSnapshot(snap('STARTING', two(lane('READY_FOOT_DOWN'), lane('IDLE')), 50), 1000))
		).toHaveLength(1);
		r.onSnapshot(snap('RUNNING', two(lane('RUNNING', 3140), lane('IDLE')), 3300), 4250);
		// A im Ziel, Zeitmessung wartet auf die leere Bahn B (Rennen läuft weiter)
		r.onSnapshot(snap('RUNNING', two(lane('FINISHED', 3140, 5700), lane('IDLE')), 8800), 9750);
		expect(r.tick(10_500)).toEqual([]); // Nachlauf
		const [rec] = stops(r.tick(10_800));
		expect(rec.endReason).toBe('finished');
		expect(rec.lanes.map((l) => [l.lane, l.status, l.timeMs])).toEqual([[0, 'valid', 5700]]);
	});

	it('nach Fehlstart auf der aktiven Bahn wird weiter aufgenommen', () => {
		const r = recorder();
		r.setLanes({ a: false, b: true });
		const two = (a: number[], b: number[]) => [a, b];
		r.onSnapshot(snap('STARTING', two(lane('IDLE'), lane('READY_FOOT_DOWN')), 50), 1000);
		expect(
			r.onSnapshot(snap('RUNNING', two(lane('IDLE'), lane('FALSE_START', 2900)), 3300), 4250)
		).toEqual([]);
		expect(r.tick(8000)).toEqual([]);
		expect(r.recording).toBe(true);
	});
});
