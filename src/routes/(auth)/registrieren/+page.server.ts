import { rateLimit } from '#lib/server/ratelimit.ts';
import { field } from '#lib/server/form.ts';
import { fail, redirect } from '@sveltejs/kit';
import { normalizeName, normalizeTag, validateName, validateTag } from '#lib/riot-id.ts';
import { hashPassword, validatePassword } from '#lib/server/auth/password.ts';
import { createSession, setSessionCookie } from '#lib/server/auth/session.ts';
import { db } from '#lib/server/env.ts';
import { safeRedirectTarget } from '#lib/server/guard.ts';
import {
	createUser,
	findUserByEmail,
	isUniqueError,
	riotIdTaken,
	type Role
} from '#lib/server/repo/users.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.user) redirect(303, safeRedirectTarget(url.searchParams.get('weiter')));
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const actions: Actions = {
	default: async ({ request, cookies, url, getClientAddress }) => {
		await rateLimit('auth', `register:${getClientAddress()}`);
		const form = await request.formData();
		const email = field(form, 'email').trim().toLowerCase();
		const password = field(form, 'password');
		const name = normalizeName(field(form, 'name'));
		const tag = normalizeTag(field(form, 'tag'));
		const roleInput = field(form, 'role');
		const values = { email, name, tag, role: roleInput };

		if (!EMAIL_RE.test(email) || email.length > 200)
			return fail(400, { ...values, message: 'Bitte gib eine gültige E-Mail-Adresse ein.' });
		const problem =
			validatePassword(password) ??
			validateName(name) ??
			validateTag(tag) ??
			(roleInput === 'athlete' || roleInput === 'coach' ? null : 'Bitte wähle eine Rolle.');
		if (problem) return fail(400, { ...values, message: problem });
		const role = roleInput as Role;

		const database = db();
		if (await findUserByEmail(database, email))
			return fail(400, { ...values, message: 'Mit dieser E-Mail gibt es schon ein Konto.' });
		if (await riotIdTaken(database, name, tag))
			return fail(400, {
				...values,
				message: `Die ID ${name}#${tag} ist schon vergeben. Wähl einen anderen Tag.`
			});

		let userId: string;
		try {
			const user = await createUser(database, {
				email,
				passwordHash: await hashPassword(password),
				name,
				tag,
				role
			});
			userId = user.id;
		} catch (err) {
			if (isUniqueError(err))
				return fail(400, { ...values, message: 'E-Mail oder ID ist inzwischen vergeben.' });
			throw err;
		}

		const { token, expiresAt } = await createSession(database, userId);
		setSessionCookie(cookies, token, expiresAt);
		redirect(303, safeRedirectTarget(url.searchParams.get('weiter'), '/profil'));
	}
};
