import { redirect } from '@sveltejs/kit';
import { clearSessionCookie, deleteSession, SESSION_COOKIE } from '#lib/server/auth/session.ts';
import { db } from '#lib/server/env.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = () => redirect(303, '/profil');

export const actions: Actions = {
	default: async ({ cookies }) => {
		const token = cookies.get(SESSION_COOKIE);
		if (token) await deleteSession(db(), token);
		clearSessionCookie(cookies);
		redirect(303, '/login');
	}
};
