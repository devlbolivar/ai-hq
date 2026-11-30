import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { expect, it } from 'vitest';
import { createContentTaskRepository } from '../src/content/repository';
import { openDatabase } from '../src/db/client';
import { contentTasksTable } from '../src/db/schema';
import { now, taskFixture, taskId } from './contentFixtures';

it('lists in creation order and guards updates and deletions by revision', async ({
  onTestFinished,
}) => {
  const { db, close } = openDatabase(':memory:');
  onTestFinished(close);
  const repo = createContentTaskRepository(db);
  const late = taskFixture(2, '2026-11-30T00:00:00.000Z');
  const early = taskFixture(1);
  expect(await repo.get(early.id)).toEqual({ state: 'missing' });
  expect(await repo.insert(late)).toEqual({ task: late, revision: 1 });
  await repo.insert(early);
  expect(await repo.count()).toBe(2);
  expect(await repo.list()).toEqual({
    state: 'stored',
    tasks: [
      { task: early, revision: 1 },
      { task: late, revision: 1 },
    ],
  });
  expect(await repo.get(early.id)).toEqual({ state: 'stored', task: early, revision: 1 });

  const edited = { ...early, title: 'Nueva' };
  expect(await repo.update(edited, 1)).toEqual({ state: 'stored', task: edited, revision: 2 });
  expect(await repo.update(early, 1)).toEqual({ state: 'stale' });
  expect(await repo.remove(early.id, 1)).toBe('stale');
  expect(await repo.remove(early.id, 2)).toBe('removed');
  expect(await repo.count()).toBe(1);
});

it('replaces rows, bumps retained ids and persists across reopening', async ({
  onTestFinished,
}) => {
  const directory = mkdtempSync(join(tmpdir(), 'ai-hq-tasks-'));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'tasks.sqlite');
  const original = taskFixture(1);
  const newTask = taskFixture(3);
  const replacement = { ...original, title: 'Importada' };
  const first = openDatabase(path);
  try {
    const repo = createContentTaskRepository(first.db);
    await repo.insert(original);
    await repo.update(original, 1);
    await repo.insert(taskFixture(2));
    expect(await first.transaction(() => repo.replaceAll([replacement, newTask]))).toEqual([
      { task: replacement, revision: 3 },
      { task: newTask, revision: 3 },
    ]);
  } finally {
    first.close();
  }
  const second = openDatabase(path);
  onTestFinished(second.close);
  const repo = createContentTaskRepository(second.db);
  expect(await repo.get(taskId(2))).toEqual({ state: 'missing' });
  expect(await repo.get(original.id)).toEqual({ state: 'stored', task: replacement, revision: 3 });
  expect(await second.transaction(() => repo.replaceAll([]))).toEqual([]);
  expect(await repo.count()).toBe(0);
});

it('preserves the highest removed revision across an empty import and a database reopen', async ({
  onTestFinished,
}) => {
  const directory = mkdtempSync(join(tmpdir(), 'ai-hq-task-revisions-'));
  onTestFinished(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, 'tasks.sqlite');
  const task = taskFixture();
  const first = openDatabase(path);

  try {
    const repo = createContentTaskRepository(first.db);
    await repo.insert(task);
    const updated = await repo.update(task, 1);
    expect(updated).toMatchObject({ revision: 2 });
    expect(await first.transaction(() => repo.replaceAll([]))).toEqual([]);
  } finally {
    first.close();
  }

  const second = openDatabase(path);
  onTestFinished(second.close);
  const repo = createContentTaskRepository(second.db);
  const [restored] = await second.transaction(() => repo.replaceAll([task]));
  expect(restored?.revision).toBeGreaterThan(2);
  expect(await repo.remove(task.id, restored!.revision)).toBe('removed');
  expect((await repo.insert(task)).revision).toBeGreaterThan(restored!.revision);
});

it('fails writes atomically when no newer safe revision can be allocated', async ({
  onTestFinished,
}) => {
  const { db, close, transaction } = openDatabase(':memory:');
  onTestFinished(close);
  const repo = createContentTaskRepository(db);
  const task = taskFixture();
  const revision = Number.MAX_SAFE_INTEGER;
  await repo.insert(task);
  await db.update(contentTasksTable).set({ revision });
  await expect(repo.update(task, revision)).rejects.toThrow();
  await expect(transaction(() => repo.replaceAll([task]))).rejects.toThrow();
  expect(await repo.get(task.id)).toEqual({ state: 'stored', task, revision });
  expect(await repo.remove(task.id, revision)).toBe('removed');
  await expect(repo.insert(task)).rejects.toThrow();
  expect(await repo.count()).toBe(0);
});

it.each([
  ['{', 'invalid_json'],
  [JSON.stringify({ ...taskFixture(), tags: null }), 'invalid_shape'],
  [JSON.stringify({ ...taskFixture(), status: 'review' }), 'invalid_task'],
  [JSON.stringify({ ...taskFixture(), title: ' Sin normalizar ' }), 'invalid_task'],
])('reports invalid stored data as %s', async (data, code) => {
  const { db, close } = openDatabase(':memory:');
  try {
    const repo = createContentTaskRepository(db);
    const id = taskId(1);
    await db
      .insert(contentTasksTable)
      .values({ id, data, revision: 1, createdAt: now, updatedAt: now });
    expect(await repo.get(id)).toMatchObject({
      state: 'invalid',
      issues: expect.arrayContaining([expect.objectContaining({ code })]),
    });
    expect(await repo.list()).toMatchObject({
      state: 'invalid',
      issues: expect.arrayContaining([expect.objectContaining({ code })]),
    });
    await db
      .update(contentTasksTable)
      .set({ data: JSON.stringify(taskFixture()), revision: 0 })
      .where(eq(contentTasksTable.id, id));
    expect(await repo.get(id)).toMatchObject({
      state: 'invalid',
      issues: [{ path: ['revision'], code: 'invalid_shape' }],
    });
  } finally {
    close();
  }
});

it('reports metadata mismatches on both direct reads and board lists', async ({
  onTestFinished,
}) => {
  const { db, close } = openDatabase(':memory:');
  onTestFinished(close);
  const repo = createContentTaskRepository(db);
  const task = taskFixture();
  const id = taskId(2);
  const later = '2026-11-30T00:00:00.000Z';
  await repo.insert(task);
  await db.insert(contentTasksTable).values({
    id,
    data: JSON.stringify(task),
    revision: 1,
    createdAt: later,
    updatedAt: later,
  });
  const issues = ['id', 'createdAt', 'updatedAt'].map((field) => ({
    code: 'invalid_task',
    path: [field],
    message: 'El documento no coincide con la fila guardada.',
  }));

  expect(await repo.get(id)).toEqual({ state: 'invalid', issues });
  expect(await repo.list()).toEqual({
    state: 'invalid',
    issues: issues.map((issue) => ({ ...issue, path: ['tasks', 1, ...issue.path] })),
  });
});
