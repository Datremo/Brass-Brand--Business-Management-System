import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'supabase/**/*.test.ts'],
    testTimeout: 60_000,
    hookTimeout: 60_000, // PGlite (WASM Postgres) boot + migrations can exceed the 10 s default on a busy machine
  },
});
