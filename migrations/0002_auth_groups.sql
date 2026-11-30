-- Phase 2: Nutzer, Sessions, Anfragen, Coach-Athlet-Verbindungen, Gruppen, Benachrichtigungen.
-- Zeitstempel sind Millisekunden seit 1970 (JavaScript Date.now()).

CREATE TABLE users (
	id TEXT PRIMARY KEY,
	email TEXT NOT NULL UNIQUE,
	password_hash TEXT NOT NULL,
	name TEXT NOT NULL,
	tag TEXT NOT NULL,
	name_lc TEXT NOT NULL,
	tag_lc TEXT NOT NULL,
	role TEXT NOT NULL CHECK (role IN ('athlete', 'coach')),
	created_at INTEGER NOT NULL
);

CREATE UNIQUE INDEX users_riot_id ON users (name_lc, tag_lc);

CREATE TABLE sessions (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	expires_at INTEGER NOT NULL
);

CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE password_resets (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	created_by TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	expires_at INTEGER NOT NULL,
	used_at INTEGER
);

CREATE INDEX password_resets_user ON password_resets (user_id);

CREATE TABLE training_groups (
	id TEXT PRIMARY KEY,
	name TEXT NOT NULL,
	owner_id TEXT NOT NULL REFERENCES users (id),
	created_at INTEGER NOT NULL
);

CREATE TABLE group_members (
	group_id TEXT NOT NULL REFERENCES training_groups (id) ON DELETE CASCADE,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	role TEXT NOT NULL CHECK (role IN ('athlete', 'coach')),
	added_at INTEGER NOT NULL,
	PRIMARY KEY (group_id, user_id)
);

CREATE INDEX group_members_user ON group_members (user_id);

-- kind = 'athlete': Coach (from) lädt Athlet (to) ein, optional direkt in eine Gruppe.
-- kind = 'cocoach': Gruppen-Ersteller (from) lädt weiteren Coach (to) in eine Gruppe ein.
CREATE TABLE requests (
	id TEXT PRIMARY KEY,
	kind TEXT NOT NULL CHECK (kind IN ('athlete', 'cocoach')),
	from_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	to_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	group_id TEXT REFERENCES training_groups (id) ON DELETE SET NULL,
	status TEXT NOT NULL CHECK (status IN ('pending', 'accepted', 'declined', 'withdrawn')),
	created_at INTEGER NOT NULL,
	responded_at INTEGER
);

CREATE INDEX requests_to ON requests (to_id, status);
CREATE INDEX requests_from ON requests (from_id, status);

CREATE TABLE coach_athletes (
	coach_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	athlete_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	created_at INTEGER NOT NULL,
	PRIMARY KEY (coach_id, athlete_id)
);

CREATE INDEX coach_athletes_athlete ON coach_athletes (athlete_id);

CREATE TABLE notifications (
	id TEXT PRIMARY KEY,
	user_id TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
	type TEXT NOT NULL,
	data TEXT NOT NULL DEFAULT '{}',
	created_at INTEGER NOT NULL,
	read_at INTEGER
);

CREATE INDEX notifications_user ON notifications (user_id, created_at);
