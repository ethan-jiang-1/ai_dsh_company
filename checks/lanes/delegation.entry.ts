#!/usr/bin/env node
// 状态：常驻
// R3 汇报线边界守卫（S2 结论的回归检查；0.2.1 重校）：回答并守住决定设计的事实——
// 何时跑：委托边界/模型可见工具目录改变，或该验收明确要求时；升 pin 时按发布合同复核
//   「CEO 会话里，命名委托工具（vp_eng/vp_sales/vp_cmo/coo/cfo）生出来的 child，能不能被前台拿到结果、能不能被续驶？」
//
// 答案（0.2.1 起，上游机制变了，本脚本随机制重写）：
//   ① 委托一律是 **activation**：工具立即返回 `{kind:'activation', subagentId}`（wire 上渲染成
//      `started subagent <id>`），**终稿由完成通知送回父会话**（vendor 升档指南
//      v0.2.1-alpha.1/subagent-activations）。`backgroundMode` / `enableRunInBackground` /
//      `run_in_background` 全删 ⇒ **"前台同步拿结果"这条通道整体不存在**，不是配置问题。
//   ② 人格/工具面改由 `agentPreset` 选（同批 subagent-preset-composition）：per-tool 的
//      `persona` / `toolFilter` 被硬拒。我们的 vp_eng/vp_sales/vp_cmo/coo/cfo 因此选 `vp-eng` / `vp-sales` /
//      `cmo` / `coo` / `cfo` 五个角色 preset，通用委托选 `worker-researcher`。
//   ③ 续驶：**CEO 会话里仍然不通**。team 的 `send_message` / `list_agents` / `interrupt_agent`
//      按成员作用域 shadow 掉全局版（`tool-agent-team`），`resolveActiveMember` 只认名册成员；
//      subagent child 不在名册上（vendor agent-team/src/index.ts `sendAdmitted`）。上游确实新增了
//      `steerHostSubagentPrompt`（「同 Session root 的活 child 可续」），但 team 授权层先把它挡在门外。
//      推论：CEO preset **不挂**续驶控制行（挂了也是死行）；续驶/连续对话归 team（spawn_teammate）。
//
// 本脚本的判据（边界变了就红，提示重新评估设计）：
//   - vp_eng / vp_sales / vp_cmo / coo / cfo / subagent_research / spawn_teammate 必须在模型可见目录里（挂载没坏）
//   - 三个控制名必须仍是**团队版**（若变回全局版 ⇒ 续驶可能重新可用 ⇒ 重评 delegation §4）
//   -（--delegate 档）vp_eng 必须返回 **activation 回执**（`{kind:'activation', subagentId}`
//     或 wire 的 `started subagent`）；返回 child 正文反而是边界倒退
//   -（--delegate 档）child 必须由 **vp-eng 角色 preset** 组合（人格/工具面不再由幻影 persona 给）
//   -（--delegate 档）child 目录里 **没有** Team 工具——0.2.1 的 install-timing 修掉了 0.2.0 的
//     "one-shot child 误当 Lead"污染；Team 工具若回来 ⇒ 重评 docs/contracts/delegation.md §4 的记账
//
// 预算（[policy §P3](../../docs/policy.md)）：墙钟 ≤ `--wall`（默认 300s）；
//   模型 prompt 1 条（--delegate 档 2 条）。
// 前置：`source tools/dev/env.sh`（dev home 提供已装 pack 与模型凭据；车道自动切到 runtime/e2e/）。
// 用法：source tools/dev/env.sh && tsx checks/lanes/delegation.entry.ts [--port 0] [--wall 300]
import { spawn, type ChildProcess } from 'node:child_process'
import { join, resolve } from 'node:path'
import { activateE2eRuntime, E2E_WORKSPACE_REL } from '../../tools/lib/core/e2e-runtime.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { unknownText } from '../../tools/lib/core/window-contract.ts'
import { companyCookie, companyRpc, startWeb, type CompanyRpcClient } from '../../tools/lib/probe/probe-web.ts'
import {
  collectText,
  readRecords,
  type SessionPageFn,
  type SessionPageRecord,
  type SessionPageResult,
} from '../../tools/lib/session/session-log.ts'

interface CatalogTool {
  name?: unknown
  parameters?: { properties?: Record<string, unknown> }
}

interface CatalogHeader {
  tools?: CatalogTool[]
}

interface DelegationEvent {
  type?: unknown
  data?: {
    header?: CatalogHeader
    callId?: unknown
    name?: unknown
    arguments?: unknown
    message?: { source?: { callId?: unknown }; [key: string]: unknown }
    childId?: unknown
    mode?: unknown
    id?: unknown
    agentPreset?: unknown
    [key: string]: unknown
  }
}

interface ToolRun {
  name: unknown
  args: unknown
  result: string | undefined
}

const arg = (name: string, fallback: string): string => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : (process.argv[i + 1] ?? fallback)
}
const PORT = Number(arg('port', '0'))
const WALL_MS = Number(arg('wall', '300')) * 1000
// `--delegate`：多花 1 条 prompt 真委派一次，断言 **0.2.1 activation 契约**（回执形状 / child preset / child 面）。
const DELEGATE = process.argv.includes('--delegate')
// E2E 专用盘（runtime/e2e/）：默认 cwd 在 E2E workspace，产物不写进 dev home / 真盘；
// `--cwd` 可显式覆盖（确需指回真盘时）。
const CWD = resolve(arg('cwd', join(ROOT, E2E_WORKSPACE_REL)))

let home: string
try {
  home = activateE2eRuntime(ROOT, 'delegation-smoke', process.argv.includes('--cwd') ? { workspace: CWD } : {}).home
} catch (error: unknown) {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(2)
}

const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))
const deadline = Date.now() + WALL_MS

// 启动块收成 tools/lib/probe/probe-web.ts（2026-10-10 卡）：spawn/fetch 注入（tools/lib 是 keyless 纯逻辑缝）。
// 既有差异当参数保留：空 cookie 即抛（onEmptyCookie: 'throw'）、rpcId 前缀 `deleg-` + 失败回退转储
// 响应体（dumpBodyOnError；rpc 错误措辞统一为模块的 `${endpoint}: …`，boot 失败文案同——卡内
// 接受的文本统一，判据标签与退出码不变）。askOnce 是模块顶层的既有调用点，用的是四参旧签名
// rpc(base, cookie, endpoint, args) ⇒ 工厂留到 boot 后的 try 里赋值，包装适配器常驻模块层
// 保留旧签名（base/cookie 由工厂闭包持有），调用点一字不动。
let rpcFactory: CompanyRpcClient | undefined
const rpc = (_base: string, _cookie: string, endpoint: string, args: Record<string, unknown>): Promise<unknown> => {
  if (rpcFactory === undefined) throw new Error('delegation: rpcFactory 未初始化')
  return rpcFactory(endpoint, args)
}

/** 发一条 prompt 并等**新的** `turn/end`（完成信号用持久事件，不用状态位——guides/dev-loop §9）。
 *  ⚠ 必须比较 turn/end 的**数量**：只看"有没有"会在第二次调用时立刻被上一次的 turn/end 满足
 *  （R3 实测：--delegate 档因此报了"CEO 没调用 vp_eng"的假阴性）。 */
async function askOnce(
  page: SessionPageFn,
  address: { kind: 'session'; sessionId: string },
  base: string,
  cookie: string,
  text: string,
): Promise<SessionPageRecord[]> {
  const before = (await readRecords(page, address)).filter(r => r.event?.['type'] === 'turn/end').length
  await rpc(base, cookie, 'session/prompt', {
    request: {
      requestId: `deleg-${String(Date.now())}`,
      sessionId: address.sessionId,
      mode: 'queue',
      content: [{ type: 'text', text }],
      clientTimeZone: 'Asia/Shanghai',
    },
  })
  for (;;) {
    const records = await readRecords(page, address)
    if (records.filter(r => r.event?.['type'] === 'turn/end').length > before) return records
    if (Date.now() > deadline) throw new Error(`墙钟预算用尽（${String(WALL_MS / 1000)}s）`)
    await sleep(1500)
  }
}

/** 判定一个控制名是否符合 0.2.2 统一具名控制面（`agent` 参数 / subagent tree）。 */
function classify(catalog: CatalogHeader | undefined, name: string): { owner: string; tool: CatalogTool | undefined } {
  const tool = catalog?.tools?.find(t => t.name === name)
  if (tool === undefined) return { owner: 'absent', tool: undefined }
  const params = Object.keys(tool.parameters?.properties ?? {})
  if (name === 'list_agents' || name === 'wait_agent') return { owner: 'unified', tool }
  if (params.includes('agent')) return { owner: 'unified', tool }
  return { owner: 'unexpected', tool }
}

/** 按 callId 关联 tool/call 与 tool/result，返回 [{name, args, result}]。 */
function toolRuns(records: SessionPageRecord[]): ToolRun[] {
  const runs = new Map<unknown, ToolRun>()
  for (const r of records) {
    const e = r.event as DelegationEvent | undefined
    if (e?.type === 'tool/call' && e.data !== undefined) {
      runs.set(e.data.callId, { name: e.data.name, args: e.data.arguments, result: undefined })
    }
  }
  for (const r of records) {
    const e = r.event as DelegationEvent | undefined
    if (e?.type !== 'tool/result') continue
    const callId = e.data?.message?.source?.callId
    const run = runs.get(callId)
    if (run !== undefined) run.result = collectText(e.data?.message).join('\n')
  }
  return [...runs.values()]
}

const problems: string[] = []
let webChild: ChildProcess | undefined
const { base, token } = await startWeb({
  spawn: (cmd, args, opts) => {
    const proc = spawn(cmd, args, opts)
    webChild = proc
    return proc
  },
  root: ROOT,
  home,
  port: PORT,
  profile: 'company',
})
try {
  const cookie = await companyCookie({ fetch, base, token, onEmptyCookie: 'throw' })
  rpcFactory = companyRpc({ fetch, base, cookie, prefix: 'deleg-', dumpBodyOnError: true })
  const page: SessionPageFn = async request => (await rpc(base, cookie, 'session/page', { request })) as SessionPageResult

  const modeLabel = DELEGATE ? '边界守卫 + 真委派' : '边界守卫'
  console.log(`delegation-smoke: 预算 = 墙钟 ${String(WALL_MS / 1000)}s / prompt ${DELEGATE ? '2' : '1'} 条（${modeLabel}档）`)

  const created = await rpc(base, cookie, 'session/create', { request: { cwd: CWD, agentPreset: 'ceo' } }) as {
    sessionId?: unknown
    id?: unknown
  }
  const rawId = created.sessionId ?? created.id
  if (typeof rawId !== 'string') throw new Error(`session/create 没返回会话 id：${JSON.stringify(created).slice(0, 200)}`)
  const sessionId = rawId
  const address = { kind: 'session' as const, sessionId }
  console.log(`CEO 会话：${sessionId}`)

  const records = await askOnce(page, address, base, cookie, '只回复两个字：在岗。不要调用任何工具。')
  const catalog = records
    .filter(r => r.event?.['type'] === 'request/header')
    .map(r => (r.event as DelegationEvent).data?.header)
    .at(-1)
  const names = (catalog?.tools ?? []).map(t => String(t.name))
  console.log(`\n[1] 工具目录（${String(names.length)} 个）：${names.join(', ')}`)
  const expectedTools = [
    'vp_eng', 'vp_sales', 'vp_cmo', 'coo', 'cfo',
    'subagent_research', 'team_task_create', 'team_task_list', 'team_task_get', 'team_task_update',
  ]
  for (const tool of expectedTools) {
    if (!names.includes(tool)) problems.push(`模型可见工具目录里没有 ${tool}（0.2.2 统一委派/任务板未挂上？）`)
  }
  if (names.includes('spawn_teammate')) {
    problems.push('模型可见工具目录里仍出现已删的 spawn_teammate')
  }

  for (const name of ['send_message', 'list_agents', 'wait_agent', 'interrupt_agent']) {
    const { owner, tool } = classify(catalog, name)
    const detail = tool === undefined
      ? ''
      : `｜params=${JSON.stringify(Object.keys(tool.parameters?.properties ?? {}))}`
    console.log(`[1] ${name} → ${owner}${detail}`)
    if (owner === 'absent') problems.push(`${name} 不在目录里`)
    else if (owner !== 'unified') problems.push(`${name} 参数形状异常（现在是 ${owner}，期望 0.2.2 unified）`)
  }

  // ── 档 2（--delegate）：真委派一次，断言 **0.2.2 activation + 共享任务板契约** ──
  if (DELEGATE) {
    const after = await askOnce(
      page, address, base, cookie,
      '不要读任何文件、不要加载 skill、不要建任务板：直接调用 vp_eng 工具一次，brief 就一句「只回复两个字：收到」。',
    )
    const run = toolRuns(after).find(r => r.name === 'vp_eng')
    if (run === undefined) {
      problems.push('CEO 没有调用 vp_eng（--delegate 档无法判定）')
    } else {
      const result = run.result ?? '(无结果)'
      console.log(`[2] vp_eng 回执：${result.slice(0, 200)}`)
      // 0.2.2 唯一合法结果：activation 回执 `started subagent <name>`。
      const activation = /started subagent\s+([a-z0-9][a-z0-9-]*)/i.exec(result)
      if (activation === null) {
        problems.push(`vp_eng 没有返回 activation 回执（0.2.2 契约 = "started subagent <name>"；实际：${result.slice(0, 120)}）`)
      }
    }

    // ── [3] child 面守卫（0.2.0 立、0.2.1 换方向）──
    // 0.2.0 时 child 是 one-shot 前台、用 CEO 的 persona，且被 Team 安装误当 Lead（目录里看得见
    // 六个 Team 工具、调用被拒，vendor tool-agent-team README "Known Limitations"）。
    // 0.2.1：child 改由 agentPreset 组合 ⇒ ① 组合来源不再是 CEO preset；② Team 工具污染消失。
    // 这两条都是"边界动了"的信号，任一条回退都要重评 docs/contracts/delegation.md。
    // 读 child 日志不加 prompt 预算；child 定位 = CEO 日志的 subagent/catalog（data.childId 裸 UUID
    // + data.mode；subagent/start 的 data.id 作兜底），读日志用 subagent 地址（session/page 拒绝裸 child id）。
    const childEntries: Array<[string, string]> = after.flatMap((r) => {
      const e = r.event as DelegationEvent | undefined
      if (e?.type === 'subagent/catalog' && typeof e.data?.childId === 'string') {
        const mode = typeof e.data.mode === 'string' ? e.data.mode : 'unknown'
        return [[e.data.childId, mode]]
      }
      if (e?.type === 'subagent/start' && typeof e.data?.id === 'string') {
        return [[e.data.id, 'unknown']]
      }
      return []
    })
    const children = [...new Map(childEntries).entries()]
    if (children.length === 0 && run !== undefined) {
      problems.push('CEO 日志里没有 subagent/catalog / subagent/start（child 会话定位不到——事件形状又变了？child 面守卫失效）')
    }
    for (const [childId, mode] of children) {
      const childRecords = await readRecords(page, {
        kind: 'subagent', parentSessionId: address.sessionId, childSessionId: childId, mode,
      })
      const childHeader = childRecords
        .filter(r => r.event?.['type'] === 'request/header')
        .map(r => (r.event as DelegationEvent).data?.header)
        .at(-1)
      if (childHeader === undefined) {
        problems.push(`child ${childId.slice(0, 8)} 的会话日志读不到 request/header——child 面守卫失效`)
        continue
      }
      // preset 身份在**日志首帧**（session record 的 `agentPreset`）上，不在 request/header 里：
      // 读 child 日志不能走 session/page（0.2.1 的 child 地址在 gateway 侧被边界校验拒绝，
      // "wire field request failed boundary validation"），直接解 zstd jsonl 首帧。
      // 首条记录是 `{seq, event: {type:'session', data:{agentPreset}}}`。
      const sessionRecord = childRecords.find(r => r.event?.['type'] === 'session') ?? childRecords[0]
      const sessionEvent = sessionRecord?.event as DelegationEvent | undefined
      const presetOf = unknownText(sessionEvent?.data?.agentPreset ?? sessionRecord?.['agentPreset'] ?? '(未知)')
      const childNames = (childHeader.tools ?? []).map(t => String(t.name))
      const teamTaskTools = childNames.filter(n => /^team_task_/.test(n))
      const teamBoardText = teamTaskTools.join(', ') || '无'
      console.log(
        `[3] child ${childId.slice(0, 8)}：preset=${presetOf}，`
        + `目录 ${String(childNames.length)} 个工具，共享任务板=${teamBoardText}`,
      )
      if (presetOf !== 'vp-eng') {
        problems.push(`child preset = ${presetOf}（期望 vp-eng：per-tool persona 已删，人格只能由 agentPreset 给）`)
      }
      if (teamTaskTools.length < 4) {
        problems.push(`child ${childId.slice(0, 8)} 未继承 CEO 共享任务板（team_task_* 仅 ${String(teamTaskTools.length)}/4）`)
      }
      if (!childNames.includes('send_message') || !childNames.includes('list_agents') || !childNames.includes('wait_agent')) {
        problems.push(`child ${childId.slice(0, 8)} 缺统一控制面（send_message/list_agents/wait_agent）`)
      }
      if (childNames.includes('interrupt_agent')) {
        problems.push(`child ${childId.slice(0, 8)} 不应暴露 interrupt_agent（VP preset 配置 interrupt: false）`)
      }
    }
  }
} finally {
  webChild?.kill('SIGTERM')
  await sleep(300)
}

console.log('\n─── 结论 ───')
console.log(
  '0.2.2：统一具名委派 + 共享任务板；CEO 与 5 VP 共用原生 send_message({ agent }) / list_agents / wait_agent'
  + '（CEO 另开 interrupt_agent），命名 VP 自动继承根任务板。',
)
if (problems.length > 0) {
  console.log(`\ndelegation-smoke: ${String(problems.length)} 个问题\n- ${problems.join('\n- ')}`)
  process.exit(1)
}
console.log('\ndelegation-smoke: ALL PASS（R3 汇报线在 0.2.2 的边界成立）')
