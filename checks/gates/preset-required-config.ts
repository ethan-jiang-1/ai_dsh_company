// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { flattenCordisRows, loadCordisYaml } from '../../tools/lib/core/repo-markdown.ts'
import { roles, supportPresets } from './presets.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 3-bis. preset / bundle 行 schema 必填字段门禁（preset-required-config，2026-10-09 N4 立；BUG-831 加固）──
// 复发依据（已实地复发）：postmortem 0001（preset 挂载失败、用户浏览器里才发现）。
// 判据源 = vendor committed 生成物 `docs/config-catalog.md`（递归展开 `export interface Config extends ...`
// 及 `Omit<Parent, ...>`）并用对应源码 Schemastery `Config` 排除显式带 `.default(` 的字段（如 tool-present.maxFiles）。
// 解析器 = 共享 `loadCordisYaml` / `flattenCordisRows`（零手搓 YAML 行正则）；覆盖全部 6 高管、5 support preset
// 与 `cordis.patch.yml` 的 `- insert:` 行，连同完全缺少 `config:` 的必填插件行一并校验。
// 负例留证 2026-10-09：删 ceo 行 `sampleOverCapGlobResults: false` → preset-required-config 红 + preset-smoke 红；还原 → 双绿。
// 负例留证 2026-12-20（BUG-831）：删 `tool-subagent` 的 `provider:`、删 support preset 必填项、或整块移除 `config:` → 均真红；
//   删除 preset 文件 → 报「缺失」不抛异常中断 runner。

interface ParsedInterface {
  readonly required: readonly string[]
  readonly parents: readonly string[]
}

function splitTopLevelCommas(ext: string): string[] {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const ch of ext) {
    if (ch === '<') depth += 1
    else if (ch === '>' && depth > 0) depth -= 1
    if (ch === ',' && depth === 0) {
      if (current.trim() !== '') parts.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  if (current.trim() !== '') parts.push(current.trim())
  return parts
}

function defaultedFieldsFromSource(sourcePath: string): ReadonlySet<string> {
  if (!existsSync(sourcePath)) return new Set()
  const text = readFileSync(sourcePath, 'utf8')
  const match = /export const Config(?:\s*:\s*[^=]+)?\s*=\s*z\.object\(\{([\s\S]*?)\n\}\)/.exec(text)
  if (match?.[1] === undefined) return new Set()
  const defaulted = new Set<string>()
  const fieldRe = /^ {2}([A-Za-z_][A-Za-z0-9_]*)\s*:\s*([\s\S]*?)(?=,\n {2}[A-Za-z_][A-Za-z0-9_]*\s*:|\n*$)/gm
  for (const [, fieldName, body] of match[1].matchAll(fieldRe)) {
    if (fieldName !== undefined && body !== undefined && body.includes('.default(') && !body.includes('.required()')) {
      defaulted.add(fieldName)
    }
  }
  return defaulted
}

function parseCatalogRequired(root: string): Map<string, string[]> {
  const catalogPath = join(root, 'vendor/dsh/docs/config-catalog.md')
  const requiredByPkg = new Map<string, string[]>()
  if (!existsSync(catalogPath)) return requiredByPkg
  const catalog = readFileSync(catalogPath, 'utf8')
  const blockRe = /<!-- BEGIN GENERATED config-catalog:(@\S+) -->([\s\S]*?)<!-- END GENERATED config-catalog:\1 -->/g
  for (const [, pkg, body] of catalog.matchAll(blockRe)) {
    if (pkg === undefined || body === undefined) continue
    const fence = /```ts config-catalog\n([\s\S]*?)```/.exec(body)
    if (fence?.[1] === undefined) continue
    const interfaces = new Map<string, ParsedInterface>()
    const ifaceRe = /^export interface ([A-Za-z_][A-Za-z0-9_]*)(?:\s+extends\s+([^{]+))?\s*\{\n?([\s\S]*?)^\}/gm
    for (const [, name, ext, inner] of fence[1].matchAll(ifaceRe)) {
      if (name === undefined || inner === undefined) continue
      const required: string[] = []
      for (const line of inner.split('\n')) {
        const m = /^ {2}(?:readonly\s+)?([A-Za-z_][A-Za-z0-9_]*):/.exec(line)
        if (m?.[1] !== undefined) required.push(m[1])
      }
      const parents = ext === undefined ? [] : splitTopLevelCommas(ext)
      interfaces.set(name, { required, parents })
    }
    const collect = (name: string, seen = new Set<string>()): string[] => {
      if (seen.has(name)) return []
      seen.add(name)
      const info = interfaces.get(name)
      if (info === undefined) return []
      const fields = [...info.required]
      for (const parent of info.parents) {
        const simple = /^([A-Za-z_][A-Za-z0-9_]*)$/.exec(parent)?.[1]
        if (simple !== undefined) {
          fields.push(...collect(simple, seen))
          continue
        }
        const omit = /^Omit<([A-Za-z_][A-Za-z0-9_]*),\s*([^>]+)>$/.exec(parent)
        if (omit?.[1] !== undefined && omit[2] !== undefined) {
          const omitted = new Set([...omit[2].matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1]))
          fields.push(...collect(omit[1], seen).filter(field => !omitted.has(field)))
        }
      }
      return [...new Set(fields)]
    }
    const rawRequired = collect('Config')
    if (rawRequired.length === 0) continue
    const sourceRel = /- `source`: \[`([^`]+)`\]/.exec(body)?.[1]
    const defaulted = sourceRel === undefined
      ? new Set<string>()
      : defaultedFieldsFromSource(join(root, 'vendor/dsh', sourceRel))
    const strictRequired = rawRequired.filter(field => !defaulted.has(field))
    if (strictRequired.length > 0) requiredByPkg.set(pkg, strictRequired)
  }
  return requiredByPkg
}

function collectInsertRows(operations: unknown): ReturnType<typeof flattenCordisRows> {
  if (!Array.isArray(operations)) return []
  const inserts = operations.filter((item): item is { readonly insert: unknown[] } => (
    item !== null && typeof item === 'object' && 'insert' in item && Array.isArray((item as { insert?: unknown }).insert)
  ))
  return flattenCordisRows(inserts)
}

export function run({ root, ok, fail }: GateContext): void {
  // 空转下限：6 高管 + 5 support preset + cordis.patch.yml 的必填插件行总数不应莫名缩水。
  const MIN_EXPECTED_CONFIG_ROWS = 40
  const presetRequired = parseCatalogRequired(root)
  if (presetRequired.size === 0) {
    fail('preset-required-config', '解析不出 vendor docs/config-catalog.md 的必填字段（判据源没了：catalog 格式改了还是文件被移走了？）')
    return
  }
  if (!presetRequired.has('@deepseek-ai/dsh-tool-subagent')) {
    fail('preset-required-config', 'config-catalog 解析未覆盖 @deepseek-ai/dsh-tool-subagent（extends 解析退化）')
    return
  }

  const targets: Array<{ readonly label: string; readonly file: string; readonly insertOnly: boolean }> = [
    ...[...roles, ...supportPresets].map(id => ({
      label: id,
      file: join(root, 'packages/company-pack/presets', id, 'agent.cordis.yml'),
      insertOnly: false,
    })),
    {
      label: 'cordis.patch.yml',
      file: join(root, 'packages/company-pack/cordis.patch.yml'),
      insertOnly: true,
    },
  ]

  const missing: string[] = []
  let checkedRows = 0
  for (const target of targets) {
    if (!existsSync(target.file)) {
      fail('preset-required-config', `${target.label} 配置文件缺失：${target.file}`)
      return
    }
    let parsed: unknown
    try {
      parsed = loadCordisYaml(readFileSync(target.file, 'utf8'))
    } catch (error) {
      fail('preset-required-config', `${target.label} YAML 解析失败：${error instanceof Error ? error.message : String(error)}`)
      return
    }
    const rows = target.insertOnly ? collectInsertRows(parsed) : flattenCordisRows(parsed)
    for (const row of rows) {
      if (typeof row.name !== 'string' || row.disabled === true) continue
      const required = presetRequired.get(row.name)
      if (required === undefined) continue
      checkedRows += 1
      const cfg = row.config !== null && typeof row.config === 'object' && !Array.isArray(row.config)
        ? row.config as Record<string, unknown>
        : {}
      const lacked = required.filter(field => !Object.hasOwn(cfg, field) || cfg[field] === null || cfg[field] === undefined)
      if (lacked.length > 0) {
        const rowId = typeof row.id === 'string' ? row.id : '(unnamed)'
        missing.push(`${target.label}: ${rowId} (${row.name}) 缺 ${lacked.join(', ')}`)
      }
    }
  }

  if (checkedRows < MIN_EXPECTED_CONFIG_ROWS) {
    fail(
      'preset-required-config',
      `只识别到 ${String(checkedRows)} 个必填 schema 插件行（期望 ≥${String(MIN_EXPECTED_CONFIG_ROWS)}）——解析退化了，门禁可能在空转`,
    )
    return
  }
  if (missing.length > 0) {
    fail(
      'preset-required-config',
      `这些 preset/bundle 行的 config 漏 schema 必填字段（挂载时整份组合失败且 UI 静默——事故 0001 复原）：${missing.join('；')}`,
    )
    return
  }
  ok(
    `preset-required-config ×${String(checkedRows)} 行`
    + `（${String(roles.length)} 高管 + ${String(supportPresets.length)} support + cordis.patch.yml，必填字段齐——判据 = vendor config-catalog + Schemastery）`,
  )
}
