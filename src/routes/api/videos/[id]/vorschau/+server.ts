import { api } from '#lib/server/api.ts';
import { db, videos } from '#lib/server/env.ts';
import { UserError } from '#lib/server/errors.ts';
import { uploadThumbnail } from '#lib/server/repo/videos.ts';
import { MAX_THUMB_BYTES } from '#lib/video/limits.ts';
import type { RequestHandler } from './$types';

/** Das im Browser erzeugte Vorschaubild (JPEG) speichern. */
export const PUT: RequestHandler = ({ request, locals, params }) =>
	api(locals, async (user) => {
		const declared = Number(request.headers.get('content-length') ?? NaN);
		if (!Number.isFinite(declared) || declared > MAX_THUMB_BYTES)
			throw new UserError('Das Vorschaubild ist zu groß.', 413);
		await uploadThumbnail(db(), videos(), user, params.id, await request.arrayBuffer());
		return { ok: true };
	});
