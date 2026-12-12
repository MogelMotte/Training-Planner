import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { todayISO } from '#lib/dates.ts';
import { UserError } from '../errors.ts';
import { setupTestDb } from '../testing/db.ts';
import { createTraining, deleteEvent, getEvent } from './events.ts';
import { listEventRuns } from './runs.ts';
import {
	authenticateStation,
	beginRecording,
	claimLane,
	cleanupStations,
	completeRecording,
	CLAIM_MS,
	CONNECTION_MS,
	initRecordingUpload,
	joinOptions,
	joinStation,
	leaveConnection,
	listPool,
	myConnections,
	myStations,
	NeedsSessionError,
	recordingForViewer,
	registerStation,
	sendStationCommand,
	setRecordingHidden,
	stationPoll,
	stationStatus,
	unclaimLane,
	uploadRecordingPart,
	type Station
} from './stations.ts';
import { createGroup, listIncomingRequests, respondToRequest, sendAthleteRequest } from './team.ts';
import type { User } from './users.ts';
import { deleteVideo, getVideo, listEventVideos, listVisibleVideos } from './videos.ts';

const fixture = new Uint8Array(
	readFileSync(new URL('../testing/fixtures/ok-720p60.mp4', import.meta.url))
);

let t: Awaited<ReturnType<typeof setupTestDb>>;
let coach: User, other: User, mia: User, leo: User, ext: User;
let groupId: string;
let groupEvent: string, miaEvent: string, miaEvent2: string;
let station: Station, station2: Station;

const T0 = Date.now() - 3 * 60 * 60 * 1000; // „Trainingsbeginn“ vor 3 Stunden

async function connect(c: User, a: User, g: string | null) {
	await sendAthleteRequest(t.db, c, `${a.name}#${a.tag}`, g);
	const [req] = await listIncomingRequests(t.db, a.id);
	await respondToRequest(t.db, a, req.id, true);
}

async function stationWithToken(now: number) {
	const reg = await registerStation(t.db, now);
	const s = await authenticateStation(t.db, `${reg.id}:${reg.secret}`);
	const status = await stationStatus(t.db, s, { timingId: null, timingName: null }, now);
	return { station: s, token: status.joinToken };
}

const lanes2 = [
	{
		lane: 0,
		state: 'FINISHED_WINNER',
		status: 'valid',
		timeMs: 5610,
		reactionMs: 152,
		note: null,
		uncertain: false
	},
	{
		lane: 1,
		state: 'FINISHED',
		status: 'valid',
		timeMs: 6012,
		reactionMs: 201,
		note: null,
		uncertain: false
	}
];

/** Komplette Aufnahme hochladen, die zu `startedAt` begann */
async function record(
	s: Station,
	startedAt: number,
	lanes: unknown = lanes2,
	now = startedAt + 60_000
) {
	const id = crypto.randomUUID();
	const init = await initRecordingUpload(
		t.db,
		t.bucket,
		s,
		{
			id,
			startedAt,
			mode: 'training_classic',
			endReason: 'finished',
			raceState: 'FINISHED',
			lanes,
			sizeBytes: fixture.byteLength,
			width: 1280,
			height: 720,
			fps: 60
		},
		now
	);
	if (init.done) return { id, init };
	await uploadRecordingPart(t.db, t.bucket, s, id, 1, fixture.slice().buffer);
	await completeRecording(t.db, t.bucket, s, id);
	return { id, init };
}

beforeAll(async () => {
	t = await setupTestDb();
	coach = await t.user('Coach', 'coach');
	other = await t.user('Fremd', 'coach');
	mia = await t.user('Mia', 'athlete');
	leo = await t.user('Leo', 'athlete');
	ext = await t.user('Ext', 'athlete');
	groupId = await createGroup(t.db, coach, 'Kader');
	await connect(coach, mia, groupId);
	await connect(coach, leo, groupId);
	const base = {
		category: 'wand',
		title: '',
		location: '',
		date: todayISO(),
		startTime: '',
		endTime: '',
		plan: '',
		athleteIds: [] as string[],
		exercises: [],
		extraDates: []
	};
	[groupEvent] = await createTraining(t.db, coach, { ...base, groupId, allAthletes: true });
	[miaEvent] = await createTraining(t.db, coach, {
		...base,
		groupId: null,
		allAthletes: false,
		athleteIds: [mia.id],
		title: 'Mia solo'
	});
	[miaEvent2] = await createTraining(t.db, coach, {
		...base,
		groupId: null,
		allAthletes: false,
		athleteIds: [mia.id],
		title: 'Mia zweites'
	});
	({ station } = await stationWithToken(T0));
	({ station: station2 } = await stationWithToken(T0));
}, 30_000);

afterAll(async () => {
	await t?.dispose();
});

describe('Station und Beitreten', () => {
	it('Station braucht ihren Schlüssel; ohne Teilnehmer nicht scharf', async () => {
		const reg = await registerStation(t.db);
		await expect(authenticateStation(t.db, `${reg.id}:falsch`)).rejects.toThrow(UserError);
		const s = await authenticateStation(t.db, `${reg.id}:${reg.secret}`);
		const status = await stationStatus(t.db, s, { timingId: null, timingName: null });
		expect(status.armed).toBe(false);
		expect(status.joinToken.length).toBeGreaterThan(10);
		// ohne Teilnehmer wird nichts angenommen
		await expect(
			beginRecording(t.db, s, {
				id: crypto.randomUUID(),
				startedAt: Date.now(),
				mode: 'training_classic'
			})
		).resolves.toMatchObject({ accepted: false });
	});

	it('einzeln nur Athlet:innen; für alle nur Teilnehmende bzw. Coaches; abgelaufene Codes ungültig', async () => {
		const { token } = await stationWithToken(Date.now());
		await expect(
			joinStation(t.db, coach, { token, kind: 'athlete', eventId: miaEvent })
		).rejects.toThrow(UserError);
		// fremder Coach und Athlet:in, die nicht im Training ist: nicht für alle
		await expect(
			joinStation(t.db, other, { token, kind: 'group', groupId, eventId: groupEvent })
		).rejects.toThrow(UserError);
		await expect(
			joinStation(t.db, ext, { token, kind: 'training', eventId: groupEvent })
		).rejects.toThrow(/selbst eingetragen/);
		// Teilnehmerin darf für alle im Training beitreten (und die Verbindung wieder beenden)
		const shared = await joinStation(t.db, mia, { token, kind: 'training', eventId: groupEvent });
		await leaveConnection(t.db, mia, shared.id);
		// Training, in das man keine Runs eintragen darf
		await expect(
			joinStation(t.db, ext, { token, kind: 'athlete', eventId: miaEvent })
		).rejects.toThrow(UserError);
		await expect(
			joinStation(
				t.db,
				mia,
				{ token, kind: 'athlete', eventId: miaEvent },
				Date.now() + 11 * 60_000
			)
		).rejects.toThrow(/abgelaufen/);
	});

	it('eine Person scannt für alle: alle Teilnehmenden bekommen die Aufnahme', async () => {
		const tj = T0 - 60 * 60 * 1000;
		const { station: s3, token } = await stationWithToken(tj);
		const c = await joinStation(t.db, leo, { token, kind: 'training', eventId: groupEvent }, tj);
		const { id } = await record(s3, tj + 60_000);
		const pool = async (u: User) => (await listPool(t.db, u)).find((r) => r.id === id);
		// Mia hat nicht gescannt, bekommt die Aufnahme aber trotzdem – im gemeinsamen Training
		expect((await pool(mia))!.athletes).toEqual([
			expect.objectContaining({ id: mia.id, event_id: groupEvent })
		]);
		expect(await pool(leo)).toBeDefined();
		expect((await pool(coach))!.athletes.map((a) => a.name)).toEqual(['Leo', 'Mia']);
		// nicht im Training → nichts
		expect(await pool(ext)).toBeUndefined();
		// beenden darf, wer gescannt hat (oder ein Coach) – nicht die anderen
		await expect(leaveConnection(t.db, mia, c.id, tj + 120_000)).rejects.toThrow(UserError);
		await leaveConnection(t.db, leo, c.id, tj + 120_000);
	});

	it('Athlet ohne Coach/Gruppe filmt bei fremder Gruppe mit – ohne Training, direkt in die Galerie', async () => {
		const tj = T0 - 30 * 60 * 1000;
		const { station: s4, token } = await stationWithToken(tj);
		// die Gruppe trainiert gerade mit der Station
		await joinStation(t.db, coach, { token, kind: 'group', groupId, eventId: groupEvent }, tj);
		// Ext gehört zu keiner Gruppe und hat keinen Coach – tritt ohne Training bei
		const c = await joinStation(t.db, ext, { token, kind: 'athlete', eventId: '' }, tj);
		const again = await joinStation(t.db, ext, { token, kind: 'athlete', eventId: '' }, tj + 1000);
		const { id } = await record(s4, tj + 60_000);
		const mine = (await listPool(t.db, ext)).find((r) => r.id === id)!;
		expect(mine.athletes).toEqual([expect.objectContaining({ id: ext.id })]);
		const ownEvent = mine.athletes[0].event_id;
		expect(ownEvent).not.toBe(groupEvent);
		expect((await getEvent(t.db, ownEvent))!).toMatchObject({
			title: 'Kamera-Station',
			group_id: null
		});
		// Gruppe sieht die Aufnahme weiterhin, Ext sieht nur sich selbst
		expect(
			(await listPool(t.db, coach)).find((r) => r.id === id)!.athletes.map((a) => a.name)
		).toEqual(['Leo', 'Mia']);
		// zuordnen → Video in der eigenen Galerie
		const res = await claimLane(t.db, ext, {
			recordingId: id,
			lane: 1,
			athleteId: ext.id,
			claimKey: crypto.randomUUID()
		});
		expect(res.eventId).toBe(ownEvent);
		expect((await listVisibleVideos(t.db, ext, {})).map((v) => v.id)).toContain(res.videoId);
		await leaveConnection(t.db, ext, again.id, tj + 120_000);
		void c;
	});

	it('schlägt das passende Training vor', async () => {
		const opts = await joinOptions(t.db, mia);
		expect(opts.individual?.sessions.map((s) => s.id)).toEqual(
			expect.arrayContaining([groupEvent, miaEvent, miaEvent2])
		);
		const coachOpts = await joinOptions(t.db, coach);
		expect(coachOpts.groups[0].sessions.map((s) => s.id)).toEqual([groupEvent]);
		expect(coachOpts.groups[0].suggested).toBe(groupEvent);
	});
});

describe('Aufnahmen: Zugriff und Training beim Rennbeginn', () => {
	let early: string;
	it('Aufnahmen vor dem Beitreten bekommt niemand (auch nicht nachträglich)', async () => {
		// Leo ist allein verbunden, Mia noch nicht
		const { token } = await stationStatus(
			t.db,
			station,
			{ timingId: null, timingName: null },
			T0
		).then((s) => ({ token: s.joinToken }));
		await joinStation(t.db, leo, { token, kind: 'athlete', eventId: groupEvent }, T0);
		({ id: early } = await record(station, T0 + 60_000));
		await joinStation(t.db, mia, { token, kind: 'athlete', eventId: miaEvent }, T0 + 120_000);
		expect((await listPool(t.db, mia)).some((r) => r.id === early)).toBe(false);
		expect((await listPool(t.db, leo)).some((r) => r.id === early)).toBe(true);
	});

	it('Einzelverbindung hat Vorrang vor der Gruppe; Aufnahme erscheint nur einmal', async () => {
		const { joinToken } = await stationStatus(
			t.db,
			station,
			{ timingId: null, timingName: null },
			T0 + 130_000
		);
		await joinStation(
			t.db,
			coach,
			{ token: joinToken, kind: 'group', groupId, eventId: groupEvent },
			T0 + 130_000
		);
		const { id } = await record(station, T0 + 200_000);
		const pool = (await listPool(t.db, mia)).filter((r) => r.id === id);
		expect(pool).toHaveLength(1);
		expect(pool[0].athletes).toEqual([expect.objectContaining({ id: mia.id, event_id: miaEvent })]);
		// Coach sieht beide Athlet:innen mit ihrem jeweiligen Training
		const coachView = (await listPool(t.db, coach)).find((r) => r.id === id)!;
		expect(coachView.athletes.map((a) => [a.name, a.event_id])).toEqual([
			['Leo', groupEvent],
			['Mia', miaEvent]
		]);
	});

	it('Ausblenden gilt nur für einen selbst', async () => {
		const { id } = await record(station, T0 + 250_000);
		const sees = async (u: User) => (await listPool(t.db, u)).some((r) => r.id === id);
		expect(await sees(mia)).toBe(true);
		await setRecordingHidden(t.db, mia, id, true);
		await setRecordingHidden(t.db, mia, id, true); // wiederholbar
		expect(await sees(mia)).toBe(false);
		expect(await sees(coach)).toBe(true); // andere sehen sie weiter
		// wer die Aufnahme nicht sehen darf, kann auch nichts ausblenden
		await expect(setRecordingHidden(t.db, other, id, true)).rejects.toThrow(UserError);
		await setRecordingHidden(t.db, mia, id, false);
		expect(await sees(mia)).toBe(true);
	});

	it('Trainingswechsel gilt nur für neue Aufnahmen', async () => {
		const before = await record(station, T0 + 300_000);
		const { joinToken } = await stationStatus(
			t.db,
			station,
			{ timingId: null, timingName: null },
			T0 + 310_000
		);
		await joinStation(
			t.db,
			mia,
			{ token: joinToken, kind: 'athlete', eventId: miaEvent2 },
			T0 + 310_000
		);
		const after = await record(station, T0 + 400_000);
		const pool = await listPool(t.db, mia);
		expect(pool.find((r) => r.id === before.id)!.athletes[0].event_id).toBe(miaEvent);
		expect(pool.find((r) => r.id === after.id)!.athletes[0].event_id).toBe(miaEvent2);
	});

	it('Stationswechsel beendet nur die eigene Verbindung; Gruppe bleibt', async () => {
		const { joinToken } = await stationStatus(
			t.db,
			station2,
			{ timingId: null, timingName: null },
			T0 + 500_000
		);
		await joinStation(
			t.db,
			mia,
			{ token: joinToken, kind: 'athlete', eventId: miaEvent2 },
			T0 + 500_000
		);
		const conns = await myConnections(t.db, mia, T0 + 510_000);
		expect(conns.map((c) => [c.station_id, c.kind])).toEqual(
			expect.arrayContaining([
				[station2.id, 'athlete'],
				[station.id, 'group']
			])
		);
		expect(conns.filter((c) => c.kind === 'athlete')).toHaveLength(1);
		// neue Aufnahme an Station 1 erreicht Mia jetzt nur noch über die Gruppe (Gruppentraining)
		const { id } = await record(station, T0 + 520_000);
		expect((await listPool(t.db, mia)).find((r) => r.id === id)!.athletes[0].event_id).toBe(
			groupEvent
		);
	});

	it('nach 5 Stunden oder nach Trennen kommen keine neuen Aufnahmen', async () => {
		const conns = await myConnections(t.db, leo, T0 + 600_000);
		const leoOwn = conns.find((c) => c.kind === 'athlete')!;
		await expect(leaveConnection(t.db, mia, leoOwn.id)).rejects.toThrow(UserError);
		await leaveConnection(t.db, leo, leoOwn.id, T0 + 600_000);
		// Leo bekommt nur noch über die Gruppe
		const { id } = await record(station, T0 + 700_000);
		expect((await listPool(t.db, leo)).find((r) => r.id === id)!.athletes[0].event_id).toBe(
			groupEvent
		);
		// nach Ablauf aller Verbindungen: nichts mehr
		const late = await record(
			station,
			T0 + CONNECTION_MS + 900_000,
			lanes2,
			T0 + CONNECTION_MS + 960_000
		);
		expect(late.init).toMatchObject({ done: true, discarded: true });
	});

	it('verspäteter Upload: Zugriff nach Aufnahmebeginn, nicht nach Upload-Zeit', async () => {
		// Aufnahme lief, als Leo noch einzeln verbunden war – Upload kommt erst 2 Tage später
		const { id } = await record(station, T0 + 550_000, lanes2, T0 + 2 * 86_400_000);
		expect((await listPool(t.db, leo)).find((r) => r.id === id)!.athletes[0].event_id).toBe(
			groupEvent
		);
	});
});

describe('Zuordnen (Claim)', () => {
	let recId: string;
	beforeAll(async () => {
		({ id: recId } = await record(station, T0 + 250_000));
	});

	it('Athlet:in ordnet Bahn A zu: Run + Video im gewählten Training, gleiche Datei', async () => {
		const res = await claimLane(t.db, mia, {
			recordingId: recId,
			lane: 0,
			athleteId: mia.id,
			claimKey: 'k-mia-a'
		});
		expect(res.eventId).toBe(miaEvent);
		const run = (await listEventRuns(t.db, miaEvent)).find((r) => r.id === res.runId)!;
		expect(run).toMatchObject({ status: 'valid', time_ms: 5610, reaction_ms: 152, lane: 'links' });
		const video = (await getVideo(t.db, res.videoId))!;
		expect(video).toMatchObject({ run_id: res.runId, event_id: miaEvent, athlete_id: mia.id });
		// Wiederholung mit gleichem Schlüssel → gleiches Ergebnis, nichts doppelt
		await expect(
			claimLane(t.db, mia, { recordingId: recId, lane: 0, athleteId: mia.id, claimKey: 'k-mia-a' })
		).resolves.toMatchObject({ runId: res.runId, videoId: res.videoId });
		expect((await listEventRuns(t.db, miaEvent)).filter((r) => r.id === res.runId)).toHaveLength(1);
		// Bahn A ist für alle weg
		await expect(
			claimLane(t.db, coach, { recordingId: recId, lane: 0, athleteId: leo.id, claimKey: 'x' })
		).rejects.toThrow(/schon zugeordnet/);
	});

	it('Rechte: nur für sich selbst bzw. eigene Athlet:innen mit Zugriff', async () => {
		await expect(
			claimLane(t.db, mia, { recordingId: recId, lane: 1, athleteId: leo.id, claimKey: 'a' })
		).rejects.toThrow(UserError);
		await expect(
			claimLane(t.db, other, { recordingId: recId, lane: 1, athleteId: leo.id, claimKey: 'b' })
		).rejects.toThrow(UserError);
		await expect(
			claimLane(t.db, ext, { recordingId: recId, lane: 1, athleteId: ext.id, claimKey: 'c' })
		).rejects.toThrow(/nicht freigegeben/);
		await expect(recordingForViewer(t.db, ext, recId)).rejects.toThrow(UserError);
		await expect(recordingForViewer(t.db, leo, recId)).resolves.toBeTruthy();
	});

	it('gleichzeitige Claims: genau einer gewinnt, keine doppelten Einträge', async () => {
		const results = await Promise.allSettled([
			claimLane(t.db, coach, { recordingId: recId, lane: 1, athleteId: leo.id, claimKey: 'k1' }),
			claimLane(t.db, leo, { recordingId: recId, lane: 1, athleteId: leo.id, claimKey: 'k2' })
		]);
		expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
		const leoRuns = (await listEventRuns(t.db, groupEvent)).filter(
			(r) => r.athlete_id === leo.id && r.note?.includes('Bahn B')
		);
		expect(leoRuns).toHaveLength(1);
		// beide Bahnen vergeben → nicht mehr im Pool (außer zum Rückgängigmachen) und nicht mehr abspielbar
		await expect(recordingForViewer(t.db, leo, recId)).rejects.toThrow(UserError);
		const vids = [
			...(await listEventVideos(t.db, miaEvent)),
			...(await listEventVideos(t.db, groupEvent))
		].filter((v) => v.r2_key.includes(recId));
		expect(new Set(vids.map((v) => v.r2_key)).size).toBe(1); // eine Datei für beide
	});

	it('Rückgängig: Run und Video-Eintrag weg, Datei bleibt, Bahn wieder offen', async () => {
		const lane = (await listPool(t.db, mia)).find((r) => r.id === recId)!.lanes[0];
		expect(lane.can_undo).toBe(true);
		await expect(unclaimLane(t.db, ext, { recordingId: recId, lane: 0 })).rejects.toThrow(
			UserError
		);
		await unclaimLane(t.db, mia, { recordingId: recId, lane: 0 });
		expect((await listEventRuns(t.db, miaEvent)).some((r) => r.note?.includes('Bahn A'))).toBe(
			false
		);
		const rec = (await listPool(t.db, mia)).find((r) => r.id === recId)!;
		expect(rec.lanes[0].claimed).toBe(false);
		expect(await t.bucket.head(`stations/${station.id}/${recId}.mp4`)).not.toBeNull();
	});

	it('Video eines Runs löschen löscht die geteilte Datei nicht', async () => {
		const res = await claimLane(t.db, mia, {
			recordingId: recId,
			lane: 0,
			athleteId: mia.id,
			claimKey: 'k3'
		});
		await deleteVideo(t.db, t.bucket, mia, res.videoId);
		expect(await t.bucket.head(`stations/${station.id}/${recId}.mp4`)).not.toBeNull();
	});

	it('gelöschtes Training: Ersatz wählen, erst dann wird die Bahn vergeben', async () => {
		const { joinToken } = await stationStatus(
			t.db,
			station,
			{ timingId: null, timingName: null },
			T0 + 800_000
		);
		const [temp] = await createTraining(t.db, coach, {
			groupId,
			category: 'wand',
			title: 'Weg',
			location: '',
			date: todayISO(),
			startTime: '',
			endTime: '',
			plan: '',
			allAthletes: true,
			athleteIds: [],
			exercises: [],
			extraDates: []
		});
		await joinStation(
			t.db,
			coach,
			{ token: joinToken, kind: 'group', groupId, eventId: temp },
			T0 + 800_000
		);
		const { id } = await record(station, T0 + 810_000);
		await deleteEvent(t.db, coach, temp);
		expect(await getEvent(t.db, temp)).toBeNull();
		const err = await claimLane(t.db, coach, {
			recordingId: id,
			lane: 0,
			athleteId: leo.id,
			claimKey: 'z1'
		}).catch((e: unknown) => e);
		expect(err).toBeInstanceOf(NeedsSessionError);
		expect((err as NeedsSessionError).sessions.map((s) => s.id)).toContain(groupEvent);
		// Bahn nicht verbraucht
		expect((await listPool(t.db, coach)).find((r) => r.id === id)!.lanes[0].claimed).toBe(false);
		const ok = await claimLane(t.db, coach, {
			recordingId: id,
			lane: 0,
			athleteId: leo.id,
			claimKey: 'z2',
			eventId: groupEvent
		});
		expect(ok.eventId).toBe(groupEvent);
	});
});

describe('Ablauf nach 3 Tagen', () => {
	it('offene Bahnen nicht mehr zuordenbar, Aufräumen löscht nur ungenutzte Dateien', async () => {
		const untouched = await record(station, T0 + 560_000);
		const partial = await record(station, T0 + 570_000);
		await claimLane(t.db, leo, {
			recordingId: partial.id,
			lane: 1,
			athleteId: leo.id,
			claimKey: 'p1'
		});
		const later = T0 + 570_000 + CLAIM_MS + 1000;
		// abgelehnt, auch wenn noch nicht aufgeräumt wurde
		await expect(
			claimLane(
				t.db,
				leo,
				{ recordingId: untouched.id, lane: 0, athleteId: leo.id, claimKey: 'p2' },
				later
			)
		).rejects.toThrow(/abgelaufen/);
		expect((await listPool(t.db, leo, later)).some((r) => r.id === partial.id)).toBe(false);
		await cleanupStations(t.db, t.bucket, later);
		expect(await t.bucket.head(`stations/${station.id}/${untouched.id}.mp4`)).toBeNull();
		// teilweise zugeordnet: Datei bleibt für Leos Video
		expect(await t.bucket.head(`stations/${station.id}/${partial.id}.mp4`)).not.toBeNull();
		const leoVideo = (await listEventVideos(t.db, groupEvent)).find((v) =>
			v.r2_key.includes(partial.id)
		);
		expect(leoVideo).toBeTruthy();
	});
});

describe('Eine Station pro Zeitmessung', () => {
	it('zweite aktive Station an derselben Zeitmessung wird abgewiesen', async () => {
		const now = Date.now();
		const a = await stationWithToken(now);
		const b = await stationWithToken(now);
		const first = await stationStatus(
			t.db,
			a.station,
			{ timingId: 'key-123', timingName: 'ScStw' },
			now
		);
		expect(first.timingConflict).toBe(false);
		const second = await stationStatus(
			t.db,
			b.station,
			{ timingId: 'key-123', timingName: 'ScStw' },
			now + 1000
		);
		expect(second).toMatchObject({ timingConflict: true, armed: false });
		// meldet sich die erste nicht mehr, darf die zweite übernehmen
		const later = await stationStatus(
			t.db,
			b.station,
			{ timingId: 'key-123', timingName: 'ScStw' },
			now + 60_000
		);
		expect(later.timingConflict).toBe(false);
	});
});

describe('Coach fügt einzelne Athlet:innen hinzu (ohne Training)', () => {
	it('jede:r bekommt die Aufnahme ins eigene Tages-Training; nur eigene Athlet:innen', async () => {
		const tj = T0 + 4 * 60 * 60 * 1000;
		const { station: s5, token } = await stationWithToken(tj);
		// nur Coaches, nur eigene Athlet:innen
		await expect(
			joinStation(t.db, mia, { token, kind: 'athletes', eventId: '', athleteIds: [leo.id] }, tj)
		).rejects.toBeInstanceOf(UserError);
		await expect(
			joinStation(t.db, coach, { token, kind: 'athletes', eventId: '', athleteIds: [ext.id] }, tj)
		).rejects.toBeInstanceOf(UserError);
		// Mia ist schon selbst verbunden → behält ihre eigene Verbindung
		await joinStation(t.db, mia, { token, kind: 'athlete', eventId: miaEvent }, tj);
		const res = await joinStation(
			t.db,
			coach,
			{ token, kind: 'athletes', eventId: '', athleteIds: [mia.id, leo.id] },
			tj + 1000
		);
		expect(res).toMatchObject({ added: 1 });
		const { id } = await record(s5, tj + 60_000);
		const pool = (await listPool(t.db, leo, tj + 120_000)).find((r) => r.id === id)!;
		const leoAccess = pool.athletes.find((a) => a.id === leo.id)!;
		expect((await getEvent(t.db, leoAccess.event_id))!).toMatchObject({
			title: 'Kamera-Station',
			group_id: null
		});
		const miaPool = (await listPool(t.db, mia, tj + 120_000)).find((r) => r.id === id)!;
		expect(miaPool.athletes.find((a) => a.id === mia.id)?.event_id).toBe(miaEvent);
		// Coach sieht die Verbindungen und darf sie beenden
		const conns = (await myConnections(t.db, coach, tj + 2000)).filter(
			(c) => c.station_id === s5.id && c.athlete_id === leo.id
		);
		expect(conns).toHaveLength(1);
		expect(conns[0].athlete_name).toBe('Leo');
		await leaveConnection(t.db, coach, conns[0].id, tj + 130_000);
	});
});

describe('Fernsteuerung', () => {
	it('nur Verbundene schicken Befehle; Station holt sie genau einmal ab', async () => {
		const tj = T0 + 5 * 60 * 60 * 1000;
		const { station: s6, token } = await stationWithToken(tj);
		await expect(sendStationCommand(t.db, coach, s6.id, 'stop', null, tj)).rejects.toBeInstanceOf(
			UserError
		);
		await joinStation(t.db, coach, { token, kind: 'group', groupId, eventId: groupEvent }, tj);
		await stationPoll(
			t.db,
			s6,
			{ recording: true, recordingSince: tj, zoom: 1, lanes: { a: true, b: false } },
			tj + 500
		);
		const [st] = (await myStations(t.db, leo, tj + 1000)).filter((x) => x.id === s6.id);
		expect(st.online).toBe(true);
		expect(st.state).toMatchObject({ recording: true, lanes: { a: true, b: false } });
		// Mitglied der Gruppe (Leo) darf steuern, Fremde nicht
		await sendStationCommand(t.db, leo, s6.id, 'zoom', 2.5, tj + 1000);
		await sendStationCommand(t.db, coach, s6.id, 'lanes', { a: false, b: true }, tj + 1100);
		await expect(
			sendStationCommand(t.db, other, s6.id, 'stop', null, tj + 1100)
		).rejects.toBeInstanceOf(UserError);
		await expect(
			sendStationCommand(t.db, coach, s6.id, 'lanes', { a: false, b: false }, tj + 1100)
		).rejects.toBeInstanceOf(UserError);
		await expect(
			sendStationCommand(t.db, coach, s6.id, 'explode', null, tj + 1100)
		).rejects.toBeInstanceOf(UserError);
		const first = await stationPoll(t.db, s6, null, tj + 2000);
		expect(first.commands.map((c) => [c.command, c.value])).toEqual([
			['zoom', '2.5'],
			['lanes', '{"a":false,"b":true}']
		]);
		expect((await stationPoll(t.db, s6, null, tj + 3000)).commands).toEqual([]);
		// alte Befehle verfallen
		await sendStationCommand(t.db, coach, s6.id, 'stop', null, tj + 4000);
		expect((await stationPoll(t.db, s6, null, tj + 60_000)).commands).toEqual([]);
		// ohne Meldung gilt die Station als offline
		expect((await myStations(t.db, coach, tj + 120_000)).find((x) => x.id === s6.id)?.online).toBe(
			false
		);
	});
});
