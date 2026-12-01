import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { createWriteQueue, openDatabase } from '../src/db/client';
import { brandKitTable } from '../src/db/schema';
import { signal } from './contentFixtures';

describe('openDatabase', () => {
  it('migrates a blank database and exposes all four SQLite proxy methods', async ({
    onTestFinished,
  }) => {
    const { db, close } = openDatabase(':memory:');
    onTestFinished(close);
    expect(await db.get(sql`PRAGMA user_version`)).toEqual([3]);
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
        expect(await db.get(sql`PRAGMA user_version`)).toEqual([3]);
      } finally {
        close();
      }

      const raw = new DatabaseSync(path);
      raw.exec('PRAGMA user_version = 4');
      raw.close();
      expect(() => openDatabase(path)).toThrow(/versión.*4/i);
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

it('keeps the v1 kit when adding the task table and created_at index', async ({
  onTestFinished,
}) => {
  const directory = mkdtempSync(join(tmpdir(), 'ai-hq-v1-'));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'db.sqlite');
  const raw = new DatabaseSync(path);
  raw.exec(`CREATE TABLE brand_kit (id INTEGER PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL);
    INSERT INTO brand_kit VALUES (1, '{}', '2026-11-28T00:00:00Z');
    PRAGMA user_version = 1;`);
  raw.close();
  const { db, close } = openDatabase(path);
  onTestFinished(close);
  expect(await db.get(sql`PRAGMA user_version`)).toEqual([3]);
  expect(await db.get(sql`SELECT data FROM brand_kit`)).toEqual(['{}']);
  expect(
    (await db.values(sql`PRAGMA table_info(content_tasks)`)).map((column) => column[1]),
  ).toEqual(['id', 'data', 'revision', 'created_at', 'updated_at']);
  expect(await db.values(sql`PRAGMA index_info(content_tasks_created_at)`)).toEqual([
    [0, 3, 'created_at'],
  ]);
});

it('commits awaited work and rolls back on synchronous and asynchronous failures', async ({
  onTestFinished,
}) => {
  const { db, close, transaction } = openDatabase(':memory:');
  onTestFinished(close);
  const row = { id: 1, data: '{}', updatedAt: '2026-11-28T00:00:00Z' };
  expect(
    await transaction(async (tx) => {
      await Promise.resolve();
      await tx.insert(brandKitTable).values(row).run();
      return 'saved';
    }),
  ).toBe('saved');
  const write = () => db.run(sql`UPDATE brand_kit SET data = 'changed'`);
  await expect(
    transaction(async () => {
      await write();
      throw new Error('async rollback');
    }),
  ).rejects.toThrow('async rollback');
  await expect(
    transaction(() => {
      void write();
      throw new Error('sync rollback');
    }),
  ).rejects.toThrow('sync rollback');
  expect(await db.select().from(brandKitTable).get()).toEqual(row);
});

it('runs asynchronous writes in FIFO order and recovers after rejection', async () => {
  const queue = createWriteQueue();
  const steps: string[] = [];
  const ready = signal();
  const first = queue(async () => {
    steps.push('first');
    await ready.promise;
    steps.push('first failed');
    throw new Error('write failed');
  });
  const second = queue(() => {
    steps.push('second');
    return 2;
  });
  const third = queue(() => {
    steps.push('third');
  });
  await Promise.resolve();
  expect(steps).toEqual(['first']);
  ready.resolve();
  await expect(first).rejects.toThrow('write failed');
  await expect(second).resolves.toBe(2);
  await third;
  expect(steps).toEqual(['first', 'first failed', 'second', 'third']);
});
