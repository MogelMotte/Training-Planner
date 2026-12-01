/**
 * Wandkarte der Speedroute für Notizen an einzelnen Stellen.
 * Eigene, vereinfachte Zeichnung: Griffe (hold), kleine Tritte (foot), Standflächen (stand)
 * und der Buzzer. Koordinaten in einem Feld von 100 × 217 (oben = oben an der Wand).
 * Vier Ausschnitte: Tomoa-Skip, Leiter + Mid-Skip, oberer Part, Abschlag.
 */
import type { WallPart } from './runs.ts';

export type SpotKind = 'hold' | 'foot' | 'stand' | 'buzzer';

export interface Spot {
	id: string;
	kind: SpotKind;
	label: string;
	/** Wandpart, zu dem eine Notiz an dieser Stelle gehört */
	part: WallPart;
	x: number;
	y: number;
	/** Breite/Höhe bei Standflächen und Buzzer */
	w?: number;
	h?: number;
	/** Drehung in Grad */
	rot?: number;
}

export type WallView = 'tomoa' | 'leiter_mid' | 'oben' | 'abschlag';

export const MAP_WIDTH = 100;
export const MAP_HEIGHT = 217;

export const WALL_VIEWS: Record<WallView, { parts: WallPart[]; spots: Spot[] }> = {
	tomoa: {
		parts: ['tomoa'],
		spots: [
			{ id: 'tomoa-g1', kind: 'hold', label: 'Griff 1', part: 'tomoa', x: 79.3, y: 151.1, rot: 40 },
			{
				id: 'tomoa-g2',
				kind: 'hold',
				label: 'Griff 2',
				part: 'tomoa',
				x: 85.9,
				y: 139.7,
				rot: -20
			},
			{ id: 'tomoa-g3', kind: 'hold', label: 'Griff 3', part: 'tomoa', x: 53.3, y: 105.4, rot: 15 },
			{ id: 'tomoa-g4', kind: 'hold', label: 'Griff 4', part: 'tomoa', x: 15.8, y: 70.7, rot: 30 },
			{ id: 'tomoa-g5', kind: 'hold', label: 'Griff 5', part: 'tomoa', x: 43.5, y: 37.5, rot: -10 },
			{ id: 'tomoa-g6', kind: 'hold', label: 'Griff 6', part: 'tomoa', x: 59.2, y: 15.2, rot: 20 },
			{ id: 'tomoa-t1', kind: 'foot', label: 'Tritt 1', part: 'tomoa', x: 79.9, y: 191.0 },
			{ id: 'tomoa-t2', kind: 'foot', label: 'Tritt 2', part: 'tomoa', x: 47.8, y: 160.7 },
			{ id: 'tomoa-t3', kind: 'foot', label: 'Tritt 3', part: 'tomoa', x: 15.4, y: 133.4 },
			{ id: 'tomoa-t4', kind: 'foot', label: 'Tritt 4', part: 'tomoa', x: 65.5, y: 54.1 },
			{
				id: 'tomoa-s1',
				kind: 'stand',
				label: 'Standfläche 1',
				part: 'tomoa',
				x: 50.0,
				y: 136.4,
				w: 23.9,
				h: 31.5,
				rot: 0
			},
			{
				id: 'tomoa-s2',
				kind: 'stand',
				label: 'Standfläche 2',
				part: 'tomoa',
				x: 40.2,
				y: 69.6,
				w: 23.9,
				h: 29.3,
				rot: 0
			}
		]
	},
	leiter_mid: {
		parts: ['leiter', 'mid'],
		spots: [
			{
				id: 'leiter_mid-g1',
				kind: 'hold',
				label: 'Griff 1',
				part: 'leiter',
				x: 15.2,
				y: 190.2,
				rot: 35
			},
			{
				id: 'leiter_mid-g2',
				kind: 'hold',
				label: 'Griff 2',
				part: 'leiter',
				x: 43.5,
				y: 162.0,
				rot: 5
			},
			{
				id: 'leiter_mid-g3',
				kind: 'hold',
				label: 'Griff 3',
				part: 'leiter',
				x: 59.8,
				y: 139.7,
				rot: -30
			},
			{
				id: 'leiter_mid-g4',
				kind: 'hold',
				label: 'Griff 4',
				part: 'mid',
				x: 39.7,
				y: 107.1,
				rot: 20
			},
			{
				id: 'leiter_mid-g5',
				kind: 'hold',
				label: 'Griff 5',
				part: 'mid',
				x: 72.6,
				y: 76.6,
				rot: -25
			},
			{
				id: 'leiter_mid-g6',
				kind: 'hold',
				label: 'Griff 6',
				part: 'mid',
				x: 83.2,
				y: 43.5,
				rot: 10
			},
			{
				id: 'leiter_mid-g7',
				kind: 'hold',
				label: 'Griff 7',
				part: 'mid',
				x: 29.9,
				y: 17.9,
				rot: -15
			},
			{ id: 'leiter_mid-t1', kind: 'foot', label: 'Tritt 1', part: 'leiter', x: 65.5, y: 178.3 },
			{ id: 'leiter_mid-t2', kind: 'foot', label: 'Tritt 2', part: 'mid', x: 82.3, y: 87.0 },
			{ id: 'leiter_mid-t3', kind: 'foot', label: 'Tritt 3', part: 'mid', x: 24.2, y: 83.9 },
			{ id: 'leiter_mid-t4', kind: 'foot', label: 'Tritt 4', part: 'mid', x: 52.5, y: 56.5 },
			{ id: 'leiter_mid-t5', kind: 'foot', label: 'Tritt 5', part: 'mid', x: 13.0, y: 50.5 },
			{
				id: 'leiter_mid-s1',
				kind: 'stand',
				label: 'Standfläche 1',
				part: 'leiter',
				x: 40.2,
				y: 185.9,
				w: 23.9,
				h: 21.7,
				rot: 0
			},
			{
				id: 'leiter_mid-s2',
				kind: 'stand',
				label: 'Standfläche 2',
				part: 'mid',
				x: 57.6,
				y: 70.7,
				w: 21.7,
				h: 35.9,
				rot: 40
			},
			{
				id: 'leiter_mid-s3',
				kind: 'stand',
				label: 'Standfläche 3',
				part: 'mid',
				x: 34.2,
				y: 35.9,
				w: 35.9,
				h: 21.7,
				rot: 0
			}
		]
	},
	oben: {
		parts: ['oben'],
		spots: [
			{ id: 'oben-g1', kind: 'hold', label: 'Griff 1', part: 'oben', x: 82.6, y: 189.1, rot: -25 },
			{ id: 'oben-g2', kind: 'hold', label: 'Griff 2', part: 'oben', x: 30.4, y: 163.0, rot: 20 },
			{ id: 'oben-g3', kind: 'hold', label: 'Griff 3', part: 'oben', x: 45.1, y: 133.2, rot: -10 },
			{ id: 'oben-g4', kind: 'hold', label: 'Griff 4', part: 'oben', x: 22.3, y: 121.7, rot: 30 },
			{ id: 'oben-g5', kind: 'hold', label: 'Griff 5', part: 'oben', x: 52.0, y: 92.9, rot: -20 },
			{ id: 'oben-g6', kind: 'hold', label: 'Griff 6', part: 'oben', x: 25.0, y: 75.0, rot: 10 },
			{ id: 'oben-g7', kind: 'hold', label: 'Griff 7', part: 'oben', x: 43.5, y: 52.2, rot: -35 },
			{ id: 'oben-g8', kind: 'hold', label: 'Griff 8', part: 'oben', x: 36.4, y: 37.0, rot: 25 },
			{ id: 'oben-t1', kind: 'foot', label: 'Tritt 1', part: 'oben', x: 64.7, y: 68.7 },
			{ id: 'oben-t2', kind: 'foot', label: 'Tritt 2', part: 'oben', x: 80.7, y: 50.5 },
			{ id: 'oben-t3', kind: 'foot', label: 'Tritt 3', part: 'oben', x: 52.4, y: 31.0 },
			{
				id: 'oben-s1',
				kind: 'stand',
				label: 'Standfläche 1',
				part: 'oben',
				x: 34.2,
				y: 182.6,
				w: 35.9,
				h: 21.7,
				rot: 0
			},
			{
				id: 'oben-s2',
				kind: 'stand',
				label: 'Standfläche 2',
				part: 'oben',
				x: 46.2,
				y: 9.8,
				w: 23.9,
				h: 16.3,
				rot: 0
			}
		]
	},
	abschlag: {
		parts: ['abschlag'],
		spots: [
			{
				id: 'abschlag-g1',
				kind: 'hold',
				label: 'Griff 1',
				part: 'abschlag',
				x: 43.5,
				y: 184.2,
				rot: -20
			},
			{
				id: 'abschlag-g2',
				kind: 'hold',
				label: 'Griff 2',
				part: 'abschlag',
				x: 35.9,
				y: 169.0,
				rot: 10
			},
			{
				id: 'abschlag-g3',
				kind: 'hold',
				label: 'Griff 3',
				part: 'abschlag',
				x: 8.2,
				y: 138.0,
				rot: 30
			},
			{
				id: 'abschlag-g4',
				kind: 'hold',
				label: 'Griff 4',
				part: 'abschlag',
				x: 49.5,
				y: 112.0,
				rot: -15
			},
			{
				id: 'abschlag-g5',
				kind: 'hold',
				label: 'Griff 5',
				part: 'abschlag',
				x: 76.1,
				y: 81.5,
				rot: 20
			},
			{
				id: 'abschlag-g6',
				kind: 'hold',
				label: 'Griff 6',
				part: 'abschlag',
				x: 31.0,
				y: 67.4,
				rot: -30
			},
			{ id: 'abschlag-t1', kind: 'foot', label: 'Tritt 1', part: 'abschlag', x: 80.4, y: 182.6 },
			{ id: 'abschlag-t2', kind: 'foot', label: 'Tritt 2', part: 'abschlag', x: 52.2, y: 163.0 },
			{
				id: 'abschlag-s1',
				kind: 'stand',
				label: 'Standfläche 1',
				part: 'abschlag',
				x: 46.7,
				y: 134.8,
				w: 23.9,
				h: 31.5,
				rot: 0
			},
			{
				id: 'abschlag-s2',
				kind: 'stand',
				label: 'Standfläche 2',
				part: 'abschlag',
				x: 34.8,
				y: 99.5,
				w: 20.7,
				h: 25.0,
				rot: -30
			},
			{
				id: 'abschlag-s3',
				kind: 'stand',
				label: 'Standfläche 3',
				part: 'abschlag',
				x: 37.0,
				y: 71.7,
				w: 25.0,
				h: 26.1,
				rot: 0
			},
			{
				id: 'abschlag-buzzer',
				kind: 'buzzer',
				label: 'Buzzer',
				part: 'abschlag',
				x: 50.0,
				y: 20.7,
				w: 16.3,
				h: 11.4,
				rot: 0
			}
		]
	}
};

export const VIEW_LABELS: Record<WallView, string> = {
	tomoa: 'Tomoa-Skip',
	leiter_mid: 'Leiter & Mid-Skip',
	oben: 'Oberer Part',
	abschlag: 'Abschlag'
};

/** Welcher Ausschnitt gehört zu einem Wandpart? */
export function viewForPart(part: string): WallView {
	if (part === 'leiter' || part === 'mid') return 'leiter_mid';
	if (part === 'oben' || part === 'abschlag' || part === 'tomoa') return part;
	return 'tomoa';
}

const ALL_SPOTS = new Map(
	Object.values(WALL_VIEWS).flatMap((v) => v.spots.map((s) => [s.id, s] as const))
);

export const findSpot = (id: string) => ALL_SPOTS.get(id) ?? null;

/** Gehört die Stelle zu diesem Wandpart? */
export const isValidSpot = (part: string, id: string) => findSpot(id)?.part === part;
