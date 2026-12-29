import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // Fixed time zone so date bucketing tests are deterministic.
    env: { TZ: 'Europe/Helsinki' },
  },
});
