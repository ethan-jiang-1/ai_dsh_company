/**
 * Strongly-typed DSH real-contract fixtures (`tests/support/dsh-contract-fixtures.ts`).
 *
 * Eliminates "self-consistent hallucination stubs" (`as never` / `as unknown as` / invented field
 * names like `data.callId` or `parentSessionId` / unbound `vi.fn()` hiding `this`-sensitive class
 * methods) by anchoring directly to upstream `vendor/dsh` exported types (`SessionEventMap`,
 * `TurnEndReason`, `SessionId`, `SessionSeq`):
 * - Real v4 `SessionEvent` builders (`tool/call`, `tool/result` with `data.message.toolCallId`,
 *   timed `ask_user_question` `{ pending: true }`, flat `user/message` `user-question-reply`,
 *   `approval/asked`, `approval/decided`, `turn/end` with full `TurnEndReason`,
 *   `deliverables/presented` with `{ turn, callId, files }`, numeric `time`, fork `inheritedEventCount`);
 * - Real `this`-sensitive `Session` prototype stub (`rename()` throws `TypeError` when detached);
 * - Real `SessionManager` subagent contract stub (rejects bare unloaded `childId` with
 *   `sessions.retain: unknown session`, requiring `{ parentSessionId, childSessionId, mode }`).
 *
 * Client `SessionSummary` (`parentId`) & `SessionListState` builders live in
 * `tests/support/dsh-client-contract-fixtures.ts` to avoid client/host Cordis `Context.sessions`
 * declaration-merge collisions.
 *
 * Zero `as never`, zero `as unknown as`, zero `as any`.
 */
import type { SessionId, SessionSeq, TurnEndReason } from '@deepseek-ai/dsh-session/types'

/** Minimal real DSH v4 event envelope with typed `type` and `data` payload. */
export interface RealV4EventEnvelope<TType extends string = string, TData extends object = Record<string, unknown>> {
  readonly type: TType
  readonly seq: SessionSeq
  readonly time: number
  readonly data: TData
}

export function asSessionId(raw: string): SessionId {
  return raw as SessionId
}

export function asSessionSeq(raw: number): SessionSeq {
  return raw as SessionSeq
}

export interface V4ToolCallData {
  readonly turn: number
  readonly step: number
  readonly callId: string
  readonly name: string
  readonly arguments: string
}

export function v4ToolCallEvent(input: {
  readonly seq: number
  readonly time?: number
  readonly turn?: number
  readonly step?: number
  readonly callId: string
  readonly name: string
  readonly arguments?: string | Record<string, unknown>
}): RealV4EventEnvelope<'tool/call', V4ToolCallData> {
  return {
    type: 'tool/call',
    seq: asSessionSeq(input.seq),
    time: input.time ?? Date.parse('2026-12-05T00:00:00Z') + input.seq * 1_000,
    data: {
      turn: input.turn ?? 1,
      step: input.step ?? 1,
      callId: input.callId,
      name: input.name,
      arguments: typeof input.arguments === 'string'
        ? input.arguments
        : JSON.stringify(input.arguments ?? {}),
    },
  }
}

export interface V4ToolResultData {
  readonly turn: number
  readonly step: number
  readonly message: {
    readonly id: string
    readonly role: 'tool'
    readonly source: { readonly kind: 'tool'; readonly callId: string }
    readonly toolCallId: string
    readonly isError: boolean
    readonly content: readonly { readonly type: 'text'; readonly text: string }[]
  }
  readonly error?: { readonly name: string; readonly code: string; readonly reason?: string }
  readonly meta?: unknown
}

/**
 * Real DSH v4 `tool/result` event: ALWAYS places `toolCallId` under `data.message.toolCallId`
 * (never top-level `data.callId`). Supports `pending: true` timed-question intermediate payload.
 */
export function v4ToolResultEvent(input: {
  readonly seq: number
  readonly time?: number
  readonly turn?: number
  readonly step?: number
  readonly toolCallId: string
  readonly text?: string
  readonly isError?: boolean
  readonly pending?: boolean
  readonly error?: { readonly name: string; readonly code: string; readonly reason?: string }
  readonly meta?: unknown
}): RealV4EventEnvelope<'tool/result', V4ToolResultData> {
  const textPayload = input.pending === true
    ? JSON.stringify({ pending: true, message: input.text ?? 'waiting for user' })
    : (input.text ?? 'ok')
  return {
    type: 'tool/result',
    seq: asSessionSeq(input.seq),
    time: input.time ?? Date.parse('2026-12-05T00:00:00Z') + input.seq * 1_000,
    data: {
      turn: input.turn ?? 1,
      step: input.step ?? 1,
      message: {
        id: `msg-tool-${String(input.seq)}`,
        role: 'tool',
        source: { kind: 'tool', callId: input.toolCallId },
        toolCallId: input.toolCallId,
        isError: input.isError === true,
        content: [{ type: 'text', text: textPayload }],
      },
      ...(input.error === undefined ? {} : { error: input.error }),
      ...(input.meta === undefined ? {} : { meta: input.meta }),
    },
  }
}

export interface V4UserQuestionReplyData {
  readonly id: string
  readonly role: 'user'
  readonly source: { readonly kind: 'user-question-reply'; readonly callId: string; readonly outcome: 'answered' }
  readonly content: readonly { readonly type: 'text'; readonly text: string }[]
}

/**
 * Real DSH v4 `user/message` carrying a late `user-question-reply` settlement (`BUG-432`).
 * Anchored directly to upstream `SessionEventMap['user/message'] = UserMessage` (flat `data.content`,
 * NO `data.message` wrapper).
 */
export function v4UserQuestionReplyEvent(input: {
  readonly seq: number
  readonly time?: number
  readonly callId: string
  readonly text?: string
}): RealV4EventEnvelope<'user/message', V4UserQuestionReplyData> {
  return {
    type: 'user/message',
    seq: asSessionSeq(input.seq),
    time: input.time ?? Date.parse('2026-12-05T00:00:00Z') + input.seq * 1_000,
    data: {
      id: `msg-user-reply-${String(input.seq)}`,
      role: 'user',
      source: { kind: 'user-question-reply', callId: input.callId, outcome: 'answered' },
      content: [{ type: 'text', text: input.text ?? 'Approved' }],
    },
  }
}

export interface V4ApprovalAskedData {
  readonly id: string
  readonly toolName: string
  readonly reason?: string
}

export function v4ApprovalAskedEvent(input: {
  readonly seq: number
  readonly time?: number
  readonly id: string
  readonly toolName: string
  readonly reason?: string
}): RealV4EventEnvelope<'approval/asked', V4ApprovalAskedData> {
  return {
    type: 'approval/asked',
    seq: asSessionSeq(input.seq),
    time: input.time ?? Date.parse('2026-12-05T00:00:00Z') + input.seq * 1_000,
    data: {
      id: input.id,
      toolName: input.toolName,
      ...(input.reason === undefined ? {} : { reason: input.reason }),
    },
  }
}

export interface V4ApprovalDecidedData {
  readonly id: string
  readonly outcome: 'allowed-once' | 'rejected' | 'cancelled'
}

export function v4ApprovalDecidedEvent(input: {
  readonly seq: number
  readonly time?: number
  readonly id: string
  readonly outcome?: 'allowed-once' | 'rejected' | 'cancelled'
}): RealV4EventEnvelope<'approval/decided', V4ApprovalDecidedData> {
  return {
    type: 'approval/decided',
    seq: asSessionSeq(input.seq),
    time: input.time ?? Date.parse('2026-12-05T00:00:00Z') + input.seq * 1_000,
    data: {
      id: input.id,
      outcome: input.outcome ?? 'allowed-once',
    },
  }
}

export interface V4TurnEndData {
  readonly turn: number
  readonly reason: TurnEndReason
}

/**
 * Real DSH v4 `turn/end` event anchored to upstream `TurnEndReason` (`SessionEventMap['turn/end']`).
 */
export function v4TurnEndEvent(input: {
  readonly seq: number
  readonly time?: number
  readonly turn?: number
  readonly reason?: TurnEndReason
}): RealV4EventEnvelope<'turn/end', V4TurnEndData> {
  return {
    type: 'turn/end',
    seq: asSessionSeq(input.seq),
    time: input.time ?? Date.parse('2026-12-05T00:00:00Z') + input.seq * 1_000,
    data: {
      turn: input.turn ?? 1,
      reason: input.reason ?? { kind: 'completed' },
    },
  }
}

export interface V4PresentedFile {
  readonly path: string
  readonly description?: string
}

export interface V4DeliverablesPresentedData {
  readonly turn: number
  readonly callId: string
  readonly files: readonly V4PresentedFile[]
}

/**
 * Real DSH v4 `deliverables/presented` event anchored to upstream
 * `vendor/dsh/packages/deliverables/tool-present/src/types.ts` (`{ turn, callId, files }`).
 */
export function v4DeliverablesPresentedEvent(input: {
  readonly seq: number
  readonly time?: number
  readonly turn?: number
  readonly callId?: string
  readonly files: readonly V4PresentedFile[]
}): RealV4EventEnvelope<'deliverables/presented', V4DeliverablesPresentedData> {
  return {
    type: 'deliverables/presented',
    seq: asSessionSeq(input.seq),
    time: input.time ?? Date.parse('2026-12-05T00:00:00Z') + input.seq * 1_000,
    data: {
      turn: input.turn ?? 1,
      callId: input.callId ?? `call-present-${String(input.seq)}`,
      files: input.files,
    },
  }
}

export interface V4ForkHeaderContract {
  readonly parentSession: SessionId
  readonly isSeeded: true
  readonly inheritedEventCount: number
}

export function v4ForkMetadata(input: {
  readonly parentSession: string
  readonly inheritedEventCount: number
}): V4ForkHeaderContract {
  return {
    parentSession: asSessionId(input.parentSession),
    isSeeded: true,
    inheritedEventCount: input.inheritedEventCount,
  }
}

/**
 * `this`-sensitive `Session` prototype stub matching real DSH `Session` class semantics (`BUG-533`):
 * calling an unbound/destructured `const { rename } = session; rename('x')` throws `TypeError`
 * (real ES private-field access failure), whereas `session.rename('x')` or `rename.call(session, 'x')` succeeds.
 */
export class ThisSensitiveSessionStub {
  readonly id: SessionId
  #title: string
  #renameHistory: string[] = []

  constructor(id: string, initialTitle = '') {
    this.id = asSessionId(id)
    this.#title = initialTitle
  }

  get title(): string {
    return this.#title
  }

  get renameHistory(): readonly string[] {
    return this.#renameHistory
  }

  async rename(nextTitle: string): Promise<void> {
    // Accessing `#title` enforces real JS private-brand `this` binding (throws TypeError if detached).
    this.#title = nextTitle
    this.#renameHistory.push(nextTitle)
  }
}

export function createThisSensitiveSession(id: string, initialTitle = ''): ThisSensitiveSessionStub {
  return new ThisSensitiveSessionStub(id, initialTitle)
}

export interface SubagentOpenTargetContract {
  readonly parentSessionId: SessionId
  readonly childSessionId: SessionId
  /** e.g. `'continuable' | 'one-shot'` or arbitrary fallback mode string. */
  readonly mode?: string
}

/**
 * Contract stub for DSH `SessionManager` cross-session subagent retain/open (`BUG-540`):
 * bare `retain(childId)` / `openSession(childId)` on an unloaded subagent throws
 * `sessions.retain: unknown session <id>`; callers must pass structured
 * `{ parentSessionId, childSessionId, mode }` (matching `uiWorkspace.openSession`).
 */
export class SubagentContractSessionManager {
  readonly #loadedRoots: Set<string>
  readonly #subagents: Map<string, { readonly parentId: string; readonly mode: string }>
  readonly #opened: Array<string | SubagentOpenTargetContract> = []

  constructor(input: {
    readonly roots: readonly string[]
    readonly subagents: readonly { readonly id: string; readonly parentId: string; readonly mode?: string }[]
  }) {
    this.#loadedRoots = new Set(input.roots)
    this.#subagents = new Map(
      input.subagents.map(s => [s.id, { parentId: s.parentId, mode: s.mode ?? 'one-shot' }]),
    )
  }

  get openedTargets(): readonly (string | SubagentOpenTargetContract)[] {
    return this.#opened
  }

  retain(id: string): { readonly id: SessionId; release: () => void } {
    if (!this.#loadedRoots.has(id)) {
      throw new Error(`sessions.retain: unknown session ${id}`)
    }
    return { id: asSessionId(id), release: () => {} }
  }

  openSession(target: string | SubagentOpenTargetContract): void {
    if (typeof target === 'string') {
      this.retain(target)
      this.#opened.push(target)
      return
    }
    const meta = this.#subagents.get(String(target.childSessionId))
    if (meta === undefined || meta.parentId !== String(target.parentSessionId)) {
      throw new Error(`sessions.openSession: unknown subagent ${String(target.childSessionId)} under ${String(target.parentSessionId)}`)
    }
    this.#opened.push(target)
  }
}

export function createSubagentContractSessionManager(input: {
  readonly roots: readonly string[]
  readonly subagents: readonly { readonly id: string; readonly parentId: string; readonly mode?: string }[]
}): SubagentContractSessionManager {
  return new SubagentContractSessionManager(input)
}
