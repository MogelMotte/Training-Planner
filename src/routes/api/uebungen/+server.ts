import { json } from '@sveltejs/kit';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { rateLimit } from '#lib/server/ratelimit.ts';
import { createExercise } from '#lib/server/repo/events.ts';
import type { RequestHandler } from './$types';

/** Neue Übung in der Bibliothek des Coaches anlegen (aus dem Trainingsformular heraus). */
export const POST: RequestHandler = async ({ request, locals }) => {
	const user = locals.user;
	if (!user) return json({ message: 'Bitte melde dich an.' }, { status: 401 });
	await rateLimit('action', `exercise:${user.id}`);
	let name: string;
	try {
		const body: { name?: unknown } = await request.json();
		name = typeof body.name === 'string' ? body.name : '';
	} catch {
		return json({ message: 'Ungültige Anfrage.' }, { status: 400 });
	}
	try {
		return json(await createExercise(db(), user, name));
	} catch (err) {
		const message = userMessage(err);
		if (message) return json({ message }, { status: 400 });
		throw err;
	}
};
