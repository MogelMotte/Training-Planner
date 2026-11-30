import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { arrayReader, readMp4Info } from './mp4.ts';
import { videoProblem } from './video-check.ts';

const load = (name: string) =>
	new Uint8Array(readFileSync(new URL(`./testing/fixtures/${name}`, import.meta.url)));

async function info(name: string) {
	const bytes = load(name);
	return readMp4Info(arrayReader(bytes), bytes.byteLength);
}

describe('MP4-Kopfdaten', () => {
	it('liest Auflösung, FPS, Dauer und Codecs', async () => {
		const i = await info('ok-720p60.mp4');
		expect(i.video).toMatchObject({ codec: 'avc1', width: 1280, height: 720 });
		expect(i.video!.fps).toBeCloseTo(60, 0);
		expect(i.audio).toEqual({ codec: 'mp4a' });
		expect(i.durationMs).toBeGreaterThan(900);
		expect(videoProblem(i)).toBeNull();
	});

	it('gedrehte Handyvideos werden als Hochformat erkannt', async () => {
		// quer gespeichert (320×180) mit 90°-Drehmatrix
		const i = await info('rotated-320x180.mp4');
		expect(i.video).toMatchObject({ width: 180, height: 320 });
	});

	it('Hochformat 1080×1920 ist erlaubt', async () => {
		const i = await info('portrait-1080x1920.mp4');
		expect(i.video).toMatchObject({ width: 1080, height: 1920, codec: 'avc1' });
		expect(i.audio).toBeNull();
		expect(videoProblem(i)).toBeNull();
	});

	it('findet moov auch am Dateiende', async () => {
		const i = await info('moov-end.mp4');
		expect(i.video?.width).toBe(640);
	});

	it('lehnt zu große Auflösung und zu hohe FPS ab', async () => {
		expect(videoProblem(await info('big-1440p.mp4'))).toMatch(/zu groß/);
		expect(videoProblem(await info('fps120.mp4'))).toMatch(/Bilder pro Sekunde/);
	});

	it('lehnt Nicht-MP4 ab', async () => {
		const junk = new TextEncoder().encode('kein video '.repeat(10));
		await expect(readMp4Info(arrayReader(junk), junk.byteLength)).rejects.toThrow(/MP4/);
	});
});
