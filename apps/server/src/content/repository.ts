import type { ContentTask } from '@ai-hq/domain';
import { parseStoredTask } from '@ai-hq/shared';
import type { Issue } from '@ai-hq/shared';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { SQLWrapper } from 'drizzle-orm';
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

// An exhausted counter yields NULL, which the revision column rejects atomically.
const nextRevision = (revision: SQLWrapper) =>
  sql<number>`CASE WHEN ${revision} < ${Number.MAX_SAFE_INTEGER} THEN ${revision} + 1 END`;
const nextIncarnation = nextRevision(sql`(SELECT revision FROM content_task_revision_floor)`);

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
      const row = await db
        .insert(contentTasksTable)
        .values({ ...entry(task, 1), revision: nextIncarnation })
        .returning({ revision: contentTasksTable.revision })
        .get();
      return { task, revision: row.revision };
    },
    async update(task, expectedRevision) {
      const rows = await db
        .update(contentTasksTable)
        .set({
          ...entry(task, expectedRevision),
          revision: nextRevision(contentTasksTable.revision),
        })
        .where(atRevision(task.id, expectedRevision))
        .returning({ revision: contentTasksTable.revision })
        .all();
      const row = rows[0];
      return row ? { state: 'stored', task, revision: row.revision } : { state: 'stale' };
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
      // The deletion trigger folds current revisions into the historical floor in this transaction.
      await db.delete(contentTasksTable).run();
      if (!tasks.length) return [];

      const [revision] = await db.get<[number | null]>(sql`SELECT ${nextIncarnation}`);
      if (revision === null) throw new Error('No newer task revision is available');
      const records = tasks.map((task) => ({ task, revision }));
      await db
        .insert(contentTasksTable)
        .values(records.map(({ task }) => entry(task, revision)))
        .run();
      return records;
    },
    count: () => db.$count(contentTasksTable),
  };
}
