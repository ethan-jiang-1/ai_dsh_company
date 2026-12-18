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
    if (event?.type !== 'user/message') continue
    const data = isRecord(event.data) ? event.data : undefined
    const source = isRecord(data?.source) ? data.source : undefined
    if (source?.kind !== 'company-consult') continue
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
  if (/(?:无需|不需要|不用|不必)[^。\n]{0,8}(?:本人|owner)/iu.test(flat)) return false
  return /(?:需要?|请|待|等|由|交|向)[^。\n]{0,18}(?:本人|owner)[^。\n]{0,28}(?:签核|决定|确认|批准|拍板|作答|处理|指示|回复|保存|写入?|补充?)/iu.test(flat)
    || /(?:本人|owner)[^。\n]{0,12}(?:决定|签核|确认|批准|拍板|作答|处理)/iu.test(flat)
}

/** Find the last company consult whose completed assistant text named the owner (text fallback). */
export function ownerTextFallbackOrigin(events: readonly DutyOwnerAnswerEventLike[]): DutyOwnerAnswerOrigin | undefined {
  let origin: DutyOwnerAnswerOrigin | undefined
  let lastText: string | undefined
  for (const event of events) {
    if (event.type === 'user/message') {
      const data = isRecord(event.data) ? event.data : undefined
      const source = isRecord(data?.source) ? data.source : undefined
      if (source?.kind === 'company-consult'
        && typeof source.from === 'string'
        && typeof source.threadKey === 'string'
        && typeof source.consultId === 'string') {
        origin = { from: source.from, threadKey: source.threadKey, consultId: source.consultId }
      }
      lastText = undefined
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
