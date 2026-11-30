/**
 * „Für wen?“ mit mehreren Gruppen: Beim Anlegen können zusätzlich zur ersten Gruppe
 * weitere Gruppen gewählt werden. Pro Gruppe entsteht ein eigener Eintrag
 * (gleiche Inhalte, eigene Athlet:innen-Auswahl), alles in einem Schritt gespeichert.
 */
import { UserError } from '../errors.ts';

export interface GroupAudience {
	groupId: string;
	allAthletes: boolean;
	athleteIds: string[];
}

export const MAX_EXTRA_GROUPS = 10;

/** Liefert die Zielgruppen (erste + weitere) und prüft Grundregeln. */
export function audiencesOf<
	T extends { groupId: string | null; allAthletes: boolean; athleteIds: string[] }
>(
	primary: T,
	extras: GroupAudience[] = []
): { groupId: string | null; allAthletes: boolean; athleteIds: string[] }[] {
	if (!extras.length) return [primary];
	if (!primary.groupId)
		throw new UserError('Weitere Gruppen gehen nur zusammen mit einer ersten Gruppe.');
	if (extras.length > MAX_EXTRA_GROUPS)
		throw new UserError(`Höchstens ${MAX_EXTRA_GROUPS} weitere Gruppen.`);
	const seen = new Set([primary.groupId]);
	for (const e of extras) {
		if (!e.groupId) throw new UserError('Bitte wähl für jede weitere Gruppe eine Gruppe aus.');
		if (seen.has(e.groupId)) throw new UserError('Jede Gruppe kann nur einmal gewählt werden.');
		seen.add(e.groupId);
	}
	return [primary, ...extras];
}
