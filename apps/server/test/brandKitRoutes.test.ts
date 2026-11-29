import { EMPTY_BRAND_KIT, evaluateCompleteness } from '@ai-hq/domain';
import type { BrandKit } from '@ai-hq/domain';
import { sql } from 'drizzle-orm';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  brandKitResponseSchema,
  errorResponseSchema,
  healthResponseSchema,
  invalidResponseSchema,
  storedStateSchema,
} from '@ai-hq/shared';
import { createApp } from '../src/app';
import { createBrandKitRepository } from '../src/brandKit/repository';
import { openDatabase } from '../src/db/client';
import { brandKitTable } from '../src/db/schema';

const readyKit: BrandKit = {
  ...EMPTY_BRAND_KIT,
  niche: 'Café',
  audience: 'Personas que preparan café en casa',
  voice: {
    description: 'Clara',
    doExamples: ['Vamos a probar'],
    dontExamples: ['Siempre funciona'],
  },
  pillars: ['Técnicas'],
  ctas: ['Leer la guía'],
  languages: ['es'],
  networks: {
    ...EMPTY_BRAND_KIT.networks,
    instagram: {
      active: true,
      handle: '@cafe',
      objective: 'community',
      frequency: 4,
      formats: ['reel'],
    },
  },
};

const updatedAt = '2026-11-28T01:02:03.000Z';
const clock = () => new Date(updatedAt);
let db: ReturnType<typeof openDatabase>['db'];
let repository: ReturnType<typeof createBrandKitRepository>;
let app: ReturnType<typeof createApp>;

beforeEach(({ onTestFinished }) => {
  const database = openDatabase(':memory:');
  onTestFinished(database.close);
  db = database.db;
  repository = createBrandKitRepository(db);
  app = createApp({ repository, clock });
});

const read = () => app.request('/api/brand-kit');
const put = (input: unknown) =>
  app.request('/api/brand-kit', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
const shapeIssue = (code: string, path: (string | number)[]) => ({
  path,
  code,
  message: expect.any(String),
});

describe('brand kit routes', () => {
  it('serves health and unknown API routes', async () => {
    const health = await app.request('/api/health');
    expect(health.status).toBe(200);
    expect(healthResponseSchema.parse(await health.json())).toEqual({ ok: true });
    const missing = await app.request('/api/unknown');
    expect(missing.status).toBe(404);
    expect(errorResponseSchema.parse(await missing.json())).toEqual({ error: 'not_found' });
  });

  it('starts missing and serves the saved state including its completeness', async () => {
    const initial = await read();
    expect(initial.status).toBe(200);
    expect(brandKitResponseSchema.parse(await initial.json())).toEqual({ state: 'missing' });

    for (const brandKit of [EMPTY_BRAND_KIT, readyKit]) {
      const response = await put({ ...brandKit, niche: ' ' + brandKit.niche + ' ' });
      expect(response.status).toBe(200);
      const stored = {
        state: 'stored',
        brandKit,
        updatedAt,
        completeness: evaluateCompleteness(brandKit),
      };
      expect(storedStateSchema.parse(await response.json())).toEqual(stored);
      expect(brandKitResponseSchema.parse(await (await read()).json())).toEqual(stored);
    }
  });

  it.each([
    ['{', 'invalid_json', []],
    ['{}', 'invalid_shape', ['niche']],
    [JSON.stringify({ ...readyKit, niche: ' Café ' }), 'not_canonical', []],
  ])('reports an invalid stored row', async (data, code, path) => {
    await db.insert(brandKitTable).values({ id: 1, data, updatedAt });
    const response = await read();
    expect(response.status).toBe(200);
    expect(brandKitResponseSchema.parse(await response.json())).toEqual({
      state: 'invalid',
      issues: expect.arrayContaining([shapeIssue(code, path)]),
    });
  });

  it('reports a read failure without exposing the exception', async () => {
    const failing = createApp({
      repository: {
        ...repository,
        read: vi.fn().mockRejectedValue(new Error('/private/data.sqlite')),
      },
      clock,
    });
    const response = await failing.request('/api/brand-kit');
    expect(response.status).toBe(500);
    expect(errorResponseSchema.parse(await response.json())).toEqual({ error: 'read_failed' });
  });

  it('returns mixed domain issues in form order with original list indices', async () => {
    const response = await put({
      ...readyKit,
      niche: 'n'.repeat(121),
      pillars: ['', 'Marca', ' marca '],
      languages: ['ru'],
      networks: { ...readyKit.networks, x: { ...readyKit.networks.x, frequency: 22 } },
    });
    expect(response.status).toBe(400);
    expect(invalidResponseSchema.parse(await response.json())).toEqual({
      error: 'invalid_brand_kit',
      issues: [
        shapeIssue('too_long', ['niche']),
        shapeIssue('duplicate', ['pillars', 2]),
        shapeIssue('unknown_language', ['languages', 0]),
        shapeIssue('invalid_frequency', ['networks', 'x', 'frequency']),
      ],
    });
    expect(await (await read()).json()).toEqual({ state: 'missing' });
  });

  it('returns only shape issues when the input types are wrong', async () => {
    const response = await put({
      ...readyKit,
      niche: 'n'.repeat(121),
      networks: { ...readyKit.networks, x: { ...readyKit.networks.x, frequency: '4' } },
    });
    expect(response.status).toBe(400);
    expect(invalidResponseSchema.parse(await response.json())).toEqual({
      error: 'invalid_brand_kit',
      issues: [shapeIssue('invalid_shape', ['networks', 'x', 'frequency'])],
    });
  });

  it('rejects invalid JSON and enforces the limit in bytes', async () => {
    const invalid = await app.request('/api/brand-kit', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: '{',
    });
    expect(invalid.status).toBe(400);
    expect(errorResponseSchema.parse(await invalid.json())).toEqual({ error: 'invalid_json' });
    const oversized = await app.request('/api/brand-kit', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: 'é'.repeat(131_073),
    });
    expect(oversized.status).toBe(413);
    expect(errorResponseSchema.parse(await oversized.json())).toEqual({
      error: 'payload_too_large',
    });
    const validJson = JSON.stringify(readyKit);
    const exact = await app.request('/api/brand-kit', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: validJson + ' '.repeat(262_144 - Buffer.byteLength(validJson)),
    });
    expect(exact.status).toBe(200);
  });

  it('leaves the existing row intact when SQLite rejects the write', async () => {
    expect((await put(readyKit)).status).toBe(200);
    const original = await (await read()).json();
    await db.run(sql`CREATE TRIGGER block_update BEFORE UPDATE ON brand_kit
      BEGIN SELECT RAISE(ABORT, 'private write failure'); END`);
    const response = await put(EMPTY_BRAND_KIT);
    expect(response.status).toBe(500);
    expect(errorResponseSchema.parse(await response.json())).toEqual({ error: 'write_failed' });
    expect(await (await read()).json()).toEqual(original);
  });

  it('accepts two concurrent saves and keeps the last one', async () => {
    const [first, second] = await Promise.all([put(readyKit), put(EMPTY_BRAND_KIT)]);
    expect([first.status, second.status]).toEqual([200, 200]);
    expect(storedStateSchema.parse(await first.json()).brandKit).toEqual(readyKit);
    const latest = storedStateSchema.parse(await second.json());
    expect(latest.brandKit).toEqual(EMPTY_BRAND_KIT);
    expect(await (await read()).json()).toEqual(latest);
  });
});
