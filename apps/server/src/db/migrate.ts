import type { DatabaseSync } from 'node:sqlite';

export function migrate(sqlite: DatabaseSync): void {
  const version = sqlite.prepare('PRAGMA user_version').get()?.user_version;
  if (version === 2) return;
  if (version !== 0 && version !== 1)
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
