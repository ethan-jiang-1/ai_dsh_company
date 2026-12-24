import { cpus } from 'node:os'
import { defineConfig } from 'vitest/config'
import { vitestExecArgv } from './vendor/dsh/vitest.shared.ts'

// 与主 Vitest 配置一致受 BUG-406 并发上限约束，同时保留 <=3 并发进程跑门禁/CLI 子进程自测。
const envMaxWorkers = Number(process.env.VITEST_MAX_WORKERS)
const defaultMaxWorkers = Number.isInteger(envMaxWorkers) && envMaxWorkers > 0
  ? envMaxWorkers
  : Math.min(4, Math.max(2, Math.floor(cpus().length / 2)))

export default defineConfig({
  test: {
    allowOnly: false,
    retry: 0,
    include: ['tests/checks/**/*.test.ts'],
    setupFiles: ['./tests/support/test-proxy-env.ts'],
    pool: 'forks',
    execArgv: vitestExecArgv,
    maxWorkers: Math.min(3, defaultMaxWorkers),
    testTimeout: 120_000,
  },
})
