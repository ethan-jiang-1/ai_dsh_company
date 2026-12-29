// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
// 何时跑：pnpm verify（每次）；改动受预算管的文档或本门禁后跑 pnpm test:checks。
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { GateContext } from './lib/worktree-files.ts'

// ── 2c. UTF-8 字节预算与反单行正文墙（2026-11-27 自物理行数切换为 UTF-8 字节）────
// 为什么：中文文档用物理行数当预算会反噬出单行 500–800 字的横排压缩密文（违背 vendor
// `docs/AGENTS.md` 词数预算原意与禁 Paragraph walls 规范）。
// 规则：
//   ① 按 `Buffer.byteLength(text, 'utf8')` 计费（`DOC_BYTE_BUDGETS`），保留 DSH ≥5% headroom
//      （`docs/` 适用，`docs/reference/` 豁免）；>20% 反向棘轮（防上限长期悬空）为**非阻塞 WARN**（warn 缺席仍 fail-closed）；
//   ② `AGENTS.md` 与 `docs/**/*.md` 非代码块、非 GFM 表格的正文行不得超过 350 字符（按语义拆段/列表）；
//   ③ `.agents/skills/*/SKILL.md` 单篇开发 skill 字节上限 ≤ `SKILL_BYTE_CAP`（8192B），防流程 skill 膨胀稀释上下文；
//   ④ `_backlog/{issues,bugs,research}/README.md` 活跃三池索引只上不设下限（≤ `ACTIVE_INDEX_BYTE_CAP` = 16384B），
//      免于空活跃队列触 `SLACK_FLOOR`，同时防止历史归档流水重新堆积回活跃区。
// ⚠ 注释里不复述当前字节数——实测值由每次跑出的 PASS 行给出。
// 负例留证 2026-11-27（实地造红→还原→绿）：
//   ① 临时调低 docs/guides/orient.md 字节上限 → `FAIL doc-budget: docs/guides/orient.md … 字节超上限 …`；还原 → 绿。
//   ② 临时调高 docs/guides/orient.md 字节上限 >20% → 当时 `FAIL … 空置 >20%`（2026-12-28 起改 WARN）；还原 → 绿。
//   ③ 临时在 docs/guides/orient.md 追加 380 字单行正文 → `FAIL doc-budget: docs/guides/orient.md:… 单行正文 380 字符超上限 350…`；还原 → 绿。
// 负例留证 2026-12-07（实地造红→压缩→绿）：
//   ④ 新增 `.agents/skills/*/SKILL.md` 8192B 上限后直跑 `pnpm verify` →
//      `FAIL doc-budget: .agents/skills/close-out-definition/SKILL.md 12830B 超开发 skill 上限 8192B`；压缩去重后 → 绿。
// 负例留证 2026-12-12（实地造红→下调 cap→绿）：
//   ⑤ 将 `docs/contracts/client-ui.md` 压到 cap 的 80% 以下而 cap 仍 6656B →
//      `FAIL doc-budget: docs/contracts/client-ui.md … 只占上限 6656B 的 79%（空置 >20%…）`；cap 下调至 5600B → 绿。
// 负例留证 2026-12-17（零授权弹窗铁律总纲落树→提额→绿）：
//   ⑥ docs/policy.md 新增 §P4 总纲后 `FAIL doc-budget: docs/policy.md 15444B 超上限 15232B（先搬内容到该去的家，再压；不直接提额）`；
//     压两轮后仍 `FAIL doc-budget: docs/policy.md …，headroom <5%`；按处置次序③提额（论证住
//     notes/implemented/process/2026-12-17-zero-prompt-iron-law.md）并再压总纲至骨架 → 绿。
//   ⑦ 2026-12-19（BUG-759）启动口令上移首个可注入面后 `FAIL doc-budget: AGENTS.md 8003B 超上限 7680B…`；
//     提额到 8192B（论证住 notes/implemented/bug-fix/2026-12-19-startup-trigger-earliest-injectable.md）→ 绿。
// 负例留证 2026-12-28（W1-A，SLACK_FLOOR → WARN）：
//   ① 临时把 docs/guides/orient.md 的 cap 抬到 20000 → `pnpm verify --only doc-budget` 出
//      `WARN doc-budget: docs/guides/orient.md 4424B 只占上限 20000B 的 22%（空置 >20%…）` 且 exit 0；
//   ② 把 slack 分支换回 fail → `FAIL doc-budget: … 空置 >20%` 且 exit 1；还原 → PASS；
//   ③ warn 缺席时 fail-closed（tests/checks/gates-negative.test.ts）。
// 2026-12-28：仓根 `README.md` 移出 `DOC_BYTE_BUDGETS`——它是面向人类访客的 GitHub 产品门面而非
//   Agent 上下文注入面，存在性与事实准确性由 `readme-manual-commands`、`release-ready`、
//   `dev-product-parity`、`nav-count-claims`、`command-refs`、`md-links`、`bare-path` 共同守卫
//   （决定住 notes/implemented/process/2026-12-28-public-readme-brand-and-budget-boundary.md）。
export const SLACK_FLOOR = 0.2
export const HEADROOM_FLOOR = 0.05
export const MAX_PROSE_LINE_CHARS = 350
export const SKILL_BYTE_CAP = 8192
export const ACTIVE_INDEX_BYTE_CAP = 16384
export const ACTIVE_INDEX_FILES: readonly string[] = [
  '_backlog/issues/README.md',
  '_backlog/bugs/README.md',
  '_backlog/research/README.md',
]

export const DOC_BYTE_BUDGETS: ReadonlyArray<readonly [string, number]> = [
  ['notes/AGENTS.md', 1024],
  ['notes/implemented/AGENTS.md', 512],
  ['notes/archived/AGENTS.md', 544],
  ['_backlog/AGENTS.md', 6656],
  ['_backlog/bugs/AGENTS.md', 1216],
  ['_backlog/_archive/fixed_bugs/AGENTS.md', 1152],
  ['tests/AGENTS.md', 1088],
  ['AGENTS.md', 8960], // 2026-12-19 启动口令上移首个可注入面（BUG-759）；2026-12-29 R4-W1 解窒
  ['docs/README.md', 8192],
  ['docs/AGENTS.md', 6912],
  ['docs/architecture.md', 9216],
  ['docs/policy.md', 17920], // 2026-12-17 零授权弹窗铁律总纲；2026-12-29 R4-W1 解窒
  ['docs/testing.md', 12288],
  ['docs/contracts/client-ui.md', 5600],
  ['docs/contracts/content-charter.md', 6912],
  ['docs/contracts/cultivation.md', 8832],
  ['docs/contracts/data-model.md', 6912],
  ['docs/contracts/delegation.md', 9856],
  ['docs/contracts/demo.md', 3840],
  ['docs/contracts/host-and-lib.md', 6400],
  ['docs/contracts/multi-human.md', 7808],
  ['docs/contracts/presets.md', 17664],
  ['docs/contracts/profile.md', 9088],
  ['docs/contracts/release.md', 16384],
  ['docs/contracts/repo-hygiene.md', 7424],
  ['docs/contracts/runtime.md', 6912],
  ['docs/guides/bootstrap.md', 15616],
  ['docs/guides/cdp-probe.md', 7680],
  ['docs/guides/demo-scenes.md', 22912],
  ['docs/guides/dev-loop.md', 12800],
  ['docs/guides/dev-product-parity.md', 5120],
  ['docs/guides/multi-human-runbook.md', 14208],
  ['docs/guides/orient.md', 5120],
  ['docs/guides/product-definition.md', 6400],
  ['docs/guides/publish-handoff.md', 5760],
  ['docs/guides/quality-loop.md', 8192],
  ['docs/guides/release-runbook.md', 5376],
  ['docs/guides/repo-handoff.md', 5120],
  ['docs/guides/run-ops.md', 14336],
  ['docs/guides/web-rpc.md', 3584],
  ['docs/reference/commands.md', 6272],
  ['docs/reference/external.md', 9472],
  ['docs/reference/glossary.md', 3712],
  ['docs/reference/surface-exceptions.md', 960],
  ['packages/company-pack/AGENTS.md', 4736],
  ['packages/company-pack/content/AGENTS.md', 5376],
  ['checks/AGENTS.md', 3712],
  ['checks/README.md', 8960],
  ['tests/README.md', 23040],
  ['_backlog/README.md', 22016],
  ['notes/README.md', 18432],
  ['packages/company-pack/README.md', 21760],
]

/** 扫描非代码块、非 GFM 表格的超宽正文单行（防把多条规则塞进单行压缩墙）。 */
export function proseWallHits(text: string, maxChars = MAX_PROSE_LINE_CHARS): Array<{ line: number; length: number }> {
  const hits: Array<{ line: number; length: number }> = []
  let inFence = false
  const lines = text.split('\n')
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i] ?? ''
    if (/^\s*(```|~~~)/.test(line)) {
      inFence = !inFence
      continue
    }
    if (inFence || /^\s*\|/.test(line)) continue
    if (line.length > maxChars) {
      hits.push({ line: i + 1, length: line.length })
    }
  }
  return hits
}

export interface DocBudgetContext extends GateContext {
  readonly budgets?: ReadonlyArray<readonly [string, number]> | undefined
  readonly checkSkills?: boolean | undefined
  readonly skillCap?: number | undefined
  readonly checkActiveIndexes?: boolean | undefined
  readonly activeIndexCap?: number | undefined
}

export function run({
  root,
  ok,
  fail,
  warn,
  budgets = DOC_BYTE_BUDGETS,
  checkSkills = budgets === DOC_BYTE_BUDGETS,
  skillCap = SKILL_BYTE_CAP,
  checkActiveIndexes = budgets === DOC_BYTE_BUDGETS,
  activeIndexCap = ACTIVE_INDEX_BYTE_CAP,
}: DocBudgetContext): void {
  for (const [rel, cap] of budgets) {
    if (!existsSync(join(root, rel))) {
      fail('doc-budget', `${rel} 不在盘上——受预算管的常驻文档不许消失（内容该搬去哪就搬，文件本身留着）`)
      continue
    }
    const text = readFileSync(join(root, rel), 'utf8')
    const bytes = Buffer.byteLength(text, 'utf8')
    const proseCheck = rel === 'AGENTS.md' || rel.startsWith('docs/')
    const walls = proseCheck ? proseWallHits(text) : []
    const first = walls[0]
    if (first !== undefined) {
      fail(
        'doc-budget',
        `${rel}:${String(first.line)} 单行正文 ${String(first.length)} 字符超上限 ${String(MAX_PROSE_LINE_CHARS)}`
        + '（禁止单行压缩正文墙，请按语义拆段或列表）',
      )
    }
    if (bytes > cap) {
      fail('doc-budget', `${rel} ${String(bytes)}B 超上限 ${String(cap)}B（先搬内容到该去的家，再压；不直接提额）`)
    } else if (rel.startsWith('docs/') && !rel.startsWith('docs/reference/') && bytes > Math.floor(cap * (1 - HEADROOM_FLOOR))) {
      fail('doc-budget', `${rel} ${String(bytes)}/${String(cap)}B，headroom <5%（DSH 目标内留白；先搬/压，不提额）`)
    } else if (bytes < Math.ceil(cap * (1 - SLACK_FLOOR))) {
      const detail = `${rel} ${String(bytes)}B 只占上限 ${String(cap)}B 的 ${String(Math.round((bytes / cap) * 100))}%`
        + `（空置 >${String(Math.round(SLACK_FLOOR * 100))}%：按现行内容下调上限，或 Note 论证保留）`
      if (warn === undefined) fail('doc-budget', detail)
      else warn('doc-budget', detail)
    } else if (walls.length === 0) {
      ok(`doc-budget ${rel} (${String(bytes)}/${String(cap)}B)`)
    }
  }

  if (checkSkills) {
    const skillsDir = join(root, '.agents/skills')
    if (!existsSync(skillsDir)) {
      fail('doc-budget', '.agents/skills 不在盘上——开发 skill 目录缺失')
      return
    }
    const skillDirs = readdirSync(skillsDir, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
      .sort()
    const skillFiles = skillDirs
      .map(name => `.agents/skills/${name}/SKILL.md`)
      .filter(rel => existsSync(join(root, rel)))
    if (skillFiles.length === 0) {
      fail('doc-budget', '.agents/skills/ 未扫到任何 SKILL.md（空集不是通过）')
      return
    }
    let maxBytes = 0
    let maxRel = ''
    let skillFailed = false
    for (const rel of skillFiles) {
      const bytes = Buffer.byteLength(readFileSync(join(root, rel), 'utf8'), 'utf8')
      if (bytes > maxBytes) { maxBytes = bytes; maxRel = rel }
      if (bytes > skillCap) {
        skillFailed = true
        fail('doc-budget', `${rel} ${String(bytes)}B 超开发 skill 上限 ${String(skillCap)}B（删与 policy/docs 重复的细则，改为单跳链接）`)
      }
    }
    if (!skillFailed) {
      ok(`doc-budget .agents/skills ×${String(skillFiles.length)}（最大 ${maxRel} ${String(maxBytes)}/${String(skillCap)}B）`)
    }
  }

  if (checkActiveIndexes) {
    let maxBytes = 0
    let maxRel = ''
    let activeFailed = false
    for (const rel of ACTIVE_INDEX_FILES) {
      const fullPath = join(root, rel)
      if (!existsSync(fullPath)) {
        activeFailed = true
        fail('doc-budget', `${rel} 不在盘上——活跃队列索引不许消失`)
        continue
      }
      const bytes = Buffer.byteLength(readFileSync(fullPath, 'utf8'), 'utf8')
      if (bytes >= maxBytes) { maxBytes = bytes; maxRel = rel }
      if (bytes > activeIndexCap) {
        activeFailed = true
        fail(
          'doc-budget',
          `${rel} ${String(bytes)}B 超活跃索引上限 ${String(activeIndexCap)}B（活跃目录只留活跃清单与模板，已结流水随卡迁入 _archive/）`,
        )
      }
    }
    if (!activeFailed) {
      ok(`doc-budget active-indexes ×${String(ACTIVE_INDEX_FILES.length)}（最大 ${maxRel} ${String(maxBytes)}/${String(activeIndexCap)}B）`)
    }
  }
}
