/**
 * Coach-Anfragen, Verbindungen Coach ↔ Athlet und Trainingsgruppen.
 * Alle Funktionen prüfen selbst die Berechtigung und werfen bei Problemen einen UserError.
 */
import { formatRiotId, parseRiotId } from '#lib/riot-id.ts';
import { UserError } from '../errors.ts';
import { canManageGroup, groupRole, isCoach, isCoachOf, isGroupOwner } from '../permissions.ts';
import { notifyStatement } from './notifications.ts';
import { findUserById, findUserByRiotId, type PublicUser, type User } from './users.ts';

export interface RequestRow {
	id: string;
	kind: 'athlete' | 'cocoach';
	status: 'pending' | 'accepted' | 'declined' | 'withdrawn';
	created_at: number;
	group_id: string | null;
	group_name: string | null;
	other_id: string;
	other_name: string;
	other_tag: string;
}

export interface GroupSummary {
	id: string;
	name: string;
	owner_id: string;
	my_role: 'coach' | 'athlete';
	athletes: number;
	coaches: number;
}

export interface GroupMember extends PublicUser {
	group_role: 'coach' | 'athlete';
	added_at: number;
}

// ---------------------------------------------------------------------------
// Anfragen
// ---------------------------------------------------------------------------

async function resolveTarget(db: D1Database, idInput: string) {
	const parsed = parseRiotId(idInput);
	if (!parsed) throw new UserError('Bitte gib die ID genau im Format Name#Tag ein.');
	const target = await findUserByRiotId(db, parsed.name, parsed.tag);
	if (!target)
		throw new UserError(`Niemand mit der ID ${parsed.name}#${parsed.tag} gefunden.`, 404);
	return target;
}

async function hasPending(
	db: D1Database,
	kind: string,
	fromId: string,
	toId: string,
	groupId?: string
) {
	const row = await db
		.prepare(
			`SELECT 1 FROM requests WHERE kind = ? AND from_id = ? AND to_id = ? AND status = 'pending'
			 AND (? IS NULL OR group_id = ?)`
		)
		.bind(kind, fromId, toId, groupId ?? null, groupId ?? null)
		.first();
	return row !== null;
}

/** Coach schickt einem Athleten eine Anfrage (optional direkt mit Gruppe). */
export async function sendAthleteRequest(
	db: D1Database,
	coach: User,
	idInput: string,
	groupId: string | null
) {
	if (!isCoach(coach)) throw new UserError('Nur Coaches können Athleten hinzufügen.', 403);
	const target = await resolveTarget(db, idInput);
	if (target.id === coach.id) throw new UserError('Du kannst dich nicht selbst hinzufügen.');
	if (target.role !== 'athlete')
		throw new UserError(`${formatRiotId(target)} ist als Coach registriert, nicht als Athlet:in.`);
	if (groupId && !(await canManageGroup(db, coach, groupId)))
		throw new UserError('Diese Gruppe gehört nicht zu dir.', 403);

	if (await isCoachOf(db, coach.id, target.id)) {
		if (groupId) {
			await addAthleteToGroup(db, coach, groupId, target.id);
			return { target, direct: true };
		}
		throw new UserError(`Du bist mit ${formatRiotId(target)} bereits verbunden.`);
	}
	if (await hasPending(db, 'athlete', coach.id, target.id))
		throw new UserError(`An ${formatRiotId(target)} ist schon eine Anfrage unterwegs.`);

	await db.batch([
		db
			.prepare(
				`INSERT INTO requests (id, kind, from_id, to_id, group_id, status, created_at)
				 VALUES (?, 'athlete', ?, ?, ?, 'pending', ?)`
			)
			.bind(crypto.randomUUID(), coach.id, target.id, groupId, Date.now()),
		notifyStatement(db, target.id, 'request_received', {
			from: formatRiotId(coach),
			kind: 'athlete'
		})
	]);
	return { target, direct: false };
}

/** Gruppen-Ersteller lädt einen weiteren Coach in die Gruppe ein. */
export async function sendCoCoachRequest(
	db: D1Database,
	owner: User,
	groupId: string,
	idInput: string
) {
	if (!(await isGroupOwner(db, owner, groupId)))
		throw new UserError('Nur wer die Gruppe erstellt hat, kann Coaches einladen.', 403);
	const target = await resolveTarget(db, idInput);
	if (target.role !== 'coach')
		throw new UserError(`${formatRiotId(target)} ist nicht als Coach registriert.`);
	if ((await groupRole(db, target.id, groupId)) !== null)
		throw new UserError(`${formatRiotId(target)} ist bereits in der Gruppe.`);
	if (await hasPending(db, 'cocoach', owner.id, target.id, groupId))
		throw new UserError(`An ${formatRiotId(target)} ist schon eine Einladung unterwegs.`);
	const group = await getGroup(db, groupId);

	await db.batch([
		db
			.prepare(
				`INSERT INTO requests (id, kind, from_id, to_id, group_id, status, created_at)
				 VALUES (?, 'cocoach', ?, ?, ?, 'pending', ?)`
			)
			.bind(crypto.randomUUID(), owner.id, target.id, groupId, Date.now()),
		notifyStatement(db, target.id, 'request_received', {
			from: formatRiotId(owner),
			kind: 'cocoach',
			group: group?.name ?? ''
		})
	]);
	return target;
}

const REQUEST_SELECT = (otherCol: 'from_id' | 'to_id') => `
	SELECT r.id, r.kind, r.status, r.created_at, r.group_id, g.name AS group_name,
	       u.id AS other_id, u.name AS other_name, u.tag AS other_tag
	FROM requests r
	JOIN users u ON u.id = r.${otherCol}
	LEFT JOIN training_groups g ON g.id = r.group_id`;

export async function listIncomingRequests(db: D1Database, userId: string) {
	const { results } = await db
		.prepare(
			`${REQUEST_SELECT('from_id')} WHERE r.to_id = ? AND r.status = 'pending' ORDER BY r.created_at DESC`
		)
		.bind(userId)
		.all<RequestRow>();
	return results;
}

export async function listOutgoingRequests(db: D1Database, userId: string) {
	const { results } = await db
		.prepare(
			`${REQUEST_SELECT('to_id')} WHERE r.from_id = ? AND r.status = 'pending' ORDER BY r.created_at DESC`
		)
		.bind(userId)
		.all<RequestRow>();
	return results;
}

export async function countIncomingRequests(db: D1Database, userId: string) {
	const row = await db
		.prepare(`SELECT COUNT(*) AS n FROM requests WHERE to_id = ? AND status = 'pending'`)
		.bind(userId)
		.first<{ n: number }>();
	return row?.n ?? 0;
}

async function getRequest(db: D1Database, id: string) {
	return db
		.prepare(`SELECT id, kind, from_id, to_id, group_id, status FROM requests WHERE id = ?`)
		.bind(id)
		.first<{
			id: string;
			kind: 'athlete' | 'cocoach';
			from_id: string;
			to_id: string;
			group_id: string | null;
			status: string;
		}>();
}

export async function withdrawRequest(db: D1Database, user: User, requestId: string) {
	const req = await getRequest(db, requestId);
	if (!req || req.from_id !== user.id || req.status !== 'pending')
		throw new UserError('Diese Anfrage gibt es nicht (mehr).', 404);
	await db
		.prepare(`UPDATE requests SET status = 'withdrawn', responded_at = ? WHERE id = ?`)
		.bind(Date.now(), requestId)
		.run();
}

export async function respondToRequest(
	db: D1Database,
	user: User,
	requestId: string,
	accept: boolean
) {
	const req = await getRequest(db, requestId);
	if (!req || req.to_id !== user.id || req.status !== 'pending')
		throw new UserError('Diese Anfrage gibt es nicht (mehr).', 404);
	const now = Date.now();
	const from = formatRiotId(user);

	if (!accept) {
		await db.batch([
			db
				.prepare(`UPDATE requests SET status = 'declined', responded_at = ? WHERE id = ?`)
				.bind(now, requestId),
			notifyStatement(db, req.from_id, 'request_declined', { from })
		]);
		return;
	}

	const statements: D1PreparedStatement[] = [
		db
			.prepare(`UPDATE requests SET status = 'accepted', responded_at = ? WHERE id = ?`)
			.bind(now, requestId),
		notifyStatement(db, req.from_id, 'request_accepted', { from })
	];

	if (req.kind === 'athlete') {
		if (user.role !== 'athlete')
			throw new UserError(
				'Wechsle zuerst im Profil zur Rolle Athlet:in, um die Anfrage anzunehmen.'
			);
		statements.push(
			db
				.prepare(
					'INSERT OR IGNORE INTO coach_athletes (coach_id, athlete_id, created_at) VALUES (?, ?, ?)'
				)
				.bind(req.from_id, user.id, now)
		);
		// Gruppe nur, wenn der Coach dort (noch) Coach ist
		if (req.group_id && (await groupRole(db, req.from_id, req.group_id)) === 'coach') {
			statements.push(
				db
					.prepare(
						`INSERT OR IGNORE INTO group_members (group_id, user_id, role, added_at)
						 VALUES (?, ?, 'athlete', ?)`
					)
					.bind(req.group_id, user.id, now)
			);
		}
	} else {
		if (user.role !== 'coach')
			throw new UserError('Wechsle zuerst im Profil zur Rolle Coach, um die Einladung anzunehmen.');
		if (!req.group_id) throw new UserError('Die Gruppe gibt es nicht mehr.', 404);
		statements.push(
			db
				.prepare(
					`INSERT INTO group_members (group_id, user_id, role, added_at) VALUES (?, ?, 'coach', ?)
					 ON CONFLICT (group_id, user_id) DO UPDATE SET role = 'coach'`
				)
				.bind(req.group_id, user.id, now)
		);
	}
	await db.batch(statements);
}

// ---------------------------------------------------------------------------
// Verbindungen
// ---------------------------------------------------------------------------

export async function listConnectedAthletes(db: D1Database, coachId: string) {
	const { results } = await db
		.prepare(
			`SELECT u.id, u.name, u.tag, u.role, ca.created_at
			 FROM coach_athletes ca JOIN users u ON u.id = ca.athlete_id
			 WHERE ca.coach_id = ? ORDER BY u.name_lc, u.tag_lc`
		)
		.bind(coachId)
		.all<PublicUser & { created_at: number }>();
	return results;
}

export async function listConnectedCoaches(db: D1Database, athleteId: string) {
	const { results } = await db
		.prepare(
			`SELECT u.id, u.name, u.tag, u.role, ca.created_at
			 FROM coach_athletes ca JOIN users u ON u.id = ca.coach_id
			 WHERE ca.athlete_id = ? ORDER BY u.name_lc, u.tag_lc`
		)
		.bind(athleteId)
		.all<PublicUser & { created_at: number }>();
	return results;
}

/**
 * Entfernt einen Athleten aus allen Gruppen, in denen keiner der Coaches mehr mit ihm verbunden ist.
 */
function cleanupMembershipsStatement(db: D1Database, athleteId: string) {
	return db
		.prepare(
			`DELETE FROM group_members
			 WHERE user_id = ?1 AND role = 'athlete' AND group_id NOT IN (
				SELECT gm.group_id FROM group_members gm
				JOIN coach_athletes ca ON ca.coach_id = gm.user_id AND ca.athlete_id = ?1
				WHERE gm.role = 'coach'
			 )`
		)
		.bind(athleteId);
}

/** Löst die Verbindung – egal ob Coach oder Athlet:in sie auflöst. */
export async function disconnect(db: D1Database, user: User, otherId: string) {
	const row = await db
		.prepare(
			`SELECT coach_id, athlete_id FROM coach_athletes
			 WHERE (coach_id = ?1 AND athlete_id = ?2) OR (coach_id = ?2 AND athlete_id = ?1)`
		)
		.bind(user.id, otherId)
		.first<{ coach_id: string; athlete_id: string }>();
	if (!row) throw new UserError('Ihr seid nicht (mehr) verbunden.', 404);

	await db.batch([
		db
			.prepare('DELETE FROM coach_athletes WHERE coach_id = ? AND athlete_id = ?')
			.bind(row.coach_id, row.athlete_id),
		cleanupMembershipsStatement(db, row.athlete_id),
		notifyStatement(db, otherId, 'connection_removed', { from: formatRiotId(user) })
	]);
}

// ---------------------------------------------------------------------------
// Gruppen
// ---------------------------------------------------------------------------

export const GROUP_NAME_MAX = 40;

function validateGroupName(raw: string) {
	const name = raw.trim().replace(/\s+/g, ' ');
	if (name.length < 2 || name.length > GROUP_NAME_MAX)
		throw new UserError(`Der Gruppenname muss 2–${GROUP_NAME_MAX} Zeichen lang sein.`);
	return name;
}

export async function createGroup(db: D1Database, coach: User, rawName: string) {
	if (!isCoach(coach)) throw new UserError('Nur Coaches können Gruppen erstellen.', 403);
	const name = validateGroupName(rawName);
	const id = crypto.randomUUID();
	const now = Date.now();
	await db.batch([
		db
			.prepare('INSERT INTO training_groups (id, name, owner_id, created_at) VALUES (?, ?, ?, ?)')
			.bind(id, name, coach.id, now),
		db
			.prepare(
				`INSERT INTO group_members (group_id, user_id, role, added_at) VALUES (?, ?, 'coach', ?)`
			)
			.bind(id, coach.id, now)
	]);
	return id;
}

export async function renameGroup(db: D1Database, coach: User, groupId: string, rawName: string) {
	if (!(await canManageGroup(db, coach, groupId)))
		throw new UserError('Du darfst diese Gruppe nicht bearbeiten.', 403);
	await db
		.prepare('UPDATE training_groups SET name = ? WHERE id = ?')
		.bind(validateGroupName(rawName), groupId)
		.run();
}

export async function deleteGroup(db: D1Database, coach: User, groupId: string) {
	if (!(await isGroupOwner(db, coach, groupId)))
		throw new UserError('Nur wer die Gruppe erstellt hat, kann sie löschen.', 403);
	await db.batch([
		db.prepare('DELETE FROM group_members WHERE group_id = ?').bind(groupId),
		db.prepare('UPDATE requests SET group_id = NULL WHERE group_id = ?').bind(groupId),
		db.prepare('DELETE FROM training_groups WHERE id = ?').bind(groupId)
	]);
}

export async function getGroup(db: D1Database, groupId: string) {
	return db
		.prepare('SELECT id, name, owner_id, created_at FROM training_groups WHERE id = ?')
		.bind(groupId)
		.first<{ id: string; name: string; owner_id: string; created_at: number }>();
}

export async function listMyGroups(db: D1Database, userId: string) {
	const { results } = await db
		.prepare(
			`SELECT g.id, g.name, g.owner_id, me.role AS my_role,
				(SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id AND m.role = 'athlete') AS athletes,
				(SELECT COUNT(*) FROM group_members m WHERE m.group_id = g.id AND m.role = 'coach') AS coaches
			 FROM group_members me JOIN training_groups g ON g.id = me.group_id
			 WHERE me.user_id = ? ORDER BY g.name COLLATE NOCASE`
		)
		.bind(userId)
		.all<GroupSummary>();
	return results;
}

export async function listGroupMembers(db: D1Database, groupId: string) {
	const { results } = await db
		.prepare(
			`SELECT u.id, u.name, u.tag, u.role, m.role AS group_role, m.added_at
			 FROM group_members m JOIN users u ON u.id = m.user_id
			 WHERE m.group_id = ? ORDER BY m.role DESC, u.name_lc, u.tag_lc`
		)
		.bind(groupId)
		.all<GroupMember>();
	return results;
}

export async function addAthleteToGroup(
	db: D1Database,
	coach: User,
	groupId: string,
	athleteId: string
) {
	if (!(await canManageGroup(db, coach, groupId)))
		throw new UserError('Du darfst diese Gruppe nicht bearbeiten.', 403);
	if (!(await isCoachOf(db, coach.id, athleteId)))
		throw new UserError('Du kannst nur Athlet:innen hinzufügen, die mit dir verbunden sind.', 403);
	if ((await groupRole(db, athleteId, groupId)) !== null)
		throw new UserError('Diese Person ist bereits in der Gruppe.');
	const athlete = await findUserById(db, athleteId);
	if (!athlete || athlete.role !== 'athlete')
		throw new UserError('Diese Person ist nicht als Athlet:in registriert.');
	const group = await getGroup(db, groupId);
	await db.batch([
		db
			.prepare(
				`INSERT INTO group_members (group_id, user_id, role, added_at) VALUES (?, ?, 'athlete', ?)`
			)
			.bind(groupId, athleteId, Date.now()),
		notifyStatement(db, athleteId, 'group_added', { group: group?.name ?? '' })
	]);
}

export async function removeFromGroup(
	db: D1Database,
	coach: User,
	groupId: string,
	userId: string
) {
	if (!(await canManageGroup(db, coach, groupId)))
		throw new UserError('Du darfst diese Gruppe nicht bearbeiten.', 403);
	const group = await getGroup(db, groupId);
	if (!group) throw new UserError('Gruppe nicht gefunden.', 404);
	if (group.owner_id === userId)
		throw new UserError('Wer die Gruppe erstellt hat, kann nicht entfernt werden.');
	const role = await groupRole(db, userId, groupId);
	if (!role) throw new UserError('Diese Person ist nicht in der Gruppe.', 404);
	if (role === 'coach' && group.owner_id !== coach.id)
		throw new UserError('Nur wer die Gruppe erstellt hat, kann Coaches entfernen.', 403);
	await db.batch([
		db
			.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?')
			.bind(groupId, userId),
		notifyStatement(db, userId, 'group_removed', { group: group.name })
	]);
}

export async function leaveGroup(db: D1Database, user: User, groupId: string) {
	const group = await getGroup(db, groupId);
	if (!group || !(await groupRole(db, user.id, groupId)))
		throw new UserError('Du bist nicht in dieser Gruppe.', 404);
	if (group.owner_id === user.id)
		throw new UserError('Du hast die Gruppe erstellt – lösch sie stattdessen.');
	await db
		.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?')
		.bind(groupId, user.id)
		.run();
}
