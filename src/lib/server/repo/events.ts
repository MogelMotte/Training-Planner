/**
 * Kalendereinträge: Trainingseinheiten (inkl. Kraft-Übungen) und weitere Eintragstypen.
 * Alle schreibenden Funktionen prüfen die Berechtigung selbst.
 */
import { isCategory, type Category } from '#lib/categories.ts';
import { isISODate, isTime, type ISODate } from '#lib/dates.ts';
import { UserError } from '../errors.ts';
import { canManageGroup, groupRole, isCoach, isCoachOf } from '../permissions.ts';
import type { User } from './users.ts';
import { audiencesOf, type GroupAudience } from './audience.ts';

export interface EventRow {
	id: string;
	group_id: string | null;
	group_name: string | null;
	created_by: string;
	type: string;
	category: Category | null;
	title: string | null;
	location: string | null;
	date: ISODate;
	end_date: ISODate;
	start_time: string | null;
	end_time: string | null;
	plan: string | null;
	all_athletes: number;
	visibility: 'group' | 'private';
	absence_kind: string | null;
	created_at: number;
	updated_at: number;
}

export interface EventAthlete {
	id: string;
	name: string;
	tag: string;
}

export interface EventExercise {
	id: string;
	exercise_id: string;
	name: string;
	position: number;
	sets: number | null;
	reps: string | null;
	rest_seconds: number | null;
	weight_kg: number | null;
}

export interface Exercise {
	id: string;
	name: string;
	standard: boolean;
}

const EVENT_COLS = `e.id, e.group_id, g.name AS group_name, e.created_by, e.type, e.category, e.title,
	e.location, e.date, e.end_date, e.start_time, e.end_time, e.plan, e.all_athletes, e.visibility, e.absence_kind, e.created_at, e.updated_at`;

// ---------------------------------------------------------------------------
// Lesen
// ---------------------------------------------------------------------------

/**
 * SQL-Bedingung „darf die Person diesen Eintrag sehen?“ – gleiche Regeln wie `canViewEvent`.
 * `e` ist der Tabellen-Alias der events-Tabelle, `me` der Platzhalter für die Nutzer-ID.
 */
export function visibleEventSql(e: string, me: string) {
	return `(
		${e}.group_id IN (SELECT group_id FROM group_members WHERE user_id = ${me})
		OR (${e}.group_id IS NULL AND (
			${e}.created_by = ${me}
			OR EXISTS (SELECT 1 FROM event_athletes ea WHERE ea.event_id = ${e}.id AND ea.athlete_id = ${me})
		))
		OR (${e}.group_id IS NULL AND ${e}.created_by IN (SELECT athlete_id FROM coach_athletes WHERE coach_id = ${me}))
		OR (${e}.group_id IS NULL AND ${e}.type <> 'training' AND (
			(${e}.visibility = 'group' AND ${e}.created_by IN (
				SELECT m2.user_id FROM group_members m2
				JOIN group_members mm ON mm.group_id = m2.group_id
				WHERE mm.user_id = ${me} AND m2.role = 'athlete'
			))
		))
	)`;
}

/** Alle Einträge im Zeitraum, die die Person sehen darf. */
export async function listVisibleEvents(
	db: D1Database,
	user: User,
	from: ISODate,
	to: ISODate,
	groupId?: string | null
) {
	const { results } = await db
		.prepare(
			`SELECT ${EVENT_COLS}
			 FROM events e LEFT JOIN training_groups g ON g.id = e.group_id
			 WHERE e.date <= ?2 AND e.end_date >= ?1
			   AND (?4 IS NULL OR e.group_id = ?4)
			   AND ${visibleEventSql('e', '?3')}
			 ORDER BY e.date, e.start_time IS NOT NULL, e.start_time, e.created_at`
		)
		.bind(from, to, user.id, groupId ?? null)
		.all<EventRow>();
	return results;
}

/** Zugewiesene Athlet:innen für mehrere Einträge auf einmal. */
export async function athletesForEvents(db: D1Database, eventIds: string[]) {
	const map = new Map<string, EventAthlete[]>();
	if (!eventIds.length) return map;
	const { results } = await db
		.prepare(
			`SELECT ea.event_id, u.id, u.name, u.tag FROM event_athletes ea JOIN users u ON u.id = ea.athlete_id
			 WHERE ea.event_id IN (SELECT value FROM json_each(?)) ORDER BY u.name_lc`
		)
		.bind(JSON.stringify(eventIds))
		.all<EventAthlete & { event_id: string }>();
	for (const { event_id, ...a } of results) map.set(event_id, [...(map.get(event_id) ?? []), a]);
	return map;
}

/** Athlet:innen der Gruppen (für „Alle“-Einträge und Filter). */
export async function athletesOfGroups(db: D1Database, groupIds: string[]) {
	const map = new Map<string, EventAthlete[]>();
	if (!groupIds.length) return map;
	const { results } = await db
		.prepare(
			`SELECT m.group_id, u.id, u.name, u.tag FROM group_members m JOIN users u ON u.id = m.user_id
			 WHERE m.role = 'athlete' AND m.group_id IN (SELECT value FROM json_each(?))
			 ORDER BY u.name_lc, u.tag_lc`
		)
		.bind(JSON.stringify(groupIds))
		.all<EventAthlete & { group_id: string }>();
	for (const { group_id, ...a } of results) map.set(group_id, [...(map.get(group_id) ?? []), a]);
	return map;
}

export async function getEvent(db: D1Database, id: string) {
	return db
		.prepare(
			`SELECT ${EVENT_COLS} FROM events e LEFT JOIN training_groups g ON g.id = e.group_id WHERE e.id = ?`
		)
		.bind(id)
		.first<EventRow>();
}

export async function getEventExercises(db: D1Database, eventId: string) {
	const { results } = await db
		.prepare(
			`SELECT ee.id, ee.exercise_id, x.name, ee.position, ee.sets, ee.reps, ee.rest_seconds, ee.weight_kg
			 FROM event_exercises ee JOIN exercises x ON x.id = ee.exercise_id
			 WHERE ee.event_id = ? ORDER BY ee.position`
		)
		.bind(eventId)
		.all<EventExercise>();
	return results;
}

// ---------------------------------------------------------------------------
// Berechtigungen
// ---------------------------------------------------------------------------

/**
 * Sehen:
 * - Gruppeneinträge: alle Mitglieder der Gruppe
 * - Einträge ohne Gruppe: wer sie angelegt hat und wer zugewiesen ist
 * - eigene Einträge und Trainings von Athlet:innen zusätzlich: verbundene Coaches
 * - eigene Einträge (keine Trainings) von Athlet:innen – wenn nicht privat – auch alle, die mit
 *   der Person in einer Gruppe sind
 */
export async function canViewEvent(db: D1Database, user: User, ev: EventRow) {
	if (ev.group_id) return (await groupRole(db, user.id, ev.group_id)) !== null;
	if (ev.created_by === user.id) return true;
	const assigned = await db
		.prepare('SELECT 1 FROM event_athletes WHERE event_id = ? AND athlete_id = ?')
		.bind(ev.id, user.id)
		.first();
	if (assigned) return true;
	// eigene Einträge und Trainings von Athlet:innen: verbundene Coaches
	if (await isCoachOf(db, user.id, ev.created_by)) return true;
	if (ev.type === 'training') return false;
	if (ev.visibility !== 'group') return false;
	const shared = await db
		.prepare(
			`SELECT 1 FROM group_members m2 JOIN group_members me ON me.group_id = m2.group_id
			 WHERE me.user_id = ? AND m2.user_id = ? AND m2.role = 'athlete' LIMIT 1`
		)
		.bind(user.id, ev.created_by)
		.first();
	return shared !== null;
}

/** Bearbeiten: Gruppeneinträge die Coaches der Gruppe, alle anderen nur wer sie angelegt hat. */
export async function canEditEvent(db: D1Database, user: User, ev: EventRow) {
	if (ev.group_id) return isCoach(user) && (await canManageGroup(db, user, ev.group_id));
	return ev.created_by === user.id;
}

// ---------------------------------------------------------------------------
// Übungsbibliothek
// ---------------------------------------------------------------------------

/** Standardübungen + eigene Übungen des Coaches (+ optional bereits verwendete). */
export async function listExercises(db: D1Database, coachId: string, includeIds: string[] = []) {
	const { results } = await db
		.prepare(
			`SELECT id, name, coach_id IS NULL AS standard FROM exercises
			 WHERE coach_id IS NULL OR coach_id = ? OR id IN (SELECT value FROM json_each(?))
			 ORDER BY coach_id IS NOT NULL, name_lc`
		)
		.bind(coachId, JSON.stringify(includeIds))
		.all<{ id: string; name: string; standard: number }>();
	return results.map((r) => ({ id: r.id, name: r.name, standard: r.standard === 1 }));
}

export async function createExercise(
	db: D1Database,
	coach: User,
	rawName: string
): Promise<Exercise> {
	const name = rawName.trim().replace(/\s+/g, ' ');
	if (name.length < 2 || name.length > 40)
		throw new UserError('Der Name der Übung muss 2–40 Zeichen lang sein.');
	const nameLc = name.toLocaleLowerCase('de');
	const existing = await db
		.prepare(
			`SELECT id, name, coach_id IS NULL AS standard FROM exercises
			 WHERE name_lc = ? AND (coach_id IS NULL OR coach_id = ?)`
		)
		.bind(nameLc, coach.id)
		.first<{ id: string; name: string; standard: number }>();
	if (existing) return { id: existing.id, name: existing.name, standard: existing.standard === 1 };
	const id = crypto.randomUUID();
	await db
		.prepare(
			'INSERT INTO exercises (id, coach_id, name, name_lc, created_at) VALUES (?, ?, ?, ?, ?)'
		)
		.bind(id, coach.id, name, nameLc, Date.now())
		.run();
	return { id, name, standard: false };
}

// ---------------------------------------------------------------------------
// Anlegen / Bearbeiten / Löschen
// ---------------------------------------------------------------------------

export interface ExerciseInput {
	exerciseId: string;
	sets: number | null;
	reps: string | null;
	restSeconds: number | null;
	weightKg: number | null;
}

export interface TrainingInput {
	/** Nur beim Anlegen: zusätzliche Gruppen (je ein eigener Eintrag). */
	extraGroups?: GroupAudience[];
	groupId: string | null;
	category: string;
	title: string;
	location: string;
	date: string;
	startTime: string;
	endTime: string;
	plan: string;
	allAthletes: boolean;
	athleteIds: string[];
	exercises: ExerciseInput[];
	extraDates: string[];
}

const MAX_EXTRA_DATES = 30;

interface Validated {
	groupId: string | null;
	category: Category;
	title: string | null;
	location: string | null;
	date: ISODate;
	startTime: string | null;
	endTime: string | null;
	plan: string | null;
	allAthletes: boolean;
	athleteIds: string[];
	exercises: ExerciseInput[];
	extraDates: ISODate[];
}

const clean = (s: string, max: number, label: string) => {
	const v = s.trim();
	if (v.length > max) throw new UserError(`${label} darf höchstens ${max} Zeichen lang sein.`);
	return v || null;
};

async function validateTraining(
	db: D1Database,
	coach: User,
	input: TrainingInput,
	allowedExerciseIds: Set<string>
): Promise<Validated> {
	if (!isCategory(input.category)) throw new UserError('Bitte wähl eine Kategorie.');
	if (!isISODate(input.date)) throw new UserError('Bitte gib ein gültiges Datum ein.');
	const startTime = input.startTime || null;
	const endTime = input.endTime || null;
	if ((startTime && !isTime(startTime)) || (endTime && !isTime(endTime)))
		throw new UserError('Bitte gib gültige Uhrzeiten ein (HH:MM).');
	if (startTime && endTime && endTime <= startTime)
		throw new UserError('Das Ende muss nach dem Beginn liegen.');
	if (endTime && !startTime) throw new UserError('Bitte gib auch eine Startzeit an.');

	let athleteIds = [...new Set(input.athleteIds.filter(Boolean))];
	let allAthletes = input.allAthletes;
	if (!isCoach(coach)) {
		// Athlet:innen: eigenes Training, immer nur für sich selbst
		if (input.groupId) throw new UserError('Gruppentrainings können nur Coaches anlegen.', 403);
		allAthletes = false;
		athleteIds = [coach.id];
	} else if (input.groupId) {
		if (!(await canManageGroup(db, coach, input.groupId)))
			throw new UserError('Du darfst in dieser Gruppe keine Trainings anlegen.', 403);
		if (!input.allAthletes) {
			if (!athleteIds.length)
				throw new UserError('Bitte wähl mindestens eine Person aus (oder „Alle“).');
			const members = await athletesOfGroups(db, [input.groupId]);
			const ids = new Set((members.get(input.groupId) ?? []).map((a) => a.id));
			if (athleteIds.some((id) => !ids.has(id)))
				throw new UserError('Es können nur Athlet:innen dieser Gruppe zugewiesen werden.');
		}
	} else {
		if (input.allAthletes) throw new UserError('„Alle“ geht nur bei Gruppentrainings.');
		if (!athleteIds.length) throw new UserError('Bitte wähl mindestens eine Person aus.');
		for (const id of athleteIds)
			if (!(await isCoachOf(db, coach.id, id)))
				throw new UserError('Du kannst nur verbundene Athlet:innen zuweisen.', 403);
	}

	const exercises: ExerciseInput[] = [];
	if (input.category === 'kraft') {
		if (input.exercises.length > 30) throw new UserError('Höchstens 30 Übungen pro Einheit.');
		for (const ex of input.exercises) {
			if (!allowedExerciseIds.has(ex.exerciseId)) throw new UserError('Unbekannte Übung.');
			const num = (v: number | null, min: number, max: number, label: string) => {
				if (v === null) return null;
				if (!Number.isFinite(v) || v < min || v > max)
					throw new UserError(`${label} muss zwischen ${min} und ${max} liegen.`);
				return v;
			};
			const reps = ex.reps?.trim() || null;
			if (reps && (reps.length > 12 || !/^[\d\s–\-x×/+]+$/.test(reps)))
				throw new UserError('Wiederholungen: bitte nur Zahlen, z. B. „6“ oder „8–10“.');
			exercises.push({
				exerciseId: ex.exerciseId,
				sets: num(ex.sets === null ? null : Math.round(ex.sets), 1, 50, 'Sätze'),
				reps,
				restSeconds: num(
					ex.restSeconds === null ? null : Math.round(ex.restSeconds),
					0,
					3600,
					'Pause'
				),
				weightKg: num(ex.weightKg, 0, 1000, 'Gewicht')
			});
		}
	}

	const extraDates = [...new Set(input.extraDates.filter((d) => d && d !== input.date))];
	if (extraDates.length > MAX_EXTRA_DATES)
		throw new UserError(`Höchstens ${MAX_EXTRA_DATES} weitere Termine auf einmal.`);
	if (extraDates.some((d) => !isISODate(d)))
		throw new UserError('Ein weiteres Datum ist ungültig.');

	return {
		groupId: input.groupId,
		category: input.category,
		title: clean(input.title, 80, 'Der Titel'),
		location: clean(input.location, 100, 'Der Ort'),
		date: input.date,
		startTime,
		endTime,
		plan: clean(input.plan, 5000, 'Der Trainingsplan'),
		allAthletes: !!input.groupId && allAthletes,
		athleteIds: allAthletes ? [] : athleteIds,
		exercises,
		extraDates
	};
}

function childStatements(db: D1Database, eventId: string, v: Validated) {
	return [
		...v.athleteIds.map((a) =>
			db.prepare('INSERT INTO event_athletes (event_id, athlete_id) VALUES (?, ?)').bind(eventId, a)
		),
		...v.exercises.map((ex, i) =>
			db
				.prepare(
					`INSERT INTO event_exercises (id, event_id, exercise_id, position, sets, reps, rest_seconds, weight_kg)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
				)
				.bind(
					crypto.randomUUID(),
					eventId,
					ex.exerciseId,
					i,
					ex.sets,
					ex.reps,
					ex.restSeconds,
					ex.weightKg
				)
		)
	];
}

async function allowedExercises(db: D1Database, coachId: string, eventId?: string) {
	const used = eventId ? (await getEventExercises(db, eventId)).map((e) => e.exercise_id) : [];
	return new Set((await listExercises(db, coachId, used)).map((e) => e.id));
}

/** Legt ein Training an – bei weiteren Terminen als Kopien an diesen Tagen. Gibt die IDs zurück. */
export async function createTraining(db: D1Database, coach: User, input: TrainingInput) {
	const allowed = await allowedExercises(db, coach.id);
	const now = Date.now();
	const ids: string[] = [];
	const statements: D1PreparedStatement[] = [];
	for (const audience of audiencesOf(input, input.extraGroups)) {
		const v = await validateTraining(db, coach, { ...input, ...audience }, allowed);
		for (const date of [v.date, ...v.extraDates]) {
			const id = crypto.randomUUID();
			ids.push(id);
			statements.push(
				db
					.prepare(
						`INSERT INTO events (id, group_id, created_by, type, category, title, location, date, end_date,
						   start_time, end_time, plan, all_athletes, created_at, updated_at)
						 VALUES (?, ?, ?, 'training', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
					)
					.bind(
						id,
						v.groupId,
						coach.id,
						v.category,
						v.title,
						v.location,
						date,
						date,
						v.startTime,
						v.endTime,
						v.plan,
						v.allAthletes ? 1 : 0,
						now,
						now
					),
				...childStatements(db, id, v)
			);
		}
	}
	await db.batch(statements);
	return ids;
}

export async function updateTraining(
	db: D1Database,
	coach: User,
	id: string,
	input: TrainingInput
) {
	const ev = await getEvent(db, id);
	if (!ev || ev.type !== 'training' || !(await canEditEvent(db, coach, ev)))
		throw new UserError('Du darfst diese Einheit nicht bearbeiten.', 403);
	// Die Gruppe einer bestehenden Einheit bleibt gleich
	const v = await validateTraining(
		db,
		coach,
		{ ...input, groupId: ev.group_id, extraDates: [] },
		await allowedExercises(db, coach.id, id)
	);
	await db.batch([
		db
			.prepare(
				`UPDATE events SET category = ?, title = ?, location = ?, date = ?, end_date = ?, start_time = ?,
				   end_time = ?, plan = ?, all_athletes = ?, updated_at = ? WHERE id = ?`
			)
			.bind(
				v.category,
				v.title,
				v.location,
				v.date,
				v.date,
				v.startTime,
				v.endTime,
				v.plan,
				v.allAthletes ? 1 : 0,
				Date.now(),
				id
			),
		db.prepare('DELETE FROM event_athletes WHERE event_id = ?').bind(id),
		db.prepare('DELETE FROM event_exercises WHERE event_id = ?').bind(id),
		...childStatements(db, id, v)
	]);
}

export async function deleteEvent(db: D1Database, user: User, id: string) {
	const ev = await getEvent(db, id);
	if (!ev || !(await canEditEvent(db, user, ev)))
		throw new UserError('Du darfst diesen Eintrag nicht löschen.', 403);
	await db.prepare('DELETE FROM events WHERE id = ?').bind(id).run();
	return ev;
}

/**
 * Zuletzt verwendete Werte pro Übung in Trainings, die dieser Coach angelegt oder zuletzt
 * bearbeitet hat bzw. die in seinen Gruppen liegen – als Vorschlag beim nächsten Mal.
 */
export async function lastExerciseValues(db: D1Database, coachId: string) {
	const { results } = await db
		.prepare(
			`SELECT ee.exercise_id, ee.sets, ee.reps, ee.rest_seconds, ee.weight_kg
			 FROM event_exercises ee JOIN events e ON e.id = ee.event_id
			 WHERE e.created_by = ?1
			    OR e.group_id IN (SELECT group_id FROM group_members WHERE user_id = ?1 AND role = 'coach')
			 ORDER BY e.updated_at DESC, e.rowid DESC, ee.position
			 LIMIT 500`
		)
		.bind(coachId)
		.all<{
			exercise_id: string;
			sets: number | null;
			reps: string | null;
			rest_seconds: number | null;
			weight_kg: number | null;
		}>();
	const out: Record<
		string,
		{
			exerciseId: string;
			sets: number | null;
			reps: string | null;
			restSeconds: number | null;
			weightKg: number | null;
		}
	> = {};
	for (const r of results)
		out[r.exercise_id] ??= {
			exerciseId: r.exercise_id,
			sets: r.sets,
			reps: r.reps,
			restSeconds: r.rest_seconds,
			weightKg: r.weight_kg
		};
	return out;
}
