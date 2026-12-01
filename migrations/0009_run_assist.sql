-- Entlastung (Gegengewicht, das beim Laufen hochzieht) in kg.
-- NULL = ohne Entlastung. Läufe mit Entlastung zählen nicht für PB, Tagesbestzeit und Schnitt.
ALTER TABLE runs ADD COLUMN assist_kg INTEGER;
