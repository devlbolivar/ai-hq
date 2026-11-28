import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';
import { SECRET_SENTINEL } from './support/secrets';

/**
 * Constitución IV: the client bundle never contains secrets. The e2e build runs with the sentinel in
 * `ANTHROPIC_API_KEY` and `AI_HQ_SECRET_SENTINEL` (playwright.config.ts), so any leak through
 * `define`, `import.meta.env` or a server import would put it in `dist/` (research R10a).
 */
const WEB = fileURLToPath(new URL('..', import.meta.url));
const DIST = join(WEB, 'dist');

function filesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesUnder(join(dir, entry.name)) : [join(dir, entry.name)],
  );
}

function leaksIn(dir: string): string[] {
  const files = filesUnder(dir);
  expect(files.some((file) => file.endsWith('.js'))).toBe(true);
  return files.filter((file) => readFileSync(file, 'latin1').includes(SECRET_SENTINEL));
}

test('the e2e client bundle does not contain the secret sentinel', () => {
  expect(leaksIn(DIST)).toEqual([]);
});

test('the production client bundle does not contain the secret sentinel either', () => {
  test.setTimeout(180_000);
  const out = mkdtempSync(join(tmpdir(), 'ai-hq-prod-bundle-'));
  try {
    execFileSync(
      join(WEB, 'node_modules', '.bin', 'vite'),
      ['build', '--outDir', out, '--emptyOutDir'],
      {
        cwd: WEB,
        env: {
          ...process.env,
          ANTHROPIC_API_KEY: SECRET_SENTINEL,
          AI_HQ_SECRET_SENTINEL: SECRET_SENTINEL,
        },
        stdio: 'pipe',
      },
    );
    expect(leaksIn(out)).toEqual([]);
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
