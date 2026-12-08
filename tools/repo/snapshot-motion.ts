#!/usr/bin/env node
// 状态：常驻
// 动议归档：会话日志 + workspace.actual 实测态；独立 oracle 仅从显式输入导入且永不覆盖。
// 何时跑：一场动议收尾、要把它的会话与工作区落成回归资产时（**条目收尾动作之一**；不是门禁、不是探针）
//
// 形状沿用 R1（`snapshots/replay/r1-motion/`）与 vendor `snapshots/AGENTS.md`：一场景一目录 + snapshot.yml；
// replay harness 已交付（checks/lanes/replay.e2e.ts）；本目录用途 = **基线对照**（行为变了就 diff）。
//
// 用法：source tools/dev/env.sh && pnpm exec tsx tools/repo/snapshot-motion.ts \
//         --session session-<lead-id> --out snapshots/replay/<场景名> --motion "动议原文" [--cwd company-workspace]
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { zstdText } from '../drivers/zstd.ts'
import { repositoryRoot as ROOT, snapshotOutputPath } from '../lib/core/repository-layout.ts'
import { requireDevHome } from '../lib/core/runtime-home.ts'
import { captureWorkspace } from '../lib/core/workspace-oracle.ts'
import { pickSessionLog } from '../lib/session/session-log-generation.ts'
import { sessionStoreKey } from '../lib/session/session-store-key.ts'

const { dump } = createRequire(join(ROOT, 'vendor/dsh/package.json'))('js-yaml') as {
  readonly dump: (value: unknown) => string
}

function readArg(name: string): string | undefined
function readArg(name: string, fallback: string): string
function readArg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : (process.argv[i + 1] ?? fallback)
}

const SESSION = readArg('session')
const OUT_ARG = readArg('out')
if (OUT_ARG === undefined) {
  console.error('snapshot-motion: 必须给 --out <场景目录>（场景名随动议，不用历史默认值）')
  process.exit(2)
}
const OUT = snapshotOutputPath(ROOT, OUT_ARG)
const MOTION = readArg('motion', '（未注明）')
const CWD_REL = readArg('cwd', 'company-workspace')
// 场景名（R3 起可配）：探针类场景不是"动议"，别让 snapshot.yml 顶着 r2 的名字。
const SCENARIO = readArg('scenario', 'r2-five-role-motion')
// --workspace-expected / --workspace-before 指向独立编写的完整树；不接受 live cwd 或符号链接。
const EXPECTED_SOURCE = readArg('workspace-expected')
const BEFORE_SOURCE = readArg('workspace-before')
// 探针只跳过工作区采集，保留已有 oracle。
const NO_WORKSPACE = process.argv.includes('--no-workspace')
if (SESSION === undefined) {
  console.error('snapshot-motion: 需要 --session <session-id>')
  process.exit(2)
}
const home = requireDevHome('snapshot-motion')

const cwd = resolve(ROOT, CWD_REL)
const slug = sessionStoreKey(cwd)
const sessionsDir = join(home, 'sessions', slug)
if (!existsSync(sessionsDir)) throw new Error(`会话目录不存在：${sessionsDir}`)

/** 读一个会话目录的 JSONL（世代选择唯一口径 = tools/lib/session/session-log-generation.ts；zstd → 明文）。 */
function readSession(sessionId: string): string {
  const dir = join(sessionsDir, sessionId)
  const log = pickSessionLog(dir)
  if (log === undefined) throw new Error(`${sessionId} 里没有会话日志（canonical 形状见 session-log-generation.ts）`)
  if (!log.zstd) return readFileSync(join(dir, log.name), 'utf8')
  return zstdText(join(dir, log.name), { maxBuffer: 64 * 1024 * 1024 })
}

/** 会话头（第一行）里的元数据。 */
function headerOf(jsonl: string): { readonly agentPreset?: unknown } {
  const first = jsonl.split('\n', 1)[0] ?? '{}'
  return JSON.parse(first) as { readonly agentPreset?: unknown }
}

const leadJsonl = readSession(SESSION)
const lead = headerOf(leadJsonl)

// child 会话 id 的权威来源 = Lead 日志里的 `team/member` 事件（member.id；目录名不带 session- 前缀，
// header 里也没有 parentSessionId——header.agentPreset 仍是 Lead 的 preset，即 M4 共享组合的实证）。
const members = new Map<string, string>()
for (const line of leadJsonl.split('\n')) {
  if (line === '') continue
  let event: { readonly type?: unknown; readonly data?: { readonly member?: { readonly id?: unknown; readonly name?: unknown } } }
  try {
    event = JSON.parse(line) as typeof event
  } catch {
    continue
  }
  if (event.type !== 'team/member') continue
  const member = event.data?.member
  if (typeof member?.id === 'string' && typeof member.name === 'string') members.set(member.id, member.name)
}
const children: { readonly id: string; readonly name: string; readonly jsonl: string }[] = []
for (const [id, name] of members) {
  try {
    children.push({ id, name, jsonl: readSession(id) })
  } catch { /* 未落盘：跳过 */ }
}

const workspace = captureWorkspace({
  cwd,
  out: OUT,
  noWorkspace: NO_WORKSPACE,
  ...(EXPECTED_SOURCE === undefined ? {} : { expectedSource: resolve(ROOT, EXPECTED_SOURCE) }),
  ...(BEFORE_SOURCE === undefined ? {} : { beforeSource: resolve(ROOT, BEFORE_SOURCE) }),
})

rmSync(join(OUT, 'sessions'), { recursive: true, force: true })
mkdirSync(join(OUT, 'sessions'), { recursive: true })
writeFileSync(join(OUT, 'sessions', 'lead.jsonl'), leadJsonl)
for (const child of children) writeFileSync(join(OUT, 'sessions', `${child.name}-${child.id}.jsonl`), child.jsonl)

const countLines = (text: string): number => text.split('\n').filter(line => line !== '').length
writeFileSync(join(OUT, 'snapshot.yml'), dump({
  scenario: SCENARIO,
  recordedAt: new Date().toISOString().slice(0, 10),
  profile: 'web',
  agentPreset: typeof lead.agentPreset === 'string' ? lead.agentPreset : 'ceo',
  cwd: CWD_REL,
  motion: MOTION,
  session: { lead: 'sessions/lead.jsonl', children: 'sessions/' },
  workspace,
}))
console.log(`snapshot-motion: ${OUT}`)
console.log(`  lead ${String(countLines(leadJsonl))} 行；children ${String(children.length)} 个（${children.map(c => c.name).join(', ') || '无'}）`)
