/**
 * Shared company slot registration seam (`Wave 3 Slice 3B`).
 *
 * Centralizes three recurring client slot invariants so new company panels/chrome never
 * reintroduce `BUG-439` (leaking into `standard` sessions), `BUG-483` (clobbering reactive
 * `kit.t` with static `t` in `inject`), or HMR disposal leaks:
 * 1. Always attaches `locale: COMPANY_NS` so DSH `SlotRenderer` injects reactive `kit.t`.
 * 2. Compile-time forbids returning a `t` property from `inject()` (`InjectWithoutStaticT`).
 * 3. Registers via `scoped.slots.inject(name, () => scoped.slots.register(...))` for clean HMR
 *    unloading, and provides `withCompanySessionGuard` for session-scoped chrome components.
 */
import { createElement, type ComponentType, type ReactNode } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { COMPANY_NS } from '../locales.ts'
import { isNonCompanyPreset } from './workspace-text.ts'
import { useIsEmbeddedWorkshop } from './workshop-sessions.ts'

/** Compile-time guard: `inject()` may NEVER return a static `t` key that would clobber reactive `kit.t` (BUG-483). */
export type InjectWithoutStaticT<R extends object> = R & { readonly t?: never }

export interface CompanySlotSessionRow {
  readonly projectionValues?: { readonly agentPreset?: unknown } | undefined
}

export interface CompanySlotSessionList {
  readonly byId: Readonly<Record<string, CompanySlotSessionRow | undefined>>
  readonly projectionsBySession?: Readonly<Record<string, { readonly values?: { readonly agentPreset?: unknown } } | undefined>>
}

export interface CompanyGuardedSlotProps {
  readonly sessionId?: string | undefined
  readonly useSessions?: (<S>(selector: (state: CompanySlotSessionList) => S) => S) | undefined
}

export interface CompanySessionGuardOptions {
  /** Also suppress rendering inside embedded HQ cultivation workshop frames (BUG-393). Default: false. */
  readonly suppressInWorkshop?: boolean
}

/**
 * Wrap a session-scoped company slot component so non-company (`standard`) sessions automatically
 * render `null` without duplicating preset lookup boilerplate in every slot component (`BUG-439`).
 */
function slotComponentLabel(component: {
  readonly displayName?: string | undefined
  readonly name?: string | undefined
}): string {
  return component.displayName ?? component.name ?? 'Slot'
}

export function withCompanySessionGuard<P extends CompanyGuardedSlotProps>(
  Component: ComponentType<P>,
  options: CompanySessionGuardOptions = {},
): ComponentType<P> {
  const suppressInWorkshop = options.suppressInWorkshop === true
  function GuardedCompanySlot(props: P): ReactNode {
    const sid = props.sessionId
    const preset = props.useSessions?.((state) => {
      if (sid === undefined) return undefined
      return state.projectionsBySession?.[sid]?.values?.agentPreset
        ?? state.byId[sid]?.projectionValues?.agentPreset
    })
    const embedded = useIsEmbeddedWorkshop(suppressInWorkshop ? (sid as SessionId | undefined) : undefined)
    if (isNonCompanyPreset(preset)) return null
    if (suppressInWorkshop && embedded) return null
    return createElement(Component, props)
  }
  GuardedCompanySlot.displayName = `CompanySessionGuarded(${slotComponentLabel(Component)})`
  return GuardedCompanySlot
}

/** Child slot declaration metadata on a registered slot entry. */
export interface CompanySlotChildSpec {
  readonly kind: 'single' | 'list'
  readonly scope?: 'global' | 'root' | 'session'
}

/** Typed slot registration descriptor passed to `slots.register`. */
export interface CompanySlotRegistrationRecord {
  readonly name: string
  readonly locale: typeof COMPANY_NS
  readonly id?: string
  readonly key?: string
  readonly order?: number
  readonly priority?: number
  readonly label?: () => string
  readonly children?: Readonly<Record<string, CompanySlotChildSpec>>
  readonly inject?: unknown
  readonly select?: unknown
}

/** Minimal `slots` surface required by {@link registerCompanySlot}. */
export interface CompanySlotRegistryLike {
  inject(name: string, register: () => () => void): unknown
  register(definition: CompanySlotRegistrationRecord, component: unknown): () => void
}

export interface CompanySlotDefinition<
  R extends object = Record<string, never>,
  InjectArgs extends readonly unknown[] = readonly [],
  SelectArgs extends readonly unknown[] = readonly [],
> {
  readonly name: string
  readonly id?: string
  readonly key?: string
  readonly order?: number
  readonly priority?: number
  readonly label?: () => string
  readonly children?: Readonly<Record<string, CompanySlotChildSpec>>
  readonly inject?: (...args: InjectArgs) => InjectWithoutStaticT<R>
  readonly select?: (...args: SelectArgs) => unknown
}

function buildCompanySlotRecord<
  R extends object,
  InjectArgs extends readonly unknown[],
  SelectArgs extends readonly unknown[],
>(definition: CompanySlotDefinition<R, InjectArgs, SelectArgs>): CompanySlotRegistrationRecord {
  return {
    name: definition.name,
    locale: COMPANY_NS,
    ...(definition.id === undefined ? {} : { id: definition.id }),
    ...(definition.key === undefined ? {} : { key: definition.key }),
    ...(definition.order === undefined ? {} : { order: definition.order }),
    ...(definition.priority === undefined ? {} : { priority: definition.priority }),
    ...(definition.label === undefined ? {} : { label: definition.label }),
    ...(definition.children === undefined ? {} : { children: definition.children }),
    ...(definition.inject === undefined ? {} : { inject: definition.inject }),
    ...(definition.select === undefined ? {} : { select: definition.select }),
  }
}

/**
 * Register one slot entry inside an existing `slots.inject(name, () => [...])` callback:
 * - Always attaches `locale: COMPANY_NS` for reactive `kit.t`;
 * - Statically rejects `inject()` returning `t` (`BUG-483`);
 * - Avoids double-wrapping `slots.inject` (`BUG-679`).
 */
export function registerCompanySlotEntry<
  P,
  R extends object = Record<string, never>,
  InjectArgs extends readonly unknown[] = readonly [],
  SelectArgs extends readonly unknown[] = readonly [],
>(
  slots: Pick<CompanySlotRegistryLike, 'register'>,
  definition: CompanySlotDefinition<R, InjectArgs, SelectArgs>,
  component: ComponentType<P>,
): () => void {
  return slots.register(buildCompanySlotRecord(definition), component)
}

/**
 * Register a company-owned DSH slot entry through the single company registration seam:
 * - Always wires `locale: COMPANY_NS` for reactive `kit.t` on live `zh ↔ en` switches;
 * - Statically rejects `inject()` returning `t` (`BUG-483`);
 * - Wraps `slots.inject(name, () => slots.register(...))` so HMR / plugin disposal cleans up cleanly.
 */
export function registerCompanySlot<
  P,
  R extends object = Record<string, never>,
  InjectArgs extends readonly unknown[] = readonly [],
  SelectArgs extends readonly unknown[] = readonly [],
>(
  slots: CompanySlotRegistryLike,
  definition: CompanySlotDefinition<R, InjectArgs, SelectArgs>,
  component: ComponentType<P>,
): void {
  slots.inject(definition.name, () => registerCompanySlotEntry(slots, definition, component))
}
