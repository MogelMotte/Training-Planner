/**
 * Upload eines vorbereiteten Videos in Teilen (je 20 MB) über die eigene API nach R2.
 */
import type { PreparedVideo } from './process.ts';
import { VideoError } from './process.ts';

async function call<T>(url: string, init: RequestInit): Promise<T> {
	let res: Response;
	try {
		res = await fetch(url, init);
	} catch {
		throw new VideoError('Keine Verbindung. Bitte prüf dein Internet und versuch es nochmal.');
	}
	const body: unknown = await res.json().catch(() => ({}));
	if (!res.ok) {
		const message =
			body && typeof body === 'object' && 'message' in body && typeof body.message === 'string'
				? body.message
				: `Fehler beim Hochladen (${res.status}).`;
		throw new VideoError(message);
	}
	return body as T;
}

export async function uploadVideo(
	video: PreparedVideo,
	meta: {
		eventId: string;
		athleteId: string;
		runId: string | null;
		partId?: string | null;
		partSection?: string | null;
	},
	onProgress: (p: number) => void,
	signal: AbortSignal
): Promise<string> {
	const { id, partSize } = await call<{ id: string; partSize: number }>('/api/videos', {
		method: 'POST',
		headers: { 'content-type': 'application/json' },
		body: JSON.stringify({
			...meta,
			sizeBytes: video.blob.size,
			width: video.width,
			height: video.height,
			fps: video.fps,
			mimeType: 'video/mp4'
		}),
		signal
	});

	try {
		if (video.thumbnail)
			await call(`/api/videos/${id}/vorschau`, {
				method: 'PUT',
				headers: { 'content-type': 'image/jpeg' },
				body: video.thumbnail,
				signal
			});

		const total = video.blob.size;
		let sent = 0;
		for (let n = 1; sent < total; n++) {
			const chunk = video.blob.slice(sent, Math.min(total, sent + partSize));
			// bis zu 3 Versuche pro Teil (Handy-Netz)
			for (let attempt = 1; ; attempt++) {
				try {
					await call(`/api/videos/${id}/teil/${n}`, {
						method: 'PUT',
						headers: { 'content-type': 'application/octet-stream' },
						body: chunk,
						signal
					});
					break;
				} catch (err) {
					if (signal.aborted || attempt >= 3) throw err;
					await new Promise((r) => setTimeout(r, 1500 * attempt));
				}
			}
			sent += chunk.size;
			onProgress(sent / total);
		}
		await call(`/api/videos/${id}/fertig`, { method: 'POST', signal });
		return id;
	} catch (err) {
		// Upload aufräumen (ohne auf das Ergebnis zu warten)
		void fetch(`/api/videos/${id}`, { method: 'DELETE' }).catch(() => {});
		throw err;
	}
}
