// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { bugIntervalsContain, derivePrunedIds, readBacklogArchiveLedger } from '../../tools/lib/repo/backlog-ledger.ts'
import { bugGuards, readGraduation, testTitleIndex } from '../../tools/lib/repo/bug-coverage.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 守卫负例门禁（guard-red-record，2026-10-09 立）──────────────────────────────
// 为什么：门禁有 23 处「负例留证」，而 36 个 spec **一处都没有**——同样是"守卫"，
// 一边强制证明自己能红、一边不强制。testing.md §3.7 明文要求 prove-it-red
// （「守卫只有挡得住回归才算守卫——制造回归看红、还原看绿，三步留证」），但只写在散文里。
// **实测触发（不是推测）**：`tests/tools/deliverables.spec.ts` 的 BUG-004 守卫
// （让位行机器可查面）被弱化成子串匹配——即它自己声称要防的"措辞走样也认"失效——
// 全套 355 项**依然全绿**，且能让「持认 ∧ 让位」同时为真（BUG-004 存在要防的互斥失效）。
// 判据（机械可判，不靠关键词猜测）：
//   ① **守卫声明** = 某个 `describe('…')` / `it('…')` 的**标题里带 `BUG-nnn`**。
//   ② **事故必须可解析**：`BUG-nnn` 必须能对到 `_backlog/_archive/fixed_bugs/BUG-nnn-*.md` 真卡或 L1 `ledger.json` 已剪枝区间。
//   ③ **每个声明必须有对应的负例留证行**：文件里存在 `// 负例留证 YYYY-MM-DD：…BUG-nnn…`。
// 负例留证 2026-10-09（实地造红→还原→绿）：
//   ① 新增一个 `describe('…（BUG-006）', …)` 但文件里没有对应留证行 → 红；
//   ② 把某条留证的 BUG 编号改错（BUG-004 → BUG-009，卡不存在）→ 红（悬空编号）；
//   ③ 把留证行整行删掉 → 红。还原 → 全绿（见 archived/2026-10-09-guard-red-record.md）。
// 负例留证 2026-12-13（三层物理代谢）：冷账 `ledger.json` 覆盖的 `BUG-nnn` 不再判悬空；悬空 `BUG-9999` 或坏账本仍红（`tests/checks/backlog-metabolism.test.ts`）。
// 负例留证 2026-12-20（4 位编号边界）：`BUG-1000` 留证不再误满足 `BUG-100` 声明，卡索引与声明均按数值匹配加 `(?!\d)` 边界（`tests/checks/backlog-metabolism.test.ts`）。
export function run({ root, ok, fail }: GateContext): void {
  const fixedBugsDir = join(root, '_backlog/_archive/fixed_bugs')
  const fixedBugNums = new Set<number>()
  if (existsSync(fixedBugsDir)) {
    for (const name of readdirSync(fixedBugsDir)) {
      const m = /^BUG-(\d{3,})-/.exec(name)
      if (m?.[1] !== undefined) fixedBugNums.add(Number(m[1]))
    }
  }
  const ledgerResult = readBacklogArchiveLedger(root)
  const coldBugIntervals = ledgerResult.ledger !== null ? derivePrunedIds(ledgerResult.ledger).bugIntervals : []
  const bugCardExists = (num: number): boolean => fixedBugNums.has(num) || bugIntervalsContain(coldBugIntervals, num)
  const problems: string[] = [...ledgerResult.problems]
  let claims = 0
  // 与 bug-coverage 共用同一扫描口径（.spec.ts/.spec.tsx/.test.ts、it/test/describe 含 .each、每行全部 BUG 号）。
  const guards = existsSync(join(root, 'tests')) ? bugGuards(root) : new Map<string, readonly string[]>()
  for (const id of [...guards.keys()].sort()) {
    const num = Number(id)
    const label = `BUG-${id}`
    for (const rel of guards.get(id) ?? []) {
      claims++
      if (!bugCardExists(num)) {
        problems.push(`${rel}：标题声称守卫 ${label}，既不在 _backlog/_archive/fixed_bugs/ 也不在 ledger.json 中（悬空事故号）`)
        continue
      }
      const text = readFileSync(join(root, rel), 'utf8')
      const record = new RegExp(
        `^\\s*//\\s*负例留证\\s+\\d{4}-\\d{2}-\\d{2}：(?:[^\\n]*\\n(?:\\s*//[^\\n]*\\n)*\\s*//)?[^\\n]*${label}(?!\\d)`,
        'm',
      )
      if (!record.test(text)) {
        problems.push(`${rel}：标题声称守卫 ${label}，但文件里没有「// 负例留证 YYYY-MM-DD：…${label}…」行（这条守卫没人知道能不能红）`)
      }
    }
  }
  const graduation = readGraduation(root)
  for (const problem of graduation.problems) problems.push(problem)
  const titlesByFile = testTitleIndex(root)
  let graduated = 0
  for (const entry of graduation.entries) {
    const bug = typeof entry?.bug === 'string' ? entry.bug : ''
    const test = typeof entry?.test === 'string' ? entry.test : ''
    const testTitle = typeof entry?.testTitle === 'string' ? entry.testTitle : ''
    const kind = typeof entry?.kind === 'string' ? entry.kind : ''
    const proof = typeof entry?.proof === 'string' ? entry.proof : ''
    const m = /^BUG-(\d+)$/.exec(bug)
    const num = m !== null ? Number(m[1]) : NaN
    if (!Number.isInteger(num) || !bugCardExists(num)) {
      problems.push(`bug-graduation.json：${bug || '(空 bug)'} 悬空（不在 fixed_bugs 也不在 ledger）`)
      continue
    }
    if (!['property', 'deep-seam', 'architecture'].includes(kind)) {
      problems.push(`bug-graduation.json：${bug} kind 非法（${kind || '(空)'}）`)
      continue
    }
    if (proof.trim() === '') { problems.push(`bug-graduation.json：${bug} proof 为空`); continue }
    if (!test.startsWith('tests/') || test.includes('..')) {
      problems.push(`bug-graduation.json：${bug} test 必须在 tests/ 下（${test || '(空)'}）`)
      continue
    }
    const id = String(num).padStart(3, '0')
    if ((guards.get(id) ?? []).length > 0) {
      problems.push(`bug-graduation.json：${bug} 双通道（标题守卫 + graduation 同时存在）`)
      continue
    }
    const titles = titlesByFile.get(test)
    if (titles === undefined || !titles.has(testTitle)) {
      problems.push(`bug-graduation.json：${bug} testTitle 不存在于 ${test}`)
      continue
    }
    const text = readFileSync(join(root, test), 'utf8')
    const record = new RegExp(
      `^\\s*//\\s*负例留证\\s+\\d{4}-\\d{2}-\\d{2}：(?:[^\\n]*\\n(?:\\s*//[^\\n]*\\n)*\\s*//)?[^\\n]*${bug}(?!\\d)`,
      'm',
    )
    if (!record.test(text)) {
      problems.push(`bug-graduation.json：${bug} 的 ${test} 缺同款 // 负例留证 行`)
      continue
    }
    graduated += 1
  }
  claims += graduated
  if (claims === 0 && problems.length === 0) {
    fail('guard-red-record', '未发现任何带 BUG-nnn 的具名守卫声明（0 守卫不得假绿）')
    return
  }
  if (problems.length === 0) {
    ok(`guard-red-record ×${String(claims)} 条守卫声明（${String(guards.size)} 个标题守卫号 + ${String(graduated)} 条 graduation；每条都对到真事故卡 + 自带红配方）`)
  } else {
    fail(
      'guard-red-record',
      '这些 spec 声称守卫具体事故却没交出可复现的红配方（testing.md §3.7 prove-it-red；留证形状照 run-gates 自身的「负例留证」）：'
      + problems.join('；'),
    )
  }
}
