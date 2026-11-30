/** Formular-Auswertung für Termin, Klausur, Wettkampf, Trainingslager und Verletzt/Krank. */
import { extraGroups, field } from './form.ts';
import type { EntryInput } from './repo/entries.ts';

export function parseEntryForm(form: FormData, type: string): EntryInput {
	return {
		type,
		groupId: field(form, 'groupId') || null,
		title: field(form, 'title'),
		location: field(form, 'location'),
		date: field(form, 'date'),
		endDate: field(form, 'endDate'),
		startTime: field(form, 'startTime'),
		endTime: field(form, 'endTime'),
		note: field(form, 'note'),
		allAthletes: field(form, 'allAthletes') === '1',
		athleteIds: form.getAll('athleteIds').filter((v): v is string => typeof v === 'string'),
		isPrivate: field(form, 'isPrivate') === '1',
		absenceKind: field(form, 'absenceKind'),
		extraGroups: extraGroups(form)
	};
}
