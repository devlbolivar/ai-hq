import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { SECRET_SENTINEL } from './support/secrets';

/**
 * Constitución IV: the client bundle never contains secrets. The e2e build runs with the sentinel in
 * `ANTHROPIC_API_KEY` and `AI_HQ_SECRET_SENTINEL` (playwright.config.ts), so any leak through
 * `define`, `import.meta.env` or a server import would put it in `dist/` (research R10a).
 */
const DIST = fileURLToPath(new URL('../dist', import.meta.url));

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesUnder(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

test('the client bundle does not contain the secret sentinel', () => {
  const files = filesUnder(DIST);
  expect(files.some((file) => file.endsWith('.js'))).toBe(true);
  const leaks = files.filter((file) => readFileSync(file, 'latin1').includes(SECRET_SENTINEL));
  expect(leaks).toEqual([]);
});
