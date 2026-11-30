import { db, videos } from '#lib/server/env.ts';
import type { PageServerLoad } from './$types';

/** Einfacher Systemcheck: Sind Datenbank (D1) und Video-Speicher (R2) erreichbar? */
export const load: PageServerLoad = async () => {
	const result = { db: false, r2: false, migrations: [] as string[], error: '' };
	try {
		const { results } = await db()
			.prepare('SELECT name FROM d1_migrations ORDER BY id')
			.all<{ name: string }>();
		result.migrations = results.map((r) => r.name);
		result.db = true;
	} catch (e) {
		result.error = 'Datenbank: ' + (e as Error).message;
	}
	try {
		await videos().list({ limit: 1 });
		result.r2 = true;
	} catch (e) {
		result.error += ' Video-Speicher: ' + (e as Error).message;
	}
	return result;
};
