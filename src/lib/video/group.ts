/** Sortieren und Gruppieren von Videos für die Anzeige. */
export interface ListedVideo {
	id: string;
	athlete_id: string;
	athlete_name: string;
	created_at: number;
	event_id: string;
	event_date: string;
	event_start_time: string | null;
	event_label: string;
	run_number: number | null;
	part_number?: number | null;
}

/**
 * Innerhalb einer Gruppe: erst Runs nach Nummer, dann Parts nach Nummer,
 * Videos ohne Verknüpfung am Ende, sonst nach Upload-Zeit.
 */
const order = (v: ListedVideo) =>
	v.run_number != null ? v.run_number : v.part_number != null ? 1000 + v.part_number : Infinity;
export const byRun = (a: ListedVideo, b: ListedVideo) =>
	order(a) - order(b) || a.created_at - b.created_at;

/** Filter: alle, nur Runs (inkl. Videos ohne Verknüpfung) oder nur Parts (optional ein Bereich). */
export type VideoKind = 'alle' | 'runs' | 'parts';

export function filterByKind<T extends { part_id?: string | null; part_section?: string | null }>(
	videos: T[],
	kind: VideoKind,
	section: string | null = null
) {
	if (kind === 'alle') return videos;
	if (kind === 'runs') return videos.filter((v) => !v.part_id);
	return videos.filter((v) => v.part_id && (!section || v.part_section === section));
}

export function groupByTraining<T extends ListedVideo>(videos: T[]) {
	const groups = new Map<
		string,
		{ key: string; date: string; time: string | null; label: string; videos: T[] }
	>();
	for (const v of videos) {
		let g = groups.get(v.event_id);
		if (!g) {
			g = {
				key: v.event_id,
				date: v.event_date,
				time: v.event_start_time,
				label: v.event_label,
				videos: []
			};
			groups.set(v.event_id, g);
		}
		g.videos.push(v);
	}
	const list = [...groups.values()];
	for (const g of list)
		g.videos.sort((a, b) => a.athlete_name.localeCompare(b.athlete_name, 'de') || byRun(a, b));
	return list.sort(
		(a, b) => b.date.localeCompare(a.date) || (b.time ?? '').localeCompare(a.time ?? '')
	);
}

export function groupByAthlete<T extends ListedVideo>(videos: T[]) {
	const groups = new Map<string, { key: string; label: string; videos: T[] }>();
	for (const v of videos) {
		let g = groups.get(v.athlete_id);
		if (!g) {
			g = { key: v.athlete_id, label: v.athlete_name, videos: [] };
			groups.set(v.athlete_id, g);
		}
		g.videos.push(v);
	}
	const list = [...groups.values()];
	for (const g of list)
		g.videos.sort((a, b) => b.event_date.localeCompare(a.event_date) || byRun(a, b));
	return list.sort((a, b) => a.label.localeCompare(b.label, 'de'));
}

export type VideoSort = 'gruppiert' | 'schnell' | 'langsam' | 'naehe';

interface Timed {
	created_at: number;
	run_status?: string | null;
	run_time_ms?: number | null;
	part_time_ms?: number | null;
}

/** Gültige Zeit: Laufzeit eines gültigen Runs oder die Zeit eines Parts. */
const validTime = (v: Timed) =>
	v.run_status === 'valid' && v.run_time_ms != null ? v.run_time_ms : (v.part_time_ms ?? null);

/**
 * Sortiert nach Laufzeit des verknüpften Runs. Videos ohne gültige Zeit kommen ans Ende.
 * „naehe“: geringste Abweichung zur Zielzeit zuerst.
 */
export function sortByTime<T extends Timed>(
	videos: T[],
	sort: Exclude<VideoSort, 'gruppiert'>,
	targetMs: number | null
) {
	const key = (v: T) => {
		const t = validTime(v);
		if (t === null) return Infinity;
		if (sort === 'schnell') return t;
		if (sort === 'langsam') return -t;
		return targetMs === null ? t : Math.abs(t - targetMs);
	};
	return [...videos].sort((a, b) => key(a) - key(b) || b.created_at - a.created_at);
}
