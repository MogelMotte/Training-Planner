import { api } from '#lib/server/api.ts';
import { db, videos } from '#lib/server/env.ts';
import { UserError } from '#lib/server/errors.ts';
import { cancelUpload, deleteVideo, getVideo, linkRun } from '#lib/server/repo/videos.ts';
import type { RequestHandler } from './$types';

/** Laufenden Upload abbrechen oder fertiges Video löschen. */
export const DELETE: RequestHandler = ({ locals, params }) =>
	api(locals, async (user) => {
		const v = await getVideo(db(), params.id);
		if (!v) throw new UserError('Video nicht gefunden.', 404);
		if (v.status === 'uploading') await cancelUpload(db(), videos(), user, params.id);
		else await deleteVideo(db(), videos(), user, params.id);
		return { ok: true };
	});

/** Run verknüpfen bzw. Verknüpfung lösen. */
export const PATCH: RequestHandler = ({ request, locals, params }) =>
	api(locals, async (user) => {
		let runId: string | null;
		try {
			const body: { runId?: unknown } = await request.json();
			runId = typeof body.runId === 'string' && body.runId ? body.runId : null;
		} catch {
			throw new UserError('Ungültige Anfrage.');
		}
		await linkRun(db(), user, params.id, runId);
		return { ok: true };
	});
