-- Kamera-Station: Aufnahmen für sich selbst ausblenden (bleibt für alle anderen sichtbar)
CREATE TABLE station_recording_hidden (
	recording_id TEXT NOT NULL REFERENCES station_recordings (id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	hidden_at INTEGER NOT NULL,
	PRIMARY KEY (recording_id, user_id)
);
