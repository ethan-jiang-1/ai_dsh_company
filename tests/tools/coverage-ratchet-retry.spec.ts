/**
 * 覆盖率棘轮并行失败重试的形状守卫（BUG-665）。
 *
 * 判据：`coverage-ratchet` 必须把覆盖率运行抽成可复用的 `runCoverage(workers)`，并在**并行失败**时
 * 自动退到单 worker 重试一次（打印原因），否则门禁在并行档拿不到任何判据。
 *
 * 行为面由实测对照覆盖：同树 `vitest run --coverage --maxWorkers=1` exit 0；
 * 默认并行档整轮失败——本 spec 只钉源码形状，避免让单测跑全量覆盖率。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

const SOURCE = readFileSync(join(ROOT, 'checks/audit/coverage-ratchet.ts'), 'utf8')

describe('coverage-ratchet 并行失败重试（BUG-665）', () => {
  // 负例留证 2026-12-09：BUG-665。去掉重试分支后，并行档会直接 `process.exit(1)`（"覆盖率运行本身失败"），
  // 本 spec 对 `runCoverage(1)` 与提示文案的断言即红。
  it('BUG-665：并行失败自动单 worker 重试一次并打印原因', () => {
    expect(SOURCE).toContain('const runCoverage = (workers: number)')
    expect(SOURCE).toMatch(/status !== 0 && maxWorkers > 1/)
    expect(SOURCE).toContain('status = runCoverage(1)')
    expect(SOURCE).toContain('改用单 worker 重试一次（BUG-665）')
  })
})
