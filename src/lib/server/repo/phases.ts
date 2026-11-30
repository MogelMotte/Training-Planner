/**
 * Trainingsphasen (Hypertrophie, Maximalkraft, …) über einen Zeitraum.
 * Nur Coaches legen sie an – für die ganze Gruppe, einzelne Athlet:innen der Gruppe oder
 * verbundene Athlet:innen ohne Gruppe. Sichtbar wie Gruppentrainings bzw. für die Zugewiesenen.
 */
import { isPhaseType, type PhaseType } from '#lib/categories.ts';
import { daysBetween, isISODate, type ISODate } from '#lib/dates.ts';
import { UserError } from '../errors.ts';
import { canManageGroup, groupRole, isCoach, isCoachOf } from '../permissions.ts';
import { athletesOfGroups, type EventAthlete } from './events.ts';
import type { User } from './users.ts';
import { audiencesOf, type GroupAudience } from './audience.ts';

export interface PhaseRow {
	id: string;
	group_id: string | null;
	group_name: string | null;
	created_by: string;
	type: PhaseType;
	start_date: ISODate;
	end_date: ISODate;
	all_athletes: number;
	note: string | null;
}

const COLS = `p.id, p.group_id, g.name AS group_name, p.created_by, p.type, p.start_date, p.end_date,
	p.all_athletes, p.note`;

export async function listVisiblePhases(
	db: D1Database,
	user: User,
	from: ISODate,
	to: ISODate,
	groupId?: string | null
) {
	const { results } = await db
		.prepare(
			`SELECT ${COLS} FROM phases p LEFT JOIN training_groups g ON g.id = p.group_id
			 WHERE p.start_date <= ?2 AND p.end_date >= ?1 AND (?4 IS NULL OR p.group_id = ?4)
			   AND (
				 p.group_id IN (SELECT group_id FROM group_members WHERE user_id = ?3)
				 OR (p.group_id IS NULL AND (
					p.created_by = ?3
					OR EXISTS (SELECT 1 FROM phase_athletes pa WHERE pa.phase_id = p.id AND pa.athlete_id = ?3)
				 ))
			   )
			 ORDER BY p.start_date, p.type`
		)
		.bind(from, to, user.id, groupId ?? null)
		.all<PhaseRow>();
	return results;
}

export async function athletesForPhases(db: D1Database, ids: string[]) {
	const map = new Map<string, EventAthlete[]>();
	if (!ids.length) return map;
	const { results } = await db
		.prepare(
			`SELECT pa.phase_id, u.id, u.name, u.tag FROM phase_athletes pa JOIN users u ON u.id = pa.athlete_id
			 WHERE pa.phase_id IN (SELECT value FROM json_each(?)) ORDER BY u.name_lc`
		)
		.bind(JSON.stringify(ids))
		.all<EventAthlete & { phase_id: string }>();
	for (const { phase_id, ...a } of results) map.set(phase_id, [...(map.get(phase_id) ?? []), a]);
	return map;
}

export async function getPhase(db: D1Database, id: string) {
	return db
		.prepare(
			`SELECT ${COLS} FROM phases p LEFT JOIN training_groups g ON g.id = p.group_id WHERE p.id = ?`
		)
		.bind(id)
		.first<PhaseRow>();
}

export async function canViewPhase(db: D1Database, user: User, p: PhaseRow) {
	if (p.group_id) return (await groupRole(db, user.id, p.group_id)) !== null;
	if (p.created_by === user.id) return true;
	const row = await db
		.prepare('SELECT 1 FROM phase_athletes WHERE phase_id = ? AND athlete_id = ?')
		.bind(p.id, user.id)
		.first();
	return row !== null;
}

export async function canEditPhase(db: D1Database, user: User, p: PhaseRow) {
	if (!isCoach(user)) return false;
	if (p.group_id) return canManageGroup(db, user, p.group_id);
	return p.created_by === user.id;
}

export interface PhaseInput {
	/** Nur beim Anlegen: zusätzliche Gruppen (je ein eigener Eintrag). */
	extraGroups?: GroupAudience[];
	groupId: string | null;
	type: string;
	startDate: string;
	endDate: string;
	allAthletes: boolean;
	athleteIds: string[];
	note: string;
}

async function validatePhase(db: D1Database, coach: User, input: PhaseInput) {
	if (!isCoach(coach)) throw new UserError('Nur Coaches können Phasen festlegen.', 403);
	if (!isPhaseType(input.type)) throw new UserError('Bitte wähl eine Phase.');
	if (!isISODate(input.startDate) || !isISODate(input.endDate))
		throw new UserError('Bitte gib Beginn und Ende ein.');
	if (input.endDate < input.startDate) throw new UserError('Das Ende muss nach dem Beginn liegen.');
	if (daysBetween(input.startDate, input.endDate) > 366)
		throw new UserError('Eine Phase darf höchstens ein Jahr dauern.');

	const ids = [...new Set(input.athleteIds.filter(Boolean))];
	let allAthletes = false;
	let athleteIds: string[] = [];
	if (input.groupId) {
		if (!(await canManageGroup(db, coach, input.groupId)))
			throw new UserError('Du darfst in dieser Gruppe keine Phasen festlegen.', 403);
		allAthletes = input.allAthletes;
		if (!allAthletes) {
			if (!ids.length) throw new UserError('Bitte wähl mindestens eine Person aus (oder „Alle“).');
			const members = new Set(
				((await athletesOfGroups(db, [input.groupId])).get(input.groupId) ?? []).map((a) => a.id)
			);
			if (ids.some((id) => !members.has(id)))
				throw new UserError('Es können nur Athlet:innen dieser Gruppe zugewiesen werden.');
			athleteIds = ids;
		}
	} else {
		if (!ids.length) throw new UserError('Bitte wähl mindestens eine Person aus.');
		for (const id of ids)
			if (!(await isCoachOf(db, coach.id, id)))
				throw new UserError('Du kannst nur verbundene Athlet:innen zuweisen.', 403);
		athleteIds = ids;
	}
	const note = input.note.trim();
	if (note.length > 500) throw new UserError('Die Notiz darf höchstens 500 Zeichen lang sein.');
	return {
		groupId: input.groupId,
		type: input.type,
		startDate: input.startDate,
		endDate: input.endDate,
		allAthletes,
		athleteIds,
		note: note || null
	};
}

export async function createPhase(db: D1Database, coach: User, input: PhaseInput) {
	const now = Date.now();
	const ids: string[] = [];
	const statements: D1PreparedStatement[] = [];
	for (const audience of audiencesOf(input, input.extraGroups)) {
		const v = await validatePhase(db, coach, { ...input, ...audience });
		const id = crypto.randomUUID();
		ids.push(id);
		statements.push(
			db
				.prepare(
					`INSERT INTO phases (id, group_id, created_by, type, start_date, end_date, all_athletes, note, created_at, updated_at)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
				)
				.bind(
					id,
					v.groupId,
					coach.id,
					v.type,
					v.startDate,
					v.endDate,
					v.allAthletes ? 1 : 0,
					v.note,
					now,
					now
				),
			...v.athleteIds.map((a) =>
				db.prepare('INSERT INTO phase_athletes (phase_id, athlete_id) VALUES (?, ?)').bind(id, a)
			)
		);
	}
	await db.batch(statements);
	return ids[0];
}

export async function updatePhase(db: D1Database, coach: User, id: string, input: PhaseInput) {
	const p = await getPhase(db, id);
	if (!p || !(await canEditPhase(db, coach, p)))
		throw new UserError('Du darfst diese Phase nicht bearbeiten.', 403);
	const v = await validatePhase(db, coach, { ...input, groupId: p.group_id });
	await db.batch([
		db
			.prepare(
				`UPDATE phases SET type = ?, start_date = ?, end_date = ?, all_athletes = ?, note = ?, updated_at = ?
				 WHERE id = ?`
			)
			.bind(v.type, v.startDate, v.endDate, v.allAthletes ? 1 : 0, v.note, Date.now(), id),
		db.prepare('DELETE FROM phase_athletes WHERE phase_id = ?').bind(id),
		...v.athleteIds.map((a) =>
			db.prepare('INSERT INTO phase_athletes (phase_id, athlete_id) VALUES (?, ?)').bind(id, a)
		)
	]);
}

export async function deletePhase(db: D1Database, coach: User, id: string) {
	const p = await getPhase(db, id);
	if (!p || !(await canEditPhase(db, coach, p)))
		throw new UserError('Du darfst diese Phase nicht löschen.', 403);
	await db.prepare('DELETE FROM phases WHERE id = ?').bind(id).run();
	return p;
}
