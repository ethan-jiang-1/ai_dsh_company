// @vitest-environment happy-dom
/**
 * 客户端样式完整生命周期单测：
 * 1) `installGlobalStyles` 在 Cordis `ctx.effect` 下挂载 `data-plugin` 并在卸载/重复挂载时清理；
 * 2) `tsdown.config.ts` CSS Modules / 全局样式内联插件（保持 `sourcemap: false`）真实产出的注入代码
 *    均打标 `data-plugin="dsh-company-pack"`，并可被上游 `removeOwnedStyles('dsh-company-pack')` 彻底回收。
 */
import vm from 'node:vm'
import { resolve } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { removeOwnedStyles } from '../../../vendor/dsh/packages/client/modules/src/client/entry-lifecycle.ts'
import {
  CLIENT_BUILD_SOURCEMAP,
  clientCssPlugins,
  type ClientCssPlugin,
} from '../../../packages/company-pack/tsdown.config.ts'
import { installGlobalStyles } from '../../../packages/company-pack/src/client/contract/global-style-mount.ts'

afterEach(() => {
  vi.unstubAllGlobals()
  document.head.innerHTML = ''
})

function findCssPlugin(name: string): ClientCssPlugin {
  const plugin = clientCssPlugins.find(entry => entry.name === name)
  if (plugin === undefined) throw new Error(`Missing CSS plugin: ${name}`)
  return plugin
}

async function runCssPlugin(name: string, source: string, importer: string): Promise<string> {
  const plugin = findCssPlugin(name)
  const virtualId = plugin.resolveId(source, importer)
  if (virtualId === null) throw new Error(`Plugin ${name} did not resolve ${source}`)
  const code = await plugin.load.call({ addWatchFile: () => {} }, virtualId)
  if (code === null) throw new Error(`Plugin ${name} returned null code for ${virtualId}`)
  return code
}

describe('company CSS registration lifetime', () => {
  it('disposing the fiber removes its CSS and reapply uses a fresh node', async () => {
    const ctx = new Context()
    const plugin = (scope: Context) => { scope.effect(() => installGlobalStyles(':root { --wk-test: 1; }')) }
    const first = ctx.plugin(plugin)
    await first
    const mounted = document.head.querySelectorAll<HTMLStyleElement>(
      'style[data-plugin="dsh-company-pack"][data-plugin-css="dsh-company-pack/client/ui/global.css"][data-company-pack="styles"]',
    )
    expect(mounted).toHaveLength(1)
    const old = mounted[0]
    await first.dispose()
    expect(document.head.querySelectorAll('style[data-plugin="dsh-company-pack"]')).toHaveLength(0)

    const second = ctx.plugin(plugin)
    await second
    const remounted = document.head.querySelectorAll<HTMLStyleElement>(
      'style[data-plugin="dsh-company-pack"][data-plugin-css="dsh-company-pack/client/ui/global.css"][data-company-pack="styles"]',
    )
    expect(remounted).toHaveLength(1)
    expect(remounted[0]).not.toBe(old)
    await second.dispose()
    expect(document.head.querySelectorAll('style[data-plugin="dsh-company-pack"]')).toHaveLength(0)
  })

  it('disposing an older mount does not remove a newer mount', () => {
    const first = installGlobalStyles(':root { --wk-test: 1; }')
    const second = installGlobalStyles(':root { --wk-test: 1; }')
    const nodes = [...document.head.querySelectorAll('style[data-plugin="dsh-company-pack"]')]
    expect(nodes).toHaveLength(2)
    const latest = nodes[1]
    first()
    first()
    expect([...document.head.querySelectorAll('style[data-plugin="dsh-company-pack"]')]).toEqual([latest])
    second()
    expect(document.head.querySelectorAll('style[data-plugin="dsh-company-pack"]')).toHaveLength(0)
  })

  it('non-browser registration returns a harmless disposer', () => {
    vi.stubGlobal('document', undefined)
    expect(() => { installGlobalStyles(':root { --wk-test: 1; }')() }).not.toThrow()
  })

  it('tsdown CSS plugins emit data-plugin="dsh-company-pack" and removeOwnedStyles clears all company styles', async () => {
    expect(CLIENT_BUILD_SOURCEMAP).toBe(false)

    const moduleImporter = resolve('packages/company-pack/lib/types/client/contract/RoleBadge.js')
    const moduleCode = await runCssPlugin('dsh-css-modules-inline', './RoleBadge.module.css', moduleImporter)
    const exportMarker = '\nexport default '
    const exportIdx = moduleCode.indexOf(exportMarker)
    expect(exportIdx).toBeGreaterThan(0)
    const injectModuleCss = moduleCode.slice(0, exportIdx)
    const classMapJson = moduleCode.slice(exportIdx + exportMarker.length).replace(/;$/, '')
    const classMap = JSON.parse(classMapJson) as Record<string, string>
    expect(classMap['wk-role-badge']).toMatch(/^[A-Za-z0-9_-]+_wk-role-badge$/)
    vm.runInNewContext(injectModuleCss, { document })

    const globalImporter = resolve('packages/company-pack/lib/types/client/index.js')
    const inlineCode = await runCssPlugin('dsh-css-text-inline', './ui/global.css?inline', globalImporter)
    const inlinePrefix = 'export default '
    expect(inlineCode.startsWith(inlinePrefix)).toBe(true)
    const minifiedGlobalCss = JSON.parse(inlineCode.slice(inlinePrefix.length).replace(/;$/, '')) as string
    expect(minifiedGlobalCss).toContain(':root[data-wk-role]')
    installGlobalStyles(minifiedGlobalCss)

    const sibling = document.createElement('style')
    sibling.dataset.plugin = 'other-plugin'
    sibling.textContent = 'body {}'
    document.head.append(sibling)

    expect(document.head.querySelectorAll('style[data-plugin="dsh-company-pack"]')).toHaveLength(2)
    const roleBadgeTag = document.head.querySelector<HTMLStyleElement>(
      'style[data-plugin="dsh-company-pack"][data-plugin-css="dsh-company-pack/client/contract/RoleBadge.module.css"]',
    )
    expect(roleBadgeTag).not.toBeNull()
    expect(roleBadgeTag?.textContent).toContain(classMap['wk-role-badge'])
    expect(
      document.head.querySelector(
        'style[data-plugin="dsh-company-pack"][data-plugin-css="dsh-company-pack/client/ui/global.css"][data-company-pack="styles"]',
      ),
    ).not.toBeNull()

    removeOwnedStyles('dsh-company-pack')
    expect(document.head.querySelectorAll('style[data-plugin="dsh-company-pack"]')).toHaveLength(0)
    expect(document.head.querySelectorAll('style[data-plugin-css^="dsh-company-pack/"]')).toHaveLength(0)
    expect(document.head.querySelectorAll('style[data-plugin="other-plugin"]')).toHaveLength(1)

    const globalCode = await runCssPlugin('dsh-css-global-inline', './ui/global.css', globalImporter)
    const globalInject = globalCode.replace(/\nexport \{\};$/, '')
    vm.runInNewContext(globalInject, { document })
    expect(
      document.head.querySelectorAll(
        'style[data-plugin="dsh-company-pack"][data-plugin-css="dsh-company-pack/client/ui/global.css"]',
      ),
    ).toHaveLength(1)
    removeOwnedStyles('dsh-company-pack')
    expect(document.head.querySelectorAll('style[data-plugin-css^="dsh-company-pack/"]')).toHaveLength(0)
    expect(document.head.querySelectorAll('style[data-plugin="other-plugin"]')).toHaveLength(1)
  })
})
