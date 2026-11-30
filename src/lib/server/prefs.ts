import type { Cookies } from '@sveltejs/kit';

/**
 * Kleine Einstellungen pro Gerät (z. B. zuletzt gewählte Gruppe im Kalender) als Cookie.
 * Nur einfache Textwerte, nichts Sensibles.
 */
const MAX_AGE = 60 * 60 * 24 * 365;

export function readPrefs(cookies: Cookies, name: string): Record<string, string> {
	try {
		const raw = cookies.get(`pref_${name}`);
		const parsed: unknown = raw ? JSON.parse(raw) : {};
		if (!parsed || typeof parsed !== 'object') return {};
		return Object.fromEntries(
			Object.entries(parsed).filter(
				(e): e is [string, string] => typeof e[1] === 'string' && e[1].length <= 64
			)
		);
	} catch {
		return {};
	}
}

export function writePrefs(cookies: Cookies, name: string, prefs: Record<string, string | null>) {
	const clean = Object.fromEntries(Object.entries(prefs).filter((e) => e[1] !== null));
	cookies.set(`pref_${name}`, JSON.stringify(clean), {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		maxAge: MAX_AGE
	});
}

/** Wert aus der URL, sonst der gespeicherte Wert. */
export function pick(params: URLSearchParams, key: string, saved: Record<string, string>) {
	return params.has(key) ? params.get(key) : (saved[key] ?? null);
}
