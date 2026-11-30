-- Phase 3: Kalendereinträge (zunächst Trainingseinheiten) und Kraft-Übungen.
-- Datumswerte als 'YYYY-MM-DD' (Ortszeit Europe/Zurich), Uhrzeiten als 'HH:MM'.

CREATE TABLE events (
	id TEXT PRIMARY KEY,
	-- NULL = Einzeltraining ohne Gruppe (sichtbar für Ersteller:in und zugewiesene Athlet:innen)
	group_id TEXT REFERENCES training_groups (id) ON DELETE CASCADE,
	created_by TEXT NOT NULL REFERENCES users (id),
	type TEXT NOT NULL DEFAULT 'training',
	category TEXT CHECK (category IN ('kraft', 'ausdauer', 'wand')),
	title TEXT,
	location TEXT,
	date TEXT NOT NULL,
	end_date TEXT NOT NULL,
	start_time TEXT,
	end_time TEXT,
	plan TEXT,
	-- 1 = gilt für alle Athlet:innen der Gruppe (auch später hinzugekommene)
	all_athletes INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

CREATE INDEX events_group_date ON events (group_id, date);
CREATE INDEX events_creator_date ON events (created_by, date);

CREATE TABLE event_athletes (
	event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
	athlete_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	PRIMARY KEY (event_id, athlete_id)
);

CREATE INDEX event_athletes_athlete ON event_athletes (athlete_id);

-- Übungsbibliothek: coach_id NULL = Standardübung für alle
CREATE TABLE exercises (
	id TEXT PRIMARY KEY,
	coach_id TEXT REFERENCES users (id) ON DELETE CASCADE,
	name TEXT NOT NULL,
	name_lc TEXT NOT NULL,
	created_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX exercises_coach_name ON exercises (coalesce(coach_id, ''), name_lc);

INSERT INTO exercises (id, coach_id, name, name_lc, created_at) VALUES
	('std-bankdruecken', NULL, 'Bankdrücken', 'bankdrücken', 0),
	('std-squats', NULL, 'Squats', 'squats', 0),
	('std-kreuzheben', NULL, 'Kreuzheben', 'kreuzheben', 0),
	('std-klimmzuege', NULL, 'Klimmzüge', 'klimmzüge', 0);

CREATE TABLE event_exercises (
	id TEXT PRIMARY KEY,
	event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
	exercise_id TEXT NOT NULL REFERENCES exercises (id),
	position INTEGER NOT NULL,
	sets INTEGER,
	reps TEXT,
	rest_seconds INTEGER,
	weight_kg REAL
);

CREATE INDEX event_exercises_event ON event_exercises (event_id, position);
