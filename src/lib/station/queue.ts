/**
 * Lokale Warteschlange der Kamera-Station (IndexedDB): fertige Aufnahmen bleiben gespeichert,
 * bis sie hochgeladen sind – auch über Neuladen, Netzausfall und Neustart hinweg.
 * Videodaten als ArrayBuffer (Blobs sind auf manchen Geräten nach Neustart nicht mehr lesbar).
 */
import type { RaceRecording } from './race.ts';

export type QueueState =
	/** wartet auf (erneuten) Upload */
	| 'wartet'
	/** wird gerade bearbeitet */
	| 'laedt'
	/** dauerhaft abgelehnt – braucht eine Entscheidung (erneut versuchen oder löschen) */
	| 'fehler'
	/** Server hat sie verworfen (z. B. niemand verbunden) – nur noch Hinweis */
	| 'verworfen';

export interface QueueItem {
	id: string;
	recording: RaceRecording;
	/** Aufnahme (roh oder schon vorbereitet) */
	data: ArrayBuffer;
	mimeType: string;
	/** bereits als MP4 vorbereitet (nicht nochmal umwandeln) */
	prepared: boolean;
	width: number;
	height: number;
	fps: number;
	thumbnail: ArrayBuffer | null;
	state: QueueState;
	attempts: number;
	nextAttemptAt: number;
	error: string | null;
	createdAt: number;
}

const DB_NAME = 'kamera-station';
const STORE = 'queue';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb() {
	dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
		const req = indexedDB.open(DB_NAME, 1);
		req.onupgradeneeded = () => {
			if (!req.result.objectStoreNames.contains(STORE))
				req.result.createObjectStore(STORE, { keyPath: 'id' });
		};
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => {
			dbPromise = null;
			reject(req.error ?? new Error('Speicher nicht verfügbar'));
		};
	});
	return dbPromise;
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) {
	const db = await openDb();
	return new Promise<T>((resolve, reject) => {
		const t = db.transaction(STORE, mode);
		const req = fn(t.objectStore(STORE));
		t.oncomplete = () => resolve(req.result);
		t.onerror = () => reject(t.error ?? new Error('Speichern fehlgeschlagen'));
		t.onabort = () => reject(t.error ?? new Error('Speichern abgebrochen (Speicher voll?)'));
	});
}

export const putItem = (item: QueueItem) => tx('readwrite', (s) => s.put(item));
export const getItem = (id: string) =>
	tx<QueueItem | undefined>('readonly', (s) => s.get(id) as IDBRequest<QueueItem | undefined>);
export const deleteItem = (id: string) => tx('readwrite', (s) => s.delete(id));

export async function listItems(): Promise<QueueItem[]> {
	const all = await tx<QueueItem[]>('readonly', (s) => s.getAll() as IDBRequest<QueueItem[]>);
	return all.sort((a, b) => a.recording.startedAt - b.recording.startedAt);
}

/** Nur die Angaben ohne Videodaten (für die Anzeige) */
export type QueueSummary = Omit<QueueItem, 'data' | 'thumbnail'> & { bytes: number };

export async function summaries(): Promise<QueueSummary[]> {
	return (await listItems()).map(({ data, thumbnail: _t, ...rest }) => {
		void _t;
		return { ...rest, bytes: data.byteLength };
	});
}

/** Wartezeit bis zum nächsten Versuch: 5 s, 10 s, 20 s … höchstens 5 Minuten */
export const backoff = (attempts: number) =>
	Math.min(5 * 60_000, 5000 * 2 ** Math.max(0, attempts - 1));
