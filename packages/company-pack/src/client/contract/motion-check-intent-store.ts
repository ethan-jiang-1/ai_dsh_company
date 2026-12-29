/**
 * 一次性「打开动议卷宗并自动执行合一交付前复核」意图槽位（UX-03）。
 *
 * 由输入框左侧 `交付前检查 ▾ → 交付前复核` 在命中当前会话 `pulse.activeMotionSlug` 时写入，
 * `MotionDossierTab` 加载就绪后消费并自动跑完 `/req` + `/prd` + `/delivery` 合一复核。
 * 底层基于 `createScopedStore`，按插件实例隔离（禁模块级单例）。
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createScopedStore } from './scoped-store.ts'

export interface MotionCheckIntent {
  readonly id: number
  readonly sessionId: SessionId
  readonly slug: string
}

export interface MotionCheckIntentStore {
  publish(input: { readonly sessionId: SessionId; readonly slug: string }): MotionCheckIntent
  get(): MotionCheckIntent | null
  consume(id: number): void
  clear(): void
  subscribe(listener: () => void): () => void
}

const DEFAULT_SCOPE = 'motion-check-intent'

export function createMotionCheckIntentStore(): MotionCheckIntentStore {
  let seq = 0
  const store = createScopedStore<MotionCheckIntent | null>(null)
  return {
    publish(input) {
      const next: MotionCheckIntent = {
        id: ++seq,
        sessionId: input.sessionId,
        slug: input.slug,
      }
      store.set(next, DEFAULT_SCOPE)
      return next
    },
    get: () => store.get(DEFAULT_SCOPE),
    consume(id) {
      const current = store.get(DEFAULT_SCOPE)
      if (current?.id !== id) return
      store.reset(DEFAULT_SCOPE)
    },
    clear() {
      store.reset(DEFAULT_SCOPE)
    },
    subscribe(listener) {
      return store.subscribe(listener)
    },
  }
}
