import { error, redirect } from '@sveltejs/kit';
import type { User } from './repo/users.ts';

/** Nur für eingeloggte Nutzer – sonst Weiterleitung zum Login. */
export function requireUser(locals: App.Locals, url?: URL): User {
	if (!locals.user) {
		const target = url ? `?weiter=${encodeURIComponent(url.pathname + url.search)}` : '';
		redirect(303, `/login${target}`);
	}
	return locals.user;
}

export function requireCoach(locals: App.Locals, url?: URL): User {
	const user = requireUser(locals, url);
	if (user.role !== 'coach') error(403, 'Dieser Bereich ist nur für Coaches.');
	return user;
}

/** Nur relative Pfade innerhalb der App zulassen (Schutz vor Open-Redirects). */
export function safeRedirectTarget(value: string | null | undefined, fallback = '/kalender') {
	if (!value || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\'))
		return fallback;
	return value;
}
