import { error } from '@sveltejs/kit';
import { db, videos } from '#lib/server/env.ts';
import { canViewVideo, getVideo } from '#lib/server/repo/videos.ts';
import type { RequestHandler } from './$types';

/** Vorschaubild – nur nach Rechteprüfung. */
export const GET: RequestHandler = async ({ locals, params }) => {
	const user = locals.user;
	if (!user) error(401, 'Bitte melde dich an.');
	const v = await getVideo(db(), params.id);
	if (!v || !v.thumb_key || !(await canViewVideo(db(), user, v))) error(404, 'Kein Vorschaubild.');
	const obj = await videos().get(v.thumb_key);
	if (!obj) error(404, 'Kein Vorschaubild.');
	return new Response(obj.body, {
		headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400' }
	});
};
