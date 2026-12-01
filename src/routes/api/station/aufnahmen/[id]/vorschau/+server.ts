import { db, videos } from '#lib/server/env.ts';
import { UserError } from '#lib/server/errors.ts';
import { stationApi } from '#lib/server/station-api.ts';
import { uploadRecordingThumb } from '#lib/server/repo/stations.ts';
import { MAX_THUMB_BYTES } from '#lib/video/limits.ts';
import type { RequestHandler } from './$types';

export const PUT: RequestHandler = ({ request, params }) =>
	stationApi(request, async (station) => {
		const declared = Number(request.headers.get('content-length') ?? NaN);
		if (!Number.isFinite(declared) || declared > MAX_THUMB_BYTES)
			throw new UserError('Das Vorschaubild ist zu groß.', 413);
		await uploadRecordingThumb(db(), videos(), station, params.id, await request.arrayBuffer());
		return { ok: true };
	});
