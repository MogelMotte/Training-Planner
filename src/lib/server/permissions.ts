/**
 * Zentrale Berechtigungsprüfungen. Jede Server-Route und jede Formular-Aktion nutzt diese
 * Funktionen – das Frontend blendet Knöpfe nur zusätzlich aus.
 */
import type { User } from './repo/users.ts';

export const isCoach = (user: Pick<User, 'role'>) => user.role === 'coach';

/** Ist `coachId` mit `athleteId` verbunden (Anfrage angenommen)? */
export async function isCoachOf(db: D1Database, coachId: string, athleteId: string) {
	const row = await db
		.prepare('SELECT 1 FROM coach_athletes WHERE coach_id = ? AND athlete_id = ?')
		.bind(coachId, athleteId)
		.first();
	return row !== null;
}

export async function groupRole(
	db: D1Database,
	userId: string,
	groupId: string
): Promise<'coach' | 'athlete' | null> {
	const row = await db
		.prepare('SELECT role FROM group_members WHERE group_id = ? AND user_id = ?')
		.bind(groupId, userId)
		.first<{ role: 'coach' | 'athlete' }>();
	return row?.role ?? null;
}

/** Darf die Person den Gruppenkalender, die Runs und Videos der Gruppe sehen? */
export async function canViewGroup(db: D1Database, user: User, groupId: string) {
	return (await groupRole(db, user.id, groupId)) !== null;
}

/** Darf die Person die Gruppe verwalten? Nur Coaches, die in der Gruppe als Coach eingetragen sind. */
export async function canManageGroup(db: D1Database, user: User, groupId: string) {
	return isCoach(user) && (await groupRole(db, user.id, groupId)) === 'coach';
}

export async function isGroupOwner(db: D1Database, user: User, groupId: string) {
	const row = await db
		.prepare('SELECT 1 FROM training_groups WHERE id = ? AND owner_id = ?')
		.bind(groupId, user.id)
		.first();
	return isCoach(user) && row !== null;
}
