/**
 * Passwort vergessen: Ein verbundener Coach erzeugt einen Reset-Link für seine Athlet:in
 * und schickt ihn selbst weiter (z. B. per WhatsApp). Der Link gilt 24 Stunden, einmalig.
 */
import { formatRiotId } from '#lib/riot-id.ts';
import { deleteUserSessions } from '../auth/session.ts';
import { randomToken, sha256Hex } from '../auth/token.ts';
import { UserError } from '../errors.ts';
import { isCoach, isCoachOf } from '../permissions.ts';
import { notifyStatement } from './notifications.ts';
import { updatePassword, type User } from './users.ts';

const VALID_MS = 24 * 60 * 60 * 1000;

export async function createResetLink(db: D1Database, coach: User, athleteId: string) {
	if (!isCoach(coach) || !(await isCoachOf(db, coach.id, athleteId)))
		throw new UserError('Du kannst nur für verbundene Athlet:innen einen Link erstellen.', 403);
	const token = randomToken();
	await db.batch([
		// ältere, noch offene Links ungültig machen
		db
			.prepare('UPDATE password_resets SET used_at = ? WHERE user_id = ? AND used_at IS NULL')
			.bind(Date.now(), athleteId),
		db
			.prepare(
				'INSERT INTO password_resets (id, user_id, created_by, expires_at) VALUES (?, ?, ?, ?)'
			)
			.bind(await sha256Hex(token), athleteId, coach.id, Date.now() + VALID_MS),
		notifyStatement(db, athleteId, 'password_reset_created', { from: formatRiotId(coach) })
	]);
	return token;
}

export async function findValidReset(db: D1Database, token: string) {
	const row = await db
		.prepare(
			`SELECT r.id, r.user_id, u.name, u.tag FROM password_resets r JOIN users u ON u.id = r.user_id
			 WHERE r.id = ? AND r.used_at IS NULL AND r.expires_at > ?`
		)
		.bind(await sha256Hex(token), Date.now())
		.first<{ id: string; user_id: string; name: string; tag: string }>();
	return row;
}

export async function consumeReset(db: D1Database, token: string, passwordHash: string) {
	const reset = await findValidReset(db, token);
	if (!reset) throw new UserError('Dieser Link ist ungültig oder abgelaufen.', 404);
	await db
		.prepare('UPDATE password_resets SET used_at = ? WHERE id = ?')
		.bind(Date.now(), reset.id)
		.run();
	await updatePassword(db, reset.user_id, passwordHash);
	await deleteUserSessions(db, reset.user_id);
	return reset.user_id;
}
