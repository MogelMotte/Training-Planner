import { json } from '@sveltejs/kit';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { deletePreset } from '#lib/server/repo/presets.ts';
import type { RequestHandler } from './$types';

export const DELETE: RequestHandler = async ({ locals, params }) => {
	const user = locals.user;
	if (!user) return json({ message: 'Bitte melde dich an.' }, { status: 401 });
	try {
		await deletePreset(db(), user, params.id);
		return json({ ok: true });
	} catch (err) {
		const message = userMessage(err);
		if (message) return json({ message }, { status: 400 });
		throw err;
	}
};
