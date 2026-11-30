import { describe, expect, it } from 'vitest';
import { splitSql } from './sql-split.ts';

describe('splitSql', () => {
	it('trennt Statements und entfernt Kommentare', () => {
		const sql = `-- Kommentar
CREATE TABLE a (id INTEGER); -- danach
INSERT INTO a VALUES (1);
`;
		expect(splitSql(sql)).toEqual(['CREATE TABLE a (id INTEGER)', 'INSERT INTO a VALUES (1)']);
	});

	it('ignoriert Semikolons in Strings', () => {
		expect(splitSql(`INSERT INTO t VALUES ('a;b', 'it''s');`)).toEqual([
			`INSERT INTO t VALUES ('a;b', 'it''s')`
		]);
	});

	it('liefert nichts für leere Dateien', () => {
		expect(splitSql('-- nur Kommentar\n\n')).toEqual([]);
	});
});
