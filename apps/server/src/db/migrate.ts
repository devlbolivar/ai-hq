import type { DatabaseSync } from 'node:sqlite';

export function migrate(sqlite: DatabaseSync): void {
  const version = sqlite.prepare('PRAGMA user_version').get()?.user_version;
  if (version === 3) return;
  if (version !== 0 && version !== 1 && version !== 2)
    throw new Error('Versión de la base de datos incompatible: ' + String(version));

  if (version === 0) {
    sqlite.exec(`
      BEGIN;
      CREATE TABLE IF NOT EXISTS brand_kit (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        data TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      PRAGMA user_version = 1;
      COMMIT;
    `);
  }
  if (version !== 2) {
    sqlite.exec(`
      BEGIN;
      CREATE TABLE content_tasks (
        id TEXT PRIMARY KEY,
        data TEXT NOT NULL,
        revision INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX content_tasks_created_at ON content_tasks (created_at);
      PRAGMA user_version = 2;
      COMMIT;
    `);
  }
  sqlite.exec(`
    BEGIN IMMEDIATE;
    CREATE TABLE content_task_revision_floor (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      revision INTEGER NOT NULL
    );
    INSERT INTO content_task_revision_floor VALUES (1, 0);
    CREATE TRIGGER remember_removed_task_revision AFTER DELETE ON content_tasks
    BEGIN
      UPDATE content_task_revision_floor SET revision = OLD.revision WHERE revision < OLD.revision;
    END;
    PRAGMA user_version = 3;
    COMMIT;
  `);
}
