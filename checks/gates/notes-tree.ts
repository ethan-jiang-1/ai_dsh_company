// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
// 何时跑：每次 verify；在 notes/ 下新增、移动文件或目录后。
import { existsSync } from 'node:fs'
import {
  AGENT_NOTE_ARCHIVE,
  AGENT_NOTE_CLASSES,
  AGENT_NOTE_LIFECYCLES,
  walkAgentNoteTree,
  type AgentNote,
} from '../../tools/lib/core/agent-note-tree.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── notes 树形门禁（notes-tree，2026-11-14 立；2026-11-30 改 DSH 双轴）──
// 为什么：notes/ 的合法形状只写在散文里时，没人走查。2026-11-14 实测五种不可能形状
//   （未登记目录 / 根散件 / 错误深度 / 无日期文件名 / INDEX.md）下 `pnpm verify` 全绿；
//   vendor 用三条 `structure:` 报错防的正是「文件对走查不可见」（vendor scripts/agent-note-tree.ts）。
// 2026-11-30（用户裁定全量对齐 DSH）：生命周期轴之外加 class 轴，路径 =
//   `{lifecycle}/{class}/yyyy-mm-dd-slug.md`；lifecycle 与 class 都是闭集，深度恰好 3。
// 判据：
//   ① notes/ 根只许 README.md / AGENTS.md；目录只许四个 lifecycle（proposed/implemented/rejected/archived）；
//   ② lifecycle 根只许 AGENTS.md（archived 另许 manifest.json）；其余目录必须是闭集 class 之一。
//   ③ class 目录下只许普通 `.md` 文件，名 = `yyyy-mm-dd-<slug>.md`（真实日历日期）。
//   ④ 任何层出现 INDEX.md 红（目录树即清单）。
//   ⑤ 门牌必须在位：notes/README.md、notes/AGENTS.md 与四个 lifecycle 的 AGENTS.md。
// 负例留证：tests/checks/notes-tree.test.ts（临时树逐条植入 → 红 → 删 → 绿）。
export function notesTreeProblems(root: string): { problems: string[]; notes: AgentNote[] } {
  const problems: string[] = []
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

export function run({ root, ok, fail }: GateContext): void {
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
