// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sectionBody, structuralLines } from '../../tools/lib/core/repo-markdown.ts'
import { walkAgentNoteTree } from '../../tools/lib/core/agent-note-tree.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 提案纪律：notes/proposed/ 只收已批 RFC，且该毕业的必须毕业 ─────────────
// 负例留证 2026-09-27：无归宿提案 → proposal-scheduled 红；「已交付」状态滞留 proposed → proposal-graduated 红。
// 2026-09-28 D32（队列层退役）：病根不变 ⇒ 判据 = **每份 RFC 头顶必须带「批准」标记**
//   （用户令 / Plan Mode 通过 + 日期）——没批准的思考住 _backlog/issues/，不配住 proposed/。
// 2026-10-05：RFC 必须带非空 `## 验收` 节（「怎么测」先行）；2026-11-30 对齐 DSH 骨架改名 `## 验收标准`。
// 判据：
//   ① 头部之后 12 个结构行内出现「批准：」或「批准:」；
//   ② `## 验收标准` 非空且**可执行**（命令 / 脚本 / Given-When-Then / assert；「测试通过」不算）；
//   ③ proposed/ 里的状态行必须是 `Status: proposed`——已交付/已消化的不许赖在 proposed（该毕业）。
// 2026-11-30（P2 收口）：把「验收可执行」从 prose 规则变成门禁——只查非空时，「测试通过」也绿。
// 空目录合法（在途提案可以为零），但目录消失 = 路径改名后的假绿，红。
export function run({ root, ok, fail }: GateContext): void {
  const proposedDir = join(root, 'notes/proposed')
  if (!existsSync(proposedDir)) {
    fail('proposal-scheduled', 'notes/proposed 不在盘上——路径改名后门禁跑空就是假绿')
    return
  }
  const { notes } = walkAgentNoteTree(root)
  const proposals = notes.filter(note => note.lifecycle === 'proposed')
  const EXECUTABLE = /`(?:pnpm|node|git|rg|source|npx)\s+[^`\n]+`|Given\/When\/Then|\bassert\b/
  const unapproved: string[] = []
  const noAcceptance: string[] = []
  const notExecutable: string[] = []
  const notGraduated: string[] = []
  for (const note of proposals) {
    const text = readFileSync(join(root, note.file), 'utf8')
    const head = structuralLines(text)
      .filter(item => item.structural && item.lineNumber <= 12)
      .map(item => item.text)
      .join('\n')
    if (!(head.includes('批准：') || head.includes('批准:'))) unapproved.push(note.rel)
    const acceptance = (sectionBody(text, '验收标准') ?? '').trim()
    if (acceptance === '') noAcceptance.push(note.rel)
    else if (!EXECUTABLE.test(acceptance)) notExecutable.push(note.rel)
    if (!/^Status: proposed$/.test(text.split('\n')[2] ?? '')) notGraduated.push(note.rel)
  }
  const scheduledProblems = [
    ...unapproved.map(name => `${name} 缺「批准：」标记（未批准的思考住 _backlog/issues/ 推敲卡）`),
    ...noAcceptance.map(name => `${name} 缺非空「## 验收标准」节（验收 = RFC 三件之一，「怎么测」先行的载体）`),
    ...notExecutable.map(name => `${name} 的「## 验收标准」没有可执行标记（命令/脚本/Given-When-Then/assert）——写「测试通过」不算`),
  ]
  if (scheduledProblems.length === 0) {
    ok(`proposal-scheduled ×${String(proposals.length)}（批准标记 + 验收标准）`)
  } else {
    fail('proposal-scheduled', `这些 RFC 不合规：${scheduledProblems.join('；')}`)
  }

  if (notGraduated.length === 0) {
    ok('proposal-graduated（proposed/ 里只剩未落地的）')
  } else {
    fail(
      'proposal-graduated',
      `这些提案状态已不是 proposed 却仍在 notes/proposed/（改 Status 后移到 implemented/<class>/）：${notGraduated.join('、')}`,
    )
  }
}
