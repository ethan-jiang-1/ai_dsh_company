// 状态：常驻（门禁模块，由 run-gates.mjs 装配；跑法 = pnpm verify）
// 何时跑：每次 verify；改 notes/implemented，或新增说「取代/部分取代」的 Note 后。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { walkAgentNoteTree } from '../../tools/lib/core/agent-note-tree.mjs'
import { supersessionBacklinks } from '../../tools/lib/session/notes-audit.mjs'

// ── 取代回链门禁（notes-supersession，2026-10-30 立；2026-11-30 适配 class 双轴路径）──
// 为什么：2026-10-30 notes 分诊发现「新文说取代、旧文没有回链」是反复出现的漂移形状——
//   旧文仍以现行口吻留在 implemented，读者会照旧行动。写侧规则住 notes/README §九；
//   本门只守一条可机械判的硬项：**implemented 旧文必须出现取代者的文件名**。
//   archived 目标豁免（冻结层不回写，由新 Note 单侧承载）。
// 判据：扫活跃树 implemented/**/*.md 中含「取代」的行；若该行链接另一篇 implemented Note，
//   目标全文必须出现源文件名（`YYYY-MM-DD-<slug>`）；否则红并点名 file:line → target。
// 负例留证（tests/checks/notes-supersession.test.mjs，临时树）：新文链旧文、旧文不提新文件名 → 红；
//   旧文补一行文件名 → 绿；目标在 archived → 豁免。
export function run({ root, ok, fail }) {
  const { notes } = walkAgentNoteTree(root)
  const implemented = notes.filter(note => note.lifecycle === 'implemented')
  if (implemented.length === 0) {
    fail('notes-supersession', 'notes/implemented 下 0 篇——取代回链门禁跑空就是假绿')
    return
  }
  const payload = implemented.map(note => ({ file: note.file, text: readFileSync(join(root, note.file), 'utf8') }))
  const missing = supersessionBacklinks(payload)
  if (missing.length === 0) {
    ok(`notes-supersession ×${String(implemented.length)} 篇（取代均有回链）`)
    return
  }
  fail('notes-supersession', missing
    .map(item => `${item.file}:${String(item.line)} → ${item.target} 缺 \`${(item.file.split('/').pop() ?? '').replace(/\.md$/, '')}\` 指针`)
    .join('；'))
}
