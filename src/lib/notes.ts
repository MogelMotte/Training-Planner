/** Themen der Notizen (geteilt zwischen Client und Server). */
import { WALL_PARTS, type WallPart } from './runs.ts';
import { WALL_NOTE_PARTS, type WallNotePart } from './wall.ts';

export type NoteArea = 'wand' | 'kraft';
export type StrengthExercise = 'bankdruecken' | 'squats' | 'kreuzheben' | 'klimmzuege';
export type KraftTopic = StrengthExercise | 'sonstiges';

export const STRENGTH_EXERCISES: Record<StrengthExercise, string> = {
	bankdruecken: 'Bankdrücken',
	squats: 'Squats',
	kreuzheben: 'Kreuzheben',
	klimmzuege: 'Klimmzüge'
};

export const KRAFT_TOPICS: Record<KraftTopic, string> = {
	...STRENGTH_EXERCISES,
	sonstiges: 'Sonstiges'
};

export const WALL_TOPICS: Record<WallPart, string> = WALL_PARTS;

/** Eigene Übungen werden als „custom:<Name>“ gespeichert. */
export const CUSTOM_PREFIX = 'custom:';

export function customExerciseKey(rawName: string): string | null {
	const name = rawName.trim().replace(/\s+/g, ' ');
	if (name.length < 2 || name.length > 40) return null;
	return CUSTOM_PREFIX + name;
}

export const isCustomExercise = (key: string) =>
	key.startsWith(CUSTOM_PREFIX) && customExerciseKey(key.slice(CUSTOM_PREFIX.length)) === key;

export const isStrengthExercise = (v: string): v is StrengthExercise => v in STRENGTH_EXERCISES;

/** Übungen, für die es Kraftwerte (1RM, Arbeitssätze) gibt. */
export const hasStrengthValues = (key: string) => isStrengthExercise(key) || isCustomExercise(key);

export function isValidTopic(area: string, topic: string) {
	// Neu: Leiter + Mid-Skip zusammen; die alten Einzelthemen bleiben gültig
	if (area === 'wand') return topic in WALL_NOTE_PARTS || topic in WALL_TOPICS;
	if (area === 'kraft') return topic in KRAFT_TOPICS || isCustomExercise(topic);
	return false;
}

export function topicLabel(area: string, topic: string) {
	if (area === 'wand')
		return WALL_NOTE_PARTS[topic as WallNotePart] ?? WALL_TOPICS[topic as WallPart] ?? topic;
	if (topic.startsWith(CUSTOM_PREFIX)) return topic.slice(CUSTOM_PREFIX.length);
	return KRAFT_TOPICS[topic as KraftTopic] ?? topic;
}

/** „70 kg“ / „72,5 kg“ */
export const formatKg = (kg: number) =>
	`${String(Math.round(kg * 100) / 100).replace('.', ',')} kg`;
