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

/** Ausschnitte (in mm, y von unten): passend zu den Wandparts, dazu die ganze Wand */
export type WallViewKey = WallNotePart | 'alle';

export const VIEWS: Record<WallViewKey, { x: number; width: number; bottom: number; top: number }> =
	{
		tomoa: { x: 300, width: 2400, bottom: 170, top: 5125 },
		leiter_mid: { x: 300, width: 2400, bottom: 3070, top: 8025 },
		oben: { x: 300, width: 2400, bottom: 6595, top: 11550 },
		abschlag: { x: 300, width: 2400, bottom: 9845, top: 14800 },
		alle: { x: 200, width: 2600, bottom: 0, top: 15000 }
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

// ---------------------------------------------------------------------------------------
// Form des großen Speedgriffs (Kontur aus der Vorlage „SpeedHold.svg“, Einheiten wie dort)
// ---------------------------------------------------------------------------------------

/** Außenkontur des Speedgriffs */
export const HOLD_OUTLINE =
	'm 85.515613,53.86083 c 1.147674,0.621434 2.405838,1.006534 3.657728,1.37546 1.187914,0.350073 2.383368,0.690786 3.515969,1.191691 1.907762,0.843728 3.613607,2.142145 4.928786,3.761322 1.990333,2.45039 3.055534,5.66885 2.763894,8.812221 -0.31221,3.36507 -2.199458,6.544966 -4.987725,8.454611 -2.788267,1.909644 -6.421676,2.521385 -9.688973,1.657704 -3.17431,-0.839101 -5.859345,-2.942993 -8.227499,-5.217236 -0.671126,-0.644511 -1.329015,-1.311645 -1.854857,-2.079301 -0.362761,-0.529581 -0.658752,-1.101328 -0.985781,-1.65369 -2.409222,-4.069245 -6.446166,-6.965177 -10.768466,-8.883725 -3.795642,-1.68478 -7.854867,-2.695691 -11.928353,-3.503216 -4.61843,-0.915554 -9.301313,-1.581364 -14.009248,-1.640381 -3.965093,-0.04971 -7.923173,0.331033 -11.859319,0.811853 -4.900725,0.598648 -9.781813,1.353009 -14.686693,1.916603 -2.4270738,0.278882 -4.8595959,0.510999 -7.296153,0.688909 -0.2301191,0.0168 -0.4605063,0.03313 -0.6912381,0.03318 -0.3585668,7.7e-5 -0.7229961,-0.04083 -1.0527423,-0.181673 C 2.0151964,59.264315 1.7216179,59.014226 1.5839286,58.683149 1.4691092,58.407063 1.4691863,58.093005 1.5376799,57.801946 1.6061734,57.510887 1.7394154,57.23924 1.8853466,56.97826 2.7283374,55.470673 4.0032684,54.26172 5.148503,52.968704 c 2.1379033,-2.41378 3.8545338,-5.164268 5.571048,-7.893836 0.79364,-1.262031 1.591587,-2.526375 2.23085,-3.873197 2.045964,-4.310506 2.362667,-9.297754 1.583577,-14.005137 C 13.792115,22.714084 12.09773,18.420211 9.8469496,14.473477 8.4790072,12.074796 6.9074767,9.7992192 5.3320106,7.5314352 4.5859688,6.4575551 3.8262678,5.3593261 3.4652676,4.1025542 3.3290196,3.6282259 3.2524542,3.1211046 3.3715543,2.6421829 3.4376143,2.3765445 3.5638223,2.1253634 3.7420847,1.9176371 3.920347,1.7099108 4.1507924,1.5463628 4.4078092,1.4521818 4.6589744,1.3601451 4.931243,1.3349495 5.1982026,1.3518972 c 0.2669597,0.016948 0.5297186,0.074981 0.787805,0.1453096 1.3270816,0.3616301 2.540769,1.0453925 3.725337,1.7444781 5.0718284,2.993194 9.9111274,6.3948271 15.1729314,9.0398361 3.00902,1.512578 6.140857,2.769517 9.312288,3.902709 1.70406,0.608882 3.427736,1.184424 5.20693,1.514617 2.355886,0.437219 4.783085,0.436673 7.156721,0.109239 3.455145,-0.476624 6.801593,-1.643063 9.87076,-3.299991 1.68007,-0.907007 3.277938,-1.958736 4.943776,-2.891622 2.012728,-1.127148 4.180061,-2.0945151 6.4809,-2.2608866 3.035195,-0.2194721 6.083103,1.0206686 8.334981,3.0675256 0.476732,0.433328 0.927131,0.909051 1.233298,1.475892 0.483581,0.895308 0.5726,1.953646 0.509934,2.969274 -0.104787,1.698302 -0.601058,3.34415 -0.940819,5.011415 -0.529446,2.598081 -0.679831,5.261425 -0.64972,7.912733 0.04869,4.287155 0.569346,8.579795 1.718007,12.710491 0.645639,2.321782 1.495847,4.60398 2.756185,6.658017 1.171941,1.909971 2.72757,3.63291 4.698096,4.699896 z';

/** Hauptschraube (Drehpunkt = Lochposition im IFSC-Plan) */
export const HOLD_BOLT = { x: 54.67, y: 38.2, r: 3.13 };

/** Kleine Befestigungsschrauben */
export const HOLD_SCREWS = [
	{ x: 77.47, y: 59.55 },
	{ x: 16.09, y: 13.71 },
	{ x: 14.65, y: 51.46 }
];

/**
 * Die lange Spitze zeigt in der Vorlage von der Hauptschraube aus nach links oben
 * (≈ −145,5°). Um sie in Richtung des Ausrichtungspunkts zu drehen, kommt dieser Winkel dazu.
 */
export const HOLD_TIP_OFFSET = 145.5;

/** Maßstab: Vorlage (≈ 99 × 78) → reale Größe in mm (≈ 360 × 285) */
export const HOLD_SCALE = 3.65;
