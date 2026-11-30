import { splitSql } from './sql-split.ts';

/**
 * Spielt die Migrationen aus ./migrations automatisch ein.
 *
 * Warum in der App und nicht im Deploy-Schritt? So braucht das Cloudflare-Build-Token
 * keine D1-Rechte und lokale Entwicklung funktioniert ohne Zusatzbefehl.
 * Die Tabelle `d1_migrations` ist kompatibel mit `wrangler d1 migrations`.
 */
const files = import.meta.glob<string>('/migrations/*.sql', {
	query: '?raw',
	import: 'default',
	eager: true
});

export const migrations = Object.entries(files)
	.map(([path, sql]) => ({ name: path.split('/').pop()!, sql }))
	.sort((a, b) => a.name.localeCompare(b.name));

let done: Promise<void> | null = null;

export function ensureMigrated(db: D1Database, opts?: { force?: boolean }): Promise<void> {
	if (opts?.force) return runMigrations(db);
	if (!done) {
		done = runMigrations(db).catch((err) => {
			done = null; // beim nächsten Request erneut versuchen
			throw err;
		});
	}
	return done;
}

async function runMigrations(db: D1Database) {
	await db
		.prepare(
			`CREATE TABLE IF NOT EXISTS d1_migrations (
				id INTEGER PRIMARY KEY AUTOINCREMENT,
				name TEXT UNIQUE,
				applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL
			)`
		)
		.run();

	const { results } = await db.prepare('SELECT name FROM d1_migrations').all<{ name: string }>();
	const applied = new Set(results.map((r) => r.name));

	for (const m of migrations) {
		if (applied.has(m.name)) continue;
		const statements = splitSql(m.sql).map((s) => db.prepare(s));
		statements.push(db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').bind(m.name));
		try {
			// batch = eine Transaktion: entweder alles oder nichts
			await db.batch(statements);
		} catch (err) {
			// Parallel laufende Instanz war schneller? Dann ist alles gut.
			const check = await db
				.prepare('SELECT 1 FROM d1_migrations WHERE name = ?')
				.bind(m.name)
				.first();
			if (!check) throw err;
		}
	}
}
