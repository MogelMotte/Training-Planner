/**
 * Test-Hilfe: Startet eine frische, flüchtige lokale D1-Datenbank (Miniflare) mit allen Migrationen.
 * Nur für Vitest gedacht.
 */
import { getPlatformProxy } from 'wrangler';
import { ensureMigrated } from '../db/migrate.ts';
import { createUser, type Role, type User } from '../repo/users.ts';

export async function setupTestDb() {
	const proxy = await getPlatformProxy<Env>({ persist: false });
	const db = proxy.env.DB;
	await ensureMigrated(db, { force: true });
	let n = 0;
	async function user(name: string, role: Role): Promise<User> {
		n++;
		return createUser(db, {
			email: `${name.toLowerCase()}${n}@test.local`,
			passwordHash: 'x',
			name,
			tag: `T${n}X`,
			role
		});
	}
	return { db, bucket: proxy.env.VIDEOS, user, dispose: () => proxy.dispose() };
}
