// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
// 何时跑：每次 verify；改 notes/implemented 或 notes/rejected，或新增说「取代/部分取代」的 Note 后。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { walkAgentNoteTree } from '../../tools/lib/core/agent-note-tree.ts'
import { auditNotes, collectCurrentDocs } from '../../tools/lib/session/notes-audit.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 取代回链与活区入链门禁（notes-supersession，2026-10-30 立；2026-11-30 适配 class 双轴；2026-12-03/04）──
// 为什么：
//   ① 新文说取代、旧文没有回链（archived 目标豁免）；
//   ② 全部 implemented Note 至少有一条来自其它 implemented Note 或活区文档（collectCurrentDocs）的入链；
//   ③ 全部活跃 rejected Note 至少有一条来自活 `docs/**/*.md` 的入链。
// 负例留证（tests/checks/notes-supersession.test.ts，临时树）：① 新文链旧文、旧文不提新文件名 → 红；
//   ② 孤儿 implemented Note 无任何活区文档/Note 入链 → 红；补入 docs/ 或另一篇 Note 入链 → 绿；archived 豁免；
//   ③ 孤儿 rejected Note 仅自身/Note/_backlog 入链 → 红；补入 docs/ 入链 → 绿；0 篇 rejected 不假红。
export function notesSupersessionProblems(
  root: string,
): { checked: number; rejectedChecked: number; problems: string[] } {
  const { notes } = walkAgentNoteTree(root)
  const implemented = notes.filter(note => note.lifecycle === 'implemented')
  const rejected = notes.filter(note => note.lifecycle === 'rejected')
  if (implemented.length === 0) {
    return { checked: 0, rejectedChecked: rejected.length, problems: ['notes/implemented 下 0 篇——取代回链与入链门禁跑空就是假绿'] }
  }
  const payload = [...implemented, ...rejected].map(note => ({ file: note.file, text: readFileSync(join(root, note.file), 'utf8') }))
  const externalDocs = collectCurrentDocs(root)
  const { rows, summary } = auditNotes(payload, { root, externalDocs })
  const problems = [
    ...rows.flatMap((row) => {
      const slug = (row.file.split('/').pop() ?? '').replace(/\.md$/, '')
      return row.missingBacklinks.map(item => `${row.file}:${String(item.line)} → ${item.target} 缺 \`${slug}\` 指针`)
    }),
    ...summary.orphansAnyDoc.map(orphan => `${orphan} 孤儿 implemented Note（零任何当前文档/Note 入链——补入 docs/ 或相关 Note，或评估归档）`),
    ...summary.rejectedOrphansDocs.map(orphan => `${orphan} 孤儿 rejected Note（零活 docs/ 入链——请把该否决件挂回所属 docs/contracts/*.md 或顶层文档，或重启核销后删除）`),
  ]
  return { checked: implemented.length, rejectedChecked: rejected.length, problems }
}

export function run({ root, ok, fail }: GateContext): void {
  const { checked, rejectedChecked, problems } = notesSupersessionProblems(root)
  if (problems.length === 0) {
    ok(`notes-supersession ×${String(checked)} 篇（取代回链 + 活区入链齐全；rejected ×${String(rejectedChecked)} 活 docs 入链齐全）`)
    return
  }
  const head = problems.slice(0, 8).join('；')
  fail('notes-supersession', `${head}${problems.length > 8 ? ` …共 ${String(problems.length)} 处` : ''}`)
}
