/**
 * 「需要你」注意力读模型（驾驶舱①切片一）。
 *
 * 两类数据源折成同一种注意力条目：
 * - **远端事件**（跨会话、实时）：`user-questions/request`（待答问询）与 `approval/request`
 *   （待批审批）——由 client 入口的**观察者监听器**登记 / 销账（waterfall 委托、不拦截应答；
 *   机制同款 vendor `ui-approval` / `ui-user-questions` 的 `ctx.remote.$on`）。切片二落地前
 *   审批源不会触发（无工具请求审批），管线先行。
 * - **lead 会话事件流**（`session/follow`）：`tool/call`(present)（完成通知）与含[NEEDS-CLARIFICATION]
 *   前缀的 `team/message/queued`（升级待处理 = 问询切片三甲的中继链显性化）。
 *
 * 纯函数、只依赖文本工具；wire 形状 → 领域形状，UI 只消费 {@link AttentionItem}。
 * keyless 单测 = `tests/client/wiring/attention.spec.ts`。
 */
import { z } from 'zod'
import { boundedFromCount, takeBounded, type Bounded } from '../shared/bounded.ts'
import { isRecord } from '../shared/guards.ts'
import { rethrowUnlessSyntaxError } from '../shared/error-message.ts'
import { firstText } from '../shared/text.ts'
import { dutyNeedsOwnerText } from '../company/duty-owner-answer.ts'
import {
  isPendingQuestionResult,
  questionReplyCallId,
  toolResultCallId,
  type SessionEventDataLike,
} from './session-events.ts'
import { parseSignoffReason } from '../accounting/signoff.ts'

/** 注意力条目类别。 */
export type AttentionKind = 'question' | 'approval' | 'escalation' | 'completion'

/** 语义化的待办摘要 token，供 UI 按当前语言渲染（lib 层不硬编码中文，UI 层调 locales）。 */
export type AttentionWhatToken =
  | { readonly kind: 'escalation-empty' }
  | { readonly kind: 'completion'; readonly label: string | null }
  | { readonly kind: 'approval-missing-tool' }
  | { readonly kind: 'approval'; readonly toolName: string; readonly reason?: string; readonly reasonEn?: string }
  | { readonly kind: 'question-missing' }
  | { readonly kind: 'question-multi'; readonly first: string; readonly count: number }

/** 子会话跨会话跳转所需的持久化地址载荷（BUG-540）。 */
export interface AttentionSubagentTarget {
  readonly parentSessionId: string
  readonly childSessionId: string
  readonly mode?: 'continuable' | 'one-shot' | 'unknown'
}

/** 一条注意力条目（面板行）。 */
export interface AttentionItem {
  readonly kind: AttentionKind
  /** 发起方（升级 = senderName；完成 = lead 名；问询/审批 = 占位，面板按 displayTitle 解析）。 */
  readonly who: string
  /** 一句话摘要（列表行用：已按 {@link ATTENTION_SUMMARY_MAX} 折叠，不随外部文本膨胀）。 */
  readonly what: string
  /** 可选语义 token；在场时面板按 zh/en 字典本地化，否则展示 {@link what}。 */
  readonly whatToken?: AttentionWhatToken
  /** 完整详情（审批理由/问询全文）；列表不渲染它，只给 hover/详情面（BUG-295）。 */
  readonly detail?: string
  /**
   * 稳定身份（审批/问询 id）。**去重必须用它**——按摘要去重会把两条同摘要的不同审批塌成一条
   * （BUG-299）。消息类事件（escalation/completion）没有 id，只能退回内容+时间。
   */
  readonly id?: string
  /**
   * 工具调用身份（实时 `approval/request` 缺 `id` 但带 `callId` 时与历史 `approval/asked` 对齐；BUG-388）。
   */
  readonly callId?: string
  /**
   * 事件流身份（vendor 会话事件的 `seq`）。无 id 的消息类条目用它去重——毫秒时间不是身份
   * （BUG-359：同毫秒两条不同升级会互相吞掉）。
   */
  readonly eventKey?: number
  /** 何时发生（epoch ms）。 */
  readonly time: number
  /** 一键跳转目标会话 id。 */
  readonly jumpTo: string
  /** 跨会话子代理待办的结构化父子地址（BUG-540：避免对未加载 Lead 传裸 childId）。 */
  readonly targetSession?: AttentionSubagentTarget
}

/** 远端观察者登记的挂起项（client 入口维护生命周期，读模型只消费）。 */
export interface LivePending {
  readonly kind: 'question' | 'approval'
  readonly sessionId: string
  /** 发起会话的工作区路径（观察者可知时填充；缺省由会话索引解析，BUG-563）。 */
  readonly cwd?: string | undefined
  readonly what: string
  /** 与 {@link AttentionItem.whatToken} 同义；透传到面板做 zh/en 渲染。 */
  readonly whatToken?: AttentionWhatToken
  /** 完整详情（与 `what` 同源、未折叠）；列表不渲染它。 */
  readonly detail?: string
  /** 稳定身份（审批 id / 问询 id）；去重用，见 {@link attentionItemKey}。 */
  readonly id?: string
  /**
   * 工具调用身份（实时 `approval/request` 缺 `id` 但带 `callId` 时与历史 `approval/asked` 对齐；BUG-388）。
   */
  readonly callId?: string
  readonly since: number
}

/** 列表摘要的字符上限（模型写的审批理由可达数 KB；列表行必须可扫）。 */
export const ATTENTION_SUMMARY_MAX = 160

/**
 * 把外部文本折叠成列表可扫的一行摘要：换行/连续空白压成单空格，超长截断加省略号。
 * 活体登记与历史重建**必须**共用它——两处拼接不同源会让 `mergeAttention` 的去重键对不上而重复。
 * @param text - 外部文本（模型生成的理由/问询/消息）。
 * @param max - 字符上限。
 * @returns 单行摘要。
 */
export function attentionSummary(text: string, max = ATTENTION_SUMMARY_MAX): string {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length <= max ? flat : `${flat.slice(0, max - 1)}…`
}

/** follow 流可折事件的最小形状（team/* 由 presence.ts 同款兜底臂覆盖）。 */
export type AttentionEventLike =
  | { type: 'tool/call'; time: number; seq?: number; data: { callId?: string; name?: string; arguments?: string } }
  | {
    type: 'team/message/queued'
    time: number
    seq?: number
    data: { message: { senderName: string; content: readonly { type: string; text?: string }[] } }
  }
  // 兜底：其他事件类型忽略不折。
  | { type: string; time: number; seq?: number; data: unknown }

/** 升级消息的标记约定（切片三甲；VP skill 侧将配合输出此前缀——内容步随培养节奏落）。 */
export const ESCALATION_MARK = '[NEEDS-CLARIFICATION]'

/** present 工具的 wire 名（vendor `packages/fs/tool-present/src/index.ts` `name: 'present'`）。 */
export const PRESENT_TOOL_NAME = 'present'

/** 流折条目各类保留上限（防历史淹没面板）。 */
export const STREAM_ITEM_CAP = 5

const isToolCall = (event: AttentionEventLike):
  event is Extract<AttentionEventLike, { type: 'tool/call' }> => event.type === 'tool/call'
const isMessage = (event: AttentionEventLike):
  event is Extract<AttentionEventLike, { type: 'team/message/queued' }> => event.type === 'team/message/queued'

const presentArgsSchema = z.object({
  title: z.string().optional(),
  slug: z.string().optional(),
  path: z.string().optional(),
  files: z.array(z.unknown()).optional(),
})

const presentFileEntrySchema = z.object({
  path: z.string().optional(),
  description: z.string().optional(),
})

/** present 调用参数里取可读摘要（旧形状 title/slug/path；vendor 真实形状 files[].path → 基名或 description）。 */
function presentLabel(argumentsJson: string | undefined): string | null {
  if (argumentsJson === undefined) return null
  try {
    const parsed: unknown = JSON.parse(argumentsJson)
    const validated = presentArgsSchema.safeParse(parsed)
    if (validated.success) {
      const data = validated.data
      for (const candidate of [data.title, data.slug, data.path]) {
        if (typeof candidate === 'string' && candidate.trim() !== '') return candidate.trim()
      }
      // vendor tool-present 的参数只有 files[]：{ path, description? }（tool-present/src/index.ts）。
      if (data.files !== undefined) {
        for (const rawFile of data.files) {
          const parsedFile = presentFileEntrySchema.safeParse(rawFile)
          if (!parsedFile.success) continue
          const filePath = parsedFile.data.path?.trim() ?? ''
          if (filePath !== '') {
            const base = filePath.split(/[\\/]/).filter(segment => segment !== '').pop()
            return base !== undefined && base !== '' ? base : filePath
          }
          const description = parsedFile.data.description?.trim() ?? ''
          if (description !== '') return description
        }
      }
    }
  } catch (error: unknown) {
    // intentional-fallback: 解析失败按无摘要处理；present 的参数形状不是本读模型的契约。
    rethrowUnlessSyntaxError(error)
  }
  return null
}

/** 审批条目文案/token 构造（观察者与历史重建共用，保证跨源一致且不硬编码 UI 中文）。 */
function displayReasonLocales(raw: unknown): { zh?: string; en?: string; any?: string } {
  if (typeof raw === 'string') return raw.trim() === '' ? {} : { any: raw }
  if (raw === null || typeof raw !== 'object') return {}
  let zh: string | undefined
  let en: string | undefined
  let any: string | undefined
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value !== 'string' || value.trim() === '') continue
    if (key === 'zh') zh = value
    else if (key === 'en') en = value
    if (any === undefined) any = value
  }
  return {
    ...(zh === undefined ? {} : { zh }),
    ...(en === undefined ? {} : { en }),
    ...(any === undefined ? {} : { any }),
  }
}

/** BUG-1200：signoff reason 的原始串带 [metric]/[stance] 结构块——抽成 line/summary 的干净一行。 */
const ZH_COLON_CHAR = String.fromCharCode(0xff1a)

function cleanSignoffHeadline(source: string, separator: string): { readonly text: string; readonly detail: string } | null {
  const parsed = parseSignoffReason(source)
  const line = parsed.line.trim()
  const summary = parsed.summary.trim()
  const text = line !== '' && summary !== '' ? `${line}${separator}${summary}` : (line !== '' ? line : summary)
  return text === '' ? null : { text, detail: parsed.detail.trim() }
}

/**
 * `request_signoff` 审批的待拍板文案：displayReason（zh/en）优先，否则把 raw reason 解析成 line/summary，
 * 不把 `[metric]` / `[stance]` 内部结构标记与未本地化的 raw 串带到待拍板行（BUG-1200）。
 * 非 signoff 审批走原路径（调用方在本函数外分派）。
 */
function buildSignoffApprovalCopy(
  toolName: string,
  reason: string,
  displayReasonRaw: unknown,
): { readonly what: string; readonly detail?: string; readonly whatToken: AttentionWhatToken } {
  const locales = displayReasonLocales(displayReasonRaw)
  const zhSource = locales.zh ?? locales.any ?? (reason !== '' ? reason : locales.en)
  const enSource = locales.en ?? locales.any
  const zhClean = zhSource === undefined ? null : cleanSignoffHeadline(zhSource, ZH_COLON_CHAR)
  const enClean = enSource === undefined ? null : cleanSignoffHeadline(enSource, ': ')
  const cleanReason = zhClean?.text ?? enClean?.text ?? (reason !== '' ? reason : undefined)
  if (cleanReason === undefined) {
    return { what: attentionSummary(toolName), whatToken: { kind: 'approval', toolName } }
  }
  const enText = enClean?.text
  const detailExtra = zhClean?.detail ?? enClean?.detail ?? ''
  const full = `${toolName}: ${cleanReason}`
  return {
    what: attentionSummary(full),
    detail: detailExtra === '' ? full : `${full} — ${detailExtra}`,
    whatToken: {
      kind: 'approval',
      toolName,
      reason: cleanReason,
      ...(enText !== undefined && enText !== cleanReason ? { reasonEn: enText } : {}),
    },
  }
}

export function buildApprovalCopy(
  toolNameRaw: unknown,
  reasonRaw: unknown,
  displayReasonRaw?: unknown,
): { readonly what: string; readonly detail?: string; readonly whatToken: AttentionWhatToken } {
  if (typeof toolNameRaw !== 'string' || toolNameRaw === '') {
    return { what: '(tool name missing)', whatToken: { kind: 'approval-missing-tool' } }
  }
  const toolName = toolNameRaw
  const reason = typeof reasonRaw === 'string' ? reasonRaw.trim() : ''
  if (toolName === 'request_signoff') return buildSignoffApprovalCopy(toolName, reason, displayReasonRaw)
  const full = reason === '' ? toolName : `${toolName}: ${reason}`
  return {
    what: attentionSummary(full),
    ...(reason === '' ? {} : { detail: full }),
    whatToken: reason === '' ? { kind: 'approval', toolName } : { kind: 'approval', toolName, reason },
  }
}

/** 把 lead 事件流折成两类未截断条目（纯收集；每类上限与边界由调用方算）。 */
function collectStreamAttention(
  events: readonly AttentionEventLike[],
  leadSessionId: string,
  leadName: string,
): { readonly escalations: readonly AttentionItem[]; readonly completions: readonly AttentionItem[] } {
  const escalations: AttentionItem[] = []
  const completions: AttentionItem[] = []
  for (const event of events) {
    if (isMessage(event)) {
      const text = firstText(event.data.message.content)
      if (text.startsWith(ESCALATION_MARK)) {
        const body = text.slice(ESCALATION_MARK.length).trim()
        escalations.push({
          kind: 'escalation',
          who: event.data.message.senderName,
          what: body === '' ? '(empty)' : attentionSummary(body),
          ...(body === '' ? { whatToken: { kind: 'escalation-empty' } as const } : {}),
          ...(event.seq === undefined ? {} : { eventKey: event.seq }),
          time: event.time,
          jumpTo: leadSessionId,
        })
      }
    } else if (isToolCall(event) && event.data.name === PRESENT_TOOL_NAME) {
      const label = presentLabel(event.data.arguments)
      completions.push({
        kind: 'completion',
        who: leadName,
        what: attentionSummary(label === null ? 'Deliverable' : `Delivered: ${label}`),
        whatToken: { kind: 'completion', label },
        ...(event.seq === undefined ? {} : { eventKey: event.seq }),
        time: event.time,
        jumpTo: leadSessionId,
      })
    }
  }
  // UI-19：同会话同具名交付标签重复出现时保留最新一条（按原顺序去重），避免「刚完成」连刷两条相同通知；
  // 无标签兜底（label === null）彼此独立，不去重。
  const dedupedCompletions: AttentionItem[] = []
  const seenCompletionKeys = new Set<string>()
  for (let i = completions.length - 1; i >= 0; i -= 1) {
    const item = completions[i]
    if (item === undefined) continue
    const rawLabel = item.whatToken?.kind === 'completion' ? item.whatToken.label : item.what
    const normalizedLabel = typeof rawLabel === 'string' ? rawLabel.trim() : ''
    if (normalizedLabel !== '') {
      const key = `${item.jumpTo}\0${normalizedLabel}`
      if (seenCompletionKeys.has(key)) continue
      seenCompletionKeys.add(key)
    }
    dedupedCompletions.push(item)
  }
  dedupedCompletions.reverse()
  return { escalations, completions: dedupedCompletions }
}

export type StreamAttentionResult = Bounded<AttentionItem>

/**
 * lead 会话事件流 → 升级 + 完成 条目，并带回被每类上限截掉的条数（BUG-1217）。
 * @param events - follow 流累计的事件（快照 + 实时追加）。
 * @param leadSessionId - 事件流所属的 lead 会话（跳转目标）。
 * @param leadName - lead 显示名（完成通知的 who）。
 */
export function streamAttentionBounded(
  events: readonly AttentionEventLike[],
  leadSessionId: string,
  leadName: string,
): StreamAttentionResult {
  const { escalations, completions } = collectStreamAttention(events, leadSessionId, leadName)
  const items = [...escalations.slice(-STREAM_ITEM_CAP), ...completions.slice(-STREAM_ITEM_CAP)]
  const total = escalations.length + completions.length
  return boundedFromCount(items, total)
}

/**
 * 从审批载体（远端 `approval/request` 或会话事件 `approval/asked` / `approval/decided`）安全提取字段。
 * 非对象返回 null（防止畸形事件或远端 payload 在解引用时抛错中断流水线）。
 */
export function approvalFromPayload(
  payload: unknown,
): {
  readonly id?: string
  readonly callId?: string
  readonly toolName: unknown
  readonly reason: unknown
  readonly displayReason?: unknown
} | null {
  if (!isRecord(payload)) return null
  const id = typeof payload.id === 'string' && payload.id !== '' ? payload.id : undefined
  const callId = typeof payload.callId === 'string' && payload.callId !== '' ? payload.callId : undefined
  return {
    ...(id === undefined ? {} : { id }),
    ...(callId === undefined ? {} : { callId }),
    toolName: payload.toolName,
    reason: payload.reason,
    ...(payload.displayReason === undefined ? {} : { displayReason: payload.displayReason }),
  }
}

/**
 * 从 lead 会话事件流重建**仍挂起**的审批（历史可重建的部分）。
 *
 * 为什么需要（2026-11-21 BUG-288）：`waiting` 原只来自本页活体观察者（waterfall 仅在页面
 * 在场时登记），于是刷新页面 / 后开观察窗时，已挂起的审批在待办里凭空消失，空态还宣称
 * 「没有等你的事」。会话日志本身有 `approval/asked {id,toolName,reason?}` 与
 * `approval/decided {id,outcome}`，配对即可重建"问了但没答"的条目。
 *
 * @param events - lead 会话事件流（`session/follow` 累积）。
 * @param sessionId - 事件所属会话（= 一键跳转目标）。
 * @returns 按时间倒序的审批条目 + 被上限截掉的条数（BUG-320：第 6 条不能静默消失）。
 */
export function pendingApprovals(events: readonly AttentionEventLike[], sessionId: string): PendingApprovals {
  const asked = new Map<string, AttentionItem>()
  for (const event of events) {
    // DSH 审批严格限定在单轮 turn 内；崩溃/中断恢复只会补 turn/end，不会再有 approval/decided（BUG-436）。
    if (event.type === 'turn/end') {
      asked.clear()
      continue
    }
    const data = approvalFromPayload(event.data)
    if (data === null || data.id === undefined) continue
    if (event.type === 'approval/asked') {
      const copy = buildApprovalCopy(data.toolName, data.reason, data.displayReason)
      asked.set(data.id, {
        kind: 'approval',
        who: sessionId,
        id: data.id,
        ...(data.callId === undefined ? {} : { callId: data.callId }),
        what: copy.what,
        whatToken: copy.whatToken,
        ...(copy.detail === undefined ? {} : { detail: copy.detail }),
        time: event.time,
        jumpTo: sessionId,
      })
    } else if (event.type === 'approval/decided') {
      asked.delete(data.id)
    }
  }
  const sorted = [...asked.values()].sort((a, b) => b.time - a.time)
  const bounded = takeBounded(sorted, STREAM_ITEM_CAP)
  return { items: bounded.items, capped: bounded.capped }
}

/** 审批重建结果：条目 + 被 `STREAM_ITEM_CAP` 截掉多少（面板据此说「还有 N 条审批未显示」）。 */
export interface PendingApprovals {
  readonly items: readonly AttentionItem[]
  readonly capped: number
}

/**
 * 合并两源：**等人**（问询/审批挂起）在前、**告知**（升级/完成）在后，各段按时间倒序。
 * @param live - 远端观察者登记的挂起项。
 * @param streamItems - 流折条目。
 * @returns 面板条目序列。
 */
export function mergeAttention(
  live: readonly LivePending[],
  streamItems: readonly AttentionItem[],
): readonly AttentionItem[] {
  const byTimeDesc = (a: AttentionItem, b: AttentionItem): number => b.time - a.time
  const waiting: AttentionItem[] = live.map(entry => ({
    kind: entry.kind,
    who: entry.sessionId,
    what: entry.what,
    ...(entry.whatToken === undefined ? {} : { whatToken: entry.whatToken }),
    ...(entry.detail === undefined ? {} : { detail: entry.detail }),
    ...(entry.id === undefined ? {} : { id: entry.id }),
    ...(entry.callId === undefined ? {} : { callId: entry.callId }),
    time: entry.since,
    jumpTo: entry.sessionId,
  }))
  // 活体登记与「历史重建」可能指向同一条挂起（本页看着它发起、刷新后又能重建）——按**身份**去重，
  // 优先活体（它带真实 since）。按摘要去重会让两条同摘要的不同审批互相吞掉（BUG-299）。
  const seen = new Set(waiting.map(attentionItemKey))
  // 跨源身份（BUG-325 / BUG-388）：问询活体 id 合成而历史为 callId；实时审批 `approval/request` 常不带
  // `id` 而只带 `callId`，历史 `approval/asked` 同时带 `id` 与 `callId`。
  // 对 live ↔ history 之间：问询按内容 1:1 预算抵消；审批先按 `callId` 精确消重，既无 `id` 又无 `callId`
  // 的兜底活体审批再按内容 1:1 预算抵消，避免同一审批叠出两条又绝不塌缩不同 `callId`。
  const liveQuestionBudget = new Map<string, number>()
  const liveApprovalCallIds = new Set<string>()
  const liveApprovalContentBudget = new Map<string, number>()
  for (const item of waiting) {
    if (item.kind === 'question') {
      const qKey = questionContentKey(item)
      if (qKey !== null) liveQuestionBudget.set(qKey, (liveQuestionBudget.get(qKey) ?? 0) + 1)
    } else {
      if (item.callId !== undefined) {
        liveApprovalCallIds.add(approvalCallDedupKey(item.jumpTo, item.callId))
      } else if (item.id === undefined) {
        const aKey = questionContentKey(item)
        if (aKey !== null) liveApprovalContentBudget.set(aKey, (liveApprovalContentBudget.get(aKey) ?? 0) + 1)
      }
    }
  }
  // BUG-359：只在 **live ↔ history** 之间去重；历史流内部两条不同事件（同毫秒、同 kind）都保留。
  const rebuilt = streamItems.filter((item) => {
    const key = attentionItemKey(item)
    if (seen.has(key)) return false
    if (item.kind === 'question') {
      const qKey = questionContentKey(item)
      const budget = qKey === null ? 0 : (liveQuestionBudget.get(qKey) ?? 0)
      if (budget > 0 && qKey !== null) {
        liveQuestionBudget.set(qKey, budget - 1)
        return false
      }
    } else if (item.kind === 'approval') {
      if (item.callId !== undefined && liveApprovalCallIds.has(approvalCallDedupKey(item.jumpTo, item.callId))) {
        return false
      }
      const aKey = questionContentKey(item)
      const budget = aKey === null ? 0 : (liveApprovalContentBudget.get(aKey) ?? 0)
      if (budget > 0 && aKey !== null) {
        liveApprovalContentBudget.set(aKey, budget - 1)
        return false
      }
    }
    // 有强身份的条目（审批/问询 id）在历史流内部重复 = 同一条被重建两次，必须去重（BUG-357 复审 finding 4）；
    // 无 id 的 seq 条目键已逐事件唯一，重复保留是 BUG-359 要的（同毫秒两条不同事件）。
    if (item.id !== undefined) seen.add(key)
    return true
  })
  const rebuiltAsks = rebuilt.filter(item => item.kind === 'approval' || item.kind === 'question')
  const rebuiltNotices = rebuilt.filter(item => item.kind !== 'approval' && item.kind !== 'question')
  return [
    ...[...waiting, ...rebuiltAsks].sort(byTimeDesc),
    ...rebuiltNotices.sort(byTimeDesc),
  ]
}


/**
 * 一条注意力条目的去重身份（`mergeAttention` 与列表 React key 共用）。
 *
 * 有 `id` 时 = kind + 跳转会话 + id：**两条同摘要的不同审批是两条**（BUG-299）。
 * 无 `id` 的消息类（escalation/completion/question 的部分来源）退回 kind + 跳转会话 + 内容：
 * 这类事件没有稳定 id，内容就是它们的身份；不回退到时间，否则同一条 live/历史会因时间戳
 * 差几毫秒而重复。
 * @param item - 待办条目。
 * @returns 去重键。
 */
export function attentionItemKey(item: AttentionItem): string {
  // 无 id 的消息类：优先 callId，其次事件 seq（真实身份，BUG-359）；没有的旧流才退回毫秒时间。
  // **绝不回落到 `what`**——同文两条会撞 key（BUG-312 就是这么冒出来的）。
  if (item.id !== undefined) return `${item.kind}\u0000${item.jumpTo}\u0000#${item.id}`
  if (item.callId !== undefined) return `${item.kind}\u0000${item.jumpTo}\u0000call:${item.callId}`
  if (item.eventKey !== undefined) return `${item.kind}\u0000${item.jumpTo}\u0000@${String(item.eventKey)}`
  return `${item.kind}\u0000${item.jumpTo}\u0000${String(item.time)}`
}

/** 审批跨源 `callId` 键（live 缺 `id` 但带 `callId` ↔ history `approval/asked` 的 `callId`）。 */
function approvalCallDedupKey(jumpTo: string, callId: string): string {
  return `${jumpTo}\u0000${callId}`
}

/**
 * 问询的**跨源**内容键（只在 live↔history 之间用；源内仍按 id）。
 * BUG-1145：`what` 已被 attentionSummary 折叠并截到 160 字——两条前缀相同的不同问询会撞键。
 * 优先用未截断的 detail；只有摘要（被截断带省略号）时返回 null = 不可作身份（宁可不抵消，也不静默丢一条）。
 */
function questionContentKey(item: AttentionItem): string | null {
  if (item.detail !== undefined && item.detail !== '') return `${item.kind}\u0000${item.jumpTo}\u0000${item.detail}`
  if (item.what.length >= ATTENTION_SUMMARY_MAX && item.what.endsWith('…')) return null
  return `${item.kind}\u0000${item.jumpTo}\u0000${item.what}`
}

/** 类别 → Tag 色调（等人的醒目、告知的低调）。 */
export function attentionTone(kind: AttentionKind): 'info' | 'danger' | 'warning' | 'outline' {
  switch (kind) {
    case 'question': return 'warning'
    case 'approval': return 'danger'
    case 'escalation': return 'info'
    case 'completion': return 'outline'
  }
}

/** 问询工具的 wire 名（vendor `ask_user_question`）。 */
export const ASK_TOOL_NAME = 'ask_user_question'

/**
 * 从结构化问询载体（远端 `user-questions/request` 或已解析的 `ask_user_question` 参数）中安全提取有效问句（BUG-331）。
 * @param payload - 原始对象；非对象或 `questions` 非数组时返回空数组（不抛错）。
 * @returns 去空白后的有效问句列表。
 */
export function questionsFromPayload(payload: unknown): readonly string[] {
  if (!isRecord(payload) || !Array.isArray(payload.questions)) return []
  return payload.questions
    .map(item => (isRecord(item) && typeof item.question === 'string' ? item.question.trim() : ''))
    .filter(text => text !== '')
}

/**
 * 从 `tool/call` 的 arguments（JSON 字符串）里读问题清单（BUG-331：一次请求可以带多个问题）。
 * @param argumentsText - 工具的 arguments（JSON 字符串）。
 * @returns 全部有效问句；读不出给空数组。
 */
const questionItemSchema = z.object({ question: z.string() }).loose()
const questionsEnvelopeSchema = z.object({ questions: z.array(z.unknown()) }).loose()

export function questionListOf(argumentsText: string | undefined): readonly string[] {
  if (typeof argumentsText !== 'string' || argumentsText.trim() === '') return []
  try {
    const validated = questionsEnvelopeSchema.safeParse(JSON.parse(argumentsText))
    if (!validated.success) return []
    return validated.data.questions
      .map((item) => {
        const parsedItem = questionItemSchema.safeParse(item)
        return parsedItem.success ? parsedItem.data.question.trim() : ''
      })
      .filter(text => text !== '')
  } catch (error: unknown) {
    rethrowUnlessSyntaxError(error)
    return []
  }
}

/**
 * 问询条目的摘要与语义 token（观察者与历史重建共用）。
 * @param questions - 全部问句。
 * @returns `{ what, detail?, whatToken? }`；无问句时给占位 token 且无 detail。
 */
export function buildQuestionCopy(
  questions: readonly string[],
): { readonly what: string; readonly detail?: string; readonly whatToken?: AttentionWhatToken } {
  const first = questions[0]
  if (first === undefined) return { what: '(question missing)', whatToken: { kind: 'question-missing' } }
  if (questions.length === 1) {
    return { what: attentionSummary(first), detail: first }
  }
  const what = attentionSummary(`${first} (${String(questions.length)} questions)`)
  const detail = questions.map((text, i) => `${String(i + 1)}. ${text}`).join('\n')
  return { what, detail, whatToken: { kind: 'question-multi', first, count: questions.length } }
}

/**
 * 从会话历史重建**仍挂着**的问询（BUG-319）：问询在日志里是 `ask_user_question` 的 `tool/call`，
 * 答案以同 `callId` 的 `tool/result` 落回——没有配对结果的就是「问了没答」。
 *
 * 为什么必须有这条：问询的活体登记只覆盖本页在场期，刷新后审批能重建、问询却消失，
 * 于是「等你处理」少了半张清单（官方问询卡还在该会话里，但待办聚合面不再指向它）。
 * @param events - 会话事件流。
 * @param sessionId - 事件所属会话（= 跳转目标）。
 * @returns 挂起问询（按时间倒序）。
 */
export function pendingQuestions(events: readonly AttentionEventLike[], sessionId: string): readonly AttentionItem[] {
  const open = new Map<string, AttentionItem>()
  // BUG-557：区分「等结果」与「已转入跨回合定时等待」——后者由 tool/result(pending) 标记，
  // 允许跨 turn/end 保活到 user-question-reply；前者随回合结束即死。
  const continued = new Set<string>()
  for (const event of events) {
    const data = event.data as (SessionEventDataLike & { arguments?: unknown }) | null
    if (typeof data !== 'object' || data === null) continue
    if (event.type === 'tool/call' && data.name === ASK_TOOL_NAME && typeof data.callId === 'string' && data.callId !== '') {
      const copy = buildQuestionCopy(questionListOf(typeof data.arguments === 'string' ? data.arguments : undefined))
      open.set(data.callId, {
        kind: 'question',
        who: sessionId,
        id: data.callId,
        what: copy.what,
        ...(copy.whatToken === undefined ? {} : { whatToken: copy.whatToken }),
        ...(copy.detail === undefined ? {} : { detail: copy.detail }),
        time: event.time,
        jumpTo: sessionId,
      })
      continue
    }
    // 严格按 DSH v4 真实事件契约结算（BUG-432）：
    // ① 非 pending / 非 TOOL_OUTCOME_UNKNOWN 的 `tool/result`（读 `data.message.toolCallId`）；
    // ② 定时超时后的延迟回答：`user/message`（`source.kind === 'user-question-reply'` + `source.callId`）；
    // ③ BUG-557：回合结束清算尚未出结果的 `open` 问询（用户中断/异常终止），只留 `continued`。
    if (event.type === 'turn/end') {
      for (const callId of open.keys()) {
        if (!continued.has(callId)) open.delete(callId)
      }
      continue
    }
    if (event.type === 'tool/result') {
      const callId = toolResultCallId(data)
      if (callId !== '') {
        if (isPendingQuestionResult(data)) continued.add(callId)
        else open.delete(callId)
      }
      continue
    }
    if (event.type === 'user/message') {
      const replyId = questionReplyCallId(data)
      if (replyId !== '') open.delete(replyId)
      continue
    }
  }
  if (open.size === 0 && sessionId.startsWith('duty-')) {
    const fallback = dutyTextFallback(events, sessionId)
    if (fallback !== undefined) open.set(fallback.id, fallback)
  }
  return [...open.values()].sort((a, b) => b.time - a.time)
}

/** The S1-accepted text fallback: a duty turn's last completed assistant text names the owner. */
function dutyTextFallback(
  events: readonly AttentionEventLike[],
  sessionId: string,
): (AttentionItem & { readonly id: string }) | undefined {
  let text: string | undefined
  let time = 0
  let id = ''
  for (const event of events) {
    if (event.type === 'user/message') {
      text = undefined
      continue
    }
    if (event.type === 'assistant/message') {
      const data = isRecord(event.data) ? event.data : undefined
      const message = data !== undefined && isRecord(data.message) ? data.message : undefined
      const content = message?.content
      const parts = Array.isArray(content)
        ? content.filter(isRecord)
          .filter(block => block.type === 'text' && typeof block.text === 'string')
          .map(block => String(block.text))
        : []
      const candidate = parts.join('\n').trim()
      if (candidate === '') continue
      text = candidate
      time = event.time
      id = typeof message?.id === 'string' ? message.id : `text-fallback:${String(event.seq ?? event.time)}`
      continue
    }
    if (event.type === 'turn/end' && text !== undefined) {
      const data = isRecord(event.data) ? event.data : undefined
      const reason = data !== undefined && isRecord(data.reason) ? data.reason : undefined
      if (reason?.kind !== 'completed') text = undefined
    }
  }
  if (text === undefined) return undefined
  if (!dutyNeedsOwnerText(text)) return undefined
  return {
    kind: 'question',
    who: sessionId,
    id: `text-fallback:${id}`,
    what: attentionSummary(text),
    detail: text,
    time,
    jumpTo: sessionId,
  }
}

/**
 * 「等你处理」的完整重建（BUG-319）：审批 + 问询一起回来，再按同一上限截断并报出被截条数。
 * @param events - 会话事件流。
 * @param sessionId - 事件所属会话。
 * @returns 挂起项（审批在前、问询在后，各自按时间倒序）+ 被截条数。
 */
export function pendingAsks(events: readonly AttentionEventLike[], sessionId: string): PendingApprovals {
  const approvals = pendingApprovals(events, sessionId)
  const questions = pendingQuestions(events, sessionId)
  const merged = [...approvals.items, ...questions].sort((a, b) => b.time - a.time)
  const bounded = takeBounded(merged, STREAM_ITEM_CAP)
  return { items: bounded.items, capped: approvals.capped + bounded.capped }
}

/**
 * 注意力读取的**全部边界**（BUG-327/328/330 的收口点）。
 *
 * 上一轮把边界「沿管线传」却传成三个变量、各自被部分消费：当前会话的 `capped` 没人读、
 * 空态只认三个边界、字段名在 question 并入后仍叫 approvals。这里收成一个对象：
 * **一处计算、一处渲染、一处决定空态**——组合起来就不会漏。
 */
export interface AttentionBoundaries {
  /** 本会话事件流被 `MAX_EVENTS` 截断（窗口外的旧事项可能没被看见）。 */
  readonly eventsTruncated: boolean
  /** BUG-1187：follow 打开快照被 vendor 的消息窗口截断（hasMore）——与内存事件窗是两种边界。 */
  readonly snapshotTruncated?: boolean
  /** BUG-1186：跨会话历史扫描在途——「没读到」不得说成「没有」。 */
  readonly loading?: boolean
  /** 候选会话：`null` = 工作区未就绪（fail-closed，一个都没扫）；否则给出总数与被截掉多少。 */
  readonly candidates: { readonly total: number; readonly capped: number } | null
  /** 本会话 + 跨会话合计的「待你处理」被上限截掉多少条（审批与问询合计）。 */
  readonly asksCapped: number
  /** 跨会话历史是否有会话的窗口被截断。 */
  readonly window: 'none' | 'some'
  /** 跨会话历史读取失败的会话数。 */
  readonly failed: number
  /** BUG-946：本会话 follow 流失败（streamError）——空态不得说「没有」。 */
  readonly streamError?: boolean
  /** BUG-1217：本会话升级/完成通知被每类上限截掉的条数（0 或缺省 = 没截）。 */
  readonly streamCapped?: number
  /** BUG-1249：子代理历史扫描目标被总上限截掉的个数（0 或缺省 = 没截）。 */
  readonly subagentsCapped?: number
}

/**
 * 是否需要告诉用户「这次没看全」。
 *
 * 空态只能用 `!hasBoundary(...)` 当条件——否则「只扫了一部分」会被说成「什么都没有」。
 * @param boundaries - 上文的边界对象。
 * @returns 任一维度异常 = true。
 */
export function hasBoundary(boundaries: AttentionBoundaries): boolean {
  return boundaries.eventsTruncated
    || boundaries.snapshotTruncated === true
    || boundaries.loading === true
    || boundaries.candidates === null
    || boundaries.candidates.capped > 0
    || boundaries.asksCapped > 0
    || boundaries.window === 'some'
    || boundaries.failed > 0
    || boundaries.streamError === true
    || (boundaries.streamCapped ?? 0) > 0
    || (boundaries.subagentsCapped ?? 0) > 0
}

/** 单会话上限文案里的数字（与 `STREAM_ITEM_CAP` 同源，不在面板里写死）。 */
export const ASKS_CAP = STREAM_ITEM_CAP

/**
 * 「待你拍板」只算 approval/question/escalation——completion 是完成通知，不是决策（BUG-1256）。
 * @param items - 注意力条目（可只带 kind）。
 * @returns 待拍板条数。
 */
export function pendingDecisionCount(items: readonly Pick<AttentionItem, 'kind'>[]): number {
  let count = 0
  for (const item of items) {
    if (item.kind !== 'completion') count += 1
  }
  return count
}
