import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UserError } from '../errors.ts';
import { setupTestDb } from '../testing/db.ts';
import { createExercise } from './events.ts';
import { deletePreset, getOwnPreset, listPresets, listWallPresets, savePreset } from './presets.ts';
import type { User } from './users.ts';

let t: Awaited<ReturnType<typeof setupTestDb>>;
let coach: User, other: User, mia: User;

beforeAll(async () => {
	t = await setupTestDb();
	coach = await t.user('Coach', 'coach');
	other = await t.user('Fremd', 'coach');
	mia = await t.user('Mia', 'athlete');
});

afterAll(async () => {
	await t?.dispose();
});

const ex = (exerciseId: string, sets = 4) => ({
	exerciseId,
	sets,
	reps: '6',
	restSeconds: 180,
	weightKg: 70
});

describe('Kraft-Vorlagen', () => {
	it('selbst anlegen, übernehmen, überschreiben, löschen', async () => {
		const p = await savePreset(t.db, coach, {
			name: '  Kraft   1 ',
			exercises: [ex('std-bankdruecken'), ex('std-squats', 5)]
		});
		expect(p.name).toBe('Kraft 1');
		expect(await listPresets(t.db, coach.id)).toEqual([
			{ id: p.id, name: 'Kraft 1', exercises: [ex('std-bankdruecken'), ex('std-squats', 5)] }
		]);
		// gleicher Name (egal welche Schreibweise) → Fehler; überschreiben mit ID geht
		await expect(
			savePreset(t.db, coach, { name: 'kraft 1', exercises: [ex('std-squats')] })
		).rejects.toThrow(/gibt es schon/);
		await savePreset(t.db, coach, { id: p.id, name: 'Kraft 1', exercises: [ex('std-squats', 3)] });
		expect((await listPresets(t.db, coach.id))[0].exercises).toEqual([ex('std-squats', 3)]);
		// andere sehen und ändern sie nicht
		expect(await listPresets(t.db, other.id)).toEqual([]);
		await expect(
			savePreset(t.db, other, { id: p.id, name: 'X', exercises: [ex('std-squats')] })
		).rejects.toThrow(UserError);
		await expect(deletePreset(t.db, other, p.id)).rejects.toThrow(UserError);
		await deletePreset(t.db, coach, p.id);
		expect(await listPresets(t.db, coach.id)).toEqual([]);
	});

	it('nur eigene bzw. Standard-Übungen, gültige Werte, Name und Übungen nötig', async () => {
		const foreign = await createExercise(t.db, other, 'Geheimübung');
		await expect(
			savePreset(t.db, coach, { name: 'A', exercises: [ex(foreign.id)] })
		).rejects.toThrow(/Unbekannte Übung/);
		await expect(
			savePreset(t.db, coach, { name: '', exercises: [ex('std-squats')] })
		).rejects.toThrow(/Namen/);
		await expect(savePreset(t.db, coach, { name: 'Leer', exercises: [] })).rejects.toThrow(
			/mindestens eine Übung/
		);
		await expect(
			savePreset(t.db, coach, { name: 'B', exercises: [{ ...ex('std-squats'), sets: 99 }] })
		).rejects.toThrow(/Sätze/);
		// auch Athlet:innen können eigene Vorlagen anlegen
		const own = await createExercise(t.db, mia, 'Klimmzug eng');
		const p = await savePreset(t.db, mia, { name: 'Kraft 1', exercises: [ex(own.id)] });
		expect((await listPresets(t.db, mia.id)).map((x) => x.id)).toEqual([p.id]);
	});

	it('Wand-Vorlagen: Läufe, Starts, Parts – getrennt von Kraft, gleicher Name erlaubt', async () => {
		const items = [
			{ type: 'lauf', section: null, count: 5, note: 'volle Pause' },
			{ type: 'start', section: null, count: 6, note: null },
			{ type: 'part', section: 'oben', count: 4, note: '' }
		];
		await savePreset(t.db, coach, { name: 'Training A', exercises: [ex('std-squats')] });
		const w = await savePreset(t.db, coach, { name: 'Training A', kind: 'wand', items });
		expect(w.items).toEqual([
			{ type: 'lauf', section: null, count: 5, note: 'volle Pause' },
			{ type: 'start', section: null, count: 6, note: null },
			{ type: 'part', section: 'oben', count: 4, note: null }
		]);
		expect((await listWallPresets(t.db, coach.id)).map((p) => p.name)).toEqual(['Training A']);
		expect((await listPresets(t.db, coach.id)).map((p) => p.name)).toContain('Training A');
		expect(await getOwnPreset(t.db, coach.id, w.id)).toMatchObject({
			kind: 'wand',
			name: 'Training A'
		});
		expect(await getOwnPreset(t.db, other.id, w.id)).toBeNull();
		// Part ohne Bereich, falsche Anzahl, leere Vorlage
		await expect(
			savePreset(t.db, coach, { name: 'X', kind: 'wand', items: [{ type: 'part', count: 2 }] })
		).rejects.toThrow(/Bereich/);
		await expect(
			savePreset(t.db, coach, { name: 'X', kind: 'wand', items: [{ type: 'lauf', count: 0 }] })
		).rejects.toThrow(/Anzahl/);
		await expect(savePreset(t.db, coach, { name: 'X', kind: 'wand', items: [] })).rejects.toThrow(
			/Baustein/
		);
	});
});
