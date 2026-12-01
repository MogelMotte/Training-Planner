import { error } from '@sveltejs/kit';
import { db, videos } from '#lib/server/env.ts';
import { streamR2 } from '#lib/server/r2-stream.ts';
import { canViewVideo, getVideo } from '#lib/server/repo/videos.ts';
import { videoFileName } from '#lib/video/labels.ts';
import type { RequestHandler } from './$types';

/**
 * Video abspielen – nur nach Rechteprüfung. Unterstützt Range-Requests (Vorspulen),
 * die Datei wird direkt aus R2 durchgestreamt. ?download=1 → als Datei speichern.
 */
export const GET: RequestHandler = async ({ request, locals, params, url }) => {
	const user = locals.user;
	if (!user) error(401, 'Bitte melde dich an.');
	const v = await getVideo(db(), params.id);
	if (!v || v.status !== 'ready' || !(await canViewVideo(db(), user, v)))
		error(404, 'Video nicht gefunden.');
	const res = await streamR2(videos(), v.r2_key, request, {
		contentType: 'video/mp4',
		downloadName: url.searchParams.has('download') ? videoFileName(v) : undefined
	});
	if (!res) error(404, 'Video nicht gefunden.');
	return res;
};
