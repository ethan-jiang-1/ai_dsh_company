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
  | { readonly type: 'user/message'; readonly id: string }
  | { readonly type: 'assistant/message'; readonly turn: number; readonly content: readonly DutyContentBlock[] }
  | { readonly type: 'turn/end'; readonly turn: number; readonly reason: string }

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

  constructor(private readonly messageId: string) {}

  /** Observed turn that contains the consult message, once admitted. */
  get turn(): number | undefined {
    return this.consultTurn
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
