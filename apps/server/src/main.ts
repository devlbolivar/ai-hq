import { fileURLToPath } from 'node:url';
import { startServer } from './server';

// Excluded from coverage (plan, Complexity Tracking): it only reads the environment.
const port = Number(process.env.AI_HQ_PORT ?? 8787);
const dbPath =
  process.env.AI_HQ_DB ?? fileURLToPath(new URL('../data/ai-hq.sqlite', import.meta.url));
const server = await startServer({ port, dbPath });
console.log(`AI HQ server on http://127.0.0.1:${server.port}`);
for (const signal of ['SIGINT', 'SIGTERM'] as const)
  process.once(signal, () => void server.close());
