/**
 * 上下文发起培养的轻量一次性意图槽位（BUG-398）。
 *
 * `AssistantCultivateAction` / `DeliverableFinalDocActions` 跳转至 HQ 或培养板时写入上下文
 * （`messageId` / `filePath`），由 `CultivationCompose` 消费后自动展开表单并预填参考背景。
 */
export type ComposeIntentTarget = 'hq' | 'sidebar'

export interface ComposeIntent {
  readonly id: number
  readonly sessionId?: string
  readonly parentSessionId?: string
  readonly mode?: 'continuable' | 'one-shot' | 'unknown'
  readonly roleId?: string
  readonly messageId?: string
  readonly filePath?: string
  readonly expectation?: string
  readonly body?: string
  readonly work?: string
  readonly sceneText?: string
  readonly target?: ComposeIntentTarget
}

export type ComposeIntentOutcome =
  | { readonly id: number; readonly ok: true; readonly messageId?: string }
  | { readonly id: number; readonly ok: false; readonly messageId?: string; readonly problem: string }

export type ComposeIntentPayload = Omit<ComposeIntent, 'id'>

export interface ComposeIntentStore {
  publish(context?: ComposeIntentPayload): ComposeIntent
  get(): ComposeIntent | null
  peekNextId?(): number
  consume(id: number): void
  clear(): void
  subscribe(listener: () => void): () => void
  reportOutcome?(outcome: ComposeIntentOutcome): void
  subscribeOutcome?(listener: (outcome: ComposeIntentOutcome) => void): () => void
}

function cleanText(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed ? trimmed : undefined
}

export function createComposeIntentStore(): ComposeIntentStore {
  let seq = 0
  let current: ComposeIntent | null = null
  const listeners = new Set<() => void>()
  const outcomeListeners = new Set<(outcome: ComposeIntentOutcome) => void>()
  const emit = (): void => {
    for (const listener of listeners) listener()
  }
  return {
    publish(context) {
      const sessionId = cleanText(context?.sessionId)
      const parentSessionId = cleanText(context?.parentSessionId)
      const roleId = cleanText(context?.roleId)
      const messageId = cleanText(context?.messageId)
      const filePath = cleanText(context?.filePath)
      const expectation = cleanText(context?.expectation)
      const body = cleanText(context?.body)
      const work = cleanText(context?.work)
      const sceneText = cleanText(context?.sceneText)
      const next: ComposeIntent = {
        id: ++seq,
        ...(sessionId === undefined ? {} : { sessionId }),
        ...(parentSessionId === undefined ? {} : { parentSessionId }),
        ...(context?.mode === undefined ? {} : { mode: context.mode }),
        ...(roleId === undefined ? {} : { roleId }),
        ...(messageId === undefined ? {} : { messageId }),
        ...(filePath === undefined ? {} : { filePath }),
        ...(expectation === undefined ? {} : { expectation }),
        ...(body === undefined ? {} : { body }),
        ...(work === undefined ? {} : { work }),
        ...(sceneText === undefined ? {} : { sceneText }),
        ...(context?.target === undefined ? {} : { target: context.target }),
      }
      current = next
      emit()
      return next
    },
    get: () => current,
    peekNextId: () => seq + 1,
    consume(id) {
      if (current?.id !== id) return
      current = null
      emit()
    },
    clear() {
      if (current === null) return
      current = null
      emit()
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    reportOutcome(outcome) {
      for (const listener of Array.from(outcomeListeners)) listener(outcome)
    },
    subscribeOutcome(listener) {
      outcomeListeners.add(listener)
      return () => { outcomeListeners.delete(listener) }
    },
  }
}
