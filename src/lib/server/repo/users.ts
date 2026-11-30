import { lc } from '#lib/riot-id.ts';

export type Role = 'athlete' | 'coach';

export interface User {
	id: string;
	email: string;
	name: string;
	tag: string;
	role: Role;
	created_at: number;
}

/** Was andere Nutzer von einer Person sehen dürfen (keine E-Mail). */
export interface PublicUser {
	id: string;
	name: string;
	tag: string;
	role: Role;
}

const USER_COLS = 'id, email, name, tag, role, created_at';

export async function findUserById(db: D1Database, id: string) {
	return db.prepare(`SELECT ${USER_COLS} FROM users WHERE id = ?`).bind(id).first<User>();
}

export async function findUserByEmail(db: D1Database, email: string) {
	return db
		.prepare(`SELECT ${USER_COLS}, password_hash FROM users WHERE email = ?`)
		.bind(email.trim().toLowerCase())
		.first<User & { password_hash: string }>();
}

export async function findUserByRiotId(db: D1Database, name: string, tag: string) {
	return db
		.prepare(`SELECT ${USER_COLS} FROM users WHERE name_lc = ? AND tag_lc = ?`)
		.bind(lc(name), lc(tag))
		.first<User>();
}

export async function riotIdTaken(db: D1Database, name: string, tag: string, exceptId?: string) {
	const row = await db
		.prepare('SELECT id FROM users WHERE name_lc = ? AND tag_lc = ? AND id != ?')
		.bind(lc(name), lc(tag), exceptId ?? '')
		.first();
	return row !== null;
}

export async function createUser(
	db: D1Database,
	input: { email: string; passwordHash: string; name: string; tag: string; role: Role }
): Promise<User> {
	const user: User = {
		id: crypto.randomUUID(),
		email: input.email.trim().toLowerCase(),
		name: input.name,
		tag: input.tag,
		role: input.role,
		created_at: Date.now()
	};
	await db
		.prepare(
			`INSERT INTO users (id, email, password_hash, name, tag, name_lc, tag_lc, role, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
		)
		.bind(
			user.id,
			user.email,
			input.passwordHash,
			user.name,
			user.tag,
			lc(user.name),
			lc(user.tag),
			user.role,
			user.created_at
		)
		.run();
	return user;
}

export async function updateRiotId(db: D1Database, id: string, name: string, tag: string) {
	await db
		.prepare('UPDATE users SET name = ?, tag = ?, name_lc = ?, tag_lc = ? WHERE id = ?')
		.bind(name, tag, lc(name), lc(tag), id)
		.run();
}

export async function updateRole(db: D1Database, id: string, role: Role) {
	await db.prepare('UPDATE users SET role = ? WHERE id = ?').bind(role, id).run();
}

export async function updatePassword(db: D1Database, id: string, passwordHash: string) {
	await db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(passwordHash, id).run();
}

export async function getPasswordHash(db: D1Database, id: string) {
	const row = await db
		.prepare('SELECT password_hash FROM users WHERE id = ?')
		.bind(id)
		.first<{ password_hash: string }>();
	return row?.password_hash ?? null;
}

export function isUniqueError(err: unknown): boolean {
	return err instanceof Error && /UNIQUE constraint failed/i.test(err.message);
}
