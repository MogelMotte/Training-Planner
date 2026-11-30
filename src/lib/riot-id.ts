/**
 * Riot-ID-Prinzip: Jeder Nutzer hat eine eindeutige ID im Format `Name#Tag`.
 * - Name: 3–16 Zeichen (Buchstaben inkl. Umlaute, Zahlen, Leerzeichen, . _ -)
 * - Tag: 3–5 Zeichen (nur Buchstaben A–Z und Zahlen)
 * Groß-/Kleinschreibung wird beim Vergleichen ignoriert.
 */
export const NAME_MIN = 3;
export const NAME_MAX = 16;
export const TAG_MIN = 3;
export const TAG_MAX = 5;

const NAME_RE = /^[\p{L}\p{N} ._-]+$/u;
const TAG_RE = /^[A-Za-z0-9]+$/;

export function normalizeName(name: string): string {
	return name.trim().replace(/\s+/g, ' ');
}

export function normalizeTag(tag: string): string {
	const t = tag.trim();
	return t.startsWith('#') ? t.slice(1) : t;
}

/** Gibt eine deutsche Fehlermeldung zurück oder `null`, wenn der Name gültig ist. */
export function validateName(raw: string): string | null {
	const name = normalizeName(raw);
	const len = [...name].length;
	if (len < NAME_MIN || len > NAME_MAX)
		return `Der Name muss ${NAME_MIN}–${NAME_MAX} Zeichen lang sein.`;
	if (!NAME_RE.test(name))
		return 'Der Name darf nur Buchstaben, Zahlen, Leerzeichen und . _ - enthalten.';
	return null;
}

export function validateTag(raw: string): string | null {
	const tag = normalizeTag(raw);
	if (tag.length < TAG_MIN || tag.length > TAG_MAX)
		return `Der Tag muss ${TAG_MIN}–${TAG_MAX} Zeichen lang sein.`;
	if (!TAG_RE.test(tag)) return 'Der Tag darf nur Buchstaben (A–Z) und Zahlen enthalten.';
	return null;
}

/** Zerlegt eine Eingabe wie „Andrin#SPD1“. Gibt `null` zurück, wenn das Format nicht passt. */
export function parseRiotId(input: string): { name: string; tag: string } | null {
	const value = input.trim();
	const i = value.lastIndexOf('#');
	if (i <= 0 || i === value.length - 1) return null;
	return { name: normalizeName(value.slice(0, i)), tag: normalizeTag(value.slice(i + 1)) };
}

export function formatRiotId(user: { name: string; tag: string }): string {
	return `${user.name}#${user.tag}`;
}

export const lc = (s: string) => s.toLocaleLowerCase('de');
