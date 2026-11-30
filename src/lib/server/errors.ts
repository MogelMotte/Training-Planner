/**
 * Fehler mit einer verständlichen deutschen Meldung für die Nutzer:innen.
 * Formular-Aktionen fangen ihn ab und zeigen `message` an.
 */
export class UserError extends Error {
	constructor(
		message: string,
		public status = 400
	) {
		super(message);
	}
}

export function userMessage(err: unknown): string | null {
	return err instanceof UserError ? err.message : null;
}
