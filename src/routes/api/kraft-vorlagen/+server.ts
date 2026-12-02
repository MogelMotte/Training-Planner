import { json } from '@sveltejs/kit';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { rateLimit } from '#lib/server/ratelimit.ts';
import { savePreset } from '#lib/server/repo/presets.ts';
import type { RequestHandler } from './$types';

/** Kraft-Vorlage anlegen bzw. überschreiben (aus dem Trainingsformular heraus) */
export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user;
	if (!user) return json({ message: 'Bitte melde dich an.' }, { status: 401 });
	await rateLimit('action', `preset:${user.id}`);
	let body: { id?: unknown; name?: unknown; exercises?: unknown };
	try {
		body = await request.json();
	} catch {
		return json({ message: 'Ungültige Anfrage.' }, { status: 400 });
	}
	try {
		return json(
			await savePreset(db(), user, {
				id: typeof body.id === 'string' ? body.id : null,
				name: typeof body.name === 'string' ? body.name : '',
				exercises: body.exercises
			})
		);
	} catch (err) {
		const message = userMessage(err);
		if (message) return json({ message }, { status: 400 });
		throw err;
	}
};
