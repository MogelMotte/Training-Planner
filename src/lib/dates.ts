/**
 * Datums-Hilfen für reine Kalendertage im Format 'YYYY-MM-DD'.
 * Gerechnet wird in UTC, damit Sommer-/Winterzeit nichts verschiebt.
 * „Heute“ wird in der Zeitzone Europe/Zurich bestimmt.
 */
import { TIME_ZONE } from './format.ts';

export type ISODate = string;

const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isISODate(value: string): value is ISODate {
	if (!ISO_RE.test(value)) return false;
	const d = new Date(value + 'T00:00:00Z');
	return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

export const isTime = (value: string) => TIME_RE.test(value);

const toDate = (iso: ISODate) => new Date(iso + 'T00:00:00Z');
const toISO = (d: Date): ISODate => d.toISOString().slice(0, 10);

export function todayISO(now = new Date()): ISODate {
	// en-CA liefert das Format YYYY-MM-DD
	return new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE }).format(now);
}

export function addDays(iso: ISODate, days: number): ISODate {
	const d = toDate(iso);
	d.setUTCDate(d.getUTCDate() + days);
	return toISO(d);
}

export function addMonths(iso: ISODate, months: number): ISODate {
	const d = toDate(iso);
	const day = d.getUTCDate();
	d.setUTCDate(1);
	d.setUTCMonth(d.getUTCMonth() + months);
	const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
	d.setUTCDate(Math.min(day, last));
	return toISO(d);
}

/** 0 = Montag … 6 = Sonntag */
export function weekdayIndex(iso: ISODate): number {
	return (toDate(iso).getUTCDay() + 6) % 7;
}

export function startOfWeek(iso: ISODate): ISODate {
	return addDays(iso, -weekdayIndex(iso));
}

export function startOfMonth(iso: ISODate): ISODate {
	return iso.slice(0, 8) + '01';
}

export function endOfMonth(iso: ISODate): ISODate {
	const d = toDate(startOfMonth(iso));
	return toISO(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)));
}

export function daysBetween(from: ISODate, to: ISODate): number {
	return Math.round((toDate(to).getTime() - toDate(from).getTime()) / 86_400_000);
}

export function rangeDays(from: ISODate, to: ISODate): ISODate[] {
	const out: ISODate[] = [];
	for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
	return out;
}

/** Sichtbarer Bereich einer Monatsansicht: volle Wochen von Mo bis So. */
export function monthGrid(iso: ISODate): { from: ISODate; to: ISODate } {
	const from = startOfWeek(startOfMonth(iso));
	const to = addDays(startOfWeek(endOfMonth(iso)), 6);
	return { from, to };
}

/** ISO-Kalenderwoche */
export function isoWeek(iso: ISODate): number {
	const d = toDate(iso);
	d.setUTCDate(d.getUTCDate() + 3 - weekdayIndex(iso));
	const firstThursday = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
	return (
		1 +
		Math.round(
			((d.getTime() - firstThursday.getTime()) / 86_400_000 -
				3 +
				((firstThursday.getUTCDay() + 6) % 7)) /
				7
		)
	);
}

const fmt = (opts: Intl.DateTimeFormatOptions) =>
	new Intl.DateTimeFormat('de-CH', { timeZone: 'UTC', ...opts });

const weekdayShort = fmt({ weekday: 'short' });
const weekdayLong = fmt({ weekday: 'long' });
const dayMonth = fmt({ day: 'numeric', month: 'short' });
const dayMonthLong = fmt({ day: 'numeric', month: 'long' });
const monthYear = fmt({ month: 'long', year: 'numeric' });
const fullDate = fmt({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const shortDate = fmt({ day: '2-digit', month: '2-digit', year: 'numeric' });

export const labelWeekdayShort = (iso: ISODate) =>
	weekdayShort.format(toDate(iso)).replace('.', '');
export const labelWeekday = (iso: ISODate) => weekdayLong.format(toDate(iso));
export const labelDayMonth = (iso: ISODate) => dayMonth.format(toDate(iso));
export const labelDayMonthLong = (iso: ISODate) => dayMonthLong.format(toDate(iso));
export const labelMonthYear = (iso: ISODate) => monthYear.format(toDate(iso));
export const labelFullDate = (iso: ISODate) => fullDate.format(toDate(iso));
export const labelShortDate = (iso: ISODate) => shortDate.format(toDate(iso));
export const dayOfMonth = (iso: ISODate) => Number(iso.slice(8, 10));
