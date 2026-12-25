// @vitest-environment happy-dom
/**
 * 客户端样式完整生命周期单测（DSH 0.3.0 契约）：
 * 1) `installGlobalStyles` 在 Cordis `ctx.effect` 下挂载 `data-plugin` + `data-path` 并在卸载/重复挂载时清理；
 * 2) `tsdown.config.ts` CSS 插件不再在模块工厂执行期插 DOM 节点：CSS Modules / 全局样式正文进入
 *    `meta.stylesheets`（renderer 以 `style[data-plugin][data-path]` 挂载/替换/回收），`?inline` 仍直接导出文本。
 */
import vm from 'node:vm'
import { resolve } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  CLIENT_BUILD_SOURCEMAP,
  clientStylesheetMeta,
  createClientCssPlugins,
  type ClientCssPlugin,
} from '../../../packages/company-pack/tsdown.config.ts'
import { installGlobalStyles } from '../../../packages/company-pack/src/client/contract/global-style-mount.ts'

afterEach(() => {
  vi.unstubAllGlobals()
  document.head.innerHTML = ''
})

async function runCssPlugin(
  plugins: readonly ClientCssPlugin[],
  name: string,
  source: string,
  importer: string,
): Promise<string> {
  const plugin = plugins.find(entry => entry.name === name)
  if (plugin === undefined) throw new Error(`Missing CSS plugin: ${name}`)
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
      'style[data-plugin="dsh-company-pack"][data-path="src/client/ui/global.css"][data-company-pack="styles"]',
    )
    expect(mounted).toHaveLength(1)
    const old = mounted[0]
    await first.dispose()
    expect(document.head.querySelectorAll('style[data-plugin="dsh-company-pack"]')).toHaveLength(0)

    const second = ctx.plugin(plugin)
    await second
    const remounted = document.head.querySelectorAll<HTMLStyleElement>(
      'style[data-plugin="dsh-company-pack"][data-path="src/client/ui/global.css"][data-company-pack="styles"]',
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

  it('tsdown CSS plugins emit DSH 0.3.0 meta.stylesheets without DOM injection; ?inline still exports text', async () => {
    expect(CLIENT_BUILD_SOURCEMAP).toBe(false)
    const build = createClientCssPlugins()

    // CSS Modules: pure class-map export; compiled CSS goes into the build-time stylesheet registry.
    const moduleImporter = resolve('packages/company-pack/lib/types/client/contract/RoleBadge.js')
    const moduleCode = await runCssPlugin(build.plugins, 'dsh-css-modules-inline', './RoleBadge.module.css', moduleImporter)
    expect(moduleCode.startsWith('export default ')).toBe(true)
    expect(moduleCode).not.toContain('document.createElement')
    const classMap = JSON.parse(moduleCode.slice('export default '.length).replace(/;$/, '')) as Record<string, string>
    expect(classMap['wk-role-badge']).toMatch(/^[A-Za-z0-9_-]+_wk-role-badge$/)
    const moduleStylePath = 'src/client/contract/RoleBadge.module.css'
    expect(build.styles.get(moduleStylePath)).toContain(`.${classMap['wk-role-badge']}`)
    expect(document.head.querySelectorAll('style[data-plugin="dsh-company-pack"]')).toHaveLength(0)

    // ?inline stays a text export and never registers a renderer-owned stylesheet.
    const globalImporter = resolve('packages/company-pack/lib/types/client/index.js')
    const inlineCode = await runCssPlugin(build.plugins, 'dsh-css-text-inline', './ui/global.css?inline', globalImporter)
    const inlinePrefix = 'export default '
    expect(inlineCode.startsWith(inlinePrefix)).toBe(true)
    const minifiedGlobalCss = JSON.parse(inlineCode.slice(inlinePrefix.length).replace(/;$/, '')) as string
    expect(minifiedGlobalCss).toContain(':root[data-wk-role]')
    expect(build.styles.has('src/client/ui/global.css')).toBe(false)

    // The metadata snippet is the module-registration contract the renderer consumes.
    const snippet = clientStylesheetMeta(build.styles)
    expect(snippet.startsWith(', meta: () => ({ stylesheets: {')).toBe(true)
    expect(snippet).not.toContain('data-plugin-css')
    // 发布字节可复现：styles Map 的插入序受并行 load 影响，meta 必须按 path 排序输出。
    const unsorted = clientStylesheetMeta(new Map([['z.css', '.z{}'], ['a.css', '.a{}']]))
    expect(unsorted.indexOf('"a.css"')).toBeLessThan(unsorted.indexOf('"z.css"'))
    const holder = vm.runInNewContext(`({${snippet.slice(2)}})`) as {
      meta: () => { stylesheets: Record<string, { text: (context: { asset: (ref: string) => string }) => string }> }
    }
    const sheets = holder.meta().stylesheets
    expect(sheets[moduleStylePath]?.text({ asset: ref => ref })).toContain(classMap['wk-role-badge'])

    // A plain (non-inline) stylesheet joins the same metadata registry and still never touches the DOM.
    const globalCode = await runCssPlugin(build.plugins, 'dsh-css-global-inline', './ui/global.css', globalImporter)
    expect(globalCode).toBe('export {};')
    expect(build.styles.get('src/client/ui/global.css')).toContain(':root[data-wk-role]')
    expect(document.head.querySelectorAll('style[data-plugin="dsh-company-pack"]')).toHaveLength(0)

    // The one explicit global style mount is effect-owned and uses the same data-plugin/data-path coordinates.
    installGlobalStyles(minifiedGlobalCss)()
    expect(document.head.querySelectorAll('style[data-plugin="dsh-company-pack"]')).toHaveLength(0)
  })
})
