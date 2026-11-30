import { addDays, isISODate, monthGrid, startOfWeek, todayISO, type ISODate } from '#lib/dates.ts';
import { db } from '#lib/server/env.ts';
import { requireUser } from '#lib/server/guard.ts';
import { athletesForEvents, athletesOfGroups, listVisibleEvents } from '#lib/server/repo/events.ts';
import { listMyGroups } from '#lib/server/repo/team.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = requireUser(locals, url);
	const database = db();
	const params = url.searchParams;

	const view =
		(['monat', 'woche', 'tag'] as const).find((v) => v === params.get('ansicht')) ?? 'woche';
	const today = todayISO();
	const dateParam = params.get('datum') ?? '';
	const date: ISODate = isISODate(dateParam) ? dateParam : today;

	let from: ISODate, to: ISODate;
	if (view === 'tag') {
		from = to = date;
	} else if (view === 'woche') {
		from = startOfWeek(date);
		to = addDays(from, 6);
	} else {
		({ from, to } = monthGrid(date));
	}

	const groups = await listMyGroups(database, user.id);
	const groupParam = params.get('gruppe');
	const groupId = groups.some((g) => g.id === groupParam) ? groupParam : null;
	const athleteFilter = params.get('athlet') || null;
	const onlyMine = params.get('meine') === '1';

	const [events, groupAthletes] = await Promise.all([
		listVisibleEvents(database, user, from, to, groupId),
		athletesOfGroups(
			database,
			groups.map((g) => g.id)
		)
	]);
	const assigned = await athletesForEvents(
		database,
		events.map((e) => e.id)
	);

	const items = events
		.map((e) => {
			const all = e.all_athletes === 1;
			const athletes = all
				? (groupAthletes.get(e.group_id ?? '') ?? [])
				: (assigned.get(e.id) ?? []);
			return {
				id: e.id,
				type: e.type,
				category: e.category,
				title: e.title,
				location: e.location,
				date: e.date,
				end_date: e.end_date,
				start_time: e.start_time,
				end_time: e.end_time,
				group_id: e.group_id,
				group_name: e.group_name,
				all,
				athletes: athletes.map((a) => ({ id: a.id, name: a.name })),
				created_by: e.created_by
			};
		})
		.filter((e) => {
			if (onlyMine) {
				const mine =
					user.role === 'coach'
						? e.created_by === user.id
						: e.athletes.some((a) => a.id === user.id);
				if (!mine) return false;
			}
			if (athleteFilter && !e.athletes.some((a) => a.id === athleteFilter)) return false;
			return true;
		});

	// Auswahl für den Athleten-Filter: alle Athlet:innen aus meinen Gruppen und Einzeltrainings
	const athleteOptions = new Map<string, string>();
	for (const list of groupAthletes.values())
		for (const a of list) athleteOptions.set(a.id, `${a.name}#${a.tag}`);
	for (const list of assigned.values())
		for (const a of list) athleteOptions.set(a.id, `${a.name}#${a.tag}`);

	return {
		view,
		date,
		today,
		from,
		to,
		events: items,
		groups: groups.map((g) => ({ id: g.id, name: g.name })),
		filters: { groupId, athleteId: athleteFilter, onlyMine },
		athleteOptions: [...athleteOptions]
			.map(([id, label]) => ({ id, label }))
			.sort((a, b) => a.label.localeCompare(b.label, 'de')),
		canCreate: user.role === 'coach'
	};
};
