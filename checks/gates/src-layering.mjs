// 状态：常驻（门禁模块，由 run-gates.mjs 装配；跑法 = pnpm verify）
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { clientDomainEdge, evaluateClientDomainGraph, importProblem, importSpecifiers, layerOf } from '../lib/src-layering.mjs'

const CLIENT_BASELINE_REL = 'checks/gates/lib/client-domain-graph-baseline.json'

// ── 3. pack 源码面分层门禁（src-layering，2026-10-27 立；2026-12-08 并入 client 域内分层止血）────
// 为什么：host/lib/client 的分层此前**只由 tsconfig include 保证**——`pnpm verify` 不跑 tsc、
//   `pnpm test` 是裸 vitest。往 client 面板 import 一个 host 模块，两个标准命令全绿，构建时才炸
//   （TS6307）。2026-12-08 并入 client 域内三层（contract/ ← <domain>/ ← index.ts/apply.ts）棘轮，
//   在卡 2 拆解 151+ 条存量跨域边前当天阻断第 N+1 条新跨域边或顶层反向引域。
// 边界：只查相对 import / 动态 import / require / export-from 的目标层 + node: 内建；不做符号解析或类型检查。
// 负例留证 2026-10-27（破坏真文件，非构造夹具）：
//   在 packages/company-pack/src/client/ui/Brand.tsx 顶部插入 `import '../host/catalog.ts'` →
//   `FAIL src-layering: packages/company-pack/src/client/ui/Brand.tsx:1 → client → host 不在允许方向
//   （client 允许：client / lib）`；还原 → PASS src-layering ×N 文件。
// 负例留证 2026-10-28（R4-17）：在 client 放一个真实源文件，内容 `require('../host/catalog.ts')` →
//   `FAIL src-layering: packages/company-pack/src/client/zz-layering-red.ts:1 → client → host 不在允许方向`；
//   删文件 → PASS src-layering ×65 文件 / 166 条相对引用。
export function run({ root, ok, fail }) {
  const srcRoot = join(root, 'packages/company-pack/src')
  let files
  try {
    files = walk(srcRoot)
  } catch {
    fail('src-layering', `源码面缺失：${srcRoot}`)   // 缺失报「缺失」，不抛异常中断整个 run-gates
    return
  }
  const baselinePath = join(root, CLIENT_BASELINE_REL)
  if (!existsSync(baselinePath)) {
    fail('src-layering', `缺失 ${CLIENT_BASELINE_REL}（client 域内冻结基线不可静默跳过）`)
    return
  }
  let baselineEdges
  try {
    const parsed = JSON.parse(readFileSync(baselinePath, 'utf8'))
    if (parsed === null || typeof parsed !== 'object' || parsed.edges === null || typeof parsed.edges !== 'object' || Array.isArray(parsed.edges)) {
      throw new Error('缺少 edges 对象')
    }
    baselineEdges = parsed.edges
  } catch (error) {
    fail('src-layering', `${CLIENT_BASELINE_REL} 格式非法（${error instanceof Error ? error.message : String(error)}）`)
    return
  }

  const problems = []
  const clientEdges = []
  let edgeCount = 0
  for (const absolute of files) {
    const relative = absolute.slice(srcRoot.length + 1)
    const fromLayer = layerOf(relative)
    const text = readFileSync(absolute, 'utf8')
    const clientRel = relative.startsWith('client/') ? relative.slice('client/'.length) : null
    for (const { specifier, line } of importSpecifiers(text)) {
      if (specifier.startsWith('.')) edgeCount += 1
      const problem = importProblem({ fromLayer, relativePath: relative, specifier })
      if (problem !== null) problems.push(`packages/company-pack/src/${relative}:${String(line)} → ${problem}`)
      if (clientRel !== null) {
        const edge = clientDomainEdge({ clientRel, specifier, line })
        if (edge !== null) clientEdges.push(edge)
      }
    }
  }
  const { problems: clientProblems, crossEdgeCount } = evaluateClientDomainGraph(clientEdges, baselineEdges, CLIENT_BASELINE_REL)
  problems.push(...clientProblems)
  problems.length === 0
    ? ok(`src-layering ×${String(files.length)} 文件 / ${String(edgeCount)} 条相对引用（client→lib、host→lib、root→{host,lib}；client 域内冻结 ${String(crossEdgeCount)} 边 / 零新增）`)
    : fail('src-layering', problems.join('；'))
}

function walk(dir) {
  const out = []
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) out.push(...walk(path))
    else if (/\.tsx?$/.test(entry)) out.push(path)
  }
  return out.sort()
}
