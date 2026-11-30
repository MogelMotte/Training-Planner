import { describe, expect, it } from 'vitest';
import { angleAt, frameIndexAt } from './analysis.ts';

describe('frameIndexAt', () => {
	const frames = [0, 1 / 60, 2 / 60, 3 / 60].map((t) => ({ t }));
	it('findet das passende Bild', () => {
		expect(frameIndexAt(frames, 0)).toBe(0);
		expect(frameIndexAt(frames, 1.5 / 60)).toBe(1);
		expect(frameIndexAt(frames, 2 / 60)).toBe(2);
		expect(frameIndexAt(frames, 10)).toBe(3);
		expect(frameIndexAt(frames, -1)).toBe(0);
		expect(frameIndexAt([], 1)).toBe(-1);
	});
});

describe('angleAt', () => {
	it('rechnet Winkel in Grad', () => {
		expect(angleAt({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: 0, y: 1 })).toBeCloseTo(90);
		expect(angleAt({ x: 1, y: 0 }, { x: 0, y: 0 }, { x: -1, y: 0 })).toBeCloseTo(180);
		expect(angleAt({ x: 1, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBeCloseTo(45);
		expect(angleAt({ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 })).toBe(0);
	});
});
