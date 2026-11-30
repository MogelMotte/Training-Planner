import { extraGroups, field } from './form.ts';
import type { PhaseInput } from './repo/phases.ts';

export function parsePhaseForm(form: FormData): PhaseInput {
	return {
		groupId: field(form, 'groupId') || null,
		type: field(form, 'type'),
		startDate: field(form, 'startDate'),
		endDate: field(form, 'endDate'),
		allAthletes: field(form, 'allAthletes') === '1',
		athleteIds: form.getAll('athleteIds').filter((v): v is string => typeof v === 'string'),
		note: field(form, 'note'),
		extraGroups: extraGroups(form)
	};
}
