import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UserError } from '../errors.ts';
import { setupTestDb } from '../testing/db.ts';
import {
	addNote,
	addStrengthValue,
	canReadNotes,
	deleteNote,
	deleteStrengthValue,
	listNotes,
	listStrengthValues,
	notesOverview,
	updateNote
} from './coach-notes.ts';
import { listNotifications } from './notifications.ts';
import { listIncomingRequests, respondToRequest, sendAthleteRequest } from './team.ts';
import type { User } from './users.ts';

let t: Awaited<ReturnType<typeof setupTestDb>>;
let coach: User, coach2: User, stranger: User, mia: User, leo: User;

async function connect(c: User, a: User) {
	await sendAthleteRequest(t.db, c, `${a.name}#${a.tag}`, null);
	const [req] = await listIncomingRequests(t.db, a.id);
	await respondToRequest(t.db, a, req.id, true);
}

const note = (over = {}) => ({
	athleteId: mia.id,
	area: 'wand',
	topic: 'leiter',
	date: '2026-11-20',
	text: 'Hüfte näher an die Wand',
	...over
});

beforeAll(async () => {
	t = await setupTestDb();
	coach = await t.user('Coach', 'coach');
	coach2 = await t.user('Co', 'coach');
	stranger = await t.user('Fremd', 'coach');
	mia = await t.user('Mia', 'athlete');
	leo = await t.user('Leo', 'athlete');
	await connect(coach, mia);
	await connect(coach2, mia);
	await connect(coach, leo);
}, 30_000);

afterAll(async () => {
	await t?.dispose();
});

describe('Coach-Notizen', () => {
	it('lesen: nur die Person selbst und verbundene Coaches', async () => {
		expect(await canReadNotes(t.db, mia, mia.id)).toBe(true);
		expect(await canReadNotes(t.db, coach, mia.id)).toBe(true);
		expect(await canReadNotes(t.db, leo, mia.id)).toBe(false);
		expect(await canReadNotes(t.db, stranger, mia.id)).toBe(false);
	});

	it('schreiben: nur verbundene Coaches, mit Verlauf und Benachrichtigung', async () => {
		await expect(addNote(t.db, mia, note())).rejects.toThrow(UserError);
		await expect(addNote(t.db, stranger, note())).rejects.toThrow(UserError);
		await expect(addNote(t.db, coach, note({ topic: 'quatsch' }))).rejects.toThrow(/Thema/);
		await expect(addNote(t.db, coach, note({ date: '2999-01-01' }))).rejects.toThrow(/Zukunft/);
		await addNote(t.db, coach, note());
		await addNote(t.db, coach2, note({ date: '2026-11-27', text: 'Besser!' }));
		await addNote(t.db, coach, note({ area: 'kraft', topic: 'sonstiges', text: 'Core' }));
		const notes = await listNotes(t.db, mia.id);
		expect(notes.filter((n) => n.topic === 'leiter').map((n) => n.text)).toEqual([
			'Besser!',
			'Hüfte näher an die Wand'
		]);
		expect(await listNotes(t.db, leo.id)).toHaveLength(0);
		const notif = await listNotifications(t.db, mia.id);
		expect(notif.some((n) => n.type === 'note_added' && n.data.topic === 'Leiter')).toBe(true);
	});

	it('bearbeiten/löschen nur eigene Notizen', async () => {
		const [latest] = await listNotes(t.db, mia.id); // von coach2? nach Datum sortiert
		const own = (await listNotes(t.db, mia.id)).find((n) => n.coach_id === coach.id)!;
		const foreign = (await listNotes(t.db, mia.id)).find((n) => n.coach_id === coach2.id)!;
		expect(latest).toBeDefined();
		await expect(
			updateNote(t.db, coach, foreign.id, { date: '2026-11-20', text: 'x' })
		).rejects.toThrow(UserError);
		await updateNote(t.db, coach, own.id, { date: own.date, text: 'Neu formuliert' });
		expect((await listNotes(t.db, mia.id)).find((n) => n.id === own.id)?.text).toBe(
			'Neu formuliert'
		);
		await expect(deleteNote(t.db, coach2, own.id)).rejects.toThrow(UserError);
		await deleteNote(t.db, coach, own.id);
	});
});

describe('Kraftwerte', () => {
	it('1RM und Arbeitssätze mit Prüfung', async () => {
		const v = (over = {}) => ({
			athleteId: mia.id,
			exercise: 'squats',
			kind: '1rm',
			weightKg: 100,
			reps: null as number | null,
			date: '2026-11-01',
			...over
		});
		await expect(addStrengthValue(t.db, mia, v())).rejects.toThrow(UserError);
		await expect(addStrengthValue(t.db, coach, v({ exercise: 'sonstiges' }))).rejects.toThrow(
			/Übung/
		);
		await expect(addStrengthValue(t.db, coach, v({ weightKg: 0 }))).rejects.toThrow(/Gewicht/);
		await expect(addStrengthValue(t.db, coach, v({ kind: 'workset' }))).rejects.toThrow(
			/Wiederholungen/
		);
		await addStrengthValue(t.db, coach, v());
		await addStrengthValue(t.db, coach, v({ weightKg: 105, date: '2026-11-20' }));
		const ws = await addStrengthValue(t.db, coach, v({ kind: 'workset', weightKg: 70, reps: 6 }));
		await addStrengthValue(
			t.db,
			coach,
			v({ exercise: 'klimmzuege', kind: 'workset', weightKg: 0, reps: 10 })
		);
		const values = await listStrengthValues(t.db, mia.id);
		expect(
			values.filter((x) => x.exercise === 'squats' && x.kind === '1rm').map((x) => x.weight_kg)
		).toEqual([105, 100]);
		await expect(deleteStrengthValue(t.db, coach2, ws)).rejects.toThrow(UserError);
		await deleteStrengthValue(t.db, coach, ws);
		expect((await listStrengthValues(t.db, mia.id)).some((x) => x.id === ws)).toBe(false);
	});

	it('Übersicht für Coaches', async () => {
		const o = await notesOverview(t.db, coach.id);
		expect(o.map((a) => a.name).sort()).toEqual(['Leo', 'Mia']);
		expect(o.find((a) => a.name === 'Mia')?.note_count).toBeGreaterThan(0);
	});
});
