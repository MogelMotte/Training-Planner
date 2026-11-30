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
}

/** Innerhalb einer Gruppe: nach Run-Nummer (Videos ohne Run am Ende), dann nach Upload-Zeit. */
export const byRun = (a: ListedVideo, b: ListedVideo) =>
	(a.run_number ?? Infinity) - (b.run_number ?? Infinity) || a.created_at - b.created_at;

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
}

const validTime = (v: Timed) =>
	v.run_status === 'valid' && v.run_time_ms != null ? v.run_time_ms : null;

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
