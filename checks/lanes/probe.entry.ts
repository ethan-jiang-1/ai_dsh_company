#!/usr/bin/env node
// 状态：常驻
// 角色连通冒烟（会话级"它通就行"）：boot 真 web → 真挂 preset → 真发一句话 → 断言四件事。
// 何时跑：角色内容/persona/KB/组合行改动后；连通档 ~6s（仅验挂载/回话/人格，不测行为质量）。
//
// 断言四件事（轻量 ping，单次直报，零隐藏重试）：
//   ① session/create 成功（preset 行 config 全过 = 挂载没炸）
//   ② 轮次真跑完（日志出现新的 turn/end）
//   ③ 模型真回话（assistant 正文非空）
//   ④ 人格真进 prompt（system/message 含该角色标记）
// ——不考内容对错或行为合规（真模型行为评估归 DSH-SDK 行为评估底座）。
//
// 前置：`source tools/dev/env.sh`（dev home 提供已装 pack 与模型凭据；车道自动切到 runtime/e2e/）；
//       真模型 6 次极短 ping 调用。
// 用法：source tools/dev/env.sh && tsx checks/lanes/probe.entry.ts [--port 0] [--concurrency 5] [--cwd <dir>] [--timeout 90000]
//
// 分层门禁的设计要点：
//   · **"通"不需要考内容**：挂载 + 轮次跑完 + 回话 + 人格进 prompt 已覆盖全部挂载失败类
//     （postmortem 0001 preset 挂载失败 / 0003 client 砖死）。
//   · **能从权威日志读的事实，不要从模型答案推断**：人格是否进 prompt 看 `system/message`，
//     这是 keyless 硬证据；模型答案只用来判"有没有回话"。
//   · **问句要短**：一句 3 秒能答完的 ping 就够；"不要调用工具"能砍掉多步往返。
//   · **完成信号用持久事件**（`turn/end`），不要用状态位（`session/list.running`）。
//   · **禁止隐藏重试**：单次实跑直报成功或失败，绝不静默换会话重试遮蔽首次失败。
import { spawn, type ChildProcess } from 'node:child_process'
import { join, resolve } from 'node:path'
import { COMPANY_ROLE_IDS } from '../../tools/lib/company/company-roles.ts'
import { activateE2eRuntime, E2E_WORKSPACE_REL } from '../../tools/lib/core/e2e-runtime.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { companyCookie, companyRpc, startWeb, type CompanyRpcClient } from '../../tools/lib/probe/probe-web.ts'

interface PageRecord {
  event?: {
    seq?: number
    type?: unknown
    data?: unknown
  }
}

interface PageResult {
  records?: PageRecord[]
}

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error))

const args = process.argv.slice(2)
const VALUE_FLAGS = new Set(['--port', '--concurrency', '--cwd', '--timeout'])
const unknownFlags: string[] = []
for (let i = 0; i < args.length; i += 1) {
  const token = String(args[i])
  if (VALUE_FLAGS.has(token)) {
    const val = args[i + 1]
    if (val === undefined || val.startsWith('-')) {
      console.error(`probe-smoke: 参数 ${token} 缺少值`)
      process.exit(2)
    }
    i += 1
    continue
  }
  if (token === '--help' || token === '-h') {
    console.log(
      '用法：source tools/dev/env.sh && tsx checks/lanes/probe.entry.ts '
      + '[--port 0] [--concurrency 5] [--cwd <dir>] [--timeout 90000]',
    )
    process.exit(0)
  }
  unknownFlags.push(token)
}
if (unknownFlags.length > 0) {
  console.error(`probe-smoke: 不支持的参数 ${unknownFlags.join(' ')}（仅保留轻量连通 ping 档；行为评估请用 Eval 车道）`)
  process.exit(2)
}

const arg = (name: string, fallback: string): string => {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? fallback : (args[i + 1] ?? fallback)
}
const PORT = Number(arg('port', '0'))
// E2E 专用盘（runtime/e2e/）：默认 cwd 在 E2E workspace，产物不写进 dev home / 真盘；`--cwd` 可显式覆盖。
const CWD = resolve(arg('cwd', join(ROOT, E2E_WORKSPACE_REL)))
const PROBE_TIMEOUT_MS = Number(arg('timeout', '90000'))
const CONCURRENCY = Number(arg('concurrency', '5'))
const invalidNumericArgs = !Number.isInteger(PORT)
  || PORT < 0
  || PORT > 65535
  || !Number.isFinite(PROBE_TIMEOUT_MS)
  || PROBE_TIMEOUT_MS <= 0
  || !Number.isInteger(CONCURRENCY)
  || CONCURRENCY < 1
if (invalidNumericArgs) {
  console.error('probe-smoke: port(0..65535) / timeout(>0) / concurrency(>=1) 无效')
  process.exit(2)
}

const ROLES = COMPANY_ROLE_IDS

/** 人格是否进 prompt 的标记（system/message 里的角色特征串）。 */
const PERSONA_MARKERS: Record<string, RegExp> = {
  ceo: /You are the CEO of this company|的 CEO|动议的唯一入口/,
  'vp-eng': /VP of Engineering/,
  'vp-sales': /VP of Sales/,
  coo: /You are the COO of this company|的 COO|运营职能的化身/,
  cfo: /You are the CFO of this company|的 CFO|财务职能的化身/,
  cmo: /You are the CMO of this company|的 CMO|市场与产品/,
}

/** 快速档唯一的问题：越短越便宜；不许调工具（那会把一轮拖到几分钟）。 */
const PING_ASK = '请只回复两个字：在岗（不要调用工具、不要读文件）'

let home: string
try {
  home = activateE2eRuntime(ROOT, 'probe-smoke', args.includes('--cwd') ? { workspace: CWD } : {}).home
} catch (error: unknown) {
  console.error(errorMessage(error))
  process.exit(2)
}

const sleep = (ms: number): Promise<void> => new Promise(r => setTimeout(r, ms))

let rpcFactory: CompanyRpcClient | undefined
/** 向运行中的 web 实例发一条 Typert RPC（与 preset-smoke 同一封套）。 */
const rpc = (_base: string, _cookie: string, endpoint: string, payload: Record<string, unknown>): Promise<unknown> => {
  if (rpcFactory === undefined) throw new Error('probe-smoke: rpcFactory 未初始化')
  return rpcFactory(endpoint, payload)
}

/** 深提取所有 `{type:'text'}` 片段（跳过 reasoning / tool-call）。 */
function collectText(value: unknown, out: string[]): void {
  if (Array.isArray(value)) {
    const items: unknown[] = value
    for (const item of items) collectText(item, out)
    return
  }
  if (value !== null && typeof value === 'object') {
    const rec = value as Record<string, unknown>
    if (rec['type'] === 'text' && typeof rec['text'] === 'string') out.push(rec['text'])
    for (const item of Object.values(rec)) collectText(item, out)
  }
}

/**
 * 读该会话日志窗口：完成轮数 + assistant 正文 + system 正文。
 *
 * ⚠ 两步读法：`session/page` 的 `throughSeq` 必须是**有效 seq**（`-1` 实测返回 0 条），
 * 而"当前游标"没有独立 RPC——越界调用会在错误里吐出它（`… is past cursor N`），用 N 再读一次。
 */
async function readLog(
  base: string,
  cookie: string,
  sessionId: string,
): Promise<{ turnEnds: number; text: string; systemText: string }> {
  const address = { kind: 'session', sessionId }
  let cursor = -1
  try {
    const probe = (await rpc(base, cookie, 'session/page', {
      request: { address, throughSeq: Number.MAX_SAFE_INTEGER, maxMessages: 1 },
    })) as PageResult
    cursor = probe.records?.at(-1)?.event?.seq ?? -1
  } catch (error: unknown) {
    const match = /(?:past cursor|session history cut \d+ exceeds) (-?\d+)/.exec(errorMessage(error))
    if (match === null) throw error
    cursor = Number(match[1])
  }
  if (cursor < 0) return { turnEnds: 0, text: '', systemText: '' }
  const page = (await rpc(base, cookie, 'session/page', {
    request: { address, throughSeq: cursor, maxMessages: 500 },
  })) as PageResult
  let turnEnds = 0
  const parts: string[] = []
  const systemParts: string[] = []
  for (const record of page.records ?? []) {
    const event = record.event
    if (event?.type === 'turn/end') { turnEnds++; continue }
    if (event?.type === 'system/message') { collectText(event.data, systemParts); continue }
    if (event?.type !== 'assistant/message') continue
    collectText(event.data, parts)
  }
  return { turnEnds, text: parts.join('\n'), systemText: systemParts.join('\n') }
}

/** 等一个 prompt 轮结束：权威信号 = 日志里出现新的 `turn/end`（不用 list.running）。 */
async function turnReply(
  base: string,
  cookie: string,
  sessionId: string,
  before: { turnEnds: number; text: string },
  deadline: number,
): Promise<{ reply: string; systemText: string }> {
  while (Date.now() < deadline) {
    await sleep(1500)
    const now = await readLog(base, cookie, sessionId)
    if (now.turnEnds > before.turnEnds && now.text.length > before.text.length) {
      return { reply: now.text.slice(before.text.length).trim(), systemText: now.systemText }
    }
  }
  throw new Error(`等待回复超时（${String(PROBE_TIMEOUT_MS)}ms）`)
}

/** 建会话 → 记基线 → 提问 → 等轮次结束（单次实跑，不重试）。 */
async function askInNewSession(
  base: string,
  cookie: string,
  role: string,
  ask: string,
): Promise<{ reply: string; systemText: string }> {
  const created = (await rpc(base, cookie, 'session/create', { request: { cwd: CWD, agentPreset: role } })) as {
    sessionId: string
  }
  const sessionId = created.sessionId
  const before = await readLog(base, cookie, sessionId)
  await rpc(base, cookie, 'session/prompt', {
    request: {
      requestId: `probe-${role}-${String(Date.now())}-${String(Math.random()).slice(2, 8)}`,
      sessionId,
      mode: 'queue',
      content: [{ type: 'text', text: ask }],
      clientTimeZone: 'Asia/Shanghai',
    },
  })
  return await turnReply(base, cookie, sessionId, before, Date.now() + PROBE_TIMEOUT_MS)
}

const failures: string[] = []
let passCount = 0

let webChild: ChildProcess | undefined
const { base, token } = await startWeb({
  spawn: (cmd, argsList, opts) => {
    const proc = spawn(cmd, argsList, opts)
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
  rpcFactory = companyRpc({ fetch, base, cookie, prefix: 'probe-', dumpBodyOnError: true })

  let cursor = 0
  async function pingWorker(): Promise<void> {
    for (;;) {
      const role = ROLES[cursor++]
      if (role === undefined) return
      const startedAt = Date.now()
      try {
        const { reply, systemText } = await askInNewSession(base, cookie, role, PING_ASK)
        if (reply.length === 0) throw new Error('模型没回正文')
        const marker = PERSONA_MARKERS[role]
        if (marker !== undefined && !marker.test(systemText)) {
          throw new Error(`人格未进 prompt（system/message 不含 ${String(marker)}）`)
        }
        passCount++
        console.log(`  PASS ${role}（挂载+轮次+回话+人格，${String(Math.round((Date.now() - startedAt) / 1000))}s）`)
      } catch (error: unknown) {
        const msg = errorMessage(error)
        failures.push(`${role}: ${msg}`)
        console.log(`  FAIL ${role}: ${msg.split('\n')[0] ?? ''}`)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, ROLES.length) }, () => pingWorker()))
} finally {
  webChild?.kill('SIGTERM')
  await sleep(300)
}

const total = ROLES.length
const allOk = failures.length === 0 && passCount === total
console.log(allOk
  ? `\nprobe-smoke: ALL PASS（${String(passCount)}/${String(total)}，连通性 ping）`
  : `\nprobe-smoke: ${String(passCount)}/${String(total)} PASS，${String(failures.length)} FAILURE(S)\n${failures.join('\n')}`)
process.exit(allOk ? 0 : 1)
