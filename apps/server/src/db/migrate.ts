import type { DatabaseSync } from 'node:sqlite';

export function migrate(sqlite: DatabaseSync): void {
  const version = sqlite.prepare('PRAGMA user_version').get()?.user_version;
  if (version === 1) return;
  if (version !== 0)
    throw new Error('Versión de la base de datos incompatible: ' + String(version));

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
