import { db, videos } from '#lib/server/env.ts';
import { stationApi } from '#lib/server/station-api.ts';
import { initRecordingUpload } from '#lib/server/repo/stations.ts';
import type { RequestHandler } from './$types';

/** Upload einer fertigen Aufnahme vorbereiten (wiederholbar, gleiche ID = gleiche Aufnahme). */
export const POST: RequestHandler = ({ request }) =>
	stationApi(request, async (station) => {
		const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
		const str = (k: string) => (typeof b[k] === 'string' ? b[k] : '');
		const num = (k: string) => (typeof b[k] === 'number' ? b[k] : NaN);
		return initRecordingUpload(db(), videos(), station, {
			id: str('id'),
			startedAt: num('startedAt'),
			mode: str('mode'),
			endReason: str('endReason'),
			raceState: str('raceState'),
			lanes: b.lanes,
			sizeBytes: num('sizeBytes'),
			width: num('width'),
			height: num('height'),
			fps: num('fps')
		});
	});
