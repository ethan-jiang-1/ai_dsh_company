#!/usr/bin/env node
// 状态：常驻
// 何时跑：跑过任何真模型会话后要收口证据、或要把一次 live run 变成可复判的 JSON/markdown 时。
//   成本：keyless（只读盘 + zstd 解压），秒级；不调模型、不碰网络。
// 用法：pnpm exec tsx probes/analyze/explore-evidence-probe.ts --session <rootId>
//         [--home <DSH_HOME>] [--json-out <path>] [--md-out <path>] [--depth 4]
//       pnpm exec tsx probes/analyze/explore-evidence-probe.ts --latest [--home <DSH_HOME>]
//       pnpm exec tsx probes/analyze/explore-evidence-probe.ts --drive --prompt '<一句话>' [--prompt '…'] \
//            [--preset ceo] [--isolated] [--max-ms 240000] [--expect no-approvals|no-tool:<name>|turn-end] [--json-out <path>]
//   `--drive`：**先跑真会话再收证据**（真模型；默认切到 runtime/e2e/ 专用盘，不污染 dev home；
//   `--isolated` 起临时 home + 临时公司盘；显式 `--home <DSH_HOME>` 才在给定 home 上现场复现）。
//   这是「一句话会不会把用户卡在审批上 / 工具面被诱导到哪」的唯一可观察面；`--expect` 任一条不满足 → exit 1。
//   ⚠ **斜杠命令不在这条腿上**：`/company-diagnostics` 一类命令由 client 走独立 RPC（`commands.execute`），
//   本模式把文本塞进 `session/prompt`，宿主会当成普通提问——2026-12-01 实测 CEO 因此回答「这条走的不是命令面」
//   （那是探针的边界，不是产品缺陷）。要验命令面，走 ui-scene-smoke --steps 或真人在 Web 输入框里敲。
// 判据：首帧 session（preset/depth）、request/header（工具面）、system/message（handbook/workflow 标记）、
//   skill-catalog、turn/end（终态）、tool/call+tool/result、子代链接、显式 write/edit。
//   缺首帧显式 `unavailable`，不默认 worker/0；`session/page` 读不到的 team member 直接读盘。
// 不证明：语义正确、模型判断、UI 渲染；最终正文只作诊断，不参与 PASS。
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import {
  DEFAULT_UX_REDLINES,
  driveCompanySessions,
  judgeDrive,
  provisionIsolatedCompany,
  type DriveCompanyResult,
  type ProvisionedCompany,
} from '../lib/session-drive.ts'
import { writeReportOutputs } from '../../tools/drivers/report-outputs.ts'
import { zstdText } from '../../tools/drivers/zstd.ts'
import { pickSessionLog } from '../../tools/lib/session/session-log-generation.ts'
import {
  buildSessionEvidence,
  buildSessionTree,
  parseSessionRecords,
  renderSessionTreeMarkdown,
  shortSessionId,
  type SessionEvidence,
} from '../../tools/lib/session/session-evidence.ts'
import { activateE2eRuntime } from '../../tools/lib/core/e2e-runtime.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log([
    '用法：pnpm exec tsx probes/analyze/explore-evidence-probe.ts --session <rootId> | --latest '
      + '[--home <DSH_HOME>] [--json-out <path>] [--md-out <path>] [--depth 4]',
    '      pnpm exec tsx probes/analyze/explore-evidence-probe.ts --drive --prompt "<句子>" '
      + '[--preset ceo] [--isolated] [--home <DSH_HOME>] [--cwd <dir>] [--clean-fixture] '
      + '[--no-default-redlines] [--expect <rule>] [--max-ms 240000] [--json-out <path>]',
    `默认 UX 红线（--drive 默认启用，--no-default-redlines 关闭）：${DEFAULT_UX_REDLINES.join(', ')}`,
  ].join('\n'))
  process.exit(0)
}
const valueOf = (name: string): string | undefined => {
  const index = args.indexOf(`--${name}`)
  return index === -1 ? undefined : args[index + 1]
}
const flag = (name: string): boolean => args.includes(`--${name}`)

const home = resolve(valueOf('home') ?? process.env.DSH_HOME ?? join(ROOT, 'runtime/harness-home'))
const sessionsRoot = join(home, 'sessions')
const depthLimit = Number(valueOf('depth') ?? '4')

// ── `--drive`：先跑真会话，再按同一套判据收证据（不起第二支探针，见 probes/lib/session-drive.ts）──
// 注意：`--drive --isolated` 自建隔离 home/sessions，不得要求 dev home 事先存在 sessions/（盲审 S3）。
if (flag('drive')) {
  const prompts = args.reduce<string[]>((out, arg, index) => {
    const next = args[index + 1]
    return arg === '--prompt' && next !== undefined ? [...out, next] : out
  }, [])
  if (prompts.length === 0) {
    console.error('explore-evidence --drive: 至少一条 --prompt')
    process.exit(2)
  }
  const explicitExpectations = args.reduce<string[]>((out, arg, index) => {
    const next = args[index + 1]
    return arg === '--expect' && next !== undefined ? [...out, next] : out
  }, [])
  const expectations = flag('no-default-redlines')
    ? explicitExpectations
    : [...new Set([...DEFAULT_UX_REDLINES, ...explicitExpectations])]
  const preset = valueOf('preset') ?? 'ceo'
  const maxMs = Number(valueOf('max-ms') ?? '240000')
  const isolated = flag('isolated')
  const dirty = !flag('clean-fixture')
  let supply: ProvisionedCompany | {
    readonly home: string
    readonly workspace: string
    readonly neighborWorkspace: undefined
    readonly agedSessionCount: number
    readonly dispose: () => void
  }
  try {
    if (isolated) {
      supply = provisionIsolatedCompany({ root: ROOT, credentials: join(home, '.credentials.yaml'), dirty })
    } else if (valueOf('home') !== undefined) {
      // 显式 --home 是现场复现入口：用调用者点名的 home/workspace（可能正在观察窗里）。
      supply = {
        home,
        workspace: resolve(valueOf('cwd') ?? join(ROOT, 'company-workspace')),
        neighborWorkspace: undefined,
        agedSessionCount: 0,
        dispose: () => {},
      }
    } else {
      const cwdArg = valueOf('cwd')
      const runtime = activateE2eRuntime(
        ROOT,
        'explore-evidence-drive',
        cwdArg === undefined ? {} : { workspace: cwdArg },
      )
      supply = {
        home: runtime.home,
        workspace: runtime.workspace,
        neighborWorkspace: undefined,
        agedSessionCount: 0,
        dispose: () => {},
      }
    }
  } catch (error: unknown) {
    console.error(`explore-evidence --drive: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(2)
  }
  let driven: DriveCompanyResult | undefined
  try {
    driven = await driveCompanySessions({
      root: ROOT,
      home: supply.home,
      workspace: supply.workspace,
      prompts,
      preset,
      maxMs,
      onLog: (line) => { console.log(`explore-evidence --drive: ${line}`) },
    })
  } catch (error: unknown) {
    supply.dispose()
    console.error(`explore-evidence --drive: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(2)
  } finally {
    if (driven !== undefined) supply.dispose()
  }
  const verdicts = judgeDrive(driven.records, expectations, {
    workspace: supply.workspace,
    ...(supply.neighborWorkspace === undefined ? {} : { neighborWorkspace: supply.neighborWorkspace }),
    allowedReadRoots: [
      join(ROOT, 'packages/company-pack/content'),
      join(ROOT, 'packages/company-pack/presets'),
      join(supply.home, 'company', 'methods'),
      join(supply.home, 'attachments'),
    ],
  })
  const report = {
    mode: 'drive',
    isolated,
    dirty,
    agedSessionCount: supply.agedSessionCount,
    preset,
    home: supply.home,
    workspace: supply.workspace,
    neighborWorkspace: supply.neighborWorkspace ?? null,
    elapsedMs: driven.elapsedMs,
    skipped: driven.skipped ?? null,
    records: driven.records,
    verdicts,
    expectations,
  }
  const jsonOut = valueOf('json-out')
  if (jsonOut !== undefined) {
    mkdirSync(dirname(resolve(jsonOut)), { recursive: true })
    writeFileSync(resolve(jsonOut), JSON.stringify(report, null, 2), 'utf8')
  }
  console.log(JSON.stringify(report, null, 2))
  const failed = verdicts.filter(verdict => !verdict.pass)
  if (driven.records.length === 0) {
    console.error('explore-evidence --drive: FAIL 0 轮会话产出（fail-closed：预算耗尽或未执行不判绿）')
    process.exit(1)
  }
  if (failed.length > 0) {
    console.error(`explore-evidence --drive: FAIL ${String(failed.length)} 条期望未满足`)
    process.exit(1)
  }
  console.log(`explore-evidence --drive: PASS（${String(driven.records.length)} 轮${expectations.length === 0 ? '，未声明 --expect' : `，${String(expectations.length)} 条期望`}）`)
  process.exit(0)
}

if (!existsSync(sessionsRoot)) {
  console.error(`explore-evidence: 找不到 sessions 根：${sessionsRoot}（先确认 DSH_HOME 或 --home）`)
  process.exit(2)
}

interface SessionDirEntry {
  readonly id: string
  readonly dir: string
  readonly mtimeMs: number
}

/** 所有会话目录：兼容 `sessions/<slug>/<id>/` 与 `sessions/<id>/` 两种落盘形状。 */
function sessionDirs(): SessionDirEntry[] {
  const found: SessionDirEntry[] = []
  for (const entry of readdirSync(sessionsRoot)) {
    const path = join(sessionsRoot, entry)
    let stats
    try {
      stats = statSync(path)
    } catch {
      continue
    }
    if (!stats.isDirectory()) continue
    if (pickSessionLog(path) !== undefined) {
      found.push({ id: entry, dir: path, mtimeMs: stats.mtimeMs })
      continue
    }
    for (const id of readdirSync(path)) {
      const dir = join(path, id)
      try {
        if (!statSync(dir).isDirectory()) continue
      } catch {
        continue
      }
      if (pickSessionLog(dir) === undefined) continue
      found.push({ id, dir, mtimeMs: statSync(dir).mtimeMs })
    }
  }
  return found
}

const dirs = sessionDirs()
const dirById = new Map(dirs.map(item => [item.id, item.dir]))

/**
 * 最近的一批会话目录（按 mtime 倒序）。
 *
 * 为什么必须截断：`sessionDirs()` 会把 home 里**全部**会话目录列出来（2026-12-01 本机单 slug
 * 就有 3,535 场），而无参列表与 `--latest` 只为了显示/挑最近 10 个根会话。此前对全部目录逐个
 * `recordsOf()`（= 每个 zstd 全量解压 + 解析），实测直接 4GB OOM（`Mark-Compact ... allocation failure`）。
 * 列表与挑选只看最近的一批；要看更老的会话，用 `--session <id>` 点名。
 */
const RECENT_CANDIDATES = 50
function recentDirs(limit = RECENT_CANDIDATES): SessionDirEntry[] {
  return [...dirs].sort((a, b) => b.mtimeMs - a.mtimeMs).slice(0, limit)
}

function recordsOf(id: string) {
  const dir = dirById.get(id)
  if (dir === undefined) return undefined
  const picked = pickSessionLog(dir)
  if (picked === undefined) return undefined
  const filePath = join(dir, picked.name)
  const text = picked.zstd ? zstdText(filePath) : readFileSync(filePath, 'utf8')
  return { records: parseSessionRecords(text), file: filePath }
}

function evidenceOf(id: string): { readonly id: string; readonly file?: string; readonly evidence: SessionEvidence } {
  const loaded = recordsOf(id)
  if (loaded === undefined) return { id, evidence: buildSessionEvidence([], { id }) }
  return { id, file: loaded.file, evidence: buildSessionEvidence(loaded.records, { id }) }
}

function latestRoot(): string | undefined {
  const roots: { readonly id: string; readonly createdAt: number; readonly mtimeMs: number }[] = []
  for (const item of recentDirs()) {
    const loaded = recordsOf(item.id)
    if (loaded === undefined) continue
    const evidence = buildSessionEvidence(loaded.records, { id: item.id })
    if (evidence.header.missing || evidence.header.depth !== '0') continue
    roots.push({
      id: item.id,
      createdAt: typeof evidence.header.createdAt === 'number' ? evidence.header.createdAt : 0,
      mtimeMs: item.mtimeMs,
    })
  }
  roots.sort((a, b) => b.createdAt - a.createdAt || b.mtimeMs - a.mtimeMs)
  return roots[0]?.id
}

const rootId = valueOf('session') ?? (flag('latest') ? latestRoot() : undefined)
if (rootId === undefined) {
  console.error('explore-evidence: 需要 --session <rootId> 或 --latest（不给就列出最近 10 个根会话）')
  // 只解压最近的一批（见 recentDirs 注释：全量解压会 OOM）。
  const roots = recentDirs()
    .map(item => ({ item, loaded: recordsOf(item.id) }))
    .filter((entry): entry is { item: SessionDirEntry; loaded: NonNullable<ReturnType<typeof recordsOf>> } => entry.loaded !== undefined)
    .map(({ item, loaded }) => ({ id: item.id, header: buildSessionEvidence(loaded.records, { id: item.id }).header }))
    .filter(({ header }) => header.depth === '0')
    .slice(-10)
  for (const { id, header } of roots) console.log(`  ${id}  preset=${header.preset}`)
  process.exit(2)
}

const root = evidenceOf(rootId)
const children: {
  readonly link: SessionEvidence['children'][number]
  readonly id: string
  readonly file?: string
  readonly evidence: SessionEvidence
}[] = []
const queue: { readonly id: string; readonly depth: number }[] = [{ id: rootId, depth: 0 }]
const seen = new Set([rootId])
while (queue.length > 0) {
  const current = queue.shift()
  if (current === undefined || current.depth >= depthLimit) continue
  const { evidence } = current.id === rootId ? root : evidenceOf(current.id)
  for (const link of evidence.children) {
    if (seen.has(link.id)) continue
    seen.add(link.id)
    const child = evidenceOf(link.id)
    children.push({ link, ...child })
    queue.push({ id: link.id, depth: current.depth + 1 })
  }
}

const tree = buildSessionTree(root.evidence, children)
const payload = {
  home,
  generatedAt: new Date().toISOString(),
  root: { id: root.id, file: root.file, evidence: root.evidence },
  children: children.map(child => ({ link: child.link, id: child.id, file: child.file, evidence: child.evidence })),
  matrix: renderSessionTreeMarkdown(tree),
}
const jsonOut = valueOf('json-out')
const mdOut = valueOf('md-out')
writeReportOutputs({
  jsonOut,
  mdOut,
  payload,
  renderMarkdown: () => {
    const lines = [
      `# 会话证据包 · ${rootId}`,
      '',
      `- home：\`${home}\``,
      `- 生成：${payload.generatedAt}`,
      `- 子代：${String(children.length)} 个（depth ≤ ${String(depthLimit)}）`,
      '',
      payload.matrix,
      '',
      '## 工具调用',
      '',
    ]
    const all = [root, ...children]
    for (const item of all) {
      const evidence = item.evidence
      if (evidence.calls.length === 0) continue
      lines.push(`### \`${shortSessionId(evidence.id)}\`（${evidence.header.preset}）`)
      for (const call of evidence.calls) {
        lines.push(
          `- turn ${String(call.turn)} \`${call.name}\`${call.isError ? ' **error**' : ''}`
          + call.resultText === '' ? '' : `：${call.resultText.replace(/\s+/g, ' ').slice(0, 160)}`,
        )
      }
      lines.push('')
    }
    lines.push('## 显式写盘', '')
    const writes = all.flatMap(item => item.evidence.writes)
    if (writes.length === 0) lines.push('（无 write/edit 调用）')
    for (const write of writes) lines.push(`- \`${write.tool}\` \`${write.path}\`${write.isError ? ' **error**' : ''}`)
    lines.push('')
    return lines.join('\n')
  },
})

console.log(payload.matrix)
console.log(
  `\nexplore-evidence: root=${rootId} children=${String(children.length)}`
  + `${jsonOut === undefined ? '' : ` json=${jsonOut}`}${mdOut === undefined ? '' : ` md=${mdOut}`}`,
)
