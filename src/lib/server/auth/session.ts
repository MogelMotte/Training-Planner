import type { Cookies } from '@sveltejs/kit';
import type { User } from '../repo/users.ts';
import { randomToken, sha256Hex } from './token.ts';

/**
 * Sessions: Im Cookie liegt ein zufälliges Token, in der Datenbank nur dessen SHA-256-Hash.
 * Wer die Datenbank liest, kann sich damit also nicht einloggen.
 */
export const SESSION_COOKIE = 'session';
const DAY = 24 * 60 * 60 * 1000;
const SESSION_DAYS = 30;
const RENEW_BELOW_DAYS = 15;

export async function createSession(db: D1Database, userId: string) {
	const token = randomToken();
	const expiresAt = Date.now() + SESSION_DAYS * DAY;
	await db
		.prepare('INSERT INTO sessions (id, user_id, expires_at) VALUES (?, ?, ?)')
		.bind(await sha256Hex(token), userId, expiresAt)
		.run();
	return { token, expiresAt };
}

export async function validateSession(
	db: D1Database,
	token: string
): Promise<{ user: User; expiresAt: number; renewed: boolean } | null> {
	const id = await sha256Hex(token);
	const row = await db
		.prepare(
			`SELECT s.expires_at, u.id, u.email, u.name, u.tag, u.role, u.created_at
			 FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?`
		)
		.bind(id)
		.first<User & { expires_at: number }>();
	if (!row) return null;

	const now = Date.now();
	if (row.expires_at < now) {
		await db.prepare('DELETE FROM sessions WHERE id = ?').bind(id).run();
		return null;
	}

	let expiresAt = row.expires_at;
	let renewed = false;
	if (expiresAt - now < RENEW_BELOW_DAYS * DAY) {
		expiresAt = now + SESSION_DAYS * DAY;
		renewed = true;
		await db.prepare('UPDATE sessions SET expires_at = ? WHERE id = ?').bind(expiresAt, id).run();
	}

	const { expires_at: _expires, ...user } = row;
	void _expires;
	return { user, expiresAt, renewed };
}

export async function deleteSession(db: D1Database, token: string) {
	await db
		.prepare('DELETE FROM sessions WHERE id = ?')
		.bind(await sha256Hex(token))
		.run();
}

export async function deleteUserSessions(db: D1Database, userId: string) {
	await db.prepare('DELETE FROM sessions WHERE user_id = ?').bind(userId).run();
}

export function setSessionCookie(cookies: Cookies, token: string, expiresAt: number) {
	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		secure: true,
		sameSite: 'lax',
		expires: new Date(expiresAt)
	});
}

export function clearSessionCookie(cookies: Cookies) {
	cookies.delete(SESSION_COOKIE, { path: '/' });
}
