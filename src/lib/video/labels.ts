/** Beschriftungen und Dateinamen für Videos (Client und Server). */
import { formatMs } from '#lib/runs.ts';

export function runLabel(number: number | null, status: string | null, timeMs: number | null) {
	if (number === null) return null;
	const result = status === 'valid' ? formatMs(timeMs) : status === 'fall' ? 'Fall' : 'Fehlstart';
	return `Run ${number} · ${result}`;
}

/** „Run 3 · 5.130 · RT 0.152“ – mit Reaktionszeit, wenn vorhanden */
export function runLabelLong(
	number: number | null,
	status: string | null,
	timeMs: number | null,
	reactionMs: number | null,
	assistKg: number | null = null
) {
	const base = runLabel(number, status, timeMs);
	if (!base) return null;
	const withRt = reactionMs === null ? base : `${base} · RT ${formatMs(reactionMs)}`;
	return assistKg === null ? withRt : `${withRt} · ↑${assistKg} kg`;
}

/** z. B. „Mia_2026-11-30_Run-3_5.130.mp4“ – nur Zeichen, die überall als Dateiname gehen. */
export function videoFileName(v: {
	athlete_name: string;
	event_date: string;
	run_number: number | null;
	run_status: string | null;
	run_time_ms: number | null;
	part_number?: number | null;
	part_section?: string | null;
	part_time_ms?: number | null;
	id: string;
}) {
	const safe = (s: string) =>
		s
			.normalize('NFKD')
			.replace(/[̀-ͯ]/g, '')
			.replace(/[^A-Za-z0-9.-]+/g, '-')
			.replace(/^-+|-+$/g, '');
	const parts = [safe(v.athlete_name) || 'Video', v.event_date];
	if (v.run_number !== null) {
		parts.push(`Run-${v.run_number}`);
		parts.push(
			v.run_status === 'valid'
				? formatMs(v.run_time_ms)
				: v.run_status === 'fall'
					? 'Fall'
					: 'Fehlstart'
		);
	} else if (v.part_number != null && v.part_section) {
		parts.push(`Part-${v.part_number}-${safe(v.part_section)}`);
		if (v.part_time_ms != null) parts.push(formatMs(v.part_time_ms));
	} else parts.push(v.id.slice(0, 6));
	return `${parts.join('_')}.mp4`;
}

export interface RunInfo {
	number: number;
	status: string | null;
	timeMs: number | null;
	reactionMs: number | null;
	/** Entlastung in kg (null = ohne) */
	assistKg: number | null;
}

/** Run-Daten eines Videos für die Anzeige (null = ohne Run). */
export function runInfo(v: {
	run_number: number | null;
	run_status: string | null;
	run_time_ms: number | null;
	run_reaction_ms: number | null;
	run_assist_kg?: number | null;
}): RunInfo | null {
	if (v.run_number === null) return null;
	return {
		number: v.run_number,
		status: v.run_status,
		timeMs: v.run_time_ms,
		reactionMs: v.run_reaction_ms,
		assistKg: v.run_assist_kg ?? null
	};
}

/** Part-Daten eines Videos für die Anzeige (null = kein Part). */
export function partInfo(v: {
	part_id?: string | null;
	part_number?: number | null;
	part_section?: string | null;
	part_time_ms?: number | null;
}) {
	if (!v.part_id || v.part_number == null || !v.part_section) return null;
	return { number: v.part_number, section: v.part_section, timeMs: v.part_time_ms ?? null };
}
