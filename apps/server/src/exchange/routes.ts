import { EMPTY_BRAND_KIT, TASK_MAX_BYTES, taskByteSize } from '@ai-hq/domain';
import type { ContentTask } from '@ai-hq/domain';
import { Hono } from 'hono';
import { EXPORT_FORMAT, EXPORT_VERSION, parseExportFile } from '@ai-hq/shared';
import type { ImportResponse, Issue } from '@ai-hq/shared';
import type { AppOptions } from '../app';
import type { BrandKitRepository } from '../brandKit/repository';
import type { TaskRecord } from '../content/repository';
import { localDate } from '../date';
import type { WriteQueue } from '../db/client';

export function exchangeRoutes(
  { repository, contentTasks, clock, transaction }: AppOptions,
  queue: WriteQueue,
) {
  const routes = new Hono();

  routes.get('/export', async (c) => {
    try {
      return await queue(async () => {
        const state = await repository.read();
        if (state.state === 'invalid')
          return c.json({ error: 'invalid_brand_kit', issues: state.issues }, 409);

        const rows = await contentTasks?.list();
        if (rows?.state === 'invalid')
          return c.json({ error: 'invalid_tasks', issues: rows.issues }, 409);

        const now = clock();
        c.header(
          'Content-Disposition',
          'attachment; filename="ai-hq-export-' + localDate(now) + '.json"',
        );
        return c.json({
          format: EXPORT_FORMAT,
          version: EXPORT_VERSION,
          exportedAt: now.toISOString(),
          sections: {
            brandKit: state.state === 'stored' ? state.brandKit : EMPTY_BRAND_KIT,
            contentTasks: rows?.tasks.map(({ task }) => ({ task })) ?? [],
          },
        });
      });
    } catch {
      return c.json({ error: 'read_failed' }, 500);
    }
  });

  routes.post('/import', async (c) => {
    const file = parseExportFile(await c.req.text());
    if (!file.ok) return c.json({ error: 'invalid_export', issues: file.issues }, 400);
    const { sections } = file.export;
    const entries = file.export.version === 2 ? file.export.sections.contentTasks : undefined;

    try {
      return await queue(async () => {
        const now = clock().toISOString();
        const tasks = entries?.map(({ task }): ContentTask =>
          task.status === 'drafting'
            ? { ...task, blocked: { reason: 'imported', missing: [], at: now } }
            : task,
        );
        if (tasks && (!contentTasks || !transaction)) return c.json({ error: 'write_failed' }, 500);

        const issues: Issue[] = [];
        tasks?.forEach((task, index) => {
          if (taskByteSize(task) > TASK_MAX_BYTES)
            issues.push({
              path: ['sections', 'contentTasks', index, 'task'],
              code: 'task_too_large',
              message: 'La tarea supera el tamaño máximo al aplicar el bloqueo de importación.',
            });
        });
        if (issues.length) return c.json({ error: 'invalid_export', issues }, 400);

        const save = async () => {
          const result: {
            imported: ImportResponse['imported'];
            brandKit?: Awaited<ReturnType<BrandKitRepository['save']>>;
            contentTasks?: TaskRecord[];
          } = { imported: [] };
          if (sections.brandKit) result.brandKit = await repository.save(sections.brandKit, now);
          if (tasks && contentTasks) result.contentTasks = await contentTasks.replaceAll(tasks);
          for (const key of Object.keys(sections)) {
            if (key === 'brandKit' || key === 'contentTasks') result.imported.push(key);
          }
          return result;
        };
        return c.json(await (transaction ? transaction(save) : save()));
      });
    } catch {
      return c.json({ error: 'write_failed' }, 500);
    }
  });

  return routes;
}
