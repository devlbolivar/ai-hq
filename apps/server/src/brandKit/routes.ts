import { Hono } from 'hono';
// TODO(Claude): import from @ai-hq/shared
import { parseBrandKit } from '../../../../packages/shared/src/brandKit';
import type { AppOptions } from '../app';

export function brandKitRoutes({ repository, clock }: AppOptions) {
  const routes = new Hono();
  routes.get('/brand-kit', async (c) => {
    try {
      return c.json(await repository.read());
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
      const state = await repository.save(kit.brandKit, clock().toISOString());
      return c.json(state);
    } catch {
      return c.json({ error: 'write_failed' }, 500);
    }
  });

  return routes;
}
