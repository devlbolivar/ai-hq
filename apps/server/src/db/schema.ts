import { sql } from 'drizzle-orm';
import { check, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const brandKitTable = sqliteTable(
  'brand_kit',
  {
    id: integer('id').primaryKey(),
    data: text('data').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [check('brand_kit_singleton', sql`${table.id} = 1`)],
);
