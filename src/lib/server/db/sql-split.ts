/**
 * Zerlegt den Inhalt einer Migrationsdatei in einzelne SQL-Statements.
 * Unterstützt Zeilenkommentare (--) und Strings mit Semikolon.
 * Trigger (BEGIN ... END) werden bewusst nicht unterstützt – Migrationen
 * sollen einfache Statements enthalten.
 */
export function splitSql(sql: string): string[] {
	const statements: string[] = [];
	let current = '';
	let inString: string | null = null;

	for (let i = 0; i < sql.length; i++) {
		const ch = sql[i];
		const next = sql[i + 1];

		if (inString) {
			current += ch;
			if (ch === inString) {
				if (next === inString) {
					current += next;
					i++;
				} else {
					inString = null;
				}
			}
			continue;
		}

		if (ch === '-' && next === '-') {
			// Kommentar bis Zeilenende überspringen
			while (i < sql.length && sql[i] !== '\n') i++;
			current += '\n';
			continue;
		}

		if (ch === "'" || ch === '"') {
			inString = ch;
			current += ch;
			continue;
		}

		if (ch === ';') {
			const stmt = current.trim();
			if (stmt) statements.push(stmt);
			current = '';
			continue;
		}

		current += ch;
	}

	const rest = current.trim();
	if (rest) statements.push(rest);
	return statements;
}
