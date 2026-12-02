-- Kraft-Vorlagen: eigene, benannte Übungszusammenstellungen (z. B. „Kraft 1“) pro Person
CREATE TABLE strength_presets (
	id TEXT PRIMARY KEY,
	owner_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	name_lc TEXT NOT NULL,
	-- JSON: [{ exerciseId, sets, reps, restSeconds, weightKg }]
	exercises TEXT NOT NULL DEFAULT '[]',
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX strength_presets_owner_name ON strength_presets (owner_id, name_lc);
