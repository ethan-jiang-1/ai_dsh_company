// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { createHash } from 'node:crypto'
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import type { GateContext } from './lib/worktree-files.ts'

// ── 测试文件重复门禁（spec-duplicates，2026-11-03 第六轮立）──────────────────────
// 为什么：2026-11-03 `d6d1f92`（tests/host 进 tsc）把当时的 tests/company/dag.spec.ts **整文件覆盖**
// 成 cultivation-lib spec 的字节副本（md5 同为 3255b4ce…）：DAG 布局算法（今天是 `src/lib/presence/dag.ts`，
// 261 行）失去唯一单测，套件多出 21 条重复用例，而 `pnpm test` 全绿、`verify`
// 全绿、复核轮也全绿——**没有任何门禁看"两份 spec 是同一份内容"**。这不是过期，是内容被顶替：
// 旧文还在被引用、新文看起来合理，正是本仓最怕的腐化形态。
// 判据（机械、窄）：`tests/**/*.spec.ts` 的**归一化正文**（去行尾空白与首尾空行）做 sha256；
//   同一哈希出现两次 = 红，点名两份文件与共同哈希前缀。只查字节同一/仅差行尾空白的复制——
//   不判"语义相似"（那会误伤平行的跨面守卫，见 tasks-table / board-panel 的 BUG-027 双守卫）。
// 不查的反面（明说）：① 从别处粘贴的**片段**（不是整文件）不红；② 生成式 fixture 内容相同但
//   文件名不同仍红——真要两份相同内容，抽共享 helper 而不是复制文件。
// 负例留证 2026-11-03（实地造红→还原→绿）：cp 一份 spec 到任意 tests/ 路径
//   → `FAIL spec-duplicates: 2 份 spec 内容完全相同（当时读数 sha256:fdbe9b51…）`；删除副本 → 绿。
//   ⚠ 该哈希是 2026-11-03 的读数：2026-11-15 测试树搬家后 spec 的 import 深度变了，正文哈希已不是它；
//   配方（cp 一份 spec）不变，读数以当次实跑为准。
export function run({ root, ok, fail }: GateContext): void {
  const testsDir = join(root, 'tests')
  if (!existsSync(testsDir) || !lstatSync(testsDir).isDirectory()) {
    fail('spec-duplicates', 'tests/ 不在盘上——测试文件重复检查无从谈起（目录缺失即红，不静默跳过）')
    return
  }
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : walk(path)
    return /\.(?:spec|test)\.tsx?$/.test(entry.name) ? [path] : []
  })
  const files = existsSync(testsDir) ? walk(testsDir).sort() : []
  if (files.length === 0) { fail('spec-duplicates', 'tests 目录不存在或扫描测试文件数为 0（空集不得假绿）'); return }
  const byHash = new Map<string, string[]>()
  for (const file of files) {
    const normalized = readFileSync(file, 'utf8')
      .split('\n')
      .map(line => line.replace(/\s+$/, ''))
      .join('\n')
      .replace(/^\n+|\n+$/g, '')
    const hash = createHash('sha256').update(normalized).digest('hex')
    byHash.set(hash, [...(byHash.get(hash) ?? []), file.slice(root.length + 1)])
  }
  const duplicates = [...byHash.entries()].filter(([, paths]) => paths.length > 1)
  if (duplicates.length === 0) {
    ok(`spec-duplicates ×${String(files.length)}（测试文件正文唯一；复制即红）`)
    return
  }
  const detail = duplicates
    .map(([hash, paths]) => `${String(paths.length)} 份 spec 内容完全相同（sha256:${hash.slice(0, 8)}…）：${paths.join('；')}`)
    .join(' / ')
  fail('spec-duplicates', `${detail}——抽共享 helper 或删掉被顶替的那份，不许留重复副本`)
}
