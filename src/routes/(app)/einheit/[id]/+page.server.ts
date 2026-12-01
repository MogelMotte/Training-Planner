import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { requireUser } from '#lib/server/guard.ts';
import {
	athletesForEvents,
	athletesOfGroups,
	canEditEvent,
	canViewEvent,
	deleteEvent,
	getEvent,
	getEventExercises
} from '#lib/server/repo/events.ts';
import {
	addRun,
	canWriteRunFor,
	deleteRun,
	listEventRuns,
	updateRun
} from '#lib/server/repo/runs.ts';
import { addPart, deletePart, listEventParts, updatePart } from '#lib/server/repo/parts.ts';
import { findUserById } from '#lib/server/repo/users.ts';
import { canUploadVideoFor, listEventVideos } from '#lib/server/repo/videos.ts';
import { field } from '#lib/server/form.ts';
import { parseSeconds } from '#lib/runs.ts';
import { runLabelLong } from '#lib/video/labels.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, params }) => {
	const user = requireUser(locals, url);
	const database = db();
	const ev = await getEvent(database, params.id);
	if (!ev || !(await canViewEvent(database, user, ev))) error(404, 'Eintrag nicht gefunden.');

	const all = ev.all_athletes === 1;
	const [exercises, athletes, creator, canEdit] = await Promise.all([
		getEventExercises(database, ev.id),
		all
			? athletesOfGroups(database, [ev.group_id!]).then((m) => m.get(ev.group_id!) ?? [])
			: athletesForEvents(database, [ev.id]).then((m) => m.get(ev.id) ?? []),
		findUserById(database, ev.created_by),
		canEditEvent(database, user, ev)
	]);

	// Runs (nur Wand): alle Runs der Einheit + für wen ich eintragen darf
	const isWall = ev.category === 'wand';
	const [runs, parts] = isWall
		? await Promise.all([listEventRuns(database, ev.id), listEventParts(database, ev.id)])
		: [[], []];
	const candidates = [
		...athletes.map((a) => ({ id: a.id, name: a.name, tag: a.tag })),
		...(user.role === 'athlete' && !athletes.some((a) => a.id === user.id)
			? [{ id: user.id, name: user.name, tag: user.tag }]
			: [])
	];
	const writable: { id: string; name: string; tag: string }[] = [];
	if (isWall)
		for (const a of candidates)
			if (await canWriteRunFor(database, user, ev, a.id)) writable.push(a);

	// Videos (nur Trainings)
	const isTraining = ev.type === 'training';
	const videoRows = isTraining ? await listEventVideos(database, ev.id) : [];
	const videoUploaders: { id: string; name: string; tag: string }[] = [];
	if (isTraining)
		for (const a of candidates)
			if (await canUploadVideoFor(database, user, ev.id, a.id)) videoUploaders.push(a);
	const videoList = videoRows.map((v) => ({
		id: v.id,
		athlete_id: v.athlete_id,
		athlete_name: v.athlete_name,
		has_thumb: !!v.thumb_key,
		duration_ms: v.duration_ms,
		created_at: v.created_at,
		event_id: v.event_id,
		event_date: v.event_date,
		event_start_time: v.event_start_time,
		event_label: '',
		run_id: v.run_id,
		run_number: v.run_number,
		run_status: v.run_status,
		run_time_ms: v.run_time_ms,
		run_reaction_ms: v.run_reaction_ms,
		run_assist_kg: v.run_assist_kg,
		run_label: runLabelLong(
			v.run_number,
			v.run_status,
			v.run_time_ms,
			v.run_reaction_ms,
			v.run_assist_kg
		),
		part_id: v.part_id,
		part_number: v.part_number,
		part_section: v.part_section,
		part_time_ms: v.part_time_ms
	}));

	return {
		runs,
		parts,
		writable,
		videos: videoList,
		videoUploaders,
		event: {
			id: ev.id,
			type: ev.type,
			category: ev.category,
			title: ev.title,
			location: ev.location,
			date: ev.date,
			end_date: ev.end_date,
			start_time: ev.start_time,
			end_time: ev.end_time,
			plan: ev.plan,
			group_id: ev.group_id,
			group_name: ev.group_name,
			all,
			visibility: ev.visibility,
			absence_kind: ev.absence_kind,
			updated_at: ev.updated_at
		},
		athletes: athletes.map((a) => ({ id: a.id, name: a.name, tag: a.tag })),
		exercises,
		creator: creator ? `${creator.name}#${creator.tag}` : null,
		canEdit
	};
};

function runInput(form: FormData) {
	return {
		athleteId: field(form, 'athleteId'),
		status: field(form, 'status'),
		timeMs: parseSeconds(field(form, 'time')),
		reactionMs: parseSeconds(field(form, 'reaction')),
		fallPart: field(form, 'fallPart'),
		lane: field(form, 'lane'),
		note: field(form, 'note'),
		// Entlastung nur, wenn der Schalter an ist
		assistKg: field(form, 'assist') === '1' ? Number(field(form, 'assistKg')) : null
	};
}

function partInput(form: FormData) {
	return {
		athleteId: field(form, 'athleteId'),
		section: field(form, 'section'),
		timeMs: parseSeconds(field(form, 'time')),
		note: field(form, 'note')
	};
}

async function runAction(
	action: string,
	fn: () => Promise<unknown>,
	extra: Record<string, string> = {}
) {
	try {
		await fn();
		return { action, ok: true, ...extra };
	} catch (err) {
		const message = userMessage(err);
		if (message) return fail(400, { action, message, ...extra });
		throw err;
	}
}

export const actions: Actions = {
	addRun: async ({ request, locals, params }) => {
		const user = requireUser(locals);
		const input = runInput(await request.formData());
		return runAction('addRun', () => addRun(db(), user, params.id, input), {
			athleteId: input.athleteId
		});
	},

	updateRun: async ({ request, locals }) => {
		const user = requireUser(locals);
		const form = await request.formData();
		const runId = field(form, 'runId');
		return runAction('updateRun', () => updateRun(db(), user, runId, runInput(form)), { runId });
	},

	addPart: async ({ request, locals, params }) => {
		const user = requireUser(locals);
		const form = await request.formData();
		const input = partInput(form);
		return runAction('addPart', () => addPart(db(), user, params.id, input), {
			athleteId: input.athleteId
		});
	},

	updatePart: async ({ request, locals }) => {
		const user = requireUser(locals);
		const form = await request.formData();
		const partId = field(form, 'partId');
		return runAction('updatePart', () => updatePart(db(), user, partId, partInput(form)), {
			partId
		});
	},

	deletePart: async ({ request, locals }) => {
		const user = requireUser(locals);
		const partId = field(await request.formData(), 'partId');
		return runAction('deletePart', () => deletePart(db(), user, partId), { partId });
	},

	deleteRun: async ({ request, locals }) => {
		const user = requireUser(locals);
		const runId = field(await request.formData(), 'runId');
		return runAction('deleteRun', () => deleteRun(db(), user, runId), { runId });
	},

	delete: async ({ locals, params }) => {
		const user = requireUser(locals);
		let date: string;
		try {
			date = (await deleteEvent(db(), user, params.id)).date;
		} catch (err) {
			const message = userMessage(err);
			if (message) return fail(400, { message });
			throw err;
		}
		redirect(303, `/kalender?datum=${date}`);
	}
};
