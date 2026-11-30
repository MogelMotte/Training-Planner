-- Phase 5: weitere Eintragstypen, Verletzt/Krank-Meldungen und Trainingsphasen.

-- Eintragstypen in events.type: 'training', 'appointment' (Termin), 'exam' (Klausur),
-- 'competition' (Wettkampf), 'camp' (Trainingslager), 'absence' (verletzt/krank).
-- visibility: 'group' = alle Gruppenmitglieder sehen es, 'private' = nur ich und meine Coaches.
ALTER TABLE events ADD COLUMN visibility TEXT NOT NULL DEFAULT 'group';
ALTER TABLE events ADD COLUMN absence_kind TEXT;

CREATE INDEX events_end_date ON events (end_date);

CREATE TABLE phases (
	id TEXT PRIMARY KEY,
	-- NULL = gilt für einzelne verbundene Athlet:innen ohne Gruppe
	group_id TEXT REFERENCES training_groups (id) ON DELETE CASCADE,
	created_by TEXT NOT NULL REFERENCES users (id),
	type TEXT NOT NULL CHECK (
		type IN ('hypertrophie', 'maximalkraft', 'kraftausdauer', 'explosivkraft', 'schnellkraft')
	),
	start_date TEXT NOT NULL,
	end_date TEXT NOT NULL,
	all_athletes INTEGER NOT NULL DEFAULT 1,
	note TEXT,
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);

CREATE INDEX phases_group_date ON phases (group_id, start_date);

CREATE TABLE phase_athletes (
	phase_id TEXT NOT NULL REFERENCES phases (id) ON DELETE CASCADE,
	athlete_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	PRIMARY KEY (phase_id, athlete_id)
);

CREATE INDEX phase_athletes_athlete ON phase_athletes (athlete_id);
