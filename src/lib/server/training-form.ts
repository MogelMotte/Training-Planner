/**
 * Gemeinsame Logik für „Training anlegen“ und „Training bearbeiten“.
 */
import type { Cookies } from '@sveltejs/kit';
import { extraGroups, field } from './form.ts';
import { pick, readPrefs } from './prefs.ts';
import {
	athletesOfGroups,
	lastExerciseValues,
	listExercises,
	type ExerciseInput,
	type TrainingInput
} from './repo/events.ts';
import { listPresets, listWallPresets } from './repo/presets.ts';
import { listConnectedAthletes, listMyGroups } from './repo/team.ts';
import type { User } from './repo/users.ts';

const toNum = (v: unknown): number | null => {
	if (v === null || v === undefined || v === '') return null;
	if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
	if (typeof v !== 'string') return NaN;
	const n = Number(v.replace(',', '.'));
	return Number.isFinite(n) ? n : NaN;
};

export function parseTrainingForm(form: FormData): TrainingInput {
	let exercises: ExerciseInput[] = [];
	try {
		const raw = JSON.parse(field(form, 'exercises') || '[]') as unknown;
		if (Array.isArray(raw))
			exercises = raw.slice(0, 50).map((r: Record<string, unknown>) => ({
				exerciseId: typeof r.exerciseId === 'string' ? r.exerciseId : '',
				sets: toNum(r.sets),
				reps:
					typeof r.reps === 'string' ? r.reps : typeof r.reps === 'number' ? String(r.reps) : null,
				restSeconds: toNum(r.restSeconds),
				weightKg: toNum(r.weightKg)
			}));
	} catch {
		exercises = [];
	}
	return {
		groupId: field(form, 'groupId') || null,
		category: field(form, 'category'),
		title: field(form, 'title'),
		location: field(form, 'location'),
		date: field(form, 'date'),
		startTime: field(form, 'startTime'),
		endTime: field(form, 'endTime'),
		plan: field(form, 'plan'),
		allAthletes: field(form, 'allAthletes') === '1',
		athleteIds: form.getAll('athleteIds').filter((v): v is string => typeof v === 'string'),
		exercises,
		extraDates: form
			.getAll('extraDates')
			.filter((v): v is string => typeof v === 'string' && v !== ''),
		extraGroups: extraGroups(form)
	};
}

/** Für wen kann der Coach Einträge anlegen? Gruppen (mit Athlet:innen) und verbundene Athlet:innen. */
export async function audienceOptions(db: D1Database, coach: User) {
	const groups = (await listMyGroups(db, coach.id)).filter((g) => g.my_role === 'coach');
	const [members, connected] = await Promise.all([
		athletesOfGroups(
			db,
			groups.map((g) => g.id)
		),
		listConnectedAthletes(db, coach.id)
	]);
	return {
		groups: groups.map((g) => ({
			id: g.id,
			name: g.name,
			athletes: (members.get(g.id) ?? []).map((a) => ({ id: a.id, label: `${a.name}#${a.tag}` }))
		})),
		connected: connected.map((a) => ({ id: a.id, label: `${a.name}#${a.tag}` }))
	};
}

/** Auswahlmöglichkeiten für das Trainingsformular: Zielgruppen und Übungen. */
export async function trainingFormOptions(
	db: D1Database,
	coach: User,
	usedExerciseIds: string[] = []
) {
	const [audience, exercises, defaults, presets, wallPresets] = await Promise.all([
		// Athlet:innen planen nur für sich selbst
		coach.role === 'coach' ? audienceOptions(db, coach) : { groups: [], connected: [] },
		listExercises(db, coach.id, usedExerciseIds),
		lastExerciseValues(db, coach.id),
		listPresets(db, coach.id),
		listWallPresets(db, coach.id)
	]);
	return { ...audience, exercises, defaults, presets, wallPresets };
}

type Audience = Awaited<ReturnType<typeof audienceOptions>>;

/**
 * Vorauswahl „Für wen?“ beim Anlegen: entspricht der Auswahl im Kalender
 * (URL-Parameter `gruppe`/`athlet`, sonst die zuletzt im Kalender gewählten Filter).
 */
export function calendarAudience(audience: Audience, url: URL, cookies: Cookies) {
	const saved = readPrefs(cookies, 'kalender');
	const g = pick(url.searchParams, 'gruppe', saved);
	const a = pick(url.searchParams, 'athlet', saved);
	const athleteId = a && a !== 'alle' ? a : null;
	const group =
		audience.groups.find((x) => x.id === g) ??
		(athleteId ? audience.groups.find((x) => x.athletes.some((p) => p.id === athleteId)) : null) ??
		audience.groups[0] ??
		null;
	const pool = group ? group.athletes : audience.connected;
	const single = athleteId && pool.some((p) => p.id === athleteId) ? athleteId : null;
	return {
		groupId: group?.id ?? null,
		allAthletes: !!group && !single,
		athleteIds: single ? [single] : []
	};
}
