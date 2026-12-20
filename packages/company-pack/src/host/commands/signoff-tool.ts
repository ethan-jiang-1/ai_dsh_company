/**
 * `request_signoff` 工具（驾驶舱②签字线；2026-10-28 R4 自 `src/index.ts` 的 apply 拆出）。
 *
 * 机制（vendor `user-approval`）：`ctx.approval.request()` 一次性审批、轮内有效、无应答者
 * fail-closed；事件对 `approval/asked` + `approval/decided` 进会话日志。浏览器侧由官方
 * `ui-approval` 面板应答（web bundle 已挂），注意力中心观察者（client 半）跨会话显示。
 */
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import {
  extractSignoffDeliverableSlug,
  extractSignoffRequestId,
  renderSignoffRecord,
  resolveSignoffRecordPath,
  signoffDecisionNote,
  signoffReason,
} from '../../lib/accounting/signoff.ts'
import {
  encodeHubNoticePayload,
  markSignoffRequestDecided,
  type SignoffRequestEntry,
} from '../../lib/company/collaboration-inbox.ts'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { readCollaborationInbox, updateCollaborationInbox } from '../company-node/collaboration-inbox-store.ts'
import { requestSignoffAmbiguousPair, requestSignoffStalePair } from '../company-node/collaboration-copy.ts'
import { postHubNoticeDurably } from '../company-node/hub-duty.ts'
import type { CompanyHubFetch } from '../company-node/provider.ts'
import type { CompanyLanguageState } from '../language/company-language.ts'
import { composedPresetOf } from '../prompt/handbook.ts'
import { registerLocalizedRegistration } from './localized-command.ts'
import { renderJsonToolResult, sanitizeToolContentFinalizer } from '../fs/tool-output-sanitizer.ts'
import { writeCompanyAtomic } from '../run-bundle/company-root.ts'
import { resolveCompanySessionRoot } from '../workspace/session-company-root.ts'

export interface SignoffHubCollaboration {
  readonly self: string
  readonly hubUrl: string
  readonly hubToken: string
  readonly fetchImpl?: CompanyHubFetch
}

function optionalCallId<T>(exec: { readonly callId?: T }): { readonly callId?: T } {
  return exec.callId !== undefined ? { callId: exec.callId } : {}
}

function sessionIdOf(agent: unknown): string {
  const session = (agent as { readonly session?: { readonly id?: unknown } } | undefined)?.session
  return typeof session?.id === 'string' ? session.id : ''
}

async function recentUserMessageTexts(agent: unknown): Promise<readonly string[]> {
  const session = (agent as {
    readonly session?: { readonly readEvents?: () => Promise<readonly unknown[]> }
  } | undefined)?.session
  if (typeof session?.readEvents !== 'function') return []
  let events: readonly unknown[]
  try {
    events = await session.readEvents()
  } catch {
    // intentional-fallback: session log unavailable during test double or shutdown
    return []
  }
  const texts: string[] = []
  for (let i = events.length - 1; i >= 0 && texts.length < 8; i -= 1) {
    const ev = events[i] as { readonly type?: unknown; readonly data?: unknown } | undefined
    if (ev?.type !== 'user/message') continue
    const data = ev.data as { readonly content?: unknown; readonly text?: unknown } | undefined
    if (typeof data?.text === 'string') texts.push(data.text)
    if (Array.isArray(data?.content)) {
      for (const block of data.content) {
        const part = block as { readonly text?: unknown } | undefined
        if (typeof part?.text === 'string') texts.push(part.text)
      }
    }
  }
  return texts
}

type OpenSignoffMatch =
  | { readonly kind: 'matched'; readonly entry: SignoffRequestEntry }
  | { readonly kind: 'none' }
  | { readonly kind: 'ambiguous' }
  | { readonly kind: 'stale-request-id' }

function matchOpenSignoffRequest(
  requests: readonly SignoffRequestEntry[],
  line: string,
  slug: string | undefined,
  requestId?: string,
): OpenSignoffMatch {
  const open = requests.filter(item => item.status === 'open')
  if (requestId !== undefined) {
    const entry = open.find(item => item.requestId === requestId)
    return entry === undefined ? { kind: 'stale-request-id' } : { kind: 'matched', entry }
  }
  const normalizedLine = line.trim()
  if (slug !== undefined) {
    const bySlug = open.filter(item => item.deliverableSlug === slug)
    if (bySlug.length === 0) return { kind: 'none' }
    if (bySlug.length === 1) {
      const only = bySlug[0]
      if (only !== undefined) return { kind: 'matched', entry: only }
    }
    const byLine = bySlug.filter(item => item.line.trim() === normalizedLine)
    if (byLine.length === 1) {
      const only = byLine[0]
      if (only !== undefined) return { kind: 'matched', entry: only }
    }
    return { kind: 'ambiguous' }
  }
  const byLine = open.filter(item => item.line.trim() === normalizedLine)
  if (byLine.length === 0) return { kind: 'none' }
  if (byLine.length === 1) {
    const only = byLine[0]
    if (only !== undefined) return { kind: 'matched', entry: only }
  }
  return { kind: 'ambiguous' }
}

/** 注册签字工具；无 agent 会话时回 unavailable（不抛错、不发审批）。 */
export function registerSignoffTool(ctx: Context, options: {
  readonly language?: Pick<CompanyLanguageState, 'text' | 'subscribe'>
  readonly workspace?: string
  readonly hubCollaboration?: SignoffHubCollaboration
} = {}): void {
  const text = (zh: string, en: string): string => options.language?.text(zh, en) ?? zh
  const definition = () => defineTool({
    name: 'request_signoff',
    description: 'Request human sign-off for a company sign-line (双签 / 会签线). '
      + 'Call this BEFORE finalizing any conclusion that crosses a sign line — for example a proposal below the margin floor or a discount below the discount floor (values live in the deployment policy file). '
      + 'The turn pauses until the human decides; proceed with the conclusion only when the decision is allowed-once.',
    parameters: {
      line: {
        type: 'string',
        required: true,
        description: 'Which sign line this hits, written in the conversation language (e.g. margin sign line or discount sign line; values live in the deployment policy).',
      },
      summary: {
        type: 'string',
        required: true,
        description: 'One sentence of what needs the human decision, numbers included.',
      },
      detail: {
        type: 'string',
        description: 'Optional supporting context: options considered and their numbers.',
      },
      metric: {
        type: 'object',
        additionalProperties: false,
        description: 'Optional redline comparison (actual value vs policy threshold) for the sign-off card ruler.',
        properties: {
          label: { type: 'string', required: true, description: 'Metric name (e.g. gross margin or discount rate).' },
          actual: { type: 'string', required: true, description: 'Proposed actual figure.' },
          threshold: { type: 'string', required: true, description: 'Policy redline threshold from the deployment policy file.' },
        },
      },
      stances: {
        type: 'array',
        description: 'Optional executive stances preserving dissent (at most 6 entries).',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            role: { type: 'string', required: true, description: 'Executive role id or label (e.g. cfo, vp-sales).' },
            verdict: { type: 'string', required: true, description: 'Short stance label (e.g. support, oppose, caution).' },
            summary: { type: 'string', required: true, description: 'One-line reasoning with numbers.' },
          },
        },
      },
    },
    // Intentionally omit `timeoutMs`: `request_signoff` waits on interactive human HITL approval.
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          decision: { type: 'string', required: true },
          note: { type: 'string', required: true },
        },
      },
      render: renderJsonToolResult,
    },
    finalizeContent: sanitizeToolContentFinalizer,
    async execute(args, exec) {
      // approval.request() 读取 agent.session（轮内审计配对），无发起会话时不请求。
      if (exec.agent === undefined) {
        return { decision: 'unavailable', note: text('审批请求需要发起会话（agent）上下文。', 'A sign-off request needs the originating agent session context.') }
      }
      const decision = await ctx.approval.request({
        agent: exec.agent,
        toolName: 'request_signoff',
        ...optionalCallId(exec),
        reason: signoffReason(args, text),
        displayReason: {
          en: signoffReason(args, (_zh, en) => en),
          zh: signoffReason(args, zh => zh),
        },
        signal: exec.signal,
      })
      const note = signoffDecisionNote(decision, text)
      const role = composedPresetOf(exec.agent.ctx) ?? ''
      if (!isRoleId(role)) return { decision, note }
      if (sessionIdOf(exec.agent).startsWith('duty-')) return { decision, note }
      const root = resolveCompanySessionRoot({
        bootWorkspace: options.workspace,
      }).root
      if (root === undefined) return { decision, note }
      const decidedAt = new Date().toISOString()
      const inbox = readCollaborationInbox(root)
      const recentTexts = await recentUserMessageTexts(exec.agent)
      const extractedSlug = extractSignoffDeliverableSlug(
        args.line,
        args.summary,
        args.detail,
        ...recentTexts,
      )
      const requestId = extractSignoffRequestId(args.line, args.summary, args.detail, ...recentTexts)
      const match = matchOpenSignoffRequest(inbox.signoffRequests, args.line, extractedSlug, requestId)
      const matched = match.kind === 'matched' ? match.entry : undefined
      if (match.kind === 'ambiguous' || match.kind === 'stale-request-id') {
        const pair = match.kind === 'ambiguous' ? requestSignoffAmbiguousPair() : requestSignoffStalePair()
        return { decision: 'request-unmatched', note: text(pair.zh, pair.en) }
      }
      const deliverableSlug = extractedSlug ?? matched?.deliverableSlug
      const recordPath = resolveSignoffRecordPath(role, deliverableSlug)
      try {
        writeCompanyAtomic(root, recordPath, renderSignoffRecord({
          role,
          decision,
          decidedAt,
          request: args,
          ...(deliverableSlug === undefined ? {} : { deliverableSlug }),
          ...optionalCallId(exec),
        }))
      } catch (error) {
        return {
          decision,
          note: `${note}\n${text('签字记录未写入：', 'Signoff record not written: ')}${error instanceof Error ? error.message : String(error)}`,
        }
      }
      if (matched !== undefined) {
        updateCollaborationInbox(root, current => markSignoffRequestDecided(current, matched.requestId, {
          decision,
          signoffPath: recordPath,
          decidedAt,
        }))
        const hub = options.hubCollaboration
        if (hub !== undefined) {
          try {
            await postHubNoticeDurably({
              workspace: root,
              hubUrl: hub.hubUrl,
              token: hub.hubToken,
              to: matched.fromSeat,
              threadKey: `signoff:${matched.requestId}`,
              body: encodeHubNoticePayload({
                kind: 'signoff-receipt',
                requestId: matched.requestId,
                ...(deliverableSlug === undefined ? {} : { deliverableSlug }),
                role,
                decision,
                path: recordPath,
                decidedAt,
              }),
              dedupKey: `signoff-receipt:${matched.requestId}:${decision}`,
              ...(hub.fetchImpl === undefined ? {} : { fetchImpl: hub.fetchImpl }),
            })
          } catch {
            // intentional-fallback: best-effort receipt notice; local signoff record is already persisted.
          }
        }
      }
      return { decision, note }
    },
  })

  // 工具描述/参数是注册期字符串：语言切换时重注册（BUG-367/BUG-514，复用 registerLocalizedRegistration 活性守卫）。
  registerLocalizedRegistration(ctx, () => ctx.tools.register(definition()), options.language)
}
