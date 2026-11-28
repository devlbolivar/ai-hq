import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { BrandKitRepository } from './brandKit/repository';
import { brandKitRoutes } from './brandKit/routes';

export interface AppOptions {
  repository: BrandKitRepository;
  clock: () => Date;
}

const MAX_BODY_BYTES = 262_144;

function limitBody(maxSize: number) {
  return bodyLimit({ maxSize, onError: (c) => c.json({ error: 'payload_too_large' }, 413) });
}

export function createApp(options: AppOptions): Hono {
  const app = new Hono();
  app.get('/api/health', (c) => c.json({ ok: true }));
  app.put('/api/brand-kit', limitBody(MAX_BODY_BYTES));
  app.route('/api', brandKitRoutes(options));
  app.notFound((c) => c.json({ error: 'not_found' }, 404));
  return app;
}
