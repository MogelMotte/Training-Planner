import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { requireUser } from '#lib/server/guard.ts';
import { parsePhaseForm } from '#lib/server/phase-form.ts';
import {
	athletesForPhases,
	canEditPhase,
	canViewPhase,
	deletePhase,
	getPhase,
	updatePhase
} from '#lib/server/repo/phases.ts';
import { audienceOptions } from '#lib/server/training-form.ts';
import type { PhaseValues } from '#lib/training.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, params }) => {
	const user = requireUser(locals, url);
	const database = db();
	const p = await getPhase(database, params.id);
	if (!p || !(await canViewPhase(database, user, p))) error(404, 'Phase nicht gefunden.');
	const canEdit = await canEditPhase(database, user, p);
	const athletes = (await athletesForPhases(database, [p.id])).get(p.id) ?? [];
	const values: PhaseValues = {
		groupId: p.group_id,
		type: p.type,
		startDate: p.start_date,
		endDate: p.end_date,
		allAthletes: p.all_athletes === 1,
		athleteIds: athletes.map((a) => a.id),
		note: p.note ?? ''
	};
	const audience = canEdit ? await audienceOptions(database, user) : { groups: [], connected: [] };
	return {
		phase: p,
		athletes: athletes.map((a) => a.name),
		canEdit,
		values,
		...audience
	};
};

export const actions: Actions = {
	save: async ({ request, locals, params }) => {
		const user = requireUser(locals);
		const input = parsePhaseForm(await request.formData());
		try {
			await updatePhase(db(), user, params.id, input);
		} catch (err) {
			const message = userMessage(err);
			if (message) return fail(400, { message });
			throw err;
		}
		redirect(303, `/kalender?ansicht=monat&datum=${input.startDate}`);
	},
	delete: async ({ locals, params }) => {
		const user = requireUser(locals);
		let start: string;
		try {
			start = (await deletePhase(db(), user, params.id)).start_date;
		} catch (err) {
			const message = userMessage(err);
			if (message) return fail(400, { message });
			throw err;
		}
		redirect(303, `/kalender?ansicht=monat&datum=${start}`);
	}
};
