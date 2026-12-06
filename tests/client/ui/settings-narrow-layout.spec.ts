// 负例留证 日期：2026-12-07：BUG-586 —— styles.ts 保留旧版 BUG-571 @media (max-width: 480px) 对 [data-shortcut-modal='settings'] 的 flex-direction / nav+div 覆写 ⇒ 与 DSH 0.2.2 SettingsRoot 4-child CSS Grid 及原生 767px 响应式导航冲突；本用例红；退役旧块并守住 vendor 原生 767px 响应式布局后绿。
/**
 * 设置弹窗窄视口布局守卫（BUG-586，退役 0.2.1 遗留的 BUG-571 CSS 覆写）。
 *
 * DSH 0.2.2 起 `ui-settings-general` 已将设置弹窗重写为 4-child CSS Grid（navTitle/nav/header/options）
 * 并内置 `@media (max-width: 767px)` 窄屏单列导航；旧版针对 0.2.1 两栏 Flexbox 的
 * `[data-shortcut-modal='settings']` / `> nav + div` 补丁会与 0.2.2 Grid 冲突并压坏窄屏设置弹窗。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot } from '../../../tools/lib/core/repository-layout.mjs'

const STYLES = readFileSync(join(repositoryRoot, 'packages', 'company-pack', 'src', 'client', 'ui', 'styles.ts'), 'utf8')
const VENDOR_SETTINGS_CSS = readFileSync(
  join(repositoryRoot, 'vendor', 'dsh', 'packages', 'client', 'ui-settings-general', 'src', 'client', 'SettingsRoot.module.css'),
  'utf8',
)

describe('设置弹窗窄视口布局（BUG-586：退役 0.2.1 BUG-571 覆写，交由 0.2.2 原生 Grid）', () => {
  it('BUG-586：styles.ts 不再保留与 0.2.2 Grid 冲突的 [data-shortcut-modal=settings] 旧覆写', () => {
    const css = STYLES.replace(/\/\*[\s\S]*?\*\//g, '')
    expect(css).not.toContain("[data-shortcut-modal='settings']")
    expect(css).not.toContain('[data-shortcut-modal="settings"]')
  })

  it('vendor ui-settings-general 仍内置 @media (max-width: 767px) 响应式单列 Grid', () => {
    expect(VENDOR_SETTINGS_CSS).toContain('@media (max-width: 767px)')
    expect(VENDOR_SETTINGS_CSS).toContain('grid-template-areas:')
  })
})
