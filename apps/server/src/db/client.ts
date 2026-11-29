import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { SQLInputValue, SQLOutputValue } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import type { SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import { migrate } from './migrate';

export type Transaction = <T>(fn: (db: SqliteRemoteDatabase) => T | Promise<T>) => Promise<T>;
export type WriteQueue = <T>(write: () => T | Promise<T>) => Promise<T>;

export function createWriteQueue(): WriteQueue {
  let tail = Promise.resolve();
  return (write) => {
    const job = tail.then(write);
    tail = job.then(
      () => undefined,
      () => undefined,
    );
    return job;
  };
}

export function openDatabase(path: string) {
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
  const transaction: Transaction = async (fn) => {
    sqlite.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(db);
      sqlite.exec('COMMIT');
      return result;
    } catch (error) {
      sqlite.exec('ROLLBACK');
      throw error;
    }
  };

  return { db, transaction, close: () => sqlite.close() };
}
