import { fail } from '@sveltejs/kit';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { field } from '#lib/server/form.ts';
import { requireUser } from '#lib/server/guard.ts';
import { rateLimit } from '#lib/server/ratelimit.ts';
import {
	NeedsSessionError,
	claimLane,
	leaveConnection,
	listPool,
	myConnections,
	setRecordingHidden,
	unclaimLane
} from '#lib/server/repo/stations.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, depends }) => {
	depends('app:aufnahmen');
	const user = requireUser(locals, url);
	const database = db();
	const [recordings, connections] = await Promise.all([
		listPool(database, user),
		myConnections(database, user)
	]);
	return { recordings, connections, now: Date.now() };
};

export const actions: Actions = {
	claim: async ({ request, locals, url }) => {
		const user = requireUser(locals, url);
		const f = await request.formData();
		const recordingId = field(f, 'recordingId');
		const lane = Number(field(f, 'lane'));
		const athleteId = field(f, 'athleteId');
		try {
			await rateLimit('action', `claim:${user.id}`);
			const res = await claimLane(db(), user, {
				recordingId,
				lane,
				athleteId,
				claimKey: field(f, 'claimKey'),
				eventId: field(f, 'eventId') || null
			});
			return { action: 'claim', recordingId, lane, claimed: res };
		} catch (err) {
			if (err instanceof NeedsSessionError)
				return fail(409, {
					action: 'claim',
					recordingId,
					lane,
					athleteId,
					message: err.message,
					sessions: err.sessions
				});
			return fail(400, { action: 'claim', recordingId, lane, message: userMessage(err) });
		}
	},
	unclaim: async ({ request, locals, url }) => {
		const user = requireUser(locals, url);
		const f = await request.formData();
		const recordingId = field(f, 'recordingId');
		const lane = Number(field(f, 'lane'));
		try {
			await unclaimLane(db(), user, { recordingId, lane });
			return { action: 'unclaim', recordingId, lane };
		} catch (err) {
			return fail(400, { action: 'unclaim', recordingId, lane, message: userMessage(err) });
		}
	},
	hide: async ({ request, locals, url }) => {
		const user = requireUser(locals, url);
		const f = await request.formData();
		const recordingId = field(f, 'recordingId');
		const hidden = field(f, 'hidden') !== '0';
		try {
			await setRecordingHidden(db(), user, recordingId, hidden);
			return { action: 'hide', recordingId, hidden };
		} catch (err) {
			return fail(400, { action: 'hide', recordingId, message: userMessage(err) });
		}
	},
	leave: async ({ request, locals, url }) => {
		const user = requireUser(locals, url);
		const f = await request.formData();
		try {
			await leaveConnection(db(), user, field(f, 'id'));
			return { action: 'leave' };
		} catch (err) {
			return fail(400, { action: 'leave', message: userMessage(err) });
		}
	}
};
