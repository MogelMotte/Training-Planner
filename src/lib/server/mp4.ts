/**
 * Liest nur die Kopf-Informationen (Boxen) einer MP4-Datei – ohne das Video zu dekodieren.
 * Es werden nur wenige kleine Bereiche der Datei gelesen (Box-Köpfe + die „moov“-Box).
 */

export interface Mp4Info {
	brand: string;
	durationMs: number | null;
	video: { codec: string; width: number; height: number; fps: number | null } | null;
	audio: { codec: string } | null;
}

export type RangeReader = (offset: number, length: number) => Promise<Uint8Array>;

const MAX_MOOV_BYTES = 16 * 1024 * 1024;
const MAX_TOP_LEVEL_BOXES = 64;

const text = (b: Uint8Array, at: number) =>
	String.fromCharCode(b[at], b[at + 1], b[at + 2], b[at + 3]);

class View {
	private dv: DataView;
	constructor(public bytes: Uint8Array) {
		this.dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	}
	u8 = (o: number) => this.dv.getUint8(o);
	u16 = (o: number) => this.dv.getUint16(o);
	u32 = (o: number) => this.dv.getUint32(o);
	u64 = (o: number) => this.dv.getUint32(o) * 2 ** 32 + this.dv.getUint32(o + 4);
	get length() {
		return this.bytes.byteLength;
	}
}

interface Box {
	type: string;
	start: number; // Beginn des Inhalts (nach dem Kopf)
	end: number;
}

function* children(v: View, start: number, end: number): Generator<Box> {
	let o = start;
	while (o + 8 <= end) {
		let size = v.u32(o);
		const type = text(v.bytes, o + 4);
		let header = 8;
		if (size === 1) {
			size = v.u64(o + 8);
			header = 16;
		} else if (size === 0) size = end - o;
		if (size < header || o + size > end) return;
		yield { type, start: o + header, end: o + size };
		o += size;
	}
}

const find = (v: View, parent: Box, type: string) => {
	for (const b of children(v, parent.start, parent.end)) if (b.type === type) return b;
	return null;
};

function parseTrak(v: View, trak: Box) {
	const mdia = find(v, trak, 'mdia');
	const tkhd = find(v, trak, 'tkhd');
	if (!mdia || !tkhd) return null;
	const hdlr = find(v, mdia, 'hdlr');
	const handler = hdlr ? text(v.bytes, hdlr.start + 8) : '';

	// Breite/Höhe stehen als 16.16-Festkommazahlen am Ende von tkhd
	const codedWidth = Math.round(v.u32(tkhd.end - 8) / 65536);
	const codedHeight = Math.round(v.u32(tkhd.end - 4) / 65536);
	// Handyvideos sind oft quer gespeichert und per Drehmatrix hochkant (90°/270°):
	// dann Breite und Höhe tauschen, damit die angezeigte Ausrichtung gespeichert wird.
	const a = v.u32(tkhd.end - 44) | 0;
	const b = v.u32(tkhd.end - 40) | 0;
	const rotated = a === 0 && b !== 0;
	const width = rotated ? codedHeight : codedWidth;
	const height = rotated ? codedWidth : codedHeight;

	let timescale = 0;
	let duration = 0;
	const mdhd = find(v, mdia, 'mdhd');
	if (mdhd) {
		const version = v.u8(mdhd.start);
		if (version === 1) {
			timescale = v.u32(mdhd.start + 20);
			duration = v.u64(mdhd.start + 24);
		} else {
			timescale = v.u32(mdhd.start + 12);
			duration = v.u32(mdhd.start + 16);
		}
	}

	const minf = find(v, mdia, 'minf');
	const stbl = minf ? find(v, minf, 'stbl') : null;
	let codec = '';
	let samples = 0;
	if (stbl) {
		const stsd = find(v, stbl, 'stsd');
		if (stsd && stsd.end - stsd.start >= 16) codec = text(v.bytes, stsd.start + 12);
		const stts = find(v, stbl, 'stts');
		if (stts) {
			const count = v.u32(stts.start + 4);
			for (let i = 0; i < count && stts.start + 8 + i * 8 + 4 <= stts.end; i++)
				samples += v.u32(stts.start + 8 + i * 8);
		}
	}
	const seconds = timescale ? duration / timescale : 0;
	return {
		handler,
		codec,
		width,
		height,
		fps: seconds > 0 && samples > 0 ? samples / seconds : null,
		durationMs: seconds > 0 ? Math.round(seconds * 1000) : null
	};
}

/** Wirft einen Fehler mit deutscher Meldung, wenn die Datei kein gültiges MP4 ist. */
export async function readMp4Info(read: RangeReader, fileSize: number): Promise<Mp4Info> {
	let offset = 0;
	let brand = '';
	let moov: Uint8Array | null = null;

	for (let i = 0; i < MAX_TOP_LEVEL_BOXES && offset + 8 <= fileSize; i++) {
		const head = new View(await read(offset, Math.min(16, fileSize - offset)));
		let size = head.u32(0);
		const type = text(head.bytes, 4);
		let header = 8;
		if (size === 1) {
			if (head.length < 16) break;
			size = head.u64(8);
			header = 16;
		} else if (size === 0) size = fileSize - offset;
		if (size < header) throw new Error('Die Datei ist kein gültiges MP4-Video.');

		if (i === 0) {
			if (type !== 'ftyp') throw new Error('Die Datei ist kein MP4-Video.');
			const ftyp = await read(offset + header, Math.min(4, size - header));
			brand = text(ftyp, 0);
		}
		if (type === 'moov') {
			if (size > MAX_MOOV_BYTES) throw new Error('Die Video-Kopfdaten sind ungewöhnlich groß.');
			moov = await read(offset + header, size - header);
			break;
		}
		offset += size;
	}
	if (!moov) throw new Error('Die Datei ist kein vollständiges MP4-Video.');

	const v = new View(moov);
	const root: Box = { type: 'moov', start: 0, end: v.length };
	let durationMs: number | null = null;
	const mvhd = find(v, root, 'mvhd');
	if (mvhd) {
		const version = v.u8(mvhd.start);
		const timescale = v.u32(mvhd.start + (version === 1 ? 20 : 12));
		const duration = version === 1 ? v.u64(mvhd.start + 24) : v.u32(mvhd.start + 16);
		if (timescale) durationMs = Math.round((duration / timescale) * 1000);
	}

	let video: Mp4Info['video'] = null;
	let audio: Mp4Info['audio'] = null;
	for (const b of children(v, root.start, root.end)) {
		if (b.type !== 'trak') continue;
		const t = parseTrak(v, b);
		if (!t) continue;
		if (t.handler === 'vide' && !video)
			video = { codec: t.codec, width: t.width, height: t.height, fps: t.fps };
		if (t.handler === 'soun' && !audio) audio = { codec: t.codec };
	}
	return { brand, durationMs, video, audio };
}

/** Lesehilfe für ein Byte-Array (für Tests). */
export const arrayReader =
	(bytes: Uint8Array): RangeReader =>
	(offset, length) =>
		Promise.resolve(bytes.subarray(offset, offset + length));
