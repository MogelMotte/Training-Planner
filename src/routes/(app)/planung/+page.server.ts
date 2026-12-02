import { db } from '#lib/server/env.ts';
import { requireUser } from '#lib/server/guard.ts';
import { listExercises } from '#lib/server/repo/events.ts';
import { listPresets, listWallPresets } from '#lib/server/repo/presets.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = requireUser(locals, url);
	const database = db();
	const [kraft, wand, exercises] = await Promise.all([
		listPresets(database, user.id),
		listWallPresets(database, user.id),
		listExercises(database, user.id)
	]);
	return { kraft, wand, exercises, tab: url.searchParams.get('art') === 'wand' ? 'wand' : 'kraft' };
};
