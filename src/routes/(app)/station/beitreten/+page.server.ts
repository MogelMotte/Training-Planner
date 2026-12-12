import { fail } from '@sveltejs/kit';
import { todayISO } from '#lib/dates.ts';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { field } from '#lib/server/form.ts';
import { requireUser } from '#lib/server/guard.ts';
import { rateLimit } from '#lib/server/ratelimit.ts';
import {
	addableAthletes,
	createQuickSession,
	joinOptions,
	joinStation,
	leaveConnection,
	localTime,
	myConnections,
	stationForJoinToken
} from '#lib/server/repo/stations.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = requireUser(locals, url);
	const database = db();
	const code = url.searchParams.get('code') ?? '';
	let codeError: string | null = null;
	try {
		await stationForJoinToken(database, code);
	} catch (err) {
		codeError = userMessage(err);
	}
	const now = Date.now();
	const [options, connections, athletes] = await Promise.all([
		codeError ? null : joinOptions(database, user),
		myConnections(database, user),
		codeError ? [] : addableAthletes(database, user)
	]);
	// Vorschlag für ein neues Training: jetzt bis in zwei Stunden
	const start = localTime(now);
	const endH = Math.min(23, Number(start.slice(0, 2)) + 2);
	return {
		code,
		codeError,
		options,
		connections,
		athletes,
		newSession: {
			date: todayISO(new Date(now)),
			start,
			end: `${String(endH).padStart(2, '0')}:${start.slice(3)}`
		}
	};
};

export const actions: Actions = {
	join: async ({ request, locals, url }) => {
		const user = requireUser(locals, url);
		const f = await request.formData();
		try {
			await rateLimit('action', `join:${user.id}`);
			const res = await joinStation(db(), user, {
				token: field(f, 'code'),
				kind: field(f, 'kind'),
				groupId: field(f, 'groupId') || null,
				eventId: field(f, 'eventId'),
				athleteIds: f.getAll('athleteId').map(String)
			});
			return {
				action: 'join',
				joined: { expiresAt: res.expiresAt, added: 'added' in res ? res.added : null }
			};
		} catch (err) {
			return fail(400, { action: 'join', message: userMessage(err) });
		}
	},
	createSession: async ({ request, locals, url }) => {
		const user = requireUser(locals, url);
		const f = await request.formData();
		try {
			await rateLimit('action', `join:${user.id}`);
			const id = await createQuickSession(db(), user, {
				groupId: field(f, 'groupId') || null,
				date: field(f, 'date'),
				startTime: field(f, 'startTime'),
				endTime: field(f, 'endTime')
			});
			return { action: 'createSession', created: { id, groupId: field(f, 'groupId') || null } };
		} catch (err) {
			return fail(400, { action: 'createSession', message: userMessage(err) });
		}
	},
	leave: async ({ request, locals, url }) => {
		const user = requireUser(locals, url);
		const f = await request.formData();
		try {
			await leaveConnection(db(), user, field(f, 'id'));
			return { action: 'leave', left: true };
		} catch (err) {
			return fail(400, { action: 'leave', message: userMessage(err) });
		}
	}
};
