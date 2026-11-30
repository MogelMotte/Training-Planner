-- Phase 7: Coach-Notizen pro Athlet:in (mit Verlauf) und Kraftwerte.

-- area 'wand': topic = Wandpart (tomoa, leiter, mid, oben, abschlag)
-- area 'kraft': topic = Übung (bankdruecken, squats, kreuzheben, klimmzuege, sonstiges)
CREATE TABLE coach_notes (
	id TEXT PRIMARY KEY,
	athlete_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	coach_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	area TEXT NOT NULL CHECK (area IN ('wand', 'kraft')),
	topic TEXT NOT NULL,
	date TEXT NOT NULL,
	text TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

CREATE INDEX coach_notes_athlete ON coach_notes (athlete_id, area, topic, date);

-- kind '1rm': One Rep Max in kg; kind 'workset': Arbeitssatz (kg × Wiederholungen)
CREATE TABLE strength_values (
	id TEXT PRIMARY KEY,
	athlete_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	coach_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	exercise TEXT NOT NULL CHECK (exercise IN ('bankdruecken', 'squats', 'kreuzheben', 'klimmzuege')),
	kind TEXT NOT NULL CHECK (kind IN ('1rm', 'workset')),
	weight_kg REAL NOT NULL,
	reps INTEGER,
	date TEXT NOT NULL,
	created_at INTEGER NOT NULL
);

CREATE INDEX strength_values_athlete ON strength_values (athlete_id, exercise, kind, date);
