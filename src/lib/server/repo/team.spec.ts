import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { UserError } from '../errors.ts';
import { canManageGroup, canViewGroup, isCoachOf } from '../permissions.ts';
import { setupTestDb } from '../testing/db.ts';
import { createResetLink, consumeReset } from './password-reset.ts';
import {
	addAthleteToGroup,
	createGroup,
	disconnect,
	listIncomingRequests,
	listMyGroups,
	removeFromGroup,
	respondToRequest,
	sendAthleteRequest,
	sendCoCoachRequest,
	withdrawRequest
} from './team.ts';
import type { User } from './users.ts';

let t: Awaited<ReturnType<typeof setupTestDb>>;
let coach: User, coach2: User, mia: User, leo: User;

beforeAll(async () => {
	t = await setupTestDb();
	coach = await t.user('Coach', 'coach');
	coach2 = await t.user('Cotrainer', 'coach');
	mia = await t.user('Mia', 'athlete');
	leo = await t.user('Leo', 'athlete');
}, 30_000);

afterAll(async () => {
	await t?.dispose();
});

const id = (u: User) => `${u.name}#${u.tag}`;

describe('Coach-Anfragen', () => {
	it('Athlet kann nicht adden, Coach findet nur exakte IDs', async () => {
		await expect(sendAthleteRequest(t.db, mia, id(leo), null)).rejects.toThrow(UserError);
		await expect(sendAthleteRequest(t.db, coach, 'Mia', null)).rejects.toThrow(/Name#Tag/);
		await expect(sendAthleteRequest(t.db, coach, 'Mia#NOPE', null)).rejects.toThrow(/gefunden/);
		await expect(sendAthleteRequest(t.db, coach, id(coach2), null)).rejects.toThrow(/Coach/);
	});

	it('Anfrage → annehmen → verbunden, inkl. Gruppe; Groß-/Kleinschreibung egal', async () => {
		const groupId = await createGroup(t.db, coach, 'Kader');
		await sendAthleteRequest(t.db, coach, id(mia).toUpperCase(), groupId);
		await expect(sendAthleteRequest(t.db, coach, id(mia), null)).rejects.toThrow(/unterwegs/);
		expect(await isCoachOf(t.db, coach.id, mia.id)).toBe(false);

		const [req] = await listIncomingRequests(t.db, mia.id);
		expect(req.group_name).toBe('Kader');
		// Nur die eingeladene Person darf antworten
		await expect(respondToRequest(t.db, leo, req.id, true)).rejects.toThrow(UserError);
		await respondToRequest(t.db, mia, req.id, true);

		expect(await isCoachOf(t.db, coach.id, mia.id)).toBe(true);
		expect(await canViewGroup(t.db, mia, groupId)).toBe(true);
		expect(await canManageGroup(t.db, mia, groupId)).toBe(false);
		expect(await canManageGroup(t.db, coach, groupId)).toBe(true);
	});

	it('Ablehnen und Zurückziehen', async () => {
		await sendAthleteRequest(t.db, coach, id(leo), null);
		let [req] = await listIncomingRequests(t.db, leo.id);
		await respondToRequest(t.db, leo, req.id, false);
		expect(await isCoachOf(t.db, coach.id, leo.id)).toBe(false);

		await sendAthleteRequest(t.db, coach, id(leo), null);
		[req] = await listIncomingRequests(t.db, leo.id);
		await expect(withdrawRequest(t.db, coach2, req.id)).rejects.toThrow(UserError);
		await withdrawRequest(t.db, coach, req.id);
		expect(await listIncomingRequests(t.db, leo.id)).toHaveLength(0);
	});
});

describe('Gruppen', () => {
	it('nur verbundene Athleten können in die Gruppe', async () => {
		const groupId = await createGroup(t.db, coach, 'Nachwuchs');
		await expect(addAthleteToGroup(t.db, coach, groupId, leo.id)).rejects.toThrow(/verbunden/);
		await addAthleteToGroup(t.db, coach, groupId, mia.id);
		await expect(addAthleteToGroup(t.db, coach2, groupId, mia.id)).rejects.toThrow(UserError);
		await expect(createGroup(t.db, mia, 'Hack')).rejects.toThrow(UserError);
	});

	it('Co-Coach-Einladung', async () => {
		const groupId = await createGroup(t.db, coach, 'Elite');
		await sendCoCoachRequest(t.db, coach, groupId, id(coach2));
		const [req] = await listIncomingRequests(t.db, coach2.id);
		await respondToRequest(t.db, coach2, req.id, true);
		expect(await canManageGroup(t.db, coach2, groupId)).toBe(true);
		// Co-Coach darf keinen anderen Coach entfernen, aber der Ersteller schon
		await expect(removeFromGroup(t.db, coach2, groupId, coach.id)).rejects.toThrow(UserError);
		await removeFromGroup(t.db, coach, groupId, coach2.id);
		expect(await canManageGroup(t.db, coach2, groupId)).toBe(false);
	});

	it('Verbindung lösen entfernt Athlet aus den Gruppen des Coaches', async () => {
		await disconnect(t.db, mia, coach.id);
		expect(await isCoachOf(t.db, coach.id, mia.id)).toBe(false);
		const groups = await listMyGroups(t.db, mia.id);
		expect(groups).toHaveLength(0);
	});
});

describe('Passwort-Reset', () => {
	it('nur verbundener Coach kann Link erstellen; Link gilt nur einmal', async () => {
		await expect(createResetLink(t.db, coach, mia.id)).rejects.toThrow(UserError);
		await sendAthleteRequest(t.db, coach, id(leo), null);
		const [req] = await listIncomingRequests(t.db, leo.id);
		await respondToRequest(t.db, leo, req.id, true);
		const token = await createResetLink(t.db, coach, leo.id);
		expect(await consumeReset(t.db, token, 'neu')).toBe(leo.id);
		await expect(consumeReset(t.db, token, 'nochmal')).rejects.toThrow(/ungültig/);
	});
});
