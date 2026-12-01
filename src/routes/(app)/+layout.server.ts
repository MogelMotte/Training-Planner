import { db } from '#lib/server/env.ts';
import { requireUser } from '#lib/server/guard.ts';
import { unreadCount } from '#lib/server/repo/notifications.ts';
import { countOpenRecordings } from '#lib/server/repo/stations.ts';
import { countIncomingRequests } from '#lib/server/repo/team.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, url }) => {
	const user = requireUser(locals, url);
	const database = db();
	const [requests, unread, recordings] = await Promise.all([
		countIncomingRequests(database, user.id),
		unreadCount(database, user.id),
		countOpenRecordings(database, user)
	]);
	return {
		theme: locals.theme,
		user: { id: user.id, name: user.name, tag: user.tag, role: user.role, email: user.email },
		// offene Aufnahmen der Kamera-Station zum Zuordnen
		recordings,
		// Auf der Profilseite werden Benachrichtigungen gerade angezeigt (und als gelesen markiert)
		badge: requests + (url.pathname.startsWith('/profil') ? 0 : unread)
	};
};
