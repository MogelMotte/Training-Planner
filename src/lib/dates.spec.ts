import { describe, expect, it } from 'vitest';
import {
	addDays,
	addMonths,
	isISODate,
	isoWeek,
	isTime,
	labelMonthYear,
	labelWeekdayShort,
	monthGrid,
	startOfWeek,
	todayISO
} from './dates.ts';

describe('Datums-Hilfen', () => {
	it('prüft Formate', () => {
		expect(isISODate('2026-02-28')).toBe(true);
		expect(isISODate('2026-02-30')).toBe(false);
		expect(isISODate('26-1-1')).toBe(false);
		expect(isTime('07:30')).toBe(true);
		expect(isTime('24:00')).toBe(false);
	});

	it('rechnet über Monats- und Zeitumstellungsgrenzen', () => {
		expect(addDays('2026-03-28', 2)).toBe('2026-03-30');
		expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
		expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
	});

	it('Wochen beginnen am Montag', () => {
		expect(startOfWeek('2026-11-30')).toBe('2026-11-30'); // Montag
		expect(startOfWeek('2026-12-06')).toBe('2026-11-30'); // Sonntag
		expect(isoWeek('2026-11-30')).toBe(49);
		expect(isoWeek('2027-01-01')).toBe(53);
	});

	it('Monatsraster umfasst volle Wochen', () => {
		expect(monthGrid('2026-12-15')).toEqual({ from: '2026-11-30', to: '2027-01-03' });
	});

	it('heute in Zürich', () => {
		// 23:30 UTC am 30.11. ist in Zürich schon der 1.12.
		expect(todayISO(new Date('2026-11-30T23:30:00Z'))).toBe('2026-12-01');
	});

	it('deutsche Beschriftungen', () => {
		expect(labelWeekdayShort('2026-11-30')).toBe('Mo');
		expect(labelMonthYear('2026-12-01')).toBe('Dezember 2026');
	});
});
