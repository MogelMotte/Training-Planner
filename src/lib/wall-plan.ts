/**
 * Wand-Trainingspläne (Vorlagen): Bausteine wie „5× Ganzer Lauf“, „6× Start“, „4× Part Start“.
 * Wird im Browser (Bearbeiten, Text für den Trainingsplan) und auf dem Server (Prüfung) genutzt.
 */
import { isSection, SECTIONS, type Section } from './parts.ts';

export type WallItemType = 'lauf' | 'start' | 'part';

export interface WallItem {
	type: WallItemType;
	/** nur bei Parts: Start, Mitte oder Oben */
	section: Section | null;
	count: number;
	note: string | null;
}

export const WALL_ITEM_TYPES: Record<WallItemType, { label: string; one: string; many: string }> = {
	lauf: { label: 'Läufe', one: 'Ganzer Lauf', many: 'Ganze Läufe' },
	start: { label: 'Starts', one: 'Start', many: 'Starts' },
	part: { label: 'Part', one: 'Part', many: 'Parts' }
};
export const WALL_ITEM_KEYS = Object.keys(WALL_ITEM_TYPES) as WallItemType[];

export const MAX_WALL_ITEMS = 30;
export const MAX_WALL_COUNT = 50;
export const WALL_NOTE_MAX = 80;

/** „5× Ganzer Lauf“, „4× Part Start“ (+ Notiz) */
export function wallItemLabel(i: WallItem) {
	const t = WALL_ITEM_TYPES[i.type];
	const name =
		i.type === 'part' && i.section
			? `Part ${SECTIONS[i.section].label}`
			: i.count === 1
				? t.one
				: t.many;
	return `${i.count}× ${name}${i.note ? ` – ${i.note}` : ''}`;
}

/** Text für das Feld „Trainingsplan“ */
export function wallPlanText(items: WallItem[]) {
	return items.map((i) => `• ${wallItemLabel(i)}`).join('\n');
}

/** Eingaben prüfen; wirft Error mit deutscher Meldung */
export function cleanWallItems(input: unknown): WallItem[] {
	if (!Array.isArray(input) || !input.length)
		throw new Error('Bitte füg mindestens einen Baustein hinzu.');
	if (input.length > MAX_WALL_ITEMS)
		throw new Error(`Höchstens ${MAX_WALL_ITEMS} Bausteine pro Vorlage.`);
	return input.map((raw) => {
		const r = (raw ?? {}) as Record<string, unknown>;
		const type = String(r.type) as WallItemType;
		if (!(type in WALL_ITEM_TYPES)) throw new Error('Unbekannter Baustein.');
		const section = typeof r.section === 'string' && isSection(r.section) ? r.section : null;
		if (type === 'part' && !section)
			throw new Error('Bitte wähl beim Part einen Bereich (Start, Mitte, Oben).');
		const count = Number(r.count);
		if (!Number.isInteger(count) || count < 1 || count > MAX_WALL_COUNT)
			throw new Error(`Die Anzahl muss zwischen 1 und ${MAX_WALL_COUNT} liegen.`);
		const note = typeof r.note === 'string' ? r.note.trim().slice(0, WALL_NOTE_MAX) : '';
		return { type, section: type === 'part' ? section : null, count, note: note || null };
	});
}
