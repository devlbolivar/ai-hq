import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EMPTY_BRAND_KIT, evaluateCompleteness } from '@ai-hq/domain';
import { describe, expect, it, vi } from 'vitest';
import { createBrandKitRepository } from '../src/brandKit/repository';
import { openDatabase } from '../src/db/client';
import { brandKitTable } from '../src/db/schema';

const updatedAt = '2026-11-28T00:00:00Z';
const stored = {
  state: 'stored',
  brandKit: EMPTY_BRAND_KIT,
  completeness: evaluateCompleteness(EMPTY_BRAND_KIT),
  updatedAt,
};

describe('brand kit repository', () => {
  it('starts missing and replaces the single row with one statement per save', async ({
    onTestFinished,
  }) => {
    const { db, close } = openDatabase(':memory:');
    onTestFinished(close);
    const repository = createBrandKitRepository(db);
    expect(await repository.read()).toEqual({ state: 'missing' });
    const insert = vi.spyOn(db, 'insert');
    expect(await repository.save(EMPTY_BRAND_KIT, updatedAt)).toEqual(stored);
    expect(await repository.read()).toEqual(stored);
    const replacement = { ...EMPTY_BRAND_KIT, niche: 'Café' };
    const later = '2026-11-29T00:00:00Z';
    expect(await repository.save(replacement, later)).toEqual({
      ...stored,
      brandKit: replacement,
      completeness: evaluateCompleteness(replacement),
      updatedAt: later,
    });
    expect(insert).toHaveBeenCalledTimes(2);
    expect(await db.select().from(brandKitTable)).toEqual([
      { id: 1, data: JSON.stringify(replacement), updatedAt: later },
    ]);
  });

  it.each([
    ['{', updatedAt, 'invalid_json', []],
    ['{}', updatedAt, 'invalid_shape', ['niche']],
    [
      JSON.stringify({ ...EMPTY_BRAND_KIT, languages: ['ru'] }),
      updatedAt,
      'unknown_language',
      ['languages', 0],
    ],
    [JSON.stringify({ ...EMPTY_BRAND_KIT, niche: ' Café ' }), updatedAt, 'not_canonical', []],
    [JSON.stringify(EMPTY_BRAND_KIT), 'ayer', 'invalid_date', ['updatedAt']],
  ])(
    'reports stored validation errors without writing a repair',
    async (data, timestamp, code, path) => {
      const { db, close } = openDatabase(':memory:');
      try {
        const row = { id: 1, data, updatedAt: timestamp };
        await db.insert(brandKitTable).values(row);
        expect(await createBrandKitRepository(db).read()).toEqual({
          state: 'invalid',
          issues: expect.arrayContaining([{ code, path, message: expect.any(String) }]),
        });
        expect(await db.select().from(brandKitTable).get()).toEqual(row);
      } finally {
        close();
      }
    },
  );

  it('reports both a malformed kit and a bad timestamp in the same row', async ({
    onTestFinished,
  }) => {
    const { db, close } = openDatabase(':memory:');
    onTestFinished(close);
    await db.insert(brandKitTable).values({ id: 1, data: '{', updatedAt: 'ayer' });

    expect(await createBrandKitRepository(db).read()).toEqual({
      state: 'invalid',
      issues: [
        { code: 'invalid_json', path: [], message: expect.any(String) },
        { code: 'invalid_date', path: ['updatedAt'], message: expect.any(String) },
      ],
    });
  });

  it('restores the same state after reopening a file-backed database', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'ai-hq-kit-'));
    const path = join(directory, 'db.sqlite');
    try {
      const first = openDatabase(path);
      try {
        await createBrandKitRepository(first.db).save(EMPTY_BRAND_KIT, updatedAt);
      } finally {
        first.close();
      }

      const reopened = openDatabase(path);
      try {
        expect(await createBrandKitRepository(reopened.db).read()).toEqual(stored);
      } finally {
        reopened.close();
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});
