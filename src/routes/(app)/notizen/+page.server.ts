import { redirect } from '@sveltejs/kit';
import { db } from '#lib/server/env.ts';
import { requireUser } from '#lib/server/guard.ts';
import { notesOverview } from '#lib/server/repo/coach-notes.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	const user = requireUser(locals, url);
	// Athlet:innen sehen direkt ihre eigenen Notizen
	if (user.role !== 'coach') redirect(307, `/notizen/${user.id}`);
	return { athletes: await notesOverview(db(), user.id) };
};
