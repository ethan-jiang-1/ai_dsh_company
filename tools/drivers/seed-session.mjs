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

/** 构造一条标准单轮 CEO 示范会话规格（供 `--audit-layout` / `--slash-check` / `--seeded` 共用）。 */
export function buildCeoDemoSessionSpec({ cwd, title, promptText, step1Text, finalText, baseMs, id = randomUUID() }) {
  const events = [
    { type: 'agent-preset/selected', seq: 0, time: baseMs + 1, data: { agentPreset: 'ceo' } },
    { type: 'turn/start', seq: 1, time: baseMs + 2, data: { turn: 1 } },
    {
      type: 'user/message', seq: 2, time: baseMs + 3,
      data: { role: 'user', id: randomUUID(), source: { kind: 'user' }, content: [{ type: 'text', text: promptText }] },
      surfaceOp: 'append',
    },
    { type: 'session/title', seq: 3, time: baseMs + 4, data: { title, messageSeqs: [2], source: { kind: 'fallback' } } },
    { type: 'step/start', seq: 4, time: baseMs + 5, data: { turn: 1, step: 1 } },
    {
      type: 'assistant/message', seq: 5, time: baseMs + 6,
      data: {
        turn: 1, step: 1,
        message: {
          role: 'assistant',
          id: randomUUID(),
          source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' },
          content: [
            { type: 'text', text: step1Text },
            { type: 'tool-call', id: 'call_seed_wait_1', name: 'wait_agent', arguments: '{"timeout_ms":30000}' },
            { type: 'tool-call', id: 'call_seed_msg_1', name: 'send_message', arguments: '{"agent":"vp-eng","message":"Evaluate REQ-001 architecture & delivery plan"}' },
            { type: 'tool-call', id: 'call_seed_spawn_1', name: 'spawn_teammate', arguments: '{"name":"vp-eng","description":"Historical replay card compatibility"}' },
          ],
        },
        stream: [],
      },
      surfaceOp: 'append',
    },
    { type: 'tool/call', seq: 6, time: baseMs + 7, data: { turn: 1, step: 1, callId: 'call_seed_wait_1', name: 'wait_agent', arguments: '{"timeout_ms":30000}' } },
    { type: 'tool/result', seq: 7, time: baseMs + 8, data: { turn: 1, step: 1, message: { role: 'tool', id: randomUUID(), source: { kind: 'tool', callId: 'call_seed_wait_1' }, toolCallId: 'call_seed_wait_1', isError: false, content: [{ type: 'text', text: 'vp-eng ready' }] } }, sourceEventSeqs: [6], surfaceOp: 'append' },
    { type: 'tool/call', seq: 8, time: baseMs + 9, data: { turn: 1, step: 1, callId: 'call_seed_msg_1', name: 'send_message', arguments: '{"agent":"vp-eng","message":"Evaluate REQ-001 architecture & delivery plan"}' } },
    { type: 'tool/result', seq: 9, time: baseMs + 10, data: { turn: 1, step: 1, message: { role: 'tool', id: randomUUID(), source: { kind: 'tool', callId: 'call_seed_msg_1' }, toolCallId: 'call_seed_msg_1', isError: false, content: [{ type: 'text', text: 'message delivered to vp-eng' }] } }, sourceEventSeqs: [8], surfaceOp: 'append' },
    { type: 'tool/call', seq: 10, time: baseMs + 11, data: { turn: 1, step: 1, callId: 'call_seed_spawn_1', name: 'spawn_teammate', arguments: '{"name":"vp-eng","description":"Historical replay card compatibility"}' } },
    { type: 'tool/result', seq: 11, time: baseMs + 12, data: { turn: 1, step: 1, message: { role: 'tool', id: randomUUID(), source: { kind: 'tool', callId: 'call_seed_spawn_1' }, toolCallId: 'call_seed_spawn_1', isError: false, content: [{ type: 'text', text: 'vp-eng joined team' }] } }, sourceEventSeqs: [10], surfaceOp: 'append' },
    { type: 'step/end', seq: 12, time: baseMs + 13, data: { turn: 1, step: 1 } },
    { type: 'step/start', seq: 13, time: baseMs + 14, data: { turn: 1, step: 2 } },
    { type: 'assistant/message', seq: 14, time: baseMs + 15, data: { turn: 1, step: 2, message: { role: 'assistant', id: randomUUID(), source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' }, content: [{ type: 'text', text: finalText }] }, stream: [] }, surfaceOp: 'append' },
    { type: 'step/end', seq: 15, time: baseMs + 16, data: { turn: 1, step: 2 } },
    { type: 'turn/end', seq: 16, time: baseMs + 17, data: { turn: 1, reason: { kind: 'completed' } } },
  ]
  return {
    header: {
      version: 4,
      id,
      createdAt: baseMs,
      cwd,
      isSeeded: false,
      delegationDepth: 0,
      agentPreset: 'ceo',
    },
    events,
  }
}

/**
 * 构造 `--seeded` 满载世界会话集合（复现历史 E2E 逃逸高发形态）：
 * 1. 已中断的 CEO 推进会话（37 小时前）+ 挂接的 CMO 本地子代理（继承 `agentPreset: 'ceo'`，终态 `interrupted`）+ `external` 外部子代理；
 * 2. 未打开的 VP-Eng 单聊冷会话（`agentPreset: 'vp-eng'`）；
 * 3. 非公司 `standard` 会话（验证原生指南页与 `data-company-role` 零泄漏）。
 */
export function buildSeededEscapeWorldSpecs({ cwd, lang = 'zh', nowMs = Date.now() }) {
  const staleMs = nowMs - 37 * 3600_000
  const interruptedCeoId = randomUUID()
  const cmoChildId = randomUUID()
  const extChildId = randomUUID()
  const vpEngId = randomUUID()
  const standardId = randomUUID()

  const titles = {
    interruptedCeo: lang === 'en' ? 'Interrupted MRD Delegation' : '已中断 MRD 委派现场',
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
        data: { turn: 1, step: 1, message: { role: 'assistant', id: randomUUID(), source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' }, content: [{ type: 'text', text: 'Standard assistant ready.' }] }, stream: [] },
        surfaceOp: 'append',
      },
      { type: 'step/end', seq: 6, time: nowMs - 29_993, data: { turn: 1, step: 1 } },
      { type: 'turn/end', seq: 7, time: nowMs - 29_992, data: { turn: 1, reason: { kind: 'completed' } } },
    ],
  }

  return {
    specs: [interruptedCeoSpec, cmoChildSpec, vpEngSpec, standardSpec],
    rootSessionIds: [interruptedCeoId, vpEngId, standardId],
    ids: { interruptedCeoId, cmoChildId, extChildId, vpEngId, standardId },
    titles,
  }
}
