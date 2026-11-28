import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { SQLInputValue, SQLOutputValue } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import type { SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import { migrate } from './migrate';

export function openDatabase(path: string): { db: SqliteRemoteDatabase; close(): void } {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
  const sqlite = new DatabaseSync(path);
  try {
    migrate(sqlite);
  } catch (error) {
    sqlite.close();
    throw error;
  }
  const db = drizzle(async (sql, params: SQLInputValue[], method) => {
    const statement = sqlite.prepare(sql);
    if (method === 'run') {
      statement.run(...params);
      return { rows: [] };
    }

    statement.setReturnArrays(true);
    const rows = method === 'get' ? statement.get(...params) : statement.all(...params);
    // Node's types omit array mode and the proxy's type omits undefined for an empty get.
    return { rows: rows as unknown as SQLOutputValue[] };
  });
  return { db, close: () => sqlite.close() };
}
