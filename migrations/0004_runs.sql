-- Phase 4: Runs (Läufe an der Speedwand).
-- Zeiten in Millisekunden als ganze Zahl (5.130 s = 5130), damit nichts gerundet wird.
-- Die Nummer (Run 1, 2, 3 …) ergibt sich aus der Reihenfolge pro Athlet:in und Einheit.

CREATE TABLE runs (
	id TEXT PRIMARY KEY,
	event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
	athlete_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	status TEXT NOT NULL CHECK (status IN ('valid', 'fall', 'false_start')),
	time_ms INTEGER,
	reaction_ms INTEGER,
	fall_part TEXT CHECK (fall_part IN ('tomoa', 'leiter', 'mid', 'oben', 'abschlag')),
	lane TEXT CHECK (lane IN ('links', 'rechts')),
	note TEXT,
	created_by TEXT NOT NULL REFERENCES users (id),
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

CREATE INDEX runs_event ON runs (event_id, athlete_id, created_at);
CREATE INDEX runs_athlete ON runs (athlete_id, created_at);
