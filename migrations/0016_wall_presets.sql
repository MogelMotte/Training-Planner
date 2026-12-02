-- Trainingsplanung: Vorlagen gibt es jetzt für Kraft und für Wand (Läufe, Starts, Parts).
-- Vorhandene Vorlagen sind Kraft-Vorlagen. Namen sind pro Art eindeutig.
ALTER TABLE strength_presets ADD COLUMN kind TEXT NOT NULL DEFAULT 'kraft' CHECK (kind IN ('kraft', 'wand'));

DROP INDEX strength_presets_owner_name;

CREATE UNIQUE INDEX strength_presets_owner_kind_name ON strength_presets (owner_id, kind, name_lc);
