import { Hono, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { IMPORT_MAX_BYTES } from '@ai-hq/shared';
import type { BrandKitRepository } from './brandKit/repository';
import { brandKitRoutes } from './brandKit/routes';
import type { DraftGenerator } from './content/generator';
import type { ContentTaskRepository } from './content/repository';
import { contentRoutes } from './content/routes';
import { createContentService } from './content/service';
import { createWriteQueue } from './db/client';
import type { Transaction } from './db/client';
import { exchangeRoutes } from './exchange/routes';
import { generationRoutes } from './generation/gate';

export interface AppOptions {
  repository: BrandKitRepository;
  clock: () => Date;
  contentTasks?: ContentTaskRepository;
  generator?: DraftGenerator;
  newId?: () => string;
  /** Transaction from the database connection shared by both repositories. */
  transaction?: Transaction;
}

const MAX_BODY_BYTES = 262_144;

function limitBody(maxSize: number) {
  return bodyLimit({ maxSize, onError: (c) => c.json({ error: 'payload_too_large' }, 413) });
}

/**
 * Writes must be `application/json`: a cross-origin page can send a `text/plain` POST without a
 * CORS preflight, but not a JSON one, so this keeps other origins from replacing the brand kit.
 */
const jsonOnly: MiddlewareHandler = async (c, next) => {
  const type = c.req.header('content-type') ?? '';
  if (!/^application\/json\s*(;|$)/i.test(type))
    return c.json({ error: 'unsupported_media_type' }, 415);
  await next();
};

export function createApp(options: AppOptions): Hono {
  const app = new Hono();
  app.get('/api/health', (c) => c.json({ ok: true }));
  app.put('/api/brand-kit', jsonOnly);
  app.post('/api/import', jsonOnly);
  app.post('/api/generation/check', jsonOnly);
  app.put('/api/brand-kit', limitBody(MAX_BODY_BYTES));
  app.post('/api/import', limitBody(IMPORT_MAX_BYTES));
  app.post('/api/generation/check', limitBody(MAX_BODY_BYTES));
  const queue = createWriteQueue();
  const { contentTasks, generator, clock, newId, repository } = options;
  if (contentTasks && generator && newId) {
    const service = createContentService({
      repository: contentTasks,
      brandKit: repository,
      generator,
      clock,
      newId,
      queue,
    });
    app.route('/api', contentRoutes(service, jsonOnly, limitBody(MAX_BODY_BYTES)));
  }
  app.route('/api', brandKitRoutes(options, queue));
  app.route('/api', exchangeRoutes(options, queue));
  app.route('/api', generationRoutes(options.repository, queue));
  app.notFound((c) => c.json({ error: 'not_found' }, 404));
  return app;
}
