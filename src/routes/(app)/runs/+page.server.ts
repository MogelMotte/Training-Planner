import { error } from '@sveltejs/kit';
import { addDays, todayISO } from '#lib/dates.ts';
import { db } from '#lib/server/env.ts';
import { requireUser } from '#lib/server/guard.ts';
import { canViewStats, computeStats, listAthleteRuns } from '#lib/server/repo/runs.ts';
import { listConnectedAthletes } from '#lib/server/repo/team.ts';
import { findUserById } from '#lib/server/repo/users.ts';
import { pick, readPrefs, writePrefs } from '#lib/server/prefs.ts';
import type { PageServerLoad } from './$types';

const PERIODS = { '30': 30, '90': 90, '365': 365, alle: null } as const;
type Period = keyof typeof PERIODS;

export const load: PageServerLoad = async ({ locals, url, cookies }) => {
	const user = requireUser(locals, url);
	const database = db();

	const athletes =
		user.role === 'coach'
			? (await listConnectedAthletes(database, user.id)).map((a) => ({
					id: a.id,
					label: `${a.name}#${a.tag}`
				}))
			: [];

	// Zuletzt gewählte Athlet:in und Zeitraum merken (pro Gerät)
	const saved = readPrefs(cookies, 'runs');
	const requested = pick(url.searchParams, 'athlet', saved);
	const savedValid =
		requested && (requested === user.id || athletes.some((a) => a.id === requested));
	const athleteId = savedValid
		? requested
		: user.role === 'coach'
			? (athletes[0]?.id ?? null)
			: user.id;
	const periodParam = pick(url.searchParams, 'zeitraum', saved) ?? '90';
	const period: Period = periodParam in PERIODS ? (periodParam as Period) : '90';

	writePrefs(cookies, 'runs', {
		athlet: athleteId,
		zeitraum: periodParam in PERIODS ? periodParam : '90'
	});
	if (!athleteId) return { athletes, athlete: null, period, stats: null, recent: [] };
	if (!(await canViewStats(database, user, athleteId))) error(404, 'Keine Statistik gefunden.');
	const athlete = await findUserById(database, athleteId);
	if (!athlete) error(404, 'Keine Statistik gefunden.');

	const today = todayISO();
	const days = PERIODS[period];
	const from = days === null ? null : addDays(today, -days + 1);
	const runs = await listAthleteRuns(database, athleteId, from, today);

	return {
		athletes,
		athlete: {
			id: athlete.id,
			label: `${athlete.name}#${athlete.tag}`,
			isMe: athlete.id === user.id
		},
		period,
		stats: computeStats(runs),
		recent: runs.slice(-30).reverse()
	};
};
