-- Notizen und Kraftwerte können jetzt auch Athlet:innen selbst schreiben.
-- coach_id heißt deshalb author_id; Kraftwerte gibt es für beliebige Übungen.

ALTER TABLE coach_notes RENAME COLUMN coach_id TO author_id;

CREATE TABLE strength_values_new (
	id TEXT PRIMARY KEY,
	athlete_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	author_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	-- feste Übungen (bankdruecken, squats, kreuzheben, klimmzuege) oder 'custom:<Name>'
	exercise TEXT NOT NULL,
	kind TEXT NOT NULL CHECK (kind IN ('1rm', 'workset')),
	weight_kg REAL NOT NULL,
	reps INTEGER,
	date TEXT NOT NULL,
	created_at INTEGER NOT NULL
);

INSERT INTO strength_values_new (id, athlete_id, author_id, exercise, kind, weight_kg, reps, date, created_at)
	SELECT id, athlete_id, coach_id, exercise, kind, weight_kg, reps, date, created_at FROM strength_values;

DROP TABLE strength_values;

ALTER TABLE strength_values_new RENAME TO strength_values;

CREATE INDEX strength_values_athlete ON strength_values (athlete_id, exercise, kind, date);
