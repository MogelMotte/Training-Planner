/** Liest ein Textfeld aus FormData (Dateien und fehlende Felder ergeben ''). */
export function field(form: FormData, name: string): string {
	const value = form.get(name);
	return typeof value === 'string' ? value : '';
}

/**
 * Weitere Gruppen aus dem Formular: `extraGroup` (mehrfach), pro Gruppe
 * `extraAll:<id>` = '1' und `extraAthletes:<id>` (mehrfach).
 */
export function extraGroups(form: FormData) {
	return form
		.getAll('extraGroup')
		.filter((v): v is string => typeof v === 'string' && v !== '')
		.map((groupId) => ({
			groupId,
			allAthletes: field(form, `extraAll:${groupId}`) === '1',
			athleteIds: form
				.getAll(`extraAthletes:${groupId}`)
				.filter((v): v is string => typeof v === 'string')
		}));
}
