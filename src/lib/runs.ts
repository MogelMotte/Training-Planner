/**
 * Runs: Status, Wandparts und Zeit-Formatierung (geteilt zwischen Client und Server).
 */
export type RunStatus = 'valid' | 'fall' | 'false_start' | 'unfinished';
export type WallPart = 'tomoa' | 'leiter' | 'mid' | 'oben' | 'abschlag';
export type Lane = 'links' | 'rechts';

export const RUN_STATUS: Record<RunStatus, { label: string; short: string }> = {
	valid: { label: 'Gültig', short: 'Gültig' },
	fall: { label: 'Fall', short: 'Fall' },
	false_start: { label: 'Fehlstart', short: 'FS' },
	// Nur von der Kamera-Station: Zeitmessung lieferte kein Ergebnis (Abbruch, Zeitüberschreitung)
	unfinished: { label: 'Ohne Ergebnis', short: 'o. E.' }
};

/** Status zum Eintragen per Hand (ohne Ergebnis kommt nur von der Zeitmessung) */
export const STATUS_KEYS: RunStatus[] = ['valid', 'fall', 'false_start'];

/** Wandparts der Speedroute, von unten nach oben. */
export const WALL_PARTS: Record<WallPart, string> = {
	tomoa: 'Tomoa-Skip',
	leiter: 'Leiter',
	mid: 'Mid-Skip',
	oben: 'Oberer Part',
	abschlag: 'Abschlag'
};

export const WALL_PART_KEYS = Object.keys(WALL_PARTS) as WallPart[];

export const isRunStatus = (v: string): v is RunStatus => v in RUN_STATUS;
export const isWallPart = (v: string): v is WallPart => v in WALL_PARTS;
export const isLane = (v: string): v is Lane => v === 'links' || v === 'rechts';

/**
 * Wandelt eine Eingabe in Millisekunden um.
 * - „5.130“, „5,13“ → 5130
 * - Ohne Trennzeichen zählen ab 3 Ziffern als Tausendstel: „5130“ → 5130, „152“ → 152
 * - „5“ → 5000
 * Gibt `null` für leere Eingaben und `NaN` für ungültige zurück.
 */
export function parseSeconds(raw: string): number | null {
	const v = raw.trim().replace(',', '.');
	if (!v) return null;
	if (!/^-?\d*\.?\d*$/.test(v) || v === '.' || v === '-') return NaN;
	if (v.includes('.')) return Math.round(Number(v) * 1000);
	const n = Number(v);
	const digits = v.replace('-', '').length;
	return digits >= 3 ? n : n * 1000;
}

/** 5130 → „5.130“ (immer 3 Nachkommastellen) */
export function formatMs(ms: number | null | undefined): string {
	if (ms === null || ms === undefined) return '–';
	const sign = ms < 0 ? '-' : '';
	const abs = Math.abs(ms);
	return `${sign}${Math.floor(abs / 1000)}.${String(abs % 1000).padStart(3, '0')}`;
}

/** Entlastung (Gegengewicht) in kg – Grenzen für Regler und Prüfung. */
export const MIN_ASSIST_KG = 1;
export const MAX_ASSIST_KG = 20;

/** Farbe je Entlastung: wenig = blau, viel = rot (gleiches Gewicht = immer gleiche Farbe). */
export function assistColor(kg: number) {
	const f = Math.min(1, Math.max(0, (kg - MIN_ASSIST_KG) / (MAX_ASSIST_KG - MIN_ASSIST_KG)));
	return `hsl(${Math.round(200 + f * 145)} 85% 55%)`;
}

/** Ergebnis kurz: Zeit bei gültigen Runs, sonst der Status („Fall“, „Fehlstart“, „Ohne Ergebnis“) */
export function runResultLabel(status: string | null, timeMs: number | null) {
	if (status === 'valid') return formatMs(timeMs);
	return status && isRunStatus(status) ? RUN_STATUS[status].label : '–';
}
