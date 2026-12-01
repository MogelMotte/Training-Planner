/**
 * Vorbereitete Analyse-Bilder pro Video – einmal berechnet, dann sofort da:
 *
 * 1. Im Arbeitsspeicher (solange die App offen ist, die letzten paar Videos)
 * 2. Dauerhaft auf dem Gerät (IndexedDB) – auch nach einem Neustart der App
 * 3. Sonst: Video laden und Bilder berechnen (läuft im Hintergrund weiter,
 *    auch wenn man die Analyse zwischendurch verlässt)
 *
 * Videos ändern sich nach dem Hochladen nie, deshalb reicht die Video-ID als Schlüssel.
 * Es bleiben höchstens MAX_VIDEOS bzw. MAX_BYTES gespeichert; die am längsten nicht
 * benutzten fliegen zuerst raus.
 */
import { decodeFrames, type Frame, type FrameSet } from './frames.ts';

const DB_NAME = 'speedplanner-analyse';
const STORE = 'videos';
const MAX_VIDEOS = 20;
const MAX_BYTES = 600 * 1024 * 1024;
const MEMORY_VIDEOS = 3;

interface Stored extends FrameSet {
	id: string;
	bytes: number;
	lastUsed: number;
}

export type Phase = 'download' | 'decode';
type Listener = (phase: Phase, progress: number, frames: Frame[]) => void;

interface Job {
	promise: Promise<FrameSet | null>;
	listeners: Set<Listener>;
	phase: Phase;
	progress: number;
	frames: Frame[];
}

const memory = new Map<string, FrameSet>();
const jobs = new Map<string, Job>();

// ---------------------------------------------------------------------------------------
// IndexedDB (kleine Helfer, Fehler werden geschluckt – dann wird eben neu berechnet)
// ---------------------------------------------------------------------------------------
let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
	if (typeof indexedDB === 'undefined') return Promise.resolve(null);
	dbPromise ??= new Promise((resolve) => {
		try {
			const req = indexedDB.open(DB_NAME, 1);
			req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: 'id' });
			req.onsuccess = () => resolve(req.result);
			req.onerror = () => resolve(null);
			req.onblocked = () => resolve(null);
		} catch {
			resolve(null);
		}
	});
	return dbPromise;
}

function request<T>(req: IDBRequest<T>): Promise<T> {
	return new Promise((resolve, reject) => {
		req.onsuccess = () => resolve(req.result);
		req.onerror = () => reject(req.error ?? new Error('IndexedDB'));
	});
}

async function loadStored(id: string): Promise<FrameSet | null> {
	try {
		const db = await openDb();
		if (!db) return null;
		const tx = db.transaction(STORE, 'readwrite');
		const store = tx.objectStore(STORE);
		const row = (await request(store.get(id))) as Stored | undefined;
		if (!row?.frames?.length) return null;
		store.put({ ...row, lastUsed: Date.now() });
		return { frames: row.frames, width: row.width, height: row.height, duration: row.duration };
	} catch {
		return null;
	}
}

async function save(id: string, set: FrameSet) {
	try {
		const db = await openDb();
		if (!db) return;
		// Dauerhaften Speicher anfragen (sonst darf der Browser bei Platzmangel löschen)
		void navigator.storage?.persist?.().catch(() => false);
		const bytes = set.frames.reduce((sum, f) => sum + f.jpeg.size, 0);
		const tx = db.transaction(STORE, 'readwrite');
		const store = tx.objectStore(STORE);
		const all = (await request(store.getAll())) as Stored[];
		// Platz schaffen: am längsten unbenutzte zuerst
		const others = all.filter((r) => r.id !== id).sort((a, b) => a.lastUsed - b.lastUsed);
		let total = others.reduce((sum, r) => sum + (r.bytes || 0), 0) + bytes;
		let count = others.length + 1;
		for (const old of others) {
			if (count <= MAX_VIDEOS && total <= MAX_BYTES) break;
			store.delete(old.id);
			total -= old.bytes || 0;
			count--;
		}
		if (bytes <= MAX_BYTES) store.put({ id, ...set, bytes, lastUsed: Date.now() } satisfies Stored);
	} catch {
		// Speichern ist nur ein Bonus
	}
}

function remember(id: string, set: FrameSet) {
	memory.delete(id);
	memory.set(id, set);
	while (memory.size > MEMORY_VIDEOS) memory.delete(memory.keys().next().value as string);
}

// ---------------------------------------------------------------------------------------
// Laden / Berechnen
// ---------------------------------------------------------------------------------------
async function download(url: string, onProgress: (p: number) => void): Promise<Blob> {
	const res = await fetch(url);
	if (!res.ok || !res.body) throw new Error('Video konnte nicht geladen werden.');
	const total = Number(res.headers.get('content-length')) || 0;
	const reader = res.body.getReader();
	const chunks: BlobPart[] = [];
	let received = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) break;
		chunks.push(value);
		received += value.byteLength;
		if (total) onProgress(received / total);
	}
	return new Blob(chunks, { type: 'video/mp4' });
}

function startJob(id: string, url: string): Job {
	const job: Job = {
		listeners: new Set(),
		phase: 'download',
		progress: 0,
		frames: [],
		promise: Promise.resolve(null)
	};
	const emit = () => {
		for (const l of job.listeners) l(job.phase, job.progress, job.frames);
	};
	job.promise = (async () => {
		try {
			const stored = await loadStored(id);
			if (stored) {
				remember(id, stored);
				return stored;
			}
			const blob = await download(url, (p) => {
				job.progress = p;
				emit();
			});
			job.phase = 'decode';
			job.progress = 0;
			emit();
			const set = await decodeFrames(
				blob,
				(p, frames) => {
					job.progress = p;
					job.frames = frames;
					emit();
				},
				new AbortController().signal
			);
			if (!set?.frames.length) return null;
			remember(id, set);
			void save(id, set);
			return set;
		} catch {
			return null;
		} finally {
			jobs.delete(id);
		}
	})();
	jobs.set(id, job);
	return job;
}

/** Sofort verfügbare Bilder (Arbeitsspeicher), sonst null. */
export function framesInMemory(id: string): FrameSet | null {
	const set = memory.get(id);
	if (set) remember(id, set);
	return set ?? null;
}

/**
 * Liefert die Analyse-Bilder eines Videos. `onProgress` meldet unterwegs den Stand
 * und die schon fertigen Bilder (zum sofortigen Benutzen). Gibt eine Abmelde-Funktion
 * zurück; die Berechnung selbst läuft weiter, damit sie beim nächsten Öffnen fertig ist.
 */
export function getFrames(
	id: string,
	url: string,
	onProgress?: Listener
): { promise: Promise<FrameSet | null>; unsubscribe: () => void } {
	const ready = memory.get(id);
	if (ready) {
		remember(id, ready);
		return { promise: Promise.resolve(ready), unsubscribe: () => {} };
	}
	const job = jobs.get(id) ?? startJob(id, url);
	if (onProgress) {
		job.listeners.add(onProgress);
		onProgress(job.phase, job.progress, job.frames);
	}
	return {
		promise: job.promise,
		unsubscribe: () => {
			if (onProgress) job.listeners.delete(onProgress);
		}
	};
}

/** Im Hintergrund vorbereiten (z. B. sobald man ein Video ansieht). */
export function prepareFrames(id: string, url: string) {
	if (memory.has(id) || jobs.has(id)) return;
	void getFrames(id, url).promise;
}
