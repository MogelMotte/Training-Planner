import { db } from '#lib/server/env.ts';
import { requireUser } from '#lib/server/guard.ts';
import { countOpenRecordings, myConnections } from '#lib/server/repo/stations.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = requireUser(locals, url);
	const database = db();
	const [connections, openRecordings] = await Promise.all([
		myConnections(database, user),
		countOpenRecordings(database, user)
	]);
	return { connections, openRecordings };
};
