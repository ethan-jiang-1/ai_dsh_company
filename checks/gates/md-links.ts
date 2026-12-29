// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { existsSync, readFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { companyDocMarkdownFiles, isEvidencePath, markdownLinkTargets, validateMarkdownLinks } from '../../tools/lib/core/markdown-links.ts'
import { errorMessage } from '../../tools/lib/core/window-contract.ts'
import { RUN_BUNDLE_PATHS } from '../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'
import { gitIgnoredTargets } from './lib/repo-closed.ts'
import { indexFiles, type GateContext } from './lib/worktree-files.ts'

// ── 2. 当前源文档的 Markdown 引用：文件 + 标题锚点 + reference definitions ──────
// 负例留证 2026-09-27：公司手册追加死链 → link 红。
// 磁盘发现含未跟踪的新 Note；根部/docs/notes/checks/pack + `.dsh-company/README.md` 与 `kb/**`（journal/deliverables 排除）。
// 公司盘是本地证据面：坏链报 WARN（不阻塞提交）；仓库源文档坏链仍 FAIL。
// 生成物、vendor 源、dev/snapshots、journal/deliverables、明确归档不作出链检查源。
//
// 2026-11-25 立 **repo-closed 判据**（动机 = CI run 45421906380：连续 22 次红、本机 ALL PASS）：
//   `outside` = 相对链接逃出仓库根（只在作者机器上与相邻研究树重合）；
//   `ignored` = 目标存在但被 git 忽略（`lib/**` 等构建产物：本机有、干净 clone 无）。
// 两类以前都被 existsSync 放行，于是门禁的绿依赖作者磁盘状态。判据改为「干净 clone 里能不能解析」。
// 2026-12-29（R3 Wave 1）：将原独立 `link-debt` 门禁（`moved` / `live` 证据欠账棘轮）并入本门（58 → 57 门），
//   避免重复扫全仓 Markdown；`checks/gates/lib/link-debt.json` 基线不变。
// 负例留证 2026-11-03：向活 Note 追加 `[x](../../snapshots/visual/zz-missing.png)` → `FAIL md-links (link-debt): moved 1 > 基线 0`；删除 → 绿。
// 负例留证 2026-11-25（实跑）：docs/ 临时写 `[x](../../outside.md)` → `outside` 红；
//   写 `[x](../packages/company-pack/lib/client.js)`（文件在场且 gitignored）→ `ignored` 红；还原 → 绿。
// 负例留证 2026-12-13（vendor 残留收口）：链接到 `vendor/dsh` 幽灵残留目录或 `lib/` 产物 → `ignored` 红（`tests/checks/gates-negative.test.ts`）。
const REASON_TEXT: Record<string, string> = {
  outside: 'repo 外目标（相对链接逃出仓库根；干净 clone 必断——改成代码路径或 URL）',
  ignored: 'gitignored 目标（本机有、干净 clone 无——别把构建/运行产物当活链接）',
  target: '目标不存在',
  anchor: '标题锚点不存在',
  encoding: 'URL 转义非法',
}

const DEBT_CLASSES = ['moved', 'live'] as const
type DebtClass = (typeof DEBT_CLASSES)[number]

function checkLinkDebt(root: string): { ok: boolean; detail: string } {
  const baselinePath = join(root, 'checks/gates/lib/link-debt.json')
  if (!existsSync(baselinePath)) {
    return { ok: false, detail: 'checks/gates/lib/link-debt.json 缺失——没有基线就没有棘轮' }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(baselinePath, 'utf8'))
  } catch (error: unknown) {
    return { ok: false, detail: `link-debt 基线不可解析：${errorMessage(error)}` }
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, detail: 'link-debt 基线必须是 JSON 对象' }
  }
  const baselineRaw = parsed as Record<string, unknown>
  const missingKeys = DEBT_CLASSES.filter(key => typeof baselineRaw[key] !== 'number')
  if (missingKeys.length > 0) {
    return { ok: false, detail: `link-debt 基线缺字段 ${missingKeys.join(', ')}` }
  }
  const baseline: Record<DebtClass, number> = {
    moved: baselineRaw.moved as number,
    live: baselineRaw.live as number,
  }
  const counts: Record<DebtClass, number> = { moved: 0, live: 0 }
  const samples: Record<DebtClass, string[]> = { moved: [], live: [] }
  const existsCache = new Map<string, boolean>()
  const pathExists = (p: string): boolean => {
    let hit = existsCache.get(p)
    if (hit === undefined) {
      hit = existsSync(p)
      existsCache.set(p, hit)
    }
    return hit
  }
  for (const sourceRel of indexFiles(root).filter(file => file.endsWith('.md'))) {
    if (sourceRel.startsWith('packages/company-pack/content/') || sourceRel.endsWith('.expected.md')) continue
    if (sourceRel.startsWith('notes/archived/') || sourceRel.startsWith('_backlog/_archive/') || sourceRel.startsWith('snapshots/receipts/')) continue
    const absolute = join(root, sourceRel)
    if (!pathExists(absolute)) continue
    let targets: Set<string>
    try {
      targets = markdownLinkTargets(absolute)
    } catch (error: unknown) {
      return { ok: false, detail: `${sourceRel} 解析失败：${errorMessage(error)}` }
    }
    for (const target of targets) {
      if (pathExists(target)) continue
      const targetRel = relative(root, target).split(sep).join('/')
      const kind: DebtClass = !targetRel.startsWith('..') && isEvidencePath(targetRel) ? 'moved' : 'live'
      counts[kind] += 1
      if (samples[kind].length < 5) samples[kind].push(`${sourceRel} → ${targetRel}`)
    }
  }
  const grown = DEBT_CLASSES.filter(key => counts[key] > baseline[key])
  if (grown.length > 0) {
    return {
      ok: false,
      detail: grown.map(key => `link-debt ${key} ${String(counts[key])} > 基线 ${String(baseline[key])}`
        + (samples[key].length > 0 ? `：${samples[key].join('；')}` : '')).join(' / '),
    }
  }
  return {
    ok: true,
    detail: `link-debt moved ${String(counts.moved)} / live ${String(counts.live)}`,
  }
}

export function run({ root, ok, fail, warn }: GateContext): void {
  const isIgnored = (targets: string[]): Set<string> => gitIgnoredTargets(root, targets)
  const repo = validateMarkdownLinks(root, { isIgnored })
  for (const v of repo.violations) {
    fail(
      v.file.startsWith('notes/') ? 'notes-link' : 'link',
      `${v.file}:${String(v.line)} → ${v.url} (${REASON_TEXT[v.reason] ?? v.reason})`,
    )
  }
  // 公司盘是本地证据面（gitignored）；它的坏链报 WARN，不阻塞提交字节。
  const companyDocs = {
    readme: join('company-workspace', RUN_BUNDLE_PATHS.readme),
    kb: join('company-workspace', RUN_BUNDLE_PATHS.kb),
  }
  const companyFiles = companyDocMarkdownFiles(root, companyDocs)
  const company = companyFiles.length === 0
    ? { files: [], linkCount: 0, violations: [] }
    : validateMarkdownLinks(root, { isIgnored, onlyFiles: companyFiles })
  const companyViolations = company.violations.filter(v => v.file.startsWith('company-workspace/'))
  if (companyViolations.length > 0) {
    const detail = companyViolations.slice(0, 8)
      .map(v => `${v.file}:${String(v.line)} → ${v.url} (${REASON_TEXT[v.reason] ?? v.reason})`)
      .join('；') + (companyViolations.length > 8 ? ` …共 ${String(companyViolations.length)} 处` : '')
    if (warn === undefined) fail('md-links-company', detail)
    else warn('md-links-company', `本地公司盘断链（不阻塞提交）：${detail}`)
  }
  const debt = checkLinkDebt(root)
  if (!debt.ok) {
    fail('md-links', debt.detail)
  }
  if (repo.files.length + companyFiles.length === 0) {
    fail('md-links', '未发现任何 Markdown 文档（仓内与公司盘均为 0 文件，空集不得假绿）')
  }
  if (
    repo.files.length + companyFiles.length > 0
    && repo.violations.length === 0
    && debt.ok
    && (companyViolations.length === 0 || warn !== undefined)
  ) {
    ok(`md-links (含 notes + ${debt.detail}) ×${String(repo.linkCount)} / ${String(repo.files.length)} files`)
  }
}
