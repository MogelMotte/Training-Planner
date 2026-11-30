import { isISODate, todayISO } from '#lib/dates.ts';
import { requireUser } from '#lib/server/guard.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const user = requireUser(locals, url);
	const d = url.searchParams.get('datum') ?? '';
	return { role: user.role, date: isISODate(d) ? d : todayISO() };
};
