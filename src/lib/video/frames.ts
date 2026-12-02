/**
 * Einzelbilder für die Videoanalyse: Das Video wird einmal komplett im Browser dekodiert,
 * jedes Bild als kleines JPEG im Speicher abgelegt. Danach kann man ohne Ruckeln
 * Bild für Bild vor- und zurückspulen (ein <video>-Element müsste bei jedem Sprung
 * ab dem letzten Schlüsselbild neu dekodieren).
 */
import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny';

export interface Frame {
	/** Zeit in Sekunden ab Videobeginn (wie video.currentTime) */
	t: number;
	jpeg: Blob;
}

export interface FrameSet {
	frames: Frame[];
	width: number;
	height: number;
	duration: number;
}

async function toJpeg(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<Blob | null> {
	if ('convertToBlob' in canvas) return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
	return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.82));
}

/**
 * Dekodiert alle Bilder. `onProgress(0..1, frames)` meldet den Stand, die bisher fertigen Bilder
 * sind sofort nutzbar. Liefert null, wenn der Browser das Video nicht selbst dekodieren kann.
 */
export async function decodeFrames(
	file: Blob,
	onProgress: (p: number, frames: Frame[]) => void,
	signal: AbortSignal
): Promise<FrameSet | null> {
	const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
	try {
		const track = await input.getPrimaryVideoTrack();
		if (!track || !(await track.canDecode())) return null;
		const first = await track.getFirstTimestamp();
		const end = await track.computeDuration();
		const duration = Math.max(0.001, end - first);
		const stats = await track.computePacketStats(120);
		const estimated = duration * (stats.averagePacketRate || 60);
		// Speicher im Rahmen halten: lange Videos etwas kleiner. Kurze Videos (z. B. ein Lauf von
		// der Kamera-Station) in hoher Auflösung, damit man in der Analyse hineinzoomen kann.
		const maxSide = estimated > 1500 ? 960 : estimated > 900 ? 1280 : 1440;
		const w = track.displayWidth;
		const h = track.displayHeight;
		const scale = Math.min(1, maxSide / Math.max(w, h));
		const width = Math.max(2, Math.round((w * scale) / 2) * 2);
		const height = Math.max(2, Math.round((h * scale) / 2) * 2);
		const sink = new CanvasSink(track, { width, height, fit: 'fill' });

		// Mehrere Bilder gleichzeitig als JPEG speichern (das Kodieren ist der langsame Teil).
		// Veröffentlicht werden nur lückenlose Bilder von vorne, damit sie sofort nutzbar sind.
		const frames: Frame[] = [];
		/** undefined = noch in Arbeit, null = erledigt/fehlgeschlagen */
		const slots: (Frame | null | undefined)[] = [];
		const inFlight = new Set<Promise<void>>();
		// Große Videos (z. B. 4K) brauchen pro Bild viel Speicher – dann weniger gleichzeitig,
		// sonst bricht Safari auf dem iPhone die Seite ab („A problem repeatedly occurred“)
		const PARALLEL = w * h > 2_400_000 ? 1 : 3;
		let n = 0;
		let lastReport = 0;
		let published = 0;
		const publish = () => {
			while (slots[published] !== undefined) {
				const f = slots[published];
				if (f) frames.push(f);
				slots[published] = null; // Speicher freigeben
				published++;
			}
		};
		for await (const wrapped of sink.canvases()) {
			if (signal.aborted) return null;
			const index = n++;
			const t = Math.max(0, wrapped.timestamp - first);
			const job: Promise<void> = toJpeg(wrapped.canvas)
				.then((jpeg) => {
					slots[index] = jpeg ? { t, jpeg } : null;
				})
				.catch(() => {
					slots[index] = null;
				})
				.finally(() => inFlight.delete(job));
			inFlight.add(job);
			if (inFlight.size >= PARALLEL) await Promise.race(inFlight);
			publish();
			const now = performance.now();
			if (now - lastReport > 120) {
				lastReport = now;
				onProgress(Math.min(0.99, t / duration), frames);
			}
		}
		await Promise.all(inFlight);
		publish();
		frames.sort((a, b) => a.t - b.t);
		onProgress(1, frames);
		return { frames, width, height, duration };
	} catch {
		return null;
	} finally {
		input.dispose();
	}
}
