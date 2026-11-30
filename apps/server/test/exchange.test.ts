import {
  TASK_MAX_BYTES,
  VERSION_RESERVE_BYTES,
  taskByteSize,
  BRAND_LIMITS,
  EMPTY_BRAND_KIT,
  LANGUAGES,
  NETWORKS,
  NETWORK_FORMATS,
} from '@ai-hq/domain';
import type { BrandKit, ContentTask } from '@ai-hq/domain';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  aiHqExportSchema,
  IMPORT_MAX_BYTES,
  errorResponseSchema,
  importResponseSchema,
  invalidResponseSchema,
  taskEnvelopeSchema,
} from '@ai-hq/shared';
import { createApp } from '../src/app';
import { createBrandKitRepository } from '../src/brandKit/repository';
import { createProvisionalDraftGenerator } from '../src/content/generator';
import { createContentTaskRepository } from '../src/content/repository';
import { nextId, readyKit, signal, taskFixture } from './contentFixtures';
import { openDatabase } from '../src/db/client';
import { brandKitTable } from '../src/db/schema';

function maximumKit(): BrandKit {
  const sized = (count: number, size: number, prefix: string) =>
    Array.from({ length: count }, (_, index) => (prefix + index).padEnd(size, 'a'));
  const networks = Object.fromEntries(
    NETWORKS.map(({ id, handleMax }) => [
      id,
      {
        active: id === 'instagram',
        handle: '@' + 'a'.repeat(handleMax),
        objective: 'community',
        frequency: BRAND_LIMITS.frequencyMax,
        formats: NETWORK_FORMATS[id],
      },
    ]),
  ) as BrandKit['networks'];
  return {
    niche: 'a'.repeat(BRAND_LIMITS.niche),
    audience: 'a'.repeat(BRAND_LIMITS.audience),
    voice: {
      description: 'a'.repeat(BRAND_LIMITS.voiceDescription),
      doExamples: sized(BRAND_LIMITS.examples, BRAND_LIMITS.example, 'Sí'),
      dontExamples: sized(BRAND_LIMITS.examples, BRAND_LIMITS.example, 'No'),
    },
    pillars: sized(BRAND_LIMITS.pillars, BRAND_LIMITS.pillar, 'Pilar'),
    ctas: sized(BRAND_LIMITS.ctas, BRAND_LIMITS.cta, 'CTA'),
    bannedWords: sized(BRAND_LIMITS.bannedWords, BRAND_LIMITS.bannedWord, 'Prohibida'),
    links: sized(BRAND_LIMITS.links, BRAND_LIMITS.linkUrl, 'https://example.com/').map(
      (url, index) => ({
        url,
        label: String(index).padEnd(BRAND_LIMITS.linkLabel, 'a'),
      }),
    ),
    languages: LANGUAGES.map(({ id }) => id),
    networks,
  };
}

const date = new Date(2026, 10, 28, 23, 59, 0);
const clock = () => date;
const exportedAt = date.toISOString();
const envelope = (brandKit: BrandKit) => ({
  format: 'ai-hq-export',
  version: 1,
  exportedAt,
  sections: { brandKit },
});
let db: ReturnType<typeof openDatabase>['db'];
let repository: ReturnType<typeof createBrandKitRepository>;
let app: ReturnType<typeof createApp>;
let contentTasks: ReturnType<typeof createContentTaskRepository>;
let transaction: ReturnType<typeof openDatabase>['transaction'];

beforeEach(({ onTestFinished }) => {
  const database = openDatabase(':memory:');
  onTestFinished(database.close);
  db = database.db;
  repository = createBrandKitRepository(db);
  transaction = database.transaction;
  contentTasks = createContentTaskRepository(db);
  app = createApp(options());
});

function options() {
  return {
    repository,
    clock,
    contentTasks,
    transaction,
    generator: createProvisionalDraftGenerator(),
    newId: nextId(),
  };
}
const v2 = (sections: unknown) => ({ ...envelope(EMPTY_BRAND_KIT), version: 2, sections });
const exportedKit = (brandKit: BrandKit) => v2({ brandKit, contentTasks: [] });

const getExport = () => app.request('/api/export');
const importFile = (body: string) =>
  app.request('/api/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body,
  });

describe('brand kit exchange', () => {
  it('exports an empty kit if missing and uses the local calendar date in the attachment name', async () => {
    const response = await getExport();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="ai-hq-export-2026-11-28.json"',
    );
    expect(aiHqExportSchema.parse(await response.json())).toEqual(exportedKit(EMPTY_BRAND_KIT));
    expect(await repository.read()).toEqual({ state: 'missing' });
  });

  it('rejects export of an invalid row and reports storage read failures', async () => {
    await db.insert(brandKitTable).values({ id: 1, data: '{', updatedAt: exportedAt });
    const invalid = await getExport();
    expect(invalid.status).toBe(409);
    expect(invalidResponseSchema.parse(await invalid.json())).toEqual({
      error: 'invalid_brand_kit',
      issues: [{ code: 'invalid_json', path: [], message: expect.any(String) }],
    });

    const failed = createApp({
      repository: {
        ...repository,
        read: vi.fn().mockRejectedValue(new Error('/private/db.sqlite')),
      },
      clock,
    });
    const response = await failed.request('/api/export');
    expect(response.status).toBe(500);
    expect(errorResponseSchema.parse(await response.json())).toEqual({ error: 'read_failed' });
  });

  it('round trips a maximum kit with values in inactive profiles and accepts incomplete kits', async () => {
    const kit = maximumKit();
    await repository.save(kit, exportedAt);
    const response = await getExport();
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toBe(
      'attachment; filename="ai-hq-export-2026-11-28.json"',
    );
    const text = await response.text();
    expect(aiHqExportSchema.parse(JSON.parse(text))).toEqual(exportedKit(kit));

    const incomplete = await importFile(JSON.stringify(envelope(EMPTY_BRAND_KIT)));
    expect(incomplete.status).toBe(200);
    expect(
      importResponseSchema.parse(await incomplete.json()).brandKit?.completeness.complete,
    ).toBe(false);
    const restored = await importFile(text);
    expect(restored.status).toBe(200);
    expect(importResponseSchema.parse(await restored.json())).toEqual({
      imported: ['brandKit', 'contentTasks'],
      brandKit: await repository.read(),
      contentTasks: [],
    });
    expect(aiHqExportSchema.parse(await (await getExport()).json())).toEqual(exportedKit(kit));
  });

  it('reports invalid file diagnostics without modifying the stored kit', async () => {
    const valid = envelope(EMPTY_BRAND_KIT);
    const badKit = { ...EMPTY_BRAND_KIT, niche: 'a'.repeat(121), languages: ['ru'] };
    const kits = { brandKit: badKit };
    const cases = [
      { text: 'not JSON', codes: ['invalid_json'] },
      { value: { ...valid, format: 'other' }, codes: ['invalid_format'] },
      { value: { ...valid, version: 3 }, codes: ['unknown_version'] },
      { value: { ...valid, extra: true }, codes: ['unknown_key'] },
      { value: { ...valid, sections: { agents: [] } }, codes: ['unknown_key', 'missing_section'] },
      { value: { ...valid, sections: kits }, codes: ['too_long', 'unknown_language'] },
      {
        value: { ...valid, extra: true, exportedAt: 'ayer', sections: { ...kits, agents: [] } },
        codes: ['unknown_key', 'unknown_key', 'invalid_date', 'too_long', 'unknown_language'],
      },
    ];
    const original = await repository.save({ ...EMPTY_BRAND_KIT, niche: 'Café' }, exportedAt);
    for (const entry of cases) {
      const result = await importFile(entry.text ?? JSON.stringify(entry.value));
      expect(result.status).toBe(400);
      const body = invalidResponseSchema.parse(await result.json());
      expect(body.error).toBe('invalid_export');
      expect(body.issues.map(({ code }) => code)).toEqual(entry.codes);
      expect(await repository.read()).toEqual(original);
    }
  });

  it('enforces the import size before validation and reports a failed write', async () => {
    const tooLarge = await importFile('é'.repeat(IMPORT_MAX_BYTES / 2 + 1));
    expect(tooLarge.status).toBe(413);
    expect(errorResponseSchema.parse(await tooLarge.json())).toEqual({
      error: 'payload_too_large',
    });
    const original = await repository.save({ ...EMPTY_BRAND_KIT, niche: 'Café' }, exportedAt);
    const save = vi.fn().mockRejectedValue(new Error('/private/db.sqlite'));
    const failed = createApp({ repository: { ...repository, save }, clock });
    const text = JSON.stringify(envelope(EMPTY_BRAND_KIT));
    const response = await failed.request('/api/import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: text.padEnd(IMPORT_MAX_BYTES, ' '),
    });
    expect(response.status).toBe(500);
    expect(errorResponseSchema.parse(await response.json())).toEqual({ error: 'write_failed' });
    expect(save).toHaveBeenCalledOnce();
    expect(await repository.read()).toEqual(original);
  });
});

function putKit(application = app) {
  return application.request('/api/brand-kit', {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...readyKit, niche: 'Actualización durante el import' }),
  });
}

async function sendImport(application: typeof app, sections: unknown) {
  return application.request('/api/import', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(v2(sections)),
  });
}

it('exports both sections, preserves v1 tasks, and imports drafting tasks as blocked', async () => {
  const task = taskFixture();
  await repository.save(readyKit, exportedAt);
  await contentTasks.insert(task);
  const assigned = await app.request('/api/tasks/' + task.id + '/assign', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ agentId: 'copywriter', expectedRevision: 1 }),
  });
  expect(assigned.status).toBe(200);
  const current = await contentTasks.get(task.id);
  if (current.state !== 'stored') throw new Error('Expected a stored task');
  const file = aiHqExportSchema.parse(await (await getExport()).json());
  expect(file).toEqual(v2({ brandKit: readyKit, contentTasks: [{ task: current.task }] }));

  const legacy = await importFile(JSON.stringify(envelope(EMPTY_BRAND_KIT)));
  expect(legacy.status).toBe(200);
  expect(importResponseSchema.parse(await legacy.json())).toMatchObject({
    imported: ['brandKit'],
    brandKit: { brandKit: EMPTY_BRAND_KIT },
  });
  expect(await contentTasks.get(task.id)).toEqual(current);

  const other = taskFixture(2);
  const result = await sendImport(app, { contentTasks: [{ task: current.task }, { task: other }] });
  expect(result.status).toBe(200);
  const imported = importResponseSchema.parse(await result.json());
  const blocked = {
    ...current.task,
    blocked: { reason: 'imported' as const, missing: [], at: exportedAt },
  };
  expect(imported).toEqual({
    imported: ['contentTasks'],
    contentTasks: [
      { task: blocked, revision: 3 },
      { task: other, revision: 3 },
    ],
  });
  expect(taskByteSize(blocked)).toBeLessThanOrEqual(TASK_MAX_BYTES);
  expect(await repository.read()).toMatchObject({ brandKit: EMPTY_BRAND_KIT });
  expect(aiHqExportSchema.parse(await (await getExport()).json())).toEqual(
    v2({ brandKit: EMPTY_BRAND_KIT, contentTasks: [{ task: blocked }, { task: other }] }),
  );

  const stale = await app.request('/api/tasks/' + task.id + '/retry', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ expectedRevision: 2 }),
  });
  expect(stale.status).toBe(409);
  expect(await stale.json()).toMatchObject({ error: 'stale_revision', current: { revision: 3 } });
});

it.each([
  ['review', 6_191],
  ['drafting', VERSION_RESERVE_BYTES],
] as const)(
  'imports %s tasks exactly at their reserve and rejects one byte more',
  async (status, reserve) => {
    const withViolationMessage = (message: string): ContentTask => ({
      ...taskFixture(),
      status,
      assigneeId: 'copywriter',
      history: [
        { from: null, to: 'brief', at: exportedAt },
        { from: 'brief', to: 'drafting', at: exportedAt },
        { from: 'drafting', to: 'review', at: exportedAt },
        ...(status === 'drafting'
          ? [{ from: 'review', to: 'drafting', at: exportedAt } as const]
          : []),
      ],
      outputs: [
        {
          version: 1,
          agentId: 'copywriter',
          source: 'simulated',
          basedOn: null,
          notes: [],
          createdAt: exportedAt,
          content: { kind: 'text', text: 'Borrador', aspectRatio: null, hashtags: [] },
          violations: [{ rule: 'text_length', field: 'text', actual: 90, limit: 50, message }],
        },
      ],
    });
    const room = TASK_MAX_BYTES - reserve - taskByteSize(withViolationMessage(''));
    const message = 'a'.repeat(room);
    const task = withViolationMessage(message);
    expect(taskByteSize(task)).toBe(TASK_MAX_BYTES - reserve);
    const fitting = await sendImport(app, { contentTasks: [{ task }], brandKit: readyKit });
    expect(fitting.status).toBe(200);
    const before = await contentTasks.get(task.id);
    expect(before.state).toBe('stored');

    const oversized = await sendImport(app, {
      contentTasks: [{ task: withViolationMessage(message + 'a') }],
    });
    expect(oversized.status).toBe(400);
    expect(await oversized.json()).toMatchObject({
      error: 'invalid_export',
      issues: [{ path: ['sections', 'contentTasks', 0, 'task'], code: 'task_too_large' }],
    });
    expect(await contentTasks.get(task.id)).toEqual(before);

    if (status === 'drafting' && before.state === 'stored') {
      expect(before.task.blocked?.reason).toBe('imported');
      const restored = await sendImport(app, { contentTasks: [{ task: before.task }] });
      expect(restored.status).toBe(200);
      const current = importResponseSchema.parse(await restored.json()).contentTasks![0]!;
      const command = (path: string, expectedRevision: number) =>
        app.request('/api/tasks/' + task.id + '/' + path, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ expectedRevision }),
        });
      const retry = await command('retry', current.revision);
      expect(retry.status).toBe(200);
      const { revision } = taskEnvelopeSchema.parse(await retry.json());
      const produced = await command('produce', revision);
      expect(produced.status).toBe(200);
      expect(taskEnvelopeSchema.parse(await produced.json()).task.status).toBe('review');
    }
  },
);

it('rejects a stale tab write after two imports remove and restore its task', async () => {
  const task = taskFixture();
  const original = await contentTasks.insert(task);
  expect((await sendImport(app, { contentTasks: [] })).status).toBe(200);
  expect(await contentTasks.get(task.id)).toEqual({ state: 'missing' });

  const restored = await sendImport(app, { contentTasks: [{ task }] });
  expect(restored.status).toBe(200);
  const current = importResponseSchema.parse(await restored.json()).contentTasks?.[0];
  expect(current?.revision).toBeGreaterThan(original.revision);

  const stale = await app.request('/api/tasks/' + task.id, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ title: 'Stale edit', expectedRevision: original.revision }),
  });
  expect(stale.status).toBe(409);
  expect(await stale.json()).toEqual({ error: 'stale_revision', current });
});

it('imports both sections atomically and returns them in file order', async () => {
  const task = taskFixture();
  const result = await sendImport(app, { contentTasks: [{ task }], brandKit: readyKit });
  expect(result.status).toBe(200);
  expect(importResponseSchema.parse(await result.json())).toEqual({
    imported: ['contentTasks', 'brandKit'],
    brandKit: await repository.read(),
    contentTasks: [{ task, revision: 1 }],
  });
});

it('rejects task imports when a transaction is unavailable before saving either section', async () => {
  const original = await repository.save(EMPTY_BRAND_KIT, exportedAt);
  const task = taskFixture();
  await contentTasks.insert(task);
  const withoutTransaction = createApp({ ...options(), transaction: undefined });

  const result = await sendImport(withoutTransaction, { brandKit: readyKit, contentTasks: [] });
  expect(result.status).toBe(500);
  expect(await result.json()).toEqual({ error: 'write_failed' });
  expect(await repository.read()).toEqual(original);
  expect(await contentTasks.list()).toEqual({ state: 'stored', tasks: [{ task, revision: 1 }] });
});

it('reports invalid stored tasks when exporting', async () => {
  await db.run("INSERT INTO content_tasks VALUES ('bad', '{', 1, 'a', 'b')");
  const result = await getExport();
  expect(result.status).toBe(409);
  expect(await result.json()).toMatchObject({
    error: 'invalid_tasks',
    issues: [{ code: 'invalid_json' }],
  });
});

it('rolls back both sections after an asynchronous failure and queues a concurrent brand-kit write', async () => {
  const original = await repository.save(EMPTY_BRAND_KIT, exportedAt);
  const task = taskFixture();
  await contentTasks.insert(task);

  const writeStarted = signal();
  const writer = signal();
  const save = vi.fn(repository.save);
  const failing = createApp({
    ...options(),
    repository: { ...repository, save },
    contentTasks: {
      ...contentTasks,
      replaceAll: async (tasks) => {
        await contentTasks.replaceAll(tasks);
        writeStarted.resolve();
        await writer.promise;
        throw new Error('Async failure after replacing tasks');
      },
    },
  });
  const importing = sendImport(failing, {
    brandKit: readyKit,
    contentTasks: [{ task: taskFixture(9) }],
  });
  const started = await Promise.race([
    writeStarted.promise.then(() => 'started'),
    importing.then(() => 'ended'),
  ]);
  expect(started).toBe('started');
  const updating = putKit(failing);
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(save).toHaveBeenCalledOnce();
  writer.resolve();
  const failed = await importing;
  expect(failed.status).toBe(500);
  expect(await failed.json()).toEqual({ error: 'write_failed' });
  expect((await updating).status).toBe(200);
  expect(save).toHaveBeenCalledTimes(2);
  expect(await contentTasks.list()).toEqual({ state: 'stored', tasks: [{ task, revision: 1 }] });
  expect(await repository.read()).toMatchObject({
    brandKit: { niche: 'Actualización durante el import' },
  });

  const before = await repository.save(EMPTY_BRAND_KIT, exportedAt);
  expect(before).toEqual(original);
  const secondFailure = createApp({
    ...options(),
    contentTasks: {
      ...contentTasks,
      replaceAll: vi.fn().mockRejectedValue(new Error('replace failed')),
    },
  });
  expect((await sendImport(secondFailure, { brandKit: readyKit, contentTasks: [] })).status).toBe(
    500,
  );
  expect(await repository.read()).toEqual(before);
});
