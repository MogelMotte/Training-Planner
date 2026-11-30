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
import { findUserById } from '#lib/server/repo/users.ts';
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

	return {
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
			updated_at: ev.updated_at
		},
		athletes: athletes.map((a) => ({ id: a.id, name: a.name, tag: a.tag })),
		exercises,
		creator: creator ? `${creator.name}#${creator.tag}` : null,
		canEdit
	};
};

export const actions: Actions = {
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
