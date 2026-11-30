import { fail, redirect } from '@sveltejs/kit';
import { addDays, isISODate, todayISO } from '#lib/dates.ts';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { requireCoach } from '#lib/server/guard.ts';
import { parsePhaseForm } from '#lib/server/phase-form.ts';
import { createPhase } from '#lib/server/repo/phases.ts';
import { audienceOptions, calendarAudience } from '#lib/server/training-form.ts';
import type { PhaseValues } from '#lib/training.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, cookies }) => {
	const coach = requireCoach(locals, url);
	const d = url.searchParams.get('datum') ?? '';
	const start = isISODate(d) ? d : todayISO();
	const audience = await audienceOptions(db(), coach);
	const preset = calendarAudience(audience, url, cookies);
	const values: PhaseValues = {
		groupId: preset.groupId,
		type: '',
		startDate: start,
		endDate: addDays(start, 27),
		allAthletes: preset.allAthletes,
		athleteIds: preset.athleteIds,
		note: ''
	};
	return { values, ...audience };
};

export const actions: Actions = {
	save: async ({ request, locals }) => {
		const coach = requireCoach(locals);
		const input = parsePhaseForm(await request.formData());
		try {
			await createPhase(db(), coach, input);
		} catch (err) {
			const message = userMessage(err);
			if (message) return fail(400, { message });
			throw err;
		}
		redirect(303, `/kalender?ansicht=monat&datum=${input.startDate}`);
	}
};
