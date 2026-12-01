import { json } from '@sveltejs/kit';
import { db, videos } from '#lib/server/env.ts';
import { rateLimit } from '#lib/server/ratelimit.ts';
import { cleanupStations } from '#lib/server/repo/stations.ts';
import type { RequestHandler } from './$types';

/**
 * Aufräumen (stündlich per Cron, siehe scripts/add-cron.mjs): abgelaufene Aufnahmen, Codes, Verbindungen.
 * Darf jede:r auslösen – es wird nur gelöscht, was ohnehin abgelaufen ist.
 */
export const POST: RequestHandler = async () => {
	await rateLimit('action', 'cleanup');
	return json(await cleanupStations(db(), videos()));
};
