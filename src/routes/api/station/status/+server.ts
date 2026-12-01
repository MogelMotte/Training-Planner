import { db } from '#lib/server/env.ts';
import { stationApi } from '#lib/server/station-api.ts';
import { stationStatus } from '#lib/server/repo/stations.ts';
import type { RequestHandler } from './$types';

/** Regelmäßige Meldung der Station: Teilnehmer, QR-Code, Konflikt mit anderer Station. */
export const POST: RequestHandler = ({ request }) =>
	stationApi(request, async (station) => {
		const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
		const str = (k: string) => (typeof body[k] === 'string' ? body[k] : null);
		return stationStatus(db(), station, {
			timingId: str('timingId'),
			timingName: str('timingName')
		});
	});
