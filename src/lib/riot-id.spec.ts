import { describe, expect, it } from 'vitest';
import { parseRiotId, validateName, validateTag } from './riot-id.ts';

describe('Riot-ID', () => {
	it('zerlegt Name#Tag', () => {
		expect(parseRiotId(' Andrin#SPD1 ')).toEqual({ name: 'Andrin', tag: 'SPD1' });
		expect(parseRiotId('Mia  Muster#abc')).toEqual({ name: 'Mia Muster', tag: 'abc' });
		expect(parseRiotId('ohne-tag')).toBeNull();
		expect(parseRiotId('#abc')).toBeNull();
		expect(parseRiotId('Name#')).toBeNull();
	});

	it('prüft den Namen', () => {
		expect(validateName('Jo')).not.toBeNull();
		expect(validateName('Jöns')).toBeNull();
		expect(validateName('A'.repeat(17))).not.toBeNull();
		expect(validateName('Na#me')).not.toBeNull();
	});

	it('prüft den Tag', () => {
		expect(validateTag('SPD1')).toBeNull();
		expect(validateTag('ab')).not.toBeNull();
		expect(validateTag('abcdef')).not.toBeNull();
		expect(validateTag('ä12')).not.toBeNull();
	});
});
