import { error, fail, redirect } from '@sveltejs/kit';
import { entryTypeFromSlug } from '#lib/categories.ts';
import { isISODate, todayISO } from '#lib/dates.ts';
import { parseEntryForm } from '#lib/server/entry-form.ts';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { requireUser } from '#lib/server/guard.ts';
import { createEntry } from '#lib/server/repo/entries.ts';
import { audienceOptions, calendarAudience } from '#lib/server/training-form.ts';
import type { EntryValues } from '#lib/training.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, cookies, params }) => {
	const user = requireUser(locals, url);
	const type = entryTypeFromSlug(params.typ);
	if (!type) error(404, 'Unbekannter Eintragstyp.');
	if (type === 'absence' && user.role !== 'athlete')
		error(403, 'Verletzt/Krank können sich nur Athlet:innen melden.');

	const d = url.searchParams.get('datum') ?? '';
	const date = isISODate(d) ? d : todayISO();
	const audience =
		user.role === 'coach' ? await audienceOptions(db(), user) : { groups: [], connected: [] };
	const preset =
		user.role === 'coach'
			? calendarAudience(audience, url, cookies)
			: { groupId: null, allAthletes: false, athleteIds: [] };
	const values: EntryValues = {
		groupId: preset.groupId,
		title: '',
		location: '',
		date,
		endDate: date,
		startTime: '',
		endTime: '',
		note: '',
		allAthletes: preset.allAthletes,
		athleteIds: preset.athleteIds,
		isPrivate: false,
		absenceKind: ''
	};
	return { type, role: user.role, values, ...audience };
};

export const actions: Actions = {
	default: async ({ request, locals, params }) => {
		const user = requireUser(locals);
		const type = entryTypeFromSlug(params.typ);
		if (!type) error(404, 'Unbekannter Eintragstyp.');
		const input = parseEntryForm(await request.formData(), type);
		let id: string;
		try {
			id = await createEntry(db(), user, input);
		} catch (err) {
			const message = userMessage(err);
			if (message) return fail(400, { message });
			throw err;
		}
		redirect(303, input.extraGroups?.length ? `/kalender?datum=${input.date}` : `/einheit/${id}`);
	}
};
