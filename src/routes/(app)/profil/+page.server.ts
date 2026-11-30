import { field } from '#lib/server/form.ts';
import { fail } from '@sveltejs/kit';
import { normalizeName, normalizeTag, validateName, validateTag } from '#lib/riot-id.ts';
import { hashPassword, validatePassword, verifyPassword } from '#lib/server/auth/password.ts';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { requireUser } from '#lib/server/guard.ts';
import {
	listNotifications,
	markAllRead,
	notificationText
} from '#lib/server/repo/notifications.ts';
import {
	disconnect,
	leaveGroup,
	listConnectedCoaches,
	listIncomingRequests,
	listMyGroups,
	respondToRequest
} from '#lib/server/repo/team.ts';
import {
	getPasswordHash,
	isUniqueError,
	riotIdTaken,
	updatePassword,
	updateRiotId,
	updateRole
} from '#lib/server/repo/users.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = requireUser(locals, url);
	const database = db();
	const [requests, notifications, coaches, groups] = await Promise.all([
		listIncomingRequests(database, user.id),
		listNotifications(database, user.id, 20),
		listConnectedCoaches(database, user.id),
		listMyGroups(database, user.id)
	]);
	if (notifications.some((n) => n.read_at === null)) await markAllRead(database, user.id);
	return {
		requests,
		notifications: notifications.map((n) => ({
			id: n.id,
			text: notificationText(n),
			created_at: n.created_at,
			unread: n.read_at === null
		})),
		coaches,
		groups
	};
};

/** Führt eine Team-Aktion aus und wandelt UserErrors in eine Formular-Fehlermeldung um. */
async function run(action: string, fn: () => Promise<unknown>, success?: string) {
	try {
		await fn();
		return { action, success: success ?? null };
	} catch (err) {
		const message = userMessage(err);
		if (message) return fail(400, { action, message });
		throw err;
	}
}

export const actions: Actions = {
	accept: async ({ request, locals }) => {
		const user = requireUser(locals);
		const id = field(await request.formData(), 'id');
		return run('request', () => respondToRequest(db(), user, id, true), 'Anfrage angenommen.');
	},

	decline: async ({ request, locals }) => {
		const user = requireUser(locals);
		const id = field(await request.formData(), 'id');
		return run('request', () => respondToRequest(db(), user, id, false), 'Anfrage abgelehnt.');
	},

	disconnect: async ({ request, locals }) => {
		const user = requireUser(locals);
		const id = field(await request.formData(), 'id');
		return run('team', () => disconnect(db(), user, id), 'Verbindung gelöst.');
	},

	leave: async ({ request, locals }) => {
		const user = requireUser(locals);
		const id = field(await request.formData(), 'id');
		return run('team', () => leaveGroup(db(), user, id), 'Gruppe verlassen.');
	},

	updateId: async ({ request, locals }) => {
		const user = requireUser(locals);
		const form = await request.formData();
		const name = normalizeName(field(form, 'name'));
		const tag = normalizeTag(field(form, 'tag'));
		const problem = validateName(name) ?? validateTag(tag);
		if (problem) return fail(400, { action: 'id', message: problem });
		const database = db();
		if (await riotIdTaken(database, name, tag, user.id))
			return fail(400, { action: 'id', message: `Die ID ${name}#${tag} ist schon vergeben.` });
		try {
			await updateRiotId(database, user.id, name, tag);
		} catch (err) {
			if (isUniqueError(err))
				return fail(400, { action: 'id', message: `Die ID ${name}#${tag} ist schon vergeben.` });
			throw err;
		}
		return { action: 'id', success: `Deine ID ist jetzt ${name}#${tag}.` };
	},

	updateRole: async ({ request, locals }) => {
		const user = requireUser(locals);
		const role = field(await request.formData(), 'role');
		if (role !== 'athlete' && role !== 'coach')
			return fail(400, { action: 'role', message: 'Ungültige Rolle.' });
		await updateRole(db(), user.id, role);
		return {
			action: 'role',
			success: role === 'coach' ? 'Du bist jetzt Coach.' : 'Du bist jetzt Athlet:in.'
		};
	},

	changePassword: async ({ request, locals }) => {
		const user = requireUser(locals);
		const form = await request.formData();
		const current = field(form, 'current');
		const next = field(form, 'next');
		const database = db();
		const hash = await getPasswordHash(database, user.id);
		if (!hash || !(await verifyPassword(current, hash)))
			return fail(400, { action: 'password', message: 'Das aktuelle Passwort ist falsch.' });
		const problem = validatePassword(next);
		if (problem) return fail(400, { action: 'password', message: problem });
		await updatePassword(database, user.id, await hashPassword(next));
		return { action: 'password', success: 'Passwort geändert.' };
	}
};
