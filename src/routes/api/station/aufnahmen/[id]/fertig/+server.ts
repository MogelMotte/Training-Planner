import { db, videos } from '#lib/server/env.ts';
import { stationApi } from '#lib/server/station-api.ts';
import { completeRecording } from '#lib/server/repo/stations.ts';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = ({ request, params }) =>
	stationApi(request, (station) => completeRecording(db(), videos(), station, params.id));
