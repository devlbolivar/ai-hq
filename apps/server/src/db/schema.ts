import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const brandKitTable = sqliteTable(
  'brand_kit',
  {
    id: integer('id').primaryKey(),
    data: text('data').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [check('brand_kit_singleton', sql`${table.id} = 1`)],
);

export const contentTasksTable = sqliteTable(
  'content_tasks',
  {
    id: text('id').primaryKey(),
    data: text('data').notNull(),
    revision: integer('revision').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('content_tasks_created_at').on(table.createdAt)],
);
