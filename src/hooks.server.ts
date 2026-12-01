import type { Handle } from '@sveltejs/kit/hooks';
import {
	clearSessionCookie,
	SESSION_COOKIE,
	setSessionCookie,
	validateSession
} from '#lib/server/auth/session.ts';
import { ensureMigrated } from '#lib/server/db/migrate.ts';
import { db } from '#lib/server/env.ts';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export const handle: Handle = async ({ event, resolve }) => {
	// Kaputte Links reparieren, z. B. „/login%3Fweiter=…“ (kodiertes „?“ aus Lesezeichen/Verlauf)
	if (/%3F/i.test(event.url.pathname) && SAFE_METHODS.has(event.request.method)) {
		let fixed = '';
		try {
			fixed = decodeURIComponent(event.url.pathname);
		} catch {
			// ungültige Kodierung – normal weiter (404)
		}
		if (fixed.startsWith('/') && !fixed.startsWith('//'))
			return new Response(null, { status: 308, headers: { location: fixed + event.url.search } });
	}

	// Schutz vor Cross-Site-Anfragen auf die JSON-API (Formulare prüft SvelteKit selbst)
	if (event.url.pathname.startsWith('/api/') && !SAFE_METHODS.has(event.request.method)) {
		const origin = event.request.headers.get('origin');
		if (origin !== event.url.origin) return new Response('Forbidden', { status: 403 });
	}

	const database = db();
	await ensureMigrated(database);

	const theme = event.cookies.get('theme') === 'light' ? 'light' : 'dark';
	event.locals.theme = theme;

	// Eingeloggten Nutzer anhand des Session-Cookies laden
	event.locals.user = null;
	const token = event.cookies.get(SESSION_COOKIE);
	if (token) {
		const session = await validateSession(database, token);
		if (session) {
			event.locals.user = session.user;
			if (session.renewed) setSessionCookie(event.cookies, token, session.expiresAt);
		} else {
			clearSessionCookie(event.cookies);
		}
	}

	const response = await resolve(event, {
		transformPageChunk: ({ html }) =>
			html
				.replace('%theme%', theme)
				.replace('%theme-color%', theme === 'light' ? '#f5f6f8' : '#0b0d10')
	});
	response.headers.set('X-Frame-Options', 'DENY');
	response.headers.set('X-Content-Type-Options', 'nosniff');
	response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
	return response;
};
