// 纯逻辑：pack 源码面的分层判据（keyless，无 I/O）。
import { isBuiltin } from 'node:module'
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

export interface ImportSpecifier {
  specifier: string
  line: number
  kind: 'from' | 'dynamic' | 'side-effect' | 'require'
}

export interface ClientDomainEdge {
  kind: 'top-level-to-domain' | 'cross-domain'
  from: string
  target: string
  fromDomain: string
  toDomain: string
  line: number
  key: string
}

/** 相对路径（相对 src/）→ 层；未知返回 null。 */
export function layerOf(relativePath: string): string | null {
  const parts = relativePath.split('/').filter(part => part !== '')
  if (parts.length === 0) return null
  return parts.length === 1 ? 'root' : String(parts[0])
}

/** 允许的层方向：from → to。 */
export const ALLOWED_EDGES: Record<string, string[]> = {
  root: ['root', 'host', 'lib'],
  host: ['host', 'lib'],
  lib: ['lib'],
  client: ['client', 'lib'],
}

/** 目标层是否在 from 的允许集内；不在 → 一句可判的说明，在 → null。 */
export function edgeProblem(fromLayer: string | null, toLayer: string | null): string | null {
  if (fromLayer === null || toLayer === null) return null   // 非源码面（外部包）不归本判据
  const allowed = ALLOWED_EDGES[fromLayer]
  if (allowed === undefined) return `未知层 ${fromLayer}`
  return allowed.includes(toLayer) ? null : `${fromLayer} → ${toLayer} 不在允许方向（${fromLayer} 允许：${allowed.join(' / ')}）`
}

/** lib 与 client 会编进浏览器叶，node 内建在客户端没有实现（TS2591 的同一类事故）。 */
export function isNodeBuiltinSpecifier(specifier: string): boolean {
  return specifier.startsWith('node:') || isBuiltin(specifier)
}

/**
 * 去注释但**保持字符位置/行号不变**：注释字符替换为空格，换行保留。
 * 识别字符串、静态/插值模板字面量引号与常见位置的正则字面量（防 `/foo\/*bar/` 触发误判块注释吞掉后文 import，BUG-1054）。
 */
export function stripComments(text: string): string {
  const chars = text.split('')
  let quote: string | null = null
  let inRegex = false
  let inRegexClass = false
  let escaped = false
  const canStartRegex = (idx: number): boolean => {
    let k = idx - 1
    while (k >= 0 && /\s/.test(chars[k] ?? '')) k -= 1
    if (k < 0) return true
    const prev = chars[k] ?? ''
    // Exclude `<` (JSX closing `</tag>`) and postfix `++`/`--` (division `a++ / b`) (BUG-1054).
    if (prev === '+' && chars[k - 1] === '+') return false
    if (prev === '-' && chars[k - 1] === '-') return false
    if ('(=,:;[!&|?{}+-*~^%>'.includes(prev)) return true
    // After keywords like return/throw/case/typeof/in/of/await/yield/new/delete/void
    const end = k + 1
    while (k >= 0 && /[A-Za-z0-9_$]/.test(chars[k] ?? '')) k -= 1
    const word = chars.slice(k + 1, end).join('')
    return ['return', 'throw', 'case', 'typeof', 'in', 'of', 'await', 'yield', 'new', 'delete', 'void', 'else', 'do'].includes(word)
  }
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i]
    if (inRegex) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '[') inRegexClass = true
      else if (ch === ']') inRegexClass = false
      else if (ch === '/' && !inRegexClass) inRegex = false
      else if (ch === '\n') inRegex = false
      continue
    }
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
      continue
    }
    if (ch === '/' && canStartRegex(i)) {
      inRegex = true
      inRegexClass = false
      escaped = false
    }
  }
  return chars.join('')
}

/**
 * 取源码文本里所有模块引用：[{ specifier, line, kind }]（from / 动态 import / 裸 import / require / export-from；含无插值反引号，BUG-1054）。
 */
export function importSpecifiers(text: string): ImportSpecifier[] {
  const scan = stripComments(text)
  const found: ImportSpecifier[] = []
  const push = (specifier: string, index: number, kind: ImportSpecifier['kind']): void => {
    const line = text.slice(0, index).split('\n').length
    found.push({ specifier, line, kind })
  }
  for (const match of scan.matchAll(new RegExp(String.raw`\bfrom\s*['"]([^'"]+)['"]`, 'g'))) push(String(match[1]), match.index, 'from')
  for (const match of scan.matchAll(/import\s*\(\s*(?:'([^']+)'|"([^"]+)"|`([^`$]+)`)\s*\)/g)) push(String(match[1] ?? match[2] ?? match[3]), match.index, 'dynamic')
  for (const match of scan.matchAll(new RegExp(String.raw`\bimport\s+['"]([^'"]+)['"]`, 'g'))) push(String(match[1]), match.index, 'side-effect')
  for (const match of scan.matchAll(/\brequire\s*\(\s*(?:'([^']+)'|"([^"]+)"|`([^`$]+)`)\s*\)/g)) push(String(match[1] ?? match[2] ?? match[3]), match.index, 'require')
  return found.sort((left, right) => left.line - right.line)   // 各类正则各扫一遍，按行号还原文本顺序
}

/**
 * 一条引用的判据。
 * @returns 问题说明；null = 合法（外部包、同层或允许方向）。
 */
export function importProblem(
  { fromLayer, relativePath, specifier }: { fromLayer: string | null; relativePath: string; specifier: string },
): string | null {
  const clean = String(specifier.split('?')[0])
  if (!clean.startsWith('.')) {
    return fromLayer === 'lib' || fromLayer === 'client'
      ? (isNodeBuiltinSpecifier(clean) ? `${fromLayer} 不许依赖 ${clean}（会编进浏览器叶）` : null)
      : null
  }
  // posix.normalize 必须先做：`./x/../../../../lib/outside.ts` 的中间 `x/..` 抵消后仍可能越界，
  // new URL 的路径名会把逃出 src 的部分保留为 ..，而旧的数前导 `..` 永远看不到它（BUG-867）。
  const resolved = posix.normalize(posix.join(posix.dirname(relativePath), clean))
  if (resolved === '.' || resolved === '..' || resolved.startsWith('../') || resolved.startsWith('/')) {
    return `${String(fromLayer)} 的相对引用越出 src/（${specifier}）`
  }
  const toLayer = layerOf(resolved)
  return edgeProblem(fromLayer, toLayer)
}

/** `src/client/` 共享契约目录与顶层装配文件。 */
export const CLIENT_CONTRACT_DIRS = new Set(['contract'])
export const CLIENT_ASSEMBLY_FILES = new Set(['apply.ts', 'index.ts', 'index.tsx'])

/** 取相对 `src/client/` 路径所属域目录名；顶层文件返回空串 `''`。 */
export function clientDomainOf(clientRel: string): string {
  const rel = clientRel
  const index = rel.indexOf('/')
  return index === -1 ? '' : rel.slice(0, index)
}

export interface LayerImportEdge {
  readonly from: string
  readonly to: string
}

export interface SubdomainCouplingLimits {
  readonly maxCrossEdges: number
  readonly maxBiPairs: number
}

export interface SubdomainCouplingSummary {
  readonly crossEdges: number
  readonly biPairs: readonly string[]
  readonly problems: string[]
}

/** Resolve a relative import originating inside `src/<layer>/<layerRel>` back to a `<layer>`-relative path. */
export function resolveLayerTarget(layer: string, layerRel: string, specifier: string): string | null {
  const clean = String(specifier.split('?')[0])
  if (!clean.startsWith('.')) return null
  const prefix = `${layer}/`
  const fromSrc = posix.normalize(posix.join(posix.dirname(`${prefix}${layerRel}`), clean))
  if (!fromSrc.startsWith(prefix)) return null
  const target = fromSrc.slice(prefix.length)
  return target === '' || target === '.' || target === '..' || target.startsWith('../') ? null : target
}

/**
 * Resolve a relative import originating inside `src/client/<clientRel>` back to a `src/client/`-relative path,
 * catching `../../client/<sibling>/...` re-entry paths (BUG-1054). Returns null if target exits `src/client/`.
 */
export function resolveClientTarget(clientRel: string, specifier: string): string | null {
  return resolveLayerTarget('client', clientRel, specifier)
}

/**
 * 判别 `src/client/` 内一条相对引用是否属于跨兄弟域或顶层越界引用。
 * 同域、跨向 `contract/`、顶层共享文件或跨出 `src/client/`（交粗分层）一律返回 null。
 */
export function clientDomainEdge(
  { clientRel, specifier, line = 1 }: { clientRel: string; specifier: string; line?: number },
): ClientDomainEdge | null {
  const fromDomain = clientDomainOf(clientRel)
  if (fromDomain === '' && CLIENT_ASSEMBLY_FILES.has(clientRel)) return null
  const target = resolveClientTarget(clientRel, specifier)
  if (target === null) return null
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
 * 检测指定源码层内文件级有向引用环（Tarjan SCC）：任何强连通分量 ≥ 2 个节点（或自环）即报错。
 */
export function findLayerImportCycles(
  layerName: string,
  layerFiles: readonly string[],
  edges: readonly LayerImportEdge[],
): string[] {
  const nodes = [...new Set(layerFiles.map(path => posix.normalize(path)))].sort()
  const nodeSet = new Set(nodes)
  const resolveNode = (raw: string): string | undefined => {
    const normalized = posix.normalize(raw.split('?')[0] ?? raw)
    if (nodeSet.has(normalized)) return normalized
    const stem = normalized.replace(/[.](?:js|jsx|mjs|cjs)$/u, '')
    for (const candidate of [`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`, `${stem}.cts`, normalized.replace(/[.]js$/u, '.tsx'), normalized.replace(/[.]jsx$/u, '.tsx')]) {
      if (nodeSet.has(candidate)) return candidate
    }
    return undefined
  }
  const adj = new Map<string, Set<string>>(nodes.map(node => [node, new Set()]))
  const selfLoops: string[] = []
  for (const { from, to } of edges) {
    const resolvedFrom = resolveNode(from)
    const resolvedTo = resolveNode(to)
    if (resolvedFrom === undefined || resolvedTo === undefined) continue
    if (resolvedFrom === resolvedTo) selfLoops.push(resolvedFrom)
    else adj.get(resolvedFrom)?.add(resolvedTo)
  }

  let nextIndex = 0
  const index = new Map<string, number>()
  const low = new Map<string, number>()
  const stack: string[] = []
  const onStack = new Set<string>()
  const sccs: string[][] = []

  const visit = (v: string): void => {
    index.set(v, nextIndex)
    low.set(v, nextIndex)
    nextIndex += 1
    stack.push(v)
    onStack.add(v)
    const neighbors = [...(adj.get(v) ?? [])].sort()
    for (const w of neighbors) {
      if (!index.has(w)) {
        visit(w)
        low.set(v, Math.min(Number(low.get(v)), Number(low.get(w))))
      } else if (onStack.has(w)) {
        low.set(v, Math.min(Number(low.get(v)), Number(index.get(w))))
      }
    }
    if (low.get(v) === index.get(v)) {
      const comp: string[] = []
      while (true) {
        const w = String(stack.pop())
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

  const problems = [...new Set(selfLoops)].sort().map(node => `${layerName} 自环依赖：${node} ↔ ${node}`)
  for (const comp of sccs.sort((a, b) => String(a[0]).localeCompare(String(b[0])))) {
    problems.push(`${layerName} 循环依赖：${comp.join(' ↔ ')}`)
  }
  return problems
}

/**
 * 检测 `src/client/` 内文件级有向引用环（Tarjan SCC）：任何强连通分量 ≥ 2 个节点（或自环）即报错。
 */
export function findClientImportCycles(
  clientFiles: readonly string[],
  edges: readonly LayerImportEdge[],
): string[] {
  return findLayerImportCycles('client', clientFiles, edges)
}

/**
 * 统计指定层（`host`/`lib`）跨子域引用边数与双向耦合子域对，并按非递增棘轮判红。
 */
export function evaluateSubdomainCoupling(
  layerName: string,
  edges: readonly LayerImportEdge[],
  limits: SubdomainCouplingLimits,
): SubdomainCouplingSummary {
  let crossEdges = 0
  const directedPairs = new Set<string>()
  for (const { from, to } of edges) {
    const fromDomain = clientDomainOf(from)
    const toDomain = clientDomainOf(to)
    if (fromDomain === '' || toDomain === '' || fromDomain === toDomain) continue
    crossEdges += 1
    directedPairs.add(`${fromDomain}->${toDomain}`)
  }
  const biPairs: string[] = []
  for (const pair of directedPairs) {
    const [a, b] = pair.split('->')
    if (a !== undefined && b !== undefined && a < b && directedPairs.has(`${b}->${a}`)) {
      biPairs.push(`${a}<->${b}`)
    }
  }
  biPairs.sort()
  const problems: string[] = []
  if (crossEdges > limits.maxCrossEdges) {
    problems.push(`${layerName} 跨子域耦合边 ${String(crossEdges)} 超出棘轮上限 ${String(limits.maxCrossEdges)}（收口跨子域依赖）`)
  }
  if (biPairs.length > limits.maxBiPairs) {
    problems.push(`${layerName} 双向耦合子域对 ${String(biPairs.length)}（${biPairs.join(', ')}）超出棘轮上限 ${String(limits.maxBiPairs)}`)
  }
  return { crossEdges, biPairs, problems }
}

/**
 * 统计 `src/client/contract/` 中缺乏内部 `contract/` 消费者且跨域消费者 ≤1 个的疑似单域文件。
 */
export function findSingleDomainContractFiles(
  clientFiles: readonly string[],
  edges: readonly LayerImportEdge[],
): string[] {
  const contractFiles = clientFiles.filter(file => file.startsWith('contract/')).sort()
  const stemToContract = new Map<string, string>()
  const extConsumers = new Map<string, Set<string>>()
  const internalConsumers = new Set<string>()
  for (const file of contractFiles) {
    stemToContract.set(file, file)
    stemToContract.set(file.replace(/\.[^.]+$/u, ''), file)
    extConsumers.set(file, new Set())
  }
  for (const { from, to } of edges) {
    if (!to.startsWith('contract/')) continue
    const norm = posix.normalize(to.split('?')[0] ?? to)
    const resolved = stemToContract.get(norm) ?? stemToContract.get(norm.replace(/\.[^.]+$/u, ''))
    if (resolved === undefined) continue
    const fromDomain = clientDomainOf(from)
    if (fromDomain === 'contract') {
      internalConsumers.add(resolved)
    } else {
      extConsumers.get(resolved)?.add(fromDomain === '' ? '(root)' : fromDomain)
    }
  }
  return contractFiles.filter(file => !internalConsumers.has(file) && (extConsumers.get(file)?.size ?? 0) <= 1)
}

/**
 * 按只减不增基线核验 `src/client/` 域内引用：
 * 顶层非装配引域恒红；新增或加倍跨域边恒红；基线中已消失却未删的陈旧边恒红。
 */
export function evaluateClientDomainGraph(
  edges: readonly ClientDomainEdge[],
  baselineEdges: Readonly<Record<string, number>> = {},
  baselineLabel = 'client-domain-graph baseline',
): { problems: string[]; crossEdgeCount: number } {
  const problems: string[] = []
  const observedCounts = new Map<string, number>()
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
