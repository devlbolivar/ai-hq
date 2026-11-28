import { describe, expect, it } from 'vitest';
import { errorResponseSchema } from '@ai-hq/shared';
import { createApp } from '../src/app';
import { createBrandKitRepository } from '../src/brandKit/repository';
import { openDatabase } from '../src/db/client';

/**
 * Writes only accept `application/json`: a page of another origin can send a "simple"
 * `text/plain` POST without a CORS preflight, which would replace the only brand kit.
 */
describe('JSON-only writes (analyze of the final review, FR-028)', () => {
  const app = () => {
    const { db } = openDatabase(':memory:');
    return createApp({
      repository: createBrandKitRepository(db),
      clock: () => new Date('2026-11-28T10:00:00Z'),
    });
  };

  it.each([
    ['PUT', '/api/brand-kit'],
    ['POST', '/api/import'],
    ['POST', '/api/generation/check'],
  ])('%s %s with text/plain → 415 and nothing is written', async (method, path) => {
    const server = app();
    for (const headers of [{ 'content-type': 'text/plain' }, {}] as Record<string, string>[]) {
      const response = await server.request(path, { method, headers, body: '{}' });
      expect(response.status).toBe(415);
      expect(errorResponseSchema.parse(await response.json())).toEqual({
        error: 'unsupported_media_type',
      });
    }
    expect(await (await server.request('/api/brand-kit')).json()).toEqual({ state: 'missing' });
  });

  it('accepts application/json with a charset', async () => {
    const response = await app().request('/api/generation/check', {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ network: 'instagram' }),
    });
    expect(response.status).toBe(409);
  });

  it('an unknown /api route is still 404, whatever its content type', async () => {
    const response = await app().request('/api/nope', { method: 'POST', body: 'x' });
    expect(response.status).toBe(404);
  });
});
