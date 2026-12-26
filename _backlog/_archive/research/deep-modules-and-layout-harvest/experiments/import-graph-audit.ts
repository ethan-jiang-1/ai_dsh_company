/**
 * 02-deep-modules-and-layout 消化的只读 import 图证据（2026-12-26）。
 * 跑法（仓库根）：
 *   pnpm exec tsx _backlog/research/deep-modules-and-layout-harvest/experiments/import-graph-audit.ts
 * 无写盘、无网络；不依赖新包，复用 checks/lib/src-layering.ts 的 importSpecifiers 解析器。
 */
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, posix } from 'node:path'
import { fileURLToPath } from 'node:url'
import { importSpecifiers } from '../../../../checks/lib/src-layering.ts'

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '../../../..')
const srcRoot = join(repoRoot, 'packages/company-pack/src')
const testsRoot = join(repoRoot, 'tests')

function walkTs(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) out.push(...walkTs(path))
    else if (/\.(?:ts|tsx)$/.test(entry) && !entry.endsWith('.d.ts')) out.push(path)
  }
  return out.sort()
}

const sourceAbs = walkTs(srcRoot)
const sources = sourceAbs.map(abs => abs.slice(srcRoot.length + 1))
const sourceSet = new Set(sources)
const textOf = new Map(sourceAbs.map(abs => [abs.slice(srcRoot.length + 1), readFileSync(abs, 'utf8')]))
const lines = [...textOf.values()].reduce((n, text) => n + text.split('\n').length - (text.endsWith('\n') ? 1 : 0), 0)

type Edge = { from: string; to: string }
const edges: Edge[] = []
let relativeSpecifiers = 0
let unresolvedRelative = 0
let externalSpecifiers = 0

function resolve(from: string, specifier: string): string | null {
  const target = posix.normalize(posix.join(posix.dirname(from), specifier.split('?')[0] ?? specifier))
  return [target, `${target}.ts`, `${target}.tsx`, `${target}/index.ts`].find(candidate => sourceSet.has(candidate)) ?? null
}

for (const from of sources) {
  for (const { specifier } of importSpecifiers(textOf.get(from) ?? '')) {
    if (!specifier.startsWith('.')) { externalSpecifiers += 1; continue }
    relativeSpecifiers += 1
    const to = resolve(from, specifier)
    if (to === null) { unresolvedRelative += 1; continue }
    edges.push({ from, to })
  }
}

// Whole-src DFS cycle check (all resolved edges, not only client).
const adjacency = new Map<string, string[]>()
for (const { from, to } of edges) {
  if (!adjacency.has(from)) adjacency.set(from, [])
  adjacency.get(from)!.push(to)
}
const state = new Map<string, 0 | 1 | 2>()
const stack: string[] = []
const cycles: string[][] = []
function dfs(node: string): void {
  state.set(node, 1)
  stack.push(node)
  for (const next of adjacency.get(node) ?? []) {
    const s = state.get(next) ?? 0
    if (s === 0) dfs(next)
    else if (s === 1) cycles.push([...stack.slice(stack.indexOf(next)), next])
  }
  stack.pop()
  state.set(node, 2)
}
for (const source of sources) if ((state.get(source) ?? 0) === 0) dfs(source)

function groupOf(rel: string): string {
  const parts = rel.split('/')
  if (parts.length === 1) return 'root'
  if (parts[0] === 'client' || parts[0] === 'host' || parts[0] === 'lib') {
    return parts.length >= 3 ? `${parts[0]}/${parts[1]}` : `${parts[0]}/_top`
  }
  return parts[0]!
}
function topLevelGroup(rel: string): string {
  return rel.split('/')[0] === 'client' ? (rel.split('/').length > 2 ? `client/${rel.split('/')[1]}` : 'client(top)') : groupOf(rel)
}

const groupEdges = new Map<string, number>()
const groupPairs = new Map<string, Set<string>>()
const crossGroupFiles = new Set<string>()
for (const { from, to } of edges) {
  const a = groupOf(from)
  const b = groupOf(to)
  if (a === b) continue
  const sameLayer = a.split('/')[0] === b.split('/')[0] && (a.startsWith('host/') || a.startsWith('lib/'))
  if (!sameLayer) continue
  const key = `${a} -> ${b}`
  groupEdges.set(key, (groupEdges.get(key) ?? 0) + 1)
  if (!groupPairs.has(key)) groupPairs.set(key, new Set())
  groupPairs.get(key)!.add(`${from} -> ${to}`)
  crossGroupFiles.add(from)
  crossGroupFiles.add(to)
}

// tests -> src direct imports
const testFiles = walkTs(testsRoot).filter(file => /\.(?:spec|test)\.tsx?$/.test(file))
let testEdges = 0
const testTargets = new Set<string>()
for (const file of testFiles) {
  for (const { specifier } of importSpecifiers(readFileSync(file, 'utf8'))) {
    if (!specifier.startsWith('.')) continue
    const abs = posix.normalize(join(posix.dirname(file), specifier))
    const marker = '/packages/company-pack/src/'
    if (!abs.includes(marker)) continue
    const rel = abs.split(marker)[1]!
    const hit = [rel, `${rel}.ts`, `${rel}.tsx`, `${rel}/index.ts`].find(candidate => sourceSet.has(candidate))
    if (hit === undefined) continue
    testEdges += 1
    testTargets.add(hit)
  }
}

// Layer 0 contract file consumers (client domains only; contract-internal and client(top) kept as buckets)
const consumers = new Map<string, Set<string>>()
for (const { from, to } of edges) {
  if (!consumers.has(to)) consumers.set(to, new Set())
  consumers.get(to)!.add(topLevelGroup(from))
}
const contractFiles = sources.filter(rel => rel.startsWith('client/contract/'))
const contractWeak = contractFiles
  .map(rel => ({ rel, domains: [...(consumers.get(rel) ?? [])].filter(domain => domain !== 'client/contract').filter(domain => domain !== 'client(top)') }))
  .filter(item => item.domains.length <= 1)

const indexFiles = sources.filter(rel => /\/index\.tsx?$/.test(rel))
const reexportOnly = sources.filter((rel) => {
  const text = (textOf.get(rel) ?? '').trim()
  return text.length > 0 && /^(?:\s*export\s+(?:\*|\{[^}]*\})\s+from\s+['"][^'"]+['"]\s*;?\s*)+$/.test(text)
})

console.log('== sources ==')
console.log(`files=${sources.length} lines=${lines}`)
console.log('== import graph ==')
console.log(`relativeSpecifiers=${relativeSpecifiers} resolvedEdges=${edges.length} unresolvedRelativeOrCss=${unresolvedRelative} externalSpecifiers=${externalSpecifiers} cycles=${cycles.length}`)
console.log(`indexFiles=${indexFiles.join(', ') || '(none)'} reexportOnly=${reexportOnly.length}`)
console.log('== same-layer cross-group edges (host + lib) ==')
console.log(`edges=${[...groupEdges.values()].reduce((a, b) => a + b, 0)} pairs=${groupEdges.size} files=${crossGroupFiles.size}`)
for (const [key, count] of [...groupEdges].sort((a, b) => b[1] - a[1]).slice(0, 12)) {
  console.log(`${count} (${groupPairs.get(key)?.size ?? 0} file pairs) ${key}`)
}
console.log('== tests -> src direct imports ==')
console.log(`testFiles=${testFiles.length} edges=${testEdges} distinctSourceTargets=${testTargets.size} coverageOfSrc=${(testTargets.size / sources.length * 100).toFixed(1)}%`)
console.log('== client/contract consumer breadth (excluding contract internal; client(top) excluded) ==')
console.log(`contractTsFiles=${contractFiles.length} <=1Domain=${contractWeak.length}`)
for (const item of contractWeak) console.log(`  ${item.domains.length} ${item.rel} <- ${item.domains.join(', ') || '(none)'}`)
console.log('== hotspot churn; git log --since=2026-11-01 -- packages/company-pack/src ==')
try {
  const raw = execFileSync('git', ['log', '--since=2026-11-01', '--name-only', '--pretty=format:', '--', 'packages/company-pack/src'], { cwd: repoRoot, encoding: 'utf8' })
  const counts = new Map<string, number>()
  for (const line of raw.split('\n')) {
    const name = line.trim()
    if (name === '' || name.includes(' ')) continue
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  for (const [name, count] of [...counts].sort((a, b) => b[1] - a[1]).slice(0, 20)) console.log(`${count} ${name}`)
} catch (error) {
  console.log(`(git log unavailable: ${String(error)})`)
}
