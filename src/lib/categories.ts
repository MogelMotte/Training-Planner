/**
 * Farben und Icons aller Kalendereinträge.
 * Jede Trainingskategorie, jeder Eintragstyp und jede Phase hat eine eindeutige Farbe.
 * Farbe ist nie die einzige Information: Icons und Beschriftungen stehen immer dabei.
 */
import {
	Bandage,
	CalendarClock,
	Dumbbell,
	GraduationCap,
	HeartPulse,
	Mountain,
	Stethoscope,
	Tent,
	Thermometer,
	Trophy
} from '@lucide/svelte';

// --- Trainingskategorien -------------------------------------------------------------

export type Category = 'kraft' | 'ausdauer' | 'wand';

export const CATEGORIES = {
	kraft: { label: 'Kraft', color: '#a855f7', icon: Dumbbell },
	ausdauer: { label: 'Ausdauer', color: '#0ea5e9', icon: HeartPulse },
	wand: { label: 'Wand', color: '#84cc16', icon: Mountain }
} as const satisfies Record<Category, { label: string; color: string; icon: unknown }>;

export const CATEGORY_KEYS = Object.keys(CATEGORIES) as Category[];

export const isCategory = (v: string): v is Category => v in CATEGORIES;

// --- Weitere Eintragstypen -------------------------------------------------------------

export type EntryType = 'appointment' | 'physio' | 'exam' | 'competition' | 'camp' | 'absence';
export type EventType = 'training' | EntryType;

/** `slug` wird in URLs verwendet (/eintrag/neu/termin). */
export const ENTRY_TYPES = {
	appointment: { label: 'Termin', slug: 'termin', color: '#6366f1', icon: CalendarClock },
	physio: { label: 'Physio', slug: 'physio', color: '#d946ef', icon: Stethoscope },
	exam: { label: 'Klausur', slug: 'klausur', color: '#f59e0b', icon: GraduationCap },
	competition: { label: 'Wettkampf', slug: 'wettkampf', color: '#ec4899', icon: Trophy },
	camp: { label: 'Trainingslager', slug: 'trainingslager', color: '#14b8a6', icon: Tent },
	absence: { label: 'Verletzt/Krank', slug: 'abwesend', color: '#ef4444', icon: Bandage }
} as const satisfies Record<
	EntryType,
	{ label: string; slug: string; color: string; icon: unknown }
>;

export const ENTRY_TYPE_KEYS = Object.keys(ENTRY_TYPES) as EntryType[];

export const isEntryType = (v: string): v is EntryType => v in ENTRY_TYPES;

export const entryTypeFromSlug = (slug: string): EntryType | null =>
	ENTRY_TYPE_KEYS.find((k) => ENTRY_TYPES[k].slug === slug) ?? null;

export type AbsenceKind = 'injured' | 'sick';

export const ABSENCE_KINDS = {
	injured: { label: 'Verletzt', icon: Bandage },
	sick: { label: 'Krank', icon: Thermometer }
} as const;

export const isAbsenceKind = (v: string): v is AbsenceKind => v in ABSENCE_KINDS;

// --- Trainingsphasen -------------------------------------------------------------------

export type PhaseType =
	'hypertrophie' | 'maximalkraft' | 'kraftausdauer' | 'explosivkraft' | 'schnellkraft';

export const PHASES = {
	hypertrophie: { label: 'Hypertrophie', color: '#a78bfa' },
	maximalkraft: { label: 'Maximalkraft', color: '#fb7185' },
	kraftausdauer: { label: 'Kraftausdauer', color: '#2dd4bf' },
	explosivkraft: { label: 'Explosivkraft', color: '#facc15' },
	schnellkraft: { label: 'Schnellkraft', color: '#38bdf8' }
} as const satisfies Record<PhaseType, { label: string; color: string }>;

export const PHASE_KEYS = Object.keys(PHASES) as PhaseType[];

export const isPhaseType = (v: string): v is PhaseType => v in PHASES;

// --- Hilfen für die Anzeige ------------------------------------------------------------

/** Farbe, Icon und Beschriftung für einen beliebigen Kalendereintrag. */
export function eventStyle(e: {
	type: string;
	category: string | null;
	absence_kind?: string | null;
}) {
	if (e.type === 'training' || !isEntryType(e.type)) {
		const cat = e.category && isCategory(e.category) ? CATEGORIES[e.category] : null;
		return {
			color: cat?.color ?? '#94a3b8',
			icon: cat?.icon ?? null,
			label: cat?.label ?? 'Training'
		};
	}
	const t = ENTRY_TYPES[e.type];
	if (e.type === 'absence' && e.absence_kind && isAbsenceKind(e.absence_kind)) {
		const k = ABSENCE_KINDS[e.absence_kind];
		return { color: t.color, icon: k.icon, label: k.label };
	}
	return { color: t.color, icon: t.icon, label: t.label };
}

/** Hintergrund-/Rahmenfarbe für Chips und Karten (funktioniert in hell und dunkel). */
export const tint = (color: string, percent = 16) =>
	`background-color: color-mix(in srgb, ${color} ${percent}%, transparent); border-color: color-mix(in srgb, ${color} 45%, transparent);`;
