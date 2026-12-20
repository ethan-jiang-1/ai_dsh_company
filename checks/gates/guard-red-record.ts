// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { bugIntervalsContain, derivePrunedIds, readBacklogArchiveLedger } from '../../tools/lib/repo/backlog-ledger.ts'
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
  const specFiles: string[] = []
  const walkSpecs = (d: string): void => {
    if (!existsSync(d)) return
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name)
      if (e.isDirectory()) walkSpecs(p)
      else if (e.name.endsWith('.spec.ts')) specFiles.push(p)
    }
  }
  walkSpecs(join(root, 'tests'))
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
  for (const file of specFiles.sort()) {
    const text = readFileSync(file, 'utf8')
    const rel = file.slice(root.length + 1)
    // ① 标题里的 BUG 号 = 守卫声明
    const claimed = new Set<string>()
    for (const m of text.matchAll(/^\s*(?:describe|it)\(\s*['"`][^'"`]*?(BUG-\d{3,})(?!\d)/gm)) claimed.add(m[1] ?? '')
    if (claimed.size === 0) continue
    // ② 事故必须可解析 + ③ 每个声明要自己的留证行
    for (const id of [...claimed].sort()) {
      claims++
      const num = Number(id.slice(4))
      if (!bugCardExists(num)) {
        problems.push(`${rel}：标题声称守卫 ${id}，既不在 _backlog/_archive/fixed_bugs/ 也不在 ledger.json 中（悬空事故号）`)
        continue
      }
      // 留证是**块**（首行「// 负例留证 日期：…」，续行是 // …）——与 run-gates 自身同形。
      const record = new RegExp(
        `^\\s*//\\s*负例留证\\s+\\d{4}-\\d{2}-\\d{2}：(?:[^\\n]*\\n(?:\\s*//[^\\n]*\\n)*\\s*//)?[^\\n]*${id}(?!\\d)`,
        'm',
      )
      if (!record.test(text)) {
        problems.push(`${rel}：标题声称守卫 ${id}，但文件里没有「// 负例留证 YYYY-MM-DD：…${id}…」行（这条守卫没人知道能不能红）`)
      }
    }
  }
  if (problems.length === 0) {
    ok(`guard-red-record ×${String(claims)} 条守卫声明（${String(specFiles.length)} 个 spec；每条都对到真事故卡 + 自带红配方）`)
  } else {
    fail(
      'guard-red-record',
      '这些 spec 声称守卫具体事故却没交出可复现的红配方（testing.md §3.7 prove-it-red；留证形状照 run-gates 自身的「负例留证」）：'
      + problems.join('；'),
    )
  }
}
