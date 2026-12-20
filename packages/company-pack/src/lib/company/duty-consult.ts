/**
 * Pure duty consult attribution (S1): a consult answer belongs only to the
 * turn whose user message carries the consult message id. Later owner turns,
 * stale assistant text, blocked/aborted turns and empty output never fall
 * back to an earlier answer.
 */

export interface DutyContentBlock {
  readonly type: string
  readonly text?: string
}

export type DutyConsultEvent =
  | { readonly type: 'turn/start'; readonly turn: number }
  | { readonly type: 'user/message'; readonly id: string; readonly questionReplyCallId?: string }
  | { readonly type: 'assistant/message'; readonly turn: number; readonly content: readonly DutyContentBlock[] }
  | { readonly type: 'turn/end'; readonly turn: number; readonly reason: string }
  | { readonly type: 'tool/result'; readonly callId: string; readonly pending: boolean; readonly turn?: number; readonly toolName?: string }

export type DutyConsultOutcome =
  | { readonly kind: 'completed'; readonly text: string }
  | { readonly kind: 'empty' }
  | { readonly kind: 'blocked' }
  | { readonly kind: 'aborted' }
  | { readonly kind: 'error' }

/** Observe one agent session's events; the result settles exactly once. */
export class DutyConsultTracker {
  private currentTurn: number | undefined
  private consultTurn: number | undefined
  private lastText: string | undefined
  private outcome: DutyConsultOutcome | undefined
  private readonly pendingQuestionCallIds = new Set<string>()

  constructor(private readonly messageId: string) {}

  /** Observed turn that contains the consult message, once admitted. */
  get turn(): number | undefined {
    return this.consultTurn
  }

  /** Timed `ask_user_question` calls that returned pending in this consult turn. */
  get pendingOwnerQuestions(): readonly string[] {
    return [...this.pendingQuestionCallIds]
  }

  /** Feed one event; returns the terminal outcome or undefined. */
  observe(event: DutyConsultEvent): DutyConsultOutcome | undefined {
    if (this.outcome !== undefined) return this.outcome
    switch (event.type) {
      case 'turn/start':
        this.currentTurn = event.turn
        break
      case 'user/message':
        if (this.consultTurn === undefined && event.id === this.messageId) this.consultTurn = this.currentTurn
        if (event.questionReplyCallId !== undefined) this.pendingQuestionCallIds.delete(event.questionReplyCallId)
        break
      case 'assistant/message':
        if (this.consultTurn !== undefined && event.turn === this.consultTurn) {
          const text = contentText(event.content)
          if (text.trim() !== '') this.lastText = text
        }
        break
      case 'turn/end':
        if (this.consultTurn !== undefined && event.turn === this.consultTurn) {
          this.outcome = outcomeFor(event.reason, this.lastText)
        }
        break
      case 'tool/result':
        // BUG-823：仅收本轮 consultTurn 内真实 ask_user_question 的挂起结果。
        if (
          event.pending
          && this.consultTurn !== undefined
          && (event.turn !== undefined ? event.turn === this.consultTurn : true)
          && (event.toolName !== undefined ? event.toolName === 'ask_user_question' : true)
        ) {
          this.pendingQuestionCallIds.add(event.callId)
        }
        break
    }
    return this.outcome
  }
}

function outcomeFor(reason: string, lastText: string | undefined): DutyConsultOutcome {
  if (reason === 'completed') return lastText === undefined ? { kind: 'empty' } : { kind: 'completed', text: lastText }
  if (reason === 'blocked') return { kind: 'blocked' }
  if (reason === 'aborted') return { kind: 'aborted' }
  return { kind: 'error' }
}

function contentText(content: readonly DutyContentBlock[]): string {
  const parts: string[] = []
  for (const block of content) {
    if (block.type === 'text' && typeof block.text === 'string') parts.push(block.text)
  }
  return parts.join('\n')
}
