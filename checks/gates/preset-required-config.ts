// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readFileSync, readdirSync } from 'node:fs'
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

/** Extract the balanced body of `Config = (z|Schema).object({ ... })` (handles nested objects, BUG-1056). */
function extractConfigObjectBody(text: string): string | undefined {
  const header = /(?:export\s+const|static)\s+Config(?:\s*:\s*[^=]+)?\s*=\s*(?:z|Schema)\.object\(\{/.exec(text)
  if (header === null) return undefined
  const bodyStart = header.index + header[0].length
  let depth = 1
  let quote: string | null = null
  let escaped = false
  for (let i = bodyStart; i < text.length; i += 1) {
    const ch = text[i] ?? ''
    if (quote !== null) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i += 1
      continue
    }
    if (ch === '/' && text[i + 1] === '*') {
      i += 2
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) i += 1
      i += 1
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue }
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return text.slice(bodyStart, i)
    }
  }
  return undefined
}

/**
 * Split top-level property entries inside a `z.object({ ... })` body.
 * Strips contents inside `{...}`/`[...]`/`(...)` while keeping empty outer delimiters so
 * depth-0 `.default()`/`.volatile()`/`.required()` still match (BUG-1056).
 */
function topLevelSchemaFields(body: string): Array<{ readonly name: string; readonly topLevel: string }> {
  const fields: Array<{ readonly name: string; readonly topLevel: string }> = []
  let depth = 0
  let currentName: string | undefined
  let topLevelBuf = ''
  let quote: string | null = null
  let escaped = false
  const flush = (): void => {
    if (currentName === undefined) return
    fields.push({ name: currentName, topLevel: topLevelBuf })
    currentName = undefined
    topLevelBuf = ''
  }
  for (let i = 0; i < body.length; i += 1) {
    const ch = body[i] ?? ''
    if (quote !== null) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '/' && body[i + 1] === '/') {
      while (i < body.length && body[i] !== '\n') i += 1
      continue
    }
    if (ch === '/' && body[i + 1] === '*') {
      i += 2
      while (i < body.length && !(body[i] === '*' && body[i + 1] === '/')) i += 1
      i += 1
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue }
    if (currentName === undefined && depth === 0) {
      const m = /^[ \t]*([A-Za-z_][A-Za-z0-9_]*)\s*:/.exec(body.slice(i))
      if (m?.[1] !== undefined) {
        currentName = m[1]
        i += m[0].length - 1
        continue
      }
      if (!/\s/.test(ch)) {
        while (i < body.length && body[i] !== '\n') i += 1
      }
      continue
    }
    if (ch === '{' || ch === '[' || ch === '(') {
      if (depth === 0) topLevelBuf += ch
      depth += 1
    } else if (ch === '}' || ch === ']' || ch === ')') {
      depth = Math.max(0, depth - 1)
      if (depth === 0) topLevelBuf += ch
    } else if (ch === ',' && depth === 0) {
      flush()
    } else if (depth === 0) {
      topLevelBuf += ch
    }
  }
  flush()
  return fields
}

function defaultedFieldsFromSource(sourcePath: string): ReadonlySet<string> {
  if (!existsSync(sourcePath)) return new Set()
  const body = extractConfigObjectBody(readFileSync(sourcePath, 'utf8'))
  if (body === undefined) return new Set()
  const defaulted = new Set<string>()
  for (const field of topLevelSchemaFields(body)) {
    // Only inspect the field's OWN depth-0 modifiers (outside nested object/array/call bodies, BUG-1056).
    const surface = field.topLevel
    if ((surface.includes('.default()') || surface.includes('.volatile()')) && !surface.includes('.required()')) {
      defaulted.add(field.name)
    }
  }
  return defaulted
}

function parseInterfacesFromText(text: string): Map<string, ParsedInterface> {
  const interfaces = new Map<string, ParsedInterface>()
  const ifaceRe = /^export interface ([A-Za-z_][A-Za-z0-9_]*)(?:\s+extends\s+([^{]+))?\s*\{\n?([\s\S]*?)^\}/gm
  for (const [, name, ext, inner] of text.matchAll(ifaceRe)) {
    if (name === undefined || inner === undefined) continue
    const required: string[] = []
    for (const line of inner.split('\n')) {
      const m = /^ {2}(?:readonly\s+)?([A-Za-z_][A-Za-z0-9_]*):/.exec(line)
      if (m?.[1] !== undefined && !/\bVolatile\s*</.test(line)) required.push(m[1])
    }
    const parents = ext === undefined ? [] : splitTopLevelCommas(ext)
    interfaces.set(name, { required, parents })
  }
  return interfaces
}

function collectInterfaceFields(
  name: string,
  interfaces: ReadonlyMap<string, ParsedInterface>,
  seen = new Set<string>(),
): string[] {
  if (seen.has(name)) return []
  seen.add(name)
  const info = interfaces.get(name)
  if (info === undefined) return []
  const fields = [...info.required]
  for (const parent of info.parents) {
    const simple = /^([A-Za-z_][A-Za-z0-9_]*)$/.exec(parent)?.[1]
    if (simple !== undefined) {
      fields.push(...collectInterfaceFields(simple, interfaces, seen))
      continue
    }
    const omit = /^Omit<([A-Za-z_][A-Za-z0-9_]*),\s*([^>]+)>$/.exec(parent)
    if (omit?.[1] !== undefined && omit[2] !== undefined) {
      const omitted = new Set([...omit[2].matchAll(/['"]([^'"]+)['"]/g)].map(m => m[1]))
      fields.push(...collectInterfaceFields(omit[1], interfaces, seen).filter(field => !omitted.has(field)))
    }
  }
  return [...new Set(fields)]
}

export function requiredFieldsFromSchemaSource(text: string): string[] {
  const body = extractConfigObjectBody(text)
  if (body === undefined) return []
  const fields: string[] = []
  for (const field of topLevelSchemaFields(body)) {
    const surface = field.topLevel
    if (surface.includes('.required()') && !surface.includes('.default()')) fields.push(field.name)
  }
  return [...new Set(fields)]
}

export { defaultedFieldsFromSource }

function parseCatalogRequired(root: string): Map<string, string[]> {
  const catalogPath = join(root, 'vendor/dsh/docs/config-catalog.md')
  const requiredByPkg = new Map<string, string[]>()
  if (!existsSync(catalogPath)) return requiredByPkg
  const catalog = readFileSync(catalogPath, 'utf8')
  const blockRe = /<!-- BEGIN GENERATED config-catalog:(@\S+) -->([\s\S]*?)<!-- END GENERATED config-catalog:\1 -->/g
  const blocks = [...catalog.matchAll(blockRe)]
  const globalInterfaces = new Map<string, ParsedInterface>()
  for (const [, , body] of blocks) {
    if (body === undefined) continue
    const fence = /```ts config-catalog\n([\s\S]*?)```/.exec(body)
    if (fence?.[1] === undefined) continue
    for (const [name, info] of parseInterfacesFromText(fence[1])) globalInterfaces.set(name, info)
  }
  let vendorFiles: string[] | undefined
  const readVendorFile = (() => {
    const cache = new Map<string, string>()
    return (file: string): string => {
      const cached = cache.get(file)
      if (cached !== undefined) return cached
      const text = readFileSync(file, 'utf8')
      cache.set(file, text)
      return text
    }
  })()
  const listVendorFiles = (): readonly string[] => {
    if (vendorFiles !== undefined) return vendorFiles
    const out: string[] = []
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === 'lib' || entry.name === 'dist') continue
        const full = join(dir, entry.name)
        if (entry.isDirectory()) walk(full)
        else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) out.push(full)
      }
    }
    walk(join(root, 'vendor/dsh/packages'))
    vendorFiles = out
    return out
  }
  const findDeclarationText = (name: string): string | undefined => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`^export (?:interface|type) ${escaped}\\b`, 'm')
    for (const file of listVendorFiles()) {
      const text = readVendorFile(file)
      if (re.test(text)) return `${text}\n/*__file:${file}*/`
    }
    return undefined
  }
  const fieldsForAliasName = (name: string, extraText?: string): string[] => {
    const local = extraText === undefined ? undefined : parseInterfacesFromText(extraText)
    const localFields = local === undefined ? [] : collectInterfaceFields(name, local)
    if (localFields.length > 0) return localFields
    const globalFields = collectInterfaceFields(name, globalInterfaces)
    if (globalFields.length > 0) return globalFields
    const text = findDeclarationText(name)
    if (text === undefined) return []
    const parsed = parseInterfacesFromText(text)
    const direct = collectInterfaceFields(name, parsed)
    if (direct.length > 0) return direct
    const aliasLine = new RegExp(`^export type ${name} = (.+)$`, 'm').exec(text)?.[1]?.trim()
    if (aliasLine === undefined) return []
    const names = aliasLine.split('|').map(part => part.trim()).filter(part => /^[A-Za-z_][A-Za-z0-9_]*$/.test(part))
    if (names.length === 0) return []
    const branchSets = names.map(branch => collectInterfaceFields(branch, parsed)).filter(fields => fields.length > 0)
    if (branchSets.length === 0) return []
    return (branchSets[0] ?? []).filter(field => branchSets.every(fields => fields.includes(field)))
  }
  for (const [, pkg, body] of blocks) {
    if (pkg === undefined || body === undefined) continue
    const fence = /```ts config-catalog\n([\s\S]*?)```/.exec(body)
    if (fence?.[1] === undefined) continue
    const interfaces = parseInterfacesFromText(fence[1])
    let rawRequired = collectInterfaceFields('Config', interfaces)
    if (rawRequired.length === 0) {
      const typeAlias = /^export type Config = (.+)$/m.exec(fence[1])?.[1]?.trim()
      if (typeAlias !== undefined && /^[A-Za-z_][A-Za-z0-9_]*(?:\s*\|\s*[A-Za-z_][A-Za-z0-9_]*)*$/.test(typeAlias)) {
        const names = typeAlias.split('|').map(part => part.trim()).filter(part => part !== '')
        const sets = names.map(name => fieldsForAliasName(name, fence[1])).filter(fields => fields.length > 0)
        if (sets.length > 0) rawRequired = (sets[0] ?? []).filter(field => sets.every(fields => fields.includes(field)))
      }
    }
    const sourceRel = /- `source`: \[`([^`]+)`\]/.exec(body)?.[1]
    const sourcePath = sourceRel === undefined ? undefined : join(root, 'vendor/dsh', sourceRel)
    if (rawRequired.length === 0 && sourcePath !== undefined && existsSync(sourcePath)) {
      rawRequired = requiredFieldsFromSchemaSource(readVendorFile(sourcePath))
    }
    const defaulted = sourcePath === undefined ? new Set<string>() : defaultedFieldsFromSource(sourcePath)
    // BUG-890：Volatile<T> 字段被 interface 扫描整行剔除，但 schema 的 .required().volatile() 仍是必填
    //（speech-to-text 的 defaultProvider）。以 schema 源里的 .required() 补回必填集，再减掉有 default 的。
    const schemaRequired = sourcePath !== undefined && existsSync(sourcePath)
      ? requiredFieldsFromSchemaSource(readVendorFile(sourcePath))
      : []
    const strictRequired = [...new Set([...rawRequired, ...schemaRequired])].filter(field => !defaulted.has(field))
    if (strictRequired.length > 0) requiredByPkg.set(pkg, strictRequired)
  }
  return requiredByPkg
}

function collectPatchRows(operations: unknown): ReturnType<typeof flattenCordisRows> {
  if (!Array.isArray(operations)) return []
  const inserts = operations.filter((item): item is { readonly insert: unknown[] } => (
    item !== null && typeof item === 'object' && 'insert' in item && Array.isArray((item as { insert?: unknown }).insert)
  ))
  const replacements = operations.filter((item): item is Exclude<ReturnType<typeof flattenCordisRows>[number], undefined> => (
    item !== null && typeof item === 'object' && !('insert' in item)
  ))
  return [...replacements, ...flattenCordisRows(inserts)]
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

  const presetsRoot = join(root, 'packages/company-pack/presets')
  const discovered = existsSync(presetsRoot)
    ? readdirSync(presetsRoot, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && existsSync(join(presetsRoot, entry.name, 'agent.cordis.yml')))
      .map(entry => entry.name)
      .sort()
    : []
  const presetIds = [...new Set([...roles, ...supportPresets, ...discovered])]
  const targets: Array<{ readonly label: string; readonly file: string; readonly insertOnly: boolean }> = [
    ...presetIds.map(id => ({
      label: id,
      file: join(presetsRoot, id, 'agent.cordis.yml'),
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
    const rows = target.insertOnly ? collectPatchRows(parsed) : flattenCordisRows(parsed)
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
