/**
 * 「待办」远端事件观察者（驾驶舱①）：把跨会话的 `user-questions/request` 与 `approval/request`
 * 登记进挂起项登记处，供页签轮询读取。
 *
 * 为什么单开一个模块（2026-10-27 R3-10）：这段逻辑原先内联在 client 入口的 `ctx.inject` 里，
 * 只有真 Web 会话才会执行——907 例 keyless 全绿，待办观察者一行没跑过。抽出纯注册函数后，
 * 可以用假 remote 断言三条真契约：**只登记不接管（永远 `next()` 委托）**、**按发起会话登记**、
 * **`next()` 结算后销账**（无论成功还是抛错）。
 *
 * ⚠ 观察者不是应答者：真应答走官方 ui-user-questions / ui-approval 的 waterfall；这里 `this` =
 * 事件归属 owner ctx，`scopeOf` 解出发起会话（同款 ui-approval 手法）。
 */
import type { Context } from '@deepseek-ai/cordis'
import type { AttentionRegistry } from '../contract/attention-registry.ts'
import { approvalFromPayload, buildApprovalCopy, buildQuestionCopy, questionsFromPayload } from '../../lib/presence/attention.ts'

/** 远端事件面（只用到 $on；handler 的 this = 事件归属 owner）。 */
export interface AttentionRemote {
  readonly $on: (event: string, handler: (this: unknown, request: never, next: () => unknown) => unknown) => () => void
}

/** 会话服务面（只用到 scopeOf）。 */
export interface AttentionSessions {
  readonly scopeOf: (owner: unknown) => string | undefined
}

/** DSH 0.2.2 `uiSession.sessionStatus` 单条状态摘要（结构型，兼容真 PendingApproval / PendingQuestion）。 */
export interface SessionStatusPendingLike {
  readonly kind?: unknown
  readonly key?: unknown
  readonly sessionId?: unknown
  readonly toolName?: unknown
  readonly callId?: unknown
  readonly reason?: unknown
  readonly displayReason?: unknown
  readonly questions?: unknown
  readonly review?: unknown
}

export interface SessionStatusEntryLike {
  readonly running?: boolean | undefined
  readonly pendingInteraction?: SessionStatusPendingLike | undefined
}

export interface SessionStatusObservableLike {
  readonly getSnapshot: () => ReadonlyMap<string, SessionStatusEntryLike>
  readonly subscribe: (listener: () => void) => () => void
}

export interface AttentionObserverDeps {
  readonly remote: AttentionRemote
  readonly sessions: AttentionSessions
  readonly attention: Pick<AttentionRegistry, 'begin'>
}

function resolveDisplayReasonText(displayReason: unknown, resolveText?: (value: unknown) => string): string | undefined {
  if (typeof displayReason !== 'object' || displayReason === null) return undefined
  if (resolveText !== undefined) {
    const resolved = resolveText(displayReason)
    if (typeof resolved === 'string' && resolved.trim() !== '') return resolved.trim()
  }
  const enVal: unknown = Reflect.get(displayReason, 'en')
  if (typeof enVal === 'string' && enVal.trim() !== '') return enVal.trim()
  for (const val of Object.values(displayReason)) {
    if (typeof val === 'string' && val.trim() !== '') return val.trim()
  }
  return undefined
}

function pendingFromStatusInteraction(
  sessionId: string,
  interaction: SessionStatusPendingLike,
  resolveText?: (value: unknown) => string,
): Parameters<AttentionRegistry['begin']>[0] | null {
  // 只读历史回看卡片（PendingQuestion.review !== undefined）绝不是活体待办，禁止制造假待办与假跨盘红点。
  if (Reflect.get(interaction, 'review') !== undefined) return null
  const key = typeof interaction.key === 'string' && interaction.key !== '' ? interaction.key : undefined
  if (interaction.kind === 'approval') {
    const toolName = typeof interaction.toolName === 'string' ? interaction.toolName : undefined
    const rawReason = typeof interaction.reason === 'string' && interaction.reason.trim() !== ''
      ? interaction.reason
      : resolveDisplayReasonText(interaction.displayReason, resolveText)
    const callId = typeof interaction.callId === 'string' && interaction.callId !== '' ? interaction.callId : undefined
    const copy = buildApprovalCopy(toolName, rawReason, interaction.displayReason)
    // 当缺少真实 callId 时，不把客户端局部递增的 synthetic key（`approval:N`）写入 LivePending.id，
    // 以保留 mergeAttention 中按内容预算去重（liveApprovalContentBudget）的能力。
    return {
      kind: 'approval',
      sessionId,
      ...(callId === undefined ? {} : { id: callId, callId }),
      what: copy.what,
      whatToken: copy.whatToken,
      ...(copy.detail === undefined ? {} : { detail: copy.detail }),
      since: Date.now(),
    }
  }
  if (interaction.kind === 'question' || interaction.kind === 'plan-review') {
    const copy = buildQuestionCopy(questionsFromPayload({ questions: interaction.questions }))
    return {
      kind: 'question',
      sessionId,
      ...(key === undefined ? {} : { id: key }),
      what: copy.what,
      ...(copy.whatToken === undefined ? {} : { whatToken: copy.whatToken }),
      ...(copy.detail === undefined ? {} : { detail: copy.detail }),
      since: Date.now(),
    }
  }
  return null
}

/**
 * 订阅 DSH 0.2.2 官方 `uiSession.sessionStatus`（BUG-597）：
 * 内置 `ui-approval` / `ui-user-questions` 先于外部扩展挂载并短路 `remote.$on` 瀑布，
 * 真正的实时挂起审批与问询（含 `plan-review`，排除只读 `review` 回看）由它们统一发布到 `uiSession.sessionStatus`。
 */
export function registerSessionStatusAttentionObserver({
  sessionStatus,
  attention,
  resolveText,
}: {
  readonly sessionStatus: SessionStatusObservableLike
  readonly attention: Pick<AttentionRegistry, 'begin'>
  readonly resolveText?: ((value: unknown) => string) | undefined
}): () => void {
  const active = new Map<string, () => void>()
  let disposed = false

  const sync = (): void => {
    if (disposed) return
    const snapshot = sessionStatus.getSnapshot()
    const nextKeys = new Set<string>()
    for (const [rawSessionId, status] of snapshot.entries()) {
      const interaction = (status as SessionStatusEntryLike | undefined)?.pendingInteraction
      if (interaction == null) continue
      const sessionId = typeof interaction.sessionId === 'string' && interaction.sessionId !== ''
        ? interaction.sessionId
        : rawSessionId
      const interactionKind = typeof interaction.kind === 'string' && interaction.kind !== '' ? interaction.kind : 'unknown'
      const interactionKey = typeof interaction.key === 'string' && interaction.key !== ''
        ? interaction.key
        : `${interactionKind}:${sessionId}`
      const compositeKey = `${sessionId}::${interactionKey}`
      const entry = pendingFromStatusInteraction(sessionId, interaction, resolveText)
      if (entry === null) continue
      nextKeys.add(compositeKey)
      if (active.has(compositeKey)) continue
      active.set(compositeKey, attention.begin(entry))
    }
    for (const [compositeKey, done] of Array.from(active.entries())) {
      if (nextKeys.has(compositeKey)) continue
      active.delete(compositeKey)
      done()
    }
  }

  sync()
  const unsubscribe = sessionStatus.subscribe(sync)
  return () => {
    if (disposed) return
    disposed = true
    unsubscribe()
    for (const done of Array.from(active.values())) done()
    active.clear()
  }
}

function readSessionStatusObservable(uiSession: unknown): SessionStatusObservableLike | undefined {
  if (typeof uiSession !== 'object' || uiSession === null) return undefined
  const candidate: unknown = Reflect.get(uiSession, 'sessionStatus')
  if (typeof candidate !== 'object' || candidate === null) return undefined
  const getSnapshot: unknown = Reflect.get(candidate, 'getSnapshot')
  const subscribe: unknown = Reflect.get(candidate, 'subscribe')
  if (typeof getSnapshot !== 'function' || typeof subscribe !== 'function') return undefined
  return {
    getSnapshot: () => Reflect.apply(getSnapshot, candidate, []) as ReadonlyMap<string, SessionStatusEntryLike>,
    subscribe: (listener: () => void) => Reflect.apply(subscribe, candidate, [listener]) as () => void,
  }
}

/** 注册两个观察者；返回退订函数（client fiber 卸载时释放两个 `$on`）。 */
export function registerAttentionObservers({ remote, sessions, attention }: AttentionObserverDeps): () => void {
  // 问询活体没有平台 id（与审批不同）：登记时合成一个稳定身份（BUG-312）。
  // 否则两条同文问询在 `attentionItemKey` 里撞成同一个 key，React 会复用/丢行。
  let questionSeq = 0
  const offQuestion = remote.$on('user-questions/request', function (this: unknown, request: unknown, next: () => unknown) {
    const sessionId = sessions.scopeOf(this)
    if (sessionId === undefined) return next()
    const copy = buildQuestionCopy(questionsFromPayload(request))
    questionSeq += 1
    const done = attention.begin({
      kind: 'question',
      sessionId,
      id: `question:${String(Date.now())}:${String(questionSeq)}`,
      what: copy.what,
      ...(copy.whatToken === undefined ? {} : { whatToken: copy.whatToken }),
      ...(copy.detail === undefined ? {} : { detail: copy.detail }),
      since: Date.now(),
    })
    return (async () => { try { return await next() } finally { done() } })()
  })
  const offApproval = remote.$on('approval/request', function (this: unknown, request: unknown, next: () => unknown) {
    const sessionId = sessions.scopeOf(this)
    if (sessionId === undefined) return next()
    const approval = approvalFromPayload(request)
    const approvalId = approval?.id
    const approvalCallId = approval?.callId
    const copy = buildApprovalCopy(approval?.toolName, approval?.reason, approval?.displayReason)
    const done = attention.begin({
      kind: 'approval',
      sessionId,
      ...(approvalId === undefined ? {} : { id: approvalId }),
      ...(approvalCallId === undefined ? {} : { callId: approvalCallId }),
      what: copy.what,
      whatToken: copy.whatToken,
      ...(copy.detail === undefined ? {} : { detail: copy.detail }),
      since: Date.now(),
    })
    return (async () => { try { return await next() } finally { done() } })()
  })
  return () => {
    offQuestion()
    offApproval()
  }
}


/**
 * 生产接线：把两个观察者挂到 client context 的 `sessions`/`remote` 注入块。
 * 单独抽出是为了让 spec 能断言“apply 里真的调了同一注册函数”，而不只测纯函数。
 * `scoped.effect` 让两个 `$on` 随注入块/fiber 卸载一起退订（vendor `ui-session` 同款）。
 */
/**
 * 生产接线：协调 `remote.$on` 瀑布退路与 DSH 0.2.2 `uiSession.sessionStatus` 官方实时面。
 * 当两端因 HMR 重载顺序同时触发同一 `(sessionId, kind)` 交互时，由单次安装私有的协调包装去重：
 * `sessionStatus` 权威发布接管并自动销掉同一 `(sessionId, kind)` 上的 `remote.$on` 影子条目，
 * 绝不双登记、绝不虚增跨盘待批计数；且无 `uiSession` 时 `remote.$on` 退路 100% 正常工作。
 */
export function installAttentionObservers(ctx: Pick<Context, 'inject'>, attention: AttentionRegistry): void {
  const remoteEntries = new Map<string, Set<() => void>>()
  const statusCounts = new Map<string, { count: number }>()

  const slotKeyOf = (entry: Parameters<AttentionRegistry['begin']>[0]): string =>
    `${entry.sessionId}::${entry.kind}`

  const remoteAttention: Pick<AttentionRegistry, 'begin'> = {
    begin(entry) {
      const slot = slotKeyOf(entry)
      // 若权威 sessionStatus 已登记该会话同类别活体交互，跳过影子登记避免双计次。
      if (statusCounts.has(slot)) return () => {}
      const release = attention.begin(entry)
      let bucket = remoteEntries.get(slot)
      if (bucket === undefined) {
        bucket = new Set()
        remoteEntries.set(slot, bucket)
      }
      let released = false
      const targetBucket = bucket
      const done = (): void => {
        if (released) return
        released = true
        targetBucket.delete(done)
        if (targetBucket.size === 0) remoteEntries.delete(slot)
        release()
      }
      targetBucket.add(done)
      return done
    },
  }

  const statusAttention: Pick<AttentionRegistry, 'begin'> = {
    begin(entry) {
      const slot = slotKeyOf(entry)
      let counter = statusCounts.get(slot)
      if (counter === undefined) {
        counter = { count: 0 }
        statusCounts.set(slot, counter)
      }
      counter.count += 1
      // 权威 sessionStatus 到达时，立即销掉 remote.$on 先行登记的同会话同类别影子条目，杜绝双登记。
      const shadows = remoteEntries.get(slot)
      if (shadows !== undefined) {
        for (const releaseShadow of Array.from(shadows)) releaseShadow()
      }
      const release = attention.begin(entry)
      return () => {
        counter.count -= 1
        if (counter.count <= 0) statusCounts.delete(slot)
        release()
      }
    },
  }

  ctx.inject(['sessions', 'remote'], (scoped) => {
    scoped.effect(() => registerAttentionObservers({
      remote: scoped.remote as unknown as AttentionRemote,
      sessions: scoped.sessions as unknown as AttentionSessions,
      attention: remoteAttention,
    }))
  })
  // BUG-597：DSH 0.2.2 生产装配中 ui-approval / ui-user-questions 位于瀑布上游并短路 remote.$on，
  // 必须同时订阅官方 uiSession.sessionStatus 才能在真 DSH 实时感知跨会话/跨工作区审批与问询。
  // DSH 0.3.0：sessionStatus 是独立嵌套服务（ui-session-status 行），显式注入等待它挂载。
  ctx.inject(['uiSession', 'uiSession.sessionStatus'], (scoped) => {
    const sessionStatus = readSessionStatusObservable(Reflect.get(scoped, 'uiSession'))
    if (sessionStatus === undefined) return
    const localeSvc: unknown = typeof scoped.get === 'function' ? scoped.get('locale') : undefined
    const resolveTextFn: unknown = typeof localeSvc === 'object' && localeSvc !== null
      ? Reflect.get(localeSvc, 'resolveText')
      : undefined
    const resolveText = typeof resolveTextFn === 'function'
      ? (value: unknown): string => {
        const out: unknown = Reflect.apply(resolveTextFn, localeSvc, [value])
        return typeof out === 'string' ? out : ''
      }
      : undefined
    scoped.effect(() => registerSessionStatusAttentionObserver({
      sessionStatus,
      attention: statusAttention,
      resolveText,
    }))
  })
}
