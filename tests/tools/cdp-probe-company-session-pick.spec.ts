/**
 * 审计"进哪个会话"的确定性守卫（BUG-642）。
 *
 * 判据形状：`cdp-probe` 的 `enterActiveSessionKeyless` 必须先挑**带角色徽标的公司会话**，再走
 * 精确标题/未命名/兜底链——否则审计会落到 standard 会话上，用公司会话的净化判据去审 DSH 原生面
 * （`/goal` `/compact` 本来就该在），EN 档因此永远判红。
 *
 * 为什么不跑真浏览器：这条是选择顺序的**源码形状**约束；行为面由
 * `cdp-probe --lang en --audit-layout`（exit 0 / failures []）与 zh 三档车道覆盖。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

const SOURCE = readFileSync(join(ROOT, 'probes/browser-visual/cdp-probe.ts'), 'utf8')

describe('cdp-probe 会话挑选（BUG-642）', () => {
  // 负例留证 2026-12-09：BUG-642。把 badgeRow 那一档删掉（退回"未命名/兜底"链）后，
  // `--lang en --audit-layout` 会落到 standard 会话并报
  // `layer0-slash-menu: leaked engineering commands/skills ["Goal","Compact"]`；恢复后同档 exit 0。
  it('BUG-642：先挑带角色徽标的公司会话，再走精确/兜底链', () => {
    const badgeIndex = SOURCE.indexOf('const badgeRow = all.find(el => {')
    expect(badgeIndex, 'badgeRow 选择档缺失').toBeGreaterThan(0)
    const untitledIndex = SOURCE.indexOf('const byUntitled = exact ?? badgeRow ??')
    expect(untitledIndex, 'byUntitled 未把 badgeRow 排在兜底之前').toBeGreaterThan(badgeIndex)
    expect(SOURCE).toContain("el.querySelector('[class*=\"wk-role-badge\"]') !== null")
  })
})
