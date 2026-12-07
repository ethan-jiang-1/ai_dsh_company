// @vitest-environment happy-dom
/**
 * 全局样式表挂载体单测：覆盖 `data-plugin` / `data-plugin-css` / `data-company-pack`
 * 属性打标、按次清理隔离（不误伤兄弟节点）以及无 DOM 环境的空清理回落。
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  COMPANY_GLOBAL_STYLE_ID,
  COMPANY_PLUGIN_ID,
  installGlobalStyles,
} from '../../../packages/company-pack/src/client/contract/global-style-mount.ts'

afterEach(() => {
  vi.unstubAllGlobals()
  document.head.innerHTML = ''
})

describe('installGlobalStyles（global.css 生命周期与 HMR 归属标记）', () => {
  it('注入并标注 data-plugin / data-plugin-css / data-company-pack，多次挂载互不误伤', () => {
    const disposeA = installGlobalStyles(':root { --a: 1; }')
    const disposeB = installGlobalStyles(':root { --b: 2; }')

    expect(COMPANY_PLUGIN_ID).toBe('dsh-company-pack')
    expect(COMPANY_GLOBAL_STYLE_ID).toBe('dsh-company-pack/client/ui/global.css')
    const tags = [...document.head.querySelectorAll<HTMLStyleElement>('style[data-plugin="dsh-company-pack"]')]
    expect(tags).toHaveLength(2)
    for (const tag of tags) {
      expect(tag.dataset.pluginCss).toBe('dsh-company-pack/client/ui/global.css')
      expect(tag.dataset.companyPack).toBe('styles')
    }
    expect(tags[0]?.textContent).toBe(':root { --a: 1; }')
    expect(tags[1]?.textContent).toBe(':root { --b: 2; }')

    disposeA()
    expect(document.head.querySelectorAll('style[data-plugin="dsh-company-pack"]')).toHaveLength(1)
    expect(document.head.querySelector('style[data-company-pack="styles"]')?.textContent).toBe(':root { --b: 2; }')

    disposeB()
    expect(document.head.querySelectorAll('style[data-plugin="dsh-company-pack"]')).toHaveLength(0)
  })

  it('无 document（SSR/Node）时返回可安全调用的空 disposer', () => {
    vi.stubGlobal('document', undefined)
    const dispose = installGlobalStyles(':root {}')
    expect(() => { dispose() }).not.toThrow()
  })
})
