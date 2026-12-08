// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
// 何时跑：pnpm verify（每次）；改 AGENTS.md 布局面或软链后跑 pnpm test:checks。
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { headingSections, splitGfmTableCells } from '../../tools/lib/core/repo-markdown.ts'
import { FIXTURE_PATH, RETIRED_PATHS, RUNTIME_PREFIXES } from './bare-path.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 2d-quater. 入口布局块门禁（layout-block，2026-10-10 立；2026-11-29 退役 CLAUDE 软链要求）──
// 为什么：AGENTS.md 的布局面是 fresh agent 第一眼指针块，必须机械校验每条路径真实存在；
//   2026-11-29 按维护者明确裁定，本仓不使用 Claude Code 开发，`vendor/dsh` 原生读 `.agents/skills`
//   与 `AGENTS.md`，故不再在仓根保留或强检 Claude Code 兼容软链。
// 规则：支持 `## 布局` 节内 fenced 布局块首列路径及 Markdown 布局表链接存在性检查（至少命中 1 条，零命中判红防空转）。
// 负例留证 2026-10-10：布局块临时插 `vendor/README.md` 行 → `FAIL layout-block: AGENTS.md:N → \`vendor/README.md\` 不存在`；还原即绿。
// 负例留证 2026-11-29：`tests/checks/gates-negative.test.ts` 写入死路径布局表与无 `## 布局` 节（×0 防空转）→ 红；合法布局表 → 绿。
const KNOWN_TOP = new RegExp(
  '^(?:\\.agents/|packages/|company-workspace/|vendor/|docs/|notes/|_backlog/|'
  + 'checks/|tests/|probes/|tools/|_dist/|run/|runtime/|snapshots/)',
)

export function run({ root, ok, fail }: GateContext): void {
  const layoutRel = 'AGENTS.md'
  const layoutPath = join(root, layoutRel)
  if (!existsSync(layoutPath)) {
    fail('layout-block', `${layoutRel} 不在盘上——根入口不许消失`)
    return
  }
  const rawText = readFileSync(layoutPath, 'utf8')
  const layoutSec = headingSections(rawText, { depth: 2 }).find(
    sec => sec.title.includes('布局') || sec.rawTitle.includes('布局'),
  )
  let layoutChecked = 0
  let layoutBad = false
  if (layoutSec !== undefined) {
    // 同时支持「## 布局」内的 fenced 目录树与 Markdown 表格，避免被其他节（如命令表）的围栏误截断。
    const rawSecLines = layoutSec.rawBody.split('\n')
    let inFence = false
    for (let idx = 0; idx < rawSecLines.length; idx += 1) {
      const line = rawSecLines[idx] ?? ''
      const lineNo = layoutSec.startLine + 1 + idx
      if (/^\s*```/.test(line)) { inFence = !inFence; continue }
      let raw = ''
      if (inFence) {
        const m = /^(\S+)/.exec(line)
        if (m === null || line.includes('->')) continue
        raw = m[1] ?? ''
      } else if (line.trim().startsWith('|')) {
        const firstCell = splitGfmTableCells(line)[0] ?? ''
        const linkMatch = /\]\((?:\.\/)?([^)#\s]+)\)/.exec(firstCell)
        const codeMatch = /`([^`\s]+)`/.exec(firstCell)
        raw = (linkMatch?.[1] ?? codeMatch?.[1] ?? '').replace(/^\.\//, '')
      }
      if (!raw || !KNOWN_TOP.test(raw)) continue
      if (FIXTURE_PATH.test(raw)) continue
      if (RUNTIME_PREFIXES.some(p => raw.startsWith(p))) continue
      if (RETIRED_PATHS.has(raw)) continue
      layoutChecked++
      if (!existsSync(join(root, raw))) {
        layoutBad = true
        fail('layout-block', `${layoutRel}:${String(lineNo)} → \`${raw}\` 不存在（布局面指了盘上没有的路径）`)
      }
    }
  }
  if (layoutChecked === 0) {
    layoutBad = true
    fail('layout-block', `${layoutRel} 未解析到任何布局路径（禁止门禁 ×0 空转假绿）`)
  }
  if (!layoutBad) ok(`layout-block ×${String(layoutChecked)}（AGENTS.md 布局路径存在性）`)
}
