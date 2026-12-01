import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UserError } from '../errors.ts';
import { setupTestDb } from '../testing/db.ts';
import {
	canEditEvent,
	canViewEvent,
	createExercise,
	createTraining,
	deleteEvent,
	getEvent,
	getEventExercises,
	lastExerciseValues,
	listVisibleEvents,
	updateTraining,
	type TrainingInput
} from './events.ts';
import {
	createGroup,
	listIncomingRequests,
	respondToRequest,
	sendAthleteRequest,
	sendCoCoachRequest
} from './team.ts';
import type { User } from './users.ts';

let t: Awaited<ReturnType<typeof setupTestDb>>;
let coach: User, cocoach: User, stranger: User, mia: User, leo: User, ext: User;
let groupId: string;

async function connect(c: User, a: User, g: string | null) {
	await sendAthleteRequest(t.db, c, `${a.name}#${a.tag}`, g);
	const [req] = await listIncomingRequests(t.db, a.id);
	await respondToRequest(t.db, a, req.id, true);
}

const base = (over: Partial<TrainingInput> = {}): TrainingInput => ({
	groupId,
	category: 'wand',
	title: '',
	location: 'Halle',
	date: '2026-12-01',
	startTime: '18:00',
	endTime: '20:00',
	plan: 'Starts',
	allAthletes: true,
	athleteIds: [],
	exercises: [],
	extraDates: [],
	...over
});

beforeAll(async () => {
	t = await setupTestDb();
	coach = await t.user('Coach', 'coach');
	cocoach = await t.user('Co', 'coach');
	stranger = await t.user('Fremd', 'coach');
	mia = await t.user('Mia', 'athlete');
	leo = await t.user('Leo', 'athlete');
	ext = await t.user('Ext', 'athlete');
	groupId = await createGroup(t.db, coach, 'Kader');
	await connect(coach, mia, groupId);
	await connect(coach, leo, groupId);
	await connect(coach, ext, null); // verbunden, aber nicht in der Gruppe
	await sendCoCoachRequest(t.db, coach, groupId, `${cocoach.name}#${cocoach.tag}`);
	const [req] = await listIncomingRequests(t.db, cocoach.id);
	await respondToRequest(t.db, cocoach, req.id, true);
}, 30_000);

afterAll(async () => {
	await t?.dispose();
});

describe('Trainings anlegen', () => {
	it('nur Coaches der Gruppe', async () => {
		await expect(createTraining(t.db, mia, base())).rejects.toThrow(UserError);
		await expect(createTraining(t.db, stranger, base())).rejects.toThrow(UserError);
		await expect(createTraining(t.db, cocoach, base())).resolves.toHaveLength(1);
	});

	it('nur Athlet:innen der Gruppe bzw. verbundene bei Einzeltraining', async () => {
		await expect(
			createTraining(t.db, coach, base({ allAthletes: false, athleteIds: [ext.id] }))
		).rejects.toThrow(/dieser Gruppe/);
		await expect(
			createTraining(t.db, coach, base({ groupId: null, allAthletes: false, athleteIds: [ext.id] }))
		).resolves.toHaveLength(1);
		await expect(
			createTraining(
				t.db,
				stranger,
				base({ groupId: null, allAthletes: false, athleteIds: [ext.id] })
			)
		).rejects.toThrow(UserError);
	});

	it('prüft Uhrzeiten und legt weitere Termine an', async () => {
		await expect(createTraining(t.db, coach, base({ endTime: '17:00' }))).rejects.toThrow(/Ende/);
		const ids = await createTraining(
			t.db,
			coach,
			base({ date: '2026-12-08', extraDates: ['2026-12-15', '2026-12-22'] })
		);
		expect(ids).toHaveLength(3);
	});
});

describe('Sichtbarkeit', () => {
	it('Gruppenmitglieder sehen alle Gruppentrainings, Fremde nicht', async () => {
		const [id] = await createTraining(
			t.db,
			coach,
			base({ date: '2026-12-02', allAthletes: false, athleteIds: [leo.id] })
		);
		const ev = (await getEvent(t.db, id))!;
		expect(await canViewEvent(t.db, mia, ev)).toBe(true); // nicht zugewiesen, aber in der Gruppe
		expect(await canViewEvent(t.db, ext, ev)).toBe(false);
		expect(await canViewEvent(t.db, stranger, ev)).toBe(false);
		const visible = await listVisibleEvents(t.db, mia, '2026-12-02', '2026-12-02');
		expect(visible.map((e) => e.id)).toContain(id);
		expect(await listVisibleEvents(t.db, stranger, '2026-12-01', '2026-12-31')).toHaveLength(0);
	});

	it('Einzeltrainings sehen nur Ersteller:in und Zugewiesene', async () => {
		const [id] = await createTraining(
			t.db,
			coach,
			base({ groupId: null, date: '2026-12-03', allAthletes: false, athleteIds: [ext.id] })
		);
		const ev = (await getEvent(t.db, id))!;
		expect(await canViewEvent(t.db, ext, ev)).toBe(true);
		expect(await canViewEvent(t.db, mia, ev)).toBe(false);
		expect(await canViewEvent(t.db, cocoach, ev)).toBe(false);
	});
});

describe('Bearbeiten und Löschen', () => {
	it('Coaches der Gruppe dürfen, Athlet:innen nicht', async () => {
		const [id] = await createTraining(t.db, coach, base({ date: '2026-12-04' }));
		const ev = (await getEvent(t.db, id))!;
		expect(await canEditEvent(t.db, cocoach, ev)).toBe(true);
		expect(await canEditEvent(t.db, mia, ev)).toBe(false);
		await expect(updateTraining(t.db, mia, id, base())).rejects.toThrow(UserError);
		await updateTraining(t.db, cocoach, id, base({ title: 'Starts', date: '2026-12-05' }));
		expect((await getEvent(t.db, id))?.title).toBe('Starts');
		await expect(deleteEvent(t.db, mia, id)).rejects.toThrow(UserError);
		await deleteEvent(t.db, coach, id);
		expect(await getEvent(t.db, id)).toBeNull();
	});
});

describe('Kraft-Übungen', () => {
	it('Standard- und eigene Übungen, fremde nicht', async () => {
		const own = await createExercise(t.db, coach, 'Bulgarian Split Squats');
		expect((await createExercise(t.db, coach, 'bulgarian split squats')).id).toBe(own.id);
		expect((await createExercise(t.db, coach, 'squats')).id).toBe('std-squats');
		const foreign = await createExercise(t.db, stranger, 'Geheimübung');
		// Athlet:innen haben eine eigene kleine Übungsliste
		expect((await createExercise(t.db, mia, 'Hack')).standard).toBe(false);

		const ex = (exerciseId: string) => ({
			exerciseId,
			sets: 4,
			reps: '6',
			restSeconds: 180,
			weightKg: 70
		});
		const [id] = await createTraining(
			t.db,
			coach,
			base({ category: 'kraft', exercises: [ex('std-bankdruecken'), ex(own.id)] })
		);
		const list = await getEventExercises(t.db, id);
		expect(list.map((e) => e.name)).toEqual(['Bankdrücken', 'Bulgarian Split Squats']);
		await expect(
			createTraining(t.db, coach, base({ category: 'kraft', exercises: [ex(foreign.id)] }))
		).rejects.toThrow(/Unbekannte Übung/);
		await expect(
			createTraining(
				t.db,
				coach,
				base({ category: 'kraft', exercises: [{ ...ex(own.id), sets: 99 }] })
			)
		).rejects.toThrow(/Sätze/);
	});
});

describe('Werte vom letzten Mal', () => {
	it('liefert pro Übung die zuletzt gespeicherten Werte', async () => {
		const ex = (weightKg: number, restSeconds: number) => ({
			exerciseId: 'std-kreuzheben',
			sets: 5,
			reps: '3',
			restSeconds,
			weightKg
		});
		await createTraining(
			t.db,
			coach,
			base({ category: 'kraft', date: '2026-12-10', exercises: [ex(100, 180)] })
		);
		const [later] = await createTraining(
			t.db,
			coach,
			base({ category: 'kraft', date: '2026-12-03', exercises: [ex(105, 240)] })
		);
		// zuletzt bearbeitet gewinnt – unabhängig vom Trainingsdatum
		expect((await lastExerciseValues(t.db, coach.id))['std-kreuzheben']).toMatchObject({
			weightKg: 105,
			restSeconds: 240
		});
		// Co-Coach der Gruppe bekommt dieselben Vorschläge
		expect((await lastExerciseValues(t.db, cocoach.id))['std-kreuzheben']?.weightKg).toBe(105);
		expect(await lastExerciseValues(t.db, stranger.id)).toEqual({});
		void later;
	});
});

describe('Mehrere Gruppen', () => {
	it('legt pro Gruppe einen Eintrag an – alles oder nichts', async () => {
		const second = await createGroup(t.db, coach, 'Nachwuchs');
		const foreign = await createGroup(t.db, stranger, 'Fremdgruppe');
		const ids = await createTraining(
			t.db,
			coach,
			base({
				date: '2026-12-20',
				extraDates: ['2026-12-27'],
				extraGroups: [{ groupId: second, allAthletes: true, athleteIds: [] }]
			})
		);
		expect(ids).toHaveLength(4); // 2 Gruppen × 2 Termine
		const groupsOf = await Promise.all(ids.map(async (id) => (await getEvent(t.db, id))?.group_id));
		expect(new Set(groupsOf)).toEqual(new Set([groupId, second]));

		await expect(
			createTraining(
				t.db,
				coach,
				base({ extraGroups: [{ groupId, allAthletes: true, athleteIds: [] }] })
			)
		).rejects.toThrow(/nur einmal/);

		const before = await listVisibleEvents(t.db, coach, '2026-12-21', '2026-12-21');
		await expect(
			createTraining(
				t.db,
				coach,
				base({
					date: '2026-12-21',
					extraGroups: [{ groupId: foreign, allAthletes: true, athleteIds: [] }]
				})
			)
		).rejects.toThrow(UserError);
		expect(await listVisibleEvents(t.db, coach, '2026-12-21', '2026-12-21')).toHaveLength(
			before.length
		);
	});
});

describe('Eigene Trainings von Athlet:innen', () => {
	it('nur für sich selbst, sichtbar für die eigenen Coaches', async () => {
		// Gruppentraining: nicht erlaubt
		await expect(createTraining(t.db, mia, base())).rejects.toThrow(/nur Coaches/);
		// andere Personen werden ignoriert → immer nur für sich selbst
		const [id] = await createTraining(
			t.db,
			mia,
			base({ groupId: null, allAthletes: false, athleteIds: [leo.id], date: '2026-12-03' })
		);
		const ev = (await getEvent(t.db, id))!;
		expect(ev.group_id).toBeNull();
		expect(ev.created_by).toBe(mia.id);
		const seen = async (u: User) =>
			(await listVisibleEvents(t.db, u, '2026-12-03', '2026-12-03')).some((e) => e.id === id);
		expect(await seen(mia)).toBe(true);
		expect(await seen(coach)).toBe(true); // verbundener Coach
		expect(await canViewEvent(t.db, coach, ev)).toBe(true);
		expect(await seen(leo)).toBe(false); // gleiche Gruppe, aber privat
		expect(await canViewEvent(t.db, leo, ev)).toBe(false);
		expect(await seen(stranger)).toBe(false);

		// bearbeiten/löschen: nur Mia selbst
		expect(await canEditEvent(t.db, mia, ev)).toBe(true);
		expect(await canEditEvent(t.db, coach, ev)).toBe(false);
		await updateTraining(t.db, mia, id, base({ groupId: null, title: 'Eigenes', athleteIds: [] }));
		expect((await getEvent(t.db, id))!.title).toBe('Eigenes');
		await expect(deleteEvent(t.db, leo, id)).rejects.toThrow(UserError);
		await deleteEvent(t.db, mia, id);
		expect(await getEvent(t.db, id)).toBeNull();
	});

	it('Trainings der Coaches bleiben für Athlet:innen schreibgeschützt', async () => {
		const [id] = await createTraining(t.db, coach, base({ date: '2026-12-04' }));
		await expect(updateTraining(t.db, mia, id, base({ title: 'X' }))).rejects.toThrow(UserError);
		await expect(deleteEvent(t.db, mia, id)).rejects.toThrow(UserError);
	});
});
