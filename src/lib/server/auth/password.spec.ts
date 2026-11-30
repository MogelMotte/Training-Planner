import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from './password.ts';

describe('Passwort-Hashing', () => {
	it('erkennt richtige und falsche Passwörter', async () => {
		const hash = await hashPassword('geheim123');
		expect(hash.startsWith('pbkdf2$100000$')).toBe(true);
		expect(await verifyPassword('geheim123', hash)).toBe(true);
		expect(await verifyPassword('geheim124', hash)).toBe(false);
	});

	it('erzeugt jedes Mal einen anderen Hash (Salt)', async () => {
		expect(await hashPassword('x'.repeat(10))).not.toBe(await hashPassword('x'.repeat(10)));
	});
});
