/**
 * Curated preset picker stores & pure allowlist filtering.
 *
 * Preserves all 6 interaction invariants from DSH's `ui-agent-preset`:
 * 1. Two-phase `stage -> apply` (stages when unbound, applies on blank session).
 * 2. Only blank sessions accept `remote.agentPresets.select`; started sessions stay immutable.
 * 3. Monotonic `loadGeneration` + `busy` / `pendingSelection` fence against race conditions.
 * 4. Excludes `broken !== undefined` presets from selectable menus.
 * 5. Selection refusal surfaces explicit error state for `Toast` and rolls display back.
 * 6. Instance-scoped SnapshotStores with zero module singletons.
 */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type {
  AgentPresetRosterLike,
  AgentPresetRowLike,
  CuratedPresetApplyOutcome,
  CuratedPresetOption,
  CuratedPresetPickerConfig,
  CuratedPresetSeatState,
  CuratedPresetSessionLike,
  CuratedPresetSettingsState,
  CuratedPresetStage,
  PresetRosterRemoteLike,
  SettingsRemoteLike,
} from './types.ts'

export const AGENT_PRESET_SETTINGS_NS = 'agent-preset-registry'

const INITIAL_SEAT_STATE: CuratedPresetSeatState = {
  options: [],
  allById: {},
  current: '',
  error: null,
  busy: false,
}

const INITIAL_SETTINGS_STATE: CuratedPresetSettingsState = {
  status: 'idle',
  error: null,
  saving: false,
  options: [],
  defaultId: '',
}

const UNCHANGED: CuratedPresetApplyOutcome = { kind: 'unchanged' }

/** Read the committed `agentPreset` projection value from a session summary. */
export function presetOfSession(session: CuratedPresetSessionLike | undefined): string | undefined {
  const value = session?.projectionValues?.agentPreset
  return typeof value === 'string' && value !== '' ? value : undefined
}

/**
 * Filter Host roster entries using an allowlist-first configuration.
 *
 * Broken presets (`broken !== undefined`) are omitted from `options` so users
 * cannot pick an unmountable preset, while `allById` keeps the complete Host
 * index for read-only fallback display on existing sessions.
 */
export function filterCuratedOptions(
  presets: readonly AgentPresetRowLike[],
  config: CuratedPresetPickerConfig,
): {
  readonly options: readonly CuratedPresetOption[]
  readonly allById: Readonly<Record<string, AgentPresetRowLike>>
  readonly defaultId: string
} {
  const allById: Record<string, AgentPresetRowLike> = {}
  let defaultId = ''
  for (const preset of presets) {
    allById[preset.id] = preset
    if (preset.isDefault && defaultId === '') {
      defaultId = preset.id
    }
  }

  const seen = new Set<string>()
  const options: CuratedPresetOption[] = []
  const pushGroup = (ids: readonly string[] | undefined, group: 'primary' | 'secondary'): void => {
    if (ids === undefined) return
    for (const id of ids) {
      if (seen.has(id)) continue
      seen.add(id)
      const row = Object.hasOwn(allById, id) ? allById[id] : undefined
      if (!row || row.broken !== undefined) continue
      const override = config.displayOverrides?.[id]
      const name = override?.name ?? row.name
      const description = override?.description ?? row.description
      options.push({
        id: row.id,
        group,
        isDefault: row.isDefault === true,
        ...(name === undefined ? {} : { name }),
        ...(description === undefined ? {} : { description }),
      })
    }
  }

  pushGroup(config.primaryIds, 'primary')
  pushGroup(config.secondaryIds, 'secondary')

  if (defaultId === '') {
    defaultId = options[0]?.id ?? presets[0]?.id ?? ''
  }

  return { options, allById, defaultId }
}

type RosterRead = { readonly ok: true; readonly value: AgentPresetRosterLike } | { readonly ok: false; readonly error: string }

async function readRoster(remote: PresetRosterRemoteLike): Promise<RosterRead> {
  // BUG-1104：捕获 remote.list() 抛错，与 CuratedPresetSettingsController.readRosterState 对齐。
  try {
    const result = await remote.list()
    if (result.ok) return { ok: true, value: result.value }
    if (result.error.code === 'gateway/invocation-unavailable') {
      return { ok: true, value: { presets: [] } }
    }
    return { ok: false, error: result.error.message }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) }
  }
}

/** Stages the next session's preset and applies it once a blank session is bound. */
export class CuratedPresetSeatController {
  readonly store: SnapshotStore<CuratedPresetSeatState> = createSnapshotStore(INITIAL_SEAT_STATE)
  private fallback = ''
  private loadGeneration = 0
  private pendingSelection: Promise<void> | undefined

  constructor(
    private readonly remote: PresetRosterRemoteLike,
    private readonly config: CuratedPresetPickerConfig,
    private readonly currentSession: () => CuratedPresetSessionLike | undefined,
    private readonly staged: CuratedPresetStage = { id: undefined },
  ) {}

  private set(patch: Partial<CuratedPresetSeatState>): void {
    this.store.set({ ...this.store.getSnapshot(), ...patch })
  }

  private clearStage(): void {
    this.staged.id = undefined
  }

  /** Read the Host roster, apply allowlist filtering, and reconcile current display. */
  async load(): Promise<void> {
    const generation = ++this.loadGeneration
    const roster = await readRoster(this.remote)
    if (generation !== this.loadGeneration) return
    const previousError = this.store.getSnapshot().error
    if (!roster.ok) {
      if (typeof previousError !== 'object' || previousError === null) {
        this.set({ error: roster.error })
      }
      return
    }
    const { options, allById, defaultId } = filterCuratedOptions(roster.value.presets, this.config)
    this.fallback = defaultId
    const session = this.currentSession()
    this.set({
      options,
      allById,
      current: this.staged.id ?? (session === undefined ? this.fallback : presetOfSession(session) ?? ''),
      error: typeof previousError === 'object' && previousError !== null ? previousError : null,
    })
    await this.apply()
  }

  /** Stage one preset and immediately apply if a blank session is current. */
  async select(id: string): Promise<CuratedPresetApplyOutcome> {
    if (this.store.getSnapshot().busy) return UNCHANGED
    this.stage(id)
    return await this.apply()
  }

  /** Stage a preset id without immediate RPC apply. */
  stage(id: string): void {
    this.staged.id = id
    this.set({ current: id, error: null })
  }

  /** Acknowledge a displayed refusal Toast without dismissing a newer attempt. */
  dismissRefusal(refusal: CuratedPresetSeatState['error']): void {
    if (refusal !== null && typeof refusal === 'object' && this.store.getSnapshot().error === refusal) {
      this.set({ error: refusal.reason })
    }
  }

  /** Return current blank session ID for Settings default synchronization. */
  blankSessionId(): string | undefined {
    const session = this.currentSession()
    return session?.blank === true ? session.id : undefined
  }

  /** Synchronize a captured blank session after Settings updates the default preset. */
  async syncBlankSession(expectedSessionId: string, id: string): Promise<string | undefined> {
    while (this.pendingSelection !== undefined) await this.pendingSelection
    const session = this.currentSession()
    if (!session || session.blank !== true || session.id !== expectedSessionId) {
      return undefined
    }
    this.stage(id)
    const outcome = await this.apply()
    return outcome.kind === 'refused' ? outcome.reason : undefined
  }

  /** Apply any staged choice to the current blank session, or sync display from Host. */
  async apply(): Promise<CuratedPresetApplyOutcome> {
    if (this.store.getSnapshot().busy) return UNCHANGED
    const stagedId = this.staged.id
    const session = this.currentSession()
    if (stagedId === undefined) {
      const current = session === undefined ? this.fallback : presetOfSession(session) ?? ''
      if (current !== this.store.getSnapshot().current) {
        this.set({ current })
      }
      return UNCHANGED
    }
    if (session === undefined) {
      return { kind: 'staged' }
    }
    if (session.blank !== true || presetOfSession(session) === stagedId) {
      this.clearStage()
      return UNCHANGED
    }

    const completion = Promise.withResolvers<void>()
    this.pendingSelection = completion.promise
    this.clearStage()

    const refuse = (reason: string): CuratedPresetApplyOutcome => {
      const snapshot = this.store.getSnapshot()
      const preset = (Object.hasOwn(snapshot.allById, stagedId) ? snapshot.allById[stagedId] : undefined)
        ?? snapshot.options.find(option => option.id === stagedId)
        ?? { id: stagedId }
      this.set({
        error: { reason, preset },
        current: this.staged.id ?? presetOfSession(session) ?? '',
      })
      return { kind: 'refused', reason }
    }

    try {
      this.set({ busy: true, error: null })
      const result = await this.remote.select(session.id, stagedId)
      if (!result.ok) {
        const detailReason = result.error.details?.reason
        const reason = typeof detailReason === 'string' && detailReason !== ''
          ? detailReason
          : result.error.message
        return refuse(reason)
      }
      this.set({ current: this.staged.id ?? result.value })
      return result.value === stagedId ? { kind: 'applied' } : UNCHANGED
    } catch (error) {
      return refuse(error instanceof Error ? error.message : String(error))
    } finally {
      this.pendingSelection = undefined
      this.set({ busy: false })
      completion.resolve()
    }
  }
}

/** Manages curated roster reading and default-preset updates for Settings & Header label. */
export class CuratedPresetSettingsController {
  readonly store: SnapshotStore<CuratedPresetSettingsState> = createSnapshotStore(INITIAL_SETTINGS_STATE)
  allById: Readonly<Record<string, AgentPresetRowLike>> = {}
  private loading: Promise<void> | undefined
  private loadSeq = 0
  private savingInFlight = false

  constructor(
    private readonly remote: PresetRosterRemoteLike,
    private readonly config: CuratedPresetPickerConfig,
    private readonly settingsRemote: () => SettingsRemoteLike | undefined,
    private readonly unavailableMessage: () => string,
  ) {}

  private setState(next: CuratedPresetSettingsState): void {
    this.store.set(next)
  }

  /** Load or refresh the roster; concurrent calls share one in-flight request unless `force` is set (BUG-829). */
  load(options?: { readonly force?: boolean }): Promise<void> {
    if (options?.force !== true && this.loading !== undefined) return this.loading
    const seq = ++this.loadSeq
    const task = this.readRosterState(seq).finally(() => {
      if (this.loadSeq === seq) this.loading = undefined
    })
    this.loading = task
    return task
  }

  private async readRosterState(seq: number): Promise<void> {
    const prev = this.store.getSnapshot()
    if (prev.status === 'idle') {
      this.setState({ status: 'loading', error: null, saving: false, options: prev.options, defaultId: prev.defaultId })
    }
    try {
      const roster = await readRoster(this.remote)
      if (seq !== this.loadSeq) return
      if (!roster.ok) {
        const cur = this.store.getSnapshot()
        this.setState({ status: 'error', error: roster.error, saving: this.savingInFlight, options: cur.options, defaultId: cur.defaultId })
        return
      }
      const { presets } = roster.value
      if (presets.length === 0) {
        this.allById = {}
        this.setState({ status: 'unavailable', error: null, saving: false, options: [], defaultId: '' })
        return
      }
      const filtered = filterCuratedOptions(presets, this.config)
      this.allById = filtered.allById
      this.setState({
        status: 'ready',
        error: null,
        saving: this.savingInFlight,
        options: filtered.options,
        defaultId: filtered.defaultId,
      })
    } catch (error) {
      if (seq !== this.loadSeq) return
      const cur = this.store.getSnapshot()
      this.setState({
        status: 'error',
        error: error instanceof Error ? error.message : String(error),
        saving: this.savingInFlight,
        options: cur.options,
        defaultId: cur.defaultId,
      })
    }
  }

  /** Persist a new default preset and optionally synchronize the active blank session. */
  async makeDefault(
    id: string,
    sync?: (selectedId: string) => Promise<string | undefined>,
  ): Promise<void> {
    const start = this.store.getSnapshot()
    if (this.savingInFlight || start.saving) return
    this.savingInFlight = true
    if (start.status === 'ready') {
      this.setState({ ...start, saving: true, error: null })
    } else if (start.status === 'error') {
      this.setState({ ...start, saving: true })
    }
    try {
      const settings = this.settingsRemote()
      if (settings === undefined) {
        const cur = this.store.getSnapshot()
        if (cur.status === 'ready') {
          this.setState({ ...cur, saving: false, error: this.unavailableMessage() })
        } else {
          this.setState({ status: 'error', error: this.unavailableMessage(), saving: false, options: cur.options, defaultId: cur.defaultId })
        }
        return
      }
      const response = await settings.update(AGENT_PRESET_SETTINGS_NS, { selectedDefault: id }, undefined)
      if (!response.ok) {
        await this.load({ force: true })
        throw new Error(response.error.message)
      }
      // BUG-990：更新成功后若强制重载失败，不得把旧默认回写同步给当前空白会话。
      await this.load({ force: true })
      const reloaded = this.store.getSnapshot()
      if (reloaded.error !== null) {
        throw new Error(reloaded.error)
      }
      const nextDefault = reloaded.defaultId
      if (nextDefault !== '') {
        const syncError = await sync?.(nextDefault)
        if (syncError !== undefined) {
          throw new Error(syncError)
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const cur = this.store.getSnapshot()
      if (cur.status === 'ready') {
        this.setState({ ...cur, saving: false, error: message })
      } else {
        this.setState({ status: 'error', error: message, saving: false, options: cur.options, defaultId: cur.defaultId })
      }
    } finally {
      this.savingInFlight = false
      const cur = this.store.getSnapshot()
      if ((cur.status === 'ready' || cur.status === 'error') && cur.saving) {
        this.setState({ ...cur, saving: false })
      }
    }
  }
}
