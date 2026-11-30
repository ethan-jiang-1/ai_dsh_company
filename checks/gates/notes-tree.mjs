// 状态：常驻（门禁模块，由 run-gates.mjs 装配；跑法 = pnpm verify）
// 何时跑：每次 verify；在 notes/ 下新增、移动文件或目录后。
import { existsSync } from 'node:fs'
import {
  AGENT_NOTE_ARCHIVE,
  AGENT_NOTE_CLASSES,
  AGENT_NOTE_LIFECYCLES,
  walkAgentNoteTree,
} from '../../tools/lib/core/agent-note-tree.mjs'

// ── notes 树形门禁（notes-tree，2026-11-14 立；2026-11-30 改 DSH 双轴）──
// 为什么：notes/ 的合法形状只写在散文里时，没人走查。2026-11-14 实测五种不可能形状
//   （未登记目录 / 根散件 / 错误深度 / 无日期文件名 / INDEX.md）下 `pnpm verify` 全绿；
//   vendor 用三条 `structure:` 报错防的正是「文件对走查不可见」（vendor scripts/agent-note-tree.ts）。
// 2026-11-30（用户裁定全量对齐 DSH）：生命周期轴之外加 class 轴，路径 =
//   `{lifecycle}/{class}/yyyy-mm-dd-slug.md`；lifecycle 与 class 都是闭集，深度恰好 3。
// 判据：
//   ① notes/ 根只许 README.md / AGENTS.md；目录只许四个 lifecycle（proposed/implemented/rejected/archived）；
//      其它顶层目录 = 未知 lifecycle（否则其下 Note 对走查不可见）。
//   ② lifecycle 根只许 AGENTS.md（archived 另许 manifest.json）；其余目录必须是闭集 class 之一。
//   ③ class 目录下只许普通 `.md` 文件，名 = `yyyy-mm-dd-<slug>.md`（slug 全小写，点号留给版本号），
//      日期必须是真实日历日期（2026-13-01 / 2026-02-29 红）。
//   ④ 任何层出现 INDEX.md 红（目录树即清单；集中索引重复路径元数据并与无关改动争用同一文件）。
//   ⑤ 门牌必须在位：notes/README.md、notes/AGENTS.md 与四个 lifecycle 的 AGENTS.md
//      （平台按目录自动注入 AGENTS.md，纪律载体不写在里面就等于没写）。
// ⚠ 不查的反面：不判 Note 内容（归 notes-format）、不判该不该归档（语义判，归 notes-consistency-audit）。
// 负例留证：tests/checks/notes-tree.test.mjs（临时树逐条植入 → 红 → 删 → 绿）。
// 真树负例留证（2026-11-30 迁移时实跑）：把 implemented/feature 里一篇移回 implemented/ 平铺 →
//   `structure: notes/implemented/2026-…md — implemented/ 根只允许 AGENTS.md`；移回 → 绿。

/**
 * 树形判据。
 * @param {string} root checkout 根。
 * @returns {{ problems: string[], notes: import('../../tools/lib/core/agent-note-tree.mjs').AgentNote[] }}
 */
export function notesTreeProblems(root) {
  const problems = []
  for (const file of ['notes/README.md', 'notes/AGENTS.md']) {
    if (!existsSync(`${root}/${file}`)) problems.push(`structure: ${file} 不在盘上——分类宪章/门牌不许消失`)
  }
  for (const lifecycle of [...AGENT_NOTE_LIFECYCLES, AGENT_NOTE_ARCHIVE]) {
    if (!existsSync(`${root}/notes/${lifecycle}/AGENTS.md`)) {
      problems.push(`structure: notes/${lifecycle}/AGENTS.md 不在盘上——按目录自动注入的纪律载体不许消失`)
    }
  }
  const { notes, errors } = walkAgentNoteTree(root)
  problems.push(...errors)
  return { problems, notes }
}

export function run({ root, ok, fail }) {
  const { problems, notes } = notesTreeProblems(root)
  if (problems.length > 0) {
    const head = problems.slice(0, 8).join('；')
    fail('notes-tree', `${head}${problems.length > 8 ? ` …共 ${String(problems.length)} 处` : ''}`)
    return
  }
  const active = notes.filter(note => !note.archived).length
  if (notes.length === 0) {
    fail('notes-tree', 'notes/ 下 0 篇 Note——路径改名后门禁 ×0 静默通过是本门要防的假绿')
    return
  }
  const counts = AGENT_NOTE_CLASSES
    .map(cls => `${cls}=${String(notes.filter(note => note.cls === cls).length)}`)
    .join(' ')
  ok(`notes-tree ×${String(notes.length)}（活跃 ${String(active)}；${counts}）`)
}
