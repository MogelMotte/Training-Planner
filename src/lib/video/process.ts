/**
 * Videoverarbeitung im Browser – der Server rechnet nie Videos um.
 *
 * 1. Analyse (Container, Codec, Auflösung, Bildrate) mit Mediabunny – funktioniert überall.
 * 2. Passt das Video schon (MP4, H.264, AAC, ≤ 1080p, ≤ 60 FPS, ≤ 200 MB), wird es unverändert hochgeladen.
 * 3. Sonst Herunterrechnen auf max. 1080p / 60 FPS als MP4 (H.264 + AAC):
 *    - bevorzugt mit WebCodecs (Mediabunny), schnell und hardwarebeschleunigt,
 *    - als Fallback mit ffmpeg.wasm (langsamer, wird nur bei Bedarf geladen).
 * 4. Vorschaubild (JPEG) aus dem fertigen Video.
 */
import {
	ALL_FORMATS,
	BlobSource,
	BufferTarget,
	CanvasSink,
	canEncodeAudio,
	canEncodeVideo,
	Conversion,
	Input,
	MP4,
	Mp4OutputFormat,
	Output,
	QUALITY_HIGH,
	QUALITY_MEDIUM
} from 'mediabunny';
import { fitsFps, fitsResolution, MAX_FPS, MAX_VIDEO_BYTES, targetSize } from './limits.ts';

export type Stage = 'analyse' | 'optimize' | 'thumbnail';

export interface VideoInfo {
	isMp4: boolean;
	videoCodec: string | null;
	audioCodec: string | null;
	width: number;
	height: number;
	fps: number;
	durationSec: number;
}

export interface PreparedVideo {
	blob: Blob;
	thumbnail: Blob | null;
	width: number;
	height: number;
	fps: number;
	durationMs: number;
	transcoded: boolean;
}

export class VideoError extends Error {}

/** Ausschnitt in Sekunden (bezogen auf das Originalvideo). */
export interface Trim {
	start: number;
	end: number;
}

export async function analyse(file: Blob): Promise<VideoInfo> {
	const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
	try {
		const track = await input.getPrimaryVideoTrack();
		if (!track) throw new VideoError('In dieser Datei wurde keine Videospur gefunden.');
		const audio = await input.getPrimaryAudioTrack();
		const stats = await track.computePacketStats(240);
		return {
			isMp4: (await input.getFormat()) === MP4,
			videoCodec: track.codec,
			audioCodec: audio?.codec ?? null,
			width: track.displayWidth,
			height: track.displayHeight,
			fps: stats.averagePacketRate,
			durationSec: await input.computeDuration()
		};
	} catch (err) {
		if (err instanceof VideoError) throw err;
		throw new VideoError('Diese Datei kann nicht gelesen werden. Ist es ein Video?');
	} finally {
		input.dispose();
	}
}

/** Muss das Video umgerechnet werden? */
export function needsTranscode(info: VideoInfo, size: number) {
	return !(
		info.isMp4 &&
		info.videoCodec === 'avc' &&
		(info.audioCodec === null || info.audioCodec === 'aac') &&
		fitsResolution(info.width, info.height) &&
		fitsFps(info.fps) &&
		size <= MAX_VIDEO_BYTES
	);
}

let aacRegistered = false;
async function ensureAac() {
	if (aacRegistered || (await canEncodeAudio('aac'))) return;
	const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
	registerAacEncoder();
	aacRegistered = true;
}

async function webCodecsAvailable() {
	return typeof VideoEncoder !== 'undefined' && (await canEncodeVideo('avc'));
}

async function transcodeWithWebCodecs(
	file: Blob,
	info: VideoInfo,
	quality: typeof QUALITY_HIGH,
	onProgress: (p: number) => void,
	signal: AbortSignal,
	trim: Trim | null
) {
	await ensureAac();
	const size = targetSize(info.width, info.height);
	const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
	const output = new Output({
		format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
		target: new BufferTarget()
	});
	try {
		const conversion = await Conversion.init({
			input,
			output,
			tracks: 'primary',
			video: {
				codec: 'avc',
				quality,
				...(size.scaled ? { width: size.width, height: size.height, fit: 'contain' as const } : {}),
				...(fitsFps(info.fps) ? {} : { frameRate: MAX_FPS })
			},
			audio: { codec: 'aac' },
			...(trim ? { trim } : {}),
			showWarnings: false
		});
		if (!conversion.isValid) throw new VideoError('Dieses Video kann der Browser nicht umwandeln.');
		conversion.onProgress = (p) => onProgress(p);
		const abort = () => void conversion.cancel();
		signal.addEventListener('abort', abort);
		try {
			await conversion.execute();
		} finally {
			signal.removeEventListener('abort', abort);
		}
		const buffer = output.target.buffer;
		if (!buffer) throw new VideoError('Die Umwandlung ist fehlgeschlagen.');
		return new Blob([buffer], { type: 'video/mp4' });
	} finally {
		input.dispose();
	}
}

/** Fallback ohne WebCodecs: ffmpeg.wasm (einmalig ca. 30 MB, wird nur bei Bedarf geladen). */
async function transcodeWithFfmpeg(
	file: Blob,
	info: VideoInfo,
	crf: number,
	onProgress: (p: number) => void,
	signal: AbortSignal,
	trim: Trim | null
) {
	const [{ FFmpeg }, { fetchFile, toBlobURL }] = await Promise.all([
		import('@ffmpeg/ffmpeg'),
		import('@ffmpeg/util')
	]);
	const ffmpeg = new FFmpeg();
	const base = 'https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/esm';
	await ffmpeg.load({
		coreURL: await toBlobURL(`${base}/ffmpeg-core.js`, 'text/javascript'),
		wasmURL: await toBlobURL(`${base}/ffmpeg-core.wasm`, 'application/wasm')
	});
	const abort = () => ffmpeg.terminate();
	signal.addEventListener('abort', abort);
	ffmpeg.on('progress', ({ progress }) => onProgress(Math.min(1, Math.max(0, progress))));
	try {
		await ffmpeg.writeFile('in', await fetchFile(file));
		const size = targetSize(info.width, info.height);
		const filters = [
			...(size.scaled ? [`scale=${size.width}:${size.height}`] : []),
			...(fitsFps(info.fps) ? [] : [`fps=${MAX_FPS}`])
		];
		await ffmpeg.exec([
			...(trim ? ['-ss', trim.start.toFixed(3)] : []),
			'-i',
			'in',
			...(trim ? ['-t', (trim.end - trim.start).toFixed(3)] : []),
			...(filters.length ? ['-vf', filters.join(',')] : []),
			'-c:v',
			'libx264',
			'-preset',
			'veryfast',
			'-crf',
			String(crf),
			'-pix_fmt',
			'yuv420p',
			'-c:a',
			'aac',
			'-b:a',
			'128k',
			'-movflags',
			'+faststart',
			'out.mp4'
		]);
		const data = await ffmpeg.readFile('out.mp4');
		if (typeof data === 'string') throw new VideoError('Die Umwandlung ist fehlgeschlagen.');
		return new Blob([data.slice().buffer], { type: 'video/mp4' });
	} finally {
		signal.removeEventListener('abort', abort);
		ffmpeg.terminate();
	}
}

/** Vorschaubild: Bild nach ca. 0,5 s, längere Seite 640 px, JPEG. */
export async function makeThumbnail(video: Blob): Promise<Blob | null> {
	try {
		const input = new Input({ source: new BlobSource(video), formats: ALL_FORMATS });
		try {
			const track = await input.getPrimaryVideoTrack();
			if (track && (await track.canDecode())) {
				const landscape = track.displayWidth >= track.displayHeight;
				const sink = new CanvasSink(track, {
					...(landscape ? { width: 640 } : { height: 640 }),
					fit: 'contain'
				});
				const start = await track.getFirstTimestamp();
				const frame = await sink.getCanvas(
					start + Math.min(0.5, (await track.computeDuration()) / 2)
				);
				if (frame) return await canvasToJpeg(frame.canvas);
			}
		} finally {
			input.dispose();
		}
	} catch {
		// weiter mit dem Fallback
	}
	return thumbnailWithVideoElement(video);
}

async function canvasToJpeg(canvas: HTMLCanvasElement | OffscreenCanvas): Promise<Blob | null> {
	if ('convertToBlob' in canvas) return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.8 });
	return new Promise((resolve) => canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.8));
}

function thumbnailWithVideoElement(video: Blob): Promise<Blob | null> {
	return new Promise((resolve) => {
		const url = URL.createObjectURL(video);
		const el = document.createElement('video');
		el.muted = true;
		el.playsInline = true;
		el.preload = 'auto';
		const done = (b: Blob | null) => {
			URL.revokeObjectURL(url);
			resolve(b);
		};
		const timer = setTimeout(() => done(null), 8000);
		el.onloadeddata = () => {
			el.currentTime = Math.min(0.5, (el.duration || 1) / 2);
		};
		el.onseeked = () => {
			clearTimeout(timer);
			const scale = 640 / Math.max(el.videoWidth, el.videoHeight);
			const canvas = document.createElement('canvas');
			canvas.width = Math.round(el.videoWidth * scale);
			canvas.height = Math.round(el.videoHeight * scale);
			canvas.getContext('2d')?.drawImage(el, 0, 0, canvas.width, canvas.height);
			canvas.toBlob((b) => done(b), 'image/jpeg', 0.8);
		};
		el.onerror = () => done(null);
		el.src = url;
	});
}

/**
 * Bereitet ein Video für den Upload vor. `onProgress(stage, 0..1)` meldet den Fortschritt.
 */
export async function prepareVideo(
	file: File,
	onProgress: (stage: Stage, progress: number) => void,
	signal: AbortSignal,
	trim: Trim | null = null
): Promise<PreparedVideo> {
	onProgress('analyse', 0);
	const info = await analyse(file);
	let blob: Blob = file;
	let transcoded = false;

	// Zuschneiden nur, wenn wirklich etwas weggeschnitten wird
	const cut =
		trim && (trim.start > 0.05 || trim.end < info.durationSec - 0.05)
			? { start: Math.max(0, trim.start), end: Math.min(info.durationSec, trim.end) }
			: null;

	if (cut || needsTranscode(info, file.size)) {
		transcoded = true;
		onProgress('optimize', 0);
		const report = (p: number) => onProgress('optimize', p);
		const useWebCodecs = await webCodecsAvailable();
		blob = useWebCodecs
			? await transcodeWithWebCodecs(file, info, QUALITY_HIGH, report, signal, cut)
			: await transcodeWithFfmpeg(file, info, 23, report, signal, cut);
		// Noch zu groß (sehr langes Video)? Zweiter Versuch mit geringerer Qualität.
		if (blob.size > MAX_VIDEO_BYTES) {
			onProgress('optimize', 0);
			blob = useWebCodecs
				? await transcodeWithWebCodecs(file, info, QUALITY_MEDIUM, report, signal, cut)
				: await transcodeWithFfmpeg(file, info, 28, report, signal, cut);
		}
	}
	if (signal.aborted) throw new VideoError('Abgebrochen.');
	if (blob.size > MAX_VIDEO_BYTES)
		throw new VideoError(
			'Das Video ist auch nach dem Optimieren größer als 200 MB. Bitte schneide es kürzer zu.'
		);

	// Endgültige Werte aus dem fertigen Video lesen
	const out = transcoded ? await analyse(blob) : info;
	if (!fitsResolution(out.width, out.height) || !fitsFps(out.fps))
		throw new VideoError('Das Video konnte nicht auf Full HD / 60 FPS gebracht werden.');

	onProgress('thumbnail', 0);
	const thumbnail = await makeThumbnail(blob);
	return {
		blob,
		thumbnail,
		width: out.width,
		height: out.height,
		fps: Math.round(out.fps * 100) / 100,
		durationMs: Math.round(out.durationSec * 1000),
		transcoded
	};
}

/**
 * Kleine Vorschaubilder über die ganze Länge (für die Zuschneide-Leiste).
 * Liefert eine leere Liste, wenn der Browser das Video nicht dekodieren kann.
 */
export async function filmstrip(file: Blob, count: number, height = 96): Promise<string[]> {
	const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
	try {
		const track = await input.getPrimaryVideoTrack();
		if (!track || !(await track.canDecode())) return [];
		const start = await track.getFirstTimestamp();
		const duration = await track.computeDuration();
		const sink = new CanvasSink(track, {
			height,
			fit: 'cover',
			width: Math.round((height * 9) / 16)
		});
		const times = Array.from(
			{ length: count },
			(_, i) => start + ((duration - start) * (i + 0.5)) / count
		);
		const urls: string[] = [];
		for await (const frame of sink.canvasesAtTimestamps(times)) {
			if (!frame) continue;
			const blob = await canvasToJpeg(frame.canvas);
			if (blob) urls.push(URL.createObjectURL(blob));
		}
		return urls;
	} catch {
		return [];
	} finally {
		input.dispose();
	}
}
