/** Themen der Coach-Notizen (geteilt zwischen Client und Server). */
import { WALL_PARTS, type WallPart } from './runs.ts';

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

export const isStrengthExercise = (v: string): v is StrengthExercise => v in STRENGTH_EXERCISES;

export function isValidTopic(area: string, topic: string) {
	if (area === 'wand') return topic in WALL_TOPICS;
	if (area === 'kraft') return topic in KRAFT_TOPICS;
	return false;
}

export function topicLabel(area: string, topic: string) {
	if (area === 'wand') return WALL_TOPICS[topic as WallPart] ?? topic;
	return KRAFT_TOPICS[topic as KraftTopic] ?? topic;
}

/** „70 kg“ / „72,5 kg“ */
export const formatKg = (kg: number) =>
	`${String(Math.round(kg * 100) / 100).replace('.', ',')} kg`;
