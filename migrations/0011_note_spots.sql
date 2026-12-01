-- Notizen an einer bestimmten Stelle der Wand (Griff, Tritt, Standfläche).
-- NULL = allgemeine Notiz zum Wandpart. Die Stellen sind im Code definiert (src/lib/wall.ts).
ALTER TABLE coach_notes ADD COLUMN spot TEXT;
