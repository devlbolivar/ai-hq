import type { ContentTask } from '@ai-hq/domain';
import { parseStoredTask } from '@ai-hq/shared';
import type { Issue } from '@ai-hq/shared';
import { and, asc, eq } from 'drizzle-orm';
import type { SqliteRemoteDatabase } from 'drizzle-orm/sqlite-proxy';
import { contentTasksTable } from '../db/schema';

export interface TaskRecord {
  task: ContentTask;
  revision: number;
}

type StoredTask = { state: 'stored' } & TaskRecord;
type InvalidTasks = { state: 'invalid'; issues: Issue[] };
type ReadTask = StoredTask | InvalidTasks | { state: 'missing' };
type ReadTasks = { state: 'stored'; tasks: TaskRecord[] } | InvalidTasks;

export interface ContentTaskRepository {
  list(): Promise<ReadTasks>;
  get(id: string): Promise<ReadTask>;
  insert(task: ContentTask): Promise<TaskRecord>;
  update(task: ContentTask, expectedRevision: number): Promise<StoredTask | { state: 'stale' }>;
  remove(id: string, expectedRevision: number): Promise<'removed' | 'stale'>;
  /** The caller runs replacement inside the same transaction as any other imported section. */
  replaceAll(tasks: readonly ContentTask[]): Promise<TaskRecord[]>;
  count(): Promise<number>;
}

function entry(task: ContentTask, revision: number): typeof contentTasksTable.$inferInsert {
  return {
    id: task.id,
    data: JSON.stringify(task),
    revision,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  };
}

function decode(row: typeof contentTasksTable.$inferSelect): StoredTask | InvalidTasks {
  let raw: unknown;
  try {
    raw = JSON.parse(row.data);
  } catch {
    return {
      state: 'invalid',
      issues: [
        { path: [], code: 'invalid_json', message: 'La tarea guardada no contiene JSON válido.' },
      ],
    };
  }
  const parsed = parseStoredTask(raw);
  if (!parsed.ok) return { state: 'invalid', issues: parsed.issues };

  const issues: Issue[] = [];
  if (!Number.isSafeInteger(row.revision) || row.revision < 1)
    issues.push({
      path: ['revision'],
      code: 'invalid_shape',
      message: 'La revisión guardada no es válida.',
    });
  for (const field of ['id', 'createdAt', 'updatedAt'] as const) {
    if (row[field] !== parsed.task[field])
      issues.push({
        path: [field],
        code: 'invalid_task',
        message: 'El documento no coincide con la fila guardada.',
      });
  }
  return issues.length
    ? { state: 'invalid', issues }
    : { state: 'stored', task: parsed.task, revision: row.revision };
}

export function createContentTaskRepository(db: SqliteRemoteDatabase): ContentTaskRepository {
  const atRevision = (id: string, revision: number) =>
    and(eq(contentTasksTable.id, id), eq(contentTasksTable.revision, revision));

  return {
    async list() {
      const rows = await db
        .select()
        .from(contentTasksTable)
        .orderBy(asc(contentTasksTable.createdAt))
        .all();
      const tasks: TaskRecord[] = [];
      const issues: Issue[] = [];
      for (const [index, row] of rows.entries()) {
        const result = decode(row);
        if (result.state === 'stored') tasks.push({ task: result.task, revision: result.revision });
        else
          for (const issue of result.issues)
            issues.push({ ...issue, path: ['tasks', index, ...issue.path] });
      }
      return issues.length ? { state: 'invalid', issues } : { state: 'stored', tasks };
    },
    async get(id) {
      const row = await db
        .select()
        .from(contentTasksTable)
        .where(eq(contentTasksTable.id, id))
        .get();
      return row ? decode(row) : { state: 'missing' };
    },
    async insert(task) {
      await db.insert(contentTasksTable).values(entry(task, 1)).run();
      return { task, revision: 1 };
    },
    async update(task, expectedRevision) {
      const revision = expectedRevision + 1;
      const rows = await db
        .update(contentTasksTable)
        .set(entry(task, revision))
        .where(atRevision(task.id, expectedRevision))
        .returning({ id: contentTasksTable.id })
        .all();
      return rows.length ? { state: 'stored', task, revision } : { state: 'stale' };
    },
    async remove(id, expectedRevision) {
      const rows = await db
        .delete(contentTasksTable)
        .where(atRevision(id, expectedRevision))
        .returning({ id: contentTasksTable.id })
        .all();
      return rows.length ? 'removed' : 'stale';
    },
    async replaceAll(tasks) {
      const rows = await db
        .select({ id: contentTasksTable.id, revision: contentTasksTable.revision })
        .from(contentTasksTable)
        .all();
      const revisions = new Map(rows.map(({ id, revision }) => [id, revision]));
      const records = tasks.map((task) => ({ task, revision: (revisions.get(task.id) ?? 0) + 1 }));
      await db.delete(contentTasksTable).run();
      if (records.length)
        await db
          .insert(contentTasksTable)
          .values(records.map(({ task, revision }) => entry(task, revision)))
          .run();
      return records;
    },
    count: () => db.$count(contentTasksTable),
  };
}
