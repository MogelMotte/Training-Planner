import { error } from '@sveltejs/kit';
import { db, videos } from '#lib/server/env.ts';
import { canViewVideo, getVideo } from '#lib/server/repo/videos.ts';
import { videoFileName } from '#lib/video/labels.ts';
import type { RequestHandler } from './$types';

/**
 * Video abspielen – nur nach Rechteprüfung. Unterstützt Range-Requests (Vorspulen),
 * die Datei wird direkt aus R2 durchgestreamt.
 */
export const GET: RequestHandler = async ({ request, locals, params, url }) => {
	const user = locals.user;
	if (!user) error(401, 'Bitte melde dich an.');
	const v = await getVideo(db(), params.id);
	if (!v || v.status !== 'ready' || !(await canViewVideo(db(), user, v)))
		error(404, 'Video nicht gefunden.');

	const range = request.headers.get('range');
	const obj = await videos().get(v.r2_key, range ? { range: request.headers } : undefined);
	if (!obj) error(404, 'Video nicht gefunden.');

	const headers = new Headers({
		'content-type': 'video/mp4',
		'accept-ranges': 'bytes',
		'cache-control': 'private, max-age=3600',
		etag: obj.httpEtag
	});
	// ?download=1 → als Datei speichern (z. B. für Analyse-Apps)
	if (url.searchParams.has('download')) {
		const name = videoFileName(v);
		headers.set(
			'content-disposition',
			`attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(name)}`
		);
	}
	const size = obj.size;
	const r = obj.range as { offset?: number; length?: number; suffix?: number } | undefined;
	if (range && r) {
		const offset = r.suffix !== undefined ? size - r.suffix : (r.offset ?? 0);
		const length = r.suffix !== undefined ? r.suffix : (r.length ?? size - offset);
		headers.set('content-range', `bytes ${offset}-${offset + length - 1}/${size}`);
		headers.set('content-length', String(length));
		return new Response(obj.body, { status: 206, headers });
	}
	headers.set('content-length', String(size));
	return new Response(obj.body, { status: 200, headers });
};
