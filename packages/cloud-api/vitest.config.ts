import { defineConfig } from 'vitest/config';
import path from 'path';

export default defineConfig({
  resolve: {
    alias: {
      '@it-agents/shared': path.resolve(__dirname, '../shared/src/index.ts'),
      supertest: path.resolve(__dirname, './src/__tests__/helpers/supertest.ts'),
    },
  },
  test: {
    globals: false,
    testTimeout: 15000,
    hookTimeout: 15000,
    pool: 'forks',
    poolOptions: { forks: { maxForks: 1 } },
  },
});
