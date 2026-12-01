import { describe, expect, it } from 'vitest';
import { runLabel, videoFileName } from './labels.ts';

describe('Video-Beschriftungen', () => {
	it('Run-Label', () => {
		expect(runLabel(3, 'valid', 5130)).toBe('Run 3 · 5.130');
		expect(runLabel(1, 'fall', null)).toBe('Run 1 · Fall');
		expect(runLabel(null, null, null)).toBeNull();
	});

	it('Dateiname ohne Sonderzeichen', () => {
		expect(
			videoFileName({
				athlete_name: 'Jöns Müller',
				event_date: '2026-11-30',
				run_number: 3,
				run_status: 'valid',
				run_time_ms: 5130,
				id: 'abcdef123'
			})
		).toBe('Jons-Muller_2026-11-30_Run-3_5.130.mp4');
		expect(
			videoFileName({
				athlete_name: 'Mia',
				event_date: '2026-11-30',
				run_number: null,
				run_status: null,
				run_time_ms: null,
				id: 'abcdef123'
			})
		).toBe('Mia_2026-11-30_abcdef.mp4');
	});
});

describe('Parts im Dateinamen', () => {
	it('nennt Part, Bereich und Zeit', () => {
		expect(
			videoFileName({
				athlete_name: 'Mia',
				event_date: '2026-12-01',
				run_number: null,
				run_status: null,
				run_time_ms: null,
				part_number: 2,
				part_section: 'start',
				part_time_ms: 1850,
				id: 'abcdef123'
			})
		).toBe('Mia_2026-12-01_Part-2-start_1.850.mp4');
	});
});
