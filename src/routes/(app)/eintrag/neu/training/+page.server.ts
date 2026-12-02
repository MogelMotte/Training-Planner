import { fail, redirect } from '@sveltejs/kit';
import { isISODate, todayISO } from '#lib/dates.ts';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { requireUser } from '#lib/server/guard.ts';
import {
	athletesForEvents,
	canViewEvent,
	createTraining,
	getEvent,
	getEventExercises
} from '#lib/server/repo/events.ts';
import {
	calendarAudience,
	parseTrainingForm,
	trainingFormOptions
} from '#lib/server/training-form.ts';
import type { TrainingValues } from '#lib/training.ts';
import { getOwnPreset } from '#lib/server/repo/presets.ts';
import { wallPlanText } from '#lib/wall-plan.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, cookies }) => {
	const coach = requireUser(locals, url);
	const database = db();
	const dateParam = url.searchParams.get('datum') ?? '';

	// Optional: als Kopie einer bestehenden Einheit („Duplizieren“)
	const sourceId = url.searchParams.get('von');
	const source = sourceId ? await getEvent(database, sourceId) : null;
	const copy = source && (await canViewEvent(database, coach, source)) ? source : null;
	const copyExercises = copy ? await getEventExercises(database, copy.id) : [];
	const copyAthletes = copy
		? ((await athletesForEvents(database, [copy.id])).get(copy.id) ?? [])
		: [];

	const options = await trainingFormOptions(
		database,
		coach,
		copyExercises.map((e) => e.exercise_id)
	);
	const preset = copy
		? {
				groupId: options.groups.find((g) => g.id === copy.group_id)?.id ?? null,
				allAthletes: copy.all_athletes === 1,
				athleteIds: copyAthletes.map((a) => a.id)
			}
		: coach.role === 'coach'
			? calendarAudience(options, url, cookies)
			: { groupId: null, allAthletes: false, athleteIds: [coach.id] };

	const values: TrainingValues = {
		groupId: preset.groupId,
		category: copy?.category ?? '',
		title: copy?.title ?? '',
		location: copy?.location ?? '',
		date: isISODate(dateParam) ? dateParam : (copy?.date ?? todayISO()),
		startTime: copy?.start_time ?? '',
		endTime: copy?.end_time ?? '',
		plan: copy?.plan ?? '',
		allAthletes: preset.allAthletes,
		athleteIds: preset.athleteIds,
		exercises: copyExercises.map((e) => ({
			exerciseId: e.exercise_id,
			sets: e.sets,
			reps: e.reps,
			restSeconds: e.rest_seconds,
			weightKg: e.weight_kg
		}))
	};
	// „Training damit planen“ aus der Trainingsplanung: Vorlage übernehmen
	const presetId = url.searchParams.get('vorlage');
	const vorlage = presetId && !copy ? await getOwnPreset(database, coach.id, presetId) : null;
	if (vorlage?.kind === 'kraft' && vorlage.exercises) {
		values.category = 'kraft';
		values.exercises = vorlage.exercises;
		values.title ||= vorlage.name;
	} else if (vorlage?.kind === 'wand' && vorlage.items) {
		values.category = 'wand';
		values.plan = wallPlanText(vorlage.items);
		values.title ||= vorlage.name;
	}
	return {
		...options,
		values,
		isCopy: !!copy,
		selfOnly: coach.role !== 'coach',
		presetId: vorlage?.id ?? null
	};
};

export const actions: Actions = {
	default: async ({ request, locals }) => {
		const coach = requireUser(locals);
		const input = parseTrainingForm(await request.formData());
		let ids: string[];
		try {
			ids = await createTraining(db(), coach, input);
		} catch (err) {
			const message = userMessage(err);
			if (message) return fail(400, { message });
			throw err;
		}
		redirect(303, ids.length > 1 ? `/kalender?datum=${input.date}` : `/einheit/${ids[0]}`);
	}
};
