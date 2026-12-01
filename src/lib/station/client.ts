/**
 * Kamera-Station im Browser: Geräte-Identität, API-Aufrufe und Upload der Warteschlange.
 */
import { VideoError, prepareVideo } from '#lib/video/process.ts';
import { backoff, deleteItem, getItem, putItem, type QueueItem } from './queue.ts';

// ---------------------------------------------------------------------------------------
// Identität (nur auf diesem Gerät gespeichert; der Server kennt nur einen Hash des Schlüssels)
// ---------------------------------------------------------------------------------------

const IDENTITY_KEY = 'kamera-station-identitaet';

export interface StationIdentity {
	id: string;
	secret: string;
}

export function loadIdentity(): StationIdentity | null {
	try {
		const raw = localStorage.getItem(IDENTITY_KEY);
		const v = raw ? (JSON.parse(raw) as Partial<StationIdentity>) : null;
		return v?.id && v.secret ? { id: v.id, secret: v.secret } : null;
	} catch {
		return null;
	}
}

export async function registerIdentity(): Promise<StationIdentity> {
	const res = await fetch('/api/station/registrieren', { method: 'POST' });
	if (!res.ok) throw new StationApiError(await messageOf(res), res.status);
	const id: StationIdentity = await res.json();
	try {
		localStorage.setItem(IDENTITY_KEY, JSON.stringify(id));
	} catch {
		// privater Modus – dann eben nur für diese Sitzung
	}
	return id;
}

export function forgetIdentity() {
	try {
		localStorage.removeItem(IDENTITY_KEY);
	} catch {
		// egal
	}
}

// ---------------------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------------------

export class StationApiError extends Error {
	constructor(
		message: string,
		/** 0 = keine Verbindung */
		public readonly status: number
	) {
		super(message);
	}
	/** Später nochmal versuchen lohnt sich (Netz, Server ausgelastet) */
	get retryable() {
		return this.status === 0 || this.status === 429 || this.status >= 500;
	}
}

async function messageOf(res: Response) {
	const body = (await res.json().catch(() => null)) as { message?: unknown } | null;
	return typeof body?.message === 'string' ? body.message : `Fehler ${res.status}`;
}

export async function stationCall<T>(
	identity: StationIdentity,
	path: string,
	init: {
		method?: string;
		json?: unknown;
		body?: BodyInit;
		contentType?: string;
		signal?: AbortSignal;
	} = {}
): Promise<T> {
	const headers: Record<string, string> = { 'x-station': `${identity.id}:${identity.secret}` };
	let body = init.body;
	if (init.json !== undefined) {
		headers['content-type'] = 'application/json';
		body = JSON.stringify(init.json);
	} else if (init.contentType) headers['content-type'] = init.contentType;
	let res: Response;
	try {
		res = await fetch(path, { method: init.method ?? 'POST', headers, body, signal: init.signal });
	} catch {
		throw new StationApiError('Keine Internetverbindung.', 0);
	}
	if (!res.ok) throw new StationApiError(await messageOf(res), res.status);
	const data: T = await res.json();
	return data;
}

export interface StationStatus {
	participants: { athletes: number; groups: number };
	armed: boolean;
	timingConflict: boolean;
	joinToken: string;
	joinExpiresAt: number;
	serverTime: number;
}

// ---------------------------------------------------------------------------------------
// Upload einer Aufnahme aus der Warteschlange
// ---------------------------------------------------------------------------------------

export type UploadPhase = 'vorbereiten' | 'hochladen';

/**
 * Lädt eine Aufnahme hoch. Ergebnis wird in der Warteschlange vermerkt:
 * fertig → gelöscht; verworfen → Hinweis; Fehler → erneuter Versuch später bzw. Entscheidung nötig.
 */
export async function processItem(
	identity: StationIdentity,
	id: string,
	onProgress: (phase: UploadPhase, p: number) => void,
	signal: AbortSignal
) {
	let item = await getItem(id);
	if (!item) return;
	item = { ...item, state: 'laedt', attempts: item.attempts + 1 };
	await putItem(item);
	try {
		// 1) Als MP4 vorbereiten (MediaRecorder liefert je nach Gerät WebM) – einmal, dann merken
		if (!item.prepared) {
			const file = new File(
				[item.data],
				`${item.id}.${item.mimeType.includes('mp4') ? 'mp4' : 'webm'}`,
				{
					type: item.mimeType
				}
			);
			const prepared = await prepareVideo(file, (_s, p) => onProgress('vorbereiten', p), signal);
			item = {
				...item,
				data: await prepared.blob.arrayBuffer(),
				mimeType: 'video/mp4',
				prepared: true,
				width: prepared.width,
				height: prepared.height,
				fps: prepared.fps,
				thumbnail: prepared.thumbnail ? await prepared.thumbnail.arrayBuffer() : null
			};
			await putItem(item);
		}

		// 2) Upload anlegen (wiederholbar)
		const r = item.recording;
		const init = await stationCall<{
			done: boolean;
			discarded?: boolean;
			reason?: string;
			partSize?: number;
		}>(identity, '/api/station/aufnahmen', {
			json: {
				id: r.id,
				startedAt: r.startedAt,
				mode: r.mode,
				endReason: r.endReason,
				raceState: r.raceState,
				lanes: r.lanes.map((l) => ({
					lane: l.lane,
					state: l.state,
					status: l.status,
					timeMs: l.timeMs,
					reactionMs: l.reactionMs,
					note: l.note,
					uncertain: l.uncertain
				})),
				sizeBytes: item.data.byteLength,
				width: item.width,
				height: item.height,
				fps: item.fps
			},
			signal
		});
		if (init.discarded) {
			await putItem({
				...item,
				data: new ArrayBuffer(0),
				thumbnail: null,
				state: 'verworfen',
				error: init.reason ?? 'Vom Server verworfen.'
			});
			return;
		}
		if (!init.done) {
			const base = `/api/station/aufnahmen/${r.id}`;
			if (item.thumbnail)
				await stationCall(identity, `${base}/vorschau`, {
					method: 'PUT',
					body: item.thumbnail,
					contentType: 'image/jpeg',
					signal
				});
			const total = item.data.byteLength;
			const size = init.partSize!;
			for (let n = 1, sent = 0; sent < total; n++) {
				const chunk = item.data.slice(sent, Math.min(total, sent + size));
				await stationCall(identity, `${base}/teil/${n}`, {
					method: 'PUT',
					body: chunk,
					contentType: 'application/octet-stream',
					signal
				});
				sent += chunk.byteLength;
				onProgress('hochladen', sent / total);
			}
			await stationCall(identity, `${base}/fertig`, { signal });
		}
		await deleteItem(item.id);
	} catch (err) {
		// Netzwerk/Server: automatisch später nochmal. Umwandlung: 3 Versuche. Sonst: Entscheidung nötig.
		const retryable =
			err instanceof StationApiError
				? err.retryable
				: !(err instanceof VideoError) || item.attempts < 3;
		const aborted = signal.aborted;
		await putItem({
			...item,
			state: retryable || aborted ? 'wartet' : 'fehler',
			nextAttemptAt: Date.now() + (aborted ? 0 : backoff(item.attempts)),
			error: aborted ? null : err instanceof Error ? err.message : String(err)
		});
		if (!aborted) throw err;
	}
}

/** Neue Aufnahme in die Warteschlange legen */
export async function enqueue(
	recording: QueueItem['recording'],
	blob: Blob,
	meta: { width: number; height: number; fps: number }
) {
	await putItem({
		id: recording.id,
		recording,
		data: await blob.arrayBuffer(),
		mimeType: blob.type || 'video/webm',
		prepared: false,
		...meta,
		thumbnail: null,
		state: 'wartet',
		attempts: 0,
		nextAttemptAt: 0,
		error: null,
		createdAt: Date.now()
	});
}
