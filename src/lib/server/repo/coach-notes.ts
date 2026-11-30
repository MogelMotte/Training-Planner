/**
 * Coach-Notizen pro Athlet:in (Wandparts und Kraftübungen) und Kraftwerte (1RM, Arbeitssätze).
 *
 * Rechte:
 * - Schreiben: nur Coaches, die mit der Person verbunden sind.
 * - Lesen: die Person selbst und alle mit ihr verbundenen Coaches – sonst niemand.
 * - Bearbeiten/Löschen: nur der Coach, der den Eintrag geschrieben hat.
 */
import { isISODate, todayISO } from '#lib/dates.ts';
import { isStrengthExercise, isValidTopic, topicLabel } from '#lib/notes.ts';
import { formatRiotId } from '#lib/riot-id.ts';
import { UserError } from '../errors.ts';
import { isCoachOf } from '../permissions.ts';
import { notifyStatement } from './notifications.ts';
import type { User } from './users.ts';

export interface NoteRow {
	id: string;
	athlete_id: string;
	coach_id: string;
	coach_name: string;
	coach_tag: string;
	area: 'wand' | 'kraft';
	topic: string;
	date: string;
	text: string;
	created_at: number;
	updated_at: number;
}

export interface StrengthRow {
	id: string;
	athlete_id: string;
	coach_id: string;
	coach_name: string;
	exercise: string;
	kind: '1rm' | 'workset';
	weight_kg: number;
	reps: number | null;
	date: string;
	created_at: number;
}

export async function canReadNotes(db: D1Database, user: User, athleteId: string) {
	if (user.id === athleteId) return true;
	return user.role === 'coach' && (await isCoachOf(db, user.id, athleteId));
}

async function requireWriter(db: D1Database, coach: User, athleteId: string) {
	if (coach.role !== 'coach' || !(await isCoachOf(db, coach.id, athleteId)))
		throw new UserError('Du kannst nur für verbundene Athlet:innen Notizen schreiben.', 403);
}

export async function listNotes(db: D1Database, athleteId: string) {
	const { results } = await db
		.prepare(
			`SELECT n.id, n.athlete_id, n.coach_id, u.name AS coach_name, u.tag AS coach_tag, n.area, n.topic,
				n.date, n.text, n.created_at, n.updated_at
			 FROM coach_notes n JOIN users u ON u.id = n.coach_id
			 WHERE n.athlete_id = ? ORDER BY n.date DESC, n.created_at DESC`
		)
		.bind(athleteId)
		.all<NoteRow>();
	return results;
}

export async function listStrengthValues(db: D1Database, athleteId: string) {
	const { results } = await db
		.prepare(
			`SELECT s.id, s.athlete_id, s.coach_id, u.name AS coach_name, s.exercise, s.kind, s.weight_kg, s.reps,
				s.date, s.created_at
			 FROM strength_values s JOIN users u ON u.id = s.coach_id
			 WHERE s.athlete_id = ? ORDER BY s.date DESC, s.created_at DESC`
		)
		.bind(athleteId)
		.all<StrengthRow>();
	return results;
}

function cleanDate(date: string) {
	const d = date || todayISO();
	if (!isISODate(d)) throw new UserError('Bitte gib ein gültiges Datum ein.');
	if (d > todayISO()) throw new UserError('Das Datum darf nicht in der Zukunft liegen.');
	return d;
}

function cleanText(text: string) {
	const t = text.trim();
	if (!t) throw new UserError('Bitte schreib eine Notiz.');
	if (t.length > 2000) throw new UserError('Die Notiz darf höchstens 2000 Zeichen lang sein.');
	return t;
}

export async function addNote(
	db: D1Database,
	coach: User,
	input: { athleteId: string; area: string; topic: string; date: string; text: string }
) {
	await requireWriter(db, coach, input.athleteId);
	if (!isValidTopic(input.area, input.topic)) throw new UserError('Unbekanntes Thema.');
	const now = Date.now();
	const id = crypto.randomUUID();
	await db.batch([
		db
			.prepare(
				`INSERT INTO coach_notes (id, athlete_id, coach_id, area, topic, date, text, created_at, updated_at)
				 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
			)
			.bind(
				id,
				input.athleteId,
				coach.id,
				input.area,
				input.topic,
				cleanDate(input.date),
				cleanText(input.text),
				now,
				now
			),
		notifyStatement(db, input.athleteId, 'note_added', {
			from: formatRiotId(coach),
			topic: topicLabel(input.area, input.topic)
		})
	]);
	return id;
}

async function ownNote(db: D1Database, coach: User, id: string) {
	const note = await db
		.prepare('SELECT id, athlete_id, coach_id FROM coach_notes WHERE id = ?')
		.bind(id)
		.first<{ id: string; athlete_id: string; coach_id: string }>();
	if (!note || note.coach_id !== coach.id)
		throw new UserError('Du kannst nur deine eigenen Notizen bearbeiten.', 403);
	await requireWriter(db, coach, note.athlete_id);
	return note;
}

export async function updateNote(
	db: D1Database,
	coach: User,
	id: string,
	input: { date: string; text: string }
) {
	await ownNote(db, coach, id);
	await db
		.prepare('UPDATE coach_notes SET date = ?, text = ?, updated_at = ? WHERE id = ?')
		.bind(cleanDate(input.date), cleanText(input.text), Date.now(), id)
		.run();
}

export async function deleteNote(db: D1Database, coach: User, id: string) {
	await ownNote(db, coach, id);
	await db.prepare('DELETE FROM coach_notes WHERE id = ?').bind(id).run();
}

export async function addStrengthValue(
	db: D1Database,
	coach: User,
	input: {
		athleteId: string;
		exercise: string;
		kind: string;
		weightKg: number;
		reps: number | null;
		date: string;
	}
) {
	await requireWriter(db, coach, input.athleteId);
	if (!isStrengthExercise(input.exercise)) throw new UserError('Unbekannte Übung.');
	if (input.kind !== '1rm' && input.kind !== 'workset') throw new UserError('Unbekannter Wert.');
	// Bei Klimmzügen ist 0 kg (nur Körpergewicht) sinnvoll, sonst mindestens etwas Gewicht
	const min = input.exercise === 'klimmzuege' ? 0 : 0.5;
	if (!Number.isFinite(input.weightKg) || input.weightKg < min || input.weightKg > 500)
		throw new UserError(`Das Gewicht muss zwischen ${min} und 500 kg liegen.`);
	let reps: number | null = null;
	if (input.kind === 'workset') {
		if (input.reps === null || !Number.isInteger(input.reps) || input.reps < 1 || input.reps > 100)
			throw new UserError('Bitte gib die Wiederholungen ein (1–100).');
		reps = input.reps;
	}
	const id = crypto.randomUUID();
	await db
		.prepare(
			`INSERT INTO strength_values (id, athlete_id, coach_id, exercise, kind, weight_kg, reps, date, created_at)
			 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
		)
		.bind(
			id,
			input.athleteId,
			coach.id,
			input.exercise,
			input.kind,
			Math.round(input.weightKg * 100) / 100,
			reps,
			cleanDate(input.date),
			Date.now()
		)
		.run();
	return id;
}

export async function deleteStrengthValue(db: D1Database, coach: User, id: string) {
	const row = await db
		.prepare('SELECT athlete_id, coach_id FROM strength_values WHERE id = ?')
		.bind(id)
		.first<{ athlete_id: string; coach_id: string }>();
	if (!row || row.coach_id !== coach.id)
		throw new UserError('Du kannst nur deine eigenen Einträge löschen.', 403);
	await requireWriter(db, coach, row.athlete_id);
	await db.prepare('DELETE FROM strength_values WHERE id = ?').bind(id).run();
}

/** Übersicht für Coaches: verbundene Athlet:innen mit Datum der letzten Notiz. */
export async function notesOverview(db: D1Database, coachId: string) {
	const { results } = await db
		.prepare(
			`SELECT u.id, u.name, u.tag,
				(SELECT MAX(n.date) FROM coach_notes n WHERE n.athlete_id = u.id) AS last_note,
				(SELECT COUNT(*) FROM coach_notes n WHERE n.athlete_id = u.id) AS note_count
			 FROM coach_athletes ca JOIN users u ON u.id = ca.athlete_id
			 WHERE ca.coach_id = ? ORDER BY u.name_lc, u.tag_lc`
		)
		.bind(coachId)
		.all<{ id: string; name: string; tag: string; last_note: string | null; note_count: number }>();
	return results;
}
