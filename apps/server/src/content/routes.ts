import { Hono } from 'hono';
import type { Context, MiddlewareHandler } from 'hono';
import {
  deleteTaskQuerySchema,
  publishRequestShapeSchema,
  shapeIssues,
  taskCommandSchemas,
  taskPatchShapeSchema,
} from '@ai-hq/shared';
import type { Issue } from '@ai-hq/shared';
import type { ContentCommand, createContentService } from './service';

type Result<Body> =
  { success: true; data: Body } | { success: false; error: Parameters<typeof shapeIssues>[0] };
type RequestSchema<Body> = { safeParse(input: unknown): Result<Body> };

async function readJson(
  c: Context,
): Promise<{ ok: true; input: unknown } | { ok: false; issues: Issue[] }> {
  try {
    const input: unknown = await c.req.json();
    return { ok: true, input };
  } catch {
    return {
      ok: false,
      issues: [{ code: 'invalid_json', path: [], message: 'El cuerpo no contiene JSON válido.' }],
    };
  }
}

export function contentRoutes(
  service: ReturnType<typeof createContentService>,
  ...write: [MiddlewareHandler, MiddlewareHandler]
) {
  const routes = new Hono();
  routes.onError((_error, c) => c.json({ error: 'write_failed' }, 500));

  routes.get('/tasks', async (c) => {
    try {
      const { body, status } = await service.list();
      return c.json(body, status);
    } catch {
      return c.json({ error: 'read_failed' }, 500);
    }
  });

  routes.post('/tasks', ...write, async (c) => {
    const json = await readJson(c);
    if (!json.ok) return c.json({ error: 'invalid_request', issues: json.issues }, 400);
    const { body, status } = await service.create(json.input);
    return c.json(body, status);
  });

  routes.patch('/tasks/:id', ...write, async (c) => {
    const json = await readJson(c);
    if (!json.ok) return c.json({ error: 'invalid_request', issues: json.issues }, 400);
    const patch = taskPatchShapeSchema.safeParse(json.input);
    if (!patch.success)
      return c.json({ error: 'invalid_task', issues: shapeIssues(patch.error) }, 400);
    const { body, status } = await service.patch(c.req.param('id'), patch.data);
    return c.json(body, status);
  });

  routes.delete('/tasks/:id', ...write, async (c) => {
    const query = Object.fromEntries(
      Object.entries(c.req.queries()).map(([key, values]) => [
        key,
        values.length === 1 ? values[0] : values,
      ]),
    );
    const parsed = deleteTaskQuerySchema.safeParse(query);
    if (!parsed.success)
      return c.json({ error: 'invalid_request', issues: shapeIssues(parsed.error) }, 400);
    const { body, status } = await service.remove(c.req.param('id'), parsed.data.expectedRevision);
    return status === 204 ? c.body(null, 204) : c.json(body, status);
  });

  function command<Body extends { expectedRevision: number }>(
    path: keyof typeof taskCommandSchemas,
    schema: RequestSchema<Body>,
    toCommand: (body: Omit<Body, 'expectedRevision'>) => ContentCommand,
  ) {
    routes.post(`/tasks/:id/${path}`, ...write, async (c) => {
      const json = await readJson(c);
      if (!json.ok) return c.json({ error: 'invalid_request', issues: json.issues }, 400);
      const parsed = schema.safeParse(json.input);
      if (!parsed.success)
        return c.json({ error: 'invalid_request', issues: shapeIssues(parsed.error) }, 400);
      const { expectedRevision, ...fields } = parsed.data;
      const { body, status } = await service.command(
        c.req.param('id'),
        expectedRevision,
        toCommand(fields),
      );
      return c.json(body, status);
    });
  }

  command('assign', taskCommandSchemas.assign, (fields) => ({ type: 'assign', ...fields }));
  command('produce', taskCommandSchemas.produce, () => ({ type: 'produce' }));
  command('retry', taskCommandSchemas.retry, () => ({ type: 'retry' }));
  command('approve', taskCommandSchemas.approve, (fields) => ({ type: 'approve', ...fields }));
  command('request-changes', taskCommandSchemas['request-changes'], (fields) => ({
    type: 'request_changes',
    ...fields,
  }));
  command('handoff', taskCommandSchemas.handoff, (fields) => ({ type: 'handoff', ...fields }));
  command('reject', taskCommandSchemas.reject, (fields) => ({ type: 'reject', ...fields }));
  command('schedule', taskCommandSchemas.schedule, (fields) => ({ type: 'schedule', ...fields }));
  command('unschedule', taskCommandSchemas.unschedule, () => ({ type: 'unschedule' }));
  // The command validates the link after checking the task revision and status.
  command('publish', publishRequestShapeSchema, (fields) => ({ type: 'publish', ...fields }));

  return routes;
}
