/** Liest ein Textfeld aus FormData (Dateien und fehlende Felder ergeben ''). */
export function field(form: FormData, name: string): string {
	const value = form.get(name);
	return typeof value === 'string' ? value : '';
}
