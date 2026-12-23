/**
 * DSH adapter for duty consult sessions (S1): creates/resumes an agent on the
 * independent duty projection disk, mounts its role preset, sets approval to
 * never, installs the consult-only pre-execute allowlist, and maps its session
 * events into the attribution vocabulary.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { SessionEvent, SessionId } from '@deepseek-ai/dsh-session'
import type { UserMessage } from '@deepseek-ai/dsh-llm'
import type { PreToolDecision } from '@deepseek-ai/dsh-tools'
import type { DutyConsultEvent } from '../../lib/company/duty-consult.ts'
import {
  isPendingQuestionResult,
  questionReplyCallId,
  toolResultCallId,
} from '../../lib/presence/session-events.ts'
import type { DutyAgentEnsureInput, DutyAgentPort, DutyAgentSession } from './duty-shell.ts'
import { dutyAskTimeoutDenial, dutyDraftWriteProblem, dutyToolDenialReason, resolveDutySessionCwd } from './duty-tools.ts'
import { dutyWorkspaceTitle } from './duty-sessions.ts'

export interface DutyAgentRuntime {
  readonly id: SessionId
  readonly ctx: Context
  readonly session: object
  followup(message: UserMessage): void
  cancel?(cause: { readonly kind: 'hook'; readonly reason: string }, options?: { readonly keepInbox?: boolean }): void
}

export interface DutyAgentHandle {
  readonly agent: DutyAgentRuntime
}

export interface DutyAgentsService {
  get(id: SessionId): DutyAgentRuntime | undefined
  create(options: DutyCreateAgentOptions): Promise<DutyAgentHandle>
  resume(options: DutyResumeAgentOptions): Promise<DutyAgentHandle>
  withoutInitiator?<T>(operation: () => T): T
}

export interface DutyCreateAgentOptions {
  readonly sessionId: SessionId
  readonly meta?: { readonly cwd?: string; readonly agentPreset?: string }
  readonly setup?: (agentCtx: Context) => Promise<void> | void
  readonly agentOptions?: object
}

export interface DutyResumeAgentOptions {
  readonly resumeSessionId: SessionId
  readonly setup?: (agentCtx: Context) => Promise<void> | void
  readonly agentOptions?: object
}

export interface DutyAgentPresetsService {
  mount(agentCtx: Context, preset: string): Promise<unknown>
  list(): Promise<readonly { readonly id?: unknown; readonly broken?: unknown }[]>
  readonly defaultId?: string
}

export interface DutyApprovalService {
  setPolicy(agent: DutyAgentRuntime, policy: 'never'): void
}

export interface DutyAgentDefaultModelService {
  currentSelection(): object
}

export interface DutySessionPersistenceService {
  stat(id: SessionId): Promise<unknown>
}

export interface DutyWorkspace {
  readonly path?: string
  attachSession?(sessionId: SessionId): Promise<void>
}

export interface DutyWorkspaceRegistryService {
  create(path: string, title?: string): Promise<DutyWorkspace>
  readonly archivedSessionIds?: readonly SessionId[]
}

export interface DutySessionTitleService {
  rename(session: object, title: string): unknown
}

export interface DutyAgentServices {
  readonly agents: DutyAgentsService
  readonly agentPresets: DutyAgentPresetsService
  readonly sessionPersistence: DutySessionPersistenceService
  readonly workspaceRegistry: DutyWorkspaceRegistryService
  readonly approval: DutyApprovalService
  readonly agentDefaultModel: DutyAgentDefaultModelService
  readonly sessionTitle: DutySessionTitleService
}

export interface DutyAgentPortOptions {
  readonly dutyWorkspace: string
  readonly tier1Scope?: 'consult-only' | 'draft'
}

export interface DutyPreExecuteOptions {
  readonly self: string
  readonly dutyWorkspace: string
  readonly tier1Scope?: 'consult-only' | 'draft'
}

/** Build the production duty port over the host's DSH services. */
export function createDutyAgentPort(services: DutyAgentServices, options: DutyAgentPortOptions): DutyAgentPort {
  return {
    ensure: async (input: DutyAgentEnsureInput): Promise<DutyAgentSession> => {
      const existing = services.agents.get(input.id)
      if (existing !== undefined) {
        services.approval.setPolicy(existing, 'never')
        services.sessionTitle.rename(existing.session, input.title)
        return wrapAgent(existing)
      }
      const setup = createSetup(services.agentPresets, input.identity.self, {
        self: input.identity.self,
        dutyWorkspace: options.dutyWorkspace,
        ...(options.tier1Scope === undefined ? {} : { tier1Scope: options.tier1Scope }),
      })
      const agentOptions = services.agentDefaultModel.currentSelection()
      const open = async (): Promise<DutyAgentHandle> => {
        if (await services.sessionPersistence.stat(input.id) !== undefined) {
          return await services.agents.resume({
            resumeSessionId: input.id,
            setup,
            agentOptions,
          })
        }
        const workspace = await services.workspaceRegistry.create(
          options.dutyWorkspace,
          dutyWorkspaceTitle(input.identity.self),
        )
        const handle = await services.agents.create({
          sessionId: input.id,
          meta: { cwd: workspace.path ?? options.dutyWorkspace, agentPreset: input.identity.self },
          setup,
          agentOptions,
        })
        if (workspace.attachSession !== undefined) await workspace.attachSession(input.id)
        return handle
      }
      const handle = services.agents.withoutInitiator === undefined
        ? await open()
        : await services.agents.withoutInitiator(open)
      const agent = handle.agent
      services.approval.setPolicy(agent, 'never')
      services.sessionTitle.rename(agent.session, input.title)
      return wrapAgent(agent)
    },
  }
}

/** Pre-execute handler: exact allowlist, default deny with a readable reason. */
export async function dutyPreExecuteDecision(
  exec: { readonly name: string; readonly arguments?: unknown; readonly agent?: unknown },
  next: () => Promise<PreToolDecision>,
  options?: DutyPreExecuteOptions,
): Promise<PreToolDecision> {
  if (options?.tier1Scope === 'draft' && (exec.name === 'write' || exec.name === 'edit')) {
    const problem = dutyDraftWriteProblem(exec.arguments, options.self, options.dutyWorkspace, resolveDutySessionCwd(exec.agent))
    if (problem === undefined) return await next()
    return { kind: 'deny', reason: problem }
  }
  const reason = dutyToolDenialReason(exec.name)
  if (reason !== undefined) return { kind: 'deny', reason }
  if (exec.name === 'ask_user_question') {
    const timeoutReason = dutyAskTimeoutDenial(exec.arguments)
    if (timeoutReason !== undefined) return { kind: 'deny', reason: timeoutReason }
  }
  return await next()
}

function createSetup(
  agentPresets: DutyAgentPresetsService,
  preset: string,
  options: DutyPreExecuteOptions,
): (agentCtx: Context) => Promise<void> {
  return async (agentCtx) => {
    await agentPresets.mount(agentCtx, preset)
    agentCtx.on('tools/pre-execute', async (exec, next) => dutyPreExecuteDecision(exec, next, options), { prepend: true })
  }
}

function wrapAgent(agent: DutyAgentRuntime): DutyAgentSession {
  return {
    id: agent.id,
    onEvent: (listener) => {
      const toolNames = new Map<string, string>()
      return agent.ctx.on('session/event', (session, event) => {
        if (session !== agent.session) return
        const mapped = mapDutySessionEvent(event, toolNames)
        if (mapped !== undefined) listener(mapped)
      })
    },
    followup: (message) => { agent.followup(message) },
    abort: (reason) => { agent.cancel?.({ kind: 'hook', reason }, { keepInbox: false }) },
  }
}

/** Map a DSH session event to the turn-attribution vocabulary. */
export type DutySessionEvent =
  | { readonly type: 'turn/start'; readonly data: { readonly turn: number } }
  | { readonly type: 'turn/end'; readonly data: { readonly turn: number; readonly reason: { readonly kind: string } } }
  | { readonly type: 'user/message'; readonly data: { readonly id: string } }
  | {
    readonly type: 'assistant/message'
    readonly data: {
      readonly turn: number
      readonly message: { readonly content: readonly { readonly type: string; readonly text?: string }[] }
    }
  }
  | {
    readonly type: 'tool/result'
    readonly data: {
      readonly message: {
        readonly toolCallId: string
        readonly content: readonly { readonly type: string; readonly text?: string }[]
      }
    }
  }

export function mapDutySessionEvent(
  event: SessionEvent | DutySessionEvent,
  toolNames?: Map<string, string>,
): DutyConsultEvent | undefined {
  // DSH's tool/result has no toolName field. Capture callId -> name from earlier tool/call events
  // so pending question filtering can identify ask_user_question rather than accepting every tool (BUG-856).
  if (event.type === 'tool/call' && toolNames !== undefined) {
    const data = event.data as { readonly callId?: unknown; readonly name?: unknown }
    if (typeof data.callId === 'string' && typeof data.name === 'string') {
      if (toolNames.size >= 256) {
        const oldest = toolNames.keys().next().value
        if (oldest !== undefined) toolNames.delete(oldest)
      }
      toolNames.set(data.callId, data.name)
    }
    return undefined
  }
  switch (event.type) {
    case 'turn/start':
      return { type: 'turn/start', turn: event.data.turn }
    case 'turn/end':
      return { type: 'turn/end', turn: event.data.turn, reason: event.data.reason.kind }
    case 'user/message': {
      const questionReplyCallIdValue = questionReplyCallId(event.data)
      return {
        type: 'user/message',
        id: event.data.id,
        ...(questionReplyCallIdValue === '' ? {} : { questionReplyCallId: questionReplyCallIdValue }),
      }
    }
    case 'tool/result': {
      const callId = toolResultCallId(event.data)
      const remembered = callId === '' ? undefined : toolNames?.get(callId)
      if (callId !== '') toolNames?.delete(callId)
      if (!isPendingQuestionResult(event.data)) return undefined
      if (callId === '') return undefined
      const dataRec = event.data as { readonly turn?: unknown; readonly message?: { readonly toolName?: unknown } }
      const turn = typeof dataRec.turn === 'number' ? dataRec.turn : undefined
      const explicitToolName = typeof dataRec.message?.toolName === 'string' ? dataRec.message.toolName : undefined
      const toolName = explicitToolName ?? remembered
      return {
        type: 'tool/result',
        callId,
        pending: true,
        ...(turn === undefined ? {} : { turn }),
        ...(toolName === undefined ? {} : { toolName }),
      }
    }
    case 'assistant/message':
      return {
        type: 'assistant/message',
        turn: event.data.turn,
        content: event.data.message.content.map((block) => {
          if (block.type === 'text' && typeof block.text === 'string') return { type: block.type, text: block.text }
          return { type: block.type }
        }),
      }
    default:
      return undefined
  }
}
