import { describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { server } from './msw/server';

const brandKitUrl = () => new URL('/api/brand-kit', window.location.href);

describe('MSW in the web test setup (research R8)', () => {
  it('answers GET /api/brand-kit with the default "missing" state', async () => {
    const response = await fetch(brandKitUrl());
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ state: 'missing' });
  });

  it('lets a test override a handler for that test only', async () => {
    server.use(
      http.get('/api/brand-kit', () =>
        HttpResponse.json({ error: 'read_failed' }, { status: 500 }),
      ),
    );
    expect((await fetch(brandKitUrl())).status).toBe(500);
  });

  it('restores the default handlers after each test', async () => {
    expect(await (await fetch(brandKitUrl())).json()).toEqual({ state: 'missing' });
  });

  it('fails on requests that no handler covers', async () => {
    await expect(fetch(new URL('/api/unknown', window.location.href))).rejects.toThrow();
  });
});
