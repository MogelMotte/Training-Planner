import { json } from '@sveltejs/kit';
import { userMessage } from './errors.ts';
import type { User } from './repo/users.ts';

/** Gemeinsamer Rahmen für JSON-API-Routen: Login-Pflicht und deutsche Fehlermeldungen. */
export async function api<T>(locals: App.Locals, fn: (user: User) => Promise<T>) {
	const user = locals.user;
	if (!user) return json({ message: 'Bitte melde dich an.' }, { status: 401 });
	try {
		const result = await fn(user);
		return result instanceof Response ? result : json(result ?? { ok: true });
	} catch (err) {
		const message = userMessage(err);
		if (message) {
			const status = (err as { status?: number }).status ?? 400;
			return json({ message }, { status });
		}
		throw err;
	}
}
