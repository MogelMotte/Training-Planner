/**
 * Passwort-Hashing mit PBKDF2-SHA256 über WebCrypto (läuft nativ in Cloudflare Workers).
 * Format: pbkdf2$<iterationen>$<salt base64>$<hash base64>
 * 100 000 Iterationen ist das Maximum, das Workers für PBKDF2 erlaubt.
 */
const ITERATIONS = 100_000;
const KEY_BYTES = 32;

const enc = new TextEncoder();

function toB64(bytes: Uint8Array): string {
	let s = '';
	for (const b of bytes) s += String.fromCharCode(b);
	return btoa(s);
}

function fromB64(b64: string): Uint8Array {
	const s = atob(b64);
	const out = new Uint8Array(s.length);
	for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
	return out;
}

async function derive(password: string, salt: Uint8Array, iterations: number) {
	const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, [
		'deriveBits'
	]);
	const bits = await crypto.subtle.deriveBits(
		{ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
		key,
		KEY_BYTES * 8
	);
	return new Uint8Array(bits);
}

export async function hashPassword(password: string): Promise<string> {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const hash = await derive(password, salt, ITERATIONS);
	return `pbkdf2$${ITERATIONS}$${toB64(salt)}$${toB64(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
	const [algo, iter, saltB64, hashB64] = stored.split('$');
	if (algo !== 'pbkdf2' || !iter || !saltB64 || !hashB64) return false;
	const expected = fromB64(hashB64);
	const actual = await derive(password, fromB64(saltB64), Number(iter));
	if (actual.length !== expected.length) return false;
	let diff = 0;
	for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
	return diff === 0;
}

export const PASSWORD_MIN = 8;

export function validatePassword(pw: string): string | null {
	if (pw.length < PASSWORD_MIN)
		return `Das Passwort muss mindestens ${PASSWORD_MIN} Zeichen lang sein.`;
	if (pw.length > 200) return 'Das Passwort ist zu lang.';
	return null;
}
