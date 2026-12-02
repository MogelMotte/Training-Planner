/** Zuletzt eingestellte Entlastung merken (pro Gerät), damit man den Regler nicht jedes Mal verschiebt */
export const ASSIST_KEY = 'speedplanner-entlastung-kg';

/** Zuletzt eingestellte Entlastung, sonst `fallback` */
export function savedAssistKg(fallback = 10): number {
	try {
		const v = Number(localStorage.getItem(ASSIST_KEY));
		return Number.isInteger(v) && v > 0 ? v : fallback;
	} catch {
		return fallback;
	}
}
