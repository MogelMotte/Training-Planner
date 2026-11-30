import { rateLimit } from '#lib/server/ratelimit.ts';
import { field } from '#lib/server/form.ts';
import { fail, redirect } from '@sveltejs/kit';
import { hashPassword, verifyPassword } from '#lib/server/auth/password.ts';
import { createSession, setSessionCookie } from '#lib/server/auth/session.ts';
import { db } from '#lib/server/env.ts';
import { safeRedirectTarget } from '#lib/server/guard.ts';
import { findUserByEmail } from '#lib/server/repo/users.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.user) redirect(303, safeRedirectTarget(url.searchParams.get('weiter')));
};

// Wird verwendet, damit ein unbekannter Account gleich lange dauert wie ein falsches Passwort.
let dummyHash: Promise<string> | null = null;

export const actions: Actions = {
	default: async ({ request, cookies, url, getClientAddress }) => {
		await rateLimit('auth', `login:${getClientAddress()}`);
		const form = await request.formData();
		const email = field(form, 'email').trim();
		const password = field(form, 'password');
		if (!email || !password)
			return fail(400, { email, message: 'Bitte E-Mail und Passwort eingeben.' });

		const database = db();
		const user = await findUserByEmail(database, email);
		const ok = user
			? await verifyPassword(password, user.password_hash)
			: await verifyPassword(password, await (dummyHash ??= hashPassword('dummy-password')));
		if (!user || !ok) return fail(400, { email, message: 'E-Mail oder Passwort ist falsch.' });

		const { token, expiresAt } = await createSession(database, user.id);
		setSessionCookie(cookies, token, expiresAt);
		redirect(303, safeRedirectTarget(url.searchParams.get('weiter')));
	}
};
