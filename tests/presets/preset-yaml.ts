/**
 * tests/presets 的 YAML 读取缝：preset YAML → 顶层 plugin 行（含嵌套 group）。
 *
 * 为什么单独成文件：P1 起模型 spec 与组合 spec 共用；不要把 `!!js` schema/导航逻辑各抄一份。
 * 不是 spec，不进入 `pnpm test` 的发现面；只被 spec import。
 *
 * 注意：`config` 在 group 行上是**数组**（子行），在普通行上是对象。`flattenPlugins` 只对数组递归，
 * 不对普通 config 对象递归——否则会把 `tool-subagent.config` 当成组。
 */
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { isCordisJsExpr, loadCordisYamlPreservingJs } from '../../tools/lib/core/repo-markdown.ts'

const yaml = createRequire(join(ROOT, 'vendor/dsh/package.json'))('js-yaml') as {
  load(text: string, options?: unknown): unknown
  Type: new (tag: string, options: { kind: string; construct: (data: string) => string }) => unknown
  DEFAULT_SCHEMA: { extend(types: unknown[]): unknown }
}

/** DSH 的 preset 用 `!!js` 表达式；测试只把它当字符串，不求值。 */
const YAML_SCHEMA = yaml.DEFAULT_SCHEMA.extend([
  new yaml.Type('tag:yaml.org,2002:js', { kind: 'scalar', construct: data => data }),
])

export interface PresetPlugin {
  readonly id?: string
  readonly name?: string
  readonly config?: unknown
  readonly [key: string]: unknown
}

export interface PresetDoc {
  readonly id: string
  readonly plugins: readonly PresetPlugin[]
  readonly raw: string
  /** preset 行自己的 description（模型可见的 profile 描述；BUG-051 的文案守卫读它）。 */
  readonly description?: string
}

interface PresetFile {
  readonly insert?: readonly {
    readonly name?: string
    readonly config?: { readonly id?: string; readonly description?: string; readonly plugins?: readonly PresetPlugin[] }
  }[]
}

/** 读一个 preset 的声明文件，返回 `config.plugins`（不递归展开）。 */
export function loadPresetDoc(id: string): PresetDoc {
  const path = join(ROOT, 'packages/company-pack/presets', id, 'agent.cordis.yml')
  const raw = readFileSync(path, 'utf8')
  const docs = yaml.load(raw, { schema: YAML_SCHEMA }) as readonly PresetFile[] | null
  return extractPresetDoc(id, docs, raw)
}

/**
 * 读一个 preset，但把 `!!js` 保留为 `{ __jsExpr }` 节点（供席位路由等表达式断言）。
 * 其余普通字段与 `loadPresetDoc` 相同。
 */
export function loadPresetDocWithExpressions(id: string): PresetDoc {
  const path = join(ROOT, 'packages/company-pack/presets', id, 'agent.cordis.yml')
  const raw = readFileSync(path, 'utf8')
  const docs = loadCordisYamlPreservingJs(raw) as readonly PresetFile[] | null
  return extractPresetDoc(id, docs, raw)
}

function extractPresetDoc(id: string, docs: readonly PresetFile[] | null, raw: string): PresetDoc {
  const row = docs?.[0]?.insert?.find(item => item?.name === '@deepseek-ai/dsh-agent-preset')
  if (row?.config?.id !== id) throw new Error(`${id}: 缺 dsh-agent-preset 行或 config.id 不匹配`)
  if (!Array.isArray(row.config.plugins)) throw new Error(`${id}: config.plugins 不是数组`)
  return {
    id,
    plugins: row.config.plugins,
    raw,
    ...(typeof row.config.description === 'string' ? { description: row.config.description } : {}),
  }
}

/** 只给 preset 行为测试用：按真实 Loader 的 `ctx.get('companySeats')` 语义求一个 `!!js` 值。 */
export interface SeatRouterLike {
  providerFor(seat: string): string
}

export function resolvePresetExpression(value: unknown, companySeats: SeatRouterLike | undefined): unknown {
  if (!isCordisJsExpr(value)) return value
  const ctx = {
    get: (name: string): unknown => (name === 'companySeats' ? companySeats : undefined),
  }
  return runInNewContext(value.__jsExpr, {
    ctx,
    process,
    baseUrl: new URL('file:///'),
  }, { timeout: 1000 })
}

/** 递归展开 group 行（`config` 是数组时才是子行）。 */
export function flattenPlugins(plugins: readonly PresetPlugin[]): PresetPlugin[] {
  const out: PresetPlugin[] = []
  const walk = (rows: readonly PresetPlugin[]): void => {
    for (const row of rows) {
      out.push(row)
      if (Array.isArray(row.config)) walk(row.config as readonly PresetPlugin[])
    }
  }
  walk(plugins)
  return out
}

/** 一个 preset 的全部行（含嵌套 group）。 */
export function allRows(doc: PresetDoc): PresetPlugin[] {
  return flattenPlugins(doc.plugins)
}

/** 按行 id 找一行（含嵌套 group）。 */
export function rowById(doc: PresetDoc, id: string): PresetPlugin | undefined {
  return allRows(doc).find(row => row.id === id)
}

/** 按插件名找行（含嵌套 group；subpath 不归一，调用方自行匹配）。 */
export function rowsNamed(doc: PresetDoc, name: string): PresetPlugin[] {
  return allRows(doc).filter(row => row.name === name)
}

/** 把普通行的 config 读成对象；group 行（数组）返回空对象。 */
export function pluginConfig(row: PresetPlugin | undefined): Record<string, unknown> {
  return row !== undefined && row.config !== null && typeof row.config === 'object' && !Array.isArray(row.config)
    ? row.config as Record<string, unknown>
    : {}
}
