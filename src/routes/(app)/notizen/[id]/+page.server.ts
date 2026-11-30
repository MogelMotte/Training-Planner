import { error, fail } from '@sveltejs/kit';
import { db } from '#lib/server/env.ts';
import { userMessage } from '#lib/server/errors.ts';
import { field } from '#lib/server/form.ts';
import { requireUser } from '#lib/server/guard.ts';
import {
	addNote,
	addStrengthValue,
	canReadNotes,
	deleteNote,
	deleteStrengthValue,
	listNotes,
	listStrengthValues,
	updateNote
} from '#lib/server/repo/coach-notes.ts';
import { findUserById } from '#lib/server/repo/users.ts';
import { isCoachOf } from '#lib/server/permissions.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url, params }) => {
	const user = requireUser(locals, url);
	const database = db();
	if (!(await canReadNotes(database, user, params.id))) error(404, 'Keine Notizen gefunden.');
	const athlete = await findUserById(database, params.id);
	if (!athlete) error(404, 'Keine Notizen gefunden.');
	const [notes, values, canWrite] = await Promise.all([
		listNotes(database, params.id),
		listStrengthValues(database, params.id),
		user.role === 'coach' ? isCoachOf(database, user.id, params.id) : Promise.resolve(false)
	]);
	return {
		athlete: { id: athlete.id, name: athlete.name, tag: athlete.tag },
		isSelf: athlete.id === user.id,
		canWrite,
		me: user.id,
		notes,
		values
	};
};

async function run(action: string, fn: () => Promise<unknown>, extra: Record<string, string> = {}) {
	try {
		await fn();
		return { action, ok: true, ...extra };
	} catch (err) {
		const message = userMessage(err);
		if (message) return fail(400, { action, message, ...extra });
		throw err;
	}
}

export const actions: Actions = {
	addNote: async ({ request, locals, params }) => {
		const user = requireUser(locals);
		const f = await request.formData();
		const topic = `${field(f, 'area')}:${field(f, 'topic')}`;
		return run(
			'addNote',
			() =>
				addNote(db(), user, {
					athleteId: params.id,
					area: field(f, 'area'),
					topic: field(f, 'topic'),
					date: field(f, 'date'),
					text: field(f, 'text')
				}),
			{ topic }
		);
	},
	updateNote: async ({ request, locals }) => {
		const user = requireUser(locals);
		const f = await request.formData();
		const id = field(f, 'id');
		return run(
			'updateNote',
			() => updateNote(db(), user, id, { date: field(f, 'date'), text: field(f, 'text') }),
			{ id }
		);
	},
	deleteNote: async ({ request, locals }) => {
		const user = requireUser(locals);
		const id = field(await request.formData(), 'id');
		return run('deleteNote', () => deleteNote(db(), user, id), { id });
	},
	addValue: async ({ request, locals, params }) => {
		const user = requireUser(locals);
		const f = await request.formData();
		const exercise = field(f, 'exercise');
		const kind = field(f, 'kind');
		const reps = field(f, 'reps');
		return run(
			'addValue',
			() =>
				addStrengthValue(db(), user, {
					athleteId: params.id,
					exercise,
					kind,
					weightKg: Number(field(f, 'weight').replace(',', '.')),
					reps: reps ? Number(reps) : null,
					date: field(f, 'date')
				}),
			{ exercise, kind }
		);
	},
	deleteValue: async ({ request, locals }) => {
		const user = requireUser(locals);
		const id = field(await request.formData(), 'id');
		return run('deleteValue', () => deleteStrengthValue(db(), user, id), { id });
	}
};
