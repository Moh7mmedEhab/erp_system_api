import { defineConfig } from 'vitest/config';
export default defineConfig({
    test: {
        environment: 'node',
        include: ['tests/**/*.test.js'],
        setupFiles: ['tests/setup/setup-env.js'],
        // The integration suite shares one PostgreSQL test database, so test files
        // must not run in parallel against it.
        fileParallelism: false,
        pool: 'forks',
        maxWorkers: 1,
        testTimeout: 30_000,
        hookTimeout: 60_000,
        restoreMocks: true,
    },
});
