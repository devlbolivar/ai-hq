import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db/client';
import { brandKitTable } from '../src/db/schema';

describe('openDatabase', () => {
  it('migrates a blank database and exposes all four SQLite proxy methods', async ({
    onTestFinished,
  }) => {
    const { db, close } = openDatabase(':memory:');
    onTestFinished(close);
    expect(await db.get(sql`PRAGMA user_version`)).toEqual([1]);
    expect(await db.select().from(brandKitTable).get()).toBeUndefined();
    const row = { id: 1, data: '{}', updatedAt: '2026-11-28T00:00:00Z' };
    await expect(db.insert(brandKitTable).values(row).run()).resolves.toEqual({ rows: [] });
    expect(await db.select().from(brandKitTable).get()).toEqual(row);
    expect(await db.select().from(brandKitTable).all()).toEqual([row]);
    expect(await db.values(sql`SELECT id, data, updated_at FROM brand_kit`)).toEqual([
      [1, row.data, row.updatedAt],
    ]);
    await expect(
      db
        .insert(brandKitTable)
        .values({ ...row, id: 2 })
        .run(),
    ).rejects.toThrow();
  });

  it('creates parent directories and rejects a database with a future version', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'ai-hq-db-'));
    const path = join(directory, 'nested', 'db.sqlite');
    try {
      const { db, close } = openDatabase(path);
      try {
        expect(await db.get(sql`PRAGMA user_version`)).toEqual([1]);
      } finally {
        close();
      }

      const raw = new DatabaseSync(path);
      raw.exec('PRAGMA user_version = 2');
      raw.close();
      expect(() => openDatabase(path)).toThrow(/versión.*2/i);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
