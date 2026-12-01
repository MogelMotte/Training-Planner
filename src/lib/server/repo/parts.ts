/**
 * Parts (einzelne Wandabschnitte) eintragen, bearbeiten, löschen.
 * Rechte wie bei Runs: Athlet:innen nur eigene, Coaches für verbundene Athlet:innen,
 * nur bei Wand-Einheiten.
 */
import { isSection, type Section } from '#lib/parts.ts';
import { UserError } from '../errors.ts';
import { getEvent } from './events.ts';
import { canWriteRunFor } from './runs.ts';
import type { User } from './users.ts';

export interface PartRow {
	id: string;
	event_id: string;
	athlete_id: string;
	athlete_name: string;
	athlete_tag: string;
	number: number;
	section: Section;
	time_ms: number | null;
	note: string | null;
	created_at: number;
}

export interface PartInput {
	athleteId: string;
	section: string;
	timeMs: number | null;
	note: string;
}

export async function listEventParts(db: D1Database, eventId: string) {
	const { results } = await db
		.prepare(
			`SELECT p.id, p.event_id, p.athlete_id, u.name AS athlete_name, u.tag AS athlete_tag,
				ROW_NUMBER() OVER (PARTITION BY p.athlete_id ORDER BY p.created_at, p.id) AS number,
				p.section, p.time_ms, p.note, p.created_at
			 FROM parts p JOIN users u ON u.id = p.athlete_id
			 WHERE p.event_id = ?
			 ORDER BY u.name_lc, u.tag_lc, p.created_at, p.id`
		)
		.bind(eventId)
		.all<PartRow>();
	return results;
}

function validate(input: Omit<PartInput, 'athleteId'>) {
	if (!isSection(input.section))
		throw new UserError('Bitte wähl einen Bereich (Start, Mitte, Oben).');
	const t = input.timeMs;
	if (t !== null && (!Number.isFinite(t) || t < 200 || t > 99_999))
		throw new UserError('Die Zeit muss zwischen 0.200 und 99.999 Sekunden liegen.');
	return { section: input.section, timeMs: t, note: input.note.trim().slice(0, 200) || null };
}

async function requireWritable(db: D1Database, user: User, eventId: string, athleteId: string) {
	const ev = await getEvent(db, eventId);
	if (!ev) throw new UserError('Einheit nicht gefunden.', 404);
	if (ev.category !== 'wand') throw new UserError('Parts gibt es nur bei Wand-Einheiten.');
	if (!(await canWriteRunFor(db, user, ev, athleteId)))
		throw new UserError('Du darfst für diese Person keine Parts eintragen.', 403);
}

/** Legt einen Part an. Gibt die ID zurück. Optional als Teil einer größeren Aktion (statements). */
export async function addPart(db: D1Database, user: User, eventId: string, input: PartInput) {
	await requireWritable(db, user, eventId, input.athleteId);
	const v = validate(input);
	const id = crypto.randomUUID();
	const now = Date.now();
	await db
		.prepare(
			`INSERT INTO parts (id, event_id, athlete_id, section, time_ms, note, created_by, created_at, updated_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
		)
		.bind(id, eventId, input.athleteId, v.section, v.timeMs, v.note, user.id, now, now)
		.run();
	return id;
}

async function getPart(db: D1Database, id: string) {
	return db
		.prepare('SELECT id, event_id, athlete_id FROM parts WHERE id = ?')
		.bind(id)
		.first<{ id: string; event_id: string; athlete_id: string }>();
}

async function requireWritablePart(db: D1Database, user: User, partId: string) {
	const p = await getPart(db, partId);
	if (!p) throw new UserError('Part nicht gefunden.', 404);
	await requireWritable(db, user, p.event_id, p.athlete_id).catch(() => {
		throw new UserError('Du darfst diesen Part nicht bearbeiten.', 403);
	});
	return p;
}

export async function updatePart(
	db: D1Database,
	user: User,
	partId: string,
	input: Omit<PartInput, 'athleteId'>
) {
	await requireWritablePart(db, user, partId);
	const v = validate(input);
	await db
		.prepare('UPDATE parts SET section = ?, time_ms = ?, note = ?, updated_at = ? WHERE id = ?')
		.bind(v.section, v.timeMs, v.note, Date.now(), partId)
		.run();
}

export async function deletePart(db: D1Database, user: User, partId: string) {
	await requireWritablePart(db, user, partId);
	// Videos bleiben erhalten (part_id wird per Fremdschlüssel auf NULL gesetzt)
	await db.prepare('UPDATE videos SET part_id = NULL WHERE part_id = ?').bind(partId).run();
	await db.prepare('DELETE FROM parts WHERE id = ?').bind(partId).run();
}

/** Prüft, ob der Part zu Einheit und Person passt (für Video-Verknüpfungen). */
export async function checkPart(
	db: D1Database,
	partId: string,
	eventId: string,
	athleteId: string
) {
	const p = await getPart(db, partId);
	if (!p || p.event_id !== eventId || p.athlete_id !== athleteId)
		throw new UserError('Dieser Part gehört nicht zu dieser Einheit bzw. Person.');
}
