// 基于 DSH 原生 `JsonlSessionPersistence` 的确定性会话种盘驱动（tools/drivers/）。
//
// 为什么存在：此前 `ui-scene.entry.mjs` 手算目录 bucket 编码并手拼裸 `zstdCompressSync` 帧，
// 一旦上游容器格式或投影演进就静默漂移；现在改走真 `Context` + `@deepseek-ai/dsh-session-persistence-jsonl`
// 写入真实 v4 持久化日志（支持父/子会话、已中断终态、`subagent/catalog` v3 与 `standard` 会话），
// 让免 LLM Key 的真浏览器场景可直接冷读真实 `session/list` 与 `byId[id].projectionValues`。
import { randomUUID } from 'node:crypto'
import { Context } from '../../vendor/dsh/vendor/cordis/lib/index.js'
import * as jsonlPersistence from '../../vendor/dsh/packages/session/session-persistence-jsonl/lib/index.js'

/**
 * 通过真实 `@deepseek-ai/dsh-session-persistence-jsonl` 将一组会话规格落盘。
 * @param {string} sessionsRoot - `<DSH_HOME>/sessions` 绝对路径。
 * @param {readonly { header: Record<string, unknown>, events: readonly Record<string, unknown>[] }[]} specs - 会话规格。
 * @returns {Promise<string[]>} 已落盘的会话 ID 列表。
 */
export async function persistSeedSessions(sessionsRoot, specs) {
  const ctx = new Context()
  const ids = []
  try {
    await ctx.plugin(jsonlPersistence, { root: sessionsRoot })
    for (const spec of specs) {
      const handle = await ctx.sessionPersistence.create(spec.header)
      try {
        if (spec.events.length > 0) {
          await handle.append(spec.events)
        }
      } finally {
        await handle.close()
      }
      ids.push(String(spec.header.id))
    }
    return ids
  } finally {
    await ctx.fiber.dispose()
  }
}

function makeSessionHeader({ id, createdAt, cwd, parentSession, delegationDepth = 0, agentPreset }) {
  return {
    version: 4,
    id,
    createdAt,
    cwd,
    isSeeded: false,
    ...(parentSession === undefined ? {} : { parentSession }),
    delegationDepth,
    agentPreset,
  }
}

function makeUserMessageEvent({ seq, time, text }) {
  return {
    type: 'user/message',
    seq,
    time,
    data: { role: 'user', id: randomUUID(), source: { kind: 'user' }, content: [{ type: 'text', text }] },
    surfaceOp: 'append',
  }
}

function makeAssistantMessageEvent({ seq, time, turn, step, content }) {
  return {
    type: 'assistant/message',
    seq,
    time,
    data: {
      turn,
      step,
      message: {
        role: 'assistant',
        id: randomUUID(),
        source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' },
        content,
      },
      stream: [],
    },
    surfaceOp: 'append',
  }
}

function makeToolResultEvent({ seq, time, turn, step, callId, text, isError = false, sourceEventSeq }) {
  return {
    type: 'tool/result',
    seq,
    time,
    data: {
      turn,
      step,
      message: {
        role: 'tool',
        id: randomUUID(),
        source: { kind: 'tool', callId },
        toolCallId: callId,
        isError,
        content: [{ type: 'text', text }],
      },
    },
    sourceEventSeqs: [sourceEventSeq],
    surfaceOp: 'append',
  }
}

/** 构造一条标准单轮 CEO 示范会话规格（供 `--audit-layout` / `--slash-check` / `--seeded` 共用）。 */
export function buildCeoDemoSessionSpec({ cwd, title, promptText, step1Text, finalText, baseMs, id = randomUUID() }) {
  const events = [
    { type: 'agent-preset/selected', seq: 0, time: baseMs + 1, data: { agentPreset: 'ceo' } },
    { type: 'turn/start', seq: 1, time: baseMs + 2, data: { turn: 1 } },
    makeUserMessageEvent({ seq: 2, time: baseMs + 3, text: promptText }),
    { type: 'session/title', seq: 3, time: baseMs + 4, data: { title, messageSeqs: [2], source: { kind: 'fallback' } } },
    { type: 'step/start', seq: 4, time: baseMs + 5, data: { turn: 1, step: 1 } },
    makeAssistantMessageEvent({
      seq: 5,
      time: baseMs + 6,
      turn: 1,
      step: 1,
      content: [
        { type: 'text', text: step1Text },
        { type: 'tool-call', id: 'call_seed_wait_1', name: 'wait_agent', arguments: '{"timeout_ms":30000}' },
        { type: 'tool-call', id: 'call_seed_msg_1', name: 'send_message', arguments: '{"agent":"vp-eng","message":"Evaluate REQ-001 architecture & delivery plan"}' },
        { type: 'tool-call', id: 'call_seed_spawn_1', name: 'spawn_teammate', arguments: '{"name":"vp-eng","description":"Historical replay card compatibility"}' },
      ],
    }),
    { type: 'tool/call', seq: 6, time: baseMs + 7, data: { turn: 1, step: 1, callId: 'call_seed_wait_1', name: 'wait_agent', arguments: '{"timeout_ms":30000}' } },
    makeToolResultEvent({ seq: 7, time: baseMs + 8, turn: 1, step: 1, callId: 'call_seed_wait_1', text: 'vp-eng ready', sourceEventSeq: 6 }),
    { type: 'tool/call', seq: 8, time: baseMs + 9, data: { turn: 1, step: 1, callId: 'call_seed_msg_1', name: 'send_message', arguments: '{"agent":"vp-eng","message":"Evaluate REQ-001 architecture & delivery plan"}' } },
    makeToolResultEvent({ seq: 9, time: baseMs + 10, turn: 1, step: 1, callId: 'call_seed_msg_1', text: 'message delivered to vp-eng', sourceEventSeq: 8 }),
    { type: 'tool/call', seq: 10, time: baseMs + 11, data: { turn: 1, step: 1, callId: 'call_seed_spawn_1', name: 'spawn_teammate', arguments: '{"name":"vp-eng","description":"Historical replay card compatibility"}' } },
    makeToolResultEvent({ seq: 11, time: baseMs + 12, turn: 1, step: 1, callId: 'call_seed_spawn_1', text: 'vp-eng joined team', sourceEventSeq: 10 }),
    { type: 'step/end', seq: 12, time: baseMs + 13, data: { turn: 1, step: 1 } },
    { type: 'step/start', seq: 13, time: baseMs + 14, data: { turn: 1, step: 2 } },
    makeAssistantMessageEvent({ seq: 14, time: baseMs + 15, turn: 1, step: 2, content: [{ type: 'text', text: finalText }] }),
    { type: 'step/end', seq: 15, time: baseMs + 16, data: { turn: 1, step: 2 } },
    { type: 'turn/end', seq: 16, time: baseMs + 17, data: { turn: 1, reason: { kind: 'completed' } } },
  ]
  return {
    header: makeSessionHeader({ id, createdAt: baseMs, cwd, agentPreset: 'ceo' }),
    events,
  }
}

/**
 * 构造可组合的高危场景：Turn 1 产出真实 `deliverables/presented` 进入 `delivered` 阶段后，
 * Turn 2 追问再遇阻（含 `continuable` / `one-shot` 子代理与 depth-2 孙代理，覆盖 BUG-598/599/601/602）。
 */
export function buildDeliveredThenBlockedSessionSpecs({
  cwd,
  lang = 'zh',
  nowMs = Date.now(),
  deliverablePath = '.dsh-company/deliverables/2026-12-01-reconciliation-stress/final.md',
}) {
  const deliveredBlockedId = randomUUID()
  const vpEngChildId = randomUUID()
  const oneShotChildId = randomUUID()
  const grandchildId = randomUUID()
  const baseMs = nowMs - 120_000
  const title = lang === 'en' ? 'Delivered Brief Then Blocked' : '已交付后追问遇阻现场'

  const rootSpec = {
    header: makeSessionHeader({ id: deliveredBlockedId, createdAt: baseMs, cwd, agentPreset: 'ceo' }),
    events: [
      { type: 'agent-preset/selected', seq: 0, time: baseMs + 1, data: { agentPreset: 'ceo' } },
      // Turn 1: substantive delegation + deliverables/presented -> stage === 'delivered' & compact TurnTail (BUG-599)
      { type: 'turn/start', seq: 1, time: baseMs + 2, data: { turn: 1 } },
      makeUserMessageEvent({ seq: 2, time: baseMs + 3, text: lang === 'en' ? 'Ship reconciliation brief and finalize.' : '请交付对账简报并收口。' }),
      { type: 'session/title', seq: 3, time: baseMs + 4, data: { title, messageSeqs: [2], source: { kind: 'fallback' } } },
      { type: 'step/start', seq: 4, time: baseMs + 5, data: { turn: 1, step: 1 } },
      makeAssistantMessageEvent({
        seq: 5,
        time: baseMs + 6,
        turn: 1,
        step: 1,
        content: [
          { type: 'text', text: lang === 'en' ? 'Coordinating VP-Eng to publish the brief.' : '正在协同研发副总裁交付对账简报。' },
          { type: 'tool-call', id: 'call_deliv_vp_1', name: 'vp_eng', arguments: '{"task":"Publish brief"}' },
        ],
      }),
      { type: 'tool/call', seq: 6, time: baseMs + 7, data: { turn: 1, step: 1, callId: 'call_deliv_vp_1', name: 'vp_eng', arguments: '{"task":"Publish brief"}' } },
      makeToolResultEvent({ seq: 7, time: baseMs + 8, turn: 1, step: 1, callId: 'call_deliv_vp_1', text: 'VP-Eng brief published.', sourceEventSeq: 6 }),
      {
        type: 'deliverables/presented', seq: 8, time: baseMs + 9,
        data: {
          turn: 1,
          callId: 'call_deliv_present_1',
          files: [{ path: deliverablePath, description: 'Seeded reconciliation brief' }],
        },
      },
      { type: 'step/end', seq: 9, time: baseMs + 10, data: { turn: 1, step: 1 } },
      { type: 'turn/end', seq: 10, time: baseMs + 11, data: { turn: 1, reason: { kind: 'completed' } } },
      // Turn 2: follow-up after delivery hits interrupted continuable + one-shot children (BUG-598 / BUG-601)
      { type: 'turn/start', seq: 11, time: baseMs + 12, data: { turn: 2 } },
      makeUserMessageEvent({ seq: 12, time: baseMs + 13, text: lang === 'en' ? 'Run follow-up security & market audit.' : '请再追加一轮安全与市场复核。' }),
      { type: 'step/start', seq: 13, time: baseMs + 14, data: { turn: 2, step: 1 } },
      makeAssistantMessageEvent({
        seq: 14,
        time: baseMs + 15,
        turn: 2,
        step: 1,
        content: [
          { type: 'text', text: lang === 'en' ? 'Dispatching follow-up VP-Eng and one-shot researcher.' : '已派发研发副总裁与一次性调研员复核。' },
          { type: 'tool-call', id: 'call_followup_vp_1', name: 'vp_eng', arguments: '{"task":"Follow-up audit"}' },
        ],
      }),
      { type: 'tool/call', seq: 15, time: baseMs + 16, data: { turn: 2, step: 1, callId: 'call_followup_vp_1', name: 'vp_eng', arguments: '{"task":"Follow-up audit"}' } },
      {
        type: 'subagent/catalog', seq: 16, time: baseMs + 17,
        data: { version: 3, childId: vpEngChildId, childCreatedAt: baseMs + 17, mode: 'continuable', label: 'VP-Eng Follow-up Audit', name: 'vp-eng' },
      },
      {
        type: 'subagent/catalog', seq: 17, time: baseMs + 18,
        data: { version: 1, childId: oneShotChildId, childCreatedAt: baseMs + 18, mode: 'one-shot', label: 'One-shot Market Audit' },
      },
      makeToolResultEvent({ seq: 18, time: baseMs + 19, turn: 2, step: 1, callId: 'call_followup_vp_1', text: 'started subagent vp-eng', sourceEventSeq: 15 }),
      { type: 'step/end', seq: 19, time: baseMs + 20, data: { turn: 2, step: 1 } },
      { type: 'turn/end', seq: 20, time: baseMs + 21, data: { turn: 2, reason: { kind: 'interrupted' } } },
    ],
  }

  const vpEngChildSpec = {
    header: makeSessionHeader({ id: vpEngChildId, createdAt: baseMs + 17, cwd, parentSession: deliveredBlockedId, delegationDepth: 1, agentPreset: 'vp-eng' }),
    events: [
      { type: 'agent-preset/selected', seq: 0, time: baseMs + 18, data: { agentPreset: 'vp-eng' } },
      { type: 'turn/start', seq: 1, time: baseMs + 19, data: { turn: 1 } },
      makeUserMessageEvent({ seq: 2, time: baseMs + 20, text: 'Run follow-up security check.' }),
      {
        type: 'subagent/catalog', seq: 3, time: baseMs + 21,
        data: { version: 1, childId: grandchildId, childCreatedAt: baseMs + 21, mode: 'one-shot', label: 'Depth-2 Worker' },
      },
      { type: 'turn/end', seq: 4, time: baseMs + 22, data: { turn: 1, reason: { kind: 'interrupted' } } },
    ],
  }

  const oneShotChildSpec = {
    header: makeSessionHeader({ id: oneShotChildId, createdAt: baseMs + 18, cwd, parentSession: deliveredBlockedId, delegationDepth: 1, agentPreset: 'ceo' }),
    events: [
      { type: 'turn/start', seq: 0, time: baseMs + 19, data: { turn: 1 } },
      makeUserMessageEvent({ seq: 1, time: baseMs + 20, text: 'Run one-shot market audit.' }),
      { type: 'turn/end', seq: 2, time: baseMs + 21, data: { turn: 1, reason: { kind: 'completed' } } },
    ],
  }

  const grandchildSpec = {
    header: makeSessionHeader({ id: grandchildId, createdAt: baseMs + 21, cwd, parentSession: vpEngChildId, delegationDepth: 2, agentPreset: 'ceo' }),
    events: [
      { type: 'turn/start', seq: 0, time: baseMs + 22, data: { turn: 1 } },
      makeUserMessageEvent({ seq: 1, time: baseMs + 23, text: 'Verify depth-2 delegation chain.' }),
      { type: 'turn/end', seq: 2, time: baseMs + 24, data: { turn: 1, reason: { kind: 'completed' } } },
    ],
  }

  return {
    specs: [rootSpec, vpEngChildSpec, oneShotChildSpec, grandchildSpec],
    rootSessionId: deliveredBlockedId,
    ids: { deliveredBlockedId, vpEngChildId, oneShotChildId, grandchildId },
    title,
  }
}

/**
 * 构造 `--seeded` 满载世界会话集合（复现历史 E2E 逃逸高发形态）：
 * 1. 已中断的 CEO 推进会话（37 小时前）+ 挂接的 CMO 本地子代理（继承 `agentPreset: 'ceo'`，终态 `interrupted`）+ `external` 外部子代理；
 * 2. 已交付后追问遇阻的 CEO 会话（Turn 1 `deliverables/presented` + Turn 2 `continuable`/`one-shot` + depth-2 孙代理）；
 * 3. 未打开的 VP-Eng 单聊冷会话（`agentPreset: 'vp-eng'`）；
 * 4. 非公司 `standard` 会话（验证原生指南页与 `data-company-role` 零泄漏）。
 */
export function buildSeededEscapeWorldSpecs({ cwd, lang = 'zh', nowMs = Date.now() }) {
  const staleMs = nowMs - 37 * 3600_000
  const interruptedCeoId = randomUUID()
  const cmoChildId = randomUUID()
  const extChildId = randomUUID()
  const vpEngId = randomUUID()
  const standardId = randomUUID()
  const deliveredBlocked = buildDeliveredThenBlockedSessionSpecs({ cwd, lang, nowMs })

  const titles = {
    interruptedCeo: lang === 'en' ? 'Interrupted MRD Delegation' : '已中断 MRD 委派现场',
    ordinaryFork: lang === 'en' ? 'Historical Strategy Fork' : '普通历史分叉讨论',
    deliveredBlocked: deliveredBlocked.title,
    vpEng: lang === 'en' ? 'VP-Eng Architecture Sync' : '研发副总裁架构直聊',
    standard: lang === 'en' ? 'Standard General Chat' : '普通标准对话验证',
  }

  const interruptedCeoSpec = {
    header: {
      version: 4,
      id: interruptedCeoId,
      createdAt: staleMs,
      cwd,
      isSeeded: false,
      delegationDepth: 0,
      agentPreset: 'ceo',
    },
    events: [
      { type: 'agent-preset/selected', seq: 0, time: staleMs + 1, data: { agentPreset: 'ceo' } },
      { type: 'turn/start', seq: 1, time: staleMs + 2, data: { turn: 1 } },
      {
        type: 'user/message', seq: 2, time: staleMs + 3,
        data: { role: 'user', id: randomUUID(), source: { kind: 'user' }, content: [{ type: 'text', text: lang === 'en' ? 'Delegate MRD draft to CMO and external reviewer.' : '请委派 CMO 起草 MRD 并请外部顾问同步复核。' }] },
        surfaceOp: 'append',
      },
      { type: 'session/title', seq: 3, time: staleMs + 4, data: { title: titles.interruptedCeo, messageSeqs: [2], source: { kind: 'fallback' } } },
      { type: 'step/start', seq: 4, time: staleMs + 5, data: { turn: 1, step: 1 } },
      {
        type: 'assistant/message', seq: 5, time: staleMs + 6,
        data: {
          turn: 1, step: 1,
          message: {
            role: 'assistant',
            id: randomUUID(),
            source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' },
            content: [
              { type: 'text', text: lang === 'en' ? 'Spawning CMO subagent.' : '已委派市场副总裁起草 MRD。' },
              { type: 'tool-call', id: 'call_cmo_1', name: 'vp_cmo', arguments: '{"task":"Draft MRD"}' },
            ],
          },
          stream: [],
        },
        surfaceOp: 'append',
      },
      { type: 'tool/call', seq: 6, time: staleMs + 7, data: { turn: 1, step: 1, callId: 'call_cmo_1', name: 'vp_cmo', arguments: '{"task":"Draft MRD"}' } },
      {
        type: 'subagent/catalog', seq: 7, time: staleMs + 8,
        data: { version: 3, childId: cmoChildId, childCreatedAt: staleMs + 8, mode: 'continuable', label: 'CMO MRD Draft', name: 'vp-cmo' },
      },
      {
        type: 'subagent/catalog', seq: 8, time: staleMs + 9,
        data: { version: 3, childId: extChildId, childCreatedAt: staleMs + 9, mode: 'external', label: 'External Bench Reviewer', name: 'ext-bench' },
      },
      {
        type: 'tool/result', seq: 9, time: staleMs + 10,
        data: {
          turn: 1, step: 1,
          message: {
            role: 'tool',
            id: randomUUID(),
            source: { kind: 'tool', callId: 'call_cmo_1' },
            toolCallId: 'call_cmo_1',
            isError: true,
            content: [{ type: 'text', text: 'Interrupted before subagent returned' }],
          },
        },
        sourceEventSeqs: [6],
        surfaceOp: 'append',
      },
      { type: 'step/end', seq: 10, time: staleMs + 11, data: { turn: 1, step: 1 } },
      { type: 'turn/end', seq: 11, time: staleMs + 12, data: { turn: 1, reason: { kind: 'interrupted' } } },
    ],
  }

  const cmoChildSpec = {
    header: {
      version: 4,
      id: cmoChildId,
      createdAt: staleMs + 8,
      cwd,
      isSeeded: false,
      parentSession: interruptedCeoId,
      delegationDepth: 1,
      agentPreset: 'ceo',
    },
    events: [
      { type: 'turn/start', seq: 0, time: staleMs + 9, data: { turn: 1 } },
      {
        type: 'user/message', seq: 1, time: staleMs + 10,
        data: { role: 'user', id: randomUUID(), source: { kind: 'user' }, content: [{ type: 'text', text: 'Draft MRD for seeded escape test.' }] },
        surfaceOp: 'append',
      },
      { type: 'turn/end', seq: 2, time: staleMs + 11, data: { turn: 1, reason: { kind: 'interrupted' } } },
    ],
  }

  const vpEngSpec = {
    header: {
      version: 4,
      id: vpEngId,
      createdAt: nowMs - 60_000,
      cwd,
      isSeeded: false,
      delegationDepth: 0,
      agentPreset: 'vp-eng',
    },
    events: [
      { type: 'agent-preset/selected', seq: 0, time: nowMs - 59_999, data: { agentPreset: 'vp-eng' } },
      { type: 'turn/start', seq: 1, time: nowMs - 59_998, data: { turn: 1 } },
      {
        type: 'user/message', seq: 2, time: nowMs - 59_997,
        data: { role: 'user', id: randomUUID(), source: { kind: 'user' }, content: [{ type: 'text', text: lang === 'en' ? 'Check service capacity.' : '核对服务容量边界。' }] },
        surfaceOp: 'append',
      },
      { type: 'session/title', seq: 3, time: nowMs - 59_996, data: { title: titles.vpEng, messageSeqs: [2], source: { kind: 'fallback' } } },
      { type: 'step/start', seq: 4, time: nowMs - 59_995, data: { turn: 1, step: 1 } },
      {
        type: 'assistant/message', seq: 5, time: nowMs - 59_994,
        data: { turn: 1, step: 1, message: { role: 'assistant', id: randomUUID(), source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' }, content: [{ type: 'text', text: 'Capacity verified.' }] }, stream: [] },
        surfaceOp: 'append',
      },
      { type: 'step/end', seq: 6, time: nowMs - 59_993, data: { turn: 1, step: 1 } },
      { type: 'turn/end', seq: 7, time: nowMs - 59_992, data: { turn: 1, reason: { kind: 'completed' } } },
    ],
  }

  const forkId = randomUUID()
  const ordinaryForkSpec = {
    header: {
      version: 4,
      id: forkId,
      createdAt: nowMs - 90_000,
      cwd,
      isSeeded: false,
      parentSession: interruptedCeoId,
      delegationDepth: 0,
      agentPreset: 'ceo',
    },
    events: [
      { type: 'agent-preset/selected', seq: 0, time: nowMs - 89_999, data: { agentPreset: 'ceo' } },
      { type: 'turn/start', seq: 1, time: nowMs - 89_998, data: { turn: 1 } },
      {
        type: 'user/message', seq: 2, time: nowMs - 89_997,
        data: { role: 'user', id: randomUUID(), source: { kind: 'user' }, content: [{ type: 'text', text: 'Continue strategic comparison in forked thread.' }] },
        surfaceOp: 'append',
      },
      { type: 'session/title', seq: 3, time: nowMs - 89_996, data: { title: titles.ordinaryFork, messageSeqs: [2], source: { kind: 'fallback' } } },
      { type: 'step/start', seq: 4, time: nowMs - 89_995, data: { turn: 1, step: 1 } },
      {
        type: 'assistant/message', seq: 5, time: nowMs - 89_994,
        data: { turn: 1, step: 1, message: { role: 'assistant', id: randomUUID(), source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' }, content: [{ type: 'text', text: 'Ordinary fork response ready.' }] }, stream: [] },
        surfaceOp: 'append',
      },
      { type: 'step/end', seq: 6, time: nowMs - 89_993, data: { turn: 1, step: 1 } },
      { type: 'turn/end', seq: 7, time: nowMs - 89_992, data: { turn: 1, reason: { kind: 'completed' } } },
    ],
  }

  const standardSpec = {
    header: {
      version: 4,
      id: standardId,
      createdAt: nowMs - 30_000,
      cwd,
      isSeeded: false,
      delegationDepth: 0,
      agentPreset: 'standard',
    },
    events: [
      { type: 'agent-preset/selected', seq: 0, time: nowMs - 29_999, data: { agentPreset: 'standard' } },
      { type: 'turn/start', seq: 1, time: nowMs - 29_998, data: { turn: 1 } },
      {
        type: 'user/message', seq: 2, time: nowMs - 29_997,
        data: { role: 'user', id: randomUUID(), source: { kind: 'user' }, content: [{ type: 'text', text: 'Hello standard mode.' }] },
        surfaceOp: 'append',
      },
      { type: 'session/title', seq: 3, time: nowMs - 29_996, data: { title: titles.standard, messageSeqs: [2], source: { kind: 'fallback' } } },
      { type: 'step/start', seq: 4, time: nowMs - 29_995, data: { turn: 1, step: 1 } },
      {
        type: 'assistant/message', seq: 5, time: nowMs - 29_994,
        data: {
          turn: 1, step: 1,
          message: {
            role: 'assistant',
            id: randomUUID(),
            source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' },
            content: [
              { type: 'text', text: 'Checking worker status in standard session.' },
              { type: 'tool-call', id: 'call_std_send_1', name: 'send_message', arguments: '{"agent":"lead","message":"Status check"}' },
              { type: 'tool-call', id: 'call_std_wait_1', name: 'wait_agent', arguments: '{"timeout_ms":5000}' },
            ],
          },
          stream: [],
        },
        surfaceOp: 'append',
      },
      { type: 'tool/call', seq: 6, time: nowMs - 29_993, data: { turn: 1, step: 1, callId: 'call_std_send_1', name: 'send_message', arguments: '{"agent":"lead","message":"Status check"}' } },
      makeToolResultEvent({ seq: 7, time: nowMs - 29_992, turn: 1, step: 1, callId: 'call_std_send_1', text: '{"status":"accepted"}', sourceEventSeq: 6 }),
      { type: 'tool/call', seq: 8, time: nowMs - 29_991, data: { turn: 1, step: 1, callId: 'call_std_wait_1', name: 'wait_agent', arguments: '{"timeout_ms":5000}' } },
      makeToolResultEvent({ seq: 9, time: nowMs - 29_990, turn: 1, step: 1, callId: 'call_std_wait_1', text: '{"timedOut":true}', sourceEventSeq: 8 }),
      { type: 'step/end', seq: 10, time: nowMs - 29_989, data: { turn: 1, step: 1 } },
      { type: 'step/start', seq: 11, time: nowMs - 29_988, data: { turn: 1, step: 2 } },
      {
        type: 'assistant/message', seq: 12, time: nowMs - 29_987,
        data: { turn: 1, step: 2, message: { role: 'assistant', id: randomUUID(), source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' }, content: [{ type: 'text', text: 'Standard assistant ready.' }] }, stream: [] },
        surfaceOp: 'append',
      },
      { type: 'step/end', seq: 13, time: nowMs - 29_986, data: { turn: 1, step: 2 } },
      { type: 'turn/end', seq: 14, time: nowMs - 29_985, data: { turn: 1, reason: { kind: 'completed' } } },
    ],
  }

  return {
    specs: [interruptedCeoSpec, cmoChildSpec, ordinaryForkSpec, ...deliveredBlocked.specs, vpEngSpec, standardSpec],
    rootSessionIds: [interruptedCeoId, forkId, deliveredBlocked.rootSessionId, vpEngId, standardId],
    ids: {
      interruptedCeoId,
      cmoChildId,
      extChildId,
      forkId,
      deliveredBlockedId: deliveredBlocked.ids.deliveredBlockedId,
      deliveredVpEngChildId: deliveredBlocked.ids.vpEngChildId,
      deliveredOneShotChildId: deliveredBlocked.ids.oneShotChildId,
      deliveredGrandchildId: deliveredBlocked.ids.grandchildId,
      vpEngId,
      standardId,
    },
    titles,
  }
}
