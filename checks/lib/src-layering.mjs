// 纯逻辑：pack 源码面的分层判据（keyless，无 I/O）。
import { posix } from 'node:path'
//
// 为什么（2026-10-27 R3-01）：host/lib/client 的分层今天**只由 tsconfig 的 include 保证**——
//   `pnpm verify` 不跑 tsc、`pnpm test` 是裸 vitest，所以往 client 面板里 import 一个 host 模块，
//   两个标准命令全绿，到构建/发布才炸（TS6307）。分层是这套架构的地基，却没有默认回路守它。
//
// 层定义（唯一家仍 = packages/company-pack/src/README.md；本模块只编码方向，不复述布局）：
//   root（src/index.ts）→ host → lib；client → lib。lib 是双编译面的叶，不许依赖 node: 内建
//   （client 叶会 TS2591，2026-10-13 实证）。client/host 互不相见。
//
// 判据只读**相对 import 的目标层**与 `node:` 前缀；不做符号解析、不跑类型检查——那是 tsc 的活。

/** 相对路径（相对 src/）→ 层；未知返回 null。 */
export function layerOf(relativePath) {
  const parts = String(relativePath).split('/').filter(part => part !== '')
  if (parts.length === 0) return null
  return parts.length === 1 ? 'root' : parts[0]
}

/** 允许的层方向：from → to。 */
export const ALLOWED_EDGES = {
  root: ['root', 'host', 'lib'],
  host: ['host', 'lib'],
  lib: ['lib'],
  client: ['client', 'lib'],
}

/** 目标层是否在 from 的允许集内；不在 → 一句可判的说明，在 → null。 */
export function edgeProblem(fromLayer, toLayer) {
  if (fromLayer === null || toLayer === null) return null   // 非源码面（外部包）不归本判据
  const allowed = ALLOWED_EDGES[fromLayer]
  if (allowed === undefined) return `未知层 ${fromLayer}`
  return allowed.includes(toLayer) ? null : `${fromLayer} → ${toLayer} 不在允许方向（${fromLayer} 允许：${allowed.join(' / ')}）`
}

/** lib 与 client 会编进浏览器叶，node 内建在客户端没有实现（TS2591 的同一类事故）。 */
export function isNodeBuiltinSpecifier(specifier) {
  return String(specifier).startsWith('node:')
}

const SPECIFIER = String.raw`(?:\s*type\s*)?\s*`
/**
 * 去注释但**保持字符位置/行号不变**：注释字符替换为空格，换行保留。
 * 只认字符串/模板字面量里的引号（模板里的 `${}` 不展开）；用于避免把注释里的示例 import 判成违规。
 * @param {string} text
 * @returns {string}
 */
export function stripComments(text) {
  const chars = [...String(text)]
  let quote = null
  let escaped = false
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    if (quote !== null) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === quote) quote = null
      continue
    }
    if (ch === '"' || ch === "'" || ch === '`') { quote = ch; continue }
    if (ch === '/' && chars[i + 1] === '/') {
      let j = i
      while (j < chars.length && chars[j] !== '\n') { chars[j] = ' '; j++ }
      i = j - 1
      continue
    }
    if (ch === '/' && chars[i + 1] === '*') {
      let j = i + 2
      chars[i] = ' '
      chars[i + 1] = ' '
      while (j < chars.length && !(chars[j] === '*' && chars[j + 1] === '/')) {
        if (chars[j] !== '\n') chars[j] = ' '
        j++
      }
      if (j < chars.length) { chars[j] = ' '; chars[j + 1] = ' ' }
      i = j + 1
    }
  }
  return chars.join('')
}

/**
 * 取源码文本里所有模块引用：[{ specifier, line, kind }]（from / 动态 import / 裸 import / require / export-from）。
 * @param {string} text
 * @returns {Array<{ specifier: string, line: number, kind: string }>}
 */
export function importSpecifiers(text) {
  const scan = stripComments(text)
  const found = []
  const push = (specifier, index, kind) => {
    const line = text.slice(0, index).split('\n').length
    found.push({ specifier, line, kind })
  }
  for (const match of scan.matchAll(new RegExp(String.raw`\bfrom\s*['"]([^'"]+)['"]`, 'g'))) push(match[1], match.index ?? 0, 'from')
  for (const match of scan.matchAll(/import\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) push(match[1], match.index ?? 0, 'dynamic')
  for (const match of scan.matchAll(new RegExp(String.raw`\bimport\s+['"]([^'"]+)['"]`, 'g'))) push(match[1], match.index ?? 0, 'side-effect')
  for (const match of scan.matchAll(/\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g)) push(match[1], match.index ?? 0, 'require')
  return found.sort((left, right) => left.line - right.line)   // 各类正则各扫一遍，按行号还原文本顺序
}

/**
 * 一条引用的判据。
 * @param {{ fromLayer: string | null, relativePath: string, specifier: string }} input
 * @returns {null | string} 问题说明；null = 合法（外部包、同层或允许方向）。
 */
export function importProblem({ fromLayer, relativePath, specifier }) {
  const clean = String(specifier).split('?')[0]
  if (!clean.startsWith('.')) {
    return fromLayer === 'lib' || fromLayer === 'client'
      ? (isNodeBuiltinSpecifier(clean) ? `${fromLayer} 不许依赖 ${clean}（会编进浏览器叶）` : null)
      : null
  }
  const depth = relativePath.split('/').length - 1
  const segments = clean.split('/')
  let up = 0
  while (segments[up] === '..') up += 1
  // ⚠ 不能用 `/^\.\.\//g` 数：`^` 只在串首匹配一次，`../../x` 会被数成 1 段。
  if (up > depth) return `${fromLayer} 的相对引用越出 src/（${specifier}）`
  const resolved = new URL(clean, `file:///${relativePath}`).pathname.replace(/^\//, '')
  const toLayer = layerOf(resolved)
  return edgeProblem(fromLayer, toLayer)
}

/** `src/client/` 共享契约目录与顶层装配文件。 */
export const CLIENT_CONTRACT_DIRS = new Set(['contract'])
export const CLIENT_ASSEMBLY_FILES = new Set(['apply.ts', 'index.ts', 'index.tsx'])

/** 取相对 `src/client/` 路径所属域目录名；顶层文件返回空串 `''`。 */
export function clientDomainOf(clientRel) {
  const rel = String(clientRel)
  const index = rel.indexOf('/')
  return index === -1 ? '' : rel.slice(0, index)
}

/**
 * 判别 `src/client/` 内一条相对引用是否属于跨兄弟域或顶层越界引用。
 * 同域、跨向 `contract/`、顶层共享文件或跨出 `src/client/`（交粗分层）一律返回 null。
 */
export function clientDomainEdge({ clientRel, specifier, line = 1 }) {
  const clean = String(specifier).split('?')[0]
  if (!clean.startsWith('.')) return null
  const fromDomain = clientDomainOf(clientRel)
  if (fromDomain === '' && CLIENT_ASSEMBLY_FILES.has(clientRel)) return null
  const target = posix.normalize(posix.join(posix.dirname(clientRel), clean))
  if (target === '..' || target.startsWith('../') || target === '.') return null
  const toDomain = clientDomainOf(target)
  if (toDomain === '' || CLIENT_CONTRACT_DIRS.has(toDomain) || fromDomain === toDomain) return null
  return {
    kind: fromDomain === '' ? 'top-level-to-domain' : 'cross-domain',
    from: clientRel,
    target,
    fromDomain,
    toDomain,
    line,
    key: `${clientRel} -> ${target}`,
  }
}

/**
 * 检测 `src/client/` 内文件级有向引用环（Tarjan SCC）：任何强连通分量 ≥ 2 个节点（或自环）即报错。
 * @param {readonly string[]} clientFiles
 * @param {readonly { readonly from: string; readonly to: string }[]} edges
 * @returns {string[]}
 */
export function findClientImportCycles(clientFiles, edges) {
  const nodes = [...new Set(clientFiles)].sort()
  const nodeSet = new Set(nodes)
  const adj = new Map(nodes.map(node => [node, new Set()]))
  const selfLoops = []
  for (const { from, to } of edges) {
    if (!nodeSet.has(from) || !nodeSet.has(to)) continue
    if (from === to) selfLoops.push(from)
    else adj.get(from).add(to)
  }

  let nextIndex = 0
  const index = new Map()
  const low = new Map()
  const stack = []
  const onStack = new Set()
  const sccs = []

  const visit = (v) => {
    index.set(v, nextIndex)
    low.set(v, nextIndex)
    nextIndex += 1
    stack.push(v)
    onStack.add(v)
    const neighbors = [...(adj.get(v) ?? [])].sort()
    for (const w of neighbors) {
      if (!index.has(w)) {
        visit(w)
        low.set(v, Math.min(low.get(v), low.get(w)))
      } else if (onStack.has(w)) {
        low.set(v, Math.min(low.get(v), index.get(w)))
      }
    }
    if (low.get(v) === index.get(v)) {
      const comp = []
      while (true) {
        const w = stack.pop()
        onStack.delete(w)
        comp.push(w)
        if (w === v) break
      }
      if (comp.length > 1) sccs.push(comp.sort())
    }
  }

  for (const node of nodes) {
    if (!index.has(node)) visit(node)
  }

  const problems = [...new Set(selfLoops)].sort().map(node => `client 自环依赖：${node} ↔ ${node}`)
  for (const comp of sccs.sort((a, b) => a[0].localeCompare(b[0]))) {
    problems.push(`client 循环依赖：${comp.join(' ↔ ')}`)
  }
  return problems
}

/**
 * 按只减不增基线核验 `src/client/` 域内引用：
 * 顶层非装配引域恒红；新增或加倍跨域边恒红；基线中已消失却未删的陈旧边恒红。
 */
export function evaluateClientDomainGraph(edges, baselineEdges = {}, baselineLabel = 'client-domain-graph baseline') {
  const problems = []
  const observedCounts = new Map()
  let crossEdgeCount = 0
  for (const edge of edges) {
    if (edge.kind === 'top-level-to-domain') {
      problems.push(`packages/company-pack/src/client/${edge.from}:${String(edge.line)} → client 顶层非装配文件引入域 "${edge.toDomain}"（${edge.target}），仅 index.ts / apply.ts 可跨区装配`)
      continue
    }
    crossEdgeCount += 1
    const count = (observedCounts.get(edge.key) ?? 0) + 1
    observedCounts.set(edge.key, count)
    const cap = baselineEdges[edge.key] ?? 0
    if (count > cap) {
      problems.push(`packages/company-pack/src/client/${edge.from}:${String(edge.line)} → client 域 "${edge.fromDomain}" 跨引兄弟域 "${edge.toDomain}"（${edge.target}），超出冻结基线 ${String(cap)}（改经 contract/ 解耦或禁新增）`)
    }
  }
  for (const [key, cap] of Object.entries(baselineEdges)) {
    const actual = observedCounts.get(key) ?? 0
    if (actual < cap) {
      problems.push(`${baselineLabel} → 陈旧跨域边基线 ${key}（基线=${String(cap)}，实测=${String(actual)}），须同步下调或移除`)
    }
  }
  return { problems, crossEdgeCount }
}
