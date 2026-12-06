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
// 前置：DSH_HOME + 已装 pack + 模型凭据（真模型；6 次极短 ping 调用）。
// 用法：source tools/dev/env.sh && node checks/lanes/probe.entry.mjs [--port 0] [--concurrency 5] [--cwd <dir>] [--timeout 90000]
//
// 分层门禁的设计要点：
//   · **"通"不需要考内容**：挂载 + 轮次跑完 + 回话 + 人格进 prompt 已覆盖全部挂载失败类
//     （postmortem 0001 preset 挂载失败 / 0003 client 砖死）。
//   · **能从权威日志读的事实，不要从模型答案推断**：人格是否进 prompt 看 `system/message`，
//     这是 keyless 硬证据；模型答案只用来判"有没有回话"。
//   · **问句要短**：一句 3 秒能答完的 ping 就够；"不要调用工具"能砍掉多步往返。
//   · **完成信号用持久事件**（`turn/end`），不要用状态位（`session/list.running`）。
//   · **禁止隐藏重试**：单次实跑直报成功或失败，绝不静默换会话重试遮蔽首次失败。
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.mjs'
import { startWeb, companyCookie, companyRpc } from '../../tools/lib/probe/probe-web.mjs'
import { COMPANY_ROLE_IDS } from '../../tools/lib/company/company-roles.mjs'
import { spawn } from 'node:child_process'
import { join, resolve } from 'node:path'
import { ensureRehearsalWorkspace, REHEARSAL_REL } from '../../tools/lib/core/rehearsal.mjs'
import { requireDevHome } from '../../tools/lib/core/runtime-home.mjs'

const args = process.argv.slice(2)
const VALUE_FLAGS = new Set(['--port', '--concurrency', '--cwd', '--timeout'])
const unknownFlags = []
for (let i = 0; i < args.length; i += 1) {
  const token = args[i]
  if (VALUE_FLAGS.has(token)) {
    if (i + 1 >= args.length || args[i + 1].startsWith('-')) {
      console.error(`probe-smoke: 参数 ${token} 缺少值`)
      process.exit(2)
    }
    i += 1
    continue
  }
  if (token === '--help' || token === '-h') {
    console.log('用法：source tools/dev/env.sh && node checks/lanes/probe.entry.mjs [--port 0] [--concurrency 5] [--cwd <dir>] [--timeout 90000]')
    process.exit(0)
  }
  unknownFlags.push(token)
}
if (unknownFlags.length > 0) {
  console.error(`probe-smoke: 不支持的参数 ${unknownFlags.join(' ')}（仅保留轻量连通 ping 档；行为评估请用 Eval 车道）`)
  process.exit(2)
}

const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i === -1 ? fallback : args[i + 1]
}
const PORT = Number(arg('port', '0'))
// 练习场 ≠ 运行场：默认 cwd 在排练场，排练产物不再积进真盘；`--cwd` 可显式覆盖。
const CWD = resolve(arg('cwd', join(ROOT, REHEARSAL_REL)))
const PROBE_TIMEOUT_MS = Number(arg('timeout', '90000'))
const CONCURRENCY = Number(arg('concurrency', '5'))
if (!Number.isInteger(PORT) || PORT < 0 || PORT > 65535 || !Number.isFinite(PROBE_TIMEOUT_MS) || PROBE_TIMEOUT_MS <= 0 || !Number.isInteger(CONCURRENCY) || CONCURRENCY < 1) {
  console.error('probe-smoke: port(0..65535) / timeout(>0) / concurrency(>=1) 无效')
  process.exit(2)
}

const ROLES = COMPANY_ROLE_IDS

/** 人格是否进 prompt 的标记（system/message 里的角色特征串）。 */
const PERSONA_MARKERS = {
  ceo: /You are the CEO of this company|的 CEO|动议的唯一入口/,
  'vp-eng': /VP of Engineering/,
  'vp-sales': /VP of Sales/,
  coo: /You are the COO of this company|的 COO|运营职能的化身/,
  cfo: /You are the CFO of this company|的 CFO|财务职能的化身/,
  cmo: /You are the CMO of this company|的 CMO|市场与产品/,
}

/** 快速档唯一的问题：越短越便宜；不许调工具（那会把一轮拖到几分钟）。 */
const PING_ASK = '请只回复两个字：在岗（不要调用工具、不要读文件）'

let home
try {
  home = requireDevHome('probe-smoke')
} catch (error) {
  console.error(error.message)
  process.exit(2)
}
if (!args.includes('--cwd')) ensureRehearsalWorkspace(ROOT)

const sleep = (ms) => new Promise(r => setTimeout(r, ms))

let rpcFactory
/** 向运行中的 web 实例发一条 Typert RPC（与 preset-smoke 同一封套）。 */
const rpc = (base, cookie, endpoint, payload) => rpcFactory(endpoint, payload)

/** 深提取所有 `{type:'text'}` 片段（跳过 reasoning / tool-call）。 */
function collectText(value, out) {
  if (Array.isArray(value)) { for (const item of value) collectText(item, out); return }
  if (value !== null && typeof value === 'object') {
    if (value.type === 'text' && typeof value.text === 'string') out.push(value.text)
    for (const item of Object.values(value)) collectText(item, out)
  }
}

/**
 * 读该会话日志窗口：完成轮数 + assistant 正文 + system 正文。
 *
 * ⚠ 两步读法：`session/page` 的 `throughSeq` 必须是**有效 seq**（`-1` 实测返回 0 条），
 * 而"当前游标"没有独立 RPC——越界调用会在错误里吐出它（`… is past cursor N`），用 N 再读一次。
 */
async function readLog(base, cookie, sessionId) {
  const address = { kind: 'session', sessionId }
  let cursor = -1
  try {
    const probe = await rpc(base, cookie, 'session/page', {
      request: { address, throughSeq: Number.MAX_SAFE_INTEGER, maxMessages: 1 },
    })
    cursor = probe.records?.at(-1)?.event?.seq ?? -1
  } catch (error) {
    const match = /(?:past cursor|session history cut \d+ exceeds) (-?\d+)/.exec(error.message)
    if (match === null) throw error
    cursor = Number(match[1])
  }
  if (cursor < 0) return { turnEnds: 0, text: '', systemText: '' }
  const page = await rpc(base, cookie, 'session/page', {
    request: { address, throughSeq: cursor, maxMessages: 500 },
  })
  let turnEnds = 0
  const parts = []
  const systemParts = []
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
async function turnReply(base, cookie, sessionId, before, deadline) {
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
async function askInNewSession(base, cookie, role, ask) {
  const created = await rpc(base, cookie, 'session/create', { request: { cwd: CWD, agentPreset: role } })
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

const failures = []
let passCount = 0

const { child, base, token } = await startWeb({ spawn, root: ROOT, home, port: PORT, profile: 'company' })
try {
  const cookie = await companyCookie({ fetch, base, token, onEmptyCookie: 'throw' })
  rpcFactory = companyRpc({ fetch, base, cookie, prefix: 'probe-', dumpBodyOnError: true })

  let cursor = 0
  async function pingWorker() {
    for (;;) {
      const role = ROLES[cursor++]
      if (role === undefined) return
      const startedAt = Date.now()
      try {
        const { reply, systemText } = await askInNewSession(base, cookie, role, PING_ASK)
        if (reply.length === 0) throw new Error('模型没回正文')
        if (!PERSONA_MARKERS[role].test(systemText)) throw new Error(`人格未进 prompt（system/message 不含 ${String(PERSONA_MARKERS[role])}）`)
        passCount++
        console.log(`  PASS ${role}（挂载+轮次+回话+人格，${String(Math.round((Date.now() - startedAt) / 1000))}s）`)
      } catch (error) {
        failures.push(`${role}: ${error.message}`)
        console.log(`  FAIL ${role}: ${error.message.split('\n')[0]}`)
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, ROLES.length) }, () => pingWorker()))
} finally {
  child.kill('SIGTERM')
  await sleep(300)
}

const total = ROLES.length
const allOk = failures.length === 0 && passCount === total
console.log(allOk
  ? `\nprobe-smoke: ALL PASS（${String(passCount)}/${String(total)}，连通性 ping）`
  : `\nprobe-smoke: ${String(passCount)}/${String(total)} PASS，${String(failures.length)} FAILURE(S)\n${failures.join('\n')}`)
process.exit(allOk ? 0 : 1)
