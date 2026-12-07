// @vitest-environment happy-dom
/**
 * 浅色主题 WCAG AA（>= 4.5:1）文本对比度守卫（BUG-609）：
 * - `--dsw-alias-label-tertiary` 在 Light 下对白底对比度仅 3.71:1（仅满足 WCAG 1.4.11 非文本图形 3:1，
 *   不满足普通可读文本 4.5:1），禁止作为公司样式表中可读文本的 `color:` 令牌；
 * - 上游 `MarkdownText` `variant="compact"` 默认设 `color: var(--dsw-alias-label-tertiary)`，
 *   动议卷宗（`.wk-resource-preview`）与成品悬停预览（`.wk-hover-preview`）必须显式将正文提权至
 *   `--dsw-alias-label-primary`。
 */
import { describe, expect, it } from 'vitest'
import { installGlobalStyles } from '../../../packages/company-pack/src/client/contract/global-style-mount.ts'
import { readAllClientCss, readClientGlobalCss } from '../../support/client-css-sources.ts'

// 负例留证 2026-12-07：BUG-609 —— styles.ts 20 处可读文本用 --dsw-alias-label-tertiary（3.71:1）且未覆写 compact Markdown 预览正文色时本守卫红；
// 升级 secondary/primary 后绿。
describe('公司客户端浅色主题文本对比度守卫（BUG-609）', () => {
  it('BUG-609：公司样式表禁止把 --dsw-alias-label-tertiary（3.71:1）用于可读文本 color，且显式提升成品/卷宗 Markdown 预览正文对比度', () => {
    const dispose = installGlobalStyles(readClientGlobalCss())
    try {
      const css = readAllClientCss()
      expect(css.length).toBeGreaterThan(0)

      // 剥离 CSS 注释后扫描所有 text `color:` 声明（保留 stroke/fill 图形连线令牌）
      const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '')
      const badColorRules = stripped.match(/(?:^|[;{\s])color\s*:\s*var\(--dsw-alias-label-tertiary\)/g) ?? []
      expect(badColorRules, '可读文本必须使用 --dsw-alias-label-secondary 或 primary，而非 3.71:1 的 label-tertiary').toEqual([])

      // 动议卷宗与交付物悬停预览内的 compact Markdown 正文必须提权为 primary 正文对比度
      expect(stripped).toMatch(new RegExp(
        ['\\.wk-resource-preview\\s+\\[data-markdown-variant=[\'"]compact[\'"]\\]', '[\\s\\S]*?color:\\s*var\\(--dsw-alias-label-primary\\)'].join(''),
      ))
      expect(stripped).toMatch(new RegExp(
        ['\\.wk-hover-preview\\s+\\[data-markdown-variant=[\'"]compact[\'"]\\]', '[\\s\\S]*?color:\\s*var\\(--dsw-alias-label-primary\\)'].join(''),
      ))
    } finally {
      dispose()
    }
  })
})
