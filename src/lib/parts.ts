/** Parts: einzelne Abschnitte der Speedwand (Client und Server). */
import { formatMs } from './runs.ts';

export type Section = 'start' | 'mitte' | 'oben';

export const SECTIONS: Record<Section, { label: string; hint: string; color: string }> = {
	start: { label: 'Start', hint: 'Start bis Leiter', color: '#22c55e' },
	mitte: { label: 'Mitte', hint: 'Leiter bis Mitte', color: '#0ea5e9' },
	oben: { label: 'Oben', hint: 'Mitte bis Buzzer', color: '#a855f7' }
};

export const SECTION_KEYS = Object.keys(SECTIONS) as Section[];

export const isSection = (v: string): v is Section => v in SECTIONS;

/** „Part 2 · Start · 1.850“ */
export function partLabel(number: number | null, section: string | null, timeMs: number | null) {
	if (number === null || !section) return null;
	const name = isSection(section) ? SECTIONS[section].label : section;
	return `Part ${number} · ${name}${timeMs !== null ? ` · ${formatMs(timeMs)}` : ''}`;
}
