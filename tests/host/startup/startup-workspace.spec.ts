// 负例留证 2026-12-14：BUG-685 —— 子目录不锚回盘根/盘外回退 boot ⇒ 解析断言红。
/** startup 项目解析的危险落点判据（BUG-120）与 enumerateStartupOptions 真实目录穷举。 */
import { readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { enumerateStartupOptions } from '../../../packages/company-pack/src/host/startup/startup-store.ts'
import { resolveStartupWorkspace } from '../../../packages/company-pack/src/host/startup/startup-workspace.ts'

const agent = (cwd: string) => ({ session: { header: { cwd } } })

describe('resolveStartupWorkspace & enumerateStartupOptions', () => {
  it('boot 子目录会话锚回盘根，不再把子目录当项目（BUG-685）', () => {
    expect(resolveStartupWorkspace('/ws', agent('/ws/sub'))).toBe('/ws')
    expect(resolveStartupWorkspace('/ws', {})).toBe('/ws')
  })

  it('盘外 / 危险 / 未初始化 cwd → 空，不回退启动盘（BUG-685）', () => {
    expect(resolveStartupWorkspace('/ws', agent(tmpdir()))).toBe('')
    expect(resolveStartupWorkspace('/ws', agent('/'))).toBe('')
    expect(resolveStartupWorkspace('/ws', agent('/unrelated-project'))).toBe('')
    expect(resolveStartupWorkspace(tmpdir(), agent(tmpdir()))).toBe('')
  })

  it('enumerateStartupOptions(contentDir) 穷举全目录品系且隐式并入 productized', () => {
    const contentDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../packages/company-pack/content')
    const dirsOf = (sub: string) => readdirSync(resolve(contentDir, sub), { withFileTypes: true })
      .filter(e => e.isDirectory() && !e.name.startsWith('.'))
      .map(e => e.name)
      .sort()
    const options = enumerateStartupOptions(contentDir)
    expect([...options.productTypes].sort()).toEqual(dirsOf('product-types'))
    expect(options.deliveryModes).toContain('productized')
    for (const mode of dirsOf('delivery-modes')) {
      expect(options.deliveryModes).toContain(mode)
    }
  })
})
