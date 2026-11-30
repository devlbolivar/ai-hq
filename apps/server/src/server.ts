import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import type { AddressInfo } from 'node:net';
import { serve } from '@hono/node-server';
import { createApp } from './app';
import { createBrandKitRepository } from './brandKit/repository';
import { createProvisionalDraftGenerator } from './content/generator';
import { createContentTaskRepository } from './content/repository';
import { openDatabase } from './db/client';

interface ServerOptions {
  port: number;
  dbPath: string;
}

interface RunningServer {
  port: number;
  close(): Promise<void>;
}

export async function startServer({ port, dbPath }: ServerOptions): Promise<RunningServer> {
  const database = openDatabase(dbPath);
  try {
    const repository = createBrandKitRepository(database.db);
    const app = createApp({
      repository,
      contentTasks: createContentTaskRepository(database.db),
      generator: createProvisionalDraftGenerator(),
      transaction: database.transaction,
      newId: randomUUID,
      clock: () => new Date(),
    });
    const server = serve({
      fetch: app.fetch,
      port,
      hostname: '127.0.0.1',
      overrideGlobalObjects: false,
    });
    await once(server, 'listening');
    const address = server.address() as AddressInfo;
    let closing: Promise<void> | undefined;
    return {
      port: address.port,
      close() {
        closing ??= new Promise<void>((resolve, reject) => {
          server.close((error) => {
            if (error) reject(error);
            else resolve();
          });
        }).finally(database.close);
        return closing;
      },
    };
  } catch (error) {
    database.close();
    throw error;
  }
}
