/** Reine Rechenhilfen für die Videoanalyse (ohne Browser-APIs, daher testbar). */

/** Index des Bildes, das zur Zeit `t` gezeigt wird (letztes Bild mit Zeit ≤ t). */
export function frameIndexAt(frames: { t: number }[], t: number) {
	let lo = 0;
	let hi = frames.length - 1;
	if (hi < 0) return -1;
	if (t <= frames[0].t) return 0;
	while (lo < hi) {
		const mid = (lo + hi + 1) >> 1;
		if (frames[mid].t <= t + 1e-6) lo = mid;
		else hi = mid - 1;
	}
	return lo;
}

/** Winkel bei B zwischen den Strecken B→A und B→C in Grad (0–180). */
export function angleAt(
	a: { x: number; y: number },
	b: { x: number; y: number },
	c: { x: number; y: number }
) {
	const v1 = { x: a.x - b.x, y: a.y - b.y };
	const v2 = { x: c.x - b.x, y: c.y - b.y };
	const l1 = Math.hypot(v1.x, v1.y);
	const l2 = Math.hypot(v2.x, v2.y);
	if (!l1 || !l2) return 0;
	const cos = Math.min(1, Math.max(-1, (v1.x * v2.x + v1.y * v2.y) / (l1 * l2)));
	return (Math.acos(cos) * 180) / Math.PI;
}
