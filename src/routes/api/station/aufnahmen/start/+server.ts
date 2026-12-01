import { db } from '#lib/server/env.ts';
import { rateLimit } from '#lib/server/ratelimit.ts';
import { stationApi } from '#lib/server/station-api.ts';
import { beginRecording } from '#lib/server/repo/stations.ts';
import type { RequestHandler } from './$types';

/** Rennen hat begonnen: Zugriff und Trainings für diese Aufnahme festhalten. */
export const POST: RequestHandler = ({ request }) =>
	stationApi(request, async (station) => {
		await rateLimit('action', `station:${station.id}`);
		const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
		const res = await beginRecording(db(), station, {
			id: typeof body.id === 'string' ? body.id : '',
			startedAt: Number(body.startedAt),
			mode: typeof body.mode === 'string' ? body.mode : ''
		});
		return { accepted: res.accepted };
	});
