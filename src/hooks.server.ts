import type { Handle } from '@sveltejs/kit/hooks';
import { ensureMigrated } from '#lib/server/db/migrate.ts';
import { db } from '#lib/server/env.ts';

export const handle: Handle = async ({ event, resolve }) => {
	await ensureMigrated(db());

	const theme = event.cookies.get('theme') === 'light' ? 'light' : 'dark';
	event.locals.theme = theme;

	return resolve(event, {
		transformPageChunk: ({ html }) => html.replace('%theme%', theme)
	});
};
