import { Hono } from 'hono';
import { parseBrandKit } from '@ai-hq/shared';
import type { AppOptions } from '../app';
import type { WriteQueue } from '../db/client';

export function brandKitRoutes({ repository, clock }: AppOptions, queue: WriteQueue) {
  const routes = new Hono();
  routes.get('/brand-kit', async (c) => {
    try {
      return c.json(await queue(() => repository.read()));
    } catch {
      return c.json({ error: 'read_failed' }, 500);
    }
  });

  routes.put('/brand-kit', async (c) => {
    let input: unknown;
    try {
      input = JSON.parse(await c.req.text());
    } catch {
      return c.json({ error: 'invalid_json' }, 400);
    }
    const kit = parseBrandKit(input);
    if (!kit.ok) return c.json({ error: 'invalid_brand_kit', issues: kit.issues }, 400);

    try {
      const state = await queue(() => repository.save(kit.brandKit, clock().toISOString()));
      return c.json(state);
    } catch {
      return c.json({ error: 'write_failed' }, 500);
    }
  });

  return routes;
}
