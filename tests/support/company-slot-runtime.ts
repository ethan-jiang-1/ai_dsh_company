/**
 * Shared DSH-native SlotTestRuntime helper for `tests/client/**`.
 *
 * Wraps `@deepseek-ai/dsh-client-test-runtime` (`SlotTestRuntime.create()`) + real `LocaleRuntime`
 * (registered with `COMPANY_NS` zh/en dictionaries and wired into both `ctx.provide('locale', ...)`
 * and `slots.installLocale(...)`) plus real Cordis `ctx.provide(...)` helpers for common shell services.
 * Zero fake SlotRegistry or fake Cordis Context implementations.
 */
import { Context, type Context as ClientContext, type Plugin } from '@deepseek-ai/cordis'
import { act } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import {
  SlotTestRuntime,
  allowAllAccess,
  contextMenuHook,
  StaticRemoteAccess,
  staticAccessPlugin,
  type FeatureHandle,
} from '@deepseek-ai/dsh-client-test-runtime'
export { allowAllAccess, contextMenuHook, StaticRemoteAccess, staticAccessPlugin }
import { COMPANY_NS, en as companyEn, zh as companyZh, type CompanyKey, type CompanyT } from '../../packages/company-pack/src/client/locales.ts'

/** Create a real DSH `LocaleRuntime` registered with the company `zh`/`en` dictionaries. */
export function createCompanyLocaleRuntime(initialLocale: 'zh' | 'en' = 'zh'): {
  readonly locale: LocaleRuntime
  readonly t: CompanyT
} {
  const locale = new LocaleRuntime(new Context())
  locale.register(COMPANY_NS, { zh: companyZh, en: companyEn })
  locale.setLocale(initialLocale)
  return { locale, t: locale.bind(COMPANY_NS) }
}

/** Return a real DSH `LocaleRuntime`-backed translator for the requested company dictionary. */
export function translateWithLocaleRuntime(dict: Readonly<Record<CompanyKey, string>>): CompanyT {
  if (dict === companyZh) return createCompanyLocaleRuntime('zh').t
  if (dict === companyEn) return createCompanyLocaleRuntime('en').t
  const locale = new LocaleRuntime(new Context())
  locale.register(COMPANY_NS, { zh: dict, en: dict })
  locale.setLocale('zh')
  return locale.bind(COMPANY_NS)
}

export interface ProvidedSidebarRight {
  readonly mounted: ObservableSnapshot<SessionId | undefined>
  readonly openTab: (id: string) => void
  readonly openResource: (address: string) => void
  readonly setMounted: (sessionId: SessionId | undefined) => void
}

export interface StoredSlotEntryFace {
  readonly options: {
    readonly key?: string
    readonly id?: string
    readonly order?: number
    readonly label?: () => string
    readonly priority?: number
  }
  readonly inject?: ((...args: readonly unknown[]) => Record<string, unknown>) | undefined
  readonly select?: ((...args: readonly unknown[]) => unknown) | undefined
}

export interface CompanySlotTestHarness {
  readonly runtime: SlotTestRuntime
  readonly ctx: ClientContext
  readonly slots: SlotTestRuntime['slots']
  readonly slotEntries: (slotName: string) => readonly StoredSlotEntryFace[]
  readonly sessions: SlotTestRuntime['sessions']
  readonly remote: SlotTestRuntime['remote']
  readonly locale: LocaleRuntime
  readonly t: () => CompanyT
  readonly setLocale: (lang: 'zh' | 'en') => Promise<void>
  readonly setSessionProjection: (
    sessionId: string,
    values: Readonly<Record<string, unknown>>,
    opts?: { readonly cold?: boolean },
  ) => Promise<void>
  readonly mountPlugin: (plugin: Plugin) => Promise<FeatureHandle>
  readonly provideSidebarRight: (opts?: {
    readonly initialMounted?: SessionId | undefined
    readonly onOpenTab?: (id: string) => void
    readonly onOpenResource?: (address: string) => void
  }) => ProvidedSidebarRight
  readonly provideLayout: (onSelectPanel?: (panelId: string | null) => void) => void
  readonly dispose: () => Promise<void>
}

export async function createCompanySlotRuntime(initialLocale: 'zh' | 'en' = 'zh'): Promise<CompanySlotTestHarness> {
  const runtime = await SlotTestRuntime.create()
  const locale = new LocaleRuntime(runtime.ctx)
  locale.register(COMPANY_NS, { zh: companyZh, en: companyEn })
  locale.setLocale(initialLocale)
  runtime.ctx.provide('locale', locale as never)
  runtime.slots.installLocale(locale)

  return {
    runtime,
    ctx: runtime.ctx,
    slots: runtime.slots,
    slotEntries: slotName => (runtime.slots as unknown as { entries(name: string): readonly StoredSlotEntryFace[] }).entries(slotName),
    sessions: runtime.sessions,
    remote: runtime.remote,
    locale,
    t: () => locale.bind(COMPANY_NS),
    setLocale: async (lang) => {
      await act(async () => {
        locale.setLocale(lang)
      })
    },
    setSessionProjection: async (sessionId, values, opts) => {
      await act(async () => {
        runtime.sessions.list.update((draft) => {
          if (opts?.cold === true) {
            const key = sessionId as SessionId
            const existing = draft.byId[key]
            if (existing === undefined) {
              throw new Error(`setSessionProjection(cold): session "${sessionId}" not found in sessions.list.byId`)
            }
            draft.byId[key] = {
              ...existing,
              projectionValues: { ...existing.projectionValues, ...values },
            }
            return
          }
          draft.projectionsBySession = {
            ...draft.projectionsBySession,
            [sessionId]: { revision: 1, values },
          }
        })
      })
    },
    mountPlugin: plugin => runtime.mount(plugin),
    provideSidebarRight: (opts) => {
      let currentMounted: SessionId | undefined = opts?.initialMounted
      const listeners = new Set<() => void>()
      const mounted: ObservableSnapshot<SessionId | undefined> = {
        getSnapshot: () => currentMounted,
        subscribe: (listener) => {
          listeners.add(listener)
          return () => { listeners.delete(listener) }
        },
      }
      const face: ProvidedSidebarRight = {
        mounted,
        openTab: (id) => {
          if (opts?.onOpenTab !== undefined) {
            opts.onOpenTab(id)
            return
          }
          if (currentMounted === undefined) {
            throw new Error('sidebarRight: no session surface is mounted')
          }
        },
        openResource: (address) => {
          if (opts?.onOpenResource !== undefined) {
            opts.onOpenResource(address)
            return
          }
          if (currentMounted === undefined) {
            throw new Error('sidebarRight: no session surface is mounted')
          }
        },
        setMounted: (sessionId) => {
          currentMounted = sessionId
          for (const listener of Array.from(listeners)) listener()
        },
      }
      Reflect.apply(Reflect.get(runtime.ctx, 'provide'), runtime.ctx, ['sidebarRight', face])
      return face
    },
    provideLayout: (onSelectPanel) => {
      Reflect.apply(Reflect.get(runtime.ctx, 'provide'), runtime.ctx, ['layout', {
        selectPanel: (panelId: string | null) => {
          onSelectPanel?.(panelId)
        },
      }])
    },
    dispose: () => runtime.dispose(),
  }
}

/** Declare slot specs on a `SlotTestRuntime` via `Reflect.apply` (zero `as never`). */
export async function declareTestSlots(
  runtime: { declare: (defs: never) => Promise<void> },
  defs: Readonly<Record<string, { readonly kind: 'list' | 'single' | 'keyed' | 'chain'; readonly scope: 'root' | 'session' }>>,
): Promise<void> {
  await Reflect.apply(runtime.declare, runtime, [defs])
}
