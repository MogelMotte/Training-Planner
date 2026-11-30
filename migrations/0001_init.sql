-- Phase 1: Grundtabelle für App-Metadaten.
-- Weitere Tabellen folgen in den nächsten Migrationen.
CREATE TABLE IF NOT EXISTS app_meta (
	key TEXT PRIMARY KEY,
	value TEXT NOT NULL
);

INSERT OR IGNORE INTO app_meta (key, value) VALUES ('schema_created_at', datetime('now'));
