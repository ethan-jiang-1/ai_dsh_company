// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
// 块内自洽：NOW_FILES/WARN_FILES/TOP_DIRS/RUNTIME_PREFIXES/RETIRED_PATHS/FIXTURE_PATH/
// NOTES_CURRENCY_EFFECTIVE_DATE + scanBarePaths + 计数器住本文件（2026-10-14 拆分轮整体搬入，
// 不改语义）；layout-block / retired-path / pin-currency 三道门禁 import 共享常量。
import { existsSync, lstatSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gitIgnoredRelPaths, matchesPathPrefix, vendorTrackedPaths } from './lib/repo-closed.ts'
import type { GateContext } from './lib/worktree-files.ts'

const defaultRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..')

// ── 2d. 裸路径门禁（notebook-hygiene §机械防线，2026-09-25；2026-09-26 扩面）─────────
// 负例留证 2026-09-27：公司手册反引号死路径 → bare-path 红（⚠ 负例要真破坏子串——includes 是子串匹配）。
// 负例留证 2026-10-09（N5 生效日分档）：`notes/implemented/2099-01-01-x.md` 内写死路径 → 红（见 N5 Note 验证表）。
// 负例留证 2026-12-13（repo-closed 升级）：未清理本机残留前实跑即红 4 处——`packages/company-pack/lib`（裸目录构建产物）、
//   `packages/experimental/{agent-team,tool-agent-team,client-ui-agent-team}`（vendor 幽灵残留）；
//   双态真实 git 夹具见 `tests/checks/gates-negative.test.ts`。
// **N5 事实落点时效（currency）生效日**：文件名日期 ≥ 此日的 implemented/ Note 进入硬档——里面的
// 仓库裸路径必须指到现行家（DSH `.agents/notes/implemented/AGENTS.md`："Keep paths, symbols, defaults,
// and mechanisms current in the same change that alters them"）。此日之前的存量祖父豁免（历史负债，
// 清理是独立一轮）。选 2026-10-09 = 本政策落地日，此后新写/改动的 Note 一律受约束。
const NOTES_CURRENCY_EFFECTIVE_DATE = '2026-10-09'
// 为什么：活指针腐化有复发史（AGENTS 写 `notes/rejected/` 而目录不存在；升 pin 后旧机制引用漂移）。
// md-links 门禁只管 Markdown 链接，管不到反引号里的裸路径。
// **2026-09-26 扩面**（技术债清扫 B 组）：原范围只有导航五文件，而腐化实际长在 docs/design、
// docs/guides、notes/*.md、各 README 里（architecture 引了两条 0.1.7 拆包后已成空壳的 vendor 路径，
// budget-and-ops 引的 workflow-worker-thread 同样成空壳）——门禁边界与叙述边界不重合 = 盲区。
// 同时收窄匹配器，避免扩面后自带假阳性：跳过 `{a,b}` 花括号展开，剥掉 `path:12-34` 的引文行号后缀。

function walkMdUnder(baseRoot: string, dir: string): string[] {
  if (!existsSync(dir) || !lstatSync(dir).isDirectory()) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return ['node_modules', '.git', 'lib'].includes(entry.name) ? [] : walkMdUnder(baseRoot, full)
    return entry.name.endsWith('.md') ? [relative(baseRoot, full).split(sep).join('/')] : []
  })
}

export function collectNowFiles(baseRoot: string): string[] {
  const out = [
    'AGENTS.md', 'README.md', 'ROADMAP.md', 'packages/company-pack/content/AGENTS.md',
    'packages/company-pack/AGENTS.md', 'checks/AGENTS.md',
    'snapshots/README.md', 'packages/company-pack/README.md',
    'packages/company-pack/src/README.md',
  ].filter(f => existsSync(join(baseRoot, f)))
  // `company-workspace/**` 也纳入（2026-09-26 补盲区）：它是**随每个成员会话注入**的事实面，
  // 里面的活指针腐化代价更高；而此前它不在扫描面内——实测本仓刚在那里留下一处死指针
  // （台账指向不存在的快照 README），三条门禁全都没抓到。
  // ⚠ 边界与 `markdown-links.ts` 一致：**排除 `deliverables(-archive)/` 与 `journal/`**——那是公司
  // *产出物与记忆*（正文里出现 `packages/company-pack/...` 之类是业务叙述，不是仓库指针），
  // 拿仓库指针判据去扫它们必出假阳性（实测扩面第一跑即误报一份 final.md）。
  // `tests/**` 也纳入 pin-currency 的扫描面（2026-09-26 补）：夹具里的 pin 字面量同样会漂，
  // 实测全仓 tests/ 只有一处且等于当前 pin ⇒ 纳入零成本。
  return out.concat(
    walkMdUnder(baseRoot, join(baseRoot, 'tests')),
    walkMdUnder(baseRoot, join(baseRoot, 'docs')),
    // `notes/**` 分**两档**（2026-09-26 补盲区 + 分档；2026-10-09 N5 **重新划线**）：
    // · **硬档**（`proposed/` + `implemented/` + `_backlog/` 活跃推敲卡）= **活文档**——fresh agent 会照着它去干活；
    // · **观察档**（`postmortem/` + 明确冻结的 `_backlog/_archive/`）= **记录当时事实**的档案，只提醒不判红。
    walkMdUnder(baseRoot, join(baseRoot, 'notes/proposed')),
    ...walkMdUnder(baseRoot, join(baseRoot, 'notes/implemented')).filter((p) => {
      const m = /\/(\d{4}-\d{2}-\d{2})-/.exec(p)
      return m !== null && (m[1] ?? '') >= NOTES_CURRENCY_EFFECTIVE_DATE
    }),
    walkMdUnder(baseRoot, join(baseRoot, '_backlog')).filter(p => !p.startsWith('_backlog/_archive/')),
    walkMdUnder(baseRoot, join(baseRoot, 'packages/company-pack/content')),
  )
}

export const NOW_FILES: string[] = collectNowFiles(defaultRoot)

/** Historical bare receipts are observed; rendered Markdown navigation still uses the hard link gate. */
// 2026-10-05：_backlog/_archive 明确冻结且不是任务源（dev-loop §0.5），其历史裸命令不能按活指针改写。
// 不豁免活跃 issues/bugs/research/methods，也不豁免这些历史文件的 Markdown 导航目标。
/** 观察档 = 事故故事与冻结归档：`notes/postmortem/`（DSH 语料：唯一该有 war-story narrative 的层）+
 *  明确冻结的 `_backlog/_archive/`；保留当时裸路径并提醒。
 *  ⚠ 2026-10-09 起 **`notes/implemented/` 不在此列**（N5）：它受「随改动就地更新事实落点」约束，见上方硬档注释。 */
export function collectWarnFiles(baseRoot: string): string[] {
  return [
    ...walkMdUnder(baseRoot, join(baseRoot, 'notes/postmortem')),
    ...walkMdUnder(baseRoot, join(baseRoot, '_backlog/_archive')),
  ]
}

const TOP_DIRS = [
  'notes/', 'docs/', 'checks/', 'probes/', 'tools/', 'packages/', 'snapshots/',
  'runtime/', 'tests/', 'company-workspace/', 'vendor/', '_backlog/',
]
export const RUNTIME_PREFIXES = [
  'runtime/harness-home', 'runtime/harness-home-b', 'runtime/rehearsal-workspace',
  'runtime/pw-browsers', '.pnpm-store', 'company-workspace', 'runtime/', 'snapshots/',
]
// 双树查：本仓根 **或** vendor/dsh 命中即过（AGENTS 纪律表的"权威（vendor 树）"列合法使用 vendor 相对写法）。
// 白名单 = 历史性退役路径的叙述性提及（自带"现迁至…"说明的历史段）。
export const RETIRED_PATHS = new Set([
  'docs/plans/roadmap.md',
  'notes/implemented/2026-09-22-org-presence-board.md',
])
// 构建产物不是活指针（2026-11-25 立，动机 = CI run 45421906380 的 bare-path 两条红）：
// `packages/company-pack/lib/**` 是 `.gitignore` 覆盖的构建目录——作者树存在、干净 clone 不存在。
// 存在性检查会把「本机有」当绿，于是 CI 红而本地绿。此类路径**一律判红**（存在也红）：
// 要引就引生成它的脚本/源文件，不引产物本身。
export const BUILD_OUTPUT_PREFIXES = ['packages/company-pack/lib/']
// 负例自重（2026-10-09 N5 立）：**故意写出来给人复现的假路径**，与「腐化指针」形状完全相同，静态扫描
// 分不开（实测：N5 生效后头两条命中就是我自己 Note 里描述负例用的 `docs/zz-tmp-unregistered.md`）。
// 约定 = 假路径里带 `zz-`/`zzz-`（本仓从未有过以 zz 开头的真实路径；见命名自带"这是测试值"的语义）。
export const FIXTURE_PATH = /(^|\/)zz+-/

// ── 纯文本 notes/ 引用档（2026-10-21 立，六维度第二轮 Phase A）─────────────────────
const PLAIN_NOTES_FILE = /notes\/(?:implemented|archived|proposed|rejected|postmortem)\/[A-Za-z0-9._-]+\.md/g

type BarePathFailKind = 'build-output' | 'ignored' | 'vendor-untracked' | 'missing'

export function run({ root, ok, fail, verbose = false }: GateContext): void {
  let barePathCount = 0
  let plainNotesCount = 0
  const barePathFails: string[] = []
  const barePathWarn: string[] = []

  const nowFiles = collectNowFiles(root)
  if (nowFiles.length === 0) {
    fail('bare-path', '活文档扫描集合 nowFiles 为 0（空集不得假绿）')
    return
  }
  const warnFiles = collectWarnFiles(root)
  const vendorTracked = vendorTrackedPaths(root)

  const forEachFileLine = (files: readonly string[], onLine: (rel: string, line: string, lineIndex: number) => void): void => {
    for (const rel of files) {
      const fullPath = join(root, rel)
      if (!existsSync(fullPath)) continue
      const lines = readFileSync(fullPath, 'utf8').split('\n')
      lines.forEach((line, i) => {
        onLine(rel, line, i)
      })
    }
  }

  const collectBareCandidates = (
    files: readonly string[],
    countTokens: boolean,
  ): {
    readonly buildOutputs: Array<{ readonly where: string; readonly raw: string }>
    readonly checks: Array<{ readonly where: string; readonly raw: string }>
  } => {
    const buildOutputs: Array<{ where: string; raw: string }> = []
    const checks: Array<{ where: string; raw: string }> = []
    forEachFileLine(files, (rel, line, i) => {
      // 三边是机器字段（`notes-format` 负责路径存在 + 锚点可见 + 唯一性），不是散文指针：
      // 这里跳过整行，避免 `#anchor` 与 `Pin: 无 — 代价` 被当成裸路径；负例留证 2026-11-30 见 notes-format 注释。
      if (/^\s*>\s*(?:Owns|Pin|Supersedes):/.test(line)) return
      for (const m of line.matchAll(/`([^`\n]+)`/g)) {
        let raw = (m[1] ?? '').replace(/^\.\//, '').replace(/\/+$/, '')
        if (!TOP_DIRS.some(d => `${raw}/`.startsWith(d))) continue
        if (/[*<>…{}]/.test(raw) || raw.includes(' ')) continue // 通配/占位/花括号展开/命令行不是路径
        raw = raw.replace(/:\d+(?:-\d+)?$/, '') // 引文行号不是路径的一部分
        if (RUNTIME_PREFIXES.some(p => matchesPathPrefix(raw, p))) continue
        if (FIXTURE_PATH.test(raw)) continue // 负例假路径（见上）
        if (countTokens) barePathCount++
        const where = `${rel}:${String(i + 1)}`
        if (BUILD_OUTPUT_PREFIXES.some(p => matchesPathPrefix(raw, p))) {
          buildOutputs.push({ where, raw })
          continue
        }
        checks.push({ where, raw })
      }
    })
    return { buildOutputs, checks }
  }

  const collectPlainNotes = (files: readonly string[]): Array<{ readonly where: string; readonly raw: string }> => {
    const checks: Array<{ where: string; raw: string }> = []
    forEachFileLine(files, (rel, line, i) => {
      const stripped = line.replace(/`[^`\n]+`/g, '').replace(/\]\([^)\n]*\)/g, '')
      for (const m of stripped.matchAll(PLAIN_NOTES_FILE)) {
        const raw = m[0].replace(/:\d+(?:-\d+)?$/, '')
        if (FIXTURE_PATH.test(raw)) continue
        plainNotesCount++
        checks.push({ where: `${rel}:${String(i + 1)}`, raw })
      }
    })
    return checks
  }

  const nowBare = collectBareCandidates(nowFiles, true)
  const nowPlain = collectPlainNotes(nowFiles)
  const warnBare = verbose ? collectBareCandidates(warnFiles, false) : { buildOutputs: [], checks: [] }

  const ignoreQueries = new Set<string>()
  for (const item of [...nowBare.checks, ...warnBare.checks]) {
    if (item.raw !== 'vendor' && !item.raw.startsWith('vendor/') && !RETIRED_PATHS.has(item.raw)) {
      ignoreQueries.add(item.raw)
    }
  }
  for (const item of nowPlain) {
    if (!RETIRED_PATHS.has(item.raw)) ignoreQueries.add(item.raw)
  }
  const ignoredSet = gitIgnoredRelPaths(root, [...ignoreQueries])

  const checkToken = (
    raw: string,
    onHit: (kind: BarePathFailKind) => void,
  ): void => {
    if (raw === 'vendor' || raw === 'vendor/dsh') {
      if (!existsSync(join(root, raw))) onHit('missing')
      return
    }
    if (raw.startsWith('vendor/dsh/')) {
      const sub = raw.slice('vendor/dsh/'.length)
      const inPin = vendorTracked !== null ? vendorTracked.has(sub) : existsSync(join(root, raw))
      if (!inPin) {
        onHit(vendorTracked !== null && existsSync(join(root, raw)) ? 'vendor-untracked' : 'missing')
      }
      return
    }
    if (RETIRED_PATHS.has(raw)) return
    const inSubmodule = !raw.startsWith('vendor/')
      && (vendorTracked !== null ? vendorTracked.has(raw) : existsSync(join(root, 'vendor/dsh', raw)))
    if (inSubmodule) return
    if (ignoredSet.has(raw)) {
      onHit('ignored')
      return
    }
    if (existsSync(join(root, raw))) return
    if (!raw.startsWith('vendor/') && vendorTracked !== null && existsSync(join(root, 'vendor/dsh', raw))) {
      onHit('vendor-untracked')
      return
    }
    onHit('missing')
  }

  const formatFail = (where: string, raw: string, kind: BarePathFailKind): string => {
    if (kind === 'build-output') {
      return `${where} → \`${raw}\` 是构建产物（gitignored：本机有、干净 clone 无——引生成脚本/源，不引产物路径）`
    }
    if (kind === 'ignored') {
      return `${where} → \`${raw}\` 被 git 忽略（本机残留有、干净 clone 无——不是 repo-closed 活指针）`
    }
    if (kind === 'vendor-untracked') {
      return `${where} → \`${raw}\` 在 vendor/dsh 钉住 commit 中不存在（仅盘上有未跟踪/gitignored 残留——活指针已过期，改指现行路径）`
    }
    return `${where} → \`${raw}\` 不存在（双树均无——活指针腐化：改指针到现行家）`
  }

  for (const { where, raw } of nowBare.buildOutputs) {
    const message = formatFail(where, raw, 'build-output')
    barePathFails.push(message)
    fail('bare-path', message)
  }
  for (const { where, raw } of nowBare.checks) {
    checkToken(raw, (kind) => {
      const message = formatFail(where, raw, kind)
      barePathFails.push(message)
      fail('bare-path', message)
    })
  }
  for (const { where, raw } of nowPlain) {
    if (RETIRED_PATHS.has(raw)) continue
    if (ignoredSet.has(raw) || !existsSync(join(root, raw))) {
      const message = `${where} → 纯文本 ${raw} ${ignoredSet.has(raw) ? '被 git 忽略（干净 clone 无）' : '不存在'}（notes 引用三选一：Markdown 链接〔md-links 管〕/ 反引号〔反引号档管〕/ 指到现行家）`
      barePathFails.push(message)
      fail('bare-path', message)
    }
  }
  for (const { where, raw } of warnBare.buildOutputs) barePathWarn.push(`${where} → \`${raw}\``)
  for (const { where, raw } of warnBare.checks) {
    checkToken(raw, () => { barePathWarn.push(`${where} → \`${raw}\``) })
  }
  if (barePathFails.length === 0) {
    const obsHint = verbose ? '' : '（--verbose 展开）'
    ok(
      `bare-path ×${String(barePathCount)}（${String(nowFiles.length)} 文件反引号裸路径存在性）`
      + `+ 纯文本 notes 引用 ×${String(plainNotesCount)}；另观察档 ${String(warnFiles.length)} 文件${obsHint}`,
    )
    if (verbose && barePathWarn.length > 0) {
      console.log(
        `  观察项 ${String(barePathWarn.length)} 条（观察档 = \`notes/postmortem/**\` 与 \`_backlog/_archive/**\`：`
        + '记录**当时**事实的档案，里面引的路径当时是对的——**改它就是篡改记录**，故只提醒不判红）：',
      )
      for (const w of barePathWarn) console.log(`    ${w}`)
    }
  }
}
