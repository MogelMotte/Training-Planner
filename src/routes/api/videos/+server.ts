import { api } from '#lib/server/api.ts';
import { db, videos } from '#lib/server/env.ts';
import { UserError } from '#lib/server/errors.ts';
import { rateLimit } from '#lib/server/ratelimit.ts';
import { initUpload } from '#lib/server/repo/videos.ts';
import type { RequestHandler } from './$types';

/** Upload vorbereiten: Angaben prüfen und einen R2-Multipart-Upload anlegen. */
export const POST: RequestHandler = ({ request, locals }) =>
	api(locals, async (user) => {
		await rateLimit('action', `video:${user.id}`);
		let body: Record<string, unknown>;
		try {
			body = await request.json();
		} catch {
			throw new UserError('Ungültige Anfrage.');
		}
		const str = (k: string) => (typeof body[k] === 'string' ? body[k] : '');
		const num = (k: string) => (typeof body[k] === 'number' ? body[k] : NaN);
		return initUpload(db(), videos(), user, {
			eventId: str('eventId'),
			athleteId: str('athleteId'),
			runId: str('runId') || null,
			partId: str('partId') || null,
			partSection: str('partSection') || null,
			sizeBytes: num('sizeBytes'),
			width: num('width'),
			height: num('height'),
			fps: num('fps'),
			mimeType: str('mimeType')
		});
	});
