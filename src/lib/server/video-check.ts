/**
 * Prüft die Kopfdaten eines hochgeladenen Videos gegen die Grenzen.
 * Gibt eine deutsche Fehlermeldung zurück oder null, wenn alles passt.
 */
import {
	fitsFps,
	fitsResolution,
	MAX_FPS,
	MAX_LONG_SIDE,
	MAX_SHORT_SIDE
} from '#lib/video/limits.ts';
import type { Mp4Info } from './mp4.ts';

export function videoProblem(info: Mp4Info): string | null {
	if (!info.video) return 'Die Datei enthält keine Videospur.';
	if (info.video.codec !== 'avc1' && info.video.codec !== 'avc3')
		return 'Das Video muss im Format H.264 (MP4) vorliegen.';
	if (!fitsResolution(info.video.width, info.video.height))
		return `Das Video ist zu groß (${info.video.width}×${info.video.height}). Erlaubt sind höchstens ${MAX_LONG_SIDE}×${MAX_SHORT_SIDE} (Full HD).`;
	if (info.video.fps !== null && !fitsFps(info.video.fps))
		return `Das Video hat zu viele Bilder pro Sekunde (${Math.round(info.video.fps)}). Erlaubt sind höchstens ${MAX_FPS}.`;
	if (info.audio && info.audio.codec !== 'mp4a') return 'Der Ton muss im Format AAC vorliegen.';
	return null;
}
