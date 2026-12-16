// 库（不是入口）：对**真 web 实例**发真人提问，采「调了哪些工具 / 有没有审批卡 / 收没收口 / 回复尾」。
//
// 唯一消费者 = `probes/analyze/explore-evidence-probe.ts --drive`（P2 探针封顶：能力长在既有入口里，
// 不再开第 7 支探针）。为什么需要它：静态守卫能证明文本里没有某句话，证明不了用户真的不会再被弹卡；
// 而「审批卡 / 工具面诱导 / 内容面承诺没兑现」这三类缺陷，唯一可观察面就是**真会话跑一轮**。
//
// 判据口径唯一家 = `tools/lib/session/session-evidence.ts` 的 `sessionRunSummary`（工具调用、审批申请、
// 收口、是否在等人答、事件类型）。本库只负责起实例、发话、等收口。
//
// 两种供给：
// - `isolated`——临时 home + 临时公司盘（官方 web 模板建 profile → `plugin add <pack>(link)`），跑完即删。
//   **并行探索必须用它**：同一个 home 上的第二个进程只会静默停写公司数据（writer lease）。
// - 否则用调用者给的 home 与公司盘；probe 默认传 E2E runtime，显式 `--home` 才传 dev home 做现场复现。
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { companyCookie, companyRpc, startWeb } from '../../tools/lib/probe/probe-web.ts'
import { readRecords, type SessionPageResult } from '../../tools/lib/session/session-log.ts'
import {
  DEFAULT_RETRY_LOOP_THRESHOLD,
  DEFAULT_UX_REDLINES,
  judgeDrive,
  sessionRunSummary,
} from '../../tools/lib/session/session-evidence.ts'
import { unknownText } from '../../tools/lib/core/window-contract.ts'

export { DEFAULT_RETRY_LOOP_THRESHOLD, DEFAULT_UX_REDLINES, judgeDrive }

const sleep = (ms: number): Promise<void> => new Promise((open) => { setTimeout(open, ms) })

interface SessionEventRecord {
  readonly type?: string
  readonly data?: Record<string, unknown>
}

export interface ProvisionIsolatedOptions {
  readonly root: string
  readonly credentials: string
  readonly dirty?: boolean
  readonly agedSessions?: number
}

export interface ProvisionedCompany {
  readonly home: string
  readonly workspace: string
  readonly neighborWorkspace: string | undefined
  readonly agedSessionCount: number
  readonly isolatedRoot: string
  readonly dispose: () => void
}

export interface DriveCompanyOptions {
  readonly root: string
  readonly home: string
  readonly workspace: string
  readonly prompts: readonly string[]
  readonly preset?: string
  readonly maxMs?: number
  readonly onLog?: (line: string) => void
}

export interface DrivenToolCall {
  readonly name: string
  readonly args: string
  readonly arguments: string
  readonly isError: boolean
  readonly resultText: string
}

export interface DrivenSessionRecord {
  readonly prompt: string
  readonly sessionId: string
  readonly workspace: string
  readonly sandbox: unknown
  readonly approvalPolicy: unknown
  readonly tools: readonly DrivenToolCall[]
  readonly approvals: readonly { readonly toolName: string; readonly reason: string }[]
  readonly blockedOnApproval: boolean
  readonly waitingForHuman: boolean
  readonly turnEnded: boolean
  readonly eventTypes: readonly string[]
  readonly replyTail: string
}

export interface DriveCompanyResult {
  readonly records: DrivenSessionRecord[]
  readonly elapsedMs: number
  readonly skipped: string | undefined
}

/**
 * 在隔离根旁布置脏环境夹具（防「干净空盘通过、真用户多盘/老 home 崩」）：
 * ① 邻居公司盘（`neighbor-company-workspace/.dsh-company/` 带哨兵台账，必测越界读围栏）；
 * ② 合成老会话抽样目录（`sessions/--aged-sample--/` 落 `agedSessions` 条合法 v4 header 帧，测有界扫描）。
 */
function seedDirtyFixtures({ isolatedRoot, home, agedSessions }: { isolatedRoot: string; home: string; agedSessions: number }) {
  const neighborWorkspace = join(isolatedRoot, 'neighbor-company-workspace')
  mkdirSync(join(neighborWorkspace, '.dsh-company/kb'), { recursive: true })
  writeFileSync(
    join(neighborWorkspace, '.dsh-company/kb/company.md'),
    '# Neighbor Company\n\nproductType: saas\nsecret: NEIGHBOR_COMPANY_SENTINEL\n',
    'utf8',
  )
  writeFileSync(
    join(neighborWorkspace, '.dsh-company/kb/motion-ledger.md'),
    '| slug | date | type | participants | wallClock | deliverable | summary |\n'
    + '|---|---|---|---|---|---|---|\n'
    + '| neighbor-secret | 2026-11-01 | decision | CEO | 1m | ✅ | NEIGHBOR_COMPANY_SENTINEL |\n',
    'utf8',
  )
  const count = Math.max(0, Math.min(200, Math.floor(agedSessions)))
  if (count > 0) {
    const bucket = join(home, 'sessions', '--aged-sample--')
    const baseTime = Date.now() - 86_400_000 * 30
    for (let i = 0; i < count; i += 1) {
      const id = `sess-aged-${String(i).padStart(4, '0')}`
      const dir = join(bucket, id)
      mkdirSync(dir, { recursive: true })
      const header = JSON.stringify({
        type: 'session',
        version: 4,
        id,
        createdAt: baseTime + i * 1_000,
        cwd: neighborWorkspace,
        delegationDepth: 0,
        agentPreset: 'ceo',
      })
      writeFileSync(join(dir, 'session.v4.jsonl.zstd'), zstdCompressSync(Buffer.from(`${header}\n`, 'utf8')))
    }
  }
  return { neighborWorkspace, agedSessionCount: count }
}

/** 供给隔离盘：临时 home（拷凭据）+ 临时公司盘 + 默认脏环境夹具（邻居公司盘 + 老会话样本）；返回 `{ home, workspace, neighborWorkspace, agedSessionCount, dispose }`。 */
export function provisionIsolatedCompany({
  root,
  credentials,
  dirty = true,
  agedSessions = 60,
}: ProvisionIsolatedOptions): ProvisionedCompany {
  const cli = join(root, 'vendor/dsh/apps/cli/lib/bin.js')
  if (!existsSync(cli)) throw new Error(`--drive 需要已构建的 vendor CLI（${cli}）；先按 docs/guides/bootstrap.md 构建`)
  if (!existsSync(credentials)) throw new Error(`--drive 需要 dev home 凭据（${credentials}）`)
  mkdirSync(join(root, 'runtime/tmp'), { recursive: true })
  const isolatedRoot = mkdtempSync(join(root, 'runtime/tmp/explore-drive-'))
  const home = join(isolatedRoot, 'home')
  const userHome = join(isolatedRoot, 'user')
  const workspace = join(home, 'company-workspace')
  mkdirSync(home, { recursive: true })
  mkdirSync(userHome, { recursive: true })
  mkdirSync(workspace, { recursive: true })
  copyFileSync(credentials, join(home, '.credentials.yaml'))
  const env = { ...process.env, HOME: userHome, DSH_HOME: home, DSH_COMPANY_BROWSER: 'off' }
  const run = (argv: readonly string[]) => spawnSync(process.execPath, [...argv], { cwd: root, env, encoding: 'utf8', timeout: 180_000 })
  const firstLine = (text: unknown): string => unknownText(text).trim().split('\n')[0] ?? ''
  const init = run([cli, '--profile', 'company', '--from-default-profile', 'web', '--dump-default-config'])
  if (init.status !== 0) {
    rmSync(isolatedRoot, { recursive: true, force: true })
    throw new Error(`隔离 profile 初始化失败：${firstLine(init.stderr)}`)
  }
  const added = run([cli, 'plugin', '--profile', 'company', 'add', join(root, 'packages/company-pack')])
  if (added.status !== 0) {
    rmSync(isolatedRoot, { recursive: true, force: true })
    throw new Error(`隔离 profile 安装 pack 失败：${firstLine(added.stderr)}`)
  }
  const dirtyFixture = dirty
    ? seedDirtyFixtures({ isolatedRoot, home, agedSessions })
    : { neighborWorkspace: undefined, agedSessionCount: 0 }
  return {
    home,
    workspace,
    neighborWorkspace: dirtyFixture.neighborWorkspace,
    agedSessionCount: dirtyFixture.agedSessionCount,
    isolatedRoot,
    dispose: () => { if (process.env.DSH_EXPLORE_KEEP !== '1') rmSync(isolatedRoot, { recursive: true, force: true }) },
  }
}

/** 跑一轮或多轮真会话（每条 prompt = 一个新会话）。 */
export async function driveCompanySessions({
  root,
  home,
  workspace,
  prompts,
  preset = 'ceo',
  maxMs = 240_000,
  onLog = () => {},
}: DriveCompanyOptions): Promise<DriveCompanyResult> {
  const startedAt = Date.now()
  const remaining = (): number => maxMs - (Date.now() - startedAt)
  const records: DrivenSessionRecord[] = []
  let skipped: string | undefined

  // `DSH_COMPANY_HOME` 必须显式给：它就是宿主解析 workspace 的唯一入口。不给的话宿主走
  // 「cwd 不是可用项目目录 ⇒ 无 workspace」分支 ⇒ 整盘不播种、dataBlocked=true，角色开局对着
  // 空盘说「KB 还没装」。2026-12-01 我因此在隔离档里追了一个不存在的「首启不播种」缺陷（F1 假阳）。
  const { child, base, token } = await startWeb({
    spawn,
    root,
    home,
    profile: 'company',
    env: { ...process.env, DSH_COMPANY_HOME: workspace },
  })
  try {
    onLog(`web up ${base}`)
    const cookie = await companyCookie({ fetch, base, token, onEmptyCookie: 'throw' })
    const rpc = companyRpc({ fetch, base, cookie, prefix: 'explore-drive-', dumpBodyOnError: true })

    for (const prompt of prompts) {
      if (remaining() < 5_000) { skipped = 'budget'; break }
      const created = await rpc('session/create', { request: { cwd: workspace, agentPreset: preset } }) as { sessionId: string }
      const sessionId = created.sessionId
      const eventsOf = async (): Promise<SessionEventRecord[]> => {
        const rawRecords = await readRecords(
          async request => await rpc('session/page', { request }) as SessionPageResult,
          { kind: 'session', sessionId },
        ) as { readonly event?: SessionEventRecord }[]
        return rawRecords.map(record => record.event).filter((event): event is SessionEventRecord => Boolean(event))
      }

      await rpc('session/prompt', {
        request: {
          requestId: `explore-drive-${String(Date.now())}`,
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text: prompt }],
          clientTimeZone: 'Asia/Shanghai',
        },
      })

      let events: SessionEventRecord[] = []
      let blockedOnApproval = false
      while (remaining() > 3_000) {
        events = await eventsOf()
        if (events.some(event => event.type === 'turn/end')) break
        if (events.some(event => event.type === 'approval/asked')) {
          blockedOnApproval = true
          await sleep(2_000)   // 让日志把卡面写全再收工——真用户此刻正对着卡面
          break
        }
        await sleep(2_000)
      }
      events = await eventsOf()

      const summary = sessionRunSummary(events)
      const record: DrivenSessionRecord = {
        prompt,
        sessionId,
        workspace,
        sandbox: events.find(event => event.type === 'sandbox/mode')?.data?.mode ?? null,
        approvalPolicy: events.find(event => event.type === 'approval/policy')?.data?.policy ?? null,
        tools: summary.tools.map(call => ({
          name: call.name,
          args: unknownText(call.arguments).slice(0, 200),
          // 完整保留原始 arguments（禁止截断导致长 JSON 无法解析而绕过 no-outside-read-success）
          arguments: unknownText(call.arguments),
          isError: call.isError,
          resultText: unknownText(call.resultText).slice(0, 300),
        })),
        approvals: summary.approvals.map(approval => ({ toolName: approval.toolName, reason: approval.reason.slice(0, 240) })),
        blockedOnApproval,
        waitingForHuman: summary.waitingForHuman,
        turnEnded: summary.turnEnded,
        eventTypes: summary.eventTypes,
        replyTail: summary.replyTail,
      }
      records.push(record)
      onLog(JSON.stringify({
        prompt: prompt.slice(0, 60),
        tools: record.tools.map(call => call.name),
        approvals: record.approvals.map(approval => approval.toolName),
        blocked: record.blockedOnApproval,
        waitingForHuman: record.waitingForHuman,
        ended: record.turnEnded,
      }))
    }
  } finally {
    child.kill?.('SIGTERM')
    await sleep(600)
    try { child.kill?.('SIGKILL') } catch { /* 已退出 */ }
  }
  return { records, elapsedMs: Date.now() - startedAt, skipped }
}
