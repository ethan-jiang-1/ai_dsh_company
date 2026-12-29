/**
 * Cross-repo reusable curated preset picker contracts.
 *
 * Uses minimal structural interfaces over DSH's `agentPresets` and `settings`
 * Remotes so consumer plugins stay decoupled from DSH internal UI packages.
 */
import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'

/** Minimal preset row shape returned by `remote.agentPresets.list()`. */
export interface AgentPresetRowLike {
  readonly id: string
  readonly isDefault?: boolean
  readonly name?: string
  readonly description?: string
  readonly broken?: string
}

/** Minimal roster payload returned by `remote.agentPresets.list()`. */
export interface AgentPresetRosterLike {
  readonly presets: readonly AgentPresetRowLike[]
}

/** Error details carried by DSH `RemoteError`. */
export interface RemoteErrorDetailsLike {
  readonly reason?: unknown
}

/** Remote RPC error shape returned by DSH `RemoteResult`. */
export interface RemoteFailureLike {
  readonly code?: string
  readonly message: string
  readonly details?: RemoteErrorDetailsLike
}

/** Discriminated RPC result compatible with DSH `RemoteResult<T>`. */
export type RemoteResultLike<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: RemoteFailureLike }

/** Minimal `remote.agentPresets` surface consumed by the curated picker. */
export interface PresetRosterRemoteLike {
  list(): Promise<RemoteResultLike<AgentPresetRosterLike>>
  select(sessionId: string, agentPreset: string): Promise<RemoteResultLike<string>>
  /** BUG-1210：无 `agentPreset` 记录的会话读其 composition 的当前 preset（可缺席：旧 remote/测试桩）。 */
  composed?(sessionId: string): Promise<RemoteResultLike<string | null>>
}

/** Patch payload sent to `remote.settings.update('agent-preset-registry', ...)`. */
export interface AgentPresetSettingsPatch {
  readonly selectedDefault: string
}

/** Minimal `remote.settings` surface consumed when saving the new-task default. */
export interface SettingsRemoteLike {
  update(
    namespace: string,
    patch: AgentPresetSettingsPatch,
    expectedRevision: number | undefined,
  ): Promise<RemoteResultLike<object>>
}

/** Minimal session summary fields needed for two-phase `stage -> apply`. */
export interface CuratedPresetSessionLike {
  readonly id: string
  readonly blank?: boolean
  readonly retainedBy?: Readonly<{ readonly mainView?: number }>
  readonly projectionValues?: Readonly<{
    readonly agentPreset?: unknown
    /** BUG-1208：已开始但 Host 仍允许换 preset 的会话窗口（首条 prompt 后、turn 开始前）。 */
    readonly agentPresetSelectable?: unknown
  }>
}

/** Display override entry for a curated preset. */
export interface CuratedPresetDisplayMeta {
  readonly name?: string
  readonly description?: string
  readonly badge?: string
}

/**
 * Allowlist-first configuration for the curated preset picker.
 *
 * New internal presets added to Host `agent-preset-registry` never leak into
 * user-facing menus unless explicitly listed in `primaryIds` or `secondaryIds`.
 */
export interface CuratedPresetPickerConfig {
  /** Primary user-selectable preset IDs in display order. */
  readonly primaryIds: readonly string[]
  /** Optional secondary preset IDs rendered after a separator. */
  readonly secondaryIds?: readonly string[]
  /** Whether to shadow `conversation.session.header.actions` (`id: 'agent-preset'`). Default: true. */
  readonly showHeaderLabel?: boolean
  /**
   * Settings surface behavior:
   * - `'keep-upstream'`: register hero/header only and leave upstream `settings.section` (`id: 'agent-presets'`) untouched;
   * - `'shadow-default-only'`: shadow `settings.section` (`id: 'agent-presets'`) with a slim default-role selector;
   * - `'hidden'`: omit `settings.section` completely (paired with bundle-level disable if desired).
   */
  readonly settingsMode?: 'keep-upstream' | 'shadow-default-only' | 'hidden'
  /** Optional static display overrides merged over Host roster metadata. */
  readonly displayOverrides?: Readonly<Record<string, CuratedPresetDisplayMeta>>
}

/** Normalized selectable option exposed to the menu and settings section. */
export interface CuratedPresetOption {
  readonly id: string
  readonly group: 'primary' | 'secondary'
  readonly isDefault: boolean
  readonly name?: string
  readonly description?: string
}

/** Mutable one-shot stage shared across provider-bound seat controllers. */
export interface CuratedPresetStage {
  id: string | undefined
}

/** Hero chip snapshot consumed by {@link CuratedPresetSeat}. */
export interface CuratedPresetSeatState {
  /** Curated healthy presets shown in the dropdown menu. */
  readonly options: readonly CuratedPresetOption[]
  /** Full Host roster lookup by ID (used for read-only fallback on out-of-allowlist sessions). */
  readonly allById: Readonly<Record<string, AgentPresetRowLike>>
  /** Active staged or bound preset ID for the next/current session. */
  readonly current: string
  /** Selection refusal (`{ preset, reason }`) or roster-read error string. */
  readonly error: string | { readonly preset: AgentPresetRowLike; readonly reason: string } | null
  readonly busy: boolean
  readonly selectable?: boolean
}

/** Outcome of staging/applying a preset to the current blank session. */
export type CuratedPresetApplyOutcome =
  | { readonly kind: 'applied' | 'staged' | 'unchanged' }
  | { readonly kind: 'refused'; readonly reason: string }

/** Settings section snapshot consumed by {@link CuratedPresetSettingsSection}. */
export type CuratedPresetSettingsState =
  | {
    readonly status: 'idle' | 'loading' | 'unavailable'
    readonly error: null
    readonly saving: false
    readonly options: readonly CuratedPresetOption[]
    readonly defaultId: string
  }
  | {
    readonly status: 'ready'
    readonly error: string | null
    readonly saving: boolean
    readonly options: readonly CuratedPresetOption[]
    readonly defaultId: string
  }
  | {
    readonly status: 'error'
    readonly error: string
    readonly saving: boolean
    readonly options: readonly CuratedPresetOption[]
    readonly defaultId: string
  }

/** Display copy resolved for one preset ID. */
export interface ResolvedPresetDisplay {
  readonly name: string
  readonly description?: string
  readonly badge?: string
}

/** Resolver injected into UI views for localization and role-badge rendering. */
export type PresetDisplayResolver = (
  id: string,
  hostRow: AgentPresetRowLike | undefined,
) => ResolvedPresetDisplay

/** Business face injected into `CuratedPresetSeat`. */
export interface CuratedPresetSeatInjected {
  readonly hooks: {
    readonly curatedPresetSeat: SnapshotStore<CuratedPresetSeatState>
  }
  readonly load: () => Promise<void>
  readonly select: (id: string) => Promise<string | undefined>
  readonly dismissRefusal: (error: CuratedPresetSeatState['error']) => void
  readonly resolveDisplay: PresetDisplayResolver
}

/** Business face injected into `CuratedPresetHeaderLabel`. */
export interface CuratedPresetHeaderLabelInjected {
  readonly hooks: {
    readonly curatedPresetSettings: SnapshotStore<CuratedPresetSettingsState>
  }
  readonly allById: () => Readonly<Record<string, AgentPresetRowLike>>
  readonly load: () => Promise<void>
  readonly resolveDisplay: PresetDisplayResolver
}

/** Business face injected into `CuratedPresetSettingsSection`. */
export interface CuratedPresetSettingsSectionInjected {
  readonly hooks: {
    readonly curatedPresetSettings: SnapshotStore<CuratedPresetSettingsState>
  }
  readonly load: () => Promise<void>
  readonly makeDefault: (id: string) => Promise<void>
  readonly resolveDisplay: PresetDisplayResolver
}
