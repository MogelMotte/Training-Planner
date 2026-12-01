/**
 * Kamera-Auswahl wie in der Kamera-App: „0,5×“, „1×“, „2×“ … statt technischer Gerätenamen.
 *
 * Der Browser verrät keine Brennweiten. Darum:
 * - Gerätenamen auswerten (iPhone/iPad z. B. „Rückseitige Ultraweitwinkelkamera“, „Back Telephoto
 *   Camera“; Android meist nur „camera2 0, facing back“)
 * - Zoom der Hauptkamera nutzen, wenn das Gerät ihn anbietet (2×, 3×, 5×, evtl. 0,5×)
 */

export type LensKind = 'front' | 'ultra' | 'wide' | 'tele' | 'multi' | 'depth' | 'unknown';

export interface ZoomRange {
	min: number;
	max: number;
}

export interface Lens {
	key: string;
	label: string;
	deviceId: string;
	/** null = Zoom nicht verändern */
	zoom: number | null;
}

/** Art der Kamera aus dem Gerätenamen (Deutsch/Englisch, iOS und Android) */
export function lensKind(label: string): LensKind {
	const l = label.toLowerCase();
	if (/lidar|tiefe|depth|infrarot|infrared/.test(l)) return 'depth';
	if (/front|vorder|user|selfie|facetime/.test(l)) return 'front';
	if (/ultra|super ?weitwinkel/.test(l)) return 'ultra';
	if (/tele/.test(l)) return 'tele';
	if (/dual|triple|dreifach/.test(l)) return 'multi';
	if (/wide|weitwinkel/.test(l)) return 'wide';
	return 'unknown';
}

const fmt = (z: number) => `${String(z).replace('.', ',')}×`;

/**
 * Auswahl für die Videogeräte. `zoomOf(deviceId)` liefert den Zoom-Bereich einer Kamera, sofern
 * sie schon einmal geöffnet war (nur dann ist er bekannt).
 */
export function buildLenses(
	devices: { deviceId: string; label: string }[],
	zoomOf: (deviceId: string) => ZoomRange | null
): Lens[] {
	const typed = devices
		.map((d) => ({ ...d, kind: lensKind(d.label) }))
		.filter((d) => d.kind !== 'depth');
	const back = typed.filter((d) => d.kind !== 'front');
	const front = typed.find((d) => d.kind === 'front');
	const ultra = back.find((d) => d.kind === 'ultra');
	const tele = back.find((d) => d.kind === 'tele');
	// Hauptkamera (1×): Weitwinkel, sonst die erste unbekannte, sonst die virtuelle Mehrfachkamera
	const main =
		back.find((d) => d.kind === 'wide') ??
		back.find((d) => d.kind === 'unknown') ??
		back.find((d) => d.kind === 'multi') ??
		back[0];

	const out: Lens[] = [];
	const zoom = main ? zoomOf(main.deviceId) : null;
	const unknownExtras = back.filter(
		(d) => d.deviceId !== main?.deviceId && (d.kind === 'unknown' || d.kind === 'wide')
	);

	// Weitwinkel – je nach Handy 0,5× oder 0,7×:
	// 1. eigene Ultraweitwinkel-Kamera (Name), 2. Zoom der Hauptkamera unter 1×,
	// 3. sonst die erste weitere Rückkamera ohne Namen (bei Android meist der Weitwinkel)
	if (ultra) out.push({ key: 'wide', label: '0,5×', deviceId: ultra.deviceId, zoom: null });
	else if (main && zoom && zoom.min < 0.95) {
		const z = Math.round(zoom.min * 10) / 10;
		out.push({ key: 'wide', label: fmt(z), deviceId: main.deviceId, zoom: zoom.min });
	} else if (unknownExtras[0]) {
		out.push({
			key: 'wide',
			label: 'Weitwinkel',
			deviceId: unknownExtras[0].deviceId,
			zoom: null
		});
	}
	if (main) out.push({ key: 'z1', label: '1×', deviceId: main.deviceId, zoom: zoom ? 1 : null });

	const steps = zoom ? [2, 3, 5].filter((z) => z <= zoom.max + 0.01) : [];
	for (const z of steps)
		out.push({ key: `z${z}`, label: fmt(z), deviceId: main.deviceId, zoom: z });
	if (tele && !steps.length)
		out.push({ key: 'tele', label: 'Tele', deviceId: tele.deviceId, zoom: null });

	// weitere Rückkameras, die sich nicht zuordnen lassen (z. B. Android „camera2 3“)
	const used = new Set([...out.map((l) => l.deviceId), tele?.deviceId]);
	let n = 2;
	for (const d of back)
		if (!used.has(d.deviceId) && d.kind !== 'multi')
			out.push({
				key: `dev:${d.deviceId}`,
				label: `Kamera ${n++}`,
				deviceId: d.deviceId,
				zoom: null
			});

	if (front) out.push({ key: 'front', label: 'Vorne', deviceId: front.deviceId, zoom: null });
	return out;
}

/** Zoom-Bereich einer laufenden Kamera (falls unterstützt) */
export function zoomRange(track: MediaStreamTrack): ZoomRange | null {
	const caps = (track.getCapabilities?.() ?? {}) as { zoom?: { min?: number; max?: number } };
	const z = caps.zoom;
	return z && typeof z.min === 'number' && typeof z.max === 'number' && z.max > z.min
		? { min: z.min, max: z.max }
		: null;
}

export async function applyZoom(track: MediaStreamTrack, zoom: number) {
	const range = zoomRange(track);
	if (!range) return false;
	const z = Math.min(range.max, Math.max(range.min, zoom));
	try {
		await track.applyConstraints({ advanced: [{ zoom: z } as MediaTrackConstraintSet] });
		return true;
	} catch {
		return false;
	}
}
