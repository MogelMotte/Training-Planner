/**
 * Grenzen für Videos – gelten im Browser (Verarbeitung) und auf dem Server (Prüfung).
 * Zum Ändern einfach die Konstanten anpassen.
 */
export const MAX_VIDEO_BYTES = 200 * 1024 * 1024; // 200 MB
/**
 * Full HD: längere Seite max. 1920 px, kürzere Seite max. 1080 px (Hoch- und Querformat).
 * Reicht für die Analyse (auch mit Zoom) und hält Upload und Laden schnell.
 */
export const MAX_LONG_SIDE = 1920;
export const MAX_SHORT_SIDE = 1080;
export const MAX_FPS = 60;
/** Handyvideos haben oft 59.94 oder leicht schwankende Bildraten. */
export const FPS_TOLERANCE = 0.6;
/** Stückgröße beim Hochladen (R2 verlangt gleich große Teile, außer dem letzten). */
export const UPLOAD_PART_BYTES = 20 * 1024 * 1024;
export const MAX_THUMB_BYTES = 600 * 1024;

export function fitsResolution(width: number, height: number) {
	return Math.max(width, height) <= MAX_LONG_SIDE && Math.min(width, height) <= MAX_SHORT_SIDE;
}

export const fitsFps = (fps: number) => fps <= MAX_FPS + FPS_TOLERANCE;

/** Zielgröße: verkleinern bis es passt (nie vergrößern), gerade Pixelzahlen für H.264. */
export function targetSize(width: number, height: number) {
	const scale = Math.min(
		1,
		MAX_LONG_SIDE / Math.max(width, height),
		MAX_SHORT_SIDE / Math.min(width, height)
	);
	const even = (n: number) => Math.max(2, Math.floor((n * scale) / 2) * 2);
	return scale < 1
		? { width: even(width), height: even(height), scaled: true }
		: { width, height, scaled: false };
}

export function formatBytes(bytes: number) {
	if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
	if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1).replace('.', ',')} MB`;
	return `${(bytes / 1024 / 1024 / 1024).toFixed(2).replace('.', ',')} GB`;
}

export function formatDuration(ms: number | null) {
	if (ms === null) return '';
	const s = Math.round(ms / 1000);
	return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
