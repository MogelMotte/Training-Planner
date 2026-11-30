import { rateLimit } from '#lib/server/ratelimit.ts';
import { field } from '#lib/server/form.ts';
import { error, fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { requireCoach } from '#lib/server/guard.ts';
import { canManageGroup } from '#lib/server/permissions.ts';
import {
	addAthleteToGroup,
	deleteGroup,
	getGroup,
	listConnectedAthletes,
	listGroupMembers,
	listOutgoingRequests,
	removeFromGroup,
	renameGroup,
	sendCoCoachRequest
} from '#lib/server/repo/team.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, params }) => {
	const coach = requireCoach(locals, url);
	const database = db();
	const group = await getGroup(database, params.id);
	if (!group || !(await canManageGroup(database, coach, params.id)))
		error(404, 'Gruppe nicht gefunden.');

	const [members, connected, outgoing] = await Promise.all([
		listGroupMembers(database, params.id),
		listConnectedAthletes(database, coach.id),
		listOutgoingRequests(database, coach.id)
	]);
	const memberIds = new Set(members.map((m) => m.id));
	return {
		group,
		isOwner: group.owner_id === coach.id,
		members,
		addable: connected.filter((a) => !memberIds.has(a.id)),
		pendingCoaches: outgoing.filter((r) => r.kind === 'cocoach' && r.group_id === params.id)
	};
};

async function run(action: string, fn: () => Promise<unknown>, success: string) {
	try {
		await fn();
		return { action, success };
	} catch (err) {
		const message = userMessage(err);
		if (message) return fail(400, { action, message });
		throw err;
	}
}

export const actions: Actions = {
	add: async ({ request, locals, params }) => {
		const coach = requireCoach(locals);
		const form = await request.formData();
		const ids = form.getAll('athleteId').map(String).filter(Boolean);
		if (!ids.length)
			return fail(400, { action: 'add', message: 'Bitte wähl mindestens eine Person aus.' });
		return run(
			'add',
			async () => {
				for (const id of ids) await addAthleteToGroup(db(), coach, params.id, id);
			},
			ids.length === 1 ? 'Hinzugefügt.' : `${ids.length} Personen hinzugefügt.`
		);
	},

	remove: async ({ request, locals, params }) => {
		const coach = requireCoach(locals);
		const id = field(await request.formData(), 'userId');
		return run(
			'members',
			() => removeFromGroup(db(), coach, params.id, id),
			'Aus der Gruppe entfernt.'
		);
	},

	rename: async ({ request, locals, params }) => {
		const coach = requireCoach(locals);
		const name = field(await request.formData(), 'name');
		return run('rename', () => renameGroup(db(), coach, params.id, name), 'Name gespeichert.');
	},

	inviteCoach: async ({ request, locals, params }) => {
		const coach = requireCoach(locals);
		await rateLimit('action', `invite:${coach.id}`);
		const id = field(await request.formData(), 'riotId');
		return run(
			'coach',
			() => sendCoCoachRequest(db(), coach, params.id, id),
			'Einladung gesendet. Sobald sie angenommen ist, ist die Person Coach dieser Gruppe.'
		);
	},

	delete: async ({ locals, params }) => {
		const coach = requireCoach(locals);
		const result = await run('delete', () => deleteGroup(db(), coach, params.id), '');
		if ('success' in result) redirect(303, '/team');
		return result;
	}
};
