/**
 * Wandkarte der Speedroute (eine Bahn) für Notizen an einzelnen Stellen.
 *
 * Griffe und Tritte stammen aus dem offiziellen IFSC-Routenplan
 * („Speed Licence Rules – Speed Walls“, 01/02/2022, Kap. 1.2.4): Panel (SN = linke,
 * DX = rechte Panelreihe, 1–10 von unten), Lochposition (Spalte A–M ohne J/K, Reihe 1–10)
 * und Ausrichtung (Richtung, in die die Spitze des Griffs zeigt – das runde Ende liegt gegenüber).
 * Standflächen und Ausschnitte sind an den Screenshots aus dem Training ausgerichtet.
 *
 * Koordinaten in Millimetern: x von der linken Kante der Bahn (0–3000),
 * y von unten (0–15000). Panel 150 × 150 cm, Lochabstand 12,5 cm.
 */

/** Wandparts für Notizen (Leiter und Mid-Skip zusammen) */
export type WallNotePart = 'tomoa' | 'leiter_mid' | 'oben' | 'abschlag';

export const WALL_NOTE_PARTS: Record<WallNotePart, string> = {
	tomoa: 'Tomoa-Skip',
	leiter_mid: 'Leiter + Mid-Skip',
	oben: 'Oberer Part',
	abschlag: 'Abschlag'
};

/** Ältere Notizen hatten Leiter und Mid-Skip getrennt – sie gehören jetzt zu „Leiter + Mid-Skip“. */
export const noteGroup = (topic: string): WallNotePart | null =>
	topic === 'leiter' || topic === 'mid'
		? 'leiter_mid'
		: topic in WALL_NOTE_PARTS
			? (topic as WallNotePart)
			: null;

export type SpotKind = 'hold' | 'foot' | 'stand' | 'buzzer';

export interface Spot {
	id: string;
	kind: SpotKind;
	label: string;
	/** Position laut IFSC-Plan, z. B. „SN3 G4“ */
	code: string;
	part: WallNotePart;
	x: number;
	y: number;
	/** Breite/Höhe bei Standflächen und Buzzer */
	w?: number;
	h?: number;
	/** Drehung in Grad (Bildschirm, im Uhrzeigersinn); bei Griffen: Richtung der Spitze */
	rot: number;
}

export const LANE_WIDTH = 3000;
export const LANE_HEIGHT = 15000;
export const PANEL = 1500;

export const SPOTS: Spot[] = [
	{
		id: 'DX1-F4',
		kind: 'foot',
		label: 'Tritt 1',
		code: 'DX1 F4',
		part: 'tomoa',
		x: 2250,
		y: 562.5,
		rot: 0
	},
	{
		id: 'DX1-A10',
		kind: 'foot',
		label: 'Tritt 2',
		code: 'DX1 A10',
		part: 'tomoa',
		x: 1625,
		y: 1312.5,
		rot: 0
	},
	{
		id: 'DX2-F1',
		kind: 'hold',
		label: 'Griff 1',
		code: 'DX2 F1',
		part: 'tomoa',
		x: 2250,
		y: 1687.5,
		rot: -135
	},
	{
		id: 'SN2-G3',
		kind: 'foot',
		label: 'Tritt 3',
		code: 'SN2 G3',
		part: 'tomoa',
		x: 875,
		y: 1937.5,
		rot: 0
	},
	{
		id: 'DX2-G3',
		kind: 'hold',
		label: 'Griff 2',
		code: 'DX2 G3',
		part: 'tomoa',
		x: 2375,
		y: 1937.5,
		rot: -135
	},
	{
		id: 'DX2-A9',
		kind: 'hold',
		label: 'Griff 3',
		code: 'DX2 A9',
		part: 'tomoa',
		x: 1625,
		y: 2687.5,
		rot: -27
	},
	{
		id: 'SN3-G4',
		kind: 'hold',
		label: 'Griff 4',
		code: 'SN3 G4',
		part: 'leiter_mid',
		x: 875,
		y: 3562.5,
		rot: 90
	},
	{
		id: 'DX3-C6',
		kind: 'foot',
		label: 'Tritt 4',
		code: 'DX3 C6',
		part: 'leiter_mid',
		x: 1875,
		y: 3812.5,
		rot: 90
	},
	{
		id: 'SN3-M10',
		kind: 'hold',
		label: 'Griff 5',
		code: 'SN3 M10',
		part: 'leiter_mid',
		x: 1375,
		y: 4312.5,
		rot: 135
	},
	{
		id: 'DX4-B2',
		kind: 'hold',
		label: 'Griff 6',
		code: 'DX4 B2',
		part: 'leiter_mid',
		x: 1750,
		y: 4812.5,
		rot: -27
	},
	{
		id: 'SN4-M8',
		kind: 'hold',
		label: 'Griff 7',
		code: 'SN4 M8',
		part: 'leiter_mid',
		x: 1375,
		y: 5562.5,
		rot: -117
	},
	{
		id: 'SN5-H1',
		kind: 'foot',
		label: 'Tritt 5',
		code: 'SN5 H1',
		part: 'leiter_mid',
		x: 1000,
		y: 6187.5,
		rot: 90
	},
	{
		id: 'DX5-E1',
		kind: 'foot',
		label: 'Tritt 6',
		code: 'DX5 E1',
		part: 'leiter_mid',
		x: 2125,
		y: 6187.5,
		rot: -90
	},
	{
		id: 'DX5-C3',
		kind: 'hold',
		label: 'Griff 8',
		code: 'DX5 C3',
		part: 'leiter_mid',
		x: 1875,
		y: 6437.5,
		rot: -90
	},
	{
		id: 'SN5-M6',
		kind: 'foot',
		label: 'Tritt 7',
		code: 'SN5 M6',
		part: 'leiter_mid',
		x: 1375,
		y: 6812.5,
		rot: 90
	},
	{
		id: 'SN5-E7',
		kind: 'foot',
		label: 'Tritt 8',
		code: 'SN5 E7',
		part: 'leiter_mid',
		x: 625,
		y: 6937.5,
		rot: 90
	},
	{
		id: 'DX5-E9',
		kind: 'hold',
		label: 'Griff 9',
		code: 'DX5 E9',
		part: 'leiter_mid',
		x: 2125,
		y: 7187.5,
		rot: 0
	},
	{
		id: 'SN6-H2',
		kind: 'hold',
		label: 'Griff 10',
		code: 'SN6 H2',
		part: 'leiter_mid',
		x: 1000,
		y: 7812.5,
		rot: -180
	},
	{
		id: 'SN6-L7',
		kind: 'hold',
		label: 'Griff 11',
		code: 'SN6 L7',
		part: 'leiter_mid',
		x: 1250,
		y: 8437.5,
		rot: -63
	},
	{
		id: 'SN6-F9',
		kind: 'hold',
		label: 'Griff 12',
		code: 'SN6 F9',
		part: 'leiter_mid',
		x: 750,
		y: 8687.5,
		rot: 90
	},
	{
		id: 'SN7-M4',
		kind: 'hold',
		label: 'Griff 13',
		code: 'SN7 M4',
		part: 'oben',
		x: 1375,
		y: 9562.5,
		rot: -27
	},
	{
		id: 'SN7-G9',
		kind: 'hold',
		label: 'Griff 14',
		code: 'SN7 G9',
		part: 'oben',
		x: 875,
		y: 10187.5,
		rot: 153
	},
	{
		id: 'DX7-B10',
		kind: 'foot',
		label: 'Tritt 9',
		code: 'DX7 B10',
		part: 'oben',
		x: 1750,
		y: 10312.5,
		rot: -180
	},
	{
		id: 'SN8-L1',
		kind: 'hold',
		label: 'Griff 15',
		code: 'SN8 L1',
		part: 'oben',
		x: 1250,
		y: 10687.5,
		rot: 124
	},
	{
		id: 'DX8-E1',
		kind: 'foot',
		label: 'Tritt 10',
		code: 'DX8 E1',
		part: 'oben',
		x: 2125,
		y: 10687.5,
		rot: 0
	},
	{
		id: 'SN8-I3',
		kind: 'hold',
		label: 'Griff 16',
		code: 'SN8 I3',
		part: 'oben',
		x: 1125,
		y: 10937.5,
		rot: -63
	},
	{
		id: 'DX8-A5',
		kind: 'foot',
		label: 'Tritt 11',
		code: 'DX8 A5',
		part: 'oben',
		x: 1625,
		y: 11187.5,
		rot: -90
	},
	{
		id: 'SN8-C8',
		kind: 'hold',
		label: 'Griff 17',
		code: 'SN8 C8',
		part: 'oben',
		x: 375,
		y: 11562.5,
		rot: -27
	},
	{
		id: 'DX9-A2',
		kind: 'hold',
		label: 'Griff 18',
		code: 'DX9 A2',
		part: 'abschlag',
		x: 1625,
		y: 12312.5,
		rot: -45
	},
	{
		id: 'DX9-E7',
		kind: 'hold',
		label: 'Griff 19',
		code: 'DX9 E7',
		part: 'abschlag',
		x: 2125,
		y: 12937.5,
		rot: -90
	},
	{
		id: 'SN9-M10',
		kind: 'hold',
		label: 'Griff 20',
		code: 'SN9 M10',
		part: 'abschlag',
		x: 1375,
		y: 13312.5,
		rot: -56
	},
	{
		id: 'stand-1',
		kind: 'stand',
		label: 'Standfläche 1',
		code: '',
		part: 'tomoa',
		x: 1565,
		y: 2015,
		w: 545,
		h: 720,
		rot: 0
	},
	{
		id: 'stand-2',
		kind: 'stand',
		label: 'Standfläche 2',
		code: '',
		part: 'leiter_mid',
		x: 1340,
		y: 3540,
		w: 545,
		h: 670,
		rot: 0
	},
	{
		id: 'stand-3',
		kind: 'stand',
		label: 'Standfläche 3',
		code: '',
		part: 'leiter_mid',
		x: 1690,
		y: 6415,
		w: 495,
		h: 820,
		rot: -40
	},
	{
		id: 'stand-4',
		kind: 'stand',
		label: 'Standfläche 4',
		code: '',
		part: 'leiter_mid',
		x: 1155,
		y: 7205,
		w: 820,
		h: 495,
		rot: 0
	},
	{
		id: 'stand-5',
		kind: 'stand',
		label: 'Standfläche 5',
		code: '',
		part: 'oben',
		x: 1330,
		y: 11325,
		w: 545,
		h: 370,
		rot: 0
	},
	{
		id: 'stand-6',
		kind: 'stand',
		label: 'Standfläche 6',
		code: '',
		part: 'oben',
		x: 1440,
		y: 11730,
		w: 545,
		h: 720,
		rot: 0
	},
	{
		id: 'stand-7',
		kind: 'stand',
		label: 'Standfläche 7',
		code: '',
		part: 'abschlag',
		x: 1170,
		y: 12535,
		w: 470,
		h: 570,
		rot: 30
	},
	{
		id: 'stand-8',
		kind: 'stand',
		label: 'Standfläche 8',
		code: '',
		part: 'abschlag',
		x: 1215,
		y: 13165,
		w: 570,
		h: 595,
		rot: 0
	},
	{
		id: 'buzzer',
		kind: 'buzzer',
		label: 'Buzzer',
		code: 'DX10',
		part: 'abschlag',
		x: 1515,
		y: 14330,
		w: 370,
		h: 260,
		rot: 0
	}
];

/** Ausschnitte (in mm, y von unten): passend zu den Wandparts */
export const VIEWS: Record<
	WallNotePart,
	{ x: number; width: number; bottom: number; top: number }
> = {
	tomoa: { x: 300, width: 2400, bottom: 170, top: 5125 },
	leiter_mid: { x: 300, width: 2400, bottom: 3070, top: 8025 },
	oben: { x: 300, width: 2400, bottom: 6595, top: 11550 },
	abschlag: { x: 300, width: 2400, bottom: 9845, top: 14800 }
};

/** Lochraster der Bahn (für die Darstellung) */
export const HOLES: { x: number; y: number }[] = (() => {
	const out: { x: number; y: number }[] = [];
	for (let panelY = 0; panelY < 10; panelY++)
		for (let side = 0; side < 2; side++)
			for (let c = 1; c <= 11; c++)
				for (let r = 1; r <= 10; r++)
					out.push({ x: side * PANEL + 125 * c, y: panelY * PANEL + 187.5 + 125 * (r - 1) });
	return out;
})();

const BY_ID = new Map(SPOTS.map((s) => [s.id, s] as const));

export const findSpot = (id: string | null | undefined) => (id ? (BY_ID.get(id) ?? null) : null);

/** Gehört die Stelle zu diesem Wandpart? */
export const isValidSpot = (part: string, id: string) => findSpot(id)?.part === part;
