import { defineConfig } from 'vitest/config'
import base from '../../../../../vitest.config.ts'

const baseTest = (base as { test?: Record<string, unknown> }).test ?? {}
export default defineConfig({
  ...(base as object),
  test: {
    ...baseTest,
    include: [
      '_backlog/research/user-story-e2e-round3/probes/hunt-desk/*.spec.tsx',
      '_backlog/research/user-story-e2e-round3/probes/hunt-desk/*.spec.ts',
    ],
    testTimeout: 60_000,
  },
})
