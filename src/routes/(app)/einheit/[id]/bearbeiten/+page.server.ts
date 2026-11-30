import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { requireCoach } from '#lib/server/guard.ts';
import {
	athletesForEvents,
	canEditEvent,
	getEvent,
	getEventExercises,
	updateTraining
} from '#lib/server/repo/events.ts';
import { parseTrainingForm, trainingFormOptions } from '#lib/server/training-form.ts';
import type { TrainingValues } from '#lib/training.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, params }) => {
	const coach = requireCoach(locals, url);
	const database = db();
	const ev = await getEvent(database, params.id);
	if (!ev || !(await canEditEvent(database, coach, ev))) error(404, 'Eintrag nicht gefunden.');
	const [exercises, athletes] = await Promise.all([
		getEventExercises(database, ev.id),
		athletesForEvents(database, [ev.id]).then((m) => m.get(ev.id) ?? [])
	]);
	const options = await trainingFormOptions(
		database,
		coach,
		exercises.map((e) => e.exercise_id)
	);
	// Gruppe der Einheit immer anzeigen können (z. B. bei Co-Coaches)
	if (ev.group_id && !options.groups.some((g) => g.id === ev.group_id)) error(403, 'Kein Zugriff.');

	const values: TrainingValues = {
		groupId: ev.group_id,
		category: ev.category ?? '',
		title: ev.title ?? '',
		location: ev.location ?? '',
		date: ev.date,
		startTime: ev.start_time ?? '',
		endTime: ev.end_time ?? '',
		plan: ev.plan ?? '',
		allAthletes: ev.all_athletes === 1,
		athleteIds: athletes.map((a) => a.id),
		exercises: exercises.map((e) => ({
			exerciseId: e.exercise_id,
			sets: e.sets,
			reps: e.reps,
			restSeconds: e.rest_seconds,
			weightKg: e.weight_kg
		}))
	};
	return { ...options, values, id: ev.id };
};

export const actions: Actions = {
	default: async ({ request, locals, params }) => {
		const coach = requireCoach(locals);
		try {
			await updateTraining(db(), coach, params.id, parseTrainingForm(await request.formData()));
		} catch (err) {
			const message = userMessage(err);
			if (message) return fail(400, { message });
			throw err;
		}
		redirect(303, `/einheit/${params.id}`);
	}
};
