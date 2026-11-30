import { describe, expect, it } from 'vitest';
import { groupByAthlete, groupByTraining, type ListedVideo } from './group.ts';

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
