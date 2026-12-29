/**
 * 全局公司 Toast 通知（`shell.overlay` list 槽，L0 增量）。
 * 通过 `@deepseek-ai/dsh-client-store` 的 `createSnapshotStore` 驱动，切出主对话至全局面板不丢失。
 */
import { Fragment, useEffect, useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { createSnapshotStore, type ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import { IconCheckCircleOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type { COMPANY_NS } from '../locales.ts'
import { cx } from '../contract/cx.ts'
import s from './company-toast.module.css'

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

const DEFAULT_TOAST_HOLD_MS = 3000
const TOAST_FADE_MS = 1000

function CompanyToastBanner({
  toast,
  dismiss,
}: {
  readonly toast: CompanyToastState
  readonly dismiss: (expectedSeq?: number) => void
}): ReactNode {
  const holdMs = toast.holdMs ?? DEFAULT_TOAST_HOLD_MS
  const seq = toast.seq
  const latestDismiss = useRef(dismiss)
  useLayoutEffect(() => { latestDismiss.current = dismiss }, [dismiss])
  useEffect(() => {
    const timer = setTimeout(() => { latestDismiss.current(seq) }, holdMs + TOAST_FADE_MS)
    return () => { clearTimeout(timer) }
  }, [holdMs, seq])
  return createPortal(
    <div
      className={cx(s['wk-company-toast'])}
      role="alert"
      data-company-toast=""
      style={{ '--wk-toast-hold': `${String(holdMs)}ms` } as CSSProperties}
    >
      {toast.tone === 'success' ? (
        <span className={cx(s['wk-company-toast-icon'], s['wk-company-toast-icon-success'])} aria-hidden="true">
          <IconCheckCircleOutlineRegular />
        </span>
      ) : null}
      <span className={cx(s['wk-company-toast-text'])}>
        {toast.text}
        {toast.actions?.map(action => (
          <Fragment key={action.label}>
            {action.prefix}
            <button type="button" className={cx(s['wk-company-toast-action'])} onClick={action.onClick}>
              {action.label}
            </button>
          </Fragment>
        ))}
      </span>
    </div>,
    document.body,
  )
}

/** 在 `shell.overlay` 上挂载底部居中公司 Toast（Portal 至 document.body，避开 HQ 标题栏；原生支持 `actions` 一键撤销）。 */
export function CompanyToastOverlay({ useToastState, dismiss }: CompanyToastOverlayProps): ReactNode {
  const current = useToastState((state: CompanyToastState | null) => state)
  if (current === null) return null
  return (
    <div data-company-toast-host="">
      <CompanyToastBanner
        key={`company-toast-${String(current.seq)}`}
        toast={current}
        dismiss={dismiss}
      />
    </div>
  )
}
