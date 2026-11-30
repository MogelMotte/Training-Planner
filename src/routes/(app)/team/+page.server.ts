import { rateLimit } from '#lib/server/ratelimit.ts';
import { field } from '#lib/server/form.ts';
import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { requireCoach } from '#lib/server/guard.ts';
import { createResetLink } from '#lib/server/repo/password-reset.ts';
import {
	createGroup,
	disconnect,
	listConnectedAthletes,
	listMyGroups,
	listOutgoingRequests,
	sendAthleteRequest,
	withdrawRequest
} from '#lib/server/repo/team.ts';
import { storageUsage, totalStorage } from '#lib/server/repo/videos.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const coach = requireCoach(locals, url);
	const database = db();
	const [athletes, outgoing, groups] = await Promise.all([
		listConnectedAthletes(database, coach.id),
		listOutgoingRequests(database, coach.id),
		listMyGroups(database, coach.id)
	]);
	const coachGroups = groups.filter((g) => g.my_role === 'coach');

	// Welche meiner Gruppen hat welcher Athlet?
	const { results: memberships } = await database
		.prepare(
			`SELECT m.user_id, g.name FROM group_members m
			 JOIN training_groups g ON g.id = m.group_id
			 JOIN group_members me ON me.group_id = m.group_id AND me.user_id = ? AND me.role = 'coach'
			 WHERE m.role = 'athlete'`
		)
		.bind(coach.id)
		.all<{ user_id: string; name: string }>();
	const groupsOf = new Map<string, string[]>();
	for (const m of memberships)
		groupsOf.set(m.user_id, [...(groupsOf.get(m.user_id) ?? []), m.name]);

	const [usage, total] = await Promise.all([
		storageUsage(
			database,
			coachGroups.map((g) => g.id)
		),
		totalStorage(database)
	]);

	return {
		storage: { ...usage, total },
		athletes: athletes.map((a) => ({ ...a, groups: groupsOf.get(a.id) ?? [] })),
		outgoing,
		groups: coachGroups
	};
};

async function run<T>(action: string, fn: () => Promise<T>, success: (r: T) => string) {
	try {
		const r = await fn();
		return { action, success: success(r) };
	} catch (err) {
		const message = userMessage(err);
		if (message) return fail(400, { action, message });
		throw err;
	}
}

export const actions: Actions = {
	invite: async ({ request, locals }) => {
		const coach = requireCoach(locals);
		await rateLimit('action', `invite:${coach.id}`);
		const form = await request.formData();
		const id = field(form, 'riotId');
		const groupId = field(form, 'groupId') || null;
		try {
			const r = await sendAthleteRequest(db(), coach, id, groupId);
			const who = `${r.target.name}#${r.target.tag}`;
			return {
				action: 'invite',
				success: r.direct
					? `${who} wurde zur Gruppe hinzugefügt.`
					: `Anfrage an ${who} gesendet. Sobald die Anfrage angenommen ist, seid ihr verbunden.`
			};
		} catch (err) {
			const message = userMessage(err);
			if (message) return fail(400, { action: 'invite', message, riotId: id });
			throw err;
		}
	},

	withdraw: async ({ request, locals }) => {
		const coach = requireCoach(locals);
		const id = field(await request.formData(), 'id');
		return run(
			'outgoing',
			() => withdrawRequest(db(), coach, id),
			() => 'Anfrage zurückgezogen.'
		);
	},

	createGroup: async ({ request, locals }) => {
		const coach = requireCoach(locals);
		const name = field(await request.formData(), 'name');
		return run(
			'group',
			() => createGroup(db(), coach, name),
			() => `Gruppe „${name.trim()}“ erstellt.`
		);
	},

	disconnect: async ({ request, locals }) => {
		const coach = requireCoach(locals);
		const id = field(await request.formData(), 'id');
		return run(
			'athletes',
			() => disconnect(db(), coach, id),
			() => 'Verbindung gelöst.'
		);
	},

	resetLink: async ({ request, locals, url }) => {
		const coach = requireCoach(locals);
		const id = field(await request.formData(), 'id');
		try {
			const token = await createResetLink(db(), coach, id);
			return { action: 'reset', athleteId: id, link: `${url.origin}/passwort-reset/${token}` };
		} catch (err) {
			const message = userMessage(err);
			if (message) return fail(400, { action: 'athletes', message });
			throw err;
		}
	}
};
