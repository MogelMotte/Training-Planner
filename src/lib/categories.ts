/**
 * Kategorien von Trainingseinheiten – jede mit eindeutiger Farbe und Icon.
 * (Weitere Eintragstypen und Phasen kommen in Phase 5 dazu.)
 */
import { Dumbbell, HeartPulse, Mountain } from '@lucide/svelte';

export type Category = 'kraft' | 'ausdauer' | 'wand';

export const CATEGORIES = {
	kraft: { label: 'Kraft', color: '#a855f7', icon: Dumbbell },
	ausdauer: { label: 'Ausdauer', color: '#0ea5e9', icon: HeartPulse },
	wand: { label: 'Wand', color: '#84cc16', icon: Mountain }
} as const satisfies Record<Category, { label: string; color: string; icon: unknown }>;

export const CATEGORY_KEYS = Object.keys(CATEGORIES) as Category[];

export const isCategory = (v: string): v is Category => v in CATEGORIES;

/** Hintergrund-/Rahmenfarbe für Chips und Karten (funktioniert in hell und dunkel). */
export const tint = (color: string, percent = 16) =>
	`background-color: color-mix(in srgb, ${color} ${percent}%, transparent); border-color: color-mix(in srgb, ${color} 45%, transparent);`;
