// 基于 DSH 原生 `JsonlSessionPersistence` 的确定性会话种盘驱动（tools/drivers/）。
//
// 为什么存在：此前 `ui-scene.entry.ts` 手算目录 bucket 编码并手拼裸 `zstdCompressSync` 帧，
// 一旦上游容器格式或投影演进就静默漂移；现在改走真 `Context` + `@deepseek-ai/dsh-session-persistence-jsonl`
// 写入真实 v4 持久化日志（支持父/子会话、已中断终态、`subagent/catalog` v3 与 `standard` 会话），
// 让免 LLM Key 的真浏览器场景可直接冷读真实 `session/list` 与 `byId[id].projectionValues`。
import { randomUUID } from 'node:crypto'
import type { VendorCordisModule } from './vendor-sdk-client.d.ts'

/**
 * vendor 构建产物一律走**动态 ESM import**，不用 `createRequire`（BUG-630）。
 *
 * 根 `tsconfig.json` extends 上游 base，`paths` 把 `@deepseek-ai/*` 指到 `vendor/dsh/packages/<pkg>/src/`；
 * tsx 尊重该映射。`createRequire` 载入的 `lib/index.js`（CJS）内部再 `require('@deepseek-ai/dsh-util-time')`
 * 时被换成上游 **TS 源**并按 CJS 编译，`rrule` 的 default 互操作在无 esModuleInterop 的 CJS 输出下取到
 * `undefined`，整个入口模块在导入期抛 `TypeError: Cannot destructure property 'Weekday' ...`
 * ⇒ `ui-scene` 全档不可用。ESM `import()` 走另一条加载链（`vendor/dsh/package.json` 是 `"type": "module"`），
 * 实测正常。
 */
interface VendorSeedModules {
  readonly Context: VendorCordisModule['Context']
  readonly jsonlPersistence: unknown
}

let vendorModules: Promise<VendorSeedModules> | undefined

/** 载入 vendor 的 Cordis `Context` 与 jsonl 持久化实现（进程内缓存，失败不缓存）。 */
function loadVendorModules(): Promise<VendorSeedModules> {
  vendorModules ??= (async () => {
    const cordisUrl = new URL('../../vendor/dsh/vendor/cordis/lib/index.js', import.meta.url).href
    const persistenceUrl = new URL(
      '../../vendor/dsh/packages/session/session-persistence-jsonl/lib/index.js',
      import.meta.url,
    ).href
    const cordis = await import(cordisUrl) as VendorCordisModule
    const jsonlPersistence: unknown = await import(persistenceUrl)
    return { Context: cordis.Context, jsonlPersistence }
  })().catch((error: unknown) => {
    vendorModules = undefined
    throw error
  })
  return vendorModules
}

export interface SeedSessionSpec {
  readonly header: Record<string, unknown> & { readonly id: string }
  readonly events: readonly Record<string, unknown>[]
}

export interface CeoDemoSessionOptions {
  readonly cwd: string
  readonly title: string
  readonly promptText: string
  readonly step1Text: string
  readonly finalText: string
  readonly baseMs: number
  readonly id?: string
}

export interface DeliveredThenBlockedOptions {
  readonly cwd: string
  readonly lang?: string
  readonly nowMs?: number
  readonly deliverablePath?: string
}

export interface DeliveredThenBlockedResult {
  readonly specs: readonly SeedSessionSpec[]
  readonly rootSessionId: string
  readonly ids: {
    readonly deliveredBlockedId: string
    readonly vpEngChildId: string
    readonly oneShotChildId: string
    readonly grandchildId: string
  }
  readonly title: string
}

export interface SeededEscapeWorldOptions {
  readonly cwd: string
  readonly lang?: string
  readonly nowMs?: number
}

export interface SeededEscapeWorldResult {
  readonly specs: readonly SeedSessionSpec[]
  readonly rootSessionIds: readonly string[]
  readonly ids: {
    readonly interruptedCeoId: string
    readonly cmoChildId: string
    readonly extChildId: string
    readonly forkId: string
    readonly deliveredBlockedId: string
    readonly deliveredVpEngChildId: string
    readonly deliveredOneShotChildId: string
    readonly deliveredGrandchildId: string
    readonly vpEngId: string
    readonly standardId: string
  }
  readonly titles: {
    readonly interruptedCeo: string
    readonly ordinaryFork: string
    readonly deliveredBlocked: string
    readonly vpEng: string
    readonly standard: string
  }
}

/** 通过真实 `@deepseek-ai/dsh-session-persistence-jsonl` 将一组会话规格落盘。 */
export async function persistSeedSessions(sessionsRoot: string, specs: readonly SeedSessionSpec[]): Promise<string[]> {
  const { Context, jsonlPersistence } = await loadVendorModules()
  const ctx = new Context()
  const ids: string[] = []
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
      ids.push(spec.header.id)
    }
    return ids
  } finally {
    await ctx.fiber.dispose()
  }
}

function makeSessionHeader({
  id,
  createdAt,
  cwd,
  parentSession,
  origin,
  delegationDepth = 0,
  agentPreset,
}: {
  readonly id: string
  readonly createdAt: number
  readonly cwd: string
  readonly parentSession?: string
  /** 仅**真子代理**填 `'subagent'`；普通 fork 留空（见函数体注释）。 */
  readonly origin?: 'subagent'
  readonly delegationDepth?: number
  readonly agentPreset: string
}): Record<string, unknown> & { readonly id: string } {
  return {
    version: 4,
    id,
    createdAt,
    cwd,
    isSeeded: false,
    ...(parentSession === undefined ? {} : { parentSession }),
    // BUG-635：**真子代理**必须写 `origin: 'subagent'`。上游
    // `session-controller/history.ts::validateAddress` 对 subagent 地址先判
    // `header.origin !== 'subagent' || header.parentSession !== address.parentSessionId`
    // ⇒ 缺 origin 时每一次历史读取都抛 `subagent/unauthorized`（实测：种盘世界里三条子代理会话
    // 在主视图/右栏/待办扫描全部永久读不到）。真实子代理由 `subagent/src/child-agent.ts:150` 写同一标记。
    // ⚠ 普通 fork 也带 `parentSession`，但它**不是**子代理（`BUG-621`）——fork 绝不能写 origin，
    // 否则宿主按 subagent routing 接管，连 `session/rename` 都会拒（实测原话：
    // `session "…" is owned by subagent routing`）。故用显式参数，不做 `parentSession` 自动推导。
    ...(origin === undefined ? {} : { origin }),
    delegationDepth,
    agentPreset,
  }
}

/**
 * 给**真子代理**子会话补一条 `subagent/descriptor`（BUG-635）。
 *
 * 为什么必须在子会话自己的日志里：`subagent` 投影（`vendor/dsh/packages/subagent/subagent/src/projection.ts`）
 * 只 fold 子会话自己的 `subagent/descriptor` 事件；缺它 ⇒ 投影视图为 `null` ⇒ 历史地址校验
 * `history.ts::validateAddress` 判 `identity === null` 并抛 `subagent/catalog-diagnostic`
 * （`subagent descriptor is corrupt`）。父会话的 `subagent/catalog` 只是父侧的目录记录，不能替代。
 * @param spec - 子会话规格（header 已带 `parentSession` + `origin: 'subagent'`）。
 * @param descriptor - 真实运行期写进子会话的模式/提供方/标签。
 * @returns 追加了描述符事件的新规格。
 */
function withSubagentDescriptor(
  spec: SeedSessionSpec,
  descriptor: { readonly mode: 'one-shot' | 'continuable'; readonly provider: string; readonly label: string },
): SeedSessionSpec {
  const lastSeq = spec.events.reduce((max, event) => Math.max(max, Number(event['seq']) || 0), -1)
  const lastTime = spec.events.reduce((max, event) => Math.max(max, Number(event['time']) || 0), 0)
  return {
    header: spec.header,
    events: [
      ...spec.events,
      {
        type: 'subagent/descriptor',
        seq: lastSeq + 1,
        time: lastTime + 1,
        data: { version: 3, mode: descriptor.mode, provider: descriptor.provider, label: descriptor.label },
      },
    ],
  }
}

function makeUserMessageEvent({ seq, time, text }: { readonly seq: number; readonly time: number; readonly text: string }) {
  return {
    type: 'user/message',
    seq,
    time,
    data: { role: 'user', id: randomUUID(), source: { kind: 'user' }, content: [{ type: 'text', text }] },
    surfaceOp: 'append',
  }
}

function makeAssistantMessageEvent({
  seq,
  time,
  turn,
  step,
  content,
}: {
  readonly seq: number
  readonly time: number
  readonly turn: number
  readonly step: number
  readonly content: readonly Record<string, unknown>[]
}) {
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

function makeToolResultEvent({
  seq,
  time,
  turn,
  step,
  callId,
  text,
  isError = false,
  sourceEventSeq,
}: {
  readonly seq: number
  readonly time: number
  readonly turn: number
  readonly step: number
  readonly callId: string
  readonly text: string
  readonly isError?: boolean
  readonly sourceEventSeq: number
}) {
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

/** Turn 1 前缀事件（角色 selected + turn/start + user/message + session/title + step/start + 首条 assistant）。 */
function makeTurn1OpeningEvents({
  baseMs,
  title,
  promptText,
  assistantContent,
}: {
  readonly baseMs: number
  readonly title: string
  readonly promptText: string
  readonly assistantContent: readonly Record<string, unknown>[]
}) {
  return [
    { type: 'agent-preset/selected', seq: 0, time: baseMs + 1, data: { agentPreset: 'ceo' } },
    { type: 'turn/start', seq: 1, time: baseMs + 2, data: { turn: 1 } },
    makeUserMessageEvent({ seq: 2, time: baseMs + 3, text: promptText }),
    { type: 'session/title', seq: 3, time: baseMs + 4, data: { title, messageSeqs: [2], source: { kind: 'fallback' } } },
    { type: 'step/start', seq: 4, time: baseMs + 5, data: { turn: 1, step: 1 } },
    makeAssistantMessageEvent({ seq: 5, time: baseMs + 6, turn: 1, step: 1, content: assistantContent }),
  ]
}

/** 构造一条标准单轮 CEO 示范会话规格（供 `--audit-layout` / `--slash-check` / `--seeded` 共用）。 */
export function buildCeoDemoSessionSpec({
  cwd,
  title,
  promptText,
  step1Text,
  finalText,
  baseMs,
  id = randomUUID(),
}: CeoDemoSessionOptions): SeedSessionSpec {
  const msgArgs = '{"agent":"vp-eng","message":"Evaluate REQ-001 architecture & delivery plan"}'
  const spawnArgs = '{"name":"vp-eng","description":"Historical replay card compatibility"}'
  const events: Record<string, unknown>[] = [
    ...makeTurn1OpeningEvents({
      baseMs,
      title,
      promptText,
      assistantContent: [
        { type: 'text', text: step1Text },
        { type: 'tool-call', id: 'call_seed_wait_1', name: 'wait_agent', arguments: '{"timeout_ms":30000}' },
        { type: 'tool-call', id: 'call_seed_msg_1', name: 'send_message', arguments: msgArgs },
        { type: 'tool-call', id: 'call_seed_spawn_1', name: 'spawn_teammate', arguments: spawnArgs },
      ],
    }),
    {
      type: 'tool/call',
      seq: 6,
      time: baseMs + 7,
      data: { turn: 1, step: 1, callId: 'call_seed_wait_1', name: 'wait_agent', arguments: '{"timeout_ms":30000}' },
    },
    makeToolResultEvent({ seq: 7, time: baseMs + 8, turn: 1, step: 1, callId: 'call_seed_wait_1', text: 'vp-eng ready', sourceEventSeq: 6 }),
    { type: 'tool/call', seq: 8, time: baseMs + 9, data: { turn: 1, step: 1, callId: 'call_seed_msg_1', name: 'send_message', arguments: msgArgs } },
    makeToolResultEvent({
      seq: 9,
      time: baseMs + 10,
      turn: 1,
      step: 1,
      callId: 'call_seed_msg_1',
      text: 'message delivered to vp-eng',
      sourceEventSeq: 8,
    }),
    {
      type: 'tool/call',
      seq: 10,
      time: baseMs + 11,
      data: { turn: 1, step: 1, callId: 'call_seed_spawn_1', name: 'spawn_teammate', arguments: spawnArgs },
    },
    makeToolResultEvent({
      seq: 11,
      time: baseMs + 12,
      turn: 1,
      step: 1,
      callId: 'call_seed_spawn_1',
      text: 'vp-eng joined team',
      sourceEventSeq: 10,
    }),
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
}: DeliveredThenBlockedOptions): DeliveredThenBlockedResult {
  const deliveredBlockedId = randomUUID()
  const vpEngChildId = randomUUID()
  const oneShotChildId = randomUUID()
  const grandchildId = randomUUID()
  const baseMs = nowMs - 120_000
  const title = lang === 'en' ? 'Delivered Brief Then Blocked' : '已交付后追问遇阻现场'

  const rootSpec: SeedSessionSpec = {
    header: makeSessionHeader({ id: deliveredBlockedId, createdAt: baseMs, cwd, agentPreset: 'ceo' }),
    events: [
      // Turn 1: substantive delegation + deliverables/presented -> stage === 'delivered' & compact TurnTail (BUG-599)
      ...makeTurn1OpeningEvents({
        baseMs,
        title,
        promptText: lang === 'en' ? 'Ship reconciliation brief and finalize.' : '请交付对账简报并收口。',
        assistantContent: [
          { type: 'text', text: lang === 'en' ? 'Coordinating VP-Eng to publish the brief.' : '正在协同研发副总裁交付对账简报。' },
          { type: 'tool-call', id: 'call_deliv_vp_1', name: 'vp_eng', arguments: '{"task":"Publish brief"}' },
        ],
      }),
      {
        type: 'tool/call',
        seq: 6,
        time: baseMs + 7,
        data: { turn: 1, step: 1, callId: 'call_deliv_vp_1', name: 'vp_eng', arguments: '{"task":"Publish brief"}' },
      },
      makeToolResultEvent({
        seq: 7,
        time: baseMs + 8,
        turn: 1,
        step: 1,
        callId: 'call_deliv_vp_1',
        text: 'VP-Eng brief published.',
        sourceEventSeq: 6,
      }),
      {
        type: 'deliverables/presented',
        seq: 8,
        time: baseMs + 9,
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
      {
        type: 'tool/call',
        seq: 15,
        time: baseMs + 16,
        data: { turn: 2, step: 1, callId: 'call_followup_vp_1', name: 'vp_eng', arguments: '{"task":"Follow-up audit"}' },
      },
      {
        type: 'subagent/catalog',
        seq: 16,
        time: baseMs + 17,
        data: { version: 3, childId: vpEngChildId, childCreatedAt: baseMs + 17, mode: 'continuable', label: 'VP-Eng Follow-up Audit', name: 'vp-eng' },
      },
      {
        type: 'subagent/catalog',
        seq: 17,
        time: baseMs + 18,
        data: { version: 1, childId: oneShotChildId, childCreatedAt: baseMs + 18, mode: 'one-shot', label: 'One-shot Market Audit' },
      },
      makeToolResultEvent({
        seq: 18,
        time: baseMs + 19,
        turn: 2,
        step: 1,
        callId: 'call_followup_vp_1',
        text: 'started subagent vp-eng',
        sourceEventSeq: 15,
      }),
      { type: 'step/end', seq: 19, time: baseMs + 20, data: { turn: 2, step: 1 } },
      { type: 'turn/end', seq: 20, time: baseMs + 21, data: { turn: 2, reason: { kind: 'interrupted' } } },
    ],
  }

  const vpEngChildSpec: SeedSessionSpec = withSubagentDescriptor({
    header: makeSessionHeader({
      id: vpEngChildId,
      createdAt: baseMs + 17,
      cwd,
      parentSession: deliveredBlockedId,
      origin: 'subagent',
      delegationDepth: 1,
      agentPreset: 'vp-eng',
    }),
    events: [
      { type: 'agent-preset/selected', seq: 0, time: baseMs + 18, data: { agentPreset: 'vp-eng' } },
      { type: 'turn/start', seq: 1, time: baseMs + 19, data: { turn: 1 } },
      makeUserMessageEvent({ seq: 2, time: baseMs + 20, text: 'Run follow-up security check.' }),
      {
        type: 'subagent/catalog',
        seq: 3,
        time: baseMs + 21,
        data: { version: 1, childId: grandchildId, childCreatedAt: baseMs + 21, mode: 'one-shot', label: 'Depth-2 Worker' },
      },
      { type: 'turn/end', seq: 4, time: baseMs + 22, data: { turn: 1, reason: { kind: 'interrupted' } } },
    ],
  },    { mode: 'continuable', provider: 'vp-eng', label: 'VP-Eng Follow-up Audit' },
  )

  const oneShotChildSpec: SeedSessionSpec = withSubagentDescriptor({
    header: makeSessionHeader({
      id: oneShotChildId,
      createdAt: baseMs + 18,
      cwd,
      parentSession: deliveredBlockedId,
      origin: 'subagent',
      delegationDepth: 1,
      agentPreset: 'ceo',
    }),
    events: [
      { type: 'turn/start', seq: 0, time: baseMs + 19, data: { turn: 1 } },
      makeUserMessageEvent({ seq: 1, time: baseMs + 20, text: 'Run one-shot market audit.' }),
      { type: 'turn/end', seq: 2, time: baseMs + 21, data: { turn: 1, reason: { kind: 'completed' } } },
    ],
  },    { mode: 'one-shot', provider: 'ceo', label: 'One-shot Market Audit' },
  )

  const grandchildSpec: SeedSessionSpec = withSubagentDescriptor({
    header: makeSessionHeader({
      id: grandchildId,
      createdAt: baseMs + 21,
      cwd,
      parentSession: vpEngChildId,
      origin: 'subagent',
      delegationDepth: 2,
      agentPreset: 'ceo',
    }),
    events: [
      { type: 'turn/start', seq: 0, time: baseMs + 22, data: { turn: 1 } },
      makeUserMessageEvent({ seq: 1, time: baseMs + 23, text: 'Verify depth-2 delegation chain.' }),
      { type: 'turn/end', seq: 2, time: baseMs + 24, data: { turn: 1, reason: { kind: 'completed' } } },
    ],
  },    { mode: 'one-shot', provider: 'vp-eng', label: 'Depth-2 Worker' },
  )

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
export function buildSeededEscapeWorldSpecs({
  cwd,
  lang = 'zh',
  nowMs = Date.now(),
}: SeededEscapeWorldOptions): SeededEscapeWorldResult {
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

  const interruptedCeoSpec: SeedSessionSpec = {
    header: makeSessionHeader({ id: interruptedCeoId, createdAt: staleMs, cwd, delegationDepth: 0, agentPreset: 'ceo' }),
    events: [
      { type: 'agent-preset/selected', seq: 0, time: staleMs + 1, data: { agentPreset: 'ceo' } },
      { type: 'turn/start', seq: 1, time: staleMs + 2, data: { turn: 1 } },
      makeUserMessageEvent({
        seq: 2,
        time: staleMs + 3,
        text: lang === 'en' ? 'Delegate MRD draft to CMO and external reviewer.' : '请委派 CMO 起草 MRD 并请外部顾问同步复核。',
      }),
      { type: 'session/title', seq: 3, time: staleMs + 4, data: { title: titles.interruptedCeo, messageSeqs: [2], source: { kind: 'fallback' } } },
      { type: 'step/start', seq: 4, time: staleMs + 5, data: { turn: 1, step: 1 } },
      makeAssistantMessageEvent({
        seq: 5,
        time: staleMs + 6,
        turn: 1,
        step: 1,
        content: [
          { type: 'text', text: lang === 'en' ? 'Spawning CMO subagent.' : '已委派市场副总裁起草 MRD。' },
          { type: 'tool-call', id: 'call_cmo_1', name: 'vp_cmo', arguments: '{"task":"Draft MRD"}' },
        ],
      }),
      { type: 'tool/call', seq: 6, time: staleMs + 7, data: { turn: 1, step: 1, callId: 'call_cmo_1', name: 'vp_cmo', arguments: '{"task":"Draft MRD"}' } },
      {
        type: 'subagent/catalog',
        seq: 7,
        time: staleMs + 8,
        data: { version: 3, childId: cmoChildId, childCreatedAt: staleMs + 8, mode: 'continuable', label: 'CMO MRD Draft', name: 'vp-cmo' },
      },
      {
        type: 'subagent/catalog',
        seq: 8,
        time: staleMs + 9,
        data: {
          version: 3,
          childId: extChildId,
          childCreatedAt: staleMs + 9,
          mode: 'external',
          label: 'External Bench Reviewer',
          name: 'ext-bench',
        },
      },
      makeToolResultEvent({
        seq: 9,
        time: staleMs + 10,
        turn: 1,
        step: 1,
        callId: 'call_cmo_1',
        isError: true,
        text: 'Interrupted before subagent returned',
        sourceEventSeq: 6,
      }),
      { type: 'step/end', seq: 10, time: staleMs + 11, data: { turn: 1, step: 1 } },
      { type: 'turn/end', seq: 11, time: staleMs + 12, data: { turn: 1, reason: { kind: 'interrupted' } } },
    ],
  }

  const cmoChildSpec: SeedSessionSpec = withSubagentDescriptor({
    header: makeSessionHeader({
      id: cmoChildId,
      createdAt: staleMs + 8,
      cwd,
      parentSession: interruptedCeoId,
      origin: 'subagent',
      delegationDepth: 1,
      agentPreset: 'ceo',
    }),
    events: [
      { type: 'turn/start', seq: 0, time: staleMs + 9, data: { turn: 1 } },
      makeUserMessageEvent({ seq: 1, time: staleMs + 10, text: 'Draft MRD for seeded escape test.' }),
      { type: 'turn/end', seq: 2, time: staleMs + 11, data: { turn: 1, reason: { kind: 'interrupted' } } },
    ],
  },    { mode: 'continuable', provider: 'vp-cmo', label: 'CMO MRD Draft' },
  )

  const vpEngSpec: SeedSessionSpec = {
    header: makeSessionHeader({ id: vpEngId, createdAt: nowMs - 60_000, cwd, delegationDepth: 0, agentPreset: 'vp-eng' }),
    events: [
      { type: 'agent-preset/selected', seq: 0, time: nowMs - 59_999, data: { agentPreset: 'vp-eng' } },
      { type: 'turn/start', seq: 1, time: nowMs - 59_998, data: { turn: 1 } },
      makeUserMessageEvent({
        seq: 2,
        time: nowMs - 59_997,
        text: lang === 'en' ? 'Check service capacity.' : '核对服务容量边界。',
      }),
      { type: 'session/title', seq: 3, time: nowMs - 59_996, data: { title: titles.vpEng, messageSeqs: [2], source: { kind: 'fallback' } } },
      { type: 'step/start', seq: 4, time: nowMs - 59_995, data: { turn: 1, step: 1 } },
      makeAssistantMessageEvent({
        seq: 5,
        time: nowMs - 59_994,
        turn: 1,
        step: 1,
        content: [{ type: 'text', text: 'Capacity verified.' }],
      }),
      { type: 'step/end', seq: 6, time: nowMs - 59_993, data: { turn: 1, step: 1 } },
      { type: 'turn/end', seq: 7, time: nowMs - 59_992, data: { turn: 1, reason: { kind: 'completed' } } },
    ],
  }

  const forkId = randomUUID()
  const ordinaryForkSpec: SeedSessionSpec = {
    header: makeSessionHeader({
      id: forkId,
      createdAt: nowMs - 90_000,
      cwd,
      parentSession: interruptedCeoId,
      delegationDepth: 0,
      agentPreset: 'ceo',
    }),
    events: [
      { type: 'agent-preset/selected', seq: 0, time: nowMs - 89_999, data: { agentPreset: 'ceo' } },
      { type: 'turn/start', seq: 1, time: nowMs - 89_998, data: { turn: 1 } },
      makeUserMessageEvent({ seq: 2, time: nowMs - 89_997, text: 'Continue strategic comparison in forked thread.' }),
      { type: 'session/title', seq: 3, time: nowMs - 89_996, data: { title: titles.ordinaryFork, messageSeqs: [2], source: { kind: 'fallback' } } },
      { type: 'step/start', seq: 4, time: nowMs - 89_995, data: { turn: 1, step: 1 } },
      makeAssistantMessageEvent({
        seq: 5,
        time: nowMs - 89_994,
        turn: 1,
        step: 1,
        content: [{ type: 'text', text: 'Ordinary fork response ready.' }],
      }),
      { type: 'step/end', seq: 6, time: nowMs - 89_993, data: { turn: 1, step: 1 } },
      { type: 'turn/end', seq: 7, time: nowMs - 89_992, data: { turn: 1, reason: { kind: 'completed' } } },
    ],
  }

  const standardSpec: SeedSessionSpec = {
    header: makeSessionHeader({ id: standardId, createdAt: nowMs - 30_000, cwd, delegationDepth: 0, agentPreset: 'standard' }),
    events: [
      { type: 'agent-preset/selected', seq: 0, time: nowMs - 29_999, data: { agentPreset: 'standard' } },
      { type: 'turn/start', seq: 1, time: nowMs - 29_998, data: { turn: 1 } },
      makeUserMessageEvent({ seq: 2, time: nowMs - 29_997, text: 'Hello standard mode.' }),
      { type: 'session/title', seq: 3, time: nowMs - 29_996, data: { title: titles.standard, messageSeqs: [2], source: { kind: 'fallback' } } },
      { type: 'step/start', seq: 4, time: nowMs - 29_995, data: { turn: 1, step: 1 } },
      makeAssistantMessageEvent({
        seq: 5,
        time: nowMs - 29_994,
        turn: 1,
        step: 1,
        content: [
          { type: 'text', text: 'Checking worker status in standard session.' },
          { type: 'tool-call', id: 'call_std_send_1', name: 'send_message', arguments: '{"agent":"lead","message":"Status check"}' },
          { type: 'tool-call', id: 'call_std_wait_1', name: 'wait_agent', arguments: '{"timeout_ms":5000}' },
        ],
      }),
      {
        type: 'tool/call',
        seq: 6,
        time: nowMs - 29_993,
        data: { turn: 1, step: 1, callId: 'call_std_send_1', name: 'send_message', arguments: '{"agent":"lead","message":"Status check"}' },
      },
      makeToolResultEvent({
        seq: 7,
        time: nowMs - 29_992,
        turn: 1,
        step: 1,
        callId: 'call_std_send_1',
        text: '{"status":"accepted"}',
        sourceEventSeq: 6,
      }),
      {
        type: 'tool/call',
        seq: 8,
        time: nowMs - 29_991,
        data: { turn: 1, step: 1, callId: 'call_std_wait_1', name: 'wait_agent', arguments: '{"timeout_ms":5000}' },
      },
      makeToolResultEvent({
        seq: 9,
        time: nowMs - 29_990,
        turn: 1,
        step: 1,
        callId: 'call_std_wait_1',
        text: '{"timedOut":true}',
        sourceEventSeq: 8,
      }),
      { type: 'step/end', seq: 10, time: nowMs - 29_989, data: { turn: 1, step: 1 } },
      { type: 'step/start', seq: 11, time: nowMs - 29_988, data: { turn: 1, step: 2 } },
      makeAssistantMessageEvent({
        seq: 12,
        time: nowMs - 29_987,
        turn: 1,
        step: 2,
        content: [{ type: 'text', text: 'Standard assistant ready.' }],
      }),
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
