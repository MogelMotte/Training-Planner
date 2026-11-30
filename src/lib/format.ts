/** Formatierung für die Oberfläche (Deutsch, Zeitzone Europe/Zurich). */
export const TIME_ZONE = 'Europe/Zurich';

const dateFmt = new Intl.DateTimeFormat('de-CH', {
	timeZone: TIME_ZONE,
	day: '2-digit',
	month: '2-digit',
	year: 'numeric'
});
const dateTimeFmt = new Intl.DateTimeFormat('de-CH', {
	timeZone: TIME_ZONE,
	day: '2-digit',
	month: '2-digit',
	year: 'numeric',
	hour: '2-digit',
	minute: '2-digit'
});

export const formatDate = (ms: number) => dateFmt.format(ms);
export const formatDateTime = (ms: number) => dateTimeFmt.format(ms);

/** „gerade eben“, „vor 5 Min.“, „vor 3 Std.“, „vor 2 Tagen“ oder Datum. */
export function formatRelative(ms: number, now = Date.now()): string {
	const diff = Math.max(0, now - ms);
	const min = Math.floor(diff / 60_000);
	if (min < 1) return 'gerade eben';
	if (min < 60) return `vor ${min} Min.`;
	const h = Math.floor(min / 60);
	if (h < 24) return `vor ${h} Std.`;
	const d = Math.floor(h / 24);
	if (d === 1) return 'gestern';
	if (d < 7) return `vor ${d} Tagen`;
	return formatDate(ms);
}
