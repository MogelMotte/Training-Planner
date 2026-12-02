/**
 * Trainings-Vorlagen: jede Person legt sich eigene, benannte Vorlagen an und übernimmt sie
 * beim Planen mit einem Tipp.
 * - Kraft: Übungen mit Sätzen, Wiederholungen, Pause und Gewicht
 * - Wand: Bausteine wie „5× Ganzer Lauf“, „6× Start“, „4× Part Start“
 */
import type { ExerciseRow } from '#lib/training.ts';
import { cleanWallItems, type WallItem } from '#lib/wall-plan.ts';
import { UserError } from '../errors.ts';
import { listExercises } from './events.ts';
import type { User } from './users.ts';

export type PresetKind = 'kraft' | 'wand';

export interface StrengthPreset {
	id: string;
	name: string;
	exercises: ExerciseRow[];
}

export interface WallPreset {
	id: string;
	name: string;
	items: WallItem[];
}

export const PRESET_NAME_MAX = 40;
const MAX_PRESETS = 50;
const MAX_EXERCISES = 30;

function parseList<T>(raw: string): T[] {
	try {
		const v: unknown = JSON.parse(raw);
		return Array.isArray(v) ? (v as T[]) : [];
	} catch {
		return [];
	}
}

async function listRaw(db: D1Database, userId: string, kind: PresetKind) {
	const { results } = await db
		.prepare(
			'SELECT id, name, exercises FROM strength_presets WHERE owner_id = ? AND kind = ? ORDER BY name_lc'
		)
		.bind(userId, kind)
		.all<{ id: string; name: string; exercises: string }>();
	return results;
}

/** Kraft-Vorlagen */
export async function listPresets(db: D1Database, userId: string): Promise<StrengthPreset[]> {
	return (await listRaw(db, userId, 'kraft')).map((r) => ({
		id: r.id,
		name: r.name,
		exercises: parseList<ExerciseRow>(r.exercises)
	}));
}

/** Wand-Vorlagen */
export async function listWallPresets(db: D1Database, userId: string): Promise<WallPreset[]> {
	return (await listRaw(db, userId, 'wand')).map((r) => ({
		id: r.id,
		name: r.name,
		items: parseList<WallItem>(r.exercises)
	}));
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
	input: {
		id?: string | null;
		name: string;
		kind?: PresetKind;
		exercises?: unknown;
		items?: unknown;
	}
): Promise<{
	id: string;
	name: string;
	kind: PresetKind;
	exercises?: ExerciseRow[];
	items?: WallItem[];
}> {
	const kind: PresetKind = input.kind === 'wand' ? 'wand' : 'kraft';
	const name = input.name.trim().replace(/\s+/g, ' ');
	if (!name) throw new UserError('Bitte gib der Vorlage einen Namen.');
	if (name.length > PRESET_NAME_MAX)
		throw new UserError(`Der Name darf höchstens ${PRESET_NAME_MAX} Zeichen lang sein.`);
	let content: ExerciseRow[] | WallItem[];
	if (kind === 'kraft') content = await cleanExercises(db, user, input.exercises);
	else
		try {
			content = cleanWallItems(input.items);
		} catch (e) {
			throw new UserError(e instanceof Error ? e.message : 'Ungültige Vorlage.');
		}
	const nameLc = name.toLocaleLowerCase('de');
	const now = Date.now();

	const sameName = await db
		.prepare('SELECT id FROM strength_presets WHERE owner_id = ? AND kind = ? AND name_lc = ?')
		.bind(user.id, kind, nameLc)
		.first<{ id: string }>();
	if (sameName && sameName.id !== input.id)
		throw new UserError(`Eine Vorlage „${name}“ gibt es schon.`);

	const result =
		kind === 'kraft'
			? { name, kind, exercises: content as ExerciseRow[] }
			: { name, kind, items: content as WallItem[] };

	if (input.id) {
		const res = await db
			.prepare(
				'UPDATE strength_presets SET name = ?, name_lc = ?, exercises = ?, updated_at = ? WHERE id = ? AND owner_id = ? AND kind = ?'
			)
			.bind(name, nameLc, JSON.stringify(content), now, input.id, user.id, kind)
			.run();
		if (!res.meta.changes) throw new UserError('Vorlage nicht gefunden.', 404);
		return { id: input.id, ...result };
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
			`INSERT INTO strength_presets (id, owner_id, kind, name, name_lc, exercises, created_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
		)
		.bind(id, user.id, kind, name, nameLc, JSON.stringify(content), now, now)
		.run();
	return { id, ...result };
}

export async function deletePreset(db: D1Database, user: User, id: string) {
	const res = await db
		.prepare('DELETE FROM strength_presets WHERE id = ? AND owner_id = ?')
		.bind(id, user.id)
		.run();
	if (!res.meta.changes) throw new UserError('Vorlage nicht gefunden.', 404);
}

/** Eine eigene Vorlage (beliebiger Art) – z. B. für „Training mit Vorlage anlegen“ */
export async function getOwnPreset(db: D1Database, userId: string, id: string) {
	const r = await db
		.prepare('SELECT id, name, kind, exercises FROM strength_presets WHERE id = ? AND owner_id = ?')
		.bind(id, userId)
		.first<{ id: string; name: string; kind: PresetKind; exercises: string }>();
	if (!r) return null;
	return r.kind === 'wand'
		? { id: r.id, name: r.name, kind: r.kind, items: parseList<WallItem>(r.exercises) }
		: { id: r.id, name: r.name, kind: r.kind, exercises: parseList<ExerciseRow>(r.exercises) };
}
