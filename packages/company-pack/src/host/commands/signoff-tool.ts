/**
 * `request_signoff` 工具（驾驶舱②签字线；2026-10-28 R4 自 `src/index.ts` 的 apply 拆出）。
 *
 * 机制（vendor `user-approval`）：`ctx.approval.request()` 一次性审批、轮内有效、无应答者
 * fail-closed；事件对 `approval/asked` + `approval/decided` 进会话日志。浏览器侧由官方
 * `ui-approval` 面板应答（web bundle 已挂），注意力中心观察者（client 半）跨会话显示。
 */
import { createHash } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'
import {
  extractSignoffDeliverableSlug,
  extractSignoffRequestId,
  isValidDeliverableSlug,
  renderSignoffRecord,
  resolveSignoffRecordPath,
  signoffDecisionNote,
  signoffReason,
} from '../../lib/accounting/signoff.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import {
  encodeHubNoticePayload,
  markSignoffRequestDecided,
  type SignoffRequestEntry,
} from '../../lib/company/collaboration-inbox.ts'
import { errorMessage, warnUnlessAbort } from '../../lib/shared/error-message.ts'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { sessionHeaderCwd as readSessionHeaderCwd, type SessionHeaderCarrier } from '../../lib/shared/session-header.ts'
import { readCollaborationInbox, readCollaborationInboxState, updateCollaborationInbox } from '../company-node/collaboration-inbox-store.ts'
import {
  requestSignoffAmbiguousPair,
  requestSignoffStalePair,
  signoffPreservedApprovedPair,
  signoffSubagentBlockedPair,
} from '../company-node/collaboration-copy.ts'
import { delegationDepthOf } from '../delegation/seat.ts'
import { postHubNoticeDurably } from '../company-node/hub-duty.ts'
import type { CompanyHubFetch } from '../company-node/provider.ts'
import type { CompanyLanguageState } from '../language/company-language.ts'
import { composedPresetOf } from '../prompt/handbook.ts'
import { registerLocalizedRegistration } from './localized-command.ts'
import { renderJsonToolResult } from '../fs/tool-output-sanitizer.ts'
import { defineCompanyHostTool, hostToolWriteBlockReason, resolveHostToolWorkspace } from '../shared/company-host-tool.ts'
import { readCompanyText, writeCompanyAtomic } from '../run-bundle/company-root.ts'
import { targetWorkspaceWriteBlockReason } from '../run-bundle/bundle-manifest.ts'
import { companyWriteBlockReason, companyWriteBlockReasonEn } from '../run-bundle/write-gate.ts'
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
  const session = (agent as {
    readonly session?: { readonly id?: unknown; readonly header?: { readonly id?: unknown } }
  } | undefined)?.session
  if (typeof session?.id === 'string') return session.id
  return typeof session?.header?.id === 'string' ? session.header.id : ''
}

function sessionHeaderCwd(agent: unknown): string | undefined {
  return readSessionHeaderCwd((agent as { readonly session?: SessionHeaderCarrier } | undefined)?.session)
}

function isDelegatedSubagent(agent: unknown): boolean {
  const target = agent as {
    readonly ctx?: Context
    readonly delegationDepth?: unknown
    readonly options?: { readonly subagentDepth?: number | string }
    readonly session?: {
      readonly header?: {
        readonly origin?: unknown
        readonly parentSession?: unknown
        readonly delegationDepth?: unknown
      }
    }
  } | undefined
  // BUG-843：只有 origin='subagent' 或真实委派深度 >0 才是子代理；
  // 可交互 side/fork(origin='side'/'rewind') 会话带 parentSession 但不是子代理。
  const origin = target?.session?.header?.origin
  if (origin === 'subagent') return true
  if (typeof target?.delegationDepth === 'number' && target.delegationDepth > 0) return true
  if (target?.ctx !== undefined) {
    if (delegationDepthOf({
      ctx: target.ctx,
      ...(target.session === undefined ? {} : { session: target.session }),
      ...(target.options === undefined ? {} : { options: target.options }),
    }) > 0) return true
  }
  const headerDepth = target?.session?.header?.delegationDepth
  if (typeof headerDepth === 'number' && headerDepth > 0) return true
  if (typeof target?.options?.subagentDepth === 'number' && target.options.subagentDepth > 0) return true
  return false
}

/** BUG-817：只取当前最新一轮 user/message 文本，不回扫前 8 轮旧消息携带的历史 requestId。 */
async function latestUserTurnTexts(agent: unknown): Promise<readonly string[]> {
  const session = (agent as {
    readonly session?: { readonly readEvents?: () => Promise<readonly unknown[]> }
  } | undefined)?.session
  if (typeof session?.readEvents !== 'function') return []
  let events: readonly unknown[]
  try {
    events = await session.readEvents()
  } catch (error: unknown) {
    // intentional-fallback: session log unavailable during test double or shutdown
    warnUnlessAbort('company-pack:signoff-tool readEvents', error)
    return []
  }
  const texts: string[] = []
  for (let i = events.length - 1; i >= 0; i -= 1) {
    const ev = events[i] as { readonly type?: unknown; readonly data?: unknown } | undefined
    if (ev?.type === 'turn/end') break
    if (ev?.type !== 'user/message') continue
    const data = ev.data as {
      readonly content?: unknown
      readonly text?: unknown
      readonly source?: { readonly kind?: unknown }
    } | undefined
    const sourceKind = typeof data?.source?.kind === 'string' ? data.source.kind : undefined
    // Only real human input counts; synthetic time-context/runtime-context notices are not prompt authority.
    if (sourceKind !== undefined && sourceKind !== 'user') continue
    const msgTexts: string[] = []
    if (typeof data?.text === 'string') msgTexts.push(data.text)
    if (Array.isArray(data?.content)) {
      for (const block of data.content) {
        const part = block as { readonly text?: unknown } | undefined
        if (typeof part?.text === 'string') msgTexts.push(part.text)
      }
    }
    const joined = msgTexts.join('\n').trim()
    // Skip framework-injected <system-reminder> user/message blocks so the real human prompt is inspected.
    if (joined === '' || joined.startsWith('<system-reminder>')) continue
    texts.push(...msgTexts)
    break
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
  slugAuthoritative = false,
): OpenSignoffMatch {
  const open = requests.filter(item => item.status === 'open')
  const normalizedLine = line.trim()
  if (requestId !== undefined) {
    const entry = open.find(item => item.requestId === requestId)
    if (entry === undefined) return { kind: 'stale-request-id' }
    if (slug !== undefined && entry.deliverableSlug !== undefined && entry.deliverableSlug !== slug) {
      return { kind: 'stale-request-id' }
    }
    // BUG-1005：即使来自权威 user 轮的 requestId，也必须核对 sign line 一致才允许关闭。
    if (entry.line.trim() !== normalizedLine) {
      return { kind: 'stale-request-id' }
    }
    return { kind: 'matched', entry }
  }
  if (slug !== undefined) {
    const bySlug = open.filter(item => item.deliverableSlug === slug)
    if (bySlug.length === 0) return { kind: 'none' }
    if (bySlug.length === 1) {
      const only = bySlug[0]
      // BUG-1005：slug 来自模型可控 args 而非权威 user 轮时，仍必须核对 sign line 一致，防经 [deliverable:] 越权关闭他人请求。
      if (only !== undefined && (slugAuthoritative || only.line.trim() === normalizedLine)) {
        return { kind: 'matched', entry: only }
      }
      if (only !== undefined) return { kind: 'none' }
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
  const definition = () => {
    const rawTool = defineTool({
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
      async execute(args, exec) {
        // approval.request() 读取 agent.session（轮内审计配对），无发起会话时不请求。
        if (exec.agent === undefined) {
          return { decision: 'unavailable', note: text('审批请求需要发起会话（agent）上下文。', 'A sign-off request needs the originating agent session context.') }
        }
        // BUG-817：子代理默认 approvalPolicy='never'，禁止代人类签核或覆写既有批准。
        if (isDelegatedSubagent(exec.agent)) {
          const pair = signoffSubagentBlockedPair()
          return { decision: 'unavailable', note: text(pair.zh, pair.en) }
        }
        const globalBlocked = companyWriteBlockReason()
        if (globalBlocked !== null) {
          return {
            decision: 'unavailable',
            note: text(globalBlocked, `Company data writes are paused: ${companyWriteBlockReasonEn() ?? globalBlocked}`),
          }
        }
        const role = composedPresetOf(exec.agent.ctx) ?? ''
        const isDuty = sessionIdOf(exec.agent).startsWith('duty-')
        const rawCwd = sessionHeaderCwd(exec.agent)
        const root = isRoleId(role) && !isDuty
          ? resolveCompanySessionRoot({
            ...(rawCwd === undefined ? {} : { cwd: rawCwd }),
            bootWorkspace: options.workspace,
          }).root
          : undefined
        if (root !== undefined) {
          const blocked = targetWorkspaceWriteBlockReason(root)
          if (blocked !== null) {
            return { decision: 'unavailable', note: text(blocked.zh, blocked.en) }
          }
        }
        let extractedSlug: string | undefined
        let matched: SignoffRequestEntry | undefined
        if (root !== undefined) {
          const inbox = readCollaborationInbox(root)
          const recentTexts = await latestUserTurnTexts(exec.agent)
          // BUG-843 / BUG-1005：权威用户轮优先于模型自选的 args，并记录 slug 是否源自权威用户轮。
          const slugFromUserTurn = extractSignoffDeliverableSlug(...recentTexts)
          extractedSlug = slugFromUserTurn ?? extractSignoffDeliverableSlug(
            args.line,
            args.summary,
            args.detail,
          )
          // BUG-1005：requestId 仅从权威用户轮提取，禁止模型经 args.line/summary/detail 走私他人审批 ID。
          const requestId = extractSignoffRequestId(...recentTexts)
          const match = matchOpenSignoffRequest(inbox.signoffRequests, args.line, extractedSlug, requestId, slugFromUserTurn !== undefined)
          if (match.kind === 'ambiguous' || match.kind === 'stale-request-id') {
            const pair = match.kind === 'ambiguous' ? requestSignoffAmbiguousPair() : requestSignoffStalePair()
            return { decision: 'request-unmatched', note: text(pair.zh, pair.en) }
          }
          matched = match.kind === 'matched' ? match.entry : undefined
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
        if (!isRoleId(role) || isDuty || root === undefined) return { decision, note }
        if (decision === 'cancelled' || decision === 'unavailable') return { decision, note }
        // BUG-1096：等待 HITL 审批期间可能切换至只读沙箱、失租或目标盘被冻结，落盘前复检沙箱与写闸。
        const postWriteBlock = hostToolWriteBlockReason(ctx, exec, root)
        if (postWriteBlock !== null) {
          return {
            decision: 'unavailable',
            note: postWriteBlock.errorCode === 'READ_ONLY_SANDBOX'
              ? postWriteBlock.reason
              : text(companyWriteBlockReason() ?? postWriteBlock.reason, postWriteBlock.reason),
          }
        }
        // BUG-1096：收件箱在审批等待期损坏/变软链或同一 requestId 已结案时，写盘前 fail-closed 拒写。
        if (matched !== undefined) {
          const inboxState = readCollaborationInboxState(root)
          if (inboxState.kind === 'invalid' || inboxState.kind === 'unsafe') {
            return {
              decision: 'unavailable',
              note: `Collaboration inbox is unsafe or invalid (${inboxState.reason}); sign-off record not written.`,
            }
          }
          const latestEntry = inboxState.kind === 'ok'
            ? inboxState.snapshot.signoffRequests.find(entry => entry.requestId === matched.requestId)
            : undefined
          if (latestEntry !== undefined && latestEntry.status !== 'open') {
            return {
              decision: 'request-unmatched',
              note: 'This sign-off request is already decided; existing record preserved.',
            }
          }
        }
        const decidedAt = new Date().toISOString()
        const deliverableSlug = extractedSlug ?? matched?.deliverableSlug
        const recordPath = resolveSignoffRecordPath(role, deliverableSlug)
        let preservedExisting = false
        if (decision === 'rejected') {
          const existing = readCompanyText(root, recordPath)
          if (existing !== undefined && /^- decision:\s*allowed-once\s*$/mu.test(existing)) {
            // Never overwrite a prior approval record, but still close this distinct request
            // and send its rejection receipt below (BUG-843). The narrowing prevents arbitrary
            // summary text containing the token from freezing future decisions.
            preservedExisting = true
          }
        }
        if (!preservedExisting) {
          let artifactSha256: string | undefined
          if (deliverableSlug !== undefined && isValidDeliverableSlug(deliverableSlug)) {
            const artifactText = readCompanyText(root, `${RUN_BUNDLE_PATHS.deliverables}/${deliverableSlug}/final.md`)
              ?? readCompanyText(root, `${RUN_BUNDLE_PATHS.deliverables}/${deliverableSlug}/drafts/${role}.md`)
            if (artifactText !== undefined) {
              artifactSha256 = createHash('sha256').update(artifactText, 'utf8').digest('hex')
            }
          }
          try {
            writeCompanyAtomic(root, recordPath, renderSignoffRecord({
              role,
              decision,
              decidedAt,
              request: args,
              ...(deliverableSlug === undefined ? {} : { deliverableSlug }),
              ...(artifactSha256 === undefined ? {} : { artifactSha256 }),
              ...optionalCallId(exec),
            }))
          } catch (error) {
            // BUG-1006：签字记录落盘失败必须 fail-closed（不得向模型返回 allowed-once 诱导越线落稿）。
            return {
              decision: 'unavailable',
              note: `${text('签字记录未写入（未生效，请重试）：', 'Signoff record not written (not effective; retry): ')}${error instanceof Error ? error.message : String(error)}`,
            }
          }
        }
        if (matched !== undefined) {
          updateCollaborationInbox(root, (current) => {
            const entry = current.signoffRequests.find(item => item.requestId === matched.requestId)
            if (entry?.status !== 'open') return current
            return markSignoffRequestDecided(current, matched.requestId, {
              decision,
              signoffPath: recordPath,
              decidedAt,
            })
          })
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
            } catch (noticeError: unknown) {
              // intentional-fallback: best-effort receipt notice; local signoff record is already persisted.
              console.warn(`[company-pack] signoff receipt notice failed: ${errorMessage(noticeError)}`)
            }
          }
        }
        if (preservedExisting) {
          const pair = signoffPreservedApprovedPair()
          return { decision, note: `${note}\n${text(pair.zh, pair.en)}` }
        }
        return { decision, note }
      },
    })
    return defineCompanyHostTool(
      ctx,
      {
        tier: 'all-company-roles',
        mutating: true,
        requireWorkspace: false,
        resolveWorkspace: (_args, exec) => {
          const role = exec.agent === undefined ? '' : (composedPresetOf(exec.agent.ctx) ?? '')
          const isDuty = exec.agent === undefined ? false : sessionIdOf(exec.agent).startsWith('duty-')
          if (!isRoleId(role) || isDuty) return { anchorRoot: undefined, liveCwd: undefined, dangerous: false }
          return resolveHostToolWorkspace(ctx, exec, options.workspace)
        },
        onBlocked: block => ({
          decision: 'unavailable',
          note: block.errorCode === 'READ_ONLY_SANDBOX'
            ? block.reason
            : text(companyWriteBlockReason() ?? block.reason, block.reason),
        }),
      },
      rawTool,
    )
  }

  // 工具描述/参数是注册期字符串：语言切换时重注册（BUG-367/BUG-514，复用 registerLocalizedRegistration 活性守卫）。
  registerLocalizedRegistration(ctx, () => ctx.tools.register(definition()), options.language)
}
