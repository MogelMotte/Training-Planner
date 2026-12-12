import { json } from '@sveltejs/kit';
import { db } from '#lib/server/env.ts';
import { myStations } from '#lib/server/repo/stations.ts';
import type { RequestHandler } from './$types';

/** Kamera-Stationen, mit denen ich gerade verbunden bin – mit Live-Zustand (Fernsteuerung). */
export const GET: RequestHandler = async ({ locals }) => {
	const user = locals.user;
	if (!user) return json({ message: 'Bitte melde dich an.' }, { status: 401 });
	return json({ stations: await myStations(db(), user) });
};
