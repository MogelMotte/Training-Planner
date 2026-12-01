/**
 * Runs eintragen, bearbeiten, löschen und auswerten.
 * Rechte:
 * - Sehen: wer die Einheit sehen darf (in Gruppen also alle Mitglieder).
 * - Eintragen/Bearbeiten: Athlet:innen nur eigene Runs, Coaches die Runs verbundener Athlet:innen.
 */
import {
	isLane,
	isRunStatus,
	isWallPart,
	type Lane,
	type RunStatus,
	type WallPart
} from '#lib/runs.ts';
import { MAX_ASSIST_KG, MIN_ASSIST_KG } from '#lib/runs.ts';
import { UserError } from '../errors.ts';
import { isCoachOf } from '../permissions.ts';
import { canViewEvent, getEvent, type EventRow } from './events.ts';
import type { User } from './users.ts';

export interface RunRow {
	id: string;
	event_id: string;
	athlete_id: string;
	athlete_name: string;
	athlete_tag: string;
	number: number;
	status: RunStatus;
	time_ms: number | null;
	reaction_ms: number | null;
	fall_part: WallPart | null;
	lane: Lane | null;
	note: string | null;
	/** Entlastung in kg (null = ohne) */
	assist_kg: number | null;
	is_pb: number;
	created_at: number;
}

/**
 * Läufe mit Entlastung (Gegengewicht) zählen nie als PB und auch nicht als Vergleich.
 * Ein Run ist eine neue PB, wenn es vorher (nach Datum der Einheit, dann Eingabezeit) mindestens
 * einen gültigen Run gab und keiner davon gleich schnell oder schneller war.
 */
const PB_EXPR = `CASE WHEN r.status = 'valid' AND r.time_ms IS NOT NULL AND r.assist_kg IS NULL
	AND EXISTS (SELECT 1 FROM runs p JOIN events pe ON pe.id = p.event_id
		WHERE p.athlete_id = r.athlete_id AND p.status = 'valid' AND p.time_ms IS NOT NULL AND p.assist_kg IS NULL
		AND (pe.date < e.date OR (pe.date = e.date AND (p.created_at < r.created_at OR (p.created_at = r.created_at AND p.id < r.id)))))
	AND NOT EXISTS (SELECT 1 FROM runs p JOIN events pe ON pe.id = p.event_id
		WHERE p.athlete_id = r.athlete_id AND p.status = 'valid' AND p.time_ms <= r.time_ms AND p.assist_kg IS NULL
		AND (pe.date < e.date OR (pe.date = e.date AND (p.created_at < r.created_at OR (p.created_at = r.created_at AND p.id < r.id)))))
	THEN 1 ELSE 0 END`;

export async function listEventRuns(db: D1Database, eventId: string) {
	const { results } = await db
		.prepare(
			`SELECT r.id, r.event_id, r.athlete_id, u.name AS athlete_name, u.tag AS athlete_tag,
				ROW_NUMBER() OVER (PARTITION BY r.athlete_id ORDER BY r.created_at, r.id) AS number,
				r.status, r.time_ms, r.reaction_ms, r.fall_part, r.lane, r.note, r.assist_kg, ${PB_EXPR} AS is_pb, r.created_at
			 FROM runs r JOIN users u ON u.id = r.athlete_id JOIN events e ON e.id = r.event_id
			 WHERE r.event_id = ?
			 ORDER BY u.name_lc, u.tag_lc, r.created_at, r.id`
		)
		.bind(eventId)
		.all<RunRow>();
	return results;
}

async function getRun(db: D1Database, id: string) {
	return db
		.prepare('SELECT id, event_id, athlete_id FROM runs WHERE id = ?')
		.bind(id)
		.first<{ id: string; event_id: string; athlete_id: string }>();
}

/** Darf `user` für `athleteId` Runs dieser Einheit eintragen bzw. bearbeiten? */
export async function canWriteRunFor(db: D1Database, user: User, ev: EventRow, athleteId: string) {
	if (ev.category !== 'wand') return false;
	if (!(await canViewEvent(db, user, ev))) return false;
	if (user.id === athleteId) return user.role === 'athlete';
	return user.role === 'coach' && (await isCoachOf(db, user.id, athleteId));
}

export interface RunInput {
	athleteId: string;
	status: string;
	timeMs: number | null;
	reactionMs: number | null;
	fallPart: string;
	lane: string;
	note: string;
	/** Entlastung in kg, null = ohne */
	assistKg?: number | null;
}

function validateRun(input: RunInput) {
	if (!isRunStatus(input.status)) throw new UserError('Bitte wähl einen Status.');
	const status = input.status;
	const bad = (v: number | null) => v !== null && !Number.isFinite(v);
	if (bad(input.timeMs) || bad(input.reactionMs))
		throw new UserError('Bitte gib die Zeiten als Zahl ein, z. B. 5.130.');

	let timeMs = input.timeMs;
	let reactionMs = input.reactionMs;
	if (status === 'fall') timeMs = null;
	if (status === 'valid' && timeMs === null) throw new UserError('Bitte gib die Laufzeit ein.');
	if (timeMs !== null && (timeMs < 1000 || timeMs > 99_999))
		throw new UserError('Die Laufzeit muss zwischen 1.000 und 99.999 Sekunden liegen.');
	if (reactionMs !== null) {
		const min = status === 'false_start' ? -2000 : 0;
		if (reactionMs < min || reactionMs > 2000)
			throw new UserError(
				status === 'false_start'
					? 'Die Reaktionszeit muss zwischen -2.000 und 2.000 liegen.'
					: 'Die Reaktionszeit muss zwischen 0.000 und 2.000 liegen.'
			);
	}
	if (status === 'valid' && reactionMs !== null && reactionMs < 0) reactionMs = null;

	const fallPart = status === 'fall' && isWallPart(input.fallPart) ? input.fallPart : null;
	const lane = isLane(input.lane) ? input.lane : null;
	const note = input.note.trim().slice(0, 200) || null;
	const assist = input.assistKg ?? null;
	if (
		assist !== null &&
		(!Number.isInteger(assist) || assist < MIN_ASSIST_KG || assist > MAX_ASSIST_KG)
	)
		throw new UserError(
			`Die Entlastung muss zwischen ${MIN_ASSIST_KG} und ${MAX_ASSIST_KG} kg liegen.`
		);
	return { status, timeMs, reactionMs, fallPart, lane, note, assistKg: assist };
}

export async function addRun(db: D1Database, user: User, eventId: string, input: RunInput) {
	const ev = await getEvent(db, eventId);
	if (!ev) throw new UserError('Einheit nicht gefunden.', 404);
	if (ev.category !== 'wand') throw new UserError('Runs gibt es nur bei Wand-Einheiten.');
	if (!(await canWriteRunFor(db, user, ev, input.athleteId)))
		throw new UserError('Du darfst für diese Person keine Runs eintragen.', 403);
	const v = validateRun(input);
	const id = crypto.randomUUID();
	const now = Date.now();
	await db
		.prepare(
			`INSERT INTO runs (id, event_id, athlete_id, status, time_ms, reaction_ms, fall_part, lane, note,
				assist_kg, created_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
		)
		.bind(
			id,
			eventId,
			input.athleteId,
			v.status,
			v.timeMs,
			v.reactionMs,
			v.fallPart,
			v.lane,
			v.note,
			v.assistKg,
			user.id,
			now,
			now
		)
		.run();
	return id;
}

async function requireWritableRun(db: D1Database, user: User, runId: string) {
	const run = await getRun(db, runId);
	const ev = run ? await getEvent(db, run.event_id) : null;
	if (!run || !ev || !(await canWriteRunFor(db, user, ev, run.athlete_id)))
		throw new UserError('Du darfst diesen Run nicht bearbeiten.', 403);
	return run;
}

export async function updateRun(
	db: D1Database,
	user: User,
	runId: string,
	input: Omit<RunInput, 'athleteId'>
) {
	await requireWritableRun(db, user, runId);
	const v = validateRun({ ...input, athleteId: '' });
	await db
		.prepare(
			`UPDATE runs SET status = ?, time_ms = ?, reaction_ms = ?, fall_part = ?, lane = ?, note = ?, assist_kg = ?,
				updated_at = ? WHERE id = ?`
		)
		.bind(
			v.status,
			v.timeMs,
			v.reactionMs,
			v.fallPart,
			v.lane,
			v.note,
			v.assistKg,
			Date.now(),
			runId
		)
		.run();
}

export async function deleteRun(db: D1Database, user: User, runId: string) {
	await requireWritableRun(db, user, runId);
	await db.prepare('DELETE FROM runs WHERE id = ?').bind(runId).run();
}

// ---------------------------------------------------------------------------
// Statistik
// ---------------------------------------------------------------------------

/** Statistik darf die Person selbst und jeder verbundene Coach sehen. */
export async function canViewStats(db: D1Database, user: User, athleteId: string) {
	return (
		user.id === athleteId || (user.role === 'coach' && (await isCoachOf(db, user.id, athleteId)))
	);
}

export interface StatsRun {
	id: string;
	event_id: string;
	date: string;
	status: RunStatus;
	time_ms: number | null;
	reaction_ms: number | null;
	fall_part: WallPart | null;
	assist_kg: number | null;
	is_pb: number;
}

export async function listAthleteRuns(
	db: D1Database,
	athleteId: string,
	from: string | null,
	to: string
) {
	const { results } = await db
		.prepare(
			`SELECT r.id, r.event_id, e.date, r.status, r.time_ms, r.reaction_ms, r.fall_part, r.assist_kg, ${PB_EXPR} AS is_pb
			 FROM runs r JOIN events e ON e.id = r.event_id
			 WHERE r.athlete_id = ? AND (? IS NULL OR e.date >= ?) AND e.date <= ?
			 ORDER BY e.date, r.created_at, r.id`
		)
		.bind(athleteId, from, from, to)
		.all<StatsRun>();
	return results;
}

export function computeStats(runs: StatsRun[]) {
	// Bestzeit, Schnitt und Tagesbestzeiten nur ohne Entlastung
	const valid = runs.filter(
		(r) => r.status === 'valid' && r.time_ms !== null && r.assist_kg === null
	);
	const assisted = runs.filter(
		(r) => r.status === 'valid' && r.time_ms !== null && r.assist_kg !== null
	);
	const times = valid.map((r) => r.time_ms!);
	const reactions = runs
		.filter((r) => r.status !== 'false_start' && r.reaction_ms !== null && r.reaction_ms >= 0)
		.map((r) => r.reaction_ms!);
	const falls = runs.filter((r) => r.status === 'fall');
	const avg = (xs: number[]) =>
		xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null;
	const pbRun = valid.reduce<StatsRun | null>(
		(best, r) => (!best || r.time_ms! < best.time_ms! ? r : best),
		null
	);

	const fallsByPart: Record<string, number> = {};
	for (const f of falls) {
		const key = f.fall_part ?? 'unbekannt';
		fallsByPart[key] = (fallsByPart[key] ?? 0) + 1;
	}

	// Tagesbestzeiten für das Diagramm
	const bestByDay = new Map<string, number>();
	for (const r of valid) {
		const cur = bestByDay.get(r.date);
		if (cur === undefined || r.time_ms! < cur) bestByDay.set(r.date, r.time_ms!);
	}

	// Mit Entlastung: pro Tag der schnellste Lauf (egal mit welchem Gewicht) und sein Gewicht
	const assistBest = new Map<string, { date: string; kg: number; time_ms: number }>();
	for (const r of assisted) {
		const cur = assistBest.get(r.date);
		if (!cur || r.time_ms! < cur.time_ms)
			assistBest.set(r.date, { date: r.date, kg: r.assist_kg!, time_ms: r.time_ms! });
	}
	const byKg = new Map<number, number[]>();
	for (const r of assisted) byKg.set(r.assist_kg!, [...(byKg.get(r.assist_kg!) ?? []), r.time_ms!]);

	return {
		total: runs.length,
		validCount: valid.length,
		pb: pbRun ? { time_ms: pbRun.time_ms!, date: pbRun.date, event_id: pbRun.event_id } : null,
		avgTime: avg(times),
		bestReaction: reactions.length ? Math.min(...reactions) : null,
		avgReaction: avg(reactions),
		fallCount: falls.length,
		fallRate: runs.length ? falls.length / runs.length : null,
		falseStartCount: runs.filter((r) => r.status === 'false_start').length,
		fallsByPart,
		daily: [...bestByDay].map(([date, time_ms]) => ({ date, time_ms })),
		assistedCount: assisted.length,
		/** Pro Tag: schnellster Lauf mit Entlastung und dessen Gewicht (nach Datum) */
		assistDaily: [...assistBest.values()].sort((a, b) => a.date.localeCompare(b.date)),
		/** Pro Gewicht: Bestzeit, Schnitt, Anzahl (leichteste Entlastung zuerst) */
		assistByKg: [...byKg]
			.sort((a, b) => a[0] - b[0])
			.map(([kg, times]) => ({
				kg,
				best: Math.min(...times),
				avg: avg(times)!,
				count: times.length
			})),
		pbs: runs
			.filter((r) => r.is_pb === 1)
			.map((r) => ({ date: r.date, time_ms: r.time_ms!, event_id: r.event_id }))
	};
}
