import { rateLimit } from '#lib/server/ratelimit.ts';
import { field } from '#lib/server/form.ts';
import { fail, redirect } from '@sveltejs/kit';
import { hashPassword, validatePassword } from '#lib/server/auth/password.ts';
import { createSession, setSessionCookie } from '#lib/server/auth/session.ts';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { consumeReset, findValidReset } from '#lib/server/repo/password-reset.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const reset = await findValidReset(db(), params.token);
	return { valid: !!reset, id: reset ? `${reset.name}#${reset.tag}` : null };
};

export const actions: Actions = {
	default: async ({ request, params, cookies, getClientAddress }) => {
		await rateLimit('auth', `reset:${getClientAddress()}`);
		const form = await request.formData();
		const password = field(form, 'password');
		const repeat = field(form, 'repeat');
		const problem = validatePassword(password);
		if (problem) return fail(400, { message: problem });
		if (password !== repeat) return fail(400, { message: 'Die Passwörter stimmen nicht überein.' });

		const database = db();
		let userId: string;
		try {
			userId = await consumeReset(database, params.token, await hashPassword(password));
		} catch (err) {
			const message = userMessage(err);
			if (message) return fail(400, { message });
			throw err;
		}
		const { token, expiresAt } = await createSession(database, userId);
		setSessionCookie(cookies, token, expiresAt);
		redirect(303, '/profil');
	}
};
