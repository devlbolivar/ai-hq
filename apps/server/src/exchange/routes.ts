import { EMPTY_BRAND_KIT } from '@ai-hq/domain';
import { Hono } from 'hono';
// TODO(Claude): import from @ai-hq/shared
import {
  EXPORT_FORMAT,
  EXPORT_VERSION,
  parseExportFile,
} from '../../../../packages/shared/src/exportEnvelope';
// TODO(Claude): import from @ai-hq/shared
import type { AiHqExport } from '../../../../packages/shared/src/exportEnvelope';
import type { AppOptions } from '../app';
import type { BrandKitState } from '../brandKit/repository';

function localDate(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return [year, month, day].join('-');
}

export function exchangeRoutes({ repository, clock }: AppOptions) {
  const routes = new Hono();

  routes.get('/export', async (c) => {
    let state: BrandKitState;
    try {
      state = await repository.read();
    } catch {
      return c.json({ error: 'read_failed' }, 500);
    }
    if (state.state === 'invalid') {
      return c.json({ error: 'invalid_brand_kit', issues: state.issues }, 409);
    }

    const now = clock();
    const body: AiHqExport = {
      format: EXPORT_FORMAT,
      version: EXPORT_VERSION,
      exportedAt: now.toISOString(),
      sections: { brandKit: state.state === 'stored' ? state.brandKit : EMPTY_BRAND_KIT },
    };
    c.header(
      'Content-Disposition',
      'attachment; filename="ai-hq-export-' + localDate(now) + '.json"',
    );
    return c.json(body);
  });

  routes.post('/import', async (c) => {
    const file = parseExportFile(await c.req.text());
    if (!file.ok) return c.json({ error: 'invalid_export', issues: file.issues }, 400);

    try {
      const state = await repository.save(file.export.sections.brandKit, clock().toISOString());
      return c.json({ imported: ['brandKit'], state });
    } catch {
      return c.json({ error: 'write_failed' }, 500);
    }
  });

  return routes;
}
