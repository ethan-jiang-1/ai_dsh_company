/**
 * cdp-probe 会话菜单断言的形状守卫（BUG-633）。
 *
 * 为什么需要：DSH 0.2.2 把 `session-id` 从可遮蔽的 list-slot 迁到 **additive-only** 的
 * `ctx.contextMenus`（`MenuRegistry.register` 无 priority/shadow，同 target/id 重复注册直接 throw），
 * 本包 `surface-purification.ts` 已按 D3 退役该 shadow ⇒ 本包层**无法再抑制**「复制 Session ID」。
 * 只要 `--audit-layout` 还把它当判红项，`ui-scene` 车道就恒红，真回归会被这条噪声盖住。
 *
 * 本守卫断言：① 泄漏只作遥测字段保留；② 判红项换成可满足的 `coreActionsMissing` 正向断言。
 * 不证明：真浏览器里菜单实际内容（`ui-scene --isolated --audit-layout --slash-check` 在真页面里跑）。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

const SOURCE = readFileSync(join(ROOT, 'probes', 'browser-visual', 'cdp-probe.ts'), 'utf8')

describe('cdp-probe 会话菜单断言（BUG-633）', () => {
  // 负例留证 2026-12-08：BUG-633。真树把 `coreActionsMissing` 判红改回
  // `layer0-session-menu: leaked session-id action …` 后，`ui-scene --isolated --audit-layout --slash-check`
  // 在 zh/en 双档都因该唯一失败项变红；换回正向断言后同档 ALL PASS 且 `leaked` 仍留在遥测里。
  it('BUG-633：session-id 泄漏只当地遥测，判红项是可满足的原生会话动作缺失', () => {
    // ① 旧判红句式（把泄漏当失败）不得回归
    expect(SOURCE).not.toMatch(/layoutFailures\.push\(`layer0-session-menu: leaked session-id action/)
    // ② 遥测字段仍在（不掩盖事实）
    expect(SOURCE).toMatch(/const leaked = items\.filter/)
    // ③ 新的判红项：原生会话动作缺失 + 双语正则
    expect(SOURCE).toMatch(/coreActionsMissing/)
    expect(SOURCE).toMatch(/置顶\|取消置顶\|Pin\|Rename\|重命名\|归档\|Archive/)
    expect(SOURCE).toMatch(/layer0-session-menu: core session actions missing/)
  })
})
