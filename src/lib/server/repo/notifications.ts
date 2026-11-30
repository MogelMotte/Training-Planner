/**
 * In-App-Benachrichtigungen. `data` enthält je nach Typ z. B. den Namen der auslösenden Person.
 */
export type NotificationType =
	| 'request_received'
	| 'request_accepted'
	| 'request_declined'
	| 'connection_removed'
	| 'group_added'
	| 'group_removed'
	| 'password_reset_created'
	| 'absence_reported'
	| 'note_added'
	| 'athlete_note_added';

export interface Notification {
	id: string;
	type: NotificationType;
	data: Record<string, string>;
	created_at: number;
	read_at: number | null;
}

export function notifyStatement(
	db: D1Database,
	userId: string,
	type: NotificationType,
	data: Record<string, string> = {}
) {
	return db
		.prepare(
			'INSERT INTO notifications (id, user_id, type, data, created_at) VALUES (?, ?, ?, ?, ?)'
		)
		.bind(crypto.randomUUID(), userId, type, JSON.stringify(data), Date.now());
}

export async function notify(
	db: D1Database,
	userId: string,
	type: NotificationType,
	data: Record<string, string> = {}
) {
	await notifyStatement(db, userId, type, data).run();
}

export async function listNotifications(db: D1Database, userId: string, limit = 30) {
	const { results } = await db
		.prepare(
			`SELECT id, type, data, created_at, read_at FROM notifications
			 WHERE user_id = ? ORDER BY created_at DESC LIMIT ?`
		)
		.bind(userId, limit)
		.all<Omit<Notification, 'data'> & { data: string }>();
	return results.map((r) => ({ ...r, data: JSON.parse(r.data) as Record<string, string> }));
}

export async function unreadCount(db: D1Database, userId: string) {
	const row = await db
		.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL')
		.bind(userId)
		.first<{ n: number }>();
	return row?.n ?? 0;
}

export async function markAllRead(db: D1Database, userId: string) {
	await db
		.prepare('UPDATE notifications SET read_at = ? WHERE user_id = ? AND read_at IS NULL')
		.bind(Date.now(), userId)
		.run();
}

/** Deutscher Text für eine Benachrichtigung. */
export function notificationText(n: { type: string; data: Record<string, string> }): string {
	const who = n.data.from ?? 'Jemand';
	switch (n.type) {
		case 'request_received':
			return n.data.kind === 'cocoach'
				? `${who} lädt dich als Coach in die Gruppe „${n.data.group}“ ein.`
				: `${who} möchte dich als Athlet:in hinzufügen.`;
		case 'request_accepted':
			return `${who} hat deine Anfrage angenommen.`;
		case 'request_declined':
			return `${who} hat deine Anfrage abgelehnt.`;
		case 'connection_removed':
			return `${who} hat die Verbindung mit dir gelöst.`;
		case 'group_added':
			return `Du wurdest zur Gruppe „${n.data.group}“ hinzugefügt.`;
		case 'group_removed':
			return `Du wurdest aus der Gruppe „${n.data.group}“ entfernt.`;
		case 'password_reset_created':
			return `${who} hat einen Link zum Zurücksetzen deines Passworts erstellt.`;
		case 'absence_reported': {
			const kind = n.data.kind === 'sick' ? 'krank' : 'verletzt';
			const fmt = (d?: string) => (d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.` : '');
			const range =
				n.data.start === n.data.end
					? `am ${fmt(n.data.start)}`
					: `vom ${fmt(n.data.start)} bis ${fmt(n.data.end)}`;
			return `${who} hat sich ${range} ${kind} gemeldet.`;
		}
		case 'note_added':
			return `${who} hat dir eine neue Notiz zu „${n.data.topic}“ geschrieben.`;
		case 'athlete_note_added':
			return `${who} hat eine eigene Notiz zu „${n.data.topic}“ geschrieben.`;
		default:
			return 'Neue Benachrichtigung';
	}
}
