import { describe, expect, it } from 'vitest';
import { formatMs, parseSeconds } from './runs.ts';

describe('Run-Zeiten', () => {
	it('versteht verschiedene Eingaben', () => {
		expect(parseSeconds('5.130')).toBe(5130);
		expect(parseSeconds('5,13')).toBe(5130);
		expect(parseSeconds('5130')).toBe(5130);
		expect(parseSeconds('0.152')).toBe(152);
		expect(parseSeconds('152')).toBe(152);
		expect(parseSeconds('6')).toBe(6000);
		expect(parseSeconds('-0.05')).toBe(-50);
		expect(parseSeconds('')).toBeNull();
		expect(parseSeconds('abc')).toBeNaN();
	});

	it('formatiert mit 3 Nachkommastellen', () => {
		expect(formatMs(5130)).toBe('5.130');
		expect(formatMs(152)).toBe('0.152');
		expect(formatMs(-50)).toBe('-0.050');
		expect(formatMs(null)).toBe('–');
	});
});
