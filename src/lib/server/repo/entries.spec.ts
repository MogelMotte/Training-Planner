import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UserError } from '../errors.ts';
import { setupTestDb } from '../testing/db.ts';
import { createEntry, updateEntry, type EntryInput } from './entries.ts';
import { canEditEvent, canViewEvent, deleteEvent, getEvent, listVisibleEvents } from './events.ts';
import { listNotifications } from './notifications.ts';
import {
	createPhase,
	deletePhase,
	listVisiblePhases,
	updatePhase,
	type PhaseInput
} from './phases.ts';
import { createGroup, listIncomingRequests, respondToRequest, sendAthleteRequest } from './team.ts';
import type { User } from './users.ts';

let t: Awaited<ReturnType<typeof setupTestDb>>;
let coach: User, coach2: User, mia: User, leo: User, solo: User;
let groupId: string;

async function connect(c: User, a: User, g: string | null) {
	await sendAthleteRequest(t.db, c, `${a.name}#${a.tag}`, g);
	const [req] = await listIncomingRequests(t.db, a.id);
	await respondToRequest(t.db, a, req.id, true);
}

const entry = (over: Partial<EntryInput> = {}): EntryInput => ({
	type: 'exam',
	groupId: null,
	title: 'Mathe',
	location: '',
	date: '2027-01-10',
	endDate: '',
	startTime: '',
	endTime: '',
	note: '',
	allAthletes: false,
	athleteIds: [],
	isPrivate: false,
	absenceKind: '',
	...over
});

const phase = (over: Partial<PhaseInput> = {}): PhaseInput => ({
	groupId,
	type: 'maximalkraft',
	startDate: '2027-01-04',
	endDate: '2027-01-31',
	allAthletes: true,
	athleteIds: [],
	note: '',
	...over
});

beforeAll(async () => {
	t = await setupTestDb();
	coach = await t.user('Coach', 'coach');
	coach2 = await t.user('Fremd', 'coach');
	mia = await t.user('Mia', 'athlete');
	leo = await t.user('Leo', 'athlete');
	solo = await t.user('Solo', 'athlete');
	groupId = await createGroup(t.db, coach, 'Kader');
	await connect(coach, mia, groupId);
	await connect(coach, leo, groupId);
}, 30_000);

afterAll(async () => {
	await t?.dispose();
});

describe('Eigene Einträge von Athlet:innen', () => {
	it('Gruppe sieht öffentliche Einträge, private nur Coaches', async () => {
		const pub = await createEntry(t.db, mia, entry({ title: 'Klausur' }));
		const priv = await createEntry(
			t.db,
			mia,
			entry({ title: 'Arzt', type: 'appointment', isPrivate: true })
		);
		const evPub = (await getEvent(t.db, pub))!;
		const evPriv = (await getEvent(t.db, priv))!;
		expect(await canViewEvent(t.db, leo, evPub)).toBe(true);
		expect(await canViewEvent(t.db, leo, evPriv)).toBe(false);
		expect(await canViewEvent(t.db, coach, evPriv)).toBe(true);
		expect(await canViewEvent(t.db, solo, evPub)).toBe(false);
		expect(await canViewEvent(t.db, coach2, evPub)).toBe(false);

		const leoSees = (await listVisibleEvents(t.db, leo, '2027-01-01', '2027-01-31')).map(
			(e) => e.id
		);
		expect(leoSees).toContain(pub);
		expect(leoSees).not.toContain(priv);
		const coachSees = (await listVisibleEvents(t.db, coach, '2027-01-01', '2027-01-31')).map(
			(e) => e.id
		);
		expect(coachSees).toEqual(expect.arrayContaining([pub, priv]));

		// Nur die Person selbst darf bearbeiten
		expect(await canEditEvent(t.db, mia, evPub)).toBe(true);
		expect(await canEditEvent(t.db, coach, evPub)).toBe(false);
		await expect(updateEntry(t.db, leo, pub, entry())).rejects.toThrow(UserError);
		await updateEntry(t.db, mia, pub, entry({ title: 'Physik', endDate: '2027-01-11' }));
		expect(await getEvent(t.db, pub)).toMatchObject({ title: 'Physik', end_date: '2027-01-11' });
		await expect(deleteEvent(t.db, coach, priv)).rejects.toThrow(UserError);
	});

	it('prüft Titel und Datum', async () => {
		await expect(createEntry(t.db, mia, entry({ title: '' }))).rejects.toThrow(/Titel/);
		await expect(createEntry(t.db, mia, entry({ endDate: '2027-01-01' }))).rejects.toThrow(/Ende/);
		await expect(createEntry(t.db, mia, entry({ type: 'quatsch' }))).rejects.toThrow(UserError);
	});
});

describe('Verletzt/Krank', () => {
	it('nur Athlet:innen, Coaches werden benachrichtigt', async () => {
		await expect(
			createEntry(t.db, coach, entry({ type: 'absence', absenceKind: 'sick', title: '' }))
		).rejects.toThrow(/Athlet/);
		await expect(
			createEntry(t.db, mia, entry({ type: 'absence', absenceKind: '', title: '' }))
		).rejects.toThrow(/Verletzt/);
		const id = await createEntry(
			t.db,
			mia,
			entry({
				type: 'absence',
				absenceKind: 'injured',
				title: '',
				date: '2027-01-12',
				endDate: '2027-01-20'
			})
		);
		const ev = (await getEvent(t.db, id))!;
		expect(ev).toMatchObject({ type: 'absence', absence_kind: 'injured', start_time: null });
		expect(await canViewEvent(t.db, leo, ev)).toBe(true);
		const notes = await listNotifications(t.db, coach.id);
		expect(notes.some((n) => n.type === 'absence_reported' && n.data.end === '2027-01-20')).toBe(
			true
		);
	});
});

describe('Coach-Einträge', () => {
	it('Wettkampf für die Gruppe und persönlicher Termin', async () => {
		const comp = await createEntry(
			t.db,
			coach,
			entry({ type: 'competition', title: 'Swiss Cup', groupId, allAthletes: true })
		);
		expect(await canViewEvent(t.db, mia, (await getEvent(t.db, comp))!)).toBe(true);
		const own = await createEntry(t.db, coach, entry({ type: 'appointment', title: 'Sitzung' }));
		const ownEv = (await getEvent(t.db, own))!;
		expect(await canViewEvent(t.db, mia, ownEv)).toBe(false);
		await expect(
			createEntry(t.db, coach2, entry({ type: 'competition', groupId, allAthletes: true }))
		).rejects.toThrow(UserError);
		await expect(
			createEntry(t.db, coach, entry({ type: 'camp', athleteIds: [solo.id] }))
		).rejects.toThrow(/verbundene/);
	});
});

describe('Trainingsphasen', () => {
	it('nur Coaches der Gruppe; sichtbar für die Gruppe', async () => {
		await expect(createPhase(t.db, mia, phase())).rejects.toThrow(UserError);
		await expect(createPhase(t.db, coach2, phase())).rejects.toThrow(UserError);
		await expect(createPhase(t.db, coach, phase({ type: 'yoga' }))).rejects.toThrow(/Phase/);
		const id = await createPhase(t.db, coach, phase());
		expect(
			(await listVisiblePhases(t.db, mia, '2027-01-01', '2027-01-05')).map((p) => p.id)
		).toContain(id);
		expect(await listVisiblePhases(t.db, solo, '2027-01-01', '2027-01-31')).toHaveLength(0);
		await updatePhase(
			t.db,
			coach,
			id,
			phase({ type: 'hypertrophie', allAthletes: false, athleteIds: [leo.id] })
		);
		const [p] = await listVisiblePhases(t.db, leo, '2027-01-01', '2027-01-31');
		expect(p).toMatchObject({ type: 'hypertrophie', all_athletes: 0 });
		await expect(deletePhase(t.db, mia, id)).rejects.toThrow(UserError);
		await deletePhase(t.db, coach, id);
		expect(await listVisiblePhases(t.db, leo, '2027-01-01', '2027-01-31')).toHaveLength(0);
	});
});
