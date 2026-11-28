import { createServer, IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { serve } from '@hono/node-server';
import { aiHqExportSchema } from '@ai-hq/shared';
import { sql } from 'drizzle-orm';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openDatabase } from '../src/db/client';
import { startServer } from '../src/server';

vi.mock('@hono/node-server', { spy: true });
vi.mock('../src/db/client', { spy: true });

afterEach(() => vi.resetAllMocks());

function trackDatabase() {
  const database = openDatabase(':memory:');
  const close = vi.spyOn(database, 'close');
  vi.mocked(openDatabase).mockReturnValueOnce(database);
  return { db: database.db, close };
}

describe('startServer', () => {
  it('serves health over an ephemeral TCP port and releases the port and database', async () => {
    const database = trackDatabase();
    const server = await startServer({ port: 0, dbPath: ':memory:' });
    expect(server.port).toBeGreaterThan(0);
    const url = 'http://127.0.0.1:' + server.port + '/api/health';
    try {
      const response = await fetch(url, { headers: { connection: 'close' } });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ ok: true });
    } finally {
      await server.close();
    }
    await expect(fetch(url)).rejects.toThrow();
    expect(database.close).toHaveBeenCalledOnce();
    await expect(database.db.get(sql`SELECT 1`)).rejects.toThrow();
  });

  it('reports the bound port and closes the adapter and database once', async () => {
    const database = trackDatabase();
    const listener = createServer();
    vi.spyOn(listener, 'address').mockReturnValue({
      address: '127.0.0.1',
      family: 'IPv4',
      port: 49152,
    });
    const shutdown = vi.spyOn(listener, 'close').mockImplementation((callback) => {
      queueMicrotask(() => callback?.());
      return listener;
    });
    vi.mocked(serve).mockImplementationOnce(() => {
      queueMicrotask(() => listener.emit('listening'));
      return listener;
    });

    const server = await startServer({ port: 0, dbPath: ':memory:' });
    expect(server.port).toBe(49152);
    expect(serve).toHaveBeenCalledWith(
      expect.objectContaining({ port: 0, fetch: expect.any(Function) }),
    );
    const options = vi.mocked(serve).mock.lastCall?.[0];
    if (!options) throw new Error('Expected the server adapter to receive the app');
    const incoming = new IncomingMessage(new Socket());
    const response = await options.fetch(new Request('http://localhost/api/export'), {
      incoming,
      outgoing: new ServerResponse(incoming),
    });
    if (!(response instanceof Response)) throw new Error('Expected a fetch response');
    expect(response.status).toBe(200);
    expect(aiHqExportSchema.safeParse(await response.json()).success).toBe(true);
    expect(database.close).not.toHaveBeenCalled();
    await Promise.all([server.close(), server.close()]);
    expect(shutdown).toHaveBeenCalledOnce();
    expect(database.close).toHaveBeenCalledOnce();
    await expect(database.db.get(sql`SELECT 1`)).rejects.toThrow();
  });

  it('closes the database and reports the same shutdown failure to every caller', async () => {
    const database = trackDatabase();
    const listener = createServer();
    const failure = new Error('close failed');
    vi.spyOn(listener, 'address').mockReturnValue({
      address: '127.0.0.1',
      family: 'IPv4',
      port: 49152,
    });
    const shutdown = vi.spyOn(listener, 'close').mockImplementation((callback) => {
      queueMicrotask(() => callback?.(failure));
      return listener;
    });
    vi.mocked(serve).mockImplementationOnce(() => {
      queueMicrotask(() => listener.emit('listening'));
      return listener;
    });

    const server = await startServer({ port: 0, dbPath: ':memory:' });
    const closing = server.close();
    expect(server.close()).toBe(closing);
    await expect(closing).rejects.toBe(failure);
    expect(shutdown).toHaveBeenCalledOnce();
    expect(database.close).toHaveBeenCalledOnce();
    await expect(database.db.get(sql`SELECT 1`)).rejects.toThrow();
  });

  it('closes the database when the adapter fails to listen', async () => {
    const database = trackDatabase();
    const listener = createServer();
    const failure = new Error('listen failed');
    vi.mocked(serve).mockImplementationOnce(() => {
      queueMicrotask(() => listener.emit('error', failure));
      return listener;
    });

    await expect(startServer({ port: 0, dbPath: ':memory:' })).rejects.toBe(failure);
    expect(database.close).toHaveBeenCalledOnce();
  });
});
