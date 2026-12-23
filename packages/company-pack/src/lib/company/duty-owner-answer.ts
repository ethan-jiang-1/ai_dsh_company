/**
 * Pure link from a late owner-question reply to the company consult that asked
 * it. The duty session history holds the `ask_user_question` call and the
 * preceding `company-consult` user message; a new consult may arrive after the
 * ask, so the link must be keyed by callId, not "the last consult".
 */
import { isRecord } from '../shared/guards.ts'

export interface DutyOwnerAnswerOrigin {
  readonly from: string
  readonly threadKey: string
  readonly consultId: string
}

export interface DutyOwnerAnswerEventLike {
  readonly seq?: number
  readonly type?: string
  readonly data?: unknown
}

export function ownerAnswerOrigin(
  events: readonly DutyOwnerAnswerEventLike[],
  callId: string,
): DutyOwnerAnswerOrigin | undefined {
  let askIndex = -1
  for (let i = 0; i < events.length; i += 1) {
    const event = events[i]
    if (event?.type !== 'tool/call') continue
    const data = isRecord(event.data) ? event.data : undefined
    if (data?.name === 'ask_user_question' && data.callId === callId) askIndex = i
  }
  if (askIndex < 0) return undefined
  for (let i = askIndex - 1; i >= 0; i -= 1) {
    const event = events[i]
    // BUG-823：遇到 turn/end 或普通非 consult 用户消息立即终止回溯，避免私人问题串回旧 consult。
    if (event?.type === 'turn/end') return undefined
    if (event?.type !== 'user/message') continue
    const data = isRecord(event.data) ? event.data : undefined
    const source = isRecord(data?.source) ? data.source : undefined
    // BUG-838：真实 DSH 每轮会注入 time-context / runtime-context 等合成 user/message；
    // 只有明确 source.kind==='user' 才代表私人人类轮次，合成上下文不得终止回溯。
    if (source?.kind !== 'company-consult') {
      if (source?.kind === 'user') return undefined
      continue
    }
    if (typeof source.from !== 'string' || typeof source.threadKey !== 'string' || typeof source.consultId !== 'string') {
      return undefined
    }
    return { from: source.from, threadKey: source.threadKey, consultId: source.consultId }
  }
  return undefined
}

/** Detect the accepted S1 text fallback ("final text names the owner as decision maker"). */
export function dutyNeedsOwnerText(text: string): boolean {
  const flat = text.replace(/\s+/gu, ' ').trim()
  if (flat === '') return false
  // BUG-1043 / BUG-1069：按句与转折连词切分，并仅剥离被否定的前缀分句，既防止“无需本人签核，但需要本人批准”误判 false，也保留“需要本人先了解背景，再签核”跨逗号主谓连接。
  const segments = flat
    .split(/[。\n；;]+|(?:[，,]\s*)?(?:但是?|不过)/u)
    .map(part => part.trim())
    .filter(Boolean)
  for (const rawClause of segments) {
    const clause = rawClause.replace(/(?:无需|不需要|不用|不必)[^，,]{0,8}(?:本人|owner)[^，,]*(?:[，,]\s*|$)/giu, '').trim()
    if (clause === '') continue
    // BUG-823：排除过去时确认分句（如“已记录 CFO 本人批准…”），但不得吞掉含待办指示词的分句。
    const hasPendingCue = /(?:需要?|请|待|等|由|交|向|仍需|还需|尚需|等待)[^，,]{0,18}(?:本人|owner)/iu.test(clause)
    if (!hasPendingCue && /(?:已|已经)(?:记录|保存|确认|批准|签核|拍板|完成|收到|回复)[^，,]{0,18}(?:本人|owner)/iu.test(clause)) {
      continue
    }
    if (
      /(?:需要?|请|待|等|由|交|向)[^，,]{0,18}(?:本人|owner).{0,28}(?:签核|决定|确认|批准|拍板|作答|处理|指示|回复|保存|写入?|补充?)/iu.test(clause)
      || /(?:本人|owner)[^，,]{0,12}(?:决定|签核|确认|批准|拍板|作答|处理)/iu.test(clause)
    ) {
      return true
    }
  }
  return false
}

/** Find the last company consult whose completed assistant text named the owner (text fallback). */
export function ownerTextFallbackOrigin(events: readonly DutyOwnerAnswerEventLike[]): DutyOwnerAnswerOrigin | undefined {
  let origin: DutyOwnerAnswerOrigin | undefined
  let lastText: string | undefined
  for (const event of events) {
    if (event.type === 'user/message') {
      const data = isRecord(event.data) ? event.data : undefined
      const source = isRecord(data?.source) ? data.source : undefined
      if (source?.kind === 'company-consult') {
        // BUG-972：进入新 company-consult 必须同步清空旧 lastText，防止上轮文本错路由到新 consultId/席位。
        lastText = undefined
        if (typeof source.from === 'string'
          && typeof source.threadKey === 'string'
          && typeof source.consultId === 'string') {
          origin = { from: source.from, threadKey: source.threadKey, consultId: source.consultId }
        } else {
          origin = undefined
        }
      } else if (source?.kind === 'user') {
        // BUG-823：普通非 consult 人类轮次清空旧 origin，杜绝私人后续讨论外泄给远端席位。
        origin = undefined
        lastText = undefined
      }
      // BUG-838：合成 time-context/runtime-context 等消息忽略，不得清掉本轮 consult origin。
      continue
    }
    if (event.type === 'assistant/message') {
      const text = assistantText(event.data)
      if (text !== undefined) lastText = text
      continue
    }
    if (event.type === 'turn/end' && lastText !== undefined) {
      const data = isRecord(event.data) ? event.data : undefined
      const reason = isRecord(data?.reason) ? data.reason : undefined
      if (reason?.kind !== 'completed') lastText = undefined
    }
  }
  return origin !== undefined && lastText !== undefined && dutyNeedsOwnerText(lastText) ? origin : undefined
}

function assistantText(data: unknown): string | undefined {
  const record = isRecord(data) ? data : undefined
  const message = record !== undefined && isRecord(record.message) ? record.message : undefined
  const content = message?.content
  if (!Array.isArray(content)) return undefined
  const text = content.filter(isRecord)
    .filter(block => block.type === 'text' && typeof block.text === 'string')
    .map(block => String(block.text))
    .join('\n')
    .trim()
  return text === '' ? undefined : text
}
