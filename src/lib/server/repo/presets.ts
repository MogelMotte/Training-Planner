/**
 * Kraft-Vorlagen: jede Person legt sich eigene, benannte Übungszusammenstellungen an
 * (Übung, Sätze, Wiederholungen, Pause, Gewicht) und übernimmt sie beim Planen mit einem Tipp.
 */
import type { ExerciseRow } from '#lib/training.ts';
import { UserError } from '../errors.ts';
import { listExercises } from './events.ts';
import type { User } from './users.ts';

export interface StrengthPreset {
	id: string;
	name: string;
	exercises: ExerciseRow[];
}

export const PRESET_NAME_MAX = 40;
const MAX_PRESETS = 50;
const MAX_EXERCISES = 30;

function parseExercises(raw: string): ExerciseRow[] {
	try {
		const v: unknown = JSON.parse(raw);
		return Array.isArray(v) ? (v as ExerciseRow[]) : [];
	} catch {
		return [];
	}
}

export async function listPresets(db: D1Database, userId: string): Promise<StrengthPreset[]> {
	const { results } = await db
		.prepare('SELECT id, name, exercises FROM strength_presets WHERE owner_id = ? ORDER BY name_lc')
		.bind(userId)
		.all<{ id: string; name: string; exercises: string }>();
	return results.map((r) => ({ id: r.id, name: r.name, exercises: parseExercises(r.exercises) }));
}

/** Eingaben prüfen: nur Übungen aus der eigenen Bibliothek, sinnvolle Zahlen */
async function cleanExercises(db: D1Database, user: User, input: unknown): Promise<ExerciseRow[]> {
	if (!Array.isArray(input) || !input.length)
		throw new UserError('Bitte füg mindestens eine Übung hinzu.');
	if (input.length > MAX_EXERCISES)
		throw new UserError(`Höchstens ${MAX_EXERCISES} Übungen pro Vorlage.`);
	const allowed = new Set((await listExercises(db, user.id)).map((e) => e.id));
	const num = (v: unknown, min: number, max: number, label: string) => {
		if (v === null || v === undefined || v === '') return null;
		const n = Number(v);
		if (!Number.isFinite(n) || n < min || n > max)
			throw new UserError(`${label} muss zwischen ${min} und ${max} liegen.`);
		return n;
	};
	return input.map((raw) => {
		const r = (raw ?? {}) as Record<string, unknown>;
		const exerciseId = typeof r.exerciseId === 'string' ? r.exerciseId : '';
		if (!allowed.has(exerciseId)) throw new UserError('Unbekannte Übung in der Vorlage.');
		const reps =
			typeof r.reps === 'string' || typeof r.reps === 'number' ? String(r.reps).trim() : '';
		if (reps && (reps.length > 12 || !/^[\d\s–\-x×/+]+$/.test(reps)))
			throw new UserError('Wiederholungen: bitte nur Zahlen, z. B. „6“ oder „8–10“.');
		const sets = num(r.sets, 1, 50, 'Sätze');
		const rest = num(r.restSeconds, 0, 3600, 'Pause');
		return {
			exerciseId,
			sets: sets === null ? null : Math.round(sets),
			reps: reps || null,
			restSeconds: rest === null ? null : Math.round(rest),
			weightKg: num(r.weightKg, 0, 1000, 'Gewicht')
		};
	});
}

/** Neue Vorlage anlegen oder eine eigene überschreiben (gleiche ID) */
export async function savePreset(
	db: D1Database,
	user: User,
	input: { id?: string | null; name: string; exercises: unknown }
): Promise<StrengthPreset> {
	const name = input.name.trim().replace(/\s+/g, ' ');
	if (!name) throw new UserError('Bitte gib der Vorlage einen Namen.');
	if (name.length > PRESET_NAME_MAX)
		throw new UserError(`Der Name darf höchstens ${PRESET_NAME_MAX} Zeichen lang sein.`);
	const exercises = await cleanExercises(db, user, input.exercises);
	const nameLc = name.toLocaleLowerCase('de');
	const now = Date.now();

	const sameName = await db
		.prepare('SELECT id FROM strength_presets WHERE owner_id = ? AND name_lc = ?')
		.bind(user.id, nameLc)
		.first<{ id: string }>();
	if (sameName && sameName.id !== input.id)
		throw new UserError(`Eine Vorlage „${name}“ gibt es schon.`);

	if (input.id) {
		const res = await db
			.prepare(
				'UPDATE strength_presets SET name = ?, name_lc = ?, exercises = ?, updated_at = ? WHERE id = ? AND owner_id = ?'
			)
			.bind(name, nameLc, JSON.stringify(exercises), now, input.id, user.id)
			.run();
		if (!res.meta.changes) throw new UserError('Vorlage nicht gefunden.', 404);
		return { id: input.id, name, exercises };
	}

	const count = await db
		.prepare('SELECT COUNT(*) AS n FROM strength_presets WHERE owner_id = ?')
		.bind(user.id)
		.first<{ n: number }>();
	if ((count?.n ?? 0) >= MAX_PRESETS)
		throw new UserError(`Höchstens ${MAX_PRESETS} Vorlagen – lösch zuerst eine alte.`);
	const id = crypto.randomUUID();
	await db
		.prepare(
			`INSERT INTO strength_presets (id, owner_id, name, name_lc, exercises, created_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?)`
		)
		.bind(id, user.id, name, nameLc, JSON.stringify(exercises), now, now)
		.run();
	return { id, name, exercises };
}

export async function deletePreset(db: D1Database, user: User, id: string) {
	const res = await db
		.prepare('DELETE FROM strength_presets WHERE id = ? AND owner_id = ?')
		.bind(id, user.id)
		.run();
	if (!res.meta.changes) throw new UserError('Vorlage nicht gefunden.', 404);
}
