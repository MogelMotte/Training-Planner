-- Kamera-Station: automatische Aufnahme mit der ScStw-Zeitmessung.

-- 1) Runs: neuer Status 'unfinished' (kein Ergebnis von der Zeitmessung, z. B. Abbruch oder
--    Zeitüberschreitung). SQLite kann CHECK-Bedingungen nicht ändern → Tabelle neu anlegen.
--    Beim Löschen der alten Tabelle würde videos.run_id auf NULL gesetzt – deshalb sichern
--    und danach wiederherstellen.
CREATE TABLE _video_run_links AS SELECT id, run_id FROM videos WHERE run_id IS NOT NULL;

CREATE TABLE runs_new (
	id TEXT PRIMARY KEY,
	event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
	athlete_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	status TEXT NOT NULL CHECK (status IN ('valid', 'fall', 'false_start', 'unfinished')),
	time_ms INTEGER,
	reaction_ms INTEGER,
	fall_part TEXT CHECK (fall_part IN ('tomoa', 'leiter', 'mid', 'oben', 'abschlag')),
	lane TEXT CHECK (lane IN ('links', 'rechts')),
	note TEXT,
	created_by TEXT NOT NULL REFERENCES users (id),
	created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL,
	assist_kg INTEGER
);

INSERT INTO runs_new (id, event_id, athlete_id, status, time_ms, reaction_ms, fall_part, lane, note,
	created_by, created_at, updated_at, assist_kg)
	SELECT id, event_id, athlete_id, status, time_ms, reaction_ms, fall_part, lane, note,
		created_by, created_at, updated_at, assist_kg FROM runs;

DROP TABLE runs;

ALTER TABLE runs_new RENAME TO runs;

CREATE INDEX runs_event ON runs (event_id, athlete_id, created_at);

CREATE INDEX runs_athlete ON runs (athlete_id, created_at);

UPDATE videos SET run_id = (SELECT l.run_id FROM _video_run_links l WHERE l.id = videos.id)
	WHERE id IN (SELECT id FROM _video_run_links);

DROP TABLE _video_run_links;

-- 2) Stationen: eigene, eng begrenzte Geräte-Identität (kein Nutzerkonto).
CREATE TABLE camera_stations (
	id TEXT PRIMARY KEY,
	secret_hash TEXT NOT NULL,
	-- Wiedererkennung der Zeitmessung (aus SystemInfo), um doppelte Stationen zu verhindern
	timing_id TEXT,
	timing_name TEXT,
	created_at INTEGER NOT NULL,
	last_seen_at INTEGER NOT NULL
);

CREATE INDEX camera_stations_timing ON camera_stations (timing_id, last_seen_at);

-- Kurzlebige Beitritts-Codes für den QR-Code (rotieren alle paar Minuten)
CREATE TABLE station_join_tokens (
	token TEXT PRIMARY KEY,
	station_id TEXT NOT NULL REFERENCES camera_stations (id) ON DELETE CASCADE,
	expires_at INTEGER NOT NULL
);

CREATE INDEX station_join_tokens_station ON station_join_tokens (station_id, expires_at);

-- 3) Verbindungen (einzeln oder für eine Gruppe), je 5 Stunden gültig.
--    Werden nie verändert außer ended_at – so bleibt nachvollziehbar, wer wann verbunden war.
CREATE TABLE station_connections (
	id TEXT PRIMARY KEY,
	station_id TEXT NOT NULL REFERENCES camera_stations (id) ON DELETE CASCADE,
	joined_by TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	kind TEXT NOT NULL CHECK (kind IN ('athlete', 'group')),
	athlete_id TEXT REFERENCES users (id) ON DELETE CASCADE,
	group_id TEXT REFERENCES training_groups (id) ON DELETE CASCADE,
	-- bewusst ohne Fremdschlüssel: die Zuordnung bleibt erhalten, auch wenn das Training gelöscht wird
	event_id TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL,
	ended_at INTEGER
);

CREATE INDEX station_connections_station ON station_connections (station_id, created_at);

CREATE INDEX station_connections_athlete ON station_connections (athlete_id, created_at);

CREATE INDEX station_connections_group ON station_connections (group_id, created_at);

-- 4) Aufnahmen: eine Datei pro Rennen (geteilt), 7 Tage zum Zuordnen.
CREATE TABLE station_recordings (
	-- von der Station erzeugt → Wiederholungen sind idempotent
	id TEXT PRIMARY KEY,
	station_id TEXT NOT NULL REFERENCES camera_stations (id) ON DELETE CASCADE,
	started_at INTEGER NOT NULL,
	expires_at INTEGER NOT NULL,
	mode TEXT NOT NULL,
	end_reason TEXT,
	race_state TEXT,
	timing_id TEXT,
	r2_key TEXT NOT NULL,
	thumb_key TEXT,
	-- pending: Rennen begonnen, Datei noch nicht da; uploading; ready
	status TEXT NOT NULL CHECK (status IN ('pending', 'uploading', 'ready')),
	upload_id TEXT,
	parts TEXT NOT NULL DEFAULT '[]',
	uploaded_bytes INTEGER NOT NULL DEFAULT 0,
	size_bytes INTEGER NOT NULL DEFAULT 0,
	width INTEGER,
	height INTEGER,
	fps REAL,
	duration_ms INTEGER,
	created_at INTEGER NOT NULL
);

CREATE INDEX station_recordings_station ON station_recordings (station_id, started_at);

CREATE INDEX station_recordings_expiry ON station_recordings (expires_at);

-- Bahnen einer Aufnahme: jede Bahn ist genau einmal zuordenbar (claim_key)
CREATE TABLE station_recording_lanes (
	recording_id TEXT NOT NULL REFERENCES station_recordings (id) ON DELETE CASCADE,
	lane INTEGER NOT NULL CHECK (lane IN (0, 1)),
	lane_state TEXT NOT NULL,
	status TEXT NOT NULL CHECK (status IN ('valid', 'fall', 'false_start', 'unfinished')),
	time_ms INTEGER,
	reaction_ms INTEGER,
	note TEXT,
	uncertain INTEGER NOT NULL DEFAULT 0,
	claim_key TEXT,
	claimed_by TEXT,
	claimed_athlete_id TEXT,
	run_id TEXT,
	video_id TEXT,
	claimed_at INTEGER,
	PRIMARY KEY (recording_id, lane)
);

-- Wer darf eine Aufnahme sehen und zuordnen – festgehalten beim Rennbeginn,
-- samt Training (pro Athlet:in genau eine Zeile, Einzelverbindung vor Gruppe)
CREATE TABLE station_recording_access (
	recording_id TEXT NOT NULL REFERENCES station_recordings (id) ON DELETE CASCADE,
	athlete_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	event_id TEXT NOT NULL,
	connection_id TEXT NOT NULL,
	via TEXT NOT NULL CHECK (via IN ('athlete', 'group')),
	PRIMARY KEY (recording_id, athlete_id)
);

CREATE INDEX station_recording_access_athlete ON station_recording_access (athlete_id);
