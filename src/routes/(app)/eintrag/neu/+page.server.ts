import { isISODate, todayISO } from '#lib/dates.ts';
import { requireUser } from '#lib/server/guard.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const user = requireUser(locals, url);
	const d = url.searchParams.get('datum') ?? '';
	const q = new URLSearchParams({ datum: isISODate(d) ? d : todayISO() });
	for (const key of ['gruppe', 'athlet']) {
		const v = url.searchParams.get(key);
		if (v && v.length <= 64) q.set(key, v);
	}
	return { role: user.role, query: `?${q}` };
};
