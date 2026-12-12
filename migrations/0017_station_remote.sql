-- Kamera-Station fernsteuern: Zustand der Station (für verbundene Handys) und Befehle an sie
ALTER TABLE camera_stations ADD COLUMN state TEXT;

ALTER TABLE camera_stations ADD COLUMN state_at INTEGER;

CREATE TABLE station_commands (
	id TEXT PRIMARY KEY,
	station_id TEXT NOT NULL REFERENCES camera_stations (id) ON DELETE CASCADE,
	-- stop | zoom | lanes
	command TEXT NOT NULL,
	value TEXT,
	created_by TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL,
	done_at INTEGER
);

CREATE INDEX station_commands_station ON station_commands (station_id, done_at, created_at);
