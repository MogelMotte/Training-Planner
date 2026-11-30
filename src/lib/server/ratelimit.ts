import { error } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';

/**
 * Bremst zu viele Versuche in kurzer Zeit (z. B. Passwort-Raten oder Anfrage-Spam).
 * Nutzt die kostenlose Rate-Limiting-Bindung von Cloudflare.
 */
export async function rateLimit(kind: 'auth' | 'action', key: string) {
	const limiter = kind === 'auth' ? env.AUTH_LIMITER : env.ACTION_LIMITER;
	if (!limiter) return;
	const { success } = await limiter.limit({ key: `${kind}:${key}` });
	if (!success)
		error(429, 'Zu viele Versuche. Bitte warte eine Minute und versuch es dann nochmal.');
}
