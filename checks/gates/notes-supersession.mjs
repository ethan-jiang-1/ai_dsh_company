// 状态：常驻（门禁模块，由 run-gates.mjs 装配；跑法 = pnpm verify）
// 何时跑：每次 verify；改 notes/implemented 或 notes/rejected，或新增说「取代/部分取代」的 Note 后。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { walkAgentNoteTree } from '../../tools/lib/core/agent-note-tree.mjs'
import { auditNotes, collectCurrentDocs } from '../../tools/lib/session/notes-audit.mjs'

// ── 取代回链与活区入链门禁（notes-supersession，2026-10-30 立；2026-11-30 适配 class 双轴；2026-12-03 并入零活文档入链；2026-12-04 对称覆盖 rejected 活 docs 入链）──
// 为什么：
//   ① 2026-10-30 notes 分诊发现「新文说取代、旧文没有回链」是反复出现的漂移形状——
//      旧文仍以现行口吻留在 implemented，读者会照旧行动；archived 目标豁免（冻结层不回写）。
//   ② 2026-12-03 归档 _backlog/bugs/README.md 历史流水后，10 篇 implemented Note 悄然沦为零活文档入链孤儿，
//      而 notes:audit 只作只读探针不拦 pnpm verify；把 orphansAnyDoc 并入本门禁（不新开第 75 门），防文档/归档删改静默产孤儿。
//   ③ 2026-12-04 激活 notes/rejected/ 负知识层：未挂回活 `docs/` 合同/文档的否决件对维护者形同虚设，
//      故同源复用 `auditNotes().summary.rejectedOrphansDocs`，强制每篇活跃 rejected Note 在 `docs/**/*.md` 至少有 1 条入链
//      （仅自身/其它 Note/_backlog 均不算）；删除 rejected 件而合同未摘链由 `md-links` 咬红，形成双向闭环。
// 判据：
//   ① 扫活跃树 implemented/**/*.md 中含「取代」的行；若链接另一篇 implemented Note，目标全文必须出现源文件名（`YYYY-MM-DD-<slug>`）。
//   ② 全部 implemented Note 至少有一条来自其它 implemented Note 或活区文档（collectCurrentDocs：AGENTS/README/docs/活跃 _backlog）的入链；archived/rejected 不替 implemented 续命。
//   ③ 全部活跃 rejected Note 至少有一条来自活 `docs/**/*.md` 的入链（0 篇时不假红，如实印 `rejected ×0`）。
// 负例留证（tests/checks/notes-supersession.test.mjs，临时树）：① 新文链旧文、旧文不提新文件名 → 红；
//   ② 孤儿 implemented Note 无任何活区文档/Note 入链 → 红；补入 docs/ 或另一篇 Note 入链 → 绿；archived 豁免；
//   ③ 孤儿 rejected Note 仅自身/Note/_backlog 入链 → 红；补入 docs/ 入链 → 绿；0 篇 rejected 不假红。
// 真树负例留证 2026-12-03：把一篇 implemented Note 唯一活区入链临时删去 → `FAIL notes-supersession: … 孤儿 implemented Note`；还原 → `PASS notes-supersession`。
// 真树负例留证 2026-12-04：首批 5 篇 notes/rejected/ 落盘尚未挂回活合同前实跑 → `FAIL notes-supersession: … 孤儿 rejected Note（零活 docs/ 入链…）`；挂回所属活合同后 → `PASS notes-supersession`。
export function notesSupersessionProblems(root) {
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
    ...rows.flatMap(row => {
      const slug = (row.file.split('/').pop() ?? '').replace(/\.md$/, '')
      return row.missingBacklinks.map(item => `${row.file}:${String(item.line)} → ${item.target} 缺 \`${slug}\` 指针`)
    }),
    ...summary.orphansAnyDoc.map(orphan => `${orphan} 孤儿 implemented Note（零任何当前文档/Note 入链——补入 docs/ 或相关 Note，或评估归档）`),
    ...summary.rejectedOrphansDocs.map(orphan => `${orphan} 孤儿 rejected Note（零活 docs/ 入链——请把该否决件挂回所属 docs/contracts/*.md 或顶层文档，或重启核销后删除）`),
  ]
  return { checked: implemented.length, rejectedChecked: rejected.length, problems }
}

export function run({ root, ok, fail }) {
  const { checked, rejectedChecked, problems } = notesSupersessionProblems(root)
  if (problems.length === 0) {
    ok(`notes-supersession ×${String(checked)} 篇（取代回链 + 活区入链齐全；rejected ×${String(rejectedChecked)} 活 docs 入链齐全）`)
    return
  }
  const head = problems.slice(0, 8).join('；')
  fail('notes-supersession', `${head}${problems.length > 8 ? ` …共 ${String(problems.length)} 处` : ''}`)
}
