import { describe, expect, it } from 'vitest';
import { buildLenses, lensKind } from './lenses.ts';

const dev = (deviceId: string, label: string) => ({ deviceId, label });

describe('Kamera-Auswahl wie in der Kamera-App', () => {
	it('erkennt iPhone-Kameras (Deutsch und Englisch)', () => {
		expect(lensKind('Rückseitige Ultraweitwinkelkamera')).toBe('ultra');
		expect(lensKind('Back Ultra Wide Camera')).toBe('ultra');
		expect(lensKind('Rückseitige Telefotokamera')).toBe('tele');
		expect(lensKind('Rückseitige Dreifachkamera')).toBe('multi');
		expect(lensKind('Rückseitige Dual-Weitwinkelkamera')).toBe('multi');
		expect(lensKind('Vorderseitige Kamera')).toBe('front');
		expect(lensKind('Rückseitige LiDAR-Tiefenkamera')).toBe('depth');
		expect(lensKind('camera2 0, facing back')).toBe('unknown');
		expect(lensKind('camera2 1, facing front')).toBe('front');
	});

	it('iPhone: 0,5× / 1× / Tele / Vorne statt Gerätenamen', () => {
		const lenses = buildLenses(
			[
				dev('front', 'Vorderseitige Kamera'),
				dev('wide', 'Rückseitige Kamera'),
				dev('ultra', 'Rückseitige Ultraweitwinkelkamera'),
				dev('tele', 'Rückseitige Telefotokamera'),
				dev('triple', 'Rückseitige Dreifachkamera'),
				dev('lidar', 'Rückseitige LiDAR-Tiefenkamera')
			],
			() => null
		);
		expect(lenses.map((l) => [l.label, l.deviceId])).toEqual([
			['0,5×', 'ultra'],
			['1×', 'wide'],
			['Tele', 'tele'],
			['Vorne', 'front']
		]);
	});

	it('Android mit Zoom: 0,5× nur wenn möglich, 2×/3×/5× bis zum Maximum', () => {
		const devices = [dev('a', 'camera2 0, facing back'), dev('b', 'camera2 1, facing front')];
		const lenses = buildLenses(devices, (id) => (id === 'a' ? { min: 0.5, max: 4 } : null));
		expect(lenses.map((l) => [l.label, l.zoom])).toEqual([
			['0,5×', 0.5],
			['1×', 1],
			['2×', 2],
			['3×', 3],
			['Vorne', null]
		]);
	});

	it('Weitwinkel mit 0,7× (Zoom der Hauptkamera) wird mit echtem Wert angezeigt', () => {
		const lenses = buildLenses([dev('a', 'camera2 0, facing back')], () => ({ min: 0.7, max: 8 }));
		expect(lenses.map((l) => [l.label, l.zoom])).toEqual([
			['0,7×', 0.7],
			['1×', 1],
			['2×', 2],
			['3×', 3],
			['5×', 5]
		]);
	});

	it('Android ohne Zoom-Infos: erste weitere Rückkamera = „Weitwinkel“, dann „Kamera 2“', () => {
		const lenses = buildLenses(
			[
				dev('a', 'camera2 0, facing back'),
				dev('b', 'camera2 1, facing front'),
				dev('c', 'camera2 2, facing back'),
				dev('d', 'camera2 3, facing back')
			],
			() => null
		);
		expect(lenses.map((l) => [l.label, l.deviceId])).toEqual([
			['Weitwinkel', 'c'],
			['1×', 'a'],
			['Kamera 2', 'd'],
			['Vorne', 'b']
		]);
	});
});
