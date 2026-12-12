// 交付物**声明对账**的纯逻辑实现（R4「成品流程」轮；2026-10-16 第三轮结构收敛自
// deliverables.ts 按「形状与身份 / 声明对账」拆出——本文件只做会话声明与盘上比对）。
//
// 判据的合同家 = `packages/company-pack/content/AGENTS.md` 点名的
// `content/generic/deliverable-states.md`（交付物三态）；动机与依据 =
// `notes/archived/architecture/2026-10-16-deliverables-audit-seam.md`（验收判据 1）。
//
// 三态：
//   成品    `deliverables/<slug>/final.md`          —— 必须来自一次 Lead 会话的 `present`
//   过程稿  `deliverables/<slug>/drafts/<role>.md`  —— 角色自己的稿子，不是对外文本
//   排练    `snapshots/<round>-*/` 或删除            —— 不进 `deliverables/`
//
// 为什么"成品"限定 **Lead 会话**：`content/AGENTS.md` 的承诺权已写明"只有 CEO 能
// 对外发布结论……任何对外文本在 CEO `present` 之前都只是草稿"。实测（R2 归档）CFO 调用过 3 次
// `present`、VP-Sales 1 次——若不限归属，过程稿会与 CEO 定稿平级，"哪些是成品"仍答不上来。
//
// 判据按**交付物身份**（`slug` + 角色）比对，不按字面路径——这是为"三态迁移"留的口子：
// CEO 在 R1 声明的 `deliverables/kb-rag-assessment.md` 搬家成
// `deliverables/kb-rag-assessment/final.md` 之后，**那次声明依然成立**（同一份交付物、同一个
// 作者、同一个声明），否则迁移一次就把历史证据全判成 dangling——那是假阳性，不是违规。
// 身份解析（`deliverableId`）与盘上形状合法性（`classifyDeliverable`）住 ./deliverables.ts。
//
// 本模块**不做 I/O**：调用方把"工作区文件清单"与"会话日志文本"喂进来。于是同一份逻辑
// 既能在回归层（`tests/`，秒级、无 key）被直接断言，也能被运行场脚本（`checks/`，可起进程）
// 复用——分层纪律见 `docs/guides/dev-loop.md` §9.1。
import { basename, dirname, join } from 'node:path'
import { unknownText } from '../../tools/lib/core/window-contract.ts'
import {
  ARCHIVE_ROOT,
  ACTIVE_ROOT,
  DRAFTS_DIRNAME,
  FINAL_BASENAME,
  META_RESULTS,
  WARNING,
  validateMeta,
  classifyDeliverable,
  deliverableId,
  normalizeRel,
  type DeliverableIdentity,
} from '../../tools/lib/company/deliverables.ts'

export interface PresentedItem {
  path: string
  description?: unknown
}

export interface AuditedSession {
  id?: string | undefined
  agentPreset?: string | undefined
  delegationDepth?: number | undefined
  cwd?: string | undefined
  presented: readonly PresentedItem[]
}

export interface AuditViolation {
  code: string
  path: string
  detail: string
}

export interface AuditWarning {
  code: string
  slug?: string
  detail: string
}

export interface MetaLedgerInput {
  finalSlugs: readonly string[]
  metas: readonly { path: string; slug: string }[]
  ledgerDateBySlug?: ReadonlyMap<string, string>
  readMeta: (relPath: string) => string | undefined
}

export interface AuditDeliverablesInput {
  workspaceFiles: readonly string[]
  sessions: readonly AuditedSession[]
  legacyFlat?: boolean | undefined
  leadPreset?: string | undefined
  evidenceMissingBefore?: string | undefined
  onlySlug?: string | undefined
  presentPrefix?: string | undefined
}

export interface AuditDeliverablesResult {
  finals: Array<{ path: string; slug: string }>
  drafts: Array<{ path: string; slug: string; role: string }>
  metas: Array<{ path: string; slug: string }>
  sources: Array<{ path: string; slug: string }>
  materials: Record<string, string[]>
  violations: AuditViolation[]
  warnings: AuditWarning[]
  leadFinalSlugs: string[]
}

/** 公司盘目录名（v3 布局的唯一常数；运行场入口与快照口径都从这里取，不各自写死）。 */
export const RUN_BUNDLE_DIRNAME = '.dsh-company'

/**
 * 终态词表（反向门禁用，布局卡评审修正 6）：present 是收口动作 ⇒ 收口后「结果」必须是终态词。
 * 「进行中」合法但非终态——present 在而结果=进行中 = P6 病（收口了还挂着进行中）⇒ 红。
 */
export const META_FINAL_RESULTS = META_RESULTS.filter(word => word !== 'in-progress')

/**
 * 反向门禁（布局卡评审修正 6：present 在而结果≠终态 → 红；2026-10-04 code-review 补落）。
 * 射程：**Lead present 过的成品** × 其 meta 的「结果」字段——留空或「进行中」判红
 * （收口动作已发生，状态必须落终态）；无 meta 的成品不在射程（final-without-meta 观察项
 * T-9 盯守，避免同一条双报）。纯逻辑，IO 接线在 deliverables-check。
 */
export function presentResultRows(
  leadFinalSlugs: readonly string[],
  metaResultBySlug: ReadonlyMap<string, string>,
): Array<{ slug: string; result: string }> {
  const rows: Array<{ slug: string; result: string }> = []
  for (const slug of leadFinalSlugs) {
    const result = metaResultBySlug.get(slug)
    if (result === undefined) continue
    if (!META_FINAL_RESULTS.includes(result)) rows.push({ slug, result })
  }
  return rows
}

/** 判据违规代码（测试与脚本都按这些码断言，别用自由文本）。 */
export const VIOLATION = {
  /** 盘上有成品，但没有任何 Lead 会话的 `present` 提及它。 */
  FINAL_NOT_PRESENTED: 'final-not-presented',
  /** Lead 的 `present` 提及某成品，但盘上没有该交付物的成品。 */
  PRESENTED_FINAL_MISSING: 'presented-final-missing',
  /** 非 Lead 会话 `present` 了成品——越权（承诺权在 CEO）。 */
  FINAL_PRESENTED_BY_NON_LEAD: 'final-presented-by-non-lead',
  /** `deliverables/` 下的 `.md` 既不是成品也不是过程稿形状。 */
  UNSHAPED_FILE: 'unshaped-file',
  /** meta.md 形状不合法（缺必填行 / 枚举外取值 / 日期格式不对——validateMeta 的判红面）。 */
  META_SHAPE_BAD: 'meta-shape-bad',
  /** `present` 提及的过程稿在盘上找不到（反向检查）。 */
  DANGLING_PRESENT: 'dangling-present',
  /** 「pending-sources」派活行无 schedule 任务为证（闸门④：行动幻觉 = 口头已立提醒而 schedule.json 无锚）。 */
  PENDING_MATERIAL_WITHOUT_SCHEDULE: 'pending-material-without-schedule',
  /** 反向门禁：Lead present 过的成品，meta「结果」仍非终态（留空/进行中——布局卡评审修正 6）。 */
  PRESENT_RESULT_NOT_FINAL: 'present-result-not-final',
  /** 指定 `--only` 作用域时盘上命中 0 份成品与 0 份过程稿（拒绝静默假绿，BUG-422）。 */
  ONLY_SLUG_NOT_FOUND: 'only-slug-not-found',
}

/** 归一 `--only` 参数：同时接受裸 `slug` 与带日期前缀的目录名 `YYYY-MM-DD-<slug>`（BUG-422）。 */
export function normalizeOnlySlug(raw: unknown): string | undefined {
  if (raw === undefined) return undefined
  return unknownText(raw).trim().replace(/^\d{4}-\d{2}-\d{2}-/, '')
}

/**
 * 严格解析审计脚本 CLI 参数（拒绝未知参数，防止拼错 flag 时静默走默认值，BUG-422）。
 */
export function parseAuditCliArgs(
  argv: readonly string[],
  { valueFlags = [], boolFlags = [] }: { readonly valueFlags?: readonly string[]; readonly boolFlags?: readonly string[] } = {},
): { ok: boolean; help: boolean; unknown: string[]; values: Map<string, string>; bools: Set<string> } {
  const valueSet = new Set(valueFlags)
  const boolSet = new Set(boolFlags)
  const values = new Map<string, string>()
  const bools = new Set<string>()
  const unknown: string[] = []
  let help = false
  for (let i = 0; i < argv.length; i += 1) {
    const token = String(argv[i])
    if (token === '--help' || token === '-h') {
      help = true
      continue
    }
    if (valueSet.has(token)) {
      const next = argv[i + 1]
      if (next === undefined || next.startsWith('-')) {
        return { ok: false, help, unknown: [`${token} 缺少参数值`], values, bools }
      }
      values.set(token, next)
      i += 1
      continue
    }
    if (boolSet.has(token)) {
      bools.add(token)
      continue
    }
    unknown.push(token)
  }
  return { ok: unknown.length === 0, help, unknown, values, bools }
}

/** 身份比较用的键（`kind` 参与比较：成品与过程稿不能互相顶替）。 */
function idKey(id: DeliverableIdentity): string {
  return id.kind === 'draft' ? `${id.slug}\u0000draft\u0000${id.role}` : `${id.slug}\u0000${id.kind}`
}

/** Lead 会话的判据：`delegationDepth === 0` 且挂了公司入口角色的 preset。 */
export function isLeadSession(
  identity: { delegationDepth?: number | undefined; agentPreset?: string | undefined },
  leadPreset = 'ceo',
): boolean {
  return identity.delegationDepth === 0 && identity.agentPreset === leadPreset
}

/**
 * 事实阻塞闸门④审计纯逻辑（2026-10-10）：「pending-sources」派活行必须有 schedule 任务为证——
 * 缺锚 = 行动幻觉（卡兹克案实证：口头"已立提醒"而 schedule.json 为空）。
 */
export function uncoveredPendingMaterial(
  pendingTaskIds: readonly string[] | null | undefined,
  scheduleTasks: ReadonlyArray<
    { record?: { title?: unknown; prompt?: unknown }; title?: unknown; prompt?: unknown } | null | undefined
  > | null | undefined,
  slug: string,
  depsById: Readonly<Record<string, readonly string[]>> | null | undefined = {},
): string[] {
  const anchors = (scheduleTasks ?? [])
    .map((t) => {
      const rec = t?.record ?? t ?? {}
      const title = unknownText(rec.title)
      return { title, text: `${title}\n${unknownText(rec.prompt)}` }
    })
    .filter(anchor => anchor.title.includes(`pending-sources·${slug}·`))
  // T 号边界：前面不许接字母数字/连字符（`T-1` 是合法号），后面不许接数字（T1 ≠ T10）。
  const names = (id: string, text: string): boolean => new RegExp(`(?<![A-Za-z0-9-])${id}(?!\\d)`).test(text)
  const ids = pendingTaskIds ?? []
  const covered = new Set(ids.filter(id => anchors.some(anchor => anchor.text.includes('全部缺料') || names(id, anchor.text))))
  // 依赖链闭包：pending 内的前序任务已覆盖 ⇒ 后继也覆盖（只沿 pending 集合走，防把已完成任务当锚）。
  const pending = new Set(ids)
  let grew = true
  while (grew) {
    grew = false
    for (const id of ids) {
      if (covered.has(id)) continue
      const deps = (depsById?.[id] ?? []).filter(dep => pending.has(dep))
      if (deps.length > 0 && deps.some(dep => covered.has(dep))) {
        covered.add(id)
        grew = true
      }
    }
  }
  return ids.filter(id => !covered.has(id))
}

/**
 * 归档件违规降观察项（BUG-008 存量豁免口径，2026-10-10 用户拍板：注记豁免）：
 * `deliverables-archive/` 是只读历史——落在它上面的违规（如前审计时代的 final 无 present、
 * meta 词表漂移）转为 `legacy-archive:<原码>` 观察项并注记存量豁免；**active `deliverables/`
 * 照旧严判**。审计主战场是活盘，不是改写历史。
 */
export function partitionArchiveViolations(
  violations: readonly AuditViolation[],
): { violations: AuditViolation[]; warnings: AuditWarning[] } {
  const active: AuditViolation[] = []
  const legacy: AuditViolation[] = []
  for (const v of violations) {
    (typeof v.path === 'string' && v.path.startsWith(ARCHIVE_ROOT) ? legacy : active).push(v)
  }
  return {
    violations: active,
    warnings: legacy.map(v => ({
      code: `legacy-archive:${v.code}`,
      detail: `${v.path}｜${v.detail}——存量豁免（BUG-008 口径：归档件历史就历史，审计主战场 = active deliverables/）`,
    })),
  }
}

/**
 * meta.md **户口面**的纯判据（2026-10-03 布局卡 B1；2026-10-16 自 deliverables-check 抽出成
 * lib 纯逻辑，使这条判据能被 keyless 单测直接断言而不是只能靠真入口档）。
 */
export function metaLedgerFindings(input: MetaLedgerInput): {
  metas: Map<string, { path: string; fields: Map<string, string> }>
  results: Array<{ kind: 'violation' | 'warning'; code: string; path?: string; detail: string }>
} {
  const ledgerDateBySlug = input.ledgerDateBySlug ?? new Map<string, string>()
  const metas = new Map<string, { path: string; fields: Map<string, string> }>()
  const results: Array<{ kind: 'violation' | 'warning'; code: string; path?: string; detail: string }> = []
  for (const row of input.metas) {
    const body = input.readMeta(row.path)
    if (body === undefined) continue
    const verdict = validateMeta(body)
    metas.set(row.slug, { path: row.path, fields: verdict.fields })
    if (!verdict.ok) {
      results.push({
        kind: 'violation',
        code: VIOLATION.META_SHAPE_BAD,
        path: row.path,
        detail: `meta.md 形状不合法：${verdict.problems.join('；')}`,
      })
    }
  }
  for (const slug of input.finalSlugs) {
    if (!metas.has(slug)) {
      results.push({
        kind: 'warning',
        code: WARNING.FINAL_WITHOUT_META,
        detail: `成品 \`${slug}/final.md\` 在盘上但没有 meta.md（T-9：没有户口的成品绕过一切新检查）——补 \`meta.md\`（形状 = lib validateMeta）`,
      })
    }
  }
  for (const [slug, meta] of metas) {
    // `result:` 行缺失与留空都算未收口（BUG-371 后 result 可选；盲审 2026-11-24）。
    if ((meta.fields.get('result') ?? '') === '') {
      results.push({
        kind: 'warning',
        code: WARNING.META_RESULT_PENDING,
        detail: `\`${slug}/meta.md\` 的「结果」留空（存量迁移回填态）——收敛时维护者回填（词表 = lib META_RESULTS）`,
      })
    }
    const ledgerDate = ledgerDateBySlug.get(slug)
    if (ledgerDate !== undefined && ledgerDate !== 'date-pending' && meta.fields.get('kickoff') !== ledgerDate) {
      results.push({
        kind: 'warning',
        code: WARNING.META_LEDGER_MISMATCH,
        detail: `\`${slug}/meta.md\` kickoff = ${String(meta.fields.get('kickoff'))} ≠ 台账日期列 ${ledgerDate}——两笔账对不上，以会话日志 createdAt 复核后对齐一处`,
      })
    }
  }
  return { metas, results }
}

/**
 * 解析一份会话日志文本，取出判据要用的两件事：会话身份 + 全部 `deliverables/presented` 事件。
 * 纯函数（不读文件），未识别/损坏的行直接跳过——判据只认结构化事件，不猜。
 */
export function parseSessionLog(text: string): {
  id: string | undefined
  agentPreset: string | undefined
  delegationDepth: number | undefined
  cwd: string | undefined
  presented: Array<{ path: string; description: unknown }>
} {
  const identity: {
    id: string | undefined
    agentPreset: string | undefined
    delegationDepth: number | undefined
    cwd: string | undefined
  } = { id: undefined, agentPreset: undefined, delegationDepth: undefined, cwd: undefined }
  const presented: Array<{ path: string; description: unknown }> = []
  for (const line of text.split('\n')) {
    if (line === '') continue
    let event: {
      type?: unknown
      id?: string
      agentPreset?: string
      delegationDepth?: number
      cwd?: string
      data?: { files?: Array<{ path?: unknown; description?: unknown } | null | undefined> } | null
    }
    try {
      event = JSON.parse(line) as typeof event
    } catch {
      continue
    }
    if (event.type === 'session' && identity.id === undefined) {
      identity.id = event.id
      identity.agentPreset = event.agentPreset
      identity.delegationDepth = event.delegationDepth
      identity.cwd = event.cwd
      continue
    }
    if (event.type !== 'deliverables/presented') continue
    for (const file of event.data?.files ?? []) {
      if (typeof file?.path !== 'string') continue
      // `present` 工具在新版本把路径解析成**绝对路径**（如 `/…/company-workspace/deliverables/x/final.md`）；
      // 判据只认工作区相对路径。用会话 cwd 归一，否则新 present 会被误判成不存在（2026-10-20 真现场）。
      const normalized = normalizeRel(file.path)
      const cwd = identity.cwd?.replace(/\\/g, '/').replace(/\/$/, '')
      const path = cwd !== undefined && normalized.startsWith(`${cwd}/`)
        ? normalized.slice(cwd.length + 1)
        : normalized
      presented.push({ path, description: file.description })
    }
  }
  return { ...identity, presented }
}

/**
 * 运行场的两个根（v3 布局起不再重合，BUG-286）。
 * 本函数只做字符串算术（不碰文件系统）：两个 `*Deliverables` 由调用方探测后传入。
 */
export function resolveRunRoots({ workspace, bundleDeliverables = false, flatDeliverables = false, bundleDir = RUN_BUNDLE_DIRNAME }: {
  workspace: string
  bundleDeliverables?: boolean
  flatDeliverables?: boolean
  bundleDir?: string
}): { workspaceRoot: string; companyRoot: string; presentPrefix: string } {
  const top = workspace.replace(/\\/g, '/').replace(/\/+$/, '')
  // ① 给的是外层 workspace，数据在 <ws>/.dsh-company（v3 主路径）
  if (bundleDeliverables) return { workspaceRoot: top, companyRoot: join(top, bundleDir), presentPrefix: `${bundleDir}/` }
  // ② 给的是 <ws>/.dsh-company 本身：照样认外层（会话根按外层分组），只是把数据类型根退到外层
  if (flatDeliverables && basename(top) === bundleDir) return { workspaceRoot: dirname(top), companyRoot: top, presentPrefix: `${bundleDir}/` }
  // ③ 旧布局 / 已归档快照：deliverables/ 直接在给定根下（会话根也是它）
  return { workspaceRoot: top, companyRoot: top, presentPrefix: '' }
}

/**
 * 审计一个工作区的交付物三态。
 */
export function auditDeliverables(input: AuditDeliverablesInput): AuditDeliverablesResult {
  const { workspaceFiles, sessions } = input
  const legacyFlat = input.legacyFlat === true
  const leadPreset = input.leadPreset ?? 'ceo'
  // 只审一个 slug：按**归一后的 slug** 匹配（T-7；CLI `--only` 入口用 `normalizeOnlySlug` 剥日期前缀后再传入）。
  const onlySlug = input.onlySlug
  // 证据可得性（BUG-019，2026-10-16）：调用方声明「该日期之前的会话日志不可得」⇒ 落在该期内的
  // 「无 present 背书」从违规降为观察档（证据不可考 ≠ 声明缺失）。不声明 = 维持严格判红。
  const evidenceMissingBefore = input.evidenceMissingBefore
  // v3 布局：present 事件里的路径相对**外层** workspace，带 `.dsh-company/` 前缀时先剥掉再比对，
  // 否则同一份声明在 v3 盘上会被判成「没 present 过」（BUG-286 的第三处）。
  const presentPrefix = typeof input.presentPrefix === 'string' ? input.presentPrefix : ''
  const presentPathOf = (path: string): string => presentPrefix !== '' && path.startsWith(presentPrefix) ? path.slice(presentPrefix.length) : path
  // 成品的「日期」按两类真实形状取：① **归档件**在目录名前缀里（`deliverables-archive/<日期>-<slug>/…`）；
  // ② 活跃件**没有**日期在路径里，回落到 slug 内嵌的日期（`<...>-<YYYY>-<MM>` 这类命名）。
  // 取不到日期 ⇒ 视为**未覆盖**（有待判证据地判红，不静默放过）。
  const motionDateOf = (relPath: string): string | undefined => {
    const pathMatch = /(\d{4}-\d{2}-\d{2})-/.exec(relPath)
    if (pathMatch !== null) return pathMatch[1]
    const slug = deliverableId(relPath)?.slug
    if (slug === undefined) return undefined
    const parts = slug.split('-')
    for (let i = 0; i + 1 < parts.length; i++) {
      const year = String(parts[i])
      const month = String(parts[i + 1])
      if (/^\d{4}$/.test(year) && /^\d{2}$/.test(month)) return `${year}-${month}`
    }
    return undefined
  }
  const evidenceUncovered = (relPath: string): boolean => {
    if (evidenceMissingBefore === undefined) return false
    const date = motionDateOf(relPath)
    if (date === undefined) return false
    // 前缀比较：日期同为 `YYYY-MM-DD` 形状时字典序即时间序（缺日的 `YYYY-MM` 视为该月首日，早于任何同日之后）。
    return date < evidenceMissingBefore
  }
  const inScope = (path: string): boolean => onlySlug === undefined || deliverableId(path)?.slug === onlySlug

  const onDisk = new Set(workspaceFiles.map(normalizeRel).filter(inScope))
  const onDiskIds = new Set<string>()
  const finals: Array<{ path: string; slug: string }> = []
  const drafts: Array<{ path: string; slug: string; role: string }> = []
  const metas: Array<{ path: string; slug: string }> = []
  const sources: Array<{ path: string; slug: string }> = []
  const materials: Record<string, string[]> = {}
  const unshaped: string[] = []
  for (const file of onDisk) {
    const id = deliverableId(file)
    if (id !== undefined) onDiskIds.add(idKey(id))
    const verdict = classifyDeliverable(file, { legacyFlat })
    if (verdict.state === 'final') finals.push({ path: file, slug: verdict.slug })
    else if (verdict.state === 'draft') drafts.push({ path: file, slug: verdict.slug, role: verdict.role })
    else if (verdict.state === 'meta') metas.push({ path: file, slug: verdict.slug })
    else if (verdict.state === 'source') sources.push({ path: file, slug: verdict.slug })
    else if (verdict.state === 'material') {
      (materials[verdict.dir] ??= []).push(file)
    } else if ((file.startsWith(ACTIVE_ROOT) || file.startsWith(ARCHIVE_ROOT)) && file.endsWith('.md')) unshaped.push(file)
  }

  const leadFinalIds = new Set<string>()
  const leadDraftIds = new Set<string>()
  /** slug → 声明过它成品的 Lead 会话 id 集合（撞车检测用）。 */
  const leadFinalSessions = new Map<string, Set<string>>()
  const onDiskFinalIds = new Set<string>()
  for (const file of onDisk) {
    const id = deliverableId(file)
    if (id?.kind === 'final') onDiskFinalIds.add(idKey(id))
  }
  const nonLeadFinalIds = new Set<string>()
  /** presenter preset + 过程稿 id → 观察行（去重：同一会话反复 present 同稿只提醒一次）。 */
  const nonLeadDraftPresents = new Map<string, { slug: string; role: string; preset: string; path: string }>()
  for (const session of sessions) {
    const lead = isLeadSession(session, leadPreset)
    for (const { path: rawPresentedPath } of session.presented) {
      const path = presentPathOf(rawPresentedPath)
      if (!path.startsWith('deliverables/')) continue // kb/** 等不在判据射程内
      if (!inScope(path)) continue
      const id = deliverableId(path)
      if (id === undefined) continue
      if (id.kind === 'final') {
        if (lead) {
          leadFinalIds.add(idKey(id))
          const who = leadFinalSessions.get(id.slug) ?? new Set<string>()
          who.add(session.id ?? '(会话无 id)')
          leadFinalSessions.set(id.slug, who)
        } else if (onDiskFinalIds.has(idKey(id))) nonLeadFinalIds.add(idKey(id))
      } else if (lead) {
        leadDraftIds.add(idKey(id))
      } else if (id.kind === 'draft') {
        nonLeadDraftPresents.set(`${session.agentPreset ?? '?'}\u0000${idKey(id)}`, {
          slug: id.slug, role: id.role, preset: session.agentPreset ?? '?', path,
        })
      }
    }
  }

  const violations: AuditViolation[] = []
  /** 证据不可考而降档的件（观察项，不判红）——见基座 `WARNING.PRESENT_EVIDENCE_MISSING`。 */
  const evidenceMissing: AuditWarning[] = []
  for (const final of finals) {
    if (leadFinalIds.has(idKey({ slug: final.slug, kind: 'final' }))) continue
    if (evidenceUncovered(final.path)) {
      evidenceMissing.push({
        code: WARNING.PRESENT_EVIDENCE_MISSING,
        slug: final.slug,
        detail: `成品 \`${final.path}\` 没有 present 背书，但审计源声明 \`${String(evidenceMissingBefore)}\` 之前的会话日志不可得 ⇒ **证据不可考，不判红**（要判红就把可得日志喂全：\`--sessions <dir>\`）`,
      })
      continue
    }
    violations.push({
      code: VIOLATION.FINAL_NOT_PRESENTED,
      path: final.path,
      detail: '成品在盘上，但没有任何 Lead 会话的 deliverables/presented 事件声明过这份交付物',
    })
  }
  for (const key of leadFinalIds) {
    if (!onDiskIds.has(key)) {
      const [slug] = key.split('\u0000')
      violations.push({
        code: VIOLATION.PRESENTED_FINAL_MISSING,
        path: `deliverables/${String(slug)}/${FINAL_BASENAME}`,
        detail: 'Lead 声明过这份交付物的成品，但盘上找不到它的成品（迁移漏了？还是被删了？）',
      })
    }
  }
  // legacy 模式下不判越权：平铺形状里"成品 vs 过程稿"是名字启发式，把 VP 自己声明的草稿
  // 也当成成品路径，据此判越权是**假阳性**。越权只在新形状下判（过程稿有自己的家 `drafts/`）。
  if (!legacyFlat) {
    for (const key of nonLeadFinalIds) {
      const [slug] = key.split('\u0000')
      violations.push({
        code: VIOLATION.FINAL_PRESENTED_BY_NON_LEAD,
        path: `deliverables/${String(slug)}/${FINAL_BASENAME}`,
        detail: '非 Lead 会话把这份东西声明成了成品——承诺权在 CEO（content/AGENTS.md）',
      })
    }
  }
  for (const path of unshaped) {
    violations.push({
      code: VIOLATION.UNSHAPED_FILE,
      path,
      detail: `deliverables(-archive)/ 下的 .md 必须是 <slug>/${FINAL_BASENAME}、<slug>/meta.md 或 <slug>/${DRAFTS_DIRNAME}/<role>.md`,
    })
  }
  // 反向检查：Lead 声明过的过程稿必须还在盘上（过程稿是 CEO 引用的证据，丢了要报）。
  for (const key of leadDraftIds) {
    if (onDiskIds.has(key)) continue
    const [slug, , role] = key.split('\u0000')
    violations.push({
      code: VIOLATION.DANGLING_PRESENT,
      path: `deliverables/${String(slug)}/${DRAFTS_DIRNAME}/${String(role)}.md`,
      detail: 'Lead 的 present 声明过这份过程稿，但盘上找不到',
    })
  }

  // 观察项（不判违规）：同一 slug 的成品被多个 Lead 会话声明过 ⇒ 产物互相覆盖。
  const warnings: AuditWarning[] = []
  for (const [slug, who] of leadFinalSessions) {
    if (who.size > 1) {
      warnings.push({
        code: WARNING.SLUG_COLLISION,
        slug,
        detail: `slug \`${slug}\` 的成品被 ${who.size} 个不同的 Lead 会话声明过（产物会互相覆盖，而三态判据看不出撞车）——开新动议前先看 deliverables/ 有没有同名`,
      })
    }
  }
  // 观察项（BUG-003）：非 Lead 会话 present 过程稿——多人形态下直呈其门上的人即绕过成品
  // 专属性（vendor 工具语义 = final deliverables 声明）；历史容忍不追溯红，每次提醒。
  for (const entry of nonLeadDraftPresents.values()) {
    warnings.push({
      code: WARNING.DRAFT_PRESENTED_BY_NON_LEAD,
      slug: entry.slug,
      detail: `非 Lead 会话（${entry.preset}）present 了过程稿 \`${entry.path}\`——多人形态下这会把它当 final deliverable 直呈该门上的人（BUG-003）；present 应留在 CEO 收口步`,
    })
  }
  const archived = partitionArchiveViolations(violations)
  return {
    finals,
    drafts,
    metas,
    sources,
    materials,
    violations: archived.violations,
    warnings: [...warnings, ...evidenceMissing, ...archived.warnings],
    leadFinalSlugs: [...leadFinalSessions.keys()],
  }
}
