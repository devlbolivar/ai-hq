import { DatabaseSync } from 'node:sqlite';
import { Hono } from 'hono';
import { describe, expect, it } from 'vitest';

describe('server test project', () => {
  it('serves a Hono request without network', async () => {
    const app = new Hono().get('/ping', (c) => c.json({ ok: true }));
    const response = await app.request('/ping');
    expect(await response.json()).toEqual({ ok: true });
  });

  it('opens an in-memory node:sqlite database that can return rows as arrays', () => {
    const db = new DatabaseSync(':memory:');
    const statement = db.prepare('SELECT 1 AS one');
    statement.setReturnArrays(true);
    expect(statement.get()).toEqual([1]);
    db.close();
  });
});
