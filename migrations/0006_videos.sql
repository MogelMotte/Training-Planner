-- Phase 6: Videos (Dateien liegen privat in R2, hier nur die Metadaten).
CREATE TABLE videos (
	id TEXT PRIMARY KEY,
	event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
	athlete_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	uploaded_by TEXT NOT NULL REFERENCES users (id),
	run_id TEXT REFERENCES runs (id) ON DELETE SET NULL,
	r2_key TEXT NOT NULL,
	thumb_key TEXT,
	-- 'uploading' während des Hochladens, 'ready' nach erfolgreicher Prüfung
	status TEXT NOT NULL CHECK (status IN ('uploading', 'ready')),
	upload_id TEXT,
	parts TEXT NOT NULL DEFAULT '[]',
	uploaded_bytes INTEGER NOT NULL DEFAULT 0,
	size_bytes INTEGER NOT NULL,
	width INTEGER,
	height INTEGER,
	fps REAL,
	duration_ms INTEGER,
	created_at INTEGER NOT NULL
);

CREATE INDEX videos_event ON videos (event_id, created_at);
CREATE INDEX videos_athlete ON videos (athlete_id, created_at);
CREATE INDEX videos_run ON videos (run_id);
