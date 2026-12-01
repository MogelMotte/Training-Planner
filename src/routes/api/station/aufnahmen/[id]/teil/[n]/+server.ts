import { db, videos } from '#lib/server/env.ts';
import { UserError } from '#lib/server/errors.ts';
import { stationApi } from '#lib/server/station-api.ts';
import { uploadRecordingPart } from '#lib/server/repo/stations.ts';
import { UPLOAD_PART_BYTES } from '#lib/video/limits.ts';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = ({ request, params }) =>
	stationApi(request, async (station) => {
		const declared = Number(request.headers.get('content-length') ?? NaN);
		if (!Number.isFinite(declared) || declared > UPLOAD_PART_BYTES)
			throw new UserError('Ungültige Teilgröße.', 413);
		return uploadRecordingPart(
			db(),
			videos(),
			station,
			params.id,
			Number(params.n),
			await request.arrayBuffer()
		);
	});
