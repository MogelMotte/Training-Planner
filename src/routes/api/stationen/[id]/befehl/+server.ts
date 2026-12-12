import { json } from '@sveltejs/kit';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { rateLimit } from '#lib/server/ratelimit.ts';
import { sendStationCommand } from '#lib/server/repo/stations.ts';
import type { RequestHandler } from './$types';

/** Fernsteuerung: Aufnahme stoppen, zoomen, Bahnen an/aus – nur wer verbunden ist. */
export const POST: RequestHandler = async ({ request, locals, params }) => {
	const user = locals.user;
	if (!user) return json({ message: 'Bitte melde dich an.' }, { status: 401 });
	await rateLimit('action', `station-cmd:${user.id}`);
	try {
		const body: { command?: unknown; value?: unknown } = await request.json();
		await sendStationCommand(
			db(),
			user,
			params.id,
			typeof body.command === 'string' ? body.command : '',
			body.value
		);
		return json({ ok: true });
	} catch (err) {
		const message = userMessage(err);
		if (message) return json({ message }, { status: (err as { status?: number }).status ?? 400 });
		if (err instanceof SyntaxError) return json({ message: 'Ungültige Anfrage.' }, { status: 400 });
		throw err;
	}
};
