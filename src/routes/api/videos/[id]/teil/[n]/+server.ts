import { api } from '#lib/server/api.ts';
import { db, videos } from '#lib/server/env.ts';
import { UserError } from '#lib/server/errors.ts';
import { uploadPart } from '#lib/server/repo/videos.ts';
import { UPLOAD_PART_BYTES } from '#lib/video/limits.ts';
import type { RequestHandler } from './$types';

/** Ein Teil (max. 20 MB) des Videos hochladen – wird unverändert an R2 weitergereicht. */
export const PUT: RequestHandler = ({ request, locals, params }) =>
	api(locals, async (user) => {
		const declared = Number(request.headers.get('content-length') ?? NaN);
		if (!Number.isFinite(declared) || declared > UPLOAD_PART_BYTES)
			throw new UserError('Ungültige Teilgröße.', 413);
		const data = await request.arrayBuffer();
		return uploadPart(db(), videos(), user, params.id, Number(params.n), data);
	});
