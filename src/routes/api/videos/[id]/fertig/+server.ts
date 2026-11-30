import { api } from '#lib/server/api.ts';
import { db, videos } from '#lib/server/env.ts';
import { completeUpload } from '#lib/server/repo/videos.ts';
import type { RequestHandler } from './$types';

/** Upload abschließen und Kopfdaten prüfen (zu große Videos werden wieder gelöscht). */
export const POST: RequestHandler = ({ locals, params }) =>
	api(locals, async (user) => {
		const v = await completeUpload(db(), videos(), user, params.id);
		return { id: v?.id };
	});
