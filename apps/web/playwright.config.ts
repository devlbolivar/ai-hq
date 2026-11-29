import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, devices } from '@playwright/test';
import { SECRET_SENTINEL } from './e2e/support/secrets';

const PORT = 4173;
const API_PORT = 8788;
/** A new database per run, so the 001–002 e2e start without brand kit (research R9, R10). */
const DB_PATH = join(tmpdir(), `ai-hq-e2e-${Date.now()}-${process.pid}.sqlite`);

/**
 * The perf smoke (SC-003) measures frames on the real GPU: the default headless shell renders WebGL
 * in software (SwiftShader), which caps this scene below 50 fps regardless of the app's own cost.
 */
const gpuArgs = [
  '--ignore-gpu-blocklist',
  '--enable-gpu',
  ...(process.platform === 'darwin' ? ['--use-angle=metal'] : []),
];

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  projects: [
    // 001–002 e2e: never write the brand kit, so they run with the notice visible (FR-032).
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
      testIgnore: ['perf.spec.ts', 'brand-kit.spec.ts', 'content.spec.ts'],
    },
    {
      name: 'brand-kit',
      dependencies: ['chromium'],
      testMatch: 'brand-kit.spec.ts',
      fullyParallel: false,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // 004 content pipeline: serial, on top of the brand kit saved by 'brand-kit'.
      name: 'content',
      dependencies: ['brand-kit'],
      testMatch: 'content.spec.ts',
      fullyParallel: false,
      use: { ...devices['Desktop Chrome'] },
    },
    {
      // Runs after every other e2e so that the frame rate is not shared with parallel workers.
      name: 'perf',
      dependencies: ['content'],
      testMatch: 'perf.spec.ts',
      use: { ...devices['Desktop Chrome'], channel: 'chromium', launchOptions: { args: gpuArgs } },
    },
  ],
  webServer: [
    {
      command: 'pnpm exec tsx src/main.ts',
      cwd: fileURLToPath(new URL('../server', import.meta.url)),
      url: `http://127.0.0.1:${API_PORT}/api/health`,
      reuseExistingServer: false,
      env: { AI_HQ_PORT: String(API_PORT), AI_HQ_DB: DB_PATH },
    },
    {
      command: `vite build --mode e2e && vite preview --port ${PORT} --strictPort`,
      port: PORT,
      reuseExistingServer: false,
      env: {
        VITE_E2E: '1',
        AI_HQ_API_URL: `http://127.0.0.1:${API_PORT}`,
        ANTHROPIC_API_KEY: SECRET_SENTINEL,
        AI_HQ_SECRET_SENTINEL: SECRET_SENTINEL,
      },
    },
  ],
});
