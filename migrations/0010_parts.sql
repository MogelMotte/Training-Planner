-- Parts: einzelne Wandabschnitte statt ganzer Läufe (Start, Mitte, Oben).
-- Zählen nie als Run, PB oder Tagesbestzeit. Videos können statt mit einem Run mit einem Part verknüpft sein.
CREATE TABLE parts (
	id TEXT PRIMARY KEY,
	event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
	athlete_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	section TEXT NOT NULL CHECK (section IN ('start', 'mitte', 'oben')),
	time_ms INTEGER,
	note TEXT,
	created_by TEXT NOT NULL REFERENCES users (id),
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

CREATE INDEX parts_event ON parts (event_id, athlete_id, created_at);

ALTER TABLE videos ADD COLUMN part_id TEXT REFERENCES parts (id) ON DELETE SET NULL;
