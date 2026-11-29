import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** The web tsconfig has no Node types, so the environment is read through `globalThis`. */
const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;

/** `/api` goes to the AI HQ server (research R9): 8787 in development, 8788 in e2e. */
const apiProxy = { '/api': env?.AI_HQ_API_URL ?? 'http://127.0.0.1:8787' };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: { proxy: apiProxy },
  preview: { proxy: apiProxy },
});
