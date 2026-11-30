import { EMPTY_BRAND_KIT, marketingTeam } from '@ai-hq/domain';
import type { DraftRequest } from '@ai-hq/domain';
import { expect, it, vi } from 'vitest';
import { createBrandKitRepository } from '../src/brandKit/repository';
import { createProvisionalDraftGenerator } from '../src/content/generator';
import { createContentTaskRepository } from '../src/content/repository';
import { createContentService } from '../src/content/service';
import { openDatabase } from '../src/db/client';
import { clock, input, nextId, now, readyKit, taskFixture, taskId } from './contentFixtures';

function setup() {
  const database = openDatabase(':memory:');
  const repository = createContentTaskRepository(database.db);
  const kit = createBrandKitRepository(database.db);
  const brandKit = { ...kit, read: vi.fn(kit.read) };
  const generator = { generate: vi.fn(createProvisionalDraftGenerator().generate) };
  const service = createContentService({ repository, brandKit, generator, clock, newId: nextId() });
  return { ...database, brandKit, generator, repository, service };
}

it('validates before allocating ids and uses current and previous kit pillars', async ({
  onTestFinished,
}) => {
  const { service, brandKit, close } = setup();
  onTestFinished(close);
  expect(await service.create({ ...input, title: 3 })).toMatchObject({
    status: 400,
    body: { error: 'invalid_task' },
  });
  expect(brandKit.read).not.toHaveBeenCalled();
  expect(await service.create(input)).toMatchObject({
    status: 400,
    body: { error: 'invalid_task', issues: [{ code: 'unknown_pillar' }] },
  });
  await brandKit.save(readyKit, now);
  expect(await service.create(input)).toMatchObject({
    status: 201,
    body: { task: { id: taskId(1), status: 'brief' } },
  });
  await brandKit.save(EMPTY_BRAND_KIT, now);
  expect(await service.patch(taskId(1), { expectedRevision: 1, priority: ' high ' })).toMatchObject(
    {
      status: 200,
      body: { task: { priority: 'high', pillar: 'Guías' }, revision: 2 },
    },
  );
  expect(await service.patch(taskId(1), { expectedRevision: 2, platform: 'tiktok' })).toMatchObject(
    {
      status: 400,
      body: { issues: [{ path: ['format'], code: 'format_not_in_network' }] },
    },
  );
});

it('reads the row and checks its revision before consulting the gate or generating', async ({
  onTestFinished,
}) => {
  const { brandKit, close, generator, repository, service } = setup();
  onTestFinished(close);
  expect(await service.command(taskId(1), 1, { type: 'produce' })).toMatchObject({ status: 404 });
  await repository.insert(taskFixture());
  expect(await service.command(taskId(1), 2, { type: 'produce' })).toMatchObject({
    status: 409,
    body: { error: 'stale_revision' },
  });
  expect(brandKit.read).not.toHaveBeenCalled();
  expect(await service.command(taskId(1), 1, { type: 'produce' })).toMatchObject({
    status: 409,
    body: { code: 'invalid_transition' },
  });
  expect(brandKit.read).toHaveBeenCalledOnce();
  expect(generator.generate).not.toHaveBeenCalled();
});

it('uses the task network for the gate, and refreshes a block on retry', async ({
  onTestFinished,
}) => {
  const { brandKit, close, generator, repository, service } = setup();
  onTestFinished(close);
  const id = taskId(1);
  await repository.insert(taskFixture());
  expect(await service.command(id, 1, { type: 'assign', agentId: 'copywriter' })).toMatchObject({
    status: 409,
    body: { error: 'generation_blocked', reason: 'brand_kit_missing', missing: expect.any(Array) },
  });
  await brandKit.save(readyKit, now);
  expect(await service.command(id, 1, { type: 'assign', agentId: 'copywriter' })).toMatchObject({
    status: 200,
  });
  await brandKit.save({ ...readyKit, networks: EMPTY_BRAND_KIT.networks }, now);
  expect(await service.command(id, 2, { type: 'produce' })).toMatchObject({
    status: 200,
    body: {
      task: { blocked: { reason: 'network_unavailable', at: now }, outputs: [] },
      revision: 3,
    },
  });
  expect(generator.generate).not.toHaveBeenCalled();
  await brandKit.save(EMPTY_BRAND_KIT, now);
  expect(await service.command(id, 3, { type: 'retry' })).toMatchObject({
    status: 200,
    body: {
      task: { blocked: { reason: 'brand_incomplete', missing: expect.arrayContaining(['Nicho']) } },
      revision: 4,
    },
  });
  await brandKit.save(readyKit, now);
  expect(await service.command(id, 4, { type: 'retry' })).toMatchObject({
    status: 200,
    body: { task: { blocked: null } },
  });
});

it('serializes assign and produce and checks busy agents across all tasks', async ({
  onTestFinished,
}) => {
  const { brandKit, close, generator, repository, service } = setup();
  onTestFinished(close);
  await brandKit.save(readyKit, now);
  await repository.insert(taskFixture());
  await repository.insert(taskFixture(2));
  const command = { type: 'assign', agentId: 'copywriter' } as const;
  const id = taskId(1);
  const other = taskId(2);
  const assignments = await Promise.all([
    service.command(id, 1, command),
    service.command(other, 1, command),
  ]);
  expect(assignments).toMatchObject([
    { status: 200 },
    { status: 409, body: { code: 'agent_busy' } },
  ]);
  const produce = { type: 'produce' } as const;
  const outputs = await Promise.all([
    service.command(id, 2, produce),
    service.command(id, 2, produce),
  ]);
  expect(outputs).toMatchObject([
    { status: 200, body: { task: { status: 'review', outputs: [{ version: 1 }] } } },
    { status: 409, body: { error: 'stale_revision', current: { revision: 3 } } },
  ]);
  expect(generator.generate).toHaveBeenCalledOnce();
  await service.command(other, 1, command);
  expect(
    await service.command(id, 3, { type: 'request_changes', feedback: 'Otro enfoque' }),
  ).toMatchObject({
    status: 409,
    body: { code: 'agent_busy' },
  });
});

it('passes previous versions, cumulative feedback and the current handoff to the generator', async ({
  onTestFinished,
}) => {
  const { brandKit, close, generator, repository, service } = setup();
  onTestFinished(close);
  await brandKit.save(readyKit, now);
  const task = taskFixture(100);
  await repository.insert(task);
  const { id } = task;
  const run = async (revision: number, command: Parameters<typeof service.command>[2]) => {
    const result = await service.command(id, revision, command);
    expect(result.status, JSON.stringify(result.body)).toBe(200);
  };
  await run(1, { type: 'assign', agentId: 'copywriter' });
  await run(2, { type: 'produce' });
  await run(3, { type: 'request_changes', feedback: 'Primero' });
  await run(4, { type: 'produce' });
  await run(5, { type: 'request_changes', feedback: 'Segundo' });
  await run(6, { type: 'produce' });
  const review = await repository.get(id);
  if (review.state !== 'stored') throw new Error('Missing review');
  await run(7, { type: 'handoff', toAgentId: 'designer', note: '' });
  await run(8, { type: 'produce' });

  const designer = marketingTeam.find(({ id }) => id === 'designer')!;
  const copywriter = marketingTeam.find(({ id }) => id === 'copywriter')!;
  const expected: DraftRequest = {
    task: {
      title: input.title,
      brief: input.brief,
      pillar: input.pillar,
      platform: input.platform,
      format: input.format,
    },
    agent: { id: designer.id, name: designer.name, role: designer.role },
    previous: review.task.outputs[2]!.content,
    feedback: ['Primero', 'Segundo'],
    handoff: { fromVersion: 3, fromAgentName: copywriter.name, note: '' },
  };
  expect(generator.generate).toHaveBeenNthCalledWith(4, expected);
  expect(generator.generate).toHaveBeenNthCalledWith(3, expect.objectContaining({ handoff: null }));
  const reads = brandKit.read.mock.calls.length;
  await run(9, { type: 'approve', confirmViolations: true });
  await run(10, { type: 'schedule', date: '2026-11-28', time: null });
  await run(11, { type: 'unschedule' });
  await run(12, { type: 'publish', url: null });
  expect(brandKit.read).toHaveBeenCalledTimes(reads);
});

it('does not persist malformed output or generator failures', async ({ onTestFinished }) => {
  const { brandKit, close, generator, repository, service } = setup();
  onTestFinished(close);
  await brandKit.save(readyKit, now);
  const { id } = taskFixture();
  await repository.insert(taskFixture());
  await service.command(id, 1, { type: 'assign', agentId: 'copywriter' });
  const previous = await repository.get(id);
  generator.generate
    .mockResolvedValueOnce({
      content: { kind: 'text', text: 'Texto', hashtags: [], aspectRatio: null },
      notes: 'Invalid notes shape',
    } as unknown as Awaited<ReturnType<typeof generator.generate>>)
    .mockResolvedValueOnce({
      content: { kind: 'thread', posts: ['wrong kind'], hashtags: [] },
      notes: [],
    })
    .mockResolvedValueOnce({
      content: { kind: 'text', text: 'Texto', hashtags: [], aspectRatio: null },
      notes: [''],
    })
    .mockRejectedValueOnce(new Error('failed'));
  for (let i = 0; i < 4; i++) {
    expect(await service.command(id, 2, { type: 'produce' })).toEqual({
      status: 500,
      body: { error: 'generation_failed' },
    });
    expect(await repository.get(id)).toEqual(previous);
  }
});

it('returns the latest revision if an update loses the race after reading', async ({
  onTestFinished,
}) => {
  const { brandKit, close, generator, repository } = setup();
  onTestFinished(close);
  const task = taskFixture();
  await repository.insert(task);
  const concurrent = { ...task, title: 'Edición concurrente' };
  const service = createContentService({
    repository: {
      ...repository,
      async update(edited, revision) {
        await repository.update(concurrent, revision);
        return repository.update(edited, revision);
      },
    },
    brandKit,
    generator,
    clock,
    newId: nextId(),
  });

  expect(await service.patch(task.id, { title: 'Edición local', expectedRevision: 1 })).toEqual({
    status: 409,
    body: { error: 'stale_revision', current: { task: concurrent, revision: 2 } },
  });
  expect(await repository.get(task.id)).toEqual({
    state: 'stored',
    task: concurrent,
    revision: 2,
  });
});

it('returns not found if a task disappears between the read and delete', async ({
  onTestFinished,
}) => {
  const { brandKit, close, generator, repository } = setup();
  onTestFinished(close);
  const task = taskFixture();
  await repository.insert(task);
  const service = createContentService({
    repository: {
      ...repository,
      async remove(id, revision) {
        await repository.remove(id, revision);
        return repository.remove(id, revision);
      },
    },
    brandKit,
    generator,
    clock,
    newId: nextId(),
  });

  expect(await service.remove(task.id, 1)).toEqual({
    status: 404,
    body: { error: 'not_found' },
  });
});

it('caps creation at 200 tasks', async ({ onTestFinished }) => {
  const { brandKit, close, repository, service, transaction } = setup();
  onTestFinished(close);
  await brandKit.save(readyKit, now);
  await transaction(() =>
    repository.replaceAll(Array.from({ length: 200 }, (_, i) => taskFixture(i + 10))),
  );
  expect(await service.create(input)).toMatchObject({ status: 409, body: { error: 'task_limit' } });
});
