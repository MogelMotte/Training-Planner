import { error } from '@sveltejs/kit';
import { db, videos } from '#lib/server/env.ts';
import { recordingForViewer } from '#lib/server/repo/stations.ts';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ locals, params }) => {
	if (!locals.user) error(401, 'Bitte melde dich an.');
	const rec = await recordingForViewer(db(), locals.user, params.id).catch(() => null);
	if (!rec?.thumb_key) error(404, 'Kein Vorschaubild.');
	const obj = await videos().get(rec.thumb_key);
	if (!obj) error(404, 'Kein Vorschaubild.');
	return new Response(obj.body, {
		headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=300' }
	});
};
