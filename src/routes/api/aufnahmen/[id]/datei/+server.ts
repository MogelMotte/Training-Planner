import { error } from '@sveltejs/kit';
import { db, videos } from '#lib/server/env.ts';
import { streamR2 } from '#lib/server/r2-stream.ts';
import { recordingForViewer } from '#lib/server/repo/stations.ts';
import type { RequestHandler } from './$types';

/** Aufnahme aus dem Pool ansehen – nur mit Zugriff und solange eine Bahn offen ist. */
export const GET: RequestHandler = async ({ request, locals, params }) => {
	if (!locals.user) error(401, 'Bitte melde dich an.');
	const rec = await recordingForViewer(db(), locals.user, params.id).catch(() => null);
	if (!rec) error(404, 'Aufnahme nicht gefunden.');
	const res = await streamR2(videos(), rec.r2_key, request, {
		contentType: 'video/mp4',
		maxAge: 300
	});
	if (!res) error(404, 'Aufnahme nicht gefunden.');
	return res;
};
