/**
 * Kamera-Station: automatische Aufnahme mit der ScStw-Zeitmessung.
 *
 * Bausteine
 * - Station: eigene Geräte-Identität (ID + geheimer Schlüssel, nur Hash gespeichert). Darf nur
 *   ihren Status abfragen und eigene Aufnahmen hochladen – sonst nichts.
 * - Beitritts-Code: kurzlebig, rotiert; nur zusammen mit einem eingeloggten Nutzer brauchbar.
 * - Verbindung: einzeln (Athlet:in) oder für eine Gruppe (Coach), mit Training, 5 Stunden gültig.
 *   Pro Kontext (Person bzw. Gruppe) nur eine aktive Verbindung – Beitreten beendet die alte.
 * - Aufnahme: ein Rennen = eine Datei. Beim Rennbeginn wird festgehalten, wer Zugriff hat und in
 *   welches Training es gehört (station_recording_access) – unabhängig von späteren Änderungen.
 * - Bahnen: jede Bahn ist global genau einmal zuordenbar. Zuordnen legt Run und Video an
 *   (Video verweist auf dieselbe Datei) – alles in einem atomaren Schritt.
 * - Aufräumen: nach 3 Tagen (ab Aufnahmebeginn) sind offene Bahnen weg; Dateien bleiben,
 *   solange ein Video-Eintrag sie nutzt.
 */
import { TIME_ZONE } from '#lib/format.ts';
import { addDays, todayISO } from '#lib/dates.ts';
import { isRunStatus } from '#lib/runs.ts';
import { laneName } from '#lib/station/scstw.ts';
import {
	MAX_THUMB_BYTES,
	MAX_VIDEO_BYTES,
	UPLOAD_PART_BYTES,
	fitsFps,
	fitsResolution
} from '#lib/video/limits.ts';
import { UserError } from '../errors.ts';
import { canManageGroup, isCoachOf } from '../permissions.ts';
import { createTraining, getEvent, listVisibleEvents, type EventRow } from './events.ts';
import { canWriteRunFor } from './runs.ts';
import { listMyGroups } from './team.ts';
import type { User } from './users.ts';
import { checkUploadedFile, deleteFilesIfUnused } from './videos.ts';

export const CONNECTION_MS = 5 * 60 * 60 * 1000;
export const CLAIM_MS = 3 * 24 * 60 * 60 * 1000;
export const JOIN_TOKEN_MS = 10 * 60 * 1000;
/** Ab dieser Restlaufzeit gibt es einen neuen Code (alter bleibt bis Ablauf gültig) */
const JOIN_ROTATE_MS = 5 * 60 * 1000;
/** Eine andere Station gilt als aktiv, wenn sie sich in dieser Zeit gemeldet hat */
const STATION_ACTIVE_MS = 45 * 1000;
const MAX_OPEN_UPLOADS = 30;
const MAX_RECORDINGS_PER_DAY = 400;

// ---------------------------------------------------------------------------------------
// Hilfen
// ---------------------------------------------------------------------------------------

function randomToken(bytes = 24) {
	const b = crypto.getRandomValues(new Uint8Array(bytes));
	return btoa(String.fromCharCode(...b))
		.replace(/\+/g, '-')
		.replace(/\//g, '_')
		.replace(/=+$/, '');
}

async function sha256(text: string) {
	const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
	return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Uhrzeit „HH:MM“ in der App-Zeitzone */
export function localTime(now: number) {
	return new Intl.DateTimeFormat('en-GB', {
		timeZone: TIME_ZONE,
		hour: '2-digit',
		minute: '2-digit',
		hour12: false
	}).format(new Date(now));
}

const toMinutes = (t: string | null) =>
	t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null;

// ---------------------------------------------------------------------------------------
// Station: Identität und Status
// ---------------------------------------------------------------------------------------

export interface Station {
	id: string;
	timing_id: string | null;
	timing_name: string | null;
	created_at: number;
	last_seen_at: number;
}

/** Neue Station anlegen. Den Schlüssel gibt es nur einmal – die Station speichert ihn lokal. */
export async function registerStation(db: D1Database, now = Date.now()) {
	const id = crypto.randomUUID();
	const secret = randomToken(32);
	await db
		.prepare(
			'INSERT INTO camera_stations (id, secret_hash, created_at, last_seen_at) VALUES (?, ?, ?, ?)'
		)
		.bind(id, await sha256(secret), now, now)
		.run();
	return { id, secret };
}

/** Station anhand „ID:Schlüssel“ prüfen (Header `x-station`). */
export async function authenticateStation(db: D1Database, credential: string | null) {
	const [id, secret] = (credential ?? '').split(':');
	if (!id || !secret || !UUID_RE.test(id))
		throw new UserError('Diese Kamera-Station ist nicht angemeldet.', 401);
	const row = await db
		.prepare(
			'SELECT id, secret_hash, timing_id, timing_name, created_at, last_seen_at FROM camera_stations WHERE id = ?'
		)
		.bind(id)
		.first<Station & { secret_hash: string }>();
	if (!row || row.secret_hash !== (await sha256(secret)))
		throw new UserError('Diese Kamera-Station ist nicht angemeldet.', 401);
	const { secret_hash: _hash, ...station } = row;
	void _hash;
	return station;
}

/** Aktive Verbindungen einer Station zu einem Zeitpunkt */
function activeAtSql(t: string) {
	return `c.created_at <= ${t} AND ${t} < c.expires_at AND (c.ended_at IS NULL OR ${t} < c.ended_at)`;
}

async function participantCounts(db: D1Database, stationId: string, now: number) {
	const row = await db
		.prepare(
			`SELECT
				SUM(CASE WHEN c.kind = 'athlete' THEN 1 ELSE 0 END) AS athletes,
				SUM(CASE WHEN c.kind = 'group' THEN 1 ELSE 0 END) AS groups
			 FROM station_connections c WHERE c.station_id = ?1 AND ${activeAtSql('?2')}`
		)
		.bind(stationId, now)
		.first<{ athletes: number | null; groups: number | null }>();
	return { athletes: row?.athletes ?? 0, groups: row?.groups ?? 0 };
}

/** Gültigen Beitritts-Code holen, bei Bedarf neuen erzeugen (rotiert alle paar Minuten). */
async function currentJoinToken(db: D1Database, stationId: string, now: number) {
	const row = await db
		.prepare(
			'SELECT token, expires_at FROM station_join_tokens WHERE station_id = ? AND expires_at > ? ORDER BY expires_at DESC LIMIT 1'
		)
		.bind(stationId, now + JOIN_ROTATE_MS)
		.first<{ token: string; expires_at: number }>();
	if (row) return row;
	const token = randomToken(18);
	const expires_at = now + JOIN_TOKEN_MS;
	await db
		.prepare('INSERT INTO station_join_tokens (token, station_id, expires_at) VALUES (?, ?, ?)')
		.bind(token, stationId, expires_at)
		.run();
	return { token, expires_at };
}

/**
 * Regelmäßige Meldung der Station: Teilnehmer, Beitritts-Code und ob die Zeitmessung schon
 * von einer anderen Station aufgenommen wird (eine Station pro Zeitmessung).
 */
export async function stationStatus(
	db: D1Database,
	station: Station,
	input: { timingId: string | null; timingName: string | null },
	now = Date.now()
) {
	const timingId = input.timingId?.slice(0, 200) || null;
	let conflict = false;
	if (timingId) {
		const other = await db
			.prepare(
				'SELECT id FROM camera_stations WHERE timing_id = ? AND id <> ? AND last_seen_at > ? LIMIT 1'
			)
			.bind(timingId, station.id, now - STATION_ACTIVE_MS)
			.first();
		conflict = other !== null;
	}
	await db
		.prepare(
			'UPDATE camera_stations SET last_seen_at = ?, timing_id = ?, timing_name = ? WHERE id = ?'
		)
		.bind(now, conflict ? null : timingId, input.timingName?.slice(0, 80) || null, station.id)
		.run();
	const [participants, join] = await Promise.all([
		participantCounts(db, station.id, now),
		currentJoinToken(db, station.id, now)
	]);
	return {
		participants,
		armed: participants.athletes + participants.groups > 0 && !conflict,
		timingConflict: conflict,
		joinToken: join.token,
		joinExpiresAt: join.expires_at,
		serverTime: now
	};
}

// ---------------------------------------------------------------------------------------
// Beitreten
// ---------------------------------------------------------------------------------------

export async function stationForJoinToken(db: D1Database, token: string, now = Date.now()) {
	if (!token || token.length > 64) throw new UserError('Dieser QR-Code ist ungültig.', 404);
	const row = await db
		.prepare(
			`SELECT s.id, s.timing_name FROM station_join_tokens t JOIN camera_stations s ON s.id = t.station_id
			 WHERE t.token = ? AND t.expires_at > ?`
		)
		.bind(token, now)
		.first<{ id: string; timing_name: string | null }>();
	if (!row)
		throw new UserError(
			'Dieser QR-Code ist abgelaufen. Scanne den aktuellen Code an der Kamera-Station.',
			410
		);
	return row;
}

export interface SessionOption {
	id: string;
	title: string;
	date: string;
	start_time: string | null;
	end_time: string | null;
	group_name: string | null;
	/** Athlet:innen in diesem Training */
	participants?: number;
	/** Darf ich für alle im Training beitreten? */
	can_share?: boolean;
}

/** Ist ein Training jetzt passend? Je kleiner, desto besser; null = nicht plausibel. */
function sessionScore(ev: Pick<EventRow, 'date' | 'start_time' | 'end_time'>, now: number) {
	const today = todayISO(new Date(now));
	if (ev.date !== today) return null;
	const nowMin = toMinutes(localTime(now))!;
	const start = toMinutes(ev.start_time);
	const end = toMinutes(ev.end_time) ?? (start !== null ? start + 120 : null);
	if (start === null) return 500; // ganzer Tag – plausibel, aber schwächer als mit Uhrzeit
	if (nowMin >= start - 60 && nowMin <= (end ?? start) + 60) return Math.abs(nowMin - start);
	return null;
}

const asOption = (ev: EventRow): SessionOption => ({
	id: ev.id,
	title: ev.title || 'Wand',
	date: ev.date,
	start_time: ev.start_time,
	end_time: ev.end_time,
	group_name: ev.group_name
});

/** Wand-Trainings (gestern bis morgen), in die Runs für die Athlet:in eingetragen werden dürfen. */
async function athleteSessions(db: D1Database, user: User, athleteId: string, now: number) {
	const today = todayISO(new Date(now));
	const events = await listVisibleEvents(db, user, addDays(today, -1), addDays(today, 1));
	const out: EventRow[] = [];
	for (const ev of events)
		if (
			ev.type === 'training' &&
			ev.category === 'wand' &&
			(await canWriteRunFor(db, user, ev, athleteId))
		)
			out.push(ev);
	return out;
}

async function groupSessions(db: D1Database, user: User, groupId: string, now: number) {
	const today = todayISO(new Date(now));
	const events = await listVisibleEvents(db, user, addDays(today, -1), addDays(today, 1), groupId);
	return events.filter((ev) => ev.type === 'training' && ev.category === 'wand');
}

function withSuggestion(events: EventRow[], now: number) {
	const scored = events
		.map((ev) => ({ ev, score: sessionScore(ev, now) }))
		.filter((x) => x.score !== null)
		.sort((a, b) => a.score! - b.score!);
	return {
		sessions: events.map(asOption),
		suggested: scored[0]?.ev.id ?? null,
		/** mehrere plausible → Auswahl prüfen lassen */
		ambiguous: scored.length > 1
	};
}

/** Auswahlmöglichkeiten für die Beitrittsseite */
export async function joinOptions(db: D1Database, user: User, now = Date.now()) {
	let individual: ReturnType<typeof withSuggestion> | null = null;
	if (user.role === 'athlete') {
		const events = await athleteSessions(db, user, user.id, now);
		individual = withSuggestion(events, now);
		// pro Training: wie viele sind dabei, und darf ich für alle beitreten?
		for (const opt of individual.sessions) {
			const ev = events.find((e) => e.id === opt.id)!;
			opt.participants = (await eventParticipants(db, ev)).length;
			opt.can_share = opt.participants > 1 && (await canJoinForTraining(db, user, ev));
		}
	}
	const groups = [];
	if (user.role === 'coach')
		for (const g of (await listMyGroups(db, user.id)).filter((g) => g.my_role === 'coach'))
			groups.push({
				id: g.id,
				name: g.name,
				athletes: g.athletes,
				...withSuggestion(await groupSessions(db, user, g.id, now), now)
			});
	return { individual, groups };
}

/** Athlet:innen eines Trainings: alle der Gruppe („Alle“) bzw. die zugewiesenen */
async function eventParticipants(
	db: D1Database,
	ev: Pick<EventRow, 'id' | 'group_id' | 'all_athletes'>
) {
	const { results } = await db
		.prepare(
			ev.all_athletes && ev.group_id
				? `SELECT user_id AS id FROM group_members WHERE group_id = ? AND role = 'athlete'`
				: `SELECT athlete_id AS id FROM event_athletes WHERE event_id = ?`
		)
		.bind(ev.all_athletes && ev.group_id ? ev.group_id : ev.id)
		.all<{ id: string }>();
	return results.map((r) => r.id);
}

/**
 * Für das ganze Training beitreten dürfen: Coaches der Gruppe (bzw. wer ein Training ohne Gruppe
 * angelegt hat) und alle Athlet:innen, die selbst in diesem Training eingetragen sind.
 */
async function canJoinForTraining(db: D1Database, user: User, ev: EventRow) {
	if (ev.group_id && (await canManageGroup(db, user, ev.group_id))) return true;
	if (!ev.group_id && ev.created_by === user.id) return true;
	return user.role === 'athlete' && (await eventParticipants(db, ev)).includes(user.id);
}

/**
 * Beitreten: einzeln (Athlet:innen für sich selbst) oder für das ganze Training (dann bekommen
 * alle Teilnehmenden die Aufnahmen – es muss nur eine Person den QR-Code scannen).
 * Beendet die bisherige aktive Verbindung desselben Kontexts (auch an anderen Stationen),
 * andere Verbindungen bleiben unberührt.
 */
export async function joinStation(
	db: D1Database,
	user: User,
	input: {
		token: string;
		kind: string;
		groupId?: string | null;
		eventId: string;
		athleteIds?: string[];
	},
	now = Date.now()
) {
	const station = await stationForJoinToken(db, input.token, now);
	if (input.kind === 'athletes')
		return joinForAthletes(db, user, station.id, input.athleteIds ?? [], now);
	// Einzeln ohne Training: Videos landen in einem eigenen Tages-Training „Kamera-Station“
	// (z. B. wenn man allein trainiert oder bei einer fremden Gruppe mitfilmt)
	const ev =
		input.kind === 'athlete' && !input.eventId && user.role === 'athlete'
			? await personalStationSession(db, user, now)
			: input.eventId
				? await getEvent(db, input.eventId)
				: null;
	if (!ev || ev.type !== 'training' || ev.category !== 'wand')
		throw new UserError('Bitte wähl ein Wand-Training aus.');

	let athleteId: string | null = null;
	let groupId: string | null = null;
	if (input.kind === 'athlete') {
		if (user.role !== 'athlete')
			throw new UserError('Einzeln beitreten können nur Athlet:innen.', 403);
		if (!(await canWriteRunFor(db, user, ev, user.id)))
			throw new UserError('Für dieses Training kannst du keine Runs eintragen.', 403);
		athleteId = user.id;
	} else if (input.kind === 'group' || input.kind === 'training') {
		// „group“: alter Weg der Coaches (Gruppe vorab gewählt) – gleiche Regeln
		if (input.kind === 'group' && input.groupId && ev.group_id !== input.groupId)
			throw new UserError('Bitte wähl ein Training dieser Gruppe aus.');
		if (!(await canJoinForTraining(db, user, ev)))
			throw new UserError(
				'Für alle beitreten kannst du nur bei Trainings, in denen du selbst eingetragen bist.',
				403
			);
		if (!(await eventParticipants(db, ev)).length)
			throw new UserError('In diesem Training ist noch niemand eingetragen.');
		groupId = ev.group_id;
	} else throw new UserError('Bitte wähl aus, wie du beitreten willst.');
	const kind = athleteId ? 'athlete' : 'group';

	const id = crypto.randomUUID();
	await db.batch([
		// vorherige aktive Verbindung desselben Kontexts beenden (egal an welcher Station)
		db
			.prepare(
				`UPDATE station_connections SET ended_at = ?1
				 WHERE ended_at IS NULL AND expires_at > ?1
				   AND ((?2 IS NOT NULL AND kind = 'athlete' AND athlete_id = ?2)
				     OR (?2 IS NULL AND ?3 IS NOT NULL AND kind = 'group' AND group_id = ?3)
				     OR (?2 IS NULL AND kind = 'group' AND event_id = ?4))`
			)
			.bind(now, athleteId, groupId, ev.id),
		db
			.prepare(
				`INSERT INTO station_connections (id, station_id, joined_by, kind, athlete_id, group_id, event_id,
					created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
			)
			.bind(id, station.id, user.id, kind, athleteId, groupId, ev.id, now, now + CONNECTION_MS)
	]);
	return { id, stationId: station.id, expiresAt: now + CONNECTION_MS };
}

export interface ConnectionRow {
	id: string;
	station_id: string;
	joined_by: string;
	kind: 'athlete' | 'group';
	athlete_id: string | null;
	group_id: string | null;
	group_name: string | null;
	athlete_name: string | null;
	event_id: string;
	event_title: string | null;
	event_date: string | null;
	created_at: number;
	expires_at: number;
}

/** Aktive Verbindungen, die mich betreffen: meine eigene und die meiner Gruppen */
export async function myConnections(db: D1Database, user: User, now = Date.now()) {
	const { results } = await db
		.prepare(
			`SELECT c.id, c.station_id, c.joined_by, c.kind, c.athlete_id, c.group_id, g.name AS group_name,
				au.name AS athlete_name, c.event_id,
				e.title AS event_title, e.date AS event_date, c.created_at, c.expires_at
			 FROM station_connections c
			 LEFT JOIN training_groups g ON g.id = c.group_id
			 LEFT JOIN users au ON au.id = c.athlete_id
			 LEFT JOIN events e ON e.id = c.event_id
			 WHERE ${activeAtSql('?2')}
			   AND (c.athlete_id = ?1 OR c.joined_by = ?1
			     OR c.group_id IN (SELECT group_id FROM group_members WHERE user_id = ?1)
			     OR (c.kind = 'group' AND c.group_id IS NULL
			         AND c.event_id IN (SELECT event_id FROM event_athletes WHERE athlete_id = ?1)))
			 ORDER BY c.created_at DESC`
		)
		.bind(user.id, now)
		.all<ConnectionRow>();
	return results;
}

/** Verbindung beenden: die Person selbst, wer sie angelegt hat, bzw. Coaches der Gruppe */
export async function leaveConnection(db: D1Database, user: User, id: string, now = Date.now()) {
	const c = await db
		.prepare(
			'SELECT kind, athlete_id, group_id, joined_by FROM station_connections WHERE id = ? AND ended_at IS NULL'
		)
		.bind(id)
		.first<{
			kind: string;
			athlete_id: string | null;
			group_id: string | null;
			joined_by: string;
		}>();
	const allowed =
		c &&
		((c.kind === 'athlete' && (c.athlete_id === user.id || c.joined_by === user.id)) ||
			(c.kind === 'group' &&
				(c.joined_by === user.id ||
					(!!c.group_id && (await canManageGroup(db, user, c.group_id))))));
	if (!allowed) throw new UserError('Diese Verbindung kannst du nicht beenden.', 403);
	await db
		.prepare('UPDATE station_connections SET ended_at = ? WHERE id = ? AND ended_at IS NULL')
		.bind(now, id)
		.run();
}

export const PERSONAL_SESSION_TITLE = 'Kamera-Station';

/** Darf der Coach diese Person zur Station hinzufügen? (verbunden oder in einer eigenen Gruppe) */
async function canAddAthlete(db: D1Database, coach: User, athleteId: string) {
	if (coach.role !== 'coach') return false;
	if (await isCoachOf(db, coach.id, athleteId)) return true;
	const row = await db
		.prepare(
			`SELECT 1 FROM group_members a JOIN group_members c ON c.group_id = a.group_id
			 WHERE a.user_id = ? AND a.role = 'athlete' AND c.user_id = ? AND c.role = 'coach' LIMIT 1`
		)
		.bind(athleteId, coach.id)
		.first();
	return row !== null;
}

/** Athlet:innen, die ein Coach direkt zur Station hinzufügen kann (verbunden oder aus eigenen Gruppen) */
export async function addableAthletes(db: D1Database, coach: User) {
	if (coach.role !== 'coach') return [];
	const { results } = await db
		.prepare(
			`SELECT u.id, u.name FROM users u WHERE u.id IN (
				SELECT athlete_id FROM coach_athletes WHERE coach_id = ?1
				UNION
				SELECT a.user_id FROM group_members a JOIN group_members c ON c.group_id = a.group_id
				WHERE a.role = 'athlete' AND c.user_id = ?1 AND c.role = 'coach')
			 ORDER BY u.name_lc`
		)
		.bind(coach.id)
		.all<{ id: string; name: string }>();
	return results;
}

/** Tages-Training „Kamera-Station“, das der Coach für eine Athlet:in anlegt (ohne Gruppe) */
async function stationSessionFor(db: D1Database, coach: User, athleteId: string, now: number) {
	const today = todayISO(new Date(now));
	const existing = await db
		.prepare(
			`SELECT e.id FROM events e JOIN event_athletes ea ON ea.event_id = e.id AND ea.athlete_id = ?
			 WHERE e.created_by = ? AND e.group_id IS NULL AND e.type = 'training' AND e.category = 'wand'
			   AND e.date = ? AND e.title = ? LIMIT 1`
		)
		.bind(athleteId, coach.id, today, PERSONAL_SESSION_TITLE)
		.first<{ id: string }>();
	if (existing) return existing.id;
	const id = crypto.randomUUID();
	await db.batch([
		db
			.prepare(
				`INSERT INTO events (id, group_id, created_by, type, category, title, location, date, end_date,
					start_time, end_time, plan, all_athletes, created_at, updated_at)
				 VALUES (?, NULL, ?, 'training', 'wand', ?, NULL, ?, ?, ?, NULL, NULL, 0, ?, ?)`
			)
			.bind(id, coach.id, PERSONAL_SESSION_TITLE, today, today, localTime(now), now, now),
		db
			.prepare('INSERT INTO event_athletes (event_id, athlete_id) VALUES (?, ?)')
			.bind(id, athleteId)
	]);
	return id;
}

/**
 * Coach fügt einzelne Athlet:innen aus dem eigenen Team hinzu – ohne Training: jede bekommt die
 * Aufnahmen in die eigene Galerie (Tages-Training „Kamera-Station“). Wer an dieser Station schon
 * selbst einzeln verbunden ist, behält die eigene Verbindung.
 */
async function joinForAthletes(
	db: D1Database,
	coach: User,
	stationId: string,
	athleteIds: string[],
	now: number
) {
	const ids = [...new Set(athleteIds.filter(Boolean))].slice(0, 50);
	if (coach.role !== 'coach')
		throw new UserError('Athlet:innen hinzufügen können nur Coaches.', 403);
	if (!ids.length) throw new UserError('Bitte wähl mindestens eine Person aus.');
	for (const id of ids)
		if (!(await canAddAthlete(db, coach, id)))
			throw new UserError('Du kannst nur Athlet:innen aus deinem Team hinzufügen.', 403);
	const statements: D1PreparedStatement[] = [];
	let added = 0;
	for (const athleteId of ids) {
		const own = await db
			.prepare(
				`SELECT 1 FROM station_connections c WHERE c.station_id = ?1 AND c.kind = 'athlete'
				   AND c.athlete_id = ?2 AND c.joined_by = ?2 AND ${activeAtSql('?3')}`
			)
			.bind(stationId, athleteId, now)
			.first();
		if (own) continue;
		const eventId = await stationSessionFor(db, coach, athleteId, now);
		statements.push(
			db
				.prepare(
					`UPDATE station_connections SET ended_at = ?1
					 WHERE ended_at IS NULL AND expires_at > ?1 AND kind = 'athlete' AND athlete_id = ?2`
				)
				.bind(now, athleteId),
			db
				.prepare(
					`INSERT INTO station_connections (id, station_id, joined_by, kind, athlete_id, group_id, event_id,
						created_at, expires_at) VALUES (?, ?, ?, 'athlete', ?, NULL, ?, ?, ?)`
				)
				.bind(
					crypto.randomUUID(),
					stationId,
					coach.id,
					athleteId,
					eventId,
					now,
					now + CONNECTION_MS
				)
		);
		added++;
	}
	if (statements.length) await db.batch(statements);
	return { id: '', stationId, expiresAt: now + CONNECTION_MS, added };
}

/**
 * Eigenes Wand-Training für heute („Kamera-Station“) – wird wiederverwendet, damit alle Videos
 * eines Tages ohne gewähltes Training zusammen in der Galerie erscheinen.
 */
async function personalStationSession(db: D1Database, user: User, now: number) {
	const today = todayISO(new Date(now));
	const existing = await db
		.prepare(
			`SELECT id FROM events WHERE created_by = ? AND group_id IS NULL AND type = 'training'
			   AND category = 'wand' AND date = ? AND title = ? LIMIT 1`
		)
		.bind(user.id, today, PERSONAL_SESSION_TITLE)
		.first<{ id: string }>();
	if (existing) return getEvent(db, existing.id);
	const id = crypto.randomUUID();
	await db.batch([
		db
			.prepare(
				`INSERT INTO events (id, group_id, created_by, type, category, title, location, date, end_date,
					start_time, end_time, plan, all_athletes, created_at, updated_at)
				 VALUES (?, NULL, ?, 'training', 'wand', ?, NULL, ?, ?, ?, NULL, NULL, 0, ?, ?)`
			)
			.bind(id, user.id, PERSONAL_SESSION_TITLE, today, today, localTime(now), now, now),
		db.prepare('INSERT INTO event_athletes (event_id, athlete_id) VALUES (?, ?)').bind(id, user.id)
	]);
	return getEvent(db, id);
}

/**
 * Schnell ein Wand-Training anlegen, wenn es noch keins gibt (vorhandene Abläufe):
 * Coaches für ihre Gruppe über `createTraining`, Athlet:innen ein eigenes Training nur für sich.
 */
export async function createQuickSession(
	db: D1Database,
	user: User,
	input: { groupId?: string | null; date: string; startTime: string; endTime: string }
) {
	if (user.role === 'coach') {
		if (!input.groupId) throw new UserError('Bitte wähl eine Gruppe aus.');
		const [id] = await createTraining(db, user, {
			groupId: input.groupId,
			category: 'wand',
			title: 'Speed',
			location: '',
			date: input.date,
			startTime: input.startTime,
			endTime: input.endTime,
			plan: '',
			allAthletes: true,
			athleteIds: [],
			exercises: [],
			extraDates: []
		});
		return id;
	}
	if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date) || !/^\d{2}:\d{2}$/.test(input.startTime))
		throw new UserError('Ungültiges Datum.');
	const id = crypto.randomUUID();
	const t = Date.now();
	await db.batch([
		db
			.prepare(
				`INSERT INTO events (id, group_id, created_by, type, category, title, location, date, end_date,
					start_time, end_time, plan, all_athletes, created_at, updated_at)
				 VALUES (?, NULL, ?, 'training', 'wand', 'Speed', NULL, ?, ?, ?, ?, NULL, 0, ?, ?)`
			)
			.bind(id, user.id, input.date, input.date, input.startTime, input.endTime || null, t, t),
		db.prepare('INSERT INTO event_athletes (event_id, athlete_id) VALUES (?, ?)').bind(id, user.id)
	]);
	return id;
}

// ---------------------------------------------------------------------------------------
// Aufnahmen (von der Station)
// ---------------------------------------------------------------------------------------

/**
 * Wer bekommt Zugriff auf eine Aufnahme, die zu `t` begann? Pro Athlet:in genau ein Eintrag:
 * Einzelverbindung vor Gruppe, sonst die zuletzt beigetretene Verbindung.
 */
async function eligibilityAt(db: D1Database, stationId: string, t: number) {
	const { results } = await db
		.prepare(
			`SELECT c.id, c.kind, c.athlete_id, c.group_id, c.event_id, c.created_at,
				e.all_athletes, e.group_id AS event_group
			 FROM station_connections c LEFT JOIN events e ON e.id = c.event_id
			 WHERE c.station_id = ?1 AND ${activeAtSql('?2')}`
		)
		.bind(stationId, t)
		.all<{
			id: string;
			kind: 'athlete' | 'group';
			athlete_id: string | null;
			group_id: string | null;
			event_id: string;
			created_at: number;
			all_athletes: number | null;
			event_group: string | null;
		}>();
	const best = new Map<
		string,
		{ eventId: string; connId: string; via: 'athlete' | 'group'; rank: number }
	>();
	const consider = (athleteId: string, c: (typeof results)[number]) => {
		const rank = (c.kind === 'athlete' ? 1e15 : 0) + c.created_at;
		const cur = best.get(athleteId);
		if (!cur || rank > cur.rank)
			best.set(athleteId, { eventId: c.event_id, connId: c.id, via: c.kind, rank });
	};
	for (const c of results) {
		if (c.kind === 'athlete' && c.athlete_id) consider(c.athlete_id, c);
		if (c.kind === 'group') {
			// alle Athlet:innen, die zu diesem Training gehören
			const members = await eventParticipants(db, {
				id: c.event_id,
				group_id: c.event_group,
				all_athletes: c.all_athletes ?? 0
			});
			for (const m of members) consider(m, c);
		}
	}
	return best;
}

export interface RecordingRow {
	id: string;
	station_id: string;
	started_at: number;
	expires_at: number;
	mode: string;
	end_reason: string | null;
	r2_key: string;
	thumb_key: string | null;
	status: 'pending' | 'uploading' | 'ready';
	upload_id: string | null;
	parts: string;
	uploaded_bytes: number;
	size_bytes: number;
	width: number | null;
	height: number | null;
	fps: number | null;
	duration_ms: number | null;
}

const REC_COLS = `id, station_id, started_at, expires_at, mode, end_reason, r2_key, thumb_key, status, upload_id,
	parts, uploaded_bytes, size_bytes, width, height, fps, duration_ms`;

async function getRecording(db: D1Database, id: string) {
	return db
		.prepare(`SELECT ${REC_COLS} FROM station_recordings WHERE id = ?`)
		.bind(id)
		.first<RecordingRow>();
}

/**
 * Rennen hat begonnen: Aufnahme vormerken und Zugriff/Trainings festhalten (idempotent).
 * Kommt die Meldung erst später (Netzausfall), zählt trotzdem die Startzeit der Aufnahme.
 */
export async function beginRecording(
	db: D1Database,
	station: Station,
	input: { id: string; startedAt: number; mode: string },
	now = Date.now()
) {
	if (!UUID_RE.test(input.id)) throw new UserError('Ungültige Aufnahme.');
	const existing = await getRecording(db, input.id);
	if (existing) {
		if (existing.station_id !== station.id) throw new UserError('Ungültige Aufnahme.', 403);
		return { accepted: true, recording: existing };
	}
	const startedAt = Math.round(input.startedAt);
	if (!Number.isFinite(startedAt) || startedAt > now + 2 * 60 * 1000 || startedAt < now - CLAIM_MS)
		throw new UserError('Die Aufnahmezeit ist ungültig oder zu alt.', 422);
	const load = await db
		.prepare(
			`SELECT SUM(CASE WHEN status <> 'ready' THEN 1 ELSE 0 END) AS open,
				SUM(CASE WHEN created_at > ?2 THEN 1 ELSE 0 END) AS today
			 FROM station_recordings WHERE station_id = ?1`
		)
		.bind(station.id, now - 24 * 60 * 60 * 1000)
		.first<{ open: number | null; today: number | null }>();
	if ((load?.open ?? 0) >= MAX_OPEN_UPLOADS || (load?.today ?? 0) >= MAX_RECORDINGS_PER_DAY)
		throw new UserError(
			'Zu viele offene Aufnahmen. Bitte warte, bis die Uploads fertig sind.',
			429
		);

	const access = await eligibilityAt(db, station.id, startedAt);
	if (!access.size) return { accepted: false as const, recording: null };

	const key = `stations/${station.id}/${input.id}.mp4`;
	await db.batch([
		db
			.prepare(
				`INSERT INTO station_recordings (id, station_id, started_at, expires_at, mode, timing_id, r2_key, status, created_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?) ON CONFLICT (id) DO NOTHING`
			)
			.bind(
				input.id,
				station.id,
				startedAt,
				startedAt + CLAIM_MS,
				String(input.mode).slice(0, 40),
				station.timing_id,
				key,
				now
			),
		...[...access].map(([athleteId, a]) =>
			db
				.prepare(
					`INSERT INTO station_recording_access (recording_id, athlete_id, event_id, connection_id, via)
					 VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`
				)
				.bind(input.id, athleteId, a.eventId, a.connId, a.via)
		)
	]);
	return { accepted: true as const, recording: await getRecording(db, input.id) };
}

export interface LaneInput {
	lane: number;
	state: string;
	status: string;
	timeMs: number | null;
	reactionMs: number | null;
	note: string | null;
	uncertain: boolean;
}

function cleanLanes(lanes: unknown): LaneInput[] {
	if (!Array.isArray(lanes) || lanes.length < 1 || lanes.length > 2)
		throw new UserError('Ungültige Bahn-Daten.');
	const seen = new Set<number>();
	const ms = (v: unknown, min: number) =>
		v === null || v === undefined
			? null
			: typeof v === 'number' && Number.isInteger(v) && v >= min && v <= 600_000
				? v
				: (() => {
						throw new UserError('Ungültige Zeit in den Bahn-Daten.');
					})();
	return lanes.map((raw) => {
		const l = raw as Record<string, unknown>;
		const lane = Number(l.lane);
		const status = String(l.status);
		if (![0, 1].includes(lane) || seen.has(lane)) throw new UserError('Ungültige Bahn.');
		seen.add(lane);
		if (!isRunStatus(status)) throw new UserError('Ungültiger Bahn-Status.');
		return {
			lane,
			state: typeof l.state === 'string' ? l.state.slice(0, 30) : '',
			status,
			timeMs: ms(l.timeMs, 1),
			reactionMs: ms(l.reactionMs, -3000),
			note: typeof l.note === 'string' ? l.note.slice(0, 120) : null,
			uncertain: l.uncertain === true
		};
	});
}

/** Upload vorbereiten (wiederholbar): Bahnen speichern, Multipart-Upload anlegen. */
export async function initRecordingUpload(
	db: D1Database,
	bucket: R2Bucket,
	station: Station,
	input: {
		id: string;
		startedAt: number;
		mode: string;
		endReason: string;
		raceState: string;
		lanes: unknown;
		sizeBytes: number;
		width: number;
		height: number;
		fps: number;
	},
	now = Date.now()
) {
	const lanes = cleanLanes(input.lanes);
	if (
		!Number.isFinite(input.sizeBytes) ||
		input.sizeBytes <= 0 ||
		input.sizeBytes > MAX_VIDEO_BYTES
	)
		throw new UserError('Die Aufnahme ist leer oder zu groß.');
	if (!fitsResolution(input.width, input.height) || !fitsFps(input.fps))
		throw new UserError('Die Aufnahme überschreitet Full HD / 60 FPS.');

	const begun = await beginRecording(db, station, input, now);
	if (!begun.accepted || !begun.recording)
		return { done: true, discarded: true, reason: 'Beim Rennbeginn war niemand verbunden.' };
	const rec = begun.recording;
	if (rec.status === 'ready') return { done: true };
	if (rec.expires_at <= now)
		return { done: true, discarded: true, reason: 'Aufnahme ist abgelaufen.' };

	// frühere, abgebrochene Versuche verwerfen
	if (rec.upload_id) {
		try {
			await bucket.resumeMultipartUpload(rec.r2_key, rec.upload_id).abort();
		} catch {
			// schon weg
		}
	}
	const upload = await bucket.createMultipartUpload(rec.r2_key, {
		httpMetadata: { contentType: 'video/mp4' }
	});
	await db.batch([
		db
			.prepare('DELETE FROM station_recording_lanes WHERE recording_id = ? AND claim_key IS NULL')
			.bind(rec.id),
		...lanes.map((l) =>
			db
				.prepare(
					`INSERT INTO station_recording_lanes (recording_id, lane, lane_state, status, time_ms, reaction_ms, note, uncertain)
					 VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT DO NOTHING`
				)
				.bind(
					rec.id,
					l.lane,
					l.state,
					l.status,
					l.timeMs,
					l.reactionMs,
					l.note,
					l.uncertain ? 1 : 0
				)
		),
		db
			.prepare(
				`UPDATE station_recordings SET status = 'uploading', upload_id = ?, parts = '[]', uploaded_bytes = 0,
					size_bytes = ?, width = ?, height = ?, fps = ?, end_reason = ?, race_state = ? WHERE id = ?`
			)
			.bind(
				upload.uploadId,
				input.sizeBytes,
				input.width,
				input.height,
				input.fps,
				String(input.endReason).slice(0, 20),
				String(input.raceState).slice(0, 30),
				rec.id
			)
	]);
	return { done: false, partSize: UPLOAD_PART_BYTES };
}

async function getUploadingRecording(db: D1Database, station: Station, id: string) {
	const rec = await getRecording(db, id);
	if (!rec || rec.station_id !== station.id || rec.status !== 'uploading' || !rec.upload_id)
		throw new UserError('Dieser Upload existiert nicht (mehr).', 404);
	return rec;
}

export async function uploadRecordingPart(
	db: D1Database,
	bucket: R2Bucket,
	station: Station,
	id: string,
	partNumber: number,
	data: ArrayBuffer
) {
	const rec = await getUploadingRecording(db, station, id);
	const parts = JSON.parse(rec.parts) as R2UploadedPart[];
	if (partNumber !== parts.length + 1)
		throw new UserError('Die Teile kommen in falscher Reihenfolge.', 409);
	const len = data.byteLength;
	const after = rec.uploaded_bytes + len;
	if (len === 0 || len > UPLOAD_PART_BYTES || after > rec.size_bytes)
		throw new UserError('Ungültige Teilgröße.');
	if (len !== UPLOAD_PART_BYTES && after !== rec.size_bytes)
		throw new UserError('Nur das letzte Teil darf kleiner sein.');
	const part = await bucket
		.resumeMultipartUpload(rec.r2_key, rec.upload_id!)
		.uploadPart(partNumber, data);
	parts.push({ partNumber: part.partNumber, etag: part.etag });
	await db
		.prepare(
			'UPDATE station_recordings SET parts = ?, uploaded_bytes = ? WHERE id = ? AND uploaded_bytes = ?'
		)
		.bind(JSON.stringify(parts), after, id, rec.uploaded_bytes)
		.run();
	return { uploaded: after, total: rec.size_bytes };
}

export async function uploadRecordingThumb(
	db: D1Database,
	bucket: R2Bucket,
	station: Station,
	id: string,
	data: ArrayBuffer
) {
	const rec = await getUploadingRecording(db, station, id);
	const bytes = new Uint8Array(data);
	if (!bytes.byteLength || bytes.byteLength > MAX_THUMB_BYTES)
		throw new UserError('Ungültiges Vorschaubild.');
	if (bytes[0] !== 0xff || bytes[1] !== 0xd8)
		throw new UserError('Das Vorschaubild muss ein JPEG sein.');
	const key = rec.r2_key.replace(/\.mp4$/, '.jpg');
	await bucket.put(key, bytes, { httpMetadata: { contentType: 'image/jpeg' } });
	await db.prepare('UPDATE station_recordings SET thumb_key = ? WHERE id = ?').bind(key, id).run();
}

export async function completeRecording(
	db: D1Database,
	bucket: R2Bucket,
	station: Station,
	id: string
) {
	const existing = await getRecording(db, id);
	if (existing?.station_id === station.id && existing.status === 'ready') return { ok: true };
	const rec = await getUploadingRecording(db, station, id);
	if (rec.uploaded_bytes !== rec.size_bytes)
		throw new UserError('Die Aufnahme ist noch nicht vollständig hochgeladen.');
	await bucket
		.resumeMultipartUpload(rec.r2_key, rec.upload_id!)
		.complete(JSON.parse(rec.parts) as R2UploadedPart[]);
	const { problem, info } = await checkUploadedFile(bucket, rec.r2_key, rec.size_bytes);
	if (problem || !info?.video) {
		await bucket.delete([rec.r2_key, ...(rec.thumb_key ? [rec.thumb_key] : [])]);
		await db
			.prepare(
				`UPDATE station_recordings SET status = 'pending', upload_id = NULL, parts = '[]', uploaded_bytes = 0 WHERE id = ?`
			)
			.bind(id)
			.run();
		throw new UserError(`Aufnahme abgelehnt: ${problem ?? 'unbekannter Fehler'}`, 422);
	}
	await db
		.prepare(
			`UPDATE station_recordings SET status = 'ready', upload_id = NULL, parts = '[]', width = ?, height = ?,
				fps = ?, duration_ms = ? WHERE id = ?`
		)
		.bind(
			info.video.width,
			info.video.height,
			info.video.fps !== null ? Math.round(info.video.fps * 100) / 100 : rec.fps,
			info.durationMs,
			id
		)
		.run();
	return { ok: true };
}

// ---------------------------------------------------------------------------------------
// Pool: Aufnahmen zum Zuordnen
// ---------------------------------------------------------------------------------------

/** SQL: darf ?me diese Aufnahme sehen? (als Athlet:in selbst oder Coach einer berechtigten Person) */
const VISIBLE_SQL = `EXISTS (SELECT 1 FROM station_recording_access a WHERE a.recording_id = r.id
	AND (a.athlete_id = ?1 OR a.athlete_id IN (SELECT athlete_id FROM coach_athletes WHERE coach_id = ?1)))`;

/** SQL: hat ?1 die Aufnahme für sich ausgeblendet? */
const NOT_HIDDEN_SQL = `NOT EXISTS (SELECT 1 FROM station_recording_hidden h WHERE h.recording_id = r.id AND h.user_id = ?1)`;

export interface PoolLane {
	lane: number;
	name: string;
	status: string;
	lane_state: string;
	time_ms: number | null;
	reaction_ms: number | null;
	note: string | null;
	uncertain: boolean;
	claimed: boolean;
	claimed_athlete_id: string | null;
	claimed_athlete_name: string | null;
	/** Darf ich diese Zuordnung rückgängig machen? */
	can_undo: boolean;
}

export interface PoolRecording {
	id: string;
	started_at: number;
	expires_at: number;
	mode: string;
	end_reason: string | null;
	has_thumb: boolean;
	duration_ms: number | null;
	/** Bildgröße – für die Vorschau im richtigen Format (hochkant/quer) */
	width: number | null;
	height: number | null;
	lanes: PoolLane[];
	/** Für wen ich zuordnen darf (ich selbst bzw. meine Athlet:innen mit Zugriff) */
	athletes: {
		id: string;
		name: string;
		tag: string;
		event_id: string;
		event_title: string | null;
	}[];
}

export async function listPool(db: D1Database, user: User, now = Date.now()) {
	const { results: recs } = await db
		.prepare(
			`SELECT r.id, r.started_at, r.expires_at, r.mode, r.end_reason, r.thumb_key, r.duration_ms,
				r.width, r.height
			 FROM station_recordings r
			 WHERE r.status = 'ready' AND r.expires_at > ?2 AND ${VISIBLE_SQL} AND ${NOT_HIDDEN_SQL}
			 ORDER BY r.started_at DESC LIMIT 150`
		)
		.bind(user.id, now)
		.all<{
			id: string;
			started_at: number;
			expires_at: number;
			mode: string;
			end_reason: string | null;
			thumb_key: string | null;
			duration_ms: number | null;
			width: number | null;
			height: number | null;
		}>();
	if (!recs.length) return [];
	const ids = JSON.stringify(recs.map((r) => r.id));
	const [{ results: lanes }, { results: access }] = await Promise.all([
		db
			.prepare(
				`SELECT l.recording_id, l.lane, l.lane_state, l.status, l.time_ms, l.reaction_ms, l.note, l.uncertain,
					l.claim_key, l.claimed_by, l.claimed_athlete_id, u.name AS claimed_name
				 FROM station_recording_lanes l LEFT JOIN users u ON u.id = l.claimed_athlete_id
				 WHERE l.recording_id IN (SELECT value FROM json_each(?)) ORDER BY l.lane`
			)
			.bind(ids)
			.all<{
				recording_id: string;
				lane: number;
				lane_state: string;
				status: string;
				time_ms: number | null;
				reaction_ms: number | null;
				note: string | null;
				uncertain: number;
				claim_key: string | null;
				claimed_by: string | null;
				claimed_athlete_id: string | null;
				claimed_name: string | null;
			}>(),
		db
			.prepare(
				`SELECT a.recording_id, a.athlete_id, u.name, u.tag, a.event_id, e.title AS event_title
				 FROM station_recording_access a JOIN users u ON u.id = a.athlete_id
				 LEFT JOIN events e ON e.id = a.event_id
				 WHERE a.recording_id IN (SELECT value FROM json_each(?1))
				   AND (a.athlete_id = ?2 OR a.athlete_id IN (SELECT athlete_id FROM coach_athletes WHERE coach_id = ?2))
				 ORDER BY u.name_lc`
			)
			.bind(ids, user.id)
			.all<{
				recording_id: string;
				athlete_id: string;
				name: string;
				tag: string;
				event_id: string;
				event_title: string | null;
			}>()
	]);
	const mine = new Set(access.map((a) => a.athlete_id));
	const out: PoolRecording[] = [];
	for (const r of recs) {
		const rl = lanes
			.filter((l) => l.recording_id === r.id)
			.map((l) => ({
				lane: l.lane,
				name: laneName(l.lane),
				status: l.status,
				lane_state: l.lane_state,
				time_ms: l.time_ms,
				reaction_ms: l.reaction_ms,
				note: l.note,
				uncertain: l.uncertain === 1,
				claimed: l.claim_key !== null,
				claimed_athlete_id: l.claimed_athlete_id,
				claimed_athlete_name: l.claimed_name,
				can_undo:
					l.claim_key !== null &&
					(l.claimed_by === user.id || (!!l.claimed_athlete_id && mine.has(l.claimed_athlete_id)))
			}));
		// sichtbar, solange eine Bahn offen ist – oder ich eine Zuordnung noch rückgängig machen kann
		if (!rl.some((l) => !l.claimed || l.can_undo)) continue;
		out.push({
			id: r.id,
			started_at: r.started_at,
			expires_at: r.expires_at,
			mode: r.mode,
			end_reason: r.end_reason,
			has_thumb: !!r.thumb_key,
			duration_ms: r.duration_ms,
			width: r.width,
			height: r.height,
			lanes: rl,
			athletes: access
				.filter((a) => a.recording_id === r.id)
				.map((a) => ({
					id: a.athlete_id,
					name: a.name,
					tag: a.tag,
					event_id: a.event_id,
					event_title: a.event_title
				}))
		});
	}
	return out;
}

/** Datei einer Aufnahme ansehen: nur solange sie im Pool sichtbar ist und eine Bahn offen ist. */
export async function recordingForViewer(db: D1Database, user: User, id: string, now = Date.now()) {
	const rec = await db
		.prepare(
			`SELECT r.r2_key, r.thumb_key, r.started_at FROM station_recordings r
			 WHERE r.id = ?2 AND r.status = 'ready' AND r.expires_at > ?3 AND ${VISIBLE_SQL}
			   AND EXISTS (SELECT 1 FROM station_recording_lanes l WHERE l.recording_id = r.id AND l.claim_key IS NULL)`
		)
		.bind(user.id, id, now)
		.first<{ r2_key: string; thumb_key: string | null; started_at: number }>();
	if (!rec) throw new UserError('Aufnahme nicht gefunden.', 404);
	return rec;
}

// ---------------------------------------------------------------------------------------
// Zuordnen (Claim) und Rückgängig
// ---------------------------------------------------------------------------------------

export class NeedsSessionError extends UserError {
	constructor(public readonly sessions: SessionOption[]) {
		super('Das ursprüngliche Training gibt es nicht mehr. Bitte wähl ein anderes aus.', 409);
	}
}

/**
 * Bahn einer Aufnahme einer Athlet:in zuordnen: legt Run und Video (gleiche Datei) im beim
 * Beitreten gewählten Training an. Atomar und wiederholbar (gleicher `claimKey` → gleiches Ergebnis).
 */
export async function claimLane(
	db: D1Database,
	user: User,
	input: {
		recordingId: string;
		lane: number;
		athleteId: string;
		claimKey: string;
		eventId?: string | null;
	},
	now = Date.now()
) {
	if (!input.claimKey || input.claimKey.length > 64 || !UUID_RE.test(input.recordingId))
		throw new UserError('Ungültige Anfrage.');
	const rec = await getRecording(db, input.recordingId);
	if (!rec || rec.status !== 'ready') throw new UserError('Aufnahme nicht gefunden.', 404);
	const lane = await db
		.prepare(
			'SELECT lane, status, time_ms, reaction_ms, note, claim_key, run_id, video_id FROM station_recording_lanes WHERE recording_id = ? AND lane = ?'
		)
		.bind(rec.id, input.lane)
		.first<{
			lane: number;
			status: string;
			time_ms: number | null;
			reaction_ms: number | null;
			note: string | null;
			claim_key: string | null;
			run_id: string | null;
			video_id: string | null;
		}>();
	if (!lane) throw new UserError('Diese Bahn gibt es in der Aufnahme nicht.', 404);
	// Wiederholung derselben Anfrage (z. B. Netzwerk) → gleiches Ergebnis
	if (lane.claim_key === input.claimKey) return { runId: lane.run_id!, videoId: lane.video_id! };
	if (lane.claim_key) throw new UserError('Diese Bahn wurde gerade schon zugeordnet.', 409);
	if (rec.expires_at <= now)
		throw new UserError('Diese Aufnahme ist abgelaufen (nach 3 Tagen).', 410);

	// Darf die Athlet:in diese Aufnahme bekommen, und darf ich für sie zuordnen?
	const access = await db
		.prepare(
			'SELECT event_id FROM station_recording_access WHERE recording_id = ? AND athlete_id = ?'
		)
		.bind(rec.id, input.athleteId)
		.first<{ event_id: string }>();
	if (!access) throw new UserError('Für diese Person ist die Aufnahme nicht freigegeben.', 403);
	const self = user.role === 'athlete' && user.id === input.athleteId;
	if (!self && !(user.role === 'coach' && (await isCoachOf(db, user.id, input.athleteId))))
		throw new UserError('Du darfst für diese Person nichts zuordnen.', 403);

	// Training: normalerweise das beim Beitreten gewählte
	const usable = async (id: string | null | undefined) => {
		const ev = id ? await getEvent(db, id) : null;
		return ev &&
			ev.type === 'training' &&
			ev.category === 'wand' &&
			(await canWriteRunFor(db, user, ev, input.athleteId))
			? ev
			: null;
	};
	let ev = await usable(access.event_id);
	if (!ev) {
		if (input.eventId) ev = await usable(input.eventId);
		if (!ev) {
			const sessions = await athleteSessionsAround(db, user, input.athleteId, rec.started_at);
			throw new NeedsSessionError(sessions.map(asOption));
		}
	}

	const runId = crypto.randomUUID();
	const videoId = crypto.randomUUID();
	const note = [`Kamera-Station · Bahn ${laneName(lane.lane)}`, lane.note]
		.filter(Boolean)
		.join(' · ');
	// Reaktion bei gültigen Läufen nie negativ (wie bei der Eingabe per Hand)
	const reaction =
		lane.status === 'valid' && lane.reaction_ms !== null && lane.reaction_ms < 0
			? null
			: lane.reaction_ms;
	const claimed = `EXISTS (SELECT 1 FROM station_recording_lanes WHERE recording_id = ?1 AND lane = ?2 AND claim_key = ?3)`;
	await db.batch([
		db
			.prepare(
				`UPDATE station_recording_lanes SET claim_key = ?3, claimed_by = ?4, claimed_athlete_id = ?5,
					run_id = ?6, video_id = ?7, claimed_at = ?8
				 WHERE recording_id = ?1 AND lane = ?2 AND claim_key IS NULL
				   AND EXISTS (SELECT 1 FROM station_recordings WHERE id = ?1 AND expires_at > ?8)`
			)
			.bind(rec.id, lane.lane, input.claimKey, user.id, input.athleteId, runId, videoId, now),
		db
			.prepare(
				`INSERT INTO runs (id, event_id, athlete_id, status, time_ms, reaction_ms, fall_part, lane, note,
					created_by, created_at, updated_at, assist_kg)
				 SELECT ?4, ?5, ?6, ?7, ?8, ?9, NULL, ?10, ?11, ?12, ?13, ?14, NULL WHERE ${claimed}`
			)
			.bind(
				rec.id,
				lane.lane,
				input.claimKey,
				runId,
				ev.id,
				input.athleteId,
				lane.status,
				lane.status === 'fall' ? null : lane.time_ms,
				reaction,
				lane.lane === 0 ? 'links' : 'rechts',
				note.slice(0, 200),
				user.id,
				rec.started_at + lane.lane,
				now
			),
		db
			.prepare(
				`INSERT INTO videos (id, event_id, athlete_id, uploaded_by, run_id, r2_key, thumb_key, status, size_bytes,
					uploaded_bytes, width, height, fps, duration_ms, created_at)
				 SELECT ?4, ?5, ?6, ?7, ?8, r.r2_key, r.thumb_key, 'ready', r.size_bytes, r.size_bytes, r.width,
					r.height, r.fps, r.duration_ms, r.started_at
				 FROM station_recordings r WHERE r.id = ?1 AND ${claimed}`
			)
			.bind(rec.id, lane.lane, input.claimKey, videoId, ev.id, input.athleteId, user.id, runId)
	]);
	const after = await db
		.prepare(
			'SELECT claim_key, run_id, video_id FROM station_recording_lanes WHERE recording_id = ? AND lane = ?'
		)
		.bind(rec.id, lane.lane)
		.first<{ claim_key: string | null; run_id: string; video_id: string }>();
	if (after?.claim_key !== input.claimKey)
		throw new UserError('Diese Bahn wurde gerade schon zugeordnet.', 409);
	return { runId: after.run_id, videoId: after.video_id, eventId: ev.id };
}

/** Wand-Trainings rund um den Aufnahmetag (Ersatz, falls das ursprüngliche fehlt) */
async function athleteSessionsAround(
	db: D1Database,
	user: User,
	athleteId: string,
	startedAt: number
) {
	const day = todayISO(new Date(startedAt));
	const events = await listVisibleEvents(db, user, addDays(day, -3), addDays(day, 3));
	const out: EventRow[] = [];
	for (const ev of events)
		if (
			ev.type === 'training' &&
			ev.category === 'wand' &&
			(await canWriteRunFor(db, user, ev, athleteId))
		)
			out.push(ev);
	return out;
}

/**
 * Zuordnung rückgängig machen (innerhalb der 3 Tage): Run und Video-Eintrag werden gelöscht,
 * die Datei bleibt (gehört weiter zur Aufnahme), die Bahn ist wieder offen.
 */
export async function unclaimLane(
	db: D1Database,
	user: User,
	input: { recordingId: string; lane: number },
	now = Date.now()
) {
	const row = await db
		.prepare(
			`SELECT l.claim_key, l.claimed_by, l.claimed_athlete_id, l.run_id, l.video_id, r.expires_at, r.r2_key
			 FROM station_recording_lanes l JOIN station_recordings r ON r.id = l.recording_id
			 WHERE l.recording_id = ? AND l.lane = ?`
		)
		.bind(input.recordingId, input.lane)
		.first<{
			claim_key: string | null;
			claimed_by: string | null;
			claimed_athlete_id: string | null;
			run_id: string | null;
			video_id: string | null;
			expires_at: number;
			r2_key: string;
		}>();
	if (!row?.claim_key) throw new UserError('Diese Bahn ist nicht zugeordnet.', 404);
	if (row.expires_at <= now)
		throw new UserError(
			'Nach 3 Tagen kann die Zuordnung nicht mehr rückgängig gemacht werden.',
			410
		);
	const allowed =
		row.claimed_by === user.id ||
		row.claimed_athlete_id === user.id ||
		(user.role === 'coach' &&
			!!row.claimed_athlete_id &&
			(await isCoachOf(db, user.id, row.claimed_athlete_id)));
	if (!allowed) throw new UserError('Diese Zuordnung kannst du nicht rückgängig machen.', 403);
	await db.batch([
		db.prepare('DELETE FROM videos WHERE id = ? AND r2_key = ?').bind(row.video_id, row.r2_key),
		db.prepare('DELETE FROM runs WHERE id = ?').bind(row.run_id),
		db
			.prepare(
				`UPDATE station_recording_lanes SET claim_key = NULL, claimed_by = NULL, claimed_athlete_id = NULL,
					run_id = NULL, video_id = NULL, claimed_at = NULL WHERE recording_id = ? AND lane = ? AND claim_key = ?`
			)
			.bind(input.recordingId, input.lane, row.claim_key)
	]);
}

/**
 * Aufnahme nur für sich selbst ausblenden (Ordnung im Pool) – oder wieder einblenden.
 * Für alle anderen bleibt sie sichtbar; zugeordnete Runs/Videos sind davon nicht betroffen.
 */
export async function setRecordingHidden(
	db: D1Database,
	user: User,
	recordingId: string,
	hidden: boolean,
	now = Date.now()
) {
	if (!UUID_RE.test(recordingId)) throw new UserError('Aufnahme nicht gefunden.', 404);
	const visible = await db
		.prepare(`SELECT 1 FROM station_recordings r WHERE r.id = ?2 AND ${VISIBLE_SQL}`)
		.bind(user.id, recordingId)
		.first();
	if (!visible) throw new UserError('Aufnahme nicht gefunden.', 404);
	await (
		hidden
			? db
					.prepare(
						`INSERT INTO station_recording_hidden (recording_id, user_id, hidden_at) VALUES (?, ?, ?)
					 ON CONFLICT DO NOTHING`
					)
					.bind(recordingId, user.id, now)
			: db
					.prepare('DELETE FROM station_recording_hidden WHERE recording_id = ? AND user_id = ?')
					.bind(recordingId, user.id)
	).run();
}

/** Anzahl offener Aufnahmen für das Abzeichen in der Navigation */
export async function countOpenRecordings(db: D1Database, user: User, now = Date.now()) {
	const row = await db
		.prepare(
			`SELECT COUNT(*) AS n FROM station_recordings r
			 WHERE r.status = 'ready' AND r.expires_at > ?2 AND ${VISIBLE_SQL} AND ${NOT_HIDDEN_SQL}
			   AND EXISTS (SELECT 1 FROM station_recording_lanes l WHERE l.recording_id = r.id AND l.claim_key IS NULL)`
		)
		.bind(user.id, now)
		.first<{ n: number }>();
	return row?.n ?? 0;
}

// ---------------------------------------------------------------------------------------
// Aufräumen (Cron)
// ---------------------------------------------------------------------------------------

/**
 * - abgelaufene Aufnahmen (3 Tage ab Aufnahmebeginn) löschen; die Datei nur, wenn kein
 *   Video-Eintrag sie mehr nutzt (zugeordnete Runs behalten ihr Video)
 * - abgelaufene Beitritts-Codes, alte Verbindungen und verwaiste Stationen entfernen
 */
export async function cleanupStations(db: D1Database, bucket: R2Bucket, now = Date.now()) {
	let recordings = 0;
	let files = 0;
	for (;;) {
		const { results } = await db
			.prepare(
				'SELECT id, r2_key, thumb_key, upload_id FROM station_recordings WHERE expires_at <= ? LIMIT 50'
			)
			.bind(now)
			.all<{ id: string; r2_key: string; thumb_key: string | null; upload_id: string | null }>();
		if (!results.length) break;
		for (const r of results) {
			if (r.upload_id) {
				try {
					await bucket.resumeMultipartUpload(r.r2_key, r.upload_id).abort();
				} catch {
					// egal
				}
			}
			await db.prepare('DELETE FROM station_recordings WHERE id = ?').bind(r.id).run();
			if (await deleteFilesIfUnused(db, bucket, r)) files++;
			recordings++;
		}
	}
	await db.batch([
		db.prepare('DELETE FROM station_join_tokens WHERE expires_at <= ?').bind(now),
		db.prepare('DELETE FROM station_commands WHERE created_at < ?').bind(now - 24 * 60 * 60 * 1000),
		// Verbindungen werden nur zum Nachvollziehen gebraucht, solange Aufnahmen offen sein können
		db
			.prepare('DELETE FROM station_connections WHERE expires_at <= ?')
			.bind(now - CLAIM_MS - 86_400_000),
		db
			.prepare(
				`DELETE FROM camera_stations WHERE last_seen_at <= ?
				 AND NOT EXISTS (SELECT 1 FROM station_recordings r WHERE r.station_id = camera_stations.id)`
			)
			.bind(now - 30 * 86_400_000)
	]);
	return { recordings, files };
}

// ---------------------------------------------------------------------------------------
// Fernsteuerung: verbundene Handys sehen den Zustand der Station und schicken Befehle
// ---------------------------------------------------------------------------------------

export interface StationState {
	recording: boolean;
	recordingSince: number | null;
	armed: boolean;
	camera: boolean;
	timing: string | null;
	zoom: number | null;
	zoomMin: number | null;
	zoomMax: number | null;
	/** aktive Bahnen (ausgeschaltete werden nicht zugeordnet) */
	lanes: { a: boolean; b: boolean };
}

export type StationCommand = 'stop' | 'zoom' | 'lanes';
const COMMAND_TTL_MS = 30_000;
/** so lange gilt eine Station nach der letzten Meldung als erreichbar */
export const STATION_ONLINE_MS = 10_000;

function cleanState(raw: unknown): StationState | null {
	if (!raw || typeof raw !== 'object') return null;
	const r = raw as Record<string, unknown>;
	const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
	const lanes = (r.lanes ?? {}) as Record<string, unknown>;
	return {
		recording: r.recording === true,
		recordingSince: num(r.recordingSince),
		armed: r.armed === true,
		camera: r.camera === true,
		timing: typeof r.timing === 'string' ? r.timing.slice(0, 60) : null,
		zoom: num(r.zoom),
		zoomMin: num(r.zoomMin),
		zoomMax: num(r.zoomMax),
		lanes: { a: lanes.a !== false, b: lanes.b !== false }
	};
}

/**
 * Kurze Meldung der Station (alle 1–2 s): Zustand speichern, offene Befehle abholen.
 * Befehle gelten 30 s – kommt die Station nicht dran, verfallen sie.
 */
export async function stationPoll(
	db: D1Database,
	station: Station,
	rawState: unknown,
	now = Date.now()
) {
	const state = cleanState(rawState);
	const { results } = await db
		.prepare(
			`SELECT id, command, value FROM station_commands
			 WHERE station_id = ? AND done_at IS NULL AND created_at > ? ORDER BY created_at`
		)
		.bind(station.id, now - COMMAND_TTL_MS)
		.all<{ id: string; command: StationCommand; value: string | null }>();
	await db.batch([
		db
			.prepare('UPDATE camera_stations SET state = ?, state_at = ? WHERE id = ?')
			.bind(state ? JSON.stringify(state) : null, now, station.id),
		...results.map((c) =>
			db.prepare('UPDATE station_commands SET done_at = ? WHERE id = ?').bind(now, c.id)
		)
	]);
	return { commands: results };
}

/** Darf ich diese Station steuern? Nur wer gerade mit ihr verbunden ist (selbst, Gruppe, hinzugefügt). */
async function canControl(db: D1Database, user: User, stationId: string, now: number) {
	return (await myConnections(db, user, now)).some((c) => c.station_id === stationId);
}

/** Stationen, mit denen ich verbunden bin – samt Live-Zustand */
export async function myStations(db: D1Database, user: User, now = Date.now()) {
	const ids = [...new Set((await myConnections(db, user, now)).map((c) => c.station_id))];
	if (!ids.length) return [];
	const { results } = await db
		.prepare(
			`SELECT id, timing_name, state, state_at FROM camera_stations
			 WHERE id IN (SELECT value FROM json_each(?))`
		)
		.bind(JSON.stringify(ids))
		.all<{
			id: string;
			timing_name: string | null;
			state: string | null;
			state_at: number | null;
		}>();
	return results.map((r) => {
		let state: StationState | null;
		try {
			state = r.state ? cleanState(JSON.parse(r.state)) : null;
		} catch {
			state = null;
		}
		return {
			id: r.id,
			timingName: r.timing_name,
			state,
			online: !!r.state_at && now - r.state_at < STATION_ONLINE_MS,
			serverTime: now
		};
	});
}

/** Befehl an die Station: Aufnahme stoppen, zoomen, Bahnen an/aus */
export async function sendStationCommand(
	db: D1Database,
	user: User,
	stationId: string,
	command: string,
	value: unknown,
	now = Date.now()
) {
	if (!(await canControl(db, user, stationId, now)))
		throw new UserError('Du bist mit dieser Kamera-Station nicht verbunden.', 403);
	let stored: string | null = null;
	if (command === 'zoom') {
		const z = Number(value);
		if (!Number.isFinite(z) || z < 0.3 || z > 30) throw new UserError('Ungültiger Zoom.');
		stored = String(Math.round(z * 100) / 100);
	} else if (command === 'lanes') {
		const v = (value ?? {}) as Record<string, unknown>;
		const lanes = { a: v.a !== false, b: v.b !== false };
		if (!lanes.a && !lanes.b) throw new UserError('Mindestens eine Bahn muss an bleiben.');
		stored = JSON.stringify(lanes);
	} else if (command !== 'stop') throw new UserError('Unbekannter Befehl.');
	await db
		.prepare(
			'INSERT INTO station_commands (id, station_id, command, value, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?)'
		)
		.bind(crypto.randomUUID(), stationId, command, stored, user.id, now)
		.run();
}
