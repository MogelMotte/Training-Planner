import { db } from '#lib/server/env.ts';
import { stationApi } from '#lib/server/station-api.ts';
import { stationPoll } from '#lib/server/repo/stations.ts';
import type { RequestHandler } from './$types';

/** Kurze Meldung der Station (alle ~1.5 s): Zustand für die Fernsteuerung, offene Befehle abholen. */
export const POST: RequestHandler = ({ request }) =>
	stationApi(request, async (station) => {
		const body = (await request.json().catch(() => ({}))) as { state?: unknown };
		return stationPoll(db(), station, body.state);
	});
