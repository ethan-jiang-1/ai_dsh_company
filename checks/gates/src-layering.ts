// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, posix } from 'node:path'
import {
  clientDomainEdge,
  evaluateClientDomainGraph,
  findClientImportCycles,
  importProblem,
  importSpecifiers,
  layerOf,
  type ClientDomainEdge,
} from '../lib/src-layering.ts'
import { collectVendorExperimentalPackages, findDisallowedExperimentalPackage } from './lib/experimental-packages.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 3. pack 源码面分层门禁（src-layering，2026-10-27 立；2026-12-08 收零 client 跨域边与环）────
// 为什么：host/lib/client 的分层此前**只由 tsconfig include 保证**——`pnpm verify` 不跑 tsc、
//   `pnpm test` 是裸 vitest。往 client 面板 import 一个 host 模块，两个标准命令全绿，构建时才炸
//   （TS6307）。2026-12-08 卡 2 收敛 client 三层（contract/ ← <domain>/ ← index.ts/apply.ts）并清除
//   全部 151 条存量跨域边与循环依赖后，永久强制 0 跨域边 / 0 环。
// 边界：只查相对 import / 动态 import / require / export-from 的目标层 + node: 内建 + 未白名单实验包；不做符号解析或类型检查。
// 负例留证 2026-10-27（破坏真文件，非构造夹具）：
//   在 packages/company-pack/src/client/ui/Brand.tsx 顶部插入 `import '../host/catalog.ts'` →
//   `FAIL src-layering: packages/company-pack/src/client/ui/Brand.tsx:1 → client → host 不在允许方向
//   （client 允许：client / lib）`；还原 → PASS src-layering ×N 文件。
// 负例留证 2026-10-28（R4-17）：在 client 放一个真实源文件，内容 `require('../host/catalog.ts')` →
//   `FAIL src-layering: packages/company-pack/src/client/zz-layering-red.ts:1 → client → host 不在允许方向`；
//   删文件 → PASS src-layering ×65 文件 / 166 条相对引用。
// 负例留证 2026-12-11：在 src/ 下写入 `import '@deepseek-ai/dsh-cua/client'` / `import('@deepseek-ai/dsh-tool-ralph')` /
//   `require('@deepseek-ai/dsh-tool-session-query')` → `FAIL src-layering: … 源码面禁止导入未在白名单内的实验包`；还原 → 绿。
export function run({ root, ok, fail }: GateContext): void {
  const srcRoot = join(root, 'packages/company-pack/src')
  let files: string[]
  try {
    files = walk(srcRoot)
  } catch {
    fail('src-layering', `源码面缺失：${srcRoot}`)   // 缺失报「缺失」，不抛异常中断整个 run-gates
    return
  }

  const problems: string[] = []
  const expResult = collectVendorExperimentalPackages(root)
  if (!expResult.ok) problems.push(expResult.error)
  const clientEdges: ClientDomainEdge[] = []
  const clientFiles: string[] = []
  const clientIntraEdges: Array<{ from: string; to: string }> = []
  let edgeCount = 0
  for (const absolute of files) {
    const relative = absolute.slice(srcRoot.length + 1)
    const fromLayer = layerOf(relative)
    const text = readFileSync(absolute, 'utf8')
    const clientRel = relative.startsWith('client/') ? relative.slice('client/'.length) : null
    if (clientRel !== null) clientFiles.push(clientRel)
    for (const { specifier, line } of importSpecifiers(text)) {
      if (specifier.startsWith('.')) edgeCount += 1
      const problem = importProblem({ fromLayer, relativePath: relative, specifier })
      if (problem !== null) problems.push(`packages/company-pack/src/${relative}:${String(line)} → ${problem}`)
      if (expResult.ok) {
        const badExp = findDisallowedExperimentalPackage(specifier, expResult.packages)
        if (badExp !== null) {
          problems.push(`packages/company-pack/src/${relative}:${String(line)} → 源码面禁止导入未在白名单内的实验包 ${badExp}（${specifier}）`)
        }
      }
      if (clientRel !== null) {
        const edge = clientDomainEdge({ clientRel, specifier, line })
        if (edge !== null) clientEdges.push(edge)
        const clean = specifier.split('?')[0] ?? ''
        if (clean.startsWith('.')) {
          const target = posix.normalize(posix.join(posix.dirname(clientRel), clean))
          if (target !== '..' && !target.startsWith('../') && target !== '.') {
            clientIntraEdges.push({ from: clientRel, to: target })
          }
        }
      }
    }
  }
  const { problems: clientProblems, crossEdgeCount } = evaluateClientDomainGraph(clientEdges, {})
  problems.push(...clientProblems)
  problems.push(...findClientImportCycles(clientFiles, clientIntraEdges))
  if (problems.length === 0) {
    const summary = `src-layering ×${String(files.length)} 文件 / ${String(edgeCount)} 条相对引用`
    const detail = `client→lib、host→lib、root→{host,lib}；client ${String(crossEdgeCount)} 跨域边 / 0 环`
    ok(`${summary}（${detail}）`)
  } else {
    fail('src-layering', problems.join('；'))
  }
}

function walk(dir: string): string[] {
  const out: string[] = []
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry)
    if (statSync(path).isDirectory()) out.push(...walk(path))
    else if (/\.tsx?$/.test(entry)) out.push(path)
  }
  return out.sort()
}
