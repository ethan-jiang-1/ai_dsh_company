/**
 * converge.ts 的纯判定规则（判据单一来源；IO 留在驱动脚本，tests/tools/converge-rules.spec.ts 消费）。
 * 两条规则各有自己的事故卡：journal 归属 = 2026-10-12 前缀误吞教训（BUG-014 卡引用）；
 * 查重锚 = BUG-014（子串查重假跳过）。证据目录解析（BUG-015）已随 2026-10-30 证据家迁移删除。
 */
import { existsSync, readdirSync, statSync } from 'node:fs'
import { join, sep } from 'node:path'

/** journal 文件名 → 所属 slug；无属主 = null（当轮散件，不清）。
 *  规则：剥日期后精确等于 slug，或以 slug- 开头且**不与任何其他 slug 精确同名**
 *  （裸前缀匹配会误吞后继 slug——2026-10-12 实测：收敛 ai-coding-security-2026 时
 *  把未闭合的 -light / -v2 两 slug 的 journal 一并清了）。 */
export function journalSlug(fileName: string, slug: string, allSlugs: readonly string[] = []): string | null {
  const stripped = fileName.replace(/^\d{4}-\d{2}-\d{2}-/, '').replace(/\.md$/, '')
  if (stripped !== slug && allSlugs.includes(stripped)) return null // 它是另一个 slug 的正主
  return stripped === slug || stripped.startsWith(`${slug}-`) ? fileName : null
}

/**
 * 收敛前置：本动议**是否有可收割的 journal**（2026-10-16 立，事故 = ai-transformation-2026-v4）。
 *
 * 为什么需要它：`converge.ts` 的 journal 收割预览**只报数、不设前置**——一场动议即使
 * 五职零留痕也照样「可收敛」，收敛动作把 live journal 清掉（`git rm`）之后，**没有任何
 * 痕迹**能证明它曾经缺留痕。实测现场：`ai-transformation-2026-v4`（10-10 kickoff、10-11
 * closed、已归档）在 live 与 `kb/archive/` 两处**都没有任何 journal**，而 `journal-audit`
 * 只能事后按会话报**缺席 6 条**——坑在收敛这一步，闸门却只在事后响。
 *
 * ⚠ 只数、不判性质：函数回答「有几篇 journal 可收割」；「缺留痕该不该放行」是人的判断
 * （`--allow-no-journal` 显式放行即留痕），不在纯函数里替人拍。
 * @param input - `{ slug, journals }`；`journals` = 该动议可收割的 journal（`harvestJournal` 的产物）。
 * @returns `{ count, missing }`；`missing === true` ⇒ 零篇，收敛前置未满足。
 */
export function journalPresence(input: {
  slug?: string | undefined
  journals?: readonly unknown[] | undefined
}): { count: number; missing: boolean } {
  const count = (input.journals ?? []).length
  return { count, missing: count === 0 }
}

export interface ConvergenceSliceScene {
  name: string
  kind?: string | undefined
  path: string
}

/**
 * 收敛切片的识别与计量（2026-10-16 立；事故 = 预算门禁的过滤器只认旧命名）。
 *
 * 为什么住这里：**收敛切片的命名有两代**——旧 `memory-convergence-<日期>[-N]`（至 2026-10-07）、
 * 新 `convergence-<日期>`（2026-10-30 起不再新写：证据随归档件走 `deliverables-archive/<dir>/journal/`；
 * 本判据只为存量与预算口径保留）。命名知识属收敛面，
 * 所以过滤器住这里、由预算与场景活性门禁（`checks/gates/replay-scene-liveness.ts`）消费；判据单一来源，
 * 且可被 keyless 单测直接钉（`checks/**` 不许被 tests 导入 ⇒ 住在门禁里就测不到）。
 */
export function convergenceSlices(input: {
  scenes?: readonly ConvergenceSliceScene[]
  bytesOf: (path: string) => number
}): { scenes: ConvergenceSliceScene[]; bytes: number } {
  const scenes = (input.scenes ?? []).filter(scene => /^(?:memory-)?convergence-/.test(scene.name))
  const bytes = scenes.reduce((sum, scene) => sum + input.bytesOf(scene.path), 0)
  return { scenes, bytes }
}

export interface ConvergenceResumeResult {
  resumable: boolean
  reason: 'ok' | 'still-active' | 'directions-missing'
  remaining: string[]
}

/**
 * 半态续跑判定（2026-10-16 立，BUG-020：崩溃在收敛中途且工具认不出半态）。
 *
 * 现场：收敛是一串有副作用的顺序操作（证据副本 → 交付物 fs rename + git add → 清 live journal
 * → 台账行 → 打印 backfill 指引）。`git rm` 撞未跟踪 journal 时抛在**第 3 步**，盘面停在
 * 「交付物已入归档家、journal 清一半、台账未追加」；而 `converge(slug)` 的前置只认**活跃区**的
 * slug ⇒ 重跑得「deliverables/ 下无此目录」，半态无法被工具自己接手。
 *
 * 判据只读**可观察状态**（两处目录在不在 + 还有几篇 live journal 可收割），不猜过程。
 */
export function convergenceResume(input: {
  dirName?: string
  hasFinal?: boolean
  archived?: boolean
  journalled?: boolean
}): ConvergenceResumeResult {
  if (input.hasFinal) return { resumable: false, reason: 'still-active', remaining: [] }
  if (!input.archived) return { resumable: false, reason: 'directions-missing', remaining: [] }
  const remaining: string[] = []
  if (input.journalled) remaining.push('journal')
  remaining.push('ledger', 'backfill')
  return { resumable: true, reason: 'ok', remaining }
}

/**
 * 归档区里找一场动议的 journal（converge 的证据副本形状）。
 *
 * 事故（2026-10-16）：`converge.ts` 把 journal 留底到 `<场景>/<dirName>/journal/<role>/`，
 * 而 `journal-audit` 只查老形状 `<场景>/workspace.actual/kb/<role>/journal/`（那是
 * `memory-convergence-*` 时代的整盘拷贝形状）⇒ **命名换代时这条链接断了**：收敛过的场次
 * 明明有证据在盘，审计却报「五职全缺席」。实测 16 条缺席里 9 场有证据。
 * @param input - `{ dirs, slug }`：`dirs` = 候选目录（由调用方按形状枚举）；`slug` = 目标动议。
 * @returns 命中文件的**绝对路径**；未命中 = null。
 */
export function pickArchivedJournal(input: { dirs?: readonly string[]; slug: string }): string | null {
  // ⚠ **只认文件名命中**（2026-10-16 两次实测定的口径）：
  //   ① 先试「文件名含 slug」——最强证据，唯一可靠；
  //   ② 文件名认不出 slug 时（`date-pending-<slug>.md` 这类历史命名）**才**退回「文件名末尾段 == slug」
  //      的精确等值，不做**正文包含**。
  // 为什么不做正文包含：journal 正文常引用别的 slug（判决、交叉引用），包含式匹配会把 A 场的
  // 纪要当成 B 场的证据——实测 `emergency-x` 的 coo 行被解析到 `role-boundary-diagnosis-2026/journal/coo/…`
  // （完全无关的一份文件），那是**假阳性在场**：比漏报更坏，因为它会静默掩盖真缺口。
  for (const dir of input.dirs ?? []) {
    if (!existsSync(dir)) continue
    let names: string[]
    try { names = readdirSync(dir) } catch { continue }
    for (const name of names) {
      const path = join(dir, name)
      let isFile = false
      try { isFile = statSync(path).isFile() } catch { continue }
      if (!isFile) continue
      if (name.includes(input.slug)) return path
      // 历史命名：`<前缀>-<slug>.md` / `date-pending-<slug>.md` ⇒ 剥 `.md` 后按 `-` 分段做**精确尾段**判等
      const base = name.replace(/\.md$/, '')
      if (base === input.slug || base.endsWith(`-${input.slug}`)) return path
    }
  }
  return null
}

/**
 * 台账「参与」列的规范写法（2026-10-16 立；口径唯一家 = 门禁 `checks/gates/ledger-participation.ts` 注释）。
 *
 * 为什么住这里：**写入点（`converge.ts` 追加台账行）与守卫（门禁）必须同一把尺**——否则
 * 收敛写进去的行会被自家门禁判红（2026-10-16 实测：真动议收敛后新增一行即触发
 * `ledger-participation` 红，因为写入点照抄 meta 的「参与」原文 `CEO+VP-Eng+VP-Sales+COO+CFO`）。
 */
export function canonicalParticipation(raw: unknown): string {
  const ROLE_ORDER = ['CEO', 'VP-Eng', 'VP-Sales', 'COO', 'CFO', 'CMO']
  const FIVE = ROLE_ORDER.slice(0, 5)
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (value === '') return '—'
  if (value === '全员五人' || value === 'CEO+全职能') return '全员五人'
  if (value === '全员六人') return '全员六人'
  const parts = value.replace(/（[^）]*）/g, '').split('+').map(part => part.trim()).filter(Boolean)
  const uniq = [...new Set(parts)]
  if (uniq.length === 0 || uniq.some(role => !ROLE_ORDER.includes(role))) return '—'
  if (uniq.length === FIVE.length && uniq.every(role => FIVE.includes(role))) return '全员五人'
  if (uniq.length === ROLE_ORDER.length) return '全员六人'
  return uniq.sort((a, b) => ROLE_ORDER.indexOf(a) - ROLE_ORDER.indexOf(b)).join('+')
}

/** CHARTER 是否已有该 slug 的历史纪要**条目**。
 *  锚 = 条目行形「- <YYYY-MM-DD> · <slug>（」——整文件子串查重（includes）会被
 *  引用路径里的 slug 字样误触（BUG-014：COO 的证据路径含 slug → 假跳过、条目漏登）。 */
export function charterHasEntry(charterText: string, slug: string): boolean {
  const esc = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^\\s*-\\s*\\d{4}-\\d{2}-\\d{2}(?:\\s+\\d{2}:\\d{2}(?::\\d{2})?)?\\s*·\\s*${esc}（`, 'm').test(charterText)
}

export interface ConvergeFlags {
  slug: string | undefined
  dryRun: boolean
  charterBackfill: string | undefined
  allowNoJournal: boolean
  allowOpenFindings: boolean
  resume: string | undefined
}

/** CLI 旗标解析（纯函数）——参数唯一源在 converge.ts 头注（BUG-016：未知旗标曾静默收下）。 */
const KNOWN_FLAGS = [
  '--slug', '--dry-run', '--charter-backfill', '--resume', '--allow-no-journal', '--allow-open-findings', '--rebuild-index',
]
export function parseFlags(args: readonly string[]): ConvergeFlags {
  for (const a of args) {
    if (a.startsWith('--') && !KNOWN_FLAGS.includes(a)) {
      throw new Error(
        `未知旗标 ${a}——认识：--slug <目录名> / --dry-run / --charter-backfill <目录名>`
        + ' / --allow-no-journal / --allow-open-findings / --resume <目录名> / --rebuild-index；无参 = 计划模式',
      )
    }
  }
  const argOf = (name: string): string | undefined => {
    const i = args.indexOf(`--${name}`)
    if (i === -1) return undefined
    const value = args[i + 1]
    if (value === undefined || value.startsWith('--')) throw new Error(`--${name} 需要一个目录名`)
    return value
  }
  const slug = argOf('slug')
  const charterBackfill = argOf('charter-backfill')
  const resume = argOf('resume')
  const actions = [slug, charterBackfill, resume].filter(Boolean)
  if (actions.length > 1) throw new Error('一次只能一个动作：--slug / --charter-backfill / --resume 三选一')
  if (args.includes('--rebuild-index') && actions.length > 0) throw new Error('--rebuild-index 不能与其他动作同用')
  if (args.includes('--rebuild-index') && args.includes('--dry-run')) throw new Error('--rebuild-index 不能与 --dry-run 同用')
  return {
    slug,
    dryRun: args.includes('--dry-run'),
    charterBackfill,
    allowNoJournal: args.includes('--allow-no-journal'),
    allowOpenFindings: args.includes('--allow-open-findings'),
    resume,
  }
}

/**
 * 归档搬移的**步骤计划**（2026-10-13）。为什么不再用 `git mv`：自本日起交付物的 `drafts/**`
 * （含 `sources/`）**不进 git**（仓库瘦身，见 archived Note 2026-10-13-workspace-slimming），
 * 而 `git mv <目录>` 遇到未跟踪文件会 fatal（`not under version control`）——目录必须用
 * **文件系统搬**。2026-10-30 起 run bundle 的 `company-workspace/` 整树 gitignored，归档不再做
 * `git add`（显式 add 忽略路径会 fatal）；计划只给 from/to，执行 = 纯 fs rename。
 */
export function archiveMovePlan(dirName: string, wsRel = 'company-workspace'): { from: string; to: string } {
  const from = join(wsRel, 'deliverables', dirName).split(sep).join('/')
  const to = join(wsRel, 'deliverables-archive', dirName).split(sep).join('/')
  return { from, to }
}

/**
 * 收敛/续跑后重建成品索引的**命令形状**（2026-10-20；成品目录卡的「未接 converge」）。
 * 为什么只给形状、不在这里起进程：回归层不许起子进程（layering 守卫），真执行留在
 * `tools/repo/converge.ts` 驱动层；生成器是单一来源（`tools/repo/deliverables-index.ts`），
 * 收敛器不重写扫描逻辑。
 */
export function catalogIndexInvocation({
  root,
  execPath = process.execPath,
}: {
  root: string
  execPath?: string | undefined
}): { command: string; args: string[]; cwd: string } {
  return { command: execPath, args: ['--import', 'tsx/esm', join(root, 'tools', 'repo', 'deliverables-index.ts')], cwd: root }
}

/**
 * 收敛就绪判据里的「一句话结论未回填」判定（2026-10-20；事故 = 真结论里**提到**「未回填」
 * 被当成占位，ai-transformation-2026-v2 明明有完整结论却被计划档判「未备」）。
 * 只认**整值就是占位**：空串 / `回填` / `待回填` / 括号包的这两种；正文里的「未回填」是内容。
 */
export function isPlaceholderConclusion(value: string): boolean {
  const trimmed = value.trim()
  if (trimmed === '') return true
  return /^[（(]?\s*(?:待)?回填\s*[）)]?$/.test(trimmed)
}

export interface AssessReason {
  code: string
  message: string
  override?: 'allowNoJournal' | 'allowOpenFindings'
}

export interface AssessState {
  slug?: string
  closed?: string
  conclusion?: string
  hasFinal?: boolean
  archived?: boolean
  journals?: readonly unknown[]
  findings?: { ok?: boolean | undefined; detail?: string | undefined } | undefined
}

export interface AssessFlags {
  allowNoJournal?: boolean
  allowOpenFindings?: boolean
}

export interface AssessResult {
  ready: boolean
  reasons: AssessReason[]
  blocking: AssessReason[]
  accepted: string[]
}

/**
 * 「可收敛」判据的单一来源（2026-10-23，架构评审候选 1）。
 */
export function assess(state: AssessState, flags: AssessFlags = {}): AssessResult {
  const reasons: AssessReason[] = []
  if (!/\d{4}-\d{2}-\d{2}/.test(state.closed ?? '')) reasons.push({ code: 'closed-missing', message: 'meta.closed 未回填' })
  if (isPlaceholderConclusion(state.conclusion ?? '')) reasons.push({ code: 'conclusion-missing', message: '一句话结论未回填' })
  if (!state.hasFinal) reasons.push({ code: 'no-final', message: '无 final' })
  if (state.archived) reasons.push({ code: 'already-archived', message: '已存在同名归档' })
  if (journalPresence({ slug: state.slug, journals: state.journals }).missing) {
    reasons.push({ code: 'no-journal', message: '零 journal（收工留痕缺口）——补齐或显式 --allow-no-journal', override: 'allowNoJournal' })
  }
  if (state.hasFinal && state.findings?.ok === false) {
    reasons.push({
      code: 'open-findings',
      message: `有未结审计发现：${String(state.findings.detail)}`,
      override: 'allowOpenFindings',
    })
  }
  const blocking = reasons.filter(reason => !(reason.override && flags[reason.override]))
  const accepted = reasons
    .filter(reason => reason.override && flags[reason.override])
    .map(reason => reason.code)
  return { ready: blocking.length === 0, reasons, blocking, accepted }
}

export interface ConvergeStep {
  kind: string
  label?: string
  [k: string]: unknown
}

/**
 * 收敛动作序列（数据，不是 IO）——`--dry-run` 的清单与执行器消费**同一份**（2026-10-23 第二刀）。
 */
export function steps(state: {
  dirName: string
  conclusion: string
  journal?: readonly { role: string; file: string }[]
  wsRel?: string
}): ConvergeStep[] {
  const journal = state.journal ?? []
  const wsRel = state.wsRel ?? 'company-workspace'
  const move = archiveMovePlan(state.dirName, wsRel)
  const journalRel = `${wsRel}/deliverables-archive/${state.dirName}/journal`
  return [
    { kind: 'evidence-copy', label: `证据副本 → ${journalRel}/（journal ×${journal.length} 随交付物搬移；不再写 snapshots/）` },
    { kind: 'rewrite-refs', label: '重指 CHARTER/notes 路径指针', dirName: state.dirName, journal },
    {
      kind: 'archive-move',
      label: `fs rename ${wsRel}/deliverables/${state.dirName} → ${wsRel}/deliverables-archive/${state.dirName}`,
      ...move,
    },
    ...journal.map(entry => ({
      kind: 'clear-journal',
      label: `清 live journal kb/${entry.role}/journal/${entry.file}（副本已入归档件 journal/）`,
      entry,
    })),
    { kind: 'ledger-append', label: `台账追加一行（逐字取 meta：${state.conclusion.slice(0, 40)}…）` },
    { kind: 'rebuild-index', label: '成品索引重建（tsx tools/repo/deliverables-index.ts）' },
    {
      kind: 'backfill-hint',
      label: `CHARTER 历史纪要补登：tsx tools/repo/converge.ts --charter-backfill ${state.dirName}（结论逐字取 meta）`,
    },
  ]
}
