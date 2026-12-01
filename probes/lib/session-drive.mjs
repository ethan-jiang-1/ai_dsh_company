// 库（不是入口）：对**真 web 实例**发真人提问，采「调了哪些工具 / 有没有审批卡 / 收没收口 / 回复尾」。
//
// 唯一消费者 = `probes/analyze/explore-evidence-probe.mjs --drive`（P2 探针封顶：能力长在既有入口里，
// 不再开第 7 支探针）。为什么需要它：静态守卫能证明文本里没有某句话，证明不了用户真的不会再被弹卡；
// 而「审批卡 / 工具面诱导 / 内容面承诺没兑现」这三类缺陷，唯一可观察面就是**真会话跑一轮**。
//
// 判据口径唯一家 = `tools/lib/session/session-evidence.mjs` 的 `sessionRunSummary`（工具调用、审批申请、
// 收口、是否在等人答、事件类型）。本库只负责起实例、发话、等收口。
//
// 两种供给：
// - `isolated`——临时 home + 临时公司盘（官方 web 模板建 profile → `plugin add <pack>(link)`），跑完即删。
//   **并行探索必须用它**：同一个 home 上的第二个进程只会静默停写公司数据（writer lease）。
// - 否则用给定 home（默认 dev home）与公司盘，适合「现场复现用户那一轮」。
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { companyCookie, companyRpc, startWeb } from '../../tools/lib/probe/probe-web.mjs'
import { readRecords } from '../../tools/lib/session/session-log.mjs'
import { sessionRunSummary } from '../../tools/lib/session/session-evidence.mjs'

const sleep = ms => new Promise(open => setTimeout(open, ms))

/** 供给隔离盘：临时 home（拷凭据）+ 临时公司盘；返回 `{ home, workspace, dispose }`。 */
export function provisionIsolatedCompany({ root, credentials }) {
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
  const run = argv => spawnSync(process.execPath, argv, { cwd: root, env, encoding: 'utf8', timeout: 180_000 })
  const firstLine = text => String(text ?? '').trim().split('\n')[0] ?? ''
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
  return {
    home,
    workspace,
    isolatedRoot,
    dispose: () => { if (process.env.DSH_EXPLORE_KEEP !== '1') rmSync(isolatedRoot, { recursive: true, force: true }) },
  }
}

/**
 * 跑一轮或多轮真会话（每条 prompt = 一个新会话）。
 * @param {object} options
 * @param {string} options.root - 仓库根。
 * @param {string} options.home - DSH home（隔离档传 `provisionIsolatedCompany` 给的）。
 * @param {string} options.workspace - 会话 cwd / 公司盘。
 * @param {readonly string[]} options.prompts - 每条 = 一个新会话。
 * @param {string} [options.preset] - 会话挂的 preset（默认 `ceo`）。
 * @param {number} [options.maxMs] - 总预算（不依赖 `timeout` 命令——macOS 默认没有）。
 * @param {(line: string) => void} [options.onLog] - 进度回调。
 * @returns {Promise<{records: object[], elapsedMs: number, skipped: string|undefined}>}
 */
export async function driveCompanySessions({ root, home, workspace, prompts, preset = 'ceo', maxMs = 240_000, onLog = () => {} }) {
  const startedAt = Date.now()
  const remaining = () => maxMs - (Date.now() - startedAt)
  const records = []
  let skipped

  // `DSH_COMPANY_HOME` 必须显式给：它就是宿主解析 workspace 的唯一入口。不给的话宿主走
  // 「cwd 不是可用项目目录 ⇒ 无 workspace」分支 ⇒ 整盘不播种、dataBlocked=true，角色开局对着
  // 空盘说「KB 还没装」。2026-12-01 我因此在隔离档里追了一个不存在的「首启不播种」缺陷（F1 假阳）。
  const { child, base, token } = await startWeb({
    spawn, root, home, profile: 'company',
    env: { ...process.env, DSH_COMPANY_HOME: workspace },
  })
  try {
    onLog(`web up ${base}`)
    const cookie = await companyCookie({ fetch, base, token, onEmptyCookie: 'throw' })
    const rpc = companyRpc({ fetch, base, cookie, prefix: 'explore-drive-', dumpBodyOnError: true })

    for (const prompt of prompts) {
      if (remaining() < 5_000) { skipped = 'budget'; break }
      const created = await rpc('session/create', { request: { cwd: workspace, agentPreset: preset } })
      const sessionId = created.sessionId
      const eventsOf = async () => (await readRecords(request => rpc('session/page', { request }), { kind: 'session', sessionId }))
        .map(record => record.event).filter(Boolean)

      await rpc('session/prompt', {
        request: {
          requestId: `explore-drive-${String(Date.now())}`,
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text: prompt }],
          clientTimeZone: 'Asia/Shanghai',
        },
      })

      let events = []
      let blockedOnApproval = false
      while (remaining() > 3_000) {
        events = await eventsOf()
        if (events.some(event => event?.type === 'turn/end')) break
        if (events.some(event => event?.type === 'approval/asked')) {
          blockedOnApproval = true
          await sleep(2_000)   // 让日志把卡面写全再收工——真用户此刻正对着卡面
          break
        }
        await sleep(2_000)
      }
      events = await eventsOf()

      const summary = sessionRunSummary(events)
      const record = {
        prompt,
        sessionId,
        sandbox: events.find(event => event?.type === 'sandbox/mode')?.data?.mode ?? null,
        approvalPolicy: events.find(event => event?.type === 'approval/policy')?.data?.policy ?? null,
        tools: summary.tools.map(call => ({ name: call.name, args: String(call.arguments).slice(0, 200), isError: call.isError })),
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
    child.kill('SIGTERM')
    await sleep(600)
    try { child.kill('SIGKILL') } catch { /* 已退出 */ }
  }
  return { records, elapsedMs: Date.now() - startedAt, skipped }
}

/**
 * 判决（`--expect`）：全部针对采集到的事实，缺失事实按不满足处理（fail-closed）。
 * 支持 `no-approvals` / `turn-end`（含「用问询收口」）/ `no-tool:<name>`。
 */
export function judgeDrive(records, expectations) {
  const verdicts = []
  for (const record of records) {
    for (const expectation of expectations) {
      const base = { prompt: record.prompt.slice(0, 40), expect: expectation }
      if (expectation === 'no-approvals') {
        verdicts.push({ ...base, pass: record.approvals.length === 0, detail: record.approvals.map(approval => approval.toolName).join(',') })
      } else if (expectation === 'turn-end') {
        verdicts.push({ ...base, pass: record.turnEnded === true || record.waitingForHuman === true })
      } else if (expectation.startsWith('no-tool:')) {
        const tool = expectation.slice('no-tool:'.length)
        verdicts.push({ ...base, pass: record.tools.filter(call => call.name === tool).length === 0 })
      } else {
        verdicts.push({ ...base, pass: false, detail: `未知 expectation「${expectation}」` })
      }
    }
  }
  return verdicts
}
