/**
 * Weitere Kalendereinträge: Termin, Klausur, Wettkampf, Trainingslager, Verletzt/Krank.
 *
 * - Athlet:innen legen eigene Einträge an (ohne Gruppe). Sichtbar für ihre Coaches und – wenn
 *   nicht „privat“ – für alle, die mit ihnen in einer Gruppe sind.
 * - Coaches legen Einträge für eine Gruppe (alle oder einzelne) oder für verbundene
 *   Athlet:innen an – oder nur für sich selbst.
 * - Verletzt/Krank melden nur Athlet:innen für sich selbst; alle verbundenen Coaches werden
 *   benachrichtigt.
 */
import { isAbsenceKind, isEntryType, type EntryType } from '#lib/categories.ts';
import { daysBetween, isISODate, isTime, type ISODate } from '#lib/dates.ts';
import { formatRiotId } from '#lib/riot-id.ts';
import { UserError } from '../errors.ts';
import { canManageGroup, isCoach, isCoachOf } from '../permissions.ts';
import { athletesOfGroups, canEditEvent, getEvent } from './events.ts';
import { notifyStatement } from './notifications.ts';
import type { User } from './users.ts';
import { audiencesOf, type GroupAudience } from './audience.ts';

export interface EntryInput {
	/** Nur beim Anlegen: zusätzliche Gruppen (je ein eigener Eintrag). */
	extraGroups?: GroupAudience[];
	type: string;
	groupId: string | null;
	title: string;
	location: string;
	date: string;
	endDate: string;
	startTime: string;
	endTime: string;
	note: string;
	allAthletes: boolean;
	athleteIds: string[];
	isPrivate: boolean;
	absenceKind: string;
}

const MAX_DAYS = 366;

interface ValidatedEntry {
	type: EntryType;
	groupId: string | null;
	title: string | null;
	location: string | null;
	date: ISODate;
	endDate: ISODate;
	startTime: string | null;
	endTime: string | null;
	note: string | null;
	allAthletes: boolean;
	athleteIds: string[];
	visibility: 'group' | 'private';
	absenceKind: string | null;
}

const clean = (s: string, max: number, label: string) => {
	const v = s.trim();
	if (v.length > max) throw new UserError(`${label} darf höchstens ${max} Zeichen lang sein.`);
	return v || null;
};

async function validateEntry(
	db: D1Database,
	user: User,
	input: EntryInput,
	existingGroupId?: string | null
): Promise<ValidatedEntry> {
	if (!isEntryType(input.type)) throw new UserError('Unbekannter Eintragstyp.');
	const type = input.type;

	if (!isISODate(input.date)) throw new UserError('Bitte gib ein gültiges Datum ein.');
	const endDate = input.endDate || input.date;
	if (!isISODate(endDate)) throw new UserError('Bitte gib ein gültiges Enddatum ein.');
	if (endDate < input.date) throw new UserError('Das Ende muss am oder nach dem Beginn liegen.');
	if (daysBetween(input.date, endDate) >= MAX_DAYS)
		throw new UserError('Ein Eintrag darf höchstens ein Jahr dauern.');

	const multiDay = endDate !== input.date;
	let startTime = input.startTime || null;
	let endTime = input.endTime || null;
	if (type === 'absence' || type === 'camp' || multiDay) startTime = endTime = null;
	if ((startTime && !isTime(startTime)) || (endTime && !isTime(endTime)))
		throw new UserError('Bitte gib gültige Uhrzeiten ein (HH:MM).');
	if (startTime && endTime && endTime <= startTime)
		throw new UserError('Das Ende muss nach dem Beginn liegen.');
	if (endTime && !startTime) throw new UserError('Bitte gib auch eine Startzeit an.');

	const title = clean(input.title, 80, 'Der Titel');
	if (type !== 'absence' && !title) throw new UserError('Bitte gib einen Titel ein.');

	let absenceKind: string | null = null;
	if (type === 'absence') {
		if (user.role !== 'athlete')
			throw new UserError('Verletzt/Krank können sich nur Athlet:innen melden.', 403);
		if (!isAbsenceKind(input.absenceKind))
			throw new UserError('Bitte wähl „Verletzt“ oder „Krank“.');
		absenceKind = input.absenceKind;
	}

	let groupId: string | null = null;
	let allAthletes = false;
	let athleteIds: string[] = [];
	let visibility: 'group' | 'private' = input.isPrivate ? 'private' : 'group';

	if (isCoach(user)) {
		groupId = existingGroupId !== undefined ? existingGroupId : input.groupId;
		const ids = [...new Set(input.athleteIds.filter(Boolean))];
		if (groupId) {
			if (!(await canManageGroup(db, user, groupId)))
				throw new UserError('Du darfst in dieser Gruppe keine Einträge anlegen.', 403);
			allAthletes = input.allAthletes;
			if (!allAthletes) {
				if (!ids.length)
					throw new UserError('Bitte wähl mindestens eine Person aus (oder „Alle“).');
				const members = new Set(
					((await athletesOfGroups(db, [groupId])).get(groupId) ?? []).map((a) => a.id)
				);
				if (ids.some((id) => !members.has(id)))
					throw new UserError('Es können nur Athlet:innen dieser Gruppe zugewiesen werden.');
				athleteIds = ids;
			}
		} else {
			for (const id of ids)
				if (!(await isCoachOf(db, user.id, id)))
					throw new UserError('Du kannst nur verbundene Athlet:innen zuweisen.', 403);
			athleteIds = ids; // leer = nur für mich
		}
		visibility = 'group';
	} else {
		// Athlet:in: immer eigener Eintrag
		athleteIds = [user.id];
	}

	return {
		type,
		groupId,
		title,
		location: type === 'absence' ? null : clean(input.location, 100, 'Der Ort'),
		date: input.date,
		endDate,
		startTime,
		endTime,
		note: clean(input.note, 2000, 'Die Notiz'),
		allAthletes,
		athleteIds,
		visibility,
		absenceKind
	};
}

export async function createEntry(db: D1Database, user: User, input: EntryInput) {
	const now = Date.now();
	const statements: D1PreparedStatement[] = [];
	const ids: string[] = [];
	let v!: Awaited<ReturnType<typeof validateEntry>>;
	for (const audience of audiencesOf(input, input.extraGroups)) {
		v = await validateEntry(db, user, { ...input, ...audience });
		const eventId = crypto.randomUUID();
		ids.push(eventId);
		statements.push(
			db
				.prepare(
					`INSERT INTO events (id, group_id, created_by, type, category, title, location, date, end_date,
					   start_time, end_time, plan, all_athletes, visibility, absence_kind, created_at, updated_at)
					 VALUES (?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
				)
				.bind(
					eventId,
					v.groupId,
					user.id,
					v.type,
					v.title,
					v.location,
					v.date,
					v.endDate,
					v.startTime,
					v.endTime,
					v.note,
					v.allAthletes ? 1 : 0,
					v.visibility,
					v.absenceKind,
					now,
					now
				),
			...v.athleteIds.map((a) =>
				db
					.prepare('INSERT INTO event_athletes (event_id, athlete_id) VALUES (?, ?)')
					.bind(eventId, a)
			)
		);
	}
	const id = ids[0];

	// Verletzt/Krank: alle verbundenen Coaches benachrichtigen
	if (v.type === 'absence') {
		const { results: coaches } = await db
			.prepare('SELECT coach_id FROM coach_athletes WHERE athlete_id = ?')
			.bind(user.id)
			.all<{ coach_id: string }>();
		for (const c of coaches)
			statements.push(
				notifyStatement(db, c.coach_id, 'absence_reported', {
					from: formatRiotId(user),
					kind: v.absenceKind ?? '',
					start: v.date,
					end: v.endDate,
					event: id
				})
			);
	}

	await db.batch(statements);
	return id;
}

export async function updateEntry(db: D1Database, user: User, id: string, input: EntryInput) {
	const ev = await getEvent(db, id);
	if (!ev || ev.type === 'training' || !(await canEditEvent(db, user, ev)))
		throw new UserError('Du darfst diesen Eintrag nicht bearbeiten.', 403);
	// Typ und Gruppe bleiben gleich
	const v = await validateEntry(db, user, { ...input, type: ev.type }, ev.group_id);
	await db.batch([
		db
			.prepare(
				`UPDATE events SET title = ?, location = ?, date = ?, end_date = ?, start_time = ?, end_time = ?,
				   plan = ?, all_athletes = ?, visibility = ?, absence_kind = ?, updated_at = ? WHERE id = ?`
			)
			.bind(
				v.title,
				v.location,
				v.date,
				v.endDate,
				v.startTime,
				v.endTime,
				v.note,
				v.allAthletes ? 1 : 0,
				v.visibility,
				v.absenceKind,
				Date.now(),
				id
			),
		db.prepare('DELETE FROM event_athletes WHERE event_id = ?').bind(id),
		...v.athleteIds.map((a) =>
			db.prepare('INSERT INTO event_athletes (event_id, athlete_id) VALUES (?, ?)').bind(id, a)
		)
	]);
}
