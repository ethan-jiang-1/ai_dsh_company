/**
 * Slot wiring for the curated preset picker via `ui-slots` `priority: -1` shadowing.
 *
 * Replaces `ui-agent-preset`'s hero chip and session-header label at their exact
 * slot coordinates without modifying `vendor/dsh/`. The default-role control now
 * lives on the Company Roles page (`company.hq.roles.default`); Settings has no
 * `agent-presets` section after Review 02 (2026-12-30).
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { SessionBinding, SessionSummary } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import { COMPANY_NS, type CompanyKey, type CompanyT } from '../locales.ts'
import { roleText } from '../roles.ts'
import { ROLE_MARK } from '../contract/RoleBadge.tsx'
import { registerCompanySlot, type CompanySlotRegistryLike } from '../contract/company-slot-register.ts'
import { CuratedPresetHeaderLabel, type CuratedPresetHeaderLabelProps } from './CuratedPresetHeaderLabel.tsx'
import { CuratedPresetSeat, type CuratedPresetSeatProps } from './CuratedPresetSeat.tsx'
import { CuratedDefaultRoleSelect, type CuratedDefaultRoleSelectProps } from './CuratedDefaultRoleSelect.tsx'
import {
  AGENT_PRESET_SETTINGS_NS,
  CuratedPresetSeatController,
  CuratedPresetSettingsController,
} from './picker-store.ts'
import type {
  AgentPresetRowLike,
  CuratedPresetHeaderLabelInjected,
  CuratedPresetPickerConfig,
  CuratedPresetSeatInjected,
  CuratedPresetSeatState,
  CuratedPresetSessionLike,
  CuratedPresetSettingsSectionInjected,
  CuratedPresetStage,
  PresetDisplayResolver,
  PresetRosterRemoteLike,
  ResolvedPresetDisplay,
  SettingsRemoteLike,
} from './types.ts'

/** Default Dream Team company preset picker configuration (CEO orchestration + 5 direct specialists). */
export const COMPANY_PRESET_PICKER_CONFIG: CuratedPresetPickerConfig = {
  primaryIds: ['ceo'],
  secondaryIds: ['vp-eng', 'cmo', 'vp-sales', 'coo', 'cfo'],
  showHeaderLabel: true,
  // `cordis.patch.yml` disables upstream `ui-agent-preset`. The new default-role
  // control renders in the Company Roles page slot (`company.hq.roles.default`);
  // no `settings.section` company entry exists after Review 02.
  settingsMode: 'company-role-page',
}

const BUILTIN_NAME_KEYS: Readonly<Record<string, CompanyKey>> = {
  standard: 'presetPicker.builtIn.standard',
  ptc: 'presetPicker.builtIn.ptc',
  minimal: 'presetPicker.builtIn.minimal',
  cordis: 'presetPicker.builtIn.cordis',
}

interface RemoteRegistryView {
  readonly agentPresets: PresetRosterRemoteLike
}

function readSettingsRemote(
  scoped: ClientContext,
  injected?: SettingsRemoteLike,
): SettingsRemoteLike | undefined {
  if (injected !== undefined && typeof injected.update === 'function') {
    return injected
  }
  const direct: unknown = scoped.get('remote.settings')
  if (typeof direct === 'object' && direct !== null && 'update' in direct && typeof direct.update === 'function') {
    return direct as SettingsRemoteLike
  }
  return undefined
}

function presetFromSnapshot(
  snapshot: {
    readonly projectionsBySession?: Readonly<Record<string, { readonly values?: { readonly agentPreset?: unknown } } | undefined>>
  },
  summary: { readonly projectionValues?: { readonly agentPreset?: unknown } },
  sessionId: SessionId,
): unknown {
  return snapshot.projectionsBySession?.[sessionId]?.values?.agentPreset
    ?? summary.projectionValues?.agentPreset
}

function liveProjectionValuesOf(
  snapshot: {
    readonly projectionsBySession?: Readonly<Record<string, {
      readonly values?: { readonly agentPreset?: unknown; readonly agentPresetSelectable?: unknown }
    } | undefined>>
  },
  sessionId: SessionId,
): { readonly agentPreset?: unknown; readonly agentPresetSelectable?: unknown } | undefined {
  return snapshot.projectionsBySession?.[sessionId]?.values
}

function isMainBlankSession(
  scoped: ClientContext,
  sessionId: SessionId,
): CuratedPresetSessionLike | undefined {
  const snapshot = scoped.sessions.list.getSnapshot()
  const summary: SessionSummary | undefined = snapshot.byId[sessionId]
  if (!summary) return undefined
  const retainedMain = scoped.sessions.retainInfo(sessionId).getSnapshot().retainedBy.mainView
    ?? summary.retainedBy.mainView
    ?? 0
  if (retainedMain <= 0) return undefined
  const liveValues = liveProjectionValuesOf(snapshot, sessionId)
  const agentPreset = presetFromSnapshot(snapshot, summary, sessionId)
  const agentPresetSelectable = liveValues?.agentPresetSelectable
    ?? (summary.projectionValues as { readonly agentPresetSelectable?: unknown } | undefined)?.agentPresetSelectable
  if (agentPreset === undefined && agentPresetSelectable === undefined) return summary
  return {
    ...summary,
    projectionValues: {
      ...summary.projectionValues,
      ...(agentPreset === undefined ? {} : { agentPreset }),
      ...(agentPresetSelectable === undefined ? {} : { agentPresetSelectable }),
    },
  }
}

/** Create a display resolver backed by the reactive company locale translator. */
export function createPresetDisplayResolver(
  t: CompanyT,
  config: CuratedPresetPickerConfig,
): PresetDisplayResolver {
  return (id: string, hostRow: AgentPresetRowLike | undefined): ResolvedPresetDisplay => {
    const override = config.displayOverrides?.[id]
    if (isRoleId(id)) {
      const descKey = `presetPicker.roleDesc.${id}` as CompanyKey
      const badge = override?.badge ?? ROLE_MARK[id]
      return {
        name: override?.name ?? roleText(id, 'label', t),
        description: override?.description ?? t(descKey),
        ...(badge === undefined ? {} : { badge }),
      }
    }
    const builtInKey = BUILTIN_NAME_KEYS[id]
    const fallbackName = builtInKey === undefined ? id : t(builtInKey)
    const name = override?.name ?? (builtInKey === undefined ? (hostRow?.name ?? fallbackName) : fallbackName)
    const description = override?.description ?? hostRow?.description
    return {
      name,
      ...(description === undefined ? {} : { description }),
      ...(override?.badge === undefined ? {} : { badge: override.badge }),
    }
  }
}

export interface DefaultRoleBridge {
  readonly publish: (defaultId: string) => void
  readonly bindMakeDefault: (fn: ((id: string) => Promise<void>) | undefined) => void
}

/**
 * Mount the curated preset picker into DSH's official preset slots using `priority: -1`.
 */
export function registerCuratedPresetPicker(
  ctx: ClientContext,
  config: CuratedPresetPickerConfig = COMPANY_PRESET_PICKER_CONFIG,
  options?: {
    readonly onComposedError?: (error: unknown, sessionId: string) => void
    readonly defaultRoleBridge?: DefaultRoleBridge | undefined
  },
): void {
  ctx.inject(['slots', 'sessions', 'remote', 'remote.agentPresets'], (scoped) => {
    const t = scoped.locale.bind(COMPANY_NS) as CompanyT
    const agentPresetsRemote: PresetRosterRemoteLike = (scoped.remote as RemoteRegistryView).agentPresets
    const slotRegistry = scoped.slots as CompanySlotRegistryLike
    const resolveDisplay = createPresetDisplayResolver(t, config)

    // 真实 DSH 中 remote.settings 是关联到 remote 的独立 Cordis Service；不经 inject 直接读
    // scoped.remote.settings 会抛 `cannot get property "remote.settings" without inject`。
    // 用子 fiber 订阅它，既不阻塞 hero/header 挂载，又在真环境中安全拿到设置更新通道。
    let injectedSettingsRemote: SettingsRemoteLike | undefined
    scoped.inject(['remote.settings'], (settingsScoped) => {
      const resolved: unknown = settingsScoped.get('remote.settings')
      injectedSettingsRemote = typeof resolved === 'object' && resolved !== null
        && 'update' in resolved && typeof resolved.update === 'function'
        ? (resolved as SettingsRemoteLike)
        : undefined
      settingsScoped.effect(() => () => {
        injectedSettingsRemote = undefined
      }, 'company-preset-picker: remote.settings')
    })

    const settingsController = new CuratedPresetSettingsController(
      agentPresetsRemote,
      config,
      () => readSettingsRemote(scoped, injectedSettingsRemote),
      () => t('presetPicker.settingsUnavailable'),
    )
    const staged: CuratedPresetStage = { id: undefined }
    const seats = new WeakMap<SessionBinding, CuratedPresetSeatController>()
    const activeSeats = new Set<CuratedPresetSeatController>()
    const boundSeatDisposers = new Set<() => Promise<void> | void>()

    scoped.effect(() => async () => {
      await Promise.all([...boundSeatDisposers].map(dispose => Promise.resolve(dispose())))
    }, 'company-preset-picker: bound seats')

    const unboundSeat = new CuratedPresetSeatController(
      agentPresetsRemote,
      config,
      () => undefined,
      staged,
      options?.onComposedError,
    )

    const seatFor = (binding: SessionBinding): CuratedPresetSeatController => {
      const existing = seats.get(binding)
      if (existing !== undefined) return existing
      const seat = new CuratedPresetSeatController(
        agentPresetsRemote,
        config,
        () => {
          if (scoped.sessions.binding(binding.sessionId) !== binding) return undefined
          return isMainBlankSession(scoped, binding.sessionId)
        },
        staged,
        options?.onComposedError,
      )
      seats.set(binding, seat)
      activeSeats.add(seat)
      const dispose = binding.ctx.effect(() => {
        const stop = scoped.sessions.list.subscribe(() => { void seat.apply() })
        return () => {
          stop()
          seats.delete(binding)
          activeSeats.delete(seat)
          boundSeatDisposers.delete(dispose)
        }
      }, 'company-preset-picker: binding')
      boundSeatDisposers.add(dispose)
      return seat
    }

    // Refresh curated stores when Settings update or connection resets.
    scoped.effect(() => {
      const refresh = (): void => {
        void settingsController.load({ force: true })
        void unboundSeat.load()
        for (const seat of activeSeats) {
          void seat.load()
        }
      }
      const offUpdated = scoped.remote.$on('settings/document-updated', (ns) => {
        if (ns === AGENT_PRESET_SETTINGS_NS) refresh()
      })
      const offReset = scoped.on('connection/reset', refresh)
      return () => {
        offUpdated()
        offReset()
      }
    }, 'company-preset-picker: sync')

    // 1. Hero preset selector chip (`single` slot shadowed at priority -1).
    registerCompanySlot<
      CuratedPresetSeatProps,
      CuratedPresetSeatInjected,
      readonly [sessionId?: SessionId]
    >(
      slotRegistry,
      {
        name: 'conversation.hero.agentPreset',
        priority: -1,
        inject: (sessionId?: SessionId) => {
          const binding = sessionId === undefined ? undefined : scoped.sessions.binding(sessionId)
          const seat = binding === undefined ? unboundSeat : seatFor(binding)
          return {
            hooks: { curatedPresetSeat: seat.store },
            load: () => seat.load(),
            select: async (id: string) => {
              const outcome = await seat.select(id)
              return outcome.kind === 'refused' ? outcome.reason : undefined
            },
            dismissRefusal: (error: CuratedPresetSeatState['error']) => { seat.dismissRefusal(error) },
            resolveDisplay,
          }
        },
      },
      CuratedPresetSeat,
    )

    // 2. Session-header read-only role label (`list` slot id `'agent-preset'` shadowed at priority -1).
    if (config.showHeaderLabel !== false) {
      registerCompanySlot<CuratedPresetHeaderLabelProps, CuratedPresetHeaderLabelInjected>(
        slotRegistry,
        {
          name: 'conversation.session.header.actions',
          id: 'agent-preset',
          order: -10,
          priority: -1,
          inject: () => ({
            hooks: { curatedPresetSettings: settingsController.store },
            allById: () => settingsController.allById,
            load: () => settingsController.load(),
            resolveDisplay,
          }),
        },
        CuratedPresetHeaderLabel,
      )
    }

    // 3. Compact default-role control on the Company Roles page (no Settings entry).
    if ((config.settingsMode ?? 'company-role-page') === 'company-role-page') {
      const captureBlankSessionSync = (): ((id: string) => Promise<string | undefined>) => {
        const snapshot = scoped.sessions.list.getSnapshot()
        const sessions: readonly (SessionSummary | undefined)[] = Object.values(snapshot.byId)
        const blank = sessions.find(session =>
          session !== undefined && session.blank && isMainBlankSession(scoped, session.id) !== undefined)
        const binding = blank === undefined ? undefined : scoped.sessions.binding(blank.id)
        const seat = binding === undefined ? undefined : seatFor(binding)
        const capturedId = seat?.blankSessionId()
        return async (id: string) => {
          if (!seat || !capturedId || !binding || seats.get(binding) !== seat) {
            return undefined
          }
          return await seat.syncBlankSession(capturedId, id)
        }
      }

      registerCompanySlot<CuratedDefaultRoleSelectProps, CuratedPresetSettingsSectionInjected>(
        slotRegistry,
        {
          name: 'company.hq.roles.default',
          inject: () => ({
            hooks: { curatedPresetSettings: settingsController.store },
            load: () => settingsController.load(),
            makeDefault: (id: string) => settingsController.makeDefault(id, captureBlankSessionSync()),
            resolveDisplay,
          }),
        },
        CuratedDefaultRoleSelect,
      )

      const bridge = options?.defaultRoleBridge
      if (bridge !== undefined) {
        const makeDefault = async (id: string): Promise<void> => {
          await settingsController.makeDefault(id, captureBlankSessionSync())
        }
        scoped.effect(() => {
          const syncDefault = (): void => {
            bridge.publish(settingsController.store.getSnapshot().defaultId)
          }
          bridge.bindMakeDefault(makeDefault)
          syncDefault()
          void settingsController.load()
          const stop = settingsController.store.subscribe(syncDefault)
          return () => {
            stop()
            bridge.bindMakeDefault(undefined)
            bridge.publish('')
          }
        }, 'company-preset-picker: default-role bridge')
      }
    }
  })
}
