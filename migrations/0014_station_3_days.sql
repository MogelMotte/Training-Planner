-- Kamera-Station: Aufnahmen sind nur noch 3 Tage (statt 7) zum Zuordnen verfügbar.
-- Bereits vorhandene Aufnahmen bekommen ebenfalls die kürzere Frist (ab Aufnahmebeginn).
UPDATE station_recordings
SET expires_at = started_at + 3 * 24 * 60 * 60 * 1000
WHERE expires_at > started_at + 3 * 24 * 60 * 60 * 1000;
