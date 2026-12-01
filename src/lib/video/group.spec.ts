import { describe, expect, it } from 'vitest';
import {
	filterByKind,
	groupByAthlete,
	groupByTraining,
	sortByTime,
	type ListedVideo
} from './group.ts';

const v = (
	id: string,
	athlete: string,
	date: string,
	run: number | null,
	event = date
): ListedVideo => ({
	id,
	athlete_id: athlete,
	athlete_name: athlete,
	created_at: Number(id.replace(/\D/g, '')),
	event_id: event,
	event_date: date,
	event_start_time: null,
	event_label: 'Wand',
	run_number: run
});

describe('Videos gruppieren', () => {
	const list = [
		v('1', 'Mia', '2026-11-01', 2),
		v('2', 'Leo', '2026-11-01', null),
		v('3', 'Mia', '2026-11-01', 1),
		v('4', 'Mia', '2026-11-08', null)
	];

	it('nach Training: neuestes zuerst, darin nach Name und Run', () => {
		const g = groupByTraining(list);
		expect(g.map((x) => x.date)).toEqual(['2026-11-08', '2026-11-01']);
		expect(g[1].videos.map((x) => x.id)).toEqual(['2', '3', '1']);
	});

	it('nach Athlet:in: alphabetisch, darin neuestes Datum zuerst und nach Run', () => {
		const g = groupByAthlete(list);
		expect(g.map((x) => x.label)).toEqual(['Leo', 'Mia']);
		expect(g[1].videos.map((x) => x.id)).toEqual(['4', '3', '1']);
	});
});

describe('Videos nach Zeit sortieren', () => {
	const t = (id: string, ms: number | null, status = 'valid') => ({
		id,
		created_at: 1,
		run_status: ms === null ? null : status,
		run_time_ms: ms
	});
	const list = [t('a', 6100), t('b', null), t('c', 5200), t('d', 5900, 'fall'), t('e', 5450)];

	it('schnellste und langsamste zuerst, ohne Zeit am Ende', () => {
		expect(sortByTime(list, 'schnell', null).map((v) => v.id)).toEqual(['c', 'e', 'a', 'b', 'd']);
		expect(
			sortByTime(list, 'langsam', null)
				.map((v) => v.id)
				.slice(0, 3)
		).toEqual(['a', 'e', 'c']);
	});

	it('am nächsten an einer Zielzeit', () => {
		expect(
			sortByTime(list, 'naehe', 5400)
				.map((v) => v.id)
				.slice(0, 3)
		).toEqual(['e', 'c', 'a']);
	});
});

describe('filterByKind', () => {
	const vids = [
		{ id: 'r', part_id: null, part_section: null },
		{ id: 's', part_id: 'p1', part_section: 'start' },
		{ id: 'o', part_id: 'p2', part_section: 'oben' }
	];
	it('trennt Runs und Parts', () => {
		expect(filterByKind(vids, 'alle').map((v) => v.id)).toEqual(['r', 's', 'o']);
		expect(filterByKind(vids, 'runs').map((v) => v.id)).toEqual(['r']);
		expect(filterByKind(vids, 'parts').map((v) => v.id)).toEqual(['s', 'o']);
		expect(filterByKind(vids, 'parts', 'oben').map((v) => v.id)).toEqual(['o']);
	});
});
