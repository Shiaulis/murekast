import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.{ts,tsx}'],
    // All test files share one database, so they run one after another.
    fileParallelism: false,
    // Once per run: empty the test database and run every migration.
    globalSetup: ['test/support/global-setup.ts'],
    // Before every test: empty every table.
    setupFiles: ['test/support/clean-database.ts'],
  },
});
