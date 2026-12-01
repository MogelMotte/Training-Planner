#!/usr/bin/env node
/**
 * Testdaten (Seed): 1 Coach, 3 Athlet:innen, 1 Gruppe, Trainings der letzten 4 und nächsten 2 Wochen,
 * Beispiel-Runs mit Fortschritt, Kraftwerte, Notizen, eine Phase, ein Wettkampf, eine Krankmeldung.
 *
 *   npm run seed            → lokale Datenbank (für `npm run dev` / `npm run preview`)
 *   npm run seed -- --remote → echte Datenbank auf Cloudflare (Achtung: nur zum Ausprobieren!)
 *
 * Das Skript ist wiederholbar: vorhandene Demo-Daten (E-Mails @demo.speedplanner) werden zuerst gelöscht.
 * Alle Demo-Konten haben das Passwort „demo1234“.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { webcrypto as crypto } from 'node:crypto';

const remote = process.argv.includes('--remote');
const PASSWORD = 'demo1234';
const DOMAIN = 'demo.speedplanner';

// --- Hilfen ------------------------------------------------------------------------------

const uuid = () => crypto.randomUUID();
const q = (v) =>
	v === null || v === undefined
		? 'NULL'
		: typeof v === 'number'
			? String(v)
			: `'${String(v).replaceAll("'", "''")}'`;
const insert = (table, row) =>
	`INSERT INTO ${table} (${Object.keys(row).join(', ')}) VALUES (${Object.values(row).map(q).join(', ')});`;

async function hashPassword(password) {
	const salt = crypto.getRandomValues(new Uint8Array(16));
	const key = await crypto.subtle.importKey(
		'raw',
		new TextEncoder().encode(password),
		'PBKDF2',
		false,
		['deriveBits']
	);
	const bits = await crypto.subtle.deriveBits(
		{ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100_000 },
		key,
		256
	);
	const b64 = (b) => Buffer.from(b).toString('base64');
	return `pbkdf2$100000$${b64(salt)}$${b64(new Uint8Array(bits))}`;
}

/** Heute in Zürich als YYYY-MM-DD */
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Zurich' }).format(new Date());
const addDays = (iso, n) => {
	const d = new Date(iso + 'T00:00:00Z');
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
};
const weekday = (iso) => (new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7; // 0 = Mo
const monday = addDays(today, -weekday(today));

// Einfacher, reproduzierbarer Zufall
let seed = 42;
const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

// --- Daten -------------------------------------------------------------------------------

const now = Date.now();
const sql = [];
const people = [
	{ key: 'coach', name: 'Coach', tag: 'DEMO', role: 'coach' },
	{ key: 'mia', name: 'Mia', tag: 'SPD1', role: 'athlete', base: 6.4, rt: 0.17 },
	{ key: 'leo', name: 'Leo', tag: 'SPD2', role: 'athlete', base: 5.9, rt: 0.15 },
	{ key: 'nina', name: 'Nina', tag: 'SPD3', role: 'athlete', base: 7.1, rt: 0.19 }
];

const ids = Object.fromEntries(people.map((p) => [p.key, uuid()]));
const emails = people.map((p) => `${p.key}@${DOMAIN}`);

// Aufräumen (Reihenfolge wegen Fremdschlüsseln)
const demoUsers = `(SELECT id FROM users WHERE email LIKE '%@${DOMAIN}')`;
sql.push(
	`DELETE FROM training_groups WHERE owner_id IN ${demoUsers};`,
	`DELETE FROM videos WHERE uploaded_by IN ${demoUsers} OR athlete_id IN ${demoUsers};`,
	`DELETE FROM runs WHERE athlete_id IN ${demoUsers} OR created_by IN ${demoUsers};`,
	`DELETE FROM events WHERE created_by IN ${demoUsers};`,
	`DELETE FROM phases WHERE created_by IN ${demoUsers};`,
	`DELETE FROM exercises WHERE coach_id IN ${demoUsers};`,
	`DELETE FROM users WHERE email LIKE '%@${DOMAIN}';`
);

const hash = await hashPassword(PASSWORD);
for (const p of people)
	sql.push(
		insert('users', {
			id: ids[p.key],
			email: `${p.key}@${DOMAIN}`,
			password_hash: hash,
			name: p.name,
			tag: p.tag,
			name_lc: p.name.toLowerCase(),
			tag_lc: p.tag.toLowerCase(),
			role: p.role,
			created_at: now
		})
	);

const athletes = people.filter((p) => p.role === 'athlete');
const groupId = uuid();
sql.push(
	insert('training_groups', {
		id: groupId,
		name: 'Speed Kader',
		owner_id: ids.coach,
		created_at: now
	})
);
sql.push(
	insert('group_members', { group_id: groupId, user_id: ids.coach, role: 'coach', added_at: now })
);
for (const a of athletes) {
	sql.push(
		insert('group_members', {
			group_id: groupId,
			user_id: ids[a.key],
			role: 'athlete',
			added_at: now
		})
	);
	sql.push(
		insert('coach_athletes', { coach_id: ids.coach, athlete_id: ids[a.key], created_at: now })
	);
}

// Trainingsphase über den ganzen Zeitraum
sql.push(
	insert('phases', {
		id: uuid(),
		group_id: groupId,
		created_by: ids.coach,
		type: 'maximalkraft',
		start_date: addDays(monday, -28),
		end_date: addDays(monday, 13),
		all_athletes: 1,
		note: 'Fokus auf schwere Grundübungen, 3–5 Wiederholungen.',
		created_at: now,
		updated_at: now
	})
);

let eventCount = 0;
let runCount = 0;
function event(fields) {
	const id = uuid();
	eventCount++;
	sql.push(
		insert('events', {
			id,
			group_id: groupId,
			created_by: ids.coach,
			type: 'training',
			category: null,
			title: null,
			location: null,
			date: fields.date,
			end_date: fields.end_date ?? fields.date,
			start_time: null,
			end_time: null,
			plan: null,
			all_athletes: 1,
			visibility: 'group',
			absence_kind: null,
			created_at: now,
			updated_at: now,
			...fields
		})
	);
	return id;
}

// 6 Wochen: Mo Kraft, Di + Do Wand, Fr Ausdauer
for (let w = -4; w <= 1; w++) {
	const mo = addDays(monday, w * 7);
	const kraft = event({
		date: mo,
		category: 'kraft',
		title: 'Maximalkraft',
		location: 'Kraftraum',
		start_time: '17:30',
		end_time: '19:00',
		plan: 'Aufwärmen 15 min (Mobility, leichte Sätze)\nHauptteil siehe Übungen\nAbschluss: Core 10 min'
	});
	[
		['std-squats', 5, '3', 180, 100],
		['std-kreuzheben', 4, '3', 180, 110],
		['std-klimmzuege', 4, '5', 120, 10],
		['std-bankdruecken', 3, '5', 150, 60]
	].forEach(([ex, sets, reps, rest, kg], i) =>
		sql.push(
			insert('event_exercises', {
				id: uuid(),
				event_id: kraft,
				exercise_id: ex,
				position: i,
				sets,
				reps,
				rest_seconds: rest,
				weight_kg: kg
			})
		)
	);

	for (const [offset, title] of [
		[1, 'Starts & Leiter'],
		[3, 'Ganze Läufe']
	]) {
		const date = addDays(mo, offset);
		const wall = event({
			date,
			category: 'wand',
			title,
			location: 'Kletterhalle Speedwand',
			start_time: '18:00',
			end_time: '20:00',
			plan:
				offset === 1
					? 'Einklettern 20 min\n6× Start bis Leiter\n4× ganze Läufe, volle Pause'
					: 'Einklettern 20 min\n8× ganze Läufe mit Zeitmessung\nVideo-Analyse'
		});
		// Runs nur für vergangene Trainings
		if (date > today) continue;
		const progress = (w + 4) / 5; // 0 … 1 über die Wochen
		for (const a of athletes) {
			const count = 4 + Math.floor(rand() * 3);
			for (let r = 0; r < count; r++) {
				const roll = rand();
				const status = roll < 0.12 ? 'fall' : roll < 0.17 ? 'false_start' : 'valid';
				// Bei „Starts & Leiter“ die letzten zwei Läufe mit Entlastung (abwechselnd 10/15 kg)
				const assist =
					offset === 1 && r >= count - 2 && status === 'valid' ? (w % 2 ? 10 : 15) : null;
				const time = Math.round(
					(a.base - progress * 0.25 + rand() * 0.35 - (assist ? assist * 0.04 : 0)) * 1000
				);
				const reaction =
					status === 'false_start'
						? -Math.round(rand() * 60)
						: Math.round((a.rt + rand() * 0.05) * 1000);
				const parts = ['tomoa', 'leiter', 'mid', 'oben', 'abschlag'];
				runCount++;
				sql.push(
					insert('runs', {
						id: uuid(),
						event_id: wall,
						athlete_id: ids[a.key],
						status,
						time_ms: status === 'valid' ? time : null,
						reaction_ms: reaction,
						fall_part: status === 'fall' ? parts[Math.floor(rand() * parts.length)] : null,
						lane: r % 2 ? 'rechts' : 'links',
						note: null,
						assist_kg: assist,
						created_by: ids[a.key],
						created_at: now - (1000 - w * 100 - offset * 10 - r) * 60000,
						updated_at: now
					})
				);
			}
		}
	}

	event({
		date: addDays(mo, 4),
		category: 'ausdauer',
		title: 'Intervalle',
		location: 'Laufbahn',
		start_time: '17:00',
		end_time: '18:00',
		plan: '10 min einlaufen\n8× 200 m zügig, 200 m Trabpause\n10 min auslaufen'
	});
}

// Wettkampf (Samstag nächste Woche, 2 Tage)
event({
	type: 'competition',
	title: 'Swiss Cup Speed',
	location: 'Villars',
	date: addDays(monday, 12),
	end_date: addDays(monday, 13),
	plan: 'Anreise Freitagabend. Qualifikation Samstag, Finals Sonntag.'
});

// Eigene Einträge der Athlet:innen
const own = (key, fields) => {
	const id = event({ group_id: null, created_by: ids[key], all_athletes: 0, ...fields });
	sql.push(insert('event_athletes', { event_id: id, athlete_id: ids[key] }));
};
own('mia', {
	type: 'exam',
	title: 'Mathe-Klausur',
	date: addDays(monday, 9),
	start_time: '08:00',
	end_time: '10:00'
});
own('nina', {
	type: 'absence',
	absence_kind: 'sick',
	title: 'Erkältung',
	date: addDays(today, -1),
	end_date: addDays(today, 2),
	plan: 'Kein Fieber, aber Halsweh. Leichtes Training ab Freitag möglich.'
});

// Kraftwerte und Notizen
const strength = (key, author, exercise, kind, kg, reps, date) =>
	sql.push(
		insert('strength_values', {
			id: uuid(),
			athlete_id: ids[key],
			author_id: ids[author],
			exercise,
			kind,
			weight_kg: kg,
			reps,
			date,
			created_at: now
		})
	);
for (const [key, f] of [
	['mia', 0.8],
	['leo', 1],
	['nina', 0.7]
]) {
	for (const [i, d] of [-56, -28, -3].entries()) {
		strength(key, 'coach', 'squats', '1rm', Math.round((95 + i * 5) * f), null, addDays(today, d));
		strength(
			key,
			'coach',
			'kreuzheben',
			'1rm',
			Math.round((110 + i * 5) * f),
			null,
			addDays(today, d)
		);
		strength(
			key,
			key,
			'bankdruecken',
			'workset',
			Math.round((50 + i * 2.5) * f),
			6,
			addDays(today, d + 1)
		);
	}
	strength(key, key, 'klimmzuege', 'workset', 10, 5, addDays(today, -2));
}

const note = (key, author, area, topic, date, text) =>
	sql.push(
		insert('coach_notes', {
			id: uuid(),
			athlete_id: ids[key],
			author_id: ids[author],
			area,
			topic,
			date,
			text,
			created_at: now,
			updated_at: now
		})
	);
note('mia', 'coach', 'wand', 'leiter', addDays(today, -14), 'Füße früher setzen, Blick nach oben.');
note(
	'mia',
	'coach',
	'wand',
	'leiter',
	addDays(today, -3),
	'Viel besser! Jetzt noch die Hüfte näher an die Wand.'
);
note(
	'mia',
	'mia',
	'wand',
	'mid',
	addDays(today, -3),
	'Mid-Skip fühlt sich sicherer an, links rutsche ich manchmal ab.'
);
note(
	'leo',
	'coach',
	'wand',
	'tomoa',
	addDays(today, -7),
	'Absprung explosiver, rechter Arm höher.'
);
note('leo', 'coach', 'kraft', 'squats', addDays(today, -3), 'Tiefe passt, Knie stabil halten.');
note(
	'nina',
	'coach',
	'wand',
	'abschlag',
	addDays(today, -5),
	'Beim Abschlag nicht abbremsen – durchziehen!'
);

// --- Ausführen ---------------------------------------------------------------------------

mkdirSync('.wrangler', { recursive: true });
const file = '.wrangler/seed.sql';
writeFileSync(file, sql.join('\n') + '\n');

const target = remote ? '--remote' : '--local';
const run = (args) => execFileSync('npx', ['wrangler', ...args], { stdio: 'inherit' });
console.log(`\n→ Migrationen einspielen (${target}) …`);
run(['d1', 'migrations', 'apply', 'DB', target]);
console.log(`\n→ Testdaten schreiben (${target}) …`);
run(['d1', 'execute', 'DB', target, `--file=${file}`]);

console.log(`
✔ Testdaten angelegt: ${people.length} Konten, 1 Gruppe, ${eventCount} Einträge, ${runCount} Runs.

  Anmelden mit (Passwort jeweils „${PASSWORD}“):
${emails.map((e) => `    ${e}`).join('\n')}
`);
