import { defineConfig } from 'vitest/config'
import { vitestExecArgv } from './vendor/dsh/vitest.shared.ts'
import { lowerProcessPriority, vitestChecksWorkerBudget } from './tools/lib/core/cpu-budget.ts'

// 门禁/CLI 自测内部会密集 spawn 子进程：默认上限 2（高负载退让到 1），本地降到 nice 10（DSH_NO_NICE=1 可关）。
// 可通过 DSH_CHECKS_WORKERS / VITEST_MAX_WORKERS / DSH_TEST_WORKERS 或 `--maxWorkers=N` 覆盖。
lowerProcessPriority()

export default defineConfig({
  test: {
    allowOnly: false,
    retry: 0,
    include: ['tests/checks/**/*.test.ts'],
    setupFiles: ['./tests/support/test-proxy-env.ts'],
    pool: 'forks',
    execArgv: vitestExecArgv,
    maxWorkers: vitestChecksWorkerBudget(),
    testTimeout: 120_000,
  },
})
