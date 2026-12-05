// 负例留证 2026-12-05：删掉 `styles.ts` 里的 `@media (max-width: 480px)` 设置弹窗单列块 ⇒ 本文件 BUG-571 的用例红。BUG-571
/**
 * 设置弹窗窄视口单列（BUG-571，包内降级）。
 *
 * 这是**形状守卫**：CSS 媒体查询的几何效果只有真浏览器看得见（收口车道 = `cdp-probe --audit-layout`
 * 的 390 视口量测）；本 spec 钉住「补丁确实随包发出、且对准 vendor 的唯一稳定接缝
 * `[data-shortcut-modal='settings']`」——缺了它，390 下内容列回到 154px 而没有任何 keyless 红灯。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot } from '../../../tools/lib/core/repository-layout.mjs'

const STYLES = readFileSync(join(repositoryRoot, 'packages', 'company-pack', 'src', 'client', 'ui', 'styles.ts'), 'utf8')

/** 取样式表里第一个 480px 视口块（去掉注释后按大括号配对）。 */
function narrowBlock(source: string): string {
  const css = source.replace(/\/\*[\s\S]*?\*\//g, '')
  const start = css.indexOf('@media (max-width: 480px)')
  if (start === -1) return ''
  const open = css.indexOf('{', start)
  let depth = 0
  for (let index = open; index < css.length; index += 1) {
    if (css[index] === '{') depth += 1
    else if (css[index] === '}') {
      depth -= 1
      if (depth === 0) return css.slice(open + 1, index)
    }
  }
  return ''
}

describe('390px 设置弹窗单列（BUG-571）', () => {
  const block = narrowBlock(STYLES)

  it('补丁随包发出：存在 480px 媒体查询块且对准设置弹窗稳定接缝', () => {
    expect(block).not.toBe('')
    expect(block).toContain("[data-shortcut-modal='settings']")
  })

  it('弹窗改纵向、导航压到顶部成横条、正文列吃满', () => {
    expect(block).toMatch(/\[data-shortcut-modal='settings'\]\s*\{[^}]*flex-direction:\s*column/)
    expect(block).toMatch(/\[data-shortcut-modal='settings'\]\s*>\s*nav\s*\{[^}]*width:\s*100%/)
    expect(block).toMatch(/\[data-shortcut-modal='settings'\]\s*>\s*nav\s*\+\s*div\s*\{[^}]*flex:\s*1/)
  })
})
