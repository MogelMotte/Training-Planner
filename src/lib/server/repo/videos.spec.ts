import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UserError } from '../errors.ts';
import { setupTestDb } from '../testing/db.ts';
import { createTraining } from './events.ts';
import { addRun, listEventRuns } from './runs.ts';
import { createGroup, listIncomingRequests, respondToRequest, sendAthleteRequest } from './team.ts';
import type { User } from './users.ts';
import {
	completeUpload,
	deleteVideo,
	getVideo,
	initUpload,
	linkRun,
	listEventVideos,
	listVisibleVideos,
	uploadPart,
	uploadThumbnail,
	type InitInput
} from './videos.ts';

const fixture = (name: string) =>
	new Uint8Array(readFileSync(new URL(`../testing/fixtures/${name}`, import.meta.url)));

let t: Awaited<ReturnType<typeof setupTestDb>>;
let coach: User, other: User, mia: User, leo: User;
let eventId: string;

async function connect(c: User, a: User, g: string | null) {
	await sendAthleteRequest(t.db, c, `${a.name}#${a.tag}`, g);
	const [req] = await listIncomingRequests(t.db, a.id);
	await respondToRequest(t.db, a, req.id, true);
}

const init = (bytes: Uint8Array, over: Partial<InitInput> = {}): InitInput => ({
	eventId,
	athleteId: mia.id,
	runId: null,
	sizeBytes: bytes.byteLength,
	width: 1280,
	height: 720,
	fps: 60,
	mimeType: 'video/mp4',
	...over
});

async function uploadWhole(user: User, bytes: Uint8Array, over: Partial<InitInput> = {}) {
	const { id } = await initUpload(t.db, t.bucket, user, init(bytes, over));
	await uploadPart(t.db, t.bucket, user, id, 1, bytes.slice().buffer);
	return id;
}

beforeAll(async () => {
	t = await setupTestDb();
	coach = await t.user('Coach', 'coach');
	other = await t.user('Fremd', 'coach');
	mia = await t.user('Mia', 'athlete');
	leo = await t.user('Leo', 'athlete');
	const g = await createGroup(t.db, coach, 'Kader');
	await connect(coach, mia, g);
	await connect(coach, leo, g);
	[eventId] = await createTraining(t.db, coach, {
		groupId: g,
		category: 'wand',
		title: '',
		location: '',
		date: '2026-12-01',
		startTime: '',
		endTime: '',
		plan: '',
		allAthletes: true,
		athleteIds: [],
		exercises: [],
		extraDates: []
	});
}, 30_000);

afterAll(async () => {
	await t?.dispose();
});

describe('Video-Upload', () => {
	it('prüft Rechte und Angaben vor dem Upload', async () => {
		const ok = fixture('ok-720p60.mp4');
		await expect(initUpload(t.db, t.bucket, leo, init(ok))).rejects.toThrow(UserError);
		await expect(initUpload(t.db, t.bucket, other, init(ok))).rejects.toThrow(UserError);
		await expect(
			initUpload(t.db, t.bucket, mia, init(ok, { sizeBytes: 300 * 1024 * 1024 }))
		).rejects.toThrow(/zu groß/);
		await expect(
			initUpload(t.db, t.bucket, mia, init(ok, { width: 3840, height: 2160 }))
		).rejects.toThrow(/Auflösung/);
		await expect(initUpload(t.db, t.bucket, mia, init(ok, { fps: 120 }))).rejects.toThrow(/60/);
		await expect(
			initUpload(t.db, t.bucket, mia, init(ok, { mimeType: 'video/quicktime' }))
		).rejects.toThrow(/MP4/);
	});

	it('lädt ein gültiges Video hoch (Athletin selbst) und liest echte Kopfdaten', async () => {
		const ok = fixture('ok-720p60.mp4');
		const id = await uploadWhole(mia, ok);
		const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
		await uploadThumbnail(t.db, t.bucket, mia, id, jpeg.buffer);
		const v = await completeUpload(t.db, t.bucket, mia, id);
		expect(v).toMatchObject({
			status: 'ready',
			width: 1280,
			height: 720,
			size_bytes: ok.byteLength
		});
		expect(v!.fps).toBeCloseTo(60, 0);
		expect(await t.bucket.head(v!.r2_key)).not.toBeNull();
		expect((await listEventVideos(t.db, eventId)).map((x) => x.id)).toContain(id);
		expect((await listVisibleVideos(t.db, leo, {})).map((x) => x.id)).toContain(id);
		expect(await listVisibleVideos(t.db, other, {})).toHaveLength(0);
	});

	it('lehnt zu große Videos nach dem Upload ab und löscht sie', async () => {
		const big = fixture('big-1440p.mp4');
		// Der Browser behauptet 1080p – die Kopfdaten verraten 1440p
		const id = await uploadWhole(mia, big, { width: 1920, height: 1080 });
		const key = (await getVideo(t.db, id))!.r2_key;
		await expect(completeUpload(t.db, t.bucket, mia, id)).rejects.toThrow(/abgelehnt.*zu groß/);
		expect(await getVideo(t.db, id)).toBeNull();
		expect(await t.bucket.head(key)).toBeNull();
	});

	it('bricht ab, wenn mehr Daten kommen als angekündigt', async () => {
		const ok = fixture('ok-720p60.mp4');
		const { id } = await initUpload(t.db, t.bucket, mia, init(ok, { sizeBytes: 1000 }));
		await expect(uploadPart(t.db, t.bucket, mia, id, 1, ok.slice().buffer)).rejects.toThrow(
			/größer als angekündigt/
		);
		expect(await getVideo(t.db, id)).toBeNull();
	});

	it('Coach kann für verbundene Athletin hochladen, Run verknüpfen und löschen', async () => {
		const ok = fixture('portrait-1080x1920.mp4');
		await addRun(t.db, mia, eventId, {
			athleteId: mia.id,
			status: 'valid',
			timeMs: 6000,
			reactionMs: null,
			fallPart: '',
			lane: '',
			note: ''
		});
		const [run] = await listEventRuns(t.db, eventId);
		const id = await uploadWhole(coach, ok, { width: 1080, height: 1920, fps: 30, runId: run.id });
		await completeUpload(t.db, t.bucket, coach, id);
		expect((await getVideo(t.db, id))!.run_id).toBe(run.id);
		await expect(linkRun(t.db, leo, id, null)).rejects.toThrow(UserError);
		await linkRun(t.db, mia, id, null);
		expect((await getVideo(t.db, id))!.run_id).toBeNull();
		await expect(deleteVideo(t.db, t.bucket, leo, id)).rejects.toThrow(UserError);
		await expect(deleteVideo(t.db, t.bucket, other, id)).rejects.toThrow(UserError);
		await deleteVideo(t.db, t.bucket, mia, id);
		expect(await getVideo(t.db, id)).toBeNull();
	});
});
