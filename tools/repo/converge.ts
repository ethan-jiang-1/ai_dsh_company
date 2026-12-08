#!/usr/bin/env node
// 状态：常驻
// 收敛执行器：把归档动作的五步手工流程机械化——
//   journal 副本入交付物 `journal/`（随交付物进归档家）→ 清 live journal（留 .gitkeep）→ 台账行自动追加
//   （逐字取 meta，查重跳过）→ 成品索引重建 → 打印 CHARTER 补登指引（--charter-backfill）。
// 证据家 = 归档件的 `journal/`（2026-10-30 起）；**不再写 `snapshots/archive`**——产品仓只留合成场景，
// 真实部署证据归部署盘/归档件。政策 = notes/implemented/process/2026-10-30-converge-evidence-home.md。
// 何时跑：用户说「收敛/清理工作区」时；或轮末维护者收敛已闭合动议时（维护者专用——分身不自行删改，见手册「轮末收敛」）。
// 用法（参数唯一源 = 本头注；未知旗标 = 退出 1——`--plan` 不是旗标，无参即计划模式）：
//   tsx tools/repo/converge.ts                     # 计划模式：列出可收敛/未闭合 slug + journal 收割预览（放行旗标此档也生效）
//   tsx tools/repo/converge.ts --slug <目录名>     # 收敛单个（前提：final + meta.closed + 一句话结论 + 至少一篇 journal + **无未结审计发现**）
//   tsx tools/repo/converge.ts --slug <目录名> --allow-no-journal  # 显式接受零 journal 缺口（照记，不静默放行）
//   tsx tools/repo/converge.ts --slug <目录名> --allow-open-findings # 显式接受未结审计发现（照记，不静默放行）
//   tsx tools/repo/converge.ts --slug <目录名> --dry-run  # 只打印动作清单，不动盘
//   tsx tools/repo/converge.ts --charter-backfill <目录名>  # 为已收敛 slug 补登 CHARTER 历史纪要（归档动作第 3 步）
//   tsx tools/repo/converge.ts --resume <目录名>   # **半态续跑**：交付物已在归档家但 journal/台账未做完时接手（BUG-020；不搬移交付物）
//   tsx tools/repo/converge.ts --rebuild-index    # 只重建成品索引（等价于收敛末尾那一步；生成器跑完后重读）
// 成本：秒级~十秒级、无模型；交付物走 fs rename（不再 git add）；journal 已跟踪的走 git rm、**未跟踪的走 rmSync**
//   （角色刚写、尚未入库的 journal 是常态；2026-10-16 实测 git rm 会以 pathspec 不匹配中断收敛）。
// ⚠ 环境：需 **`source tools/dev/env.sh`**（DSH_HOME 指向开发 home）——「无未结审计发现」这道前置要调
//   `checks/audit/deliverables-check.ts --only <slug>`（判据单一来源 = 那个审计档，收敛器不重写）。
//   环境不可用时 fail-closed（报一条不可评估的发现），不放行。
// 退出码：0 = 成功（计划或执行）；1 = 前置不满足/用法错误。
import { spawnSync, type SpawnSyncOptionsWithStringEncoding } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { COMPANY_ROLE_IDS } from '../lib/company/company-roles.ts'
import {
  assess,
  canonicalParticipation,
  catalogIndexInvocation,
  charterHasEntry,
  convergenceResume,
  journalSlug,
  parseFlags,
  steps,
  type ConvergeFlags,
  type ConvergeStep,
} from '../lib/company/converge-rules.ts'
import { metaFieldFromText } from '../lib/company/meta-fields.ts'
import { COMPANY_BUNDLE_DIRNAME, resolveCompanyRoots } from '../lib/company/workspace-roots.ts'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'
import { parseAuditVerdict } from '../lib/repo/audit-verdict.ts'

interface HarvestedJournal {
  readonly role: string
  readonly file: string
  readonly path: string
}

interface MetaFields {
  readonly slug: string
  readonly kickoff: string
  readonly type: string
  readonly participants: string
  readonly wallClock: string
  readonly summary: string
}

interface DeliverablesVerdictPayload {
  readonly assessed?: unknown
  readonly violations?: readonly { readonly code: string; readonly path: string }[]
}

const args = process.argv.slice(2)
// 旗标解析单源 = tools/lib/company/converge-rules.ts parseFlags（未知旗标 fail-loud——BUG-016①：
// `--plan` 曾被文档发明出来，传了还被静默「碰巧能跑」）
let FLAGS: ConvergeFlags
try {
  FLAGS = parseFlags(args)
} catch (error: unknown) {
  console.error(`✗ ${error instanceof Error ? error.message : String(error)}`)
  process.exit(1)
}
const DRY = FLAGS.dryRun
const SLUG_ARG = FLAGS.slug
const BACKFILL_ARG = FLAGS.charterBackfill
const RESUME_ARG = FLAGS.resume

// 测试缝（2026-10-23）：探针在 runtime/ 下的临时工作区真跑同一套步骤，不碰 live 公司盘。
// 默认值不变，CLI 行为不变；只有显式设了 CONVERGE_WS_REL 才重定向。
const ROOT_REAL = resolve(ROOT)
const WS = resolve(ROOT, process.env.CONVERGE_WS_REL ?? 'company-workspace')
if (WS === ROOT_REAL || !WS.startsWith(ROOT_REAL + sep)) {
  console.error(`✗ CONVERGE_WS_REL 必须指向仓库内的子目录（当前解析为 ${WS}）`)
  process.exit(1)
}
const WS_REL = relative(ROOT, WS).split(sep).join('/')
// BUG-353：v3 run-bundle 把数据搬进 <ws>/.dsh-company；文件操作走 companyRoot，仓库相对路径走外层。
const roots = resolveCompanyRoots(
  WS,
  existsSync(join(WS, COMPANY_BUNDLE_DIRNAME, 'kb'))
  || existsSync(join(WS, COMPANY_BUNDLE_DIRNAME, 'deliverables'))
  || existsSync(join(WS, COMPANY_BUNDLE_DIRNAME, 'deliverables-archive')),
)
const COMPANY = roots.companyRoot
const COMPANY_REL = relative(ROOT, COMPANY).split(sep).join('/')
/** 公司根内的仓库相对片段（v3 加 `.dsh-company/` 前缀，扁平不加）。 */
const companyRel = (...parts: readonly string[]): string => parts.filter(part => part !== '').join('/')
const ACTIVE = join(COMPANY, 'deliverables')
const ARCHIVE = join(COMPANY, 'deliverables-archive')
const LEDGER = join(COMPANY, 'kb', 'motion-ledger.md')
const ROLES = COMPANY_ROLE_IDS
const today = new Date().toISOString().slice(0, 10)

const git = (gitArgs: readonly string[], opts: Partial<SpawnSyncOptionsWithStringEncoding> = {}): string => {
  const r = spawnSync('git', gitArgs, { cwd: ROOT, encoding: 'utf8', ...opts })
  if (r.status !== 0) throw new Error(`git ${gitArgs.join(' ')} 失败：${r.stderr.trim().slice(0, 200)}`)
  return r.stdout
}
const metaField = (dir: string, field: string): string => metaFieldFromText(readFileSync(join(dir, 'meta.md'), 'utf8'), field)

/**
 * 本 slug 的**未结审计发现**（复用 `checks/audit/deliverables-check.ts --only <slug>` 的裁决）。
 *
 * 为什么不在这里重写判据：`present` 背书 / meta 形状 / 占位抢注这些裁决的单一来源是那个审计档；
 * 在收敛器里复述一遍 = 两处判据必然漂移。收敛只要一个「通过/未通过 + 为什么」。
 * 环境不可用（缺 DSH_HOME 等）时**fail-closed**：报一条不可评估的发现——收敛需要能审计。
 */
const checkSlugFindings = (slug: string): { ok: boolean; detail: string; violations: string[] } => {
  const r = spawnSync(
    process.execPath,
    ['--import', 'tsx/esm', join(ROOT, 'checks', 'audit', 'deliverables-check.ts'), '--only', slug, '--workspace', WS_REL, '--json'],
    { encoding: 'utf8' },
  )
  // 判词结构化后只读机器行：exit 2 / 无判词 / assessed:false = 无法判定，一律 fail-closed。
  const verdict = parseAuditVerdict(r.stdout) as DeliverablesVerdictPayload | null
  if (r.status === 2 || verdict === null || verdict.assessed === false) {
    return { ok: false, detail: '审计档跑不起来（环境不满足）——收敛前须能审计', violations: [] }
  }
  const violations = (verdict.violations ?? []).map(row => `${row.code} ${row.path}`)
  return { ok: r.status === 0, detail: violations.join('；') || '（见审计档输出）', violations }
}

/**
 * 收敛/续跑后重建成品索引（2026-10-20；成品目录卡「未接 converge」的收口）。
 *
 * 收敛改变了 `deliverables/` 根与台账 slug，`kb/deliverables-index.json` 必须同轮重建，
 * 否则「成品」页签读旧盘。生成器是唯一扫描逻辑（`tools/repo/deliverables-index.ts`），
 * 这里只起子进程；失败 fail-loud（盘上收敛可能已完成，索引可单独重跑）。
 */
const rebuildCatalogIndex = (): void => {
  const invocation = catalogIndexInvocation({ root: ROOT })
  const r = spawnSync(
    invocation.command,
    invocation.args,
    { cwd: invocation.cwd, encoding: 'utf8', env: { ...process.env, DELIVERABLES_WS_REL: WS_REL } },
  )
  if (r.status !== 0) {
    console.error(`✗ 成品索引重建失败（exit ${String(r.status)}）：${r.stderr.trim().slice(0, 300)}`)
    console.error('  盘上收敛可能已完成；索引可单独重跑：pnpm exec tsx tools/repo/deliverables-index.ts')
    process.exit(1)
  }
  const summary = r.stdout.trim().split('\n').slice(0, 6).join(' ')
  console.log(`  · 成品索引已重建：${summary}`)
}

const allSlugs = (): string[] => [
  ...new Set([
    ...(existsSync(ACTIVE) ? readdirSync(ACTIVE) : []),
    ...(existsSync(ARCHIVE) ? readdirSync(ARCHIVE) : []),
  ].map(d => d.replace(/^\d{4}-\d{2}-\d{2}-/, ''))),
]

const harvestJournal = (slug: string): HarvestedJournal[] => {
  const moved: HarvestedJournal[] = []
  const known = allSlugs().filter(s => s !== slug)
  for (const role of ROLES) {
    const dir = join(COMPANY, 'kb', role, 'journal')
    if (!existsSync(dir)) continue
    for (const f of readdirSync(dir)) {
      if (!f.endsWith('.md')) continue
      if (journalSlug(f, slug, known) !== null) moved.push({ role, file: f, path: companyRel(roots.bundleRel, 'kb', role, 'journal', f) })
    }
  }
  return moved
}

const scanSlugs = () => {
  const out: {
    dir: string
    closed: string
    hasFinal: boolean
    archived: boolean
    journals: number
    findings: { ok: boolean; detail: string }
    ready: boolean
    reason: string
    accepted: string[]
  }[] = []
  if (existsSync(ACTIVE)) {
    for (const d of readdirSync(ACTIVE)) {
      const dir = join(ACTIVE, d)
      if (!existsSync(join(dir, 'meta.md'))) continue
      const closed = metaField(dir, 'closed')
      const concl = metaField(dir, 'summary')
      const hasFinal = existsSync(join(dir, 'final.md'))
      const archived = existsSync(join(ARCHIVE, d))
      const slugOf = d.replace(/^\d{4}-\d{2}-\d{2}-/, '')
      const journals = harvestJournal(slugOf)
      // 惰性：无 final 不调审计（历史行为——审计起子进程且 fail-closed，plan 档不该为此付代价）
      const findings = hasFinal ? checkSlugFindings(slugOf) : undefined
      // 判据单源 = assess（与 converge() 共用；plan 档从此也认两个放行旗标——2026-10-23）
      const readiness = assess({ slug: slugOf, closed, conclusion: concl, hasFinal, archived, journals, findings }, FLAGS)
      out.push({
        dir: d,
        closed,
        hasFinal,
        archived,
        journals: journals.length,
        findings: findings ?? { ok: true, detail: '' },
        ready: readiness.ready,
        reason: readiness.blocking[0]?.message ?? '可收敛',
        accepted: readiness.accepted,
      })
    }
  }
  return out
}

/**
 * 清 live journal（幂等；收敛与续跑共用）。
 * ⚠ 未跟踪的 journal 不能走 `git rm`（刚由角色写入、尚未入库时是常态）——2026-10-16 实测：
 * 真会话补做收口时新建 `kb/<role>/journal/<日期>-<slug>-收口补记.md`，`git rm` 直接抛
 * `fatal: pathspec … did not match`，**收敛中断在半途**（BUG-020）。
 * 判据 = `git ls-files --error-unmatch`；未跟踪的用 rmSync 清，语义等价（都进证据副本）。
 * ⚠ `.gitkeep` 只在缺时写——幂等（重写会让一个未改动的 tracked 文件凭空出现在 `git status`）。
 */
const clearLiveJournal = (journal: readonly HarvestedJournal[]): string[] => {
  const removed: string[] = []
  for (const j of journal) {
    const p = join(WS_REL, j.path)
    const isTracked = spawnSync('git', ['ls-files', '--error-unmatch', '--', p], { cwd: ROOT, encoding: 'utf8' }).status === 0
    if (isTracked) git(['rm', '-q', p])
    else rmSync(join(ROOT, p), { force: true })
    removed.push(p)
    const roleDir = join(COMPANY, 'kb', j.role, 'journal')
    const keep = join(roleDir, '.gitkeep')
    if (readdirSync(roleDir).length === 0 && !existsSync(keep)) writeFileSync(keep, '')
  }
  return removed
}

const copyEvidence = (evDir: string, journal: readonly HarvestedJournal[]): string => {
  if (journal.length === 0) return evDir
  // ⚠ 证据副本只收 **journal**（它们被从 live 删除，需要留底）；交付物本体随后 fs rename 进
  //   deliverables-archive，journal 作为其子目录随行——单一持久拷贝，不再进 snapshots。
  //   evDir = 交付物目录（收敛时活跃件，续跑时归档件）。
  mkdirSync(join(evDir, 'journal'), { recursive: true })
  for (const j of journal) {
    const src = join(WS, j.path)
    mkdirSync(join(evDir, 'journal', j.role), { recursive: true })
    cpSync(src, join(evDir, 'journal', j.role, j.file))
  }
  return evDir
}

const appendLedger = (fields: MetaFields): string | null => {
  // 查重：台账可能已有该 slug 的行（动议闭合时已登记过）——重复追加 = slug 唯一性断言红
  //   （2026-10-12 实测）。已有行 = 跳过（台账为准）。
  if (readFileSync(LEDGER, 'utf8').includes(`| ${fields.slug} |`)) {
    console.log(`  · 台账已有 ${fields.slug} 行——跳过追加（不重复登记）`)
    return null
  }
  // 参与列按口径规范化（写入点与门禁同一把尺；照抄 meta 原文会被自家门禁判红——2026-10-16 实测）
  const row = `| ${fields.slug} | ${fields.kickoff} | ${fields.type || '—'} `
    + `| ${canonicalParticipation(fields.participants)} | ${fields.wallClock || '未记'} | ✅ | ${fields.summary} |`
  const t = readFileSync(LEDGER, 'utf8')
  const lines = t.split('\n')
  let last = -1
  lines.forEach((l, i) => { if (l.startsWith('| ') && !l.startsWith('| slug') && !l.startsWith('|---')) last = i })
  if (last === -1) throw new Error('台账表未找到数据行')
  lines.splice(last + 1, 0, row)
  writeFileSync(LEDGER, lines.join('\n'))
  return row
}

/**
 * CHARTER / notes 里的 journal 与交付物路径重指（保持路径 currency；D38）。
 * ⚠ CHARTER 引用重指：CHARTER 里若有指向被清 journal 的反引号路径，清出即断链
 *   （foundation-safety 钉「CHARTER 的 kb/ 路径必须存在」）。指向一律改写为证据副本路径，
 *   并逐条打印供人复核（决定内容应已 inline 在 CHARTER 句里，此处只动指针）。
 */
const rewriteRefs = ({ dirName, journal }: { readonly dirName: string; readonly journal: readonly HarvestedJournal[] }): void => {
  const refRewrites: string[] = []
  for (const role of ROLES) {
    const charter = join(COMPANY, 'kb', role, 'CHARTER.md')
    if (!existsSync(charter)) continue
    let ct = readFileSync(charter, 'utf8')
    let touched = false
    for (const j of journal) {
      const ref = `kb/${j.role}/journal/${j.file}`
      if (ct.includes(`\`${ref}\``) || ct.includes(ref)) {
        const to = `deliverables-archive/${dirName}/journal/${j.role}/${j.file}`
        ct = ct.split(`\`${ref}\``).join(`'${to}'（原稿）`).split(ref).join(to)
        touched = true
        refRewrites.push(`kb/${role}/CHARTER.md：${ref} → ${to}`)
      }
    }
    if (touched) writeFileSync(charter, ct)
  }
  // notes/implemented 的路径 currency 同属本改动（D38：keep paths current in the same change）
  const implDir = join(ROOT, 'notes', 'implemented')
  if (existsSync(implDir)) {
    for (const n of readdirSync(implDir)) {
      if (!n.endsWith('.md')) continue
      const nf = join(implDir, n)
      let nt = readFileSync(nf, 'utf8')
      let touched = false
      for (const j of journal) {
        const ref = `${COMPANY_REL}/kb/${j.role}/journal/${j.file}`
        if (nt.includes(ref)) {
          const noteTo = `${COMPANY_REL}/deliverables-archive/${dirName}/journal/${j.role}/${j.file}`
          nt = nt.split(ref).join(noteTo)
          touched = true
          refRewrites.push(`notes/implemented/${n}：journal 路径 → ${noteTo}`)
        }
      }
      for (const dref of [`${COMPANY_REL}/deliverables/${dirName}/`]) {
        if (nt.includes(dref)) {
          nt = nt.split(dref).join(`${COMPANY_REL}/deliverables-archive/${dirName}/`)
          touched = true
          refRewrites.push(`notes/implemented/${n}：交付物路径 → 归档家`)
        }
      }
      if (touched) writeFileSync(nf, nt)
    }
  }
  for (const r of refRewrites) console.log(`  · 引用重指：${r}`)
}

/**
 * 半态续跑（BUG-020，2026-10-16）。只做**剩余步骤**（清 live journal → 台账行 → 打印 backfill），
 * **不搬移已归档的交付物**；不可续跑时 fail-loud 并给恢复指引。
 * 判定纯逻辑 = `convergenceResume`（keyless spec = tests/tools/converge-rules.spec.ts）。
 */
const resume = (dirName: string): void => {
  const slug = dirName.replace(/^\d{4}-\d{2}-\d{2}-/, '')
  const journal = harvestJournal(slug)
  const state = convergenceResume({
    dirName,
    journalled: journal.length > 0,
    hasFinal: existsSync(join(ACTIVE, dirName)),
    archived: existsSync(join(ARCHIVE, dirName)),
  })
  if (!state.resumable) {
    console.error(`✗ ${dirName}: 不可续跑（${state.reason}）——` + (state.reason === 'still-active'
      ? `交付物还在活跃区，请走正常收敛：pnpm exec tsx tools/repo/converge.ts --slug ${dirName}`
      : '活跃区与归档家都没有它：核对目录名，或从未收敛过'))
    process.exit(1)
  }
  if (DRY) {
    console.log(`续跑计划 · ${dirName}（剩余：${state.remaining.join(' / ')}；dry-run，不动盘）`)
    return
  }
  const metaBody = readFileSync(join(ARCHIVE, dirName, 'meta.md'), 'utf8')
  const field = (k: string): string => (metaBody.match(new RegExp(`^${k}:\\s*(.*)$`, 'm'))?.[1] ?? '').trim()
  const fields: MetaFields = {
    slug: field('slug') || slug,
    kickoff: field('kickoff') || dirName.slice(0, 10),
    type: field('type'),
    participants: field('participants'),
    wallClock: field('wallClock'),
    summary: field('summary'),
  }
  console.log(`续跑收敛 · ${dirName}（剩余：${state.remaining.join(' / ')}）`)
  if (journal.length > 0) {
    const evDir = join(ARCHIVE, dirName)
    copyEvidence(evDir, journal)
    rewriteRefs({ dirName, journal })
    console.log(`  · journal 副本 → deliverables-archive/${dirName}/journal/（×${String(journal.length)}）`)
    const removed = clearLiveJournal(journal)
    console.log(`  · 清 live journal ×${String(removed.length)}`)
  } else {
    console.log('  · 零 live journal 可清（journal 步已完成——续跑幂等）')
  }
  appendLedger(fields)
  rebuildCatalogIndex()
  console.log('✓ 续跑完成：交付物仍在归档家（本命令不搬移）、台账行已处理')
  console.log(`  收尾：CHARTER 历史纪要补登跑 pnpm exec tsx tools/repo/converge.ts --charter-backfill ${dirName}`)
}

/**
 * 执行一个收敛步骤（副作用唯一入口）。步骤来自 `converge-rules.steps`，
 * 所以 dry-run 清单与真实执行消费的是同一份序列——顺序漂移不可能发生。
 */
const executeStep = (
  step: ConvergeStep,
  ctx: { readonly dirName: string; readonly journal: readonly HarvestedJournal[]; readonly fields: MetaFields },
): void => {
  switch (step.kind) {
    case 'evidence-copy': copyEvidence(join(ACTIVE, ctx.dirName), ctx.journal); break
    case 'rewrite-refs': rewriteRefs(ctx); break
    case 'archive-move': {
      // 归档搬移 = **纯 fs rename**（2026-10-30 起不再 `git add`）：run bundle 时代
      // `company-workspace/` 整树 gitignored，显式 add 会被 git 拒绝（真现场 = converge-e2e 探针）。
      // 交付物的 tracked 面早已不存在；归档是业务盘动作，不是 git 动作。
      if (typeof step.from !== 'string' || typeof step.to !== 'string') {
        throw new Error('archive-move 步骤缺 from/to 路径')
      }
      renameSync(join(ROOT, step.from), join(ROOT, step.to))
      break
    }
    case 'clear-journal': clearLiveJournal([step.entry as HarvestedJournal]); break
    case 'ledger-append': appendLedger(ctx.fields); break
    case 'rebuild-index': rebuildCatalogIndex(); break
    case 'backfill-hint': break // 指引已在计划清单里，执行层无动作
    default: throw new Error(`未知收敛步骤：${step.kind}`)
  }
}

const converge = (dirName: string): void => {
  const slugDir = join(ACTIVE, dirName)
  if (!existsSync(join(slugDir, 'meta.md'))) {
    console.error(`✗ ${dirName}: deliverables/ 下无此目录或缺 meta.md`)
    process.exit(1)
  }
  const archived = existsSync(join(ARCHIVE, dirName))
  const closed = metaField(slugDir, 'closed')
  const concl = metaField(slugDir, 'summary')
  const hasFinal = existsSync(join(slugDir, 'final.md'))
  const slugOf = metaField(slugDir, 'slug') || dirName.replace(/^\d{4}-\d{2}-\d{2}-/, '')
  const journal = harvestJournal(slugOf)
  // 惰性：无 final 不调审计（audit 起子进程且 fail-closed）
  const findings = hasFinal ? checkSlugFindings(slugOf) : undefined
  // 判据单源 = assess（同一函数供 plan 档；此处只负责采集 state、打印与执行——2026-10-23）
  const readiness = assess({ slug: slugOf, closed, conclusion: concl, hasFinal, archived, journals: journal, findings }, FLAGS)
  const blocking = readiness.blocking[0]
  if (blocking !== undefined) {
    console.error(`✗ ${dirName}: 不可收敛——${blocking.message}`)
    if (blocking.code === 'closed-missing' || blocking.code === 'no-final' || blocking.code === 'conclusion-missing') {
      console.error(`  现场：final=${String(hasFinal)} closed=${closed || '（空）'} 结论=${concl ? '有' : '无'}——收敛只收已闭合动议`)
    }
    process.exit(1)
  }
  if (readiness.accepted.includes('no-journal')) {
    console.error(`⚠ ${dirName}: 零 journal，--allow-no-journal 显式放行（缺口照记：收敛后 live 不再有留痕）`)
  }
  if (readiness.accepted.includes('open-findings')) {
    console.error(`⚠ ${dirName}: 有未结审计发现，--allow-open-findings 显式放行——${String(findings?.detail)}`)
  }
  // ⚠ 字段必须在任何搬移前捕获——rename 之后 meta.md 就不在原位了（2026-10-12 实测 crash 教训）
  const fields: MetaFields = {
    slug: slugOf,
    kickoff: metaField(slugDir, 'kickoff') || dirName.slice(0, 10),
    type: metaField(slugDir, 'type'),
    participants: metaField(slugDir, 'participants'),
    wallClock: metaField(slugDir, 'wallClock'),
    summary: concl,
  }
  // 零 journal / 未结审计发现两道前置已并入 assess（本函数 prologue），此处不再重复判。
  // 计划清单与执行动作同源（converge-rules.steps）：dry-run 打印的就是执行器要逐条消费的序列。
  // archve-move 的 from/to 必须是公司根相对路径（v3 = <ws>/.dsh-company/...；扁平 = <ws>/...）。
  const plan = steps({ dirName, conclusion: fields.summary, journal, wsRel: COMPANY_REL })
  console.log(`收敛计划 · ${dirName}${DRY ? '（dry-run）' : ''}`)
  for (const step of plan) if (step.label !== undefined && step.label !== '') console.log(`  · ${step.label}`)
  if (DRY) { console.log('dry-run 结束，未动盘'); return }
  const ctx = { dirName, journal, fields }
  for (const step of plan) executeStep(step, ctx)
  console.log(`✓ 收敛完成：交付物已入归档家（含 ${String(journal.length)} 篇 journal 副本）、live journal 已清、台账行已追加`)
  console.log(
    `  收尾：CHARTER 历史纪要补登跑 pnpm exec tsx tools/repo/converge.ts --charter-backfill ${dirName}`
    + '（教训性文字仍由人把守——纪要素材逐字取 meta）',
  )
}

const ROLE_KEY: Record<string, string> = { CEO: 'ceo', 'VP-Eng': 'vp-eng', 'VP-Sales': 'vp-sales', COO: 'coo', CFO: 'cfo', CMO: 'cmo' }
// --charter-backfill <目录名>：为已收敛 slug 补登 CHARTER 历史纪要（归档动作第 3 步机械化）。
//   纪要素材逐字取 meta（结论不转写）；条目 = 日期 + slug（类型）+ 结论 + 两个归档位。
//   已登记（charterHasEntry 条目行锚——BUG-014）则跳过；「历史纪要」节缺失则新建；
//   证据日期按 slug 解析真实收敛目录（BUG-015），无证据目录 fail-loud。
const charterBackfill = (dirName: string): void => {
  const slugDir = join(ARCHIVE, dirName)
  if (!existsSync(join(slugDir, 'meta.md'))) {
    console.error(`✗ ${dirName}: 归档家无此目录`)
    process.exit(1)
  }
  const slug = metaField(slugDir, 'slug') || dirName.replace(/^\d{4}-\d{2}-\d{2}-/, '')
  const kickoff = metaField(slugDir, 'kickoff') || dirName.slice(0, 10)
  const kind = metaField(slugDir, 'type') || '—'
  const concl = metaField(slugDir, 'summary')
  const participation = metaField(slugDir, 'participants')
  let roles = [...new Set(
    (participation.match(/CEO|VP-Eng|VP-Sales|COO|CFO|CMO/g) ?? [])
      .map(r => ROLE_KEY[r])
      .filter((r): r is string => r !== undefined),
  )]
  if (roles.length === 0 && /全员/.test(participation)) roles = [...new Set(Object.values(ROLE_KEY))]
  if (roles.length === 0) {
    console.error(`✗ ${dirName}: meta.participants 无可解析角色`)
    process.exit(1)
  }
  const journalExists = existsSync(join(ARCHIVE, dirName, 'journal'))
  const journalNote = (role: string): string => existsSync(join(ARCHIVE, dirName, 'journal', role))
    ? `journal 全文：\`deliverables-archive/${dirName}/journal/${role}/\``
    : '该角色无 journal 副本'
  const journalHint = journalExists
    ? `journal 全文：deliverables-archive/${dirName}/journal/<role>/（有副本的角色）`
    : '历史收敛未留 journal 副本'
  if (DRY) {
    console.log(`backfill 计划：${slug} → ${roles.join(', ')} 的 CHARTER 历史纪要（${journalHint}）`)
    return
  }
  for (const role of roles) {
    const charter = join(COMPANY, 'kb', role, 'CHARTER.md')
    mkdirSync(join(COMPANY, 'kb', role), { recursive: true })
    let ct = existsSync(charter) ? readFileSync(charter, 'utf8') : ''
    if (charterHasEntry(ct, slug)) {
      console.log(`  · ${role}: CHARTER 历史纪要已有 ${slug} 条目——跳过`)
      continue
    }
    const entry = `- ${kickoff} · ${slug}（${kind}）—— ${concl}\n  （${journalNote(role)}；交付物：\`deliverables-archive/${dirName}/\`）`
    const hdr = ct.match(/^## Historical minutes.*$/m)
    if (hdr !== null) {
      const after = ct.indexOf('\n## ', (hdr.index ?? 0) + 1)
      const insertAt = after === -1 ? ct.length : after
      ct = `${ct.slice(0, insertAt).replace(/\n$/, '')}\n${entry}\n${ct.slice(insertAt)}`
    } else {
      ct = `${ct.replace(/\n$/, '')}\n\n## Historical minutes (registered by the convergence CLI since 2026-10-12)\n\n${entry}\n`
    }
    writeFileSync(charter, ct)
    console.log(`  · ${role} CHARTER 历史纪要 +1（${slug}）`)
  }
  console.log(`✓ backfill 完成：${slug} → ${String(roles.length)} 角色 CHARTER`)
}

if (args.includes('--rebuild-index')) { rebuildCatalogIndex(); process.exit(0) }
if (RESUME_ARG !== undefined && RESUME_ARG !== '') { resume(RESUME_ARG); process.exit(0) }
if (BACKFILL_ARG !== undefined && BACKFILL_ARG !== '') { charterBackfill(BACKFILL_ARG); process.exit(0) }
if (SLUG_ARG !== undefined && SLUG_ARG !== '') { converge(SLUG_ARG); process.exit(0) }
console.log(`收敛计划 @ ${today}${DRY ? '（dry-run）' : ''}\n`)
const slugs = scanSlugs()
for (const s of slugs) console.log(`${s.ready ? '✓ 可收敛' : '· 未备'}  ${s.dir}  ← ${s.reason}`)
const ready = slugs.filter(s => s.ready)
console.log('\njournal 收割预览（收敛后清出 live）:')
const tally: Record<string, number> = {}
for (const s of ready) {
  for (const j of harvestJournal(s.dir.replace(/^\d{4}-\d{2}-\d{2}-/, ''))) {
    tally[j.role] = (tally[j.role] ?? 0) + 1
  }
}
for (const [r, n] of Object.entries(tally)) console.log(`  ${r}: ${String(n)} 篇`)
console.log('\n执行：pnpm exec tsx tools/repo/converge.ts --slug <目录名>   （--dry-run 先看清单）')
