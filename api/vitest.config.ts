import { defineConfig } from 'vitest/config'

// Tests get their own MongoDB and Redis (tests/services.ts) and share them, so files take turns.
export default defineConfig({
  test: {
    globalSetup: './tests/services.ts',
    setupFiles: './tests/setup.ts',
    fileParallelism: false,
    env: { TEST_MODE: '1' },
  },
})
