import { EMPTY_BRAND_KIT, canGenerate, generationMissing } from '@ai-hq/domain';
import type { BrandKit, NetworkId } from '@ai-hq/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  errorResponseSchema,
  generationCheckResponseSchema,
  invalidResponseSchema,
} from '@ai-hq/shared';
import { createApp } from '../src/app';
import { createBrandKitRepository } from '../src/brandKit/repository';
import { openDatabase } from '../src/db/client';
import { brandKitTable } from '../src/db/schema';
import { generationGate } from '../src/generation/gate';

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

const check = (input: unknown) =>
  app.request('/api/generation/check', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });

async function checkBoth(network: NetworkId, status: number, result: unknown) {
  expect(await generationGate(repository).check(network)).toEqual(result);
  const response = await check({ network });
  expect(response.status).toBe(status);
  expect(generationCheckResponseSchema.parse(await response.json())).toEqual(result);
}

describe('generation gate', () => {
  it('uses an empty kit to explain a missing row', async () => {
    await checkBoth('instagram', 409, {
      allowed: false,
      reason: 'brand_kit_missing',
      missing: generationMissing(canGenerate(EMPTY_BRAND_KIT, 'instagram')),
    });
  });

  it('reports the stored validation messages for an invalid row', async () => {
    await db.insert(brandKitTable).values({ id: 1, data: '{}', updatedAt });
    const state = await repository.read();
    if (state.state !== 'invalid') throw new Error('Expected an invalid stored kit');
    await checkBoth('instagram', 409, {
      allowed: false,
      reason: 'brand_kit_invalid',
      missing: state.issues.map(({ message }) => message),
    });
  });

  it('allows the ready network and blocks a different network missing a field', async () => {
    const tiktok = { ...readyKit.networks.instagram, formats: [] };
    await repository.save({ ...readyKit, networks: { ...readyKit.networks, tiktok } }, updatedAt);
    await checkBoth('instagram', 200, { allowed: true });
    await checkBoth('tiktok', 409, {
      allowed: false,
      reason: 'network_unavailable',
      missing: ['TikTok: formatos preferidos'],
    });
  });

  it('prioritizes incomplete brand fields and includes target network gaps', async () => {
    await repository.save({ ...readyKit, pillars: [] }, updatedAt);
    await checkBoth('x', 409, {
      allowed: false,
      reason: 'brand_incomplete',
      missing: ['Pilares de contenido', 'X: red desactivada'],
    });
  });

  it.each([
    [{ network: 'unknown' }, 'invalid_shape', ['network']],
    [{ network: 'x', extra: true }, 'unknown_key', ['extra']],
  ])('rejects requests outside the generation schema', async (input, code, path) => {
    const response = await check(input);
    expect(response.status).toBe(400);
    expect(invalidResponseSchema.parse(await response.json())).toEqual({
      error: 'invalid_request',
      issues: [{ path, code, message: expect.any(String) }],
    });
  });

  it('rejects JSON syntax and oversized bodies with the correct codes', async () => {
    for (const [body, status, error] of [
      ['{', 400, 'invalid_json'],
      [' '.repeat(262_145), 413, 'payload_too_large'],
    ] as const) {
      const response = await app.request('/api/generation/check', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      });
      expect(response.status).toBe(status);
      expect(errorResponseSchema.parse(await response.json())).toEqual({ error });
    }
  });

  it('propagates read failures to callers and serves the contract error over HTTP', async () => {
    const failure = new Error('/private/read.sqlite');
    const broken = { read: vi.fn().mockRejectedValue(failure) };
    await expect(generationGate(broken).check('x')).rejects.toBe(failure);
    const failed = createApp({ repository: { ...repository, ...broken }, clock });
    const response = await failed.request('/api/generation/check', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"network":"x"}',
    });
    expect(response.status).toBe(500);
    expect(errorResponseSchema.parse(await response.json())).toEqual({ error: 'read_failed' });
  });
});
