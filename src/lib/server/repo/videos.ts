/**
 * Videos: Upload in Teilen direkt nach R2 (durch den Worker durchgereicht, ohne Verarbeitung),
 * Prüfung der MP4-Kopfdaten, Abspielen mit Range-Requests, Verknüpfung mit Runs.
 *
 * Grenzen werden dreifach durchgesetzt:
 * 1. vor dem Upload anhand der Angaben des Browsers,
 * 2. während des Uploads (Byte-Zähler, nie mehr als angekündigt und nie mehr als 200 MB),
 * 3. nach dem Upload anhand der echten MP4-Kopfdaten – sonst wird die Datei gelöscht.
 */
import {
	fitsFps,
	fitsResolution,
	MAX_THUMB_BYTES,
	MAX_VIDEO_BYTES,
	UPLOAD_PART_BYTES
} from '#lib/video/limits.ts';
import { UserError } from '../errors.ts';
import { readMp4Info } from '../mp4.ts';
import { canManageGroup, isCoachOf } from '../permissions.ts';
import { videoProblem } from '../video-check.ts';
import { isSection } from '#lib/parts.ts';
import { canViewEvent, getEvent, visibleEventSql } from './events.ts';
import { addPart, checkPart } from './parts.ts';
import type { User } from './users.ts';

export interface VideoRow {
	id: string;
	event_id: string;
	athlete_id: string;
	athlete_name: string;
	athlete_tag: string;
	uploaded_by: string;
	run_id: string | null;
	r2_key: string;
	thumb_key: string | null;
	status: 'uploading' | 'ready';
	upload_id: string | null;
	parts: string;
	uploaded_bytes: number;
	size_bytes: number;
	width: number | null;
	height: number | null;
	fps: number | null;
	duration_ms: number | null;
	created_at: number;
	event_date: string;
	event_title: string | null;
	event_category: string | null;
	event_type: string;
	event_group_id: string | null;
	event_start_time: string | null;
	run_status: string | null;
	run_time_ms: number | null;
	run_reaction_ms: number | null;
	run_assist_kg: number | null;
	run_number: number | null;
	part_id: string | null;
	part_section: string | null;
	part_time_ms: number | null;
	part_number: number | null;
}

const COLS = `v.id, v.event_id, v.athlete_id, u.name AS athlete_name, u.tag AS athlete_tag, v.uploaded_by,
	v.run_id, v.r2_key, v.thumb_key, v.status, v.upload_id, v.parts, v.uploaded_bytes, v.size_bytes,
	v.width, v.height, v.fps, v.duration_ms, v.created_at,
	e.date AS event_date, e.title AS event_title, e.category AS event_category, e.type AS event_type,
	e.group_id AS event_group_id,
	e.start_time AS event_start_time, r.status AS run_status, r.time_ms AS run_time_ms,
	r.reaction_ms AS run_reaction_ms,
	r.assist_kg AS run_assist_kg,
	CASE WHEN r.id IS NULL THEN NULL ELSE (
		SELECT COUNT(*) FROM runs r2 WHERE r2.event_id = r.event_id AND r2.athlete_id = r.athlete_id
		AND (r2.created_at < r.created_at OR (r2.created_at = r.created_at AND r2.id <= r.id))
	) END AS run_number,
	v.part_id, pt.section AS part_section, pt.time_ms AS part_time_ms,
	CASE WHEN pt.id IS NULL THEN NULL ELSE (
		SELECT COUNT(*) FROM parts p2 WHERE p2.event_id = pt.event_id AND p2.athlete_id = pt.athlete_id
		AND (p2.created_at < pt.created_at OR (p2.created_at = pt.created_at AND p2.id <= pt.id))
	) END AS part_number`;
const FROM = `FROM videos v JOIN users u ON u.id = v.athlete_id JOIN events e ON e.id = v.event_id
	LEFT JOIN runs r ON r.id = v.run_id LEFT JOIN parts pt ON pt.id = v.part_id`;

export async function getVideo(db: D1Database, id: string) {
	return db.prepare(`SELECT ${COLS} ${FROM} WHERE v.id = ?`).bind(id).first<VideoRow>();
}

/** Darf `user` für `athleteId` Videos zu dieser Einheit hochladen? */
export async function canUploadVideoFor(
	db: D1Database,
	user: User,
	eventId: string,
	athleteId: string
) {
	const ev = await getEvent(db, eventId);
	if (!ev || ev.type === 'absence' || !(await canViewEvent(db, user, ev))) return false;
	if (user.id === athleteId) return user.role === 'athlete';
	return user.role === 'coach' && (await isCoachOf(db, user.id, athleteId));
}

/** Löschen/Bearbeiten: wer hochgeladen hat, die Person im Video und ihre Coaches. */
/**
 * Video verwalten (löschen, verknüpfen): wer es hochgeladen hat, die Person im Video, ihre
 * verbundenen Coaches und die Coaches der Gruppe, zu deren Training das Video gehört.
 */
export async function canManageVideo(db: D1Database, user: User, v: VideoRow) {
	if (v.uploaded_by === user.id || v.athlete_id === user.id) return true;
	if (user.role !== 'coach') return false;
	if (await isCoachOf(db, user.id, v.athlete_id)) return true;
	return !!v.event_group_id && (await canManageGroup(db, user, v.event_group_id));
}

export async function canViewVideo(db: D1Database, user: User, v: VideoRow) {
	const ev = await getEvent(db, v.event_id);
	return !!ev && (await canViewEvent(db, user, ev));
}

// ---------------------------------------------------------------------------
// Upload
// ---------------------------------------------------------------------------

export interface InitInput {
	eventId: string;
	athleteId: string;
	runId: string | null;
	/** Mit vorhandenem Part verknüpfen … */
	partId?: string | null;
	/** … oder einen neuen Part in diesem Bereich anlegen */
	partSection?: string | null;
	sizeBytes: number;
	width: number;
	height: number;
	fps: number;
	mimeType: string;
}

export async function initUpload(db: D1Database, bucket: R2Bucket, user: User, input: InitInput) {
	if (!(await canUploadVideoFor(db, user, input.eventId, input.athleteId)))
		throw new UserError('Du darfst zu dieser Einheit kein Video für diese Person hochladen.', 403);
	if (input.mimeType !== 'video/mp4') throw new UserError('Nur MP4-Videos sind erlaubt.');
	if (!Number.isFinite(input.sizeBytes) || input.sizeBytes <= 0)
		throw new UserError('Die Datei ist leer.');
	if (input.sizeBytes > MAX_VIDEO_BYTES)
		throw new UserError(
			`Das Video ist zu groß (${Math.round(input.sizeBytes / 1024 / 1024)} MB). Erlaubt sind höchstens ${MAX_VIDEO_BYTES / 1024 / 1024} MB.`
		);
	if (!fitsResolution(input.width, input.height))
		throw new UserError('Die Auflösung ist zu hoch. Erlaubt ist höchstens Full HD (1080p).');
	if (!fitsFps(input.fps)) throw new UserError('Das Video hat mehr als 60 Bilder pro Sekunde.');
	if (input.runId && (input.partId || input.partSection))
		throw new UserError('Ein Video gehört entweder zu einem Run oder zu einem Part.');
	if (input.runId) await checkRun(db, input.runId, input.eventId, input.athleteId);
	if (input.partId) await checkPart(db, input.partId, input.eventId, input.athleteId);
	else if (input.partSection && !isSection(input.partSection))
		throw new UserError('Bitte wähl einen Bereich (Start, Mitte, Oben).');

	// Abgebrochene Uploads älter als einen Tag aufräumen
	await cleanupStale(db, bucket);

	// Neuer Part für dieses Video (prüft auch Wand-Einheit und Rechte)
	const partId =
		input.partId ??
		(input.partSection
			? await addPart(db, user, input.eventId, {
					athleteId: input.athleteId,
					section: input.partSection,
					timeMs: null,
					note: ''
				})
			: null);

	const id = crypto.randomUUID();
	const key = `videos/${input.eventId}/${id}.mp4`;
	const upload = await bucket.createMultipartUpload(key, {
		httpMetadata: { contentType: 'video/mp4' }
	});
	await db
		.prepare(
			`INSERT INTO videos (id, event_id, athlete_id, uploaded_by, run_id, part_id, r2_key, status, upload_id,
				size_bytes, width, height, fps, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'uploading', ?, ?, ?, ?, ?, ?)`
		)
		.bind(
			id,
			input.eventId,
			input.athleteId,
			user.id,
			input.runId,
			partId,
			key,
			upload.uploadId,
			input.sizeBytes,
			input.width,
			input.height,
			input.fps,
			Date.now()
		)
		.run();
	return { id, partSize: UPLOAD_PART_BYTES };
}

async function getUploading(db: D1Database, user: User, id: string) {
	const v = await getVideo(db, id);
	if (!v || v.uploaded_by !== user.id || v.status !== 'uploading' || !v.upload_id)
		throw new UserError('Dieser Upload existiert nicht (mehr).', 404);
	return v;
}

export async function uploadPart(
	db: D1Database,
	bucket: R2Bucket,
	user: User,
	id: string,
	partNumber: number,
	data: ArrayBuffer
) {
	const v = await getUploading(db, user, id);
	const parts = JSON.parse(v.parts) as R2UploadedPart[];
	if (partNumber !== parts.length + 1)
		throw new UserError('Die Teile kommen in falscher Reihenfolge.');
	const len = data.byteLength;
	const after = v.uploaded_bytes + len;
	if (len === 0 || len > UPLOAD_PART_BYTES) throw new UserError('Ungültige Teilgröße.');
	if (after > v.size_bytes || after > MAX_VIDEO_BYTES) {
		await abortUpload(db, bucket, v);
		throw new UserError('Das Video ist größer als angekündigt. Der Upload wurde abgebrochen.');
	}
	if (len !== UPLOAD_PART_BYTES && after !== v.size_bytes)
		throw new UserError('Nur das letzte Teil darf kleiner sein.');

	const upload = bucket.resumeMultipartUpload(v.r2_key, v.upload_id!);
	const part = await upload.uploadPart(partNumber, data);
	parts.push({ partNumber: part.partNumber, etag: part.etag });
	await db
		.prepare('UPDATE videos SET parts = ?, uploaded_bytes = ? WHERE id = ? AND uploaded_bytes = ?')
		.bind(JSON.stringify(parts), after, id, v.uploaded_bytes)
		.run();
	return { uploaded: after, total: v.size_bytes };
}

export async function uploadThumbnail(
	db: D1Database,
	bucket: R2Bucket,
	user: User,
	id: string,
	data: ArrayBuffer
) {
	const v = await getUploading(db, user, id);
	const bytes = new Uint8Array(data);
	if (bytes.byteLength === 0 || bytes.byteLength > MAX_THUMB_BYTES)
		throw new UserError('Das Vorschaubild ist zu groß.');
	if (!(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff))
		throw new UserError('Das Vorschaubild muss ein JPEG sein.');
	const key = `thumbs/${v.event_id}/${id}.jpg`;
	await bucket.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
	await db.prepare('UPDATE videos SET thumb_key = ? WHERE id = ?').bind(key, id).run();
}

/** Nachprüfung nach dem Upload: echte Größe und MP4-Kopfdaten (auch für die Kamera-Station). */
export async function checkUploadedFile(bucket: R2Bucket, key: string, expectedSize: number) {
	let problem: string | null;
	let info: Awaited<ReturnType<typeof readMp4Info>> | null = null;
	const head = await bucket.head(key);
	if (!head || head.size !== expectedSize || head.size > MAX_VIDEO_BYTES)
		problem = 'Die hochgeladene Datei hat nicht die erwartete Größe.';
	else {
		try {
			info = await readMp4Info(async (offset, length) => {
				const obj = await bucket.get(key, { range: { offset, length } });
				if (!obj) throw new Error('Datei nicht gefunden.');
				return new Uint8Array(await obj.arrayBuffer());
			}, head.size);
			problem = videoProblem(info);
		} catch (err) {
			problem = err instanceof Error ? err.message : 'Die Datei konnte nicht geprüft werden.';
		}
	}
	return { problem, info };
}

/**
 * Dateien in R2 nur löschen, wenn sie niemand mehr braucht: Aufnahmen der Kamera-Station
 * teilen eine Datei zwischen mehreren Video-Einträgen und der noch offenen Aufnahme.
 */
export async function deleteFilesIfUnused(
	db: D1Database,
	bucket: R2Bucket,
	keys: { r2_key: string; thumb_key: string | null }
) {
	const used = await db
		.prepare(
			`SELECT (SELECT COUNT(*) FROM videos WHERE r2_key = ?1)
				+ (SELECT COUNT(*) FROM station_recordings WHERE r2_key = ?1) AS n`
		)
		.bind(keys.r2_key)
		.first<{ n: number }>();
	if ((used?.n ?? 0) > 0) return false;
	await bucket.delete([keys.r2_key, ...(keys.thumb_key ? [keys.thumb_key] : [])]);
	return true;
}

export async function completeUpload(db: D1Database, bucket: R2Bucket, user: User, id: string) {
	const v = await getUploading(db, user, id);
	if (v.uploaded_bytes !== v.size_bytes)
		throw new UserError('Das Video ist noch nicht vollständig hochgeladen.');
	const upload = bucket.resumeMultipartUpload(v.r2_key, v.upload_id!);
	await upload.complete(JSON.parse(v.parts) as R2UploadedPart[]);

	const { problem, info } = await checkUploadedFile(bucket, v.r2_key, v.size_bytes);
	if (problem || !info?.video) {
		await deleteObjects(bucket, v);
		await db.prepare('DELETE FROM videos WHERE id = ?').bind(id).run();
		if (v.part_id) await dropEmptyPart(db, v.part_id);
		throw new UserError(`Video abgelehnt: ${problem ?? 'unbekannter Fehler'}`);
	}

	await db
		.prepare(
			`UPDATE videos SET status = 'ready', upload_id = NULL, parts = '[]', width = ?, height = ?, fps = ?,
				duration_ms = ? WHERE id = ?`
		)
		.bind(
			info.video.width,
			info.video.height,
			info.video.fps !== null ? Math.round(info.video.fps * 100) / 100 : v.fps,
			info.durationMs,
			id
		)
		.run();
	return getVideo(db, id);
}

async function abortUpload(db: D1Database, bucket: R2Bucket, v: VideoRow) {
	if (v.upload_id) {
		try {
			await bucket.resumeMultipartUpload(v.r2_key, v.upload_id).abort();
		} catch {
			// bereits abgebrochen – egal
		}
	}
	if (v.thumb_key) await bucket.delete(v.thumb_key);
	await db.prepare('DELETE FROM videos WHERE id = ?').bind(v.id).run();
	if (v.part_id) await dropEmptyPart(db, v.part_id);
}

/** Beim Upload automatisch angelegter Part ohne Zeit, Notiz und Videos → wieder entfernen. */
async function dropEmptyPart(db: D1Database, partId: string) {
	await db
		.prepare(
			`DELETE FROM parts WHERE id = ?1 AND time_ms IS NULL AND note IS NULL
			 AND NOT EXISTS (SELECT 1 FROM videos WHERE part_id = ?1)`
		)
		.bind(partId)
		.run();
}

export async function cancelUpload(db: D1Database, bucket: R2Bucket, user: User, id: string) {
	await abortUpload(db, bucket, await getUploading(db, user, id));
}

async function deleteObjects(bucket: R2Bucket, v: Pick<VideoRow, 'r2_key' | 'thumb_key'>) {
	await bucket.delete([v.r2_key, ...(v.thumb_key ? [v.thumb_key] : [])]);
}

async function cleanupStale(db: D1Database, bucket: R2Bucket) {
	const { results } = await db
		.prepare(`SELECT ${COLS} ${FROM} WHERE v.status = 'uploading' AND v.created_at < ? LIMIT 10`)
		.bind(Date.now() - 24 * 60 * 60 * 1000)
		.all<VideoRow>();
	for (const v of results) await abortUpload(db, bucket, v);
}

// ---------------------------------------------------------------------------
// Verwalten
// ---------------------------------------------------------------------------

export async function deleteVideo(db: D1Database, bucket: R2Bucket, user: User, id: string) {
	const v = await getVideo(db, id);
	if (!v || v.status !== 'ready' || !(await canManageVideo(db, user, v)))
		throw new UserError('Du darfst dieses Video nicht löschen.', 403);
	await db.prepare('DELETE FROM videos WHERE id = ?').bind(id).run();
	// Geteilte Dateien (Kamera-Station) bleiben, solange sie noch jemand braucht
	await deleteFilesIfUnused(db, bucket, v);
	return v;
}

async function checkRun(db: D1Database, runId: string, eventId: string, athleteId: string) {
	const run = await db
		.prepare('SELECT event_id, athlete_id FROM runs WHERE id = ?')
		.bind(runId)
		.first<{ event_id: string; athlete_id: string }>();
	if (!run || run.event_id !== eventId || run.athlete_id !== athleteId)
		throw new UserError('Dieser Run gehört nicht zu dieser Einheit bzw. Person.');
}

/**
 * Verknüpfung ändern: `link` ist „run:<id>“, „part:<id>“, „neu:<bereich>“ (neuen Part anlegen)
 * oder leer (ohne Verknüpfung). Ein Video gehört höchstens zu einem Run oder einem Part.
 */
export async function linkVideo(db: D1Database, user: User, id: string, link: string) {
	const v = await getVideo(db, id);
	if (!v || v.status !== 'ready' || !(await canManageVideo(db, user, v)))
		throw new UserError('Du darfst dieses Video nicht bearbeiten.', 403);
	const [kind, ref] = link.includes(':') ? link.split(':', 2) : ['', ''];
	let runId: string | null = null;
	let partId: string | null = null;
	if (kind === 'run') {
		await checkRun(db, ref, v.event_id, v.athlete_id);
		runId = ref;
	} else if (kind === 'part') {
		await checkPart(db, ref, v.event_id, v.athlete_id);
		partId = ref;
	} else if (kind === 'neu') {
		partId = await addPart(db, user, v.event_id, {
			athleteId: v.athlete_id,
			section: ref,
			timeMs: null,
			note: ''
		});
	} else if (link) throw new UserError('Unbekannte Verknüpfung.');
	await db
		.prepare('UPDATE videos SET run_id = ?, part_id = ? WHERE id = ?')
		.bind(runId, partId, id)
		.run();
}

/** Alte Schnittstelle: nur Run verknüpfen. */
export async function linkRun(db: D1Database, user: User, id: string, runId: string | null) {
	await linkVideo(db, user, id, runId ? `run:${runId}` : '');
}

// ---------------------------------------------------------------------------
// Listen
// ---------------------------------------------------------------------------

export async function listEventVideos(db: D1Database, eventId: string) {
	const { results } = await db
		.prepare(
			`SELECT ${COLS} ${FROM} WHERE v.event_id = ? AND v.status = 'ready' ORDER BY v.created_at DESC`
		)
		.bind(eventId)
		.all<VideoRow>();
	return results;
}

/** Alle Videos, die die Person sehen darf – optional nach Athlet:in und Zeitraum gefiltert. */
export async function listVisibleVideos(
	db: D1Database,
	user: User,
	opts: { athleteId?: string | null; from?: string | null; to?: string | null; limit?: number }
) {
	const { results } = await db
		.prepare(
			`SELECT ${COLS} ${FROM}
			 WHERE v.status = 'ready' AND ${visibleEventSql('e', '?1')}
			   AND (?2 IS NULL OR v.athlete_id = ?2)
			   AND (?3 IS NULL OR e.date >= ?3) AND (?4 IS NULL OR e.date <= ?4)
			 ORDER BY e.date DESC, v.created_at DESC LIMIT ?5`
		)
		.bind(user.id, opts.athleteId ?? null, opts.from ?? null, opts.to ?? null, opts.limit ?? 200)
		.all<VideoRow>();
	return results;
}

/** Speicherverbrauch: alle fertigen Videos (inkl. Vorschaubilder sind vernachlässigbar). */
export async function storageUsage(db: D1Database, groupIds: string[]) {
	const row = await db
		.prepare(
			`SELECT COALESCE(SUM(v.size_bytes), 0) AS bytes, COUNT(*) AS count FROM videos v
			 JOIN events e ON e.id = v.event_id
			 WHERE v.status = 'ready' AND e.group_id IN (SELECT value FROM json_each(?))`
		)
		.bind(JSON.stringify(groupIds))
		.first<{ bytes: number; count: number }>();
	return { bytes: row?.bytes ?? 0, count: row?.count ?? 0 };
}

export async function totalStorage(db: D1Database) {
	const row = await db
		.prepare(`SELECT COALESCE(SUM(size_bytes), 0) AS bytes FROM videos WHERE status = 'ready'`)
		.first<{ bytes: number }>();
	return row?.bytes ?? 0;
}
