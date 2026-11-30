import { error, fail, redirect } from '@sveltejs/kit';
import { isEntryType } from '#lib/categories.ts';
import { parseEntryForm } from '#lib/server/entry-form.ts';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { requireUser } from '#lib/server/guard.ts';
import { updateEntry } from '#lib/server/repo/entries.ts';
import {
	athletesForEvents,
	canEditEvent,
	getEvent,
	getEventExercises,
	updateTraining
} from '#lib/server/repo/events.ts';
import {
	audienceOptions,
	parseTrainingForm,
	trainingFormOptions
} from '#lib/server/training-form.ts';
import type { EntryValues, TrainingValues } from '#lib/training.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, params }) => {
	const user = requireUser(locals, url);
	const database = db();
	const ev = await getEvent(database, params.id);
	if (!ev || !(await canEditEvent(database, user, ev))) error(404, 'Eintrag nicht gefunden.');
	const athletes = (await athletesForEvents(database, [ev.id])).get(ev.id) ?? [];

	if (ev.type === 'training') {
		if (user.role !== 'coach') error(403, 'Kein Zugriff.');
		const exercises = await getEventExercises(database, ev.id);
		const options = await trainingFormOptions(
			database,
			user,
			exercises.map((e) => e.exercise_id)
		);
		if (ev.group_id && !options.groups.some((g) => g.id === ev.group_id))
			error(403, 'Kein Zugriff.');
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
		return { kind: 'training' as const, id: ev.id, values, ...options };
	}

	const type = ev.type;
	if (!isEntryType(type)) error(404, 'Eintrag nicht gefunden.');
	const audience =
		user.role === 'coach' ? await audienceOptions(database, user) : { groups: [], connected: [] };
	const values: EntryValues = {
		groupId: ev.group_id,
		title: ev.title ?? '',
		location: ev.location ?? '',
		date: ev.date,
		endDate: ev.end_date,
		startTime: ev.start_time ?? '',
		endTime: ev.end_time ?? '',
		note: ev.plan ?? '',
		allAthletes: ev.all_athletes === 1,
		athleteIds: athletes.map((a) => a.id),
		isPrivate: ev.visibility === 'private',
		absenceKind: ev.absence_kind ?? ''
	};
	return {
		kind: 'entry' as const,
		id: ev.id,
		type,
		role: user.role,
		values,
		...audience
	};
};

export const actions: Actions = {
	default: async ({ request, locals, params }) => {
		const user = requireUser(locals);
		const database = db();
		const ev = await getEvent(database, params.id);
		if (!ev) error(404, 'Eintrag nicht gefunden.');
		const form = await request.formData();
		try {
			if (ev.type === 'training')
				await updateTraining(database, user, params.id, parseTrainingForm(form));
			else await updateEntry(database, user, params.id, parseEntryForm(form, ev.type));
		} catch (err) {
			const message = userMessage(err);
			if (message) return fail(400, { message });
			throw err;
		}
		redirect(303, `/einheit/${params.id}`);
	}
};
