import { mergeConfig, defineConfig } from 'vitest/config'
import rootConfig from '../../../../vitest.config.ts'

export default mergeConfig(
  rootConfig,
  defineConfig({
    test: {
      include: ['_backlog/research/single-agent-harness-borrowing/experiments/*.exp.ts'],
    },
  }),
)
