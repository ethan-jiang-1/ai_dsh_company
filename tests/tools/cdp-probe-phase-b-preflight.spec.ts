/**
 * cdp-probe Phase B 前置卫生守卫（BUG-634）。
 *
 * 为什么需要：`--evidence-shots` 在 cdp-probe 里隐式开启整套布局审计，而审计的窄屏块（390x844）
 * 会把左栏收进抽屉、并把 `/req` 与斜杠弹层留在 composer 里。截图档因为多跑几次
 * `Page.captureScreenshot` 往返，回到 1440x900 时左栏仍是收起态（实测 `[data-row-key]` = 0，
 * 而同参 `--audit-layout` = 7），Phase B 找不到可点会话 ⇒ `active-chat` 与三条 vendor-dom-hook
 * 断言全部假红。
 *
 * 本守卫钉住"Phase B 之前必须先把侧栏恢复成可点的桌面态"这一前置（UI 自愈优先、整页重载只作兜底）。
 * 不证明：真浏览器里截图档整档通过（那由 `ui-scene --isolated --evidence-shots` 实跑证明）。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

const SOURCE = readFileSync(join(ROOT, 'probes', 'browser-visual', 'cdp-probe.ts'), 'utf8')

describe('cdp-probe Phase B 前置卫生（BUG-634）', () => {
  // 负例留证 2026-12-08：BUG-634。真树删掉 Phase B 前置卫生后，`ui-scene --isolated --evidence-shots`
  // 2/2 红在 `active-chat: failed to open an active non-blank conversation` + 三条
  // `vendor-dom-hook: missing …`；补回前置后同档 2/2 ALL PASS 并产出 4 张截图。
  it('BUG-634：Phase B 之前先清弹层/草稿并恢复可点的侧栏行（UI 自愈优先、reload 兜底）', () => {
    expect(SOURCE).toMatch(/Phase B 前置卫生/)
    expect(SOURCE).toMatch(/rowsBeforePhaseB/)
    expect(SOURCE).toMatch(/展开侧边栏\|打开侧边栏\|Open sidebar/)
    expect(SOURCE).toMatch(/location\.reload\(\)/)
  })
})
