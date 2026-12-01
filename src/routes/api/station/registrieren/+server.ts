import { json } from '@sveltejs/kit';
import { db } from '#lib/server/env.ts';
import { rateLimit } from '#lib/server/ratelimit.ts';
import { registerStation } from '#lib/server/repo/stations.ts';
import type { RequestHandler } from './$types';

/** Neue Kamera-Station anlegen (ohne Login, aber gebremst gegen Missbrauch). */
export const POST: RequestHandler = async ({ getClientAddress }) => {
	await rateLimit('auth', `station-register:${getClientAddress()}`);
	return json(await registerStation(db()));
};
