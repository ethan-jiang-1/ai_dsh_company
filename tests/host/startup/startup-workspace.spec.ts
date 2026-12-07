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
  it('会话 cwd 是 tmpdir/根/home → 回退 boot；子目录允许', () => {
    expect(resolveStartupWorkspace('/ws', agent(tmpdir()))).toBe('/ws')
    expect(resolveStartupWorkspace('/ws', agent('/'))).toBe('/ws')
    expect(resolveStartupWorkspace('/ws', agent('/ws/sub'))).toBe('/ws/sub')
  })

  it('boot 与 cwd 都危险 → 空（不写公司盘）', () => {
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
