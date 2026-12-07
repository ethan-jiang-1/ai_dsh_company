/**
 * 全局公司 Toast 通知（`shell.overlay` list 槽，L0 增量）。
 * 通过 `@deepseek-ai/dsh-client-store` 的 `createSnapshotStore` 驱动，切出主对话至全局面板不丢失。
 */
import type { ReactNode } from 'react'
import { createSnapshotStore, type ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { Toast } from '@deepseek-ai/dsh-client-ui-primitives'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { COMPANY_NS } from '../locales.ts'

export interface CompanyToastAction {
  readonly label: string
  readonly prefix?: string
  readonly onClick: () => void
}

export interface CompanyToastOptions {
  readonly tone?: 'success'
  readonly holdMs?: number
  readonly actions?: readonly CompanyToastAction[]
}

export interface CompanyToastState {
  readonly seq: number
  readonly text: string
  readonly tone?: 'success'
  readonly holdMs?: number
  readonly actions?: readonly CompanyToastAction[]
}

export interface CompanyToastSource {
  readonly store: ObservableSnapshot<CompanyToastState | null>
  readonly notify: (text: string, toneOrOptions?: 'success' | CompanyToastOptions) => number
  readonly dismiss: (expectedSeq?: number) => void
}

/** 创建公司全局通知仓；使用 `.set()` 更新状态（DSH SnapshotStore 契约）。 */
export function createCompanyToastSource(): CompanyToastSource {
  const store = createSnapshotStore<CompanyToastState | null>(null)
  let seq = 0
  return {
    store,
    notify(text, toneOrOptions) {
      seq += 1
      const currentSeq = seq
      const opts: CompanyToastOptions = typeof toneOrOptions === 'string'
        ? { tone: toneOrOptions }
        : (toneOrOptions ?? {})
      store.set({
        seq: currentSeq,
        text,
        ...(opts.tone === undefined ? {} : { tone: opts.tone }),
        ...(opts.holdMs === undefined ? {} : { holdMs: opts.holdMs }),
        ...(Array.isArray(opts.actions) && opts.actions.length > 0 ? { actions: opts.actions } : {}),
      })
      return currentSeq
    },
    dismiss(expectedSeq?: number) {
      if (expectedSeq !== undefined && store.getSnapshot()?.seq !== expectedSeq) return
      store.set(null)
    },
  }
}

export interface CompanyToastInjected {
  readonly hooks: { readonly toastState: ObservableSnapshot<CompanyToastState | null> }
  readonly dismiss: (expectedSeq?: number) => void
}

export type CompanyToastOverlayProps =
  PropsRuntime<'shell.overlay'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<CompanyToastInjected>

/** 在 `shell.overlay` 上挂载 DSH 原生 Toast（Portal 至 document.body；原生支持 `actions` 一键撤销）。 */
export function CompanyToastOverlay({ useToastState, dismiss }: CompanyToastOverlayProps): ReactNode {
  const current = useToastState((state: CompanyToastState | null) => state)
  if (current === null) return null
  const seq = current.seq
  return (
    <div data-company-toast-host="">
      <Toast
        key={`company-toast-${String(seq)}`}
        text={current.text}
        {...(current.tone === undefined ? {} : { tone: current.tone })}
        {...(current.holdMs === undefined ? {} : { holdMs: current.holdMs })}
        {...(current.actions === undefined ? {} : { actions: current.actions as { label: string; prefix?: string; onClick: () => void }[] })}
        onDone={() => { dismiss(seq) }}
      />
    </div>
  )
}
