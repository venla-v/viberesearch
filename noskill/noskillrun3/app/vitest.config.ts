import { defineConfig } from 'vitest/config';

// Deterministic local-time calculations in tests.
process.env.TZ = 'UTC';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
