import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UserError } from '../errors.ts';
import { setupTestDb } from '../testing/db.ts';
import { createTraining, type TrainingInput } from './events.ts';
import {
	addRun,
	canViewStats,
	computeStats,
	deleteRun,
	listAthleteRuns,
	listEventRuns,
	updateRun,
	type RunInput
} from './runs.ts';
import { createGroup, listIncomingRequests, respondToRequest, sendAthleteRequest } from './team.ts';
import type { User } from './users.ts';

let t: Awaited<ReturnType<typeof setupTestDb>>;
let coach: User, other: User, mia: User, leo: User, outsider: User;
let wallDay1: string, wallDay2: string, kraft: string;

async function connect(c: User, a: User, g: string | null) {
	await sendAthleteRequest(t.db, c, `${a.name}#${a.tag}`, g);
	const [req] = await listIncomingRequests(t.db, a.id);
	await respondToRequest(t.db, a, req.id, true);
}

const training = (groupId: string, over: Partial<TrainingInput>): TrainingInput => ({
	groupId,
	category: 'wand',
	title: '',
	location: '',
	date: '2026-12-01',
	startTime: '',
	endTime: '',
	plan: '',
	allAthletes: true,
	athleteIds: [],
	exercises: [],
	extraDates: [],
	...over
});

const run = (athleteId: string, over: Partial<RunInput> = {}): RunInput => ({
	athleteId,
	status: 'valid',
	timeMs: 6000,
	reactionMs: 150,
	fallPart: '',
	lane: '',
	note: '',
	...over
});

beforeAll(async () => {
	t = await setupTestDb();
	coach = await t.user('Coach', 'coach');
	other = await t.user('Anderer', 'coach');
	mia = await t.user('Mia', 'athlete');
	leo = await t.user('Leo', 'athlete');
	outsider = await t.user('Out', 'athlete');
	const g = await createGroup(t.db, coach, 'Kader');
	await connect(coach, mia, g);
	await connect(coach, leo, g);
	[wallDay1] = await createTraining(t.db, coach, training(g, { date: '2026-12-01' }));
	[wallDay2] = await createTraining(t.db, coach, training(g, { date: '2026-12-08' }));
	[kraft] = await createTraining(
		t.db,
		coach,
		training(g, { category: 'kraft', date: '2026-12-02' })
	);
}, 30_000);

afterAll(async () => {
	await t?.dispose();
});

describe('Runs eintragen', () => {
	it('Athlet:in nur für sich, Coach für verbundene, Fremde gar nicht', async () => {
		await addRun(t.db, mia, wallDay1, run(mia.id, { timeMs: 6200 }));
		await expect(addRun(t.db, mia, wallDay1, run(leo.id))).rejects.toThrow(UserError);
		await addRun(t.db, coach, wallDay1, run(leo.id, { timeMs: 7000 }));
		await expect(addRun(t.db, other, wallDay1, run(mia.id))).rejects.toThrow(UserError);
		await expect(addRun(t.db, outsider, wallDay1, run(outsider.id))).rejects.toThrow(UserError);
		await expect(addRun(t.db, mia, kraft, run(mia.id))).rejects.toThrow(/Wand/);
	});

	it('prüft Status und Zeiten', async () => {
		await expect(addRun(t.db, mia, wallDay1, run(mia.id, { timeMs: null }))).rejects.toThrow(
			/Laufzeit/
		);
		await expect(addRun(t.db, mia, wallDay1, run(mia.id, { reactionMs: -20 }))).rejects.toThrow(
			/Reaktionszeit/
		);
		// Fall: Zeit wird verworfen, Wandpart gespeichert
		await addRun(
			t.db,
			mia,
			wallDay1,
			run(mia.id, { status: 'fall', timeMs: 5000, fallPart: 'leiter' })
		);
		// Fehlstart: negative Reaktion erlaubt
		await addRun(
			t.db,
			mia,
			wallDay1,
			run(mia.id, { status: 'false_start', timeMs: null, reactionMs: -40 })
		);
		const runs = (await listEventRuns(t.db, wallDay1)).filter((r) => r.athlete_id === mia.id);
		expect(runs.map((r) => r.number)).toEqual([1, 2, 3]);
		expect(runs[1]).toMatchObject({ status: 'fall', time_ms: null, fall_part: 'leiter' });
		expect(runs[2]).toMatchObject({ status: 'false_start', reaction_ms: -40 });
	});

	it('erkennt neue PBs (nicht schon beim allerersten Run)', async () => {
		await addRun(t.db, mia, wallDay2, run(mia.id, { timeMs: 6300 }));
		await addRun(t.db, mia, wallDay2, run(mia.id, { timeMs: 6100 }));
		const day2 = (await listEventRuns(t.db, wallDay2)).filter((r) => r.athlete_id === mia.id);
		expect(day2.map((r) => r.is_pb)).toEqual([0, 1]);
		const day1 = (await listEventRuns(t.db, wallDay1)).filter((r) => r.athlete_id === mia.id);
		expect(day1[0].is_pb).toBe(0);
	});

	it('Bearbeiten und Löschen nach denselben Regeln', async () => {
		const leoRun = (await listEventRuns(t.db, wallDay1)).find((r) => r.athlete_id === leo.id)!;
		await expect(updateRun(t.db, mia, leoRun.id, run(leo.id))).rejects.toThrow(UserError);
		await updateRun(t.db, coach, leoRun.id, run(leo.id, { timeMs: 6900, lane: 'links' }));
		expect((await listEventRuns(t.db, wallDay1)).find((r) => r.id === leoRun.id)).toMatchObject({
			time_ms: 6900,
			lane: 'links'
		});
		await expect(deleteRun(t.db, mia, leoRun.id)).rejects.toThrow(UserError);
		await deleteRun(t.db, leo, leoRun.id);
	});
});

describe('Statistik', () => {
	it('nur selbst oder verbundener Coach', async () => {
		expect(await canViewStats(t.db, mia, mia.id)).toBe(true);
		expect(await canViewStats(t.db, coach, mia.id)).toBe(true);
		expect(await canViewStats(t.db, leo, mia.id)).toBe(false);
		expect(await canViewStats(t.db, other, mia.id)).toBe(false);
	});

	it('berechnet PB, Durchschnitt, Reaktion und Fall-Quote', async () => {
		const s = computeStats(await listAthleteRuns(t.db, mia.id, null, '2026-12-31'));
		expect(s.total).toBe(5);
		expect(s.pb).toMatchObject({ time_ms: 6100, date: '2026-12-08' });
		expect(s.avgTime).toBe(Math.round((6200 + 6300 + 6100) / 3));
		expect(s.bestReaction).toBe(150);
		expect(s.fallCount).toBe(1);
		expect(s.fallRate).toBeCloseTo(0.2);
		expect(s.fallsByPart).toEqual({ leiter: 1 });
		expect(s.daily).toEqual([
			{ date: '2026-12-01', time_ms: 6200 },
			{ date: '2026-12-08', time_ms: 6100 }
		]);
		const filtered = computeStats(await listAthleteRuns(t.db, mia.id, '2026-12-05', '2026-12-31'));
		expect(filtered.total).toBe(2);
	});
});

describe('Entlastung', () => {
	it('zählt nicht für PB, Schnitt und Tagesbestzeit, aber eigene Auswertung pro Gewicht', async () => {
		await expect(
			addRun(t.db, mia, wallDay2, run(mia.id, { timeMs: 5000, assistKg: 25 }))
		).rejects.toThrow(/Entlastung/);
		await expect(
			addRun(t.db, mia, wallDay2, run(mia.id, { timeMs: 5000, assistKg: 0 }))
		).rejects.toThrow(/Entlastung/);
		// viel schneller als die PB (6.100), aber mit Entlastung
		await addRun(t.db, mia, wallDay2, run(mia.id, { timeMs: 5200, assistKg: 10 }));
		await addRun(t.db, mia, wallDay2, run(mia.id, { timeMs: 5400, assistKg: 10 }));
		await addRun(t.db, mia, wallDay2, run(mia.id, { timeMs: 5700, assistKg: 5 }));
		const day2 = (await listEventRuns(t.db, wallDay2)).filter((r) => r.athlete_id === mia.id);
		expect(day2.slice(-3).map((r) => [r.assist_kg, r.is_pb])).toEqual([
			[10, 0],
			[10, 0],
			[5, 0]
		]);
		// ein normaler Lauf danach, langsamer als die Entlastungsläufe, aber neue PB
		await addRun(t.db, mia, wallDay2, run(mia.id, { timeMs: 6050 }));
		const last = (await listEventRuns(t.db, wallDay2))
			.filter((r) => r.athlete_id === mia.id)
			.at(-1)!;
		expect(last.is_pb).toBe(1);

		const s = computeStats(await listAthleteRuns(t.db, mia.id, null, '2026-12-31'));
		expect(s.pb?.time_ms).toBe(6050);
		expect(s.daily.find((d) => d.date === '2026-12-08')?.time_ms).toBe(6050);
		expect(s.avgTime).toBe(Math.round((6200 + 6300 + 6100 + 6050) / 4));
		expect(s.assistedCount).toBe(3);
		expect(s.assistByKg).toEqual([
			{ kg: 5, best: 5700, avg: 5700, count: 1 },
			{ kg: 10, best: 5200, avg: 5300, count: 2 }
		]);
		expect(s.assistDaily).toEqual(
			expect.arrayContaining([
				{ date: '2026-12-08', kg: 10, time_ms: 5200 },
				{ date: '2026-12-08', kg: 5, time_ms: 5700 }
			])
		);

		// Entlastung nachträglich entfernen → zählt wieder normal
		const assisted = day2.find((r) => r.assist_kg === 5)!;
		await updateRun(t.db, mia, assisted.id, run(mia.id, { timeMs: 5700, assistKg: null }));
		const s2 = computeStats(await listAthleteRuns(t.db, mia.id, null, '2026-12-31'));
		expect(s2.pb?.time_ms).toBe(5700);
	});
});
