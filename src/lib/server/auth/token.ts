/** Zufälliges Token (für Cookies/Links) und dessen SHA-256-Hash (für die Datenbank). */
export function randomToken(bytes = 32): string {
	const arr = crypto.getRandomValues(new Uint8Array(bytes));
	let s = '';
	for (const b of arr) s += String.fromCharCode(b);
	return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export async function sha256Hex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
