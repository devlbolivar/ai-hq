import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
// TODO(Claude): import from @ai-hq/shared
import { IMPORT_MAX_BYTES } from '../../../packages/shared/src/exportEnvelope';
import type { BrandKitRepository } from './brandKit/repository';
import { brandKitRoutes } from './brandKit/routes';
import { exchangeRoutes } from './exchange/routes';
import { generationRoutes } from './generation/gate';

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
  app.post('/api/import', limitBody(IMPORT_MAX_BYTES));
  app.post('/api/generation/check', limitBody(MAX_BODY_BYTES));
  app.route('/api', brandKitRoutes(options));
  app.route('/api', exchangeRoutes(options));
  app.route('/api', generationRoutes(options.repository));
  app.notFound((c) => c.json({ error: 'not_found' }, 404));
  return app;
}
