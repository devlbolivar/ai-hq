import { TASK_STATUSES } from '@ai-hq/domain';
import { taskEnvelopeSchema, taskListResponseSchema } from '@ai-hq/shared';
import { expect, it, vi } from 'vitest';
import { createApp } from '../src/app';
import { createBrandKitRepository } from '../src/brandKit/repository';
import { createProvisionalDraftGenerator } from '../src/content/generator';
import { createContentTaskRepository } from '../src/content/repository';
import { openDatabase } from '../src/db/client';
import { contentTasksTable } from '../src/db/schema';
import { clock, input, nextId, now, readyKit, taskId } from './contentFixtures';

async function setup() {
  const { db, close, transaction } = openDatabase(':memory:');
  const repository = createBrandKitRepository(db);
  const contentTasks = createContentTaskRepository(db);
  const generator = { generate: vi.fn(createProvisionalDraftGenerator().generate) };
  await repository.save(readyKit, now);
  const app = createApp({
    repository,
    contentTasks,
    generator,
    clock,
    newId: nextId(),
    transaction,
  });
  const request = (path: string, method = 'GET', body?: unknown) =>
    app.request('/api/tasks' + path, {
      method,
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  async function create(override = {}) {
    const result = await request('', 'POST', { ...input, ...override });
    expect(result.status).toBe(201);
    return taskEnvelopeSchema.parse(await result.json());
  }
  async function step(id: string, endpoint: string, expectedRevision: number, data = {}) {
    const result = await request('/' + id + '/' + endpoint, 'POST', { expectedRevision, ...data });
    expect(result.status, await result.clone().text()).toBe(200);
    return taskEnvelopeSchema.parse(await result.json());
  }
  return { app, close, create, db, request, step, generator };
}

it('lists, creates, validates, edits and deletes tasks with revisions', async ({
  onTestFinished,
}) => {
  const { close, create, request, step } = await setup();
  onTestFinished(close);
  expect(taskListResponseSchema.parse(await (await request('')).json())).toEqual({ tasks: [] });
  const {
    task: { id },
  } = await create({ brief: '', pillar: '' });
  const invalid = await request('', 'POST', { ...input, title: '', priority: 'urgent' });
  expect(invalid.status).toBe(400);
  expect(await invalid.json()).toMatchObject({
    error: 'invalid_task',
    issues: [{ code: 'required' }, { code: 'invalid_priority' }],
  });
  const patch = await request('/' + id, 'PATCH', {
    brief: input.brief,
    pillar: input.pillar,
    expectedRevision: 1,
  });
  expect(patch.status).toBe(200);
  expect(await patch.json()).toMatchObject({ task: { status: 'brief' }, revision: 2 });
  const stale = await request('/' + id + '?expectedRevision=1', 'DELETE');
  expect(stale.status).toBe(409);
  expect(await stale.json()).toMatchObject({ error: 'stale_revision', current: { revision: 2 } });
  for (const query of [
    '',
    '?expectedRevision=1e2',
    '?expectedRevision=2&expectedRevision=2',
    '?expectedRevision=2&extra=1',
  ]) {
    const invalid = await request('/' + id + query, 'DELETE');
    expect(invalid.status).toBe(400);
    expect(await invalid.json()).toMatchObject({
      error: 'invalid_request',
      issues: expect.any(Array),
    });
  }
  await step(id, 'assign', 2, { agentId: 'copywriter' });
  const forbidden = await request('/' + id + '?expectedRevision=3', 'DELETE');
  expect(forbidden.status).toBe(409);
  expect(await forbidden.json()).toMatchObject({
    error: 'transition_rejected',
    code: 'invalid_transition',
  });
  const notEditable = await request('/' + id, 'PATCH', { expectedRevision: 3, title: 'Nuevo' });
  expect(notEditable.status).toBe(409);
  expect(await notEditable.json()).toMatchObject({ code: 'not_editable' });
  await step(id, 'produce', 3);
  const deleted = await request('/' + id + '?expectedRevision=4', 'DELETE');
  expect(deleted.status).toBe(204);
  expect(await deleted.text()).toBe('');
  const lost = await request('/' + id + '/produce', 'POST', { expectedRevision: 4 });
  expect(lost.status).toBe(404);
  expect(await lost.json()).toEqual({ error: 'not_found' });
});

it('exercises the review, handoff, scheduling and publication endpoints', async ({
  onTestFinished,
}) => {
  const { close, create, step } = await setup();
  onTestFinished(close);
  const {
    task: { id },
  } = await create();
  await step(id, 'assign', 1, { agentId: 'copywriter' });
  await step(id, 'produce', 2);
  await step(id, 'request-changes', 3, { feedback: 'Otro enfoque' });
  await step(id, 'produce', 4);
  await step(id, 'handoff', 5, { toAgentId: 'designer', note: '' });
  await step(id, 'produce', 6);
  expect((await step(id, 'approve', 7, { confirmViolations: true })).task.status).toBe('approved');
  expect((await step(id, 'schedule', 8, { date: '2026-11-28', time: '23:59' })).task.status).toBe(
    'scheduled',
  );
  expect((await step(id, 'unschedule', 9)).task.status).toBe('approved');
  expect((await step(id, 'publish', 10, { url: 'https://example.com/post' })).task.status).toBe(
    'published',
  );
  const other = (await create()).task.id;
  await step(other, 'assign', 1, { agentId: 'copywriter' });
  await step(other, 'produce', 2);
  expect((await step(other, 'reject', 3, { reason: '' })).task.status).toBe('rejected');
});

it('checks revision before rejecting a non-canonical publication URL', async ({
  onTestFinished,
}) => {
  const { close, create, request, step } = await setup();
  onTestFinished(close);
  const {
    task: { id },
  } = await create();
  await step(id, 'assign', 1, { agentId: 'copywriter' });
  await step(id, 'produce', 2);
  const { revision } = await step(id, 'approve', 3, { confirmViolations: true });

  const url = 'https://127.1/';
  const stale = await request('/' + id + '/publish', 'POST', {
    url,
    expectedRevision: revision - 1,
  });
  expect(stale.status).toBe(409);
  expect(await stale.json()).toMatchObject({ error: 'stale_revision', current: { revision } });

  const invalid = await request('/' + id + '/publish', 'POST', { url, expectedRevision: revision });
  expect(invalid.status).toBe(409);
  expect(await invalid.json()).toMatchObject({ error: 'transition_rejected', code: 'invalid_url' });

  const valid = 'https://user:pass@example.com./post';
  const published = await step(id, 'publish', revision, { url: valid });
  expect(published.task.published?.url).toBe(valid);
});

it('validates media type, UTF-8 byte limit and strict request bodies before reading a row', async ({
  onTestFinished,
}) => {
  const { app, close, request } = await setup();
  onTestFinished(close);
  for (const [method, path] of [
    ['POST', ''],
    ['PATCH', '/' + taskId(1)],
    ['POST', '/' + taskId(1) + '/produce'],
    ['DELETE', '/' + taskId(1) + '?expectedRevision=1'],
  ]) {
    const response = await app.request('/api/tasks' + path, { method });
    expect(response.status).toBe(415);
    expect(await response.json()).toEqual({ error: 'unsupported_media_type' });
  }
  const large = await request('', 'POST', { ...input, brief: 'ñ'.repeat(131_073) });
  expect(large.status).toBe(413);
  expect(await large.json()).toEqual({ error: 'payload_too_large' });
  const exact = await app.request('/api/tasks', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...input, pillar: '' }).padEnd(262_144, ' '),
  });
  expect(exact.status).toBe(201);
  const malformed = await app.request('/api/tasks/' + taskId(1) + '/produce', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{',
  });
  expect(malformed.status).toBe(400);
  expect(await malformed.json()).toMatchObject({
    error: 'invalid_request',
    issues: [{ code: 'invalid_json' }],
  });
  const command = await request('/' + taskId(999) + '/approve', 'POST', {
    expectedRevision: 1,
    confirmViolations: 1,
  });
  expect(command.status).toBe(400);
  expect(await command.json()).toMatchObject({
    error: 'invalid_request',
    issues: [{ path: ['confirmViolations'] }],
  });
  for (const status of ['approved', 'scheduled', 'published']) {
    expect((await request('', 'POST', { ...input, status })).status).toBe(400);
    expect((await request('/' + taskId(1), 'PATCH', { expectedRevision: 1, status })).status).toBe(
      400,
    );
  }
});

it('reports invalid rows, failed reads and failed generation with the contractual errors', async ({
  onTestFinished,
}) => {
  const { close, create, db, generator, request, step } = await setup();
  onTestFinished(close);
  const {
    task: { id },
  } = await create();
  await step(id, 'assign', 1, { agentId: 'copywriter' });
  generator.generate.mockRejectedValueOnce(new Error('broken'));
  const failed = await request('/' + id + '/produce', 'POST', { expectedRevision: 2 });
  expect(failed.status).toBe(500);
  expect(await failed.json()).toEqual({ error: 'generation_failed' });
  await db
    .insert(contentTasksTable)
    .values({ id: taskId(99), data: '{', revision: 1, createdAt: now, updatedAt: now });
  const invalid = await request('');
  expect(invalid.status).toBe(409);
  expect(await invalid.json()).toMatchObject({
    error: 'invalid_tasks',
    issues: [{ code: 'invalid_json' }],
  });
  await db.delete(contentTasksTable);
  await db.run('DROP TABLE content_tasks');
  const readFailed = await request('');
  expect(readFailed.status).toBe(500);
  expect(await readFailed.json()).toEqual({ error: 'read_failed' });
});

it('rejects every out-of-state command with its domain code', async ({ onTestFinished }) => {
  const { close, create, request, step } = await setup();
  onTestFinished(close);
  const ids = new Map<string, { id: string; revision: number }>();
  for (const status of TASK_STATUSES) {
    const {
      task: { id },
    } = await create(status === 'idea' ? { brief: '', pillar: '' } : {});
    let revision = 1;
    if (status !== 'idea' && status !== 'brief') {
      const agentId = status === 'drafting' ? 'designer' : 'copywriter';
      revision = (await step(id, 'assign', revision, { agentId })).revision;
    }
    if (['review', 'approved', 'scheduled', 'published', 'rejected'].includes(status))
      revision = (await step(id, 'produce', revision)).revision;
    if (['approved', 'scheduled', 'published'].includes(status))
      revision = (await step(id, 'approve', revision, { confirmViolations: true })).revision;
    if (status === 'scheduled')
      revision = (await step(id, 'schedule', revision, { date: '2026-11-28', time: null }))
        .revision;
    if (status === 'published')
      revision = (await step(id, 'publish', revision, { url: null })).revision;
    if (status === 'rejected')
      revision = (await step(id, 'reject', revision, { reason: '' })).revision;
    ids.set(status, { revision, id });
  }

  const commands = [
    ['assign', { agentId: 'copywriter' }, ['brief']],
    ['produce', {}, ['drafting']],
    ['retry', {}, []],
    ['approve', { confirmViolations: true }, ['review']],
    ['request-changes', { feedback: 'Otro enfoque' }, ['review']],
    ['handoff', { toAgentId: 'designer', note: '' }, ['review']],
    ['reject', { reason: '' }, ['review']],
    ['schedule', { date: '2026-11-28', time: null }, ['approved', 'scheduled']],
    ['unschedule', {}, ['scheduled']],
    ['publish', { url: null }, ['approved', 'scheduled']],
  ] as const;
  for (const [status, { id, revision }] of ids) {
    for (const [endpoint, data, allowed] of commands) {
      if (allowed.some((state) => state === status)) continue;
      const result = await request('/' + id + '/' + endpoint, 'POST', {
        ...data,
        expectedRevision: revision,
      });
      const label = status + ' / ' + endpoint;
      expect(result.status, label).toBe(409);
      const code =
        status === 'idea' && endpoint === 'assign'
          ? 'brief_incomplete'
          : status === 'drafting' && endpoint === 'retry'
            ? 'not_blocked'
            : 'invalid_transition';
      expect(await result.json(), label).toEqual({
        error: 'transition_rejected',
        code,
        message: expect.any(String),
      });
    }
  }
});

it('returns block and retry response bodies over HTTP', async ({ onTestFinished }) => {
  const { app, close, create, request, step } = await setup();
  onTestFinished(close);
  const {
    task: { id },
  } = await create();
  await step(id, 'assign', 1, { agentId: 'copywriter' });
  await app.request('/api/brand-kit', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...readyKit, niche: '' }),
  });
  const blocked = await step(id, 'produce', 2);
  expect(blocked.task.blocked?.reason).toBe('brand_incomplete');
  expect((await step(id, 'retry', 3)).task.blocked?.reason).toBe('brand_incomplete');
  const other = (await create()).task.id;
  const result = await request('/' + other + '/assign', 'POST', {
    agentId: 'scriptwriter',
    expectedRevision: 1,
  });
  expect(result.status).toBe(409);
  expect(await result.json()).toEqual({
    error: 'generation_blocked',
    reason: 'brand_incomplete',
    missing: expect.any(Array),
    message: expect.any(String),
  });
});
