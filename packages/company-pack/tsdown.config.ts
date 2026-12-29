// 本包的双半构建（host 半 + client 半）。
// 为什么不用 vendor 的 `clientBundle` 助手：它按 `packages/*/*/package.json` 找包（vendor
// monorepo 布局），本包在 `packages/company-pack/` 一层，助手会报
// "no packages/*/*/package.json declares the name dsh-company-pack"。
// 因此照抄它的关键产物契约（packages/client/tsdown.client.ts）：
//   - `fixedExtension: false` → 在 `type: module` 包里也产出 lib/index.js / lib/client.js；
//   - client 半必须包 `window.__ModuleLoader__.load({id, factory})` 外壳（否则浏览器加载不了）；
//   - 外置规则：`react/jsx-runtime` 与共享 client 包留作 require（模块表回答），其余内联。
// 前置：先 `tsc -b packages/company-pack` 产出 lib/types/**（含 lib/types/client/index.js）。
// ⚠ 别用 `tsc -p tsconfig.json`：solution root 上它是**静默 no-op**（见 tsconfig.json 注释）。
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, relative, resolve as resolvePath, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { transform } from 'lightningcss'
import { defineConfig } from 'tsdown'

const shared = {
  outDir: 'lib',
  dts: false,
  // 2026-11-17 C13 BUG-220：tarball 不带 .map（`files` 只收运行时 JS），sourcemap 会让 bundle
  // 尾部留下指向包内不存在文件的 sourceMappingURL。调试需要时在仓库构建里临时改回即可。
  sourcemap: false,
  clean: false,
  target: 'es2024',
  fixedExtension: false,
} as const

const PACKAGE_ID = 'dsh-company-pack'
const PACKAGE_ROOT = resolvePath(
  import.meta.url.startsWith('file:')
    ? dirname(fileURLToPath(import.meta.url))
    : resolvePath('packages/company-pack'),
)
const SOURCE_ROOT = resolvePath(
  PACKAGE_ROOT,
  'src',
)
const TYPES_MARKER = `${sep}lib${sep}types${sep}`
const CSS_VIRTUAL_PREFIX = '\0dsh-css:'
const GLOBAL_CSS_VIRTUAL_PREFIX = '\0dsh-global-css:'
const INLINE_CSS_VIRTUAL_PREFIX = '\0dsh-inline-css:'
const CSS_VIRTUAL_SUFFIX = '.mjs'
const INLINE_CSS_QUERY = '?inline'

/** 客户端 `tsdown` 构建的 CSS 内联插件契约（供配置与样式生命周期单测共用）。 */
export interface ClientCssPlugin {
  readonly name: string
  resolveId(source: string, importer: string | undefined): string | null
  load(this: { addWatchFile(id: string): void }, virtualId: string): Promise<string | null>
}

/** 客户端 `tsdown` 产物是否输出 sourcemap（守 BUG-220 契约，恒为 `false`）。 */
export const CLIENT_BUILD_SOURCEMAP = shared.sourcemap

function sourceAssetPath(source: string, importer: string): string {
  if (!source.startsWith('.') && !isAbsolute(source)) return createRequire(importer).resolve(source)
  const emitted = resolvePath(dirname(importer), source)
  if (existsSync(emitted)) return emitted
  const boundary = emitted.indexOf(TYPES_MARKER)
  if (boundary < 0) return emitted
  return resolvePath(emitted.slice(0, boundary), 'src', emitted.slice(boundary + TYPES_MARKER.length))
}

/** Stylesheet path within the owning package (DSH 0.3.0 `meta.stylesheets` key / renderer `data-path`). */
function stylePathOf(fileId: string): string {
  const rel = relative(PACKAGE_ROOT, fileId).split(sep).join('/')
  if (rel !== '' && !rel.startsWith('..') && !isAbsolute(rel)) return rel.replace(/^lib\/types\//, 'src/')
  return fileId
}

/** Render the DSH 0.3.0 client-module `meta.stylesheets` snippet for the styles collected during this build. */
export function clientStylesheetMeta(styles: ReadonlyMap<string, string>): string {
  // tsdown 的 CSS load 顺序随并行调度变化；meta.stylesheets 若按 Map 插入序输出，两个
  // 同源构建会得到不同的 client.js/tarball（2026-12-25 实测）。按 path 排序，使发布字节可复现。
  const entries = [...styles.entries()]
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([path, css]) => (
    `${JSON.stringify(path)}: { text: () => ${JSON.stringify(css)} }`
    ))
  return entries.length === 0 ? '' : `, meta: () => ({ stylesheets: {${entries.join(',')}} })`
}

/** Result of the company-pack CSS tsdown plugins for one build. */
export interface ClientCssPluginSet {
  readonly plugins: readonly ClientCssPlugin[]
  readonly styles: ReadonlyMap<string, string>
}

/**
 * 客户端 CSS 插件集（DSH 0.3.0 契约）：CSS 不再在模块工厂执行期插 DOM 节点，
 * 而是把编译后的正文交给模块注册 `meta.stylesheets`，由 renderer 以
 * `style[data-plugin][data-path]` 统一挂载/替换/回收；`?inline` 仍直接导出文本。
 */
export function createClientCssPlugins(): ClientCssPluginSet {
  const styles = new Map<string, string>()
  const plugins: readonly ClientCssPlugin[] = [
    {
      name: 'dsh-css-modules-inline',
      resolveId(source: string, importer: string | undefined) {
        if (!source.endsWith('.module.css')) return null
        const abs = importer !== undefined ? sourceAssetPath(source, importer) : source
        return CSS_VIRTUAL_PREFIX + abs + CSS_VIRTUAL_SUFFIX
      },
      async load(virtualId: string) {
        if (!virtualId.startsWith(CSS_VIRTUAL_PREFIX)) return null
        const fileId = virtualId.slice(CSS_VIRTUAL_PREFIX.length, -CSS_VIRTUAL_SUFFIX.length)
        this.addWatchFile(fileId)
        const raw = await readFile(fileId)
        const { code, exports: cssExports } = transform({
          filename: fileId,
          code: raw,
          cssModules: { pattern: '[hash]_[local]' },
          minify: true,
        })
        const classMap: Record<string, string> = {}
        const exportEntries = Object.entries(cssExports ?? {})
          .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
        for (const [local, exp] of exportEntries) classMap[local] = exp.name
        styles.set(stylePathOf(fileId), code.toString())
        return `export default ${JSON.stringify(classMap)};`
      },
    },
    {
      name: 'dsh-css-text-inline',
      resolveId(source: string, importer: string | undefined) {
        if (!source.endsWith(`.css${INLINE_CSS_QUERY}`)) return null
        const stylesheet = source.slice(0, -INLINE_CSS_QUERY.length)
        const abs = importer !== undefined ? sourceAssetPath(stylesheet, importer) : stylesheet
        return INLINE_CSS_VIRTUAL_PREFIX + abs + CSS_VIRTUAL_SUFFIX
      },
      async load(virtualId: string) {
        if (!virtualId.startsWith(INLINE_CSS_VIRTUAL_PREFIX)) return null
        const fileId = virtualId.slice(INLINE_CSS_VIRTUAL_PREFIX.length, -CSS_VIRTUAL_SUFFIX.length)
        this.addWatchFile(fileId)
        const raw = await readFile(fileId)
        const { code } = transform({ filename: fileId, code: raw, minify: true })
        return `export default ${JSON.stringify(code.toString())};`
      },
    },
    {
      name: 'dsh-css-global-inline',
      resolveId(source: string, importer: string | undefined) {
        if (!source.endsWith('.css') || source.endsWith('.module.css')) return null
        const abs = importer !== undefined ? sourceAssetPath(source, importer) : source
        return GLOBAL_CSS_VIRTUAL_PREFIX + abs + CSS_VIRTUAL_SUFFIX
      },
      async load(virtualId: string) {
        if (!virtualId.startsWith(GLOBAL_CSS_VIRTUAL_PREFIX)) return null
        const fileId = virtualId.slice(GLOBAL_CSS_VIRTUAL_PREFIX.length, -CSS_VIRTUAL_SUFFIX.length)
        this.addWatchFile(fileId)
        const raw = await readFile(fileId)
        const { code } = transform({ filename: fileId, code: raw, minify: true })
        styles.set(stylePathOf(fileId), code.toString())
        return 'export {};'
      },
    },
  ]
  return { plugins, styles }
}

const STYLE_META_MARKER = '/*__dshCompanyPackStyles__*/'

const clientStyleBuild = createClientCssPlugins()
/** 兼容现有测试/工具直接取插件数组的导出。 */
export const clientCssPlugins: readonly ClientCssPlugin[] = clientStyleBuild.plugins

export default defineConfig([
  {
    ...shared,
    name: PACKAGE_ID,
    entry: { index: 'lib/types/index.js' },
    format: 'esm',
    platform: 'node',
    // zod is a peer shared with @deepseek-ai/dsh-storage-domain; bundling it would create a
    // second schema instance. Keep it require-able from the profile.
    external: [/^@deepseek-ai\//, /^zod(\/|$)/],
  },
  {
    ...shared,
    name: `${PACKAGE_ID}/client`,
    entry: { client: 'lib/types/client/index.js' },
    format: 'cjs',
    platform: 'browser',
    // 只外置"浏览器模块表能回答"的：react 运行时与 DSH 的 client/api 模块（baseline +
    // 动态行）。其余（如 zod）必须内联——留成 require 会在浏览器里抛错（tsdown 默认会把
    // package.json 的 dependencies 当 external，所以要显式拉回来）。
    external: ['react', 'react/jsx-runtime', 'react-dom', /^@deepseek-ai\/dsh-client-/, /^@deepseek-ai\/dsh-api-/],
    plugins: [
      ...clientCssPlugins,
      {
        name: 'dsh-company-client-style-meta',
        renderChunk(code: string) {
          const index = code.indexOf(STYLE_META_MARKER)
          if (index < 0 || code.indexOf(STYLE_META_MARKER, index + STYLE_META_MARKER.length) !== -1) {
            throw new Error('tsdown: dsh-company-pack: missing or repeated client style metadata marker')
          }
          return code.slice(0, index)
            + clientStylesheetMeta(clientStyleBuild.styles)
            + code.slice(index + STYLE_META_MARKER.length)
        },
      },
    ],
    outputOptions: {
      entryFileNames: 'client.js',
      banner: `window.__ModuleLoader__.load({ id: ${JSON.stringify(PACKAGE_ID)}, factory: (require) => {`,
      intro: 'var module = { exports: {} }; var exports = module.exports;',
      footer: `return module.exports; }${STYLE_META_MARKER} });`,
    },
  },
])
