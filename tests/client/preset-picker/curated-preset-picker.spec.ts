// @vitest-environment happy-dom
/**
 * 证明什么（Failure Classes #1 / #2 / #9，keyless，~300ms）：
 * 1. 纯逻辑 `filterCuratedOptions` 按白名单顺序精确过滤（仅留 6 位高管，过滤 5 内部 support + 4 出厂模式 + broken），并保留完整 `allById` 只读回退索引。
 * 2. `CuratedPresetSeatController` 与 `CuratedPresetSettingsController` 守住 6 条原生交互不变量（冷启 stage->apply、
 *    blank 或 agentPresetSelectable 可切、started 会话锁定、
 * loadGeneration+busy 竞态、拒绝 Toast 回滚、Settings 同步空白会话）。
 * 3. 真 DSH `SlotTestRuntime` + `SlotRenderer` + `LocaleRuntime` 下，`priority: -1` 在 `conversation.hero.agentPreset`、
 * `conversation.session.header.actions`（id='agent-preset'）与 `settings.section`（id='agent-presets'）原位遮蔽 `priority: 0` 占坑者；
 * 支持活体 zh↔en 切换（en 零 CJK）与两半 HMR 卸载（公司贡献清零且 priority: 0 邻居保持在场并即时重现）。
 *
 * 不证明什么：
 * - 真 `dsh-web-app` + `@deepseek-ai/dsh-client-ui-agent-preset` 全包组合由 `tests/client/company-client-lifecycle-and-surface.spec.ts` 证明；
 * - 真 Chromium 几何/对比度与点击实况由 `probes/browser-visual/cdp-probe.ts` 与 `ui-scene.entry.ts` 证明。
 */
import { act, createElement, useSyncExternalStore, type ComponentProps } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  CuratedPresetSeatController,
  CuratedPresetSettingsController,
  filterCuratedOptions,
  presetOfSession,
} from '../../../packages/company-pack/src/client/preset-picker/picker-store.ts'
import {
  COMPANY_PRESET_PICKER_CONFIG,
  registerCuratedPresetPicker,
} from '../../../packages/company-pack/src/client/preset-picker/register-curated-preset-picker.ts'
import { CuratedDefaultRoleSelect } from '../../../packages/company-pack/src/client/preset-picker/CuratedDefaultRoleSelect.tsx'
import { CuratedPresetHeaderLabel } from '../../../packages/company-pack/src/client/preset-picker/CuratedPresetHeaderLabel.tsx'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { translateWithLocaleRuntime as translator } from '../../support/company-slot-runtime.ts'
import type {
  CuratedPresetPickerConfig,
  CuratedPresetSettingsState,
  AgentPresetRowLike,
  CuratedPresetSessionLike,
  PresetRosterRemoteLike,
  SettingsRemoteLike,
} from '../../../packages/company-pack/src/client/preset-picker/types.ts'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

const ALL_15_PRESETS: readonly AgentPresetRowLike[] = [
  { id: 'ceo', isDefault: true, name: 'CEO', description: 'Sole intake' },
  { id: 'standard', isDefault: false, name: 'Standard mode', description: 'Built-in standard' },
  { id: 'ptc', isDefault: false, name: 'PTC mode', description: 'Built-in PTC' },
  { id: 'vp-eng', isDefault: false, name: 'VP-Eng', description: 'Engineering' },
  { id: 'minimal', isDefault: false, name: 'Minimal mode', description: 'Built-in minimal' },
  { id: 'vp-sales', isDefault: false, name: 'VP-Sales', description: 'Sales' },
  { id: 'coo', isDefault: false, name: 'COO', description: 'Operations' },
  { id: 'cordis', isDefault: false, name: 'Creator mode', description: 'Built-in creator' },
  { id: 'cfo', isDefault: false, name: 'CFO', description: 'Finance' },
  { id: 'cmo', isDefault: false, name: 'CMO', description: 'Marketing' },
  { id: 'worker', isDefault: false, name: 'Worker（执行手）', description: 'Internal leaf worker' },
  { id: 'worker-orchestrator', isDefault: false, name: 'Worker（小工头）', description: 'Internal orchestrator' },
  { id: 'worker-researcher', isDefault: false, name: 'Worker（调研）', description: 'Internal researcher' },
  { id: 'quality-loop-producer', isDefault: false, name: '质量环·产出者', description: 'Internal producer' },
  { id: 'quality-loop-verifier', isDefault: false, name: '质量环·验证者', description: 'Internal verifier' },
]

async function flushMicrotasks(rounds = 6): Promise<void> {
  for (let i = 0; i < rounds; i += 1) {
    await act(async () => {
      await Promise.resolve()
    })
  }
}

describe('curated preset picker — pure allowlist & store invariants', () => {
  it('filters out all 5 internal support presets, 4 built-ins, and broken entries while preserving allById', () => {
    const withBroken: readonly AgentPresetRowLike[] = [
      ...ALL_15_PRESETS.filter(p => p.id !== 'cfo'),
      { id: 'cfo', isDefault: false, name: 'CFO', broken: 'missing dependency' },
    ]
    const filtered = filterCuratedOptions(withBroken, COMPANY_PRESET_PICKER_CONFIG)
    expect(filtered.options.map(o => o.id)).toEqual(['ceo', 'vp-eng', 'cmo', 'vp-sales', 'coo'])
    expect(filtered.defaultId).toBe('ceo')
    expect(filtered.allById['worker']?.name).toBe('Worker（执行手）')
    expect(filtered.allById['standard']?.name).toBe('Standard mode')
  })

  it('supports secondaryIds after primaryIds without duplicating shared IDs', () => {
    const filtered = filterCuratedOptions(ALL_15_PRESETS, {
      primaryIds: ['ceo', 'vp-eng'],
      secondaryIds: ['vp-eng', 'standard'],
    })
    expect(filtered.options.map(o => ({ id: o.id, group: o.group }))).toEqual([
      { id: 'ceo', group: 'primary' },
      { id: 'vp-eng', group: 'primary' },
      { id: 'standard', group: 'secondary' },
    ])
  })

  it('seat controller covers stage->apply, started lock, generation race, busy fence, refusal rollback, and blank sync', async () => {
    let activeSession: CuratedPresetSessionLike | undefined
    let resolveDelayedList: (() => void) | undefined
    let listCallCount = 0
    const selectMock = vi.fn<PresetRosterRemoteLike['select']>(async (_sid, id) => {
      if (id === 'cfo') {
        return { ok: false, error: { code: 'agent-preset/invalid', message: 'fallback msg', details: { reason: 'missing service' } } }
      }
      return { ok: true, value: id }
    })
    const remote: PresetRosterRemoteLike = {
      list: async () => {
        listCallCount += 1
        if (listCallCount === 1) {
          await new Promise<void>((resolve) => { resolveDelayedList = resolve })
          return { ok: true, value: { presets: [{ id: 'standard', isDefault: true }] } }
        }
        return { ok: true, value: { presets: ALL_15_PRESETS } }
      },
      select: selectMock,
    }

    const controller = new CuratedPresetSeatController(remote, COMPANY_PRESET_PICKER_CONFIG, () => activeSession)
    expect(COMPANY_PRESET_PICKER_CONFIG.settingsMode).toBe('company-role-page')
    expect(COMPANY_PRESET_PICKER_CONFIG.primaryIds).toEqual(['ceo'])
    expect(COMPANY_PRESET_PICKER_CONFIG.secondaryIds).toEqual(['vp-eng', 'cmo', 'vp-sales', 'coo', 'cfo'])

    // 1. Overlapping load: stale generation 1 must NOT overwrite newer generation 2
    const p1 = controller.load()
    const p2 = controller.load()
    await p2
    resolveDelayedList?.()
    await p1
    expect(controller.store.getSnapshot().options.map(o => o.id)).toEqual(['ceo', 'vp-eng', 'cmo', 'vp-sales', 'coo', 'cfo'])

    // 2. Unbound stage -> later blank session binds -> auto applies
    const stagedOutcome = await controller.select('vp-eng')
    expect(stagedOutcome).toEqual({ kind: 'staged' })
    expect(selectMock).not.toHaveBeenCalled()

    activeSession = { id: 's-blank-1', blank: true, projectionValues: { agentPreset: 'ceo' } }
    const appliedOutcome = await controller.apply()
    expect(appliedOutcome).toEqual({ kind: 'applied' })
    expect(selectMock).toHaveBeenCalledWith('s-blank-1', 'vp-eng')
    expect(controller.store.getSnapshot().current).toBe('vp-eng')

    // 3. Refusal rolls display back and exposes reason for Toast
    activeSession = { id: 's-blank-1', blank: true, projectionValues: { agentPreset: 'vp-eng' } }
    const refused = await controller.select('cfo')
    expect(refused).toEqual({ kind: 'refused', reason: 'missing service' })
    const errSnap = controller.store.getSnapshot()
    expect(errSnap.current).toBe('vp-eng')
    expect(typeof errSnap.error === 'object' && errSnap.error?.reason).toBe('missing service')
    controller.dismissRefusal(errSnap.error)
    expect(controller.store.getSnapshot().error).toBe('missing service')

    // 4. Started session clears stage without calling select RPC
    activeSession = { id: 's-started-1', blank: false, projectionValues: { agentPreset: 'ceo' } }
    const lockedOutcome = await controller.select('cmo')
    expect(lockedOutcome).toEqual({ kind: 'unchanged' })
    expect(selectMock).toHaveBeenCalledTimes(2)

    // 5. syncBlankSession updates captured blank session only if still matching and blank
    activeSession = { id: 's-blank-2', blank: true, projectionValues: { agentPreset: 'ceo' } }
    expect(controller.blankSessionId()).toBe('s-blank-2')
    const syncErr = await controller.syncBlankSession('s-blank-2', 'coo')
    expect(syncErr).toBeUndefined()
    expect(selectMock).toHaveBeenLastCalledWith('s-blank-2', 'coo')
  })

  it('settings controller handles makeDefault, sync callback, and missing settings service', async () => {
    let currentDefault = 'ceo'
    const updateMock = vi.fn<SettingsRemoteLike['update']>(async (_ns, patch) => {
      currentDefault = patch.selectedDefault
      return { ok: true, value: { selectedDefault: currentDefault } }
    })
    const remote: PresetRosterRemoteLike = {
      list: async () => ({
        ok: true,
        value: { presets: ALL_15_PRESETS.map(p => ({ ...p, isDefault: p.id === currentDefault })) },
      }),
      select: async (_sid, id) => ({ ok: true, value: id }),
    }
    let settingsAvailable = false
    const settingsCtrl = new CuratedPresetSettingsController(
      remote,
      COMPANY_PRESET_PICKER_CONFIG,
      () => (settingsAvailable ? { update: updateMock } : undefined),
      () => 'settings unavailable',
    )

    await settingsCtrl.load()
    expect(settingsCtrl.store.getSnapshot().defaultId).toBe('ceo')

    await settingsCtrl.makeDefault('cmo')
    expect(settingsCtrl.store.getSnapshot().error).toBe('settings unavailable')

    settingsAvailable = true
    const synced: string[] = []
    await settingsCtrl.makeDefault('cmo', async (id) => {
      synced.push(id)
      return undefined
    })
    expect(updateMock).toHaveBeenCalledWith('agent-preset-registry', { selectedDefault: 'cmo' }, undefined)
    expect(synced).toEqual(['cmo'])
    expect(settingsCtrl.store.getSnapshot().defaultId).toBe('cmo')
    expect(settingsCtrl.store.getSnapshot().error).toBeNull()
  })

  // 负例留证 2026-12-20：BUG-829 —— makeDefault 复用更新前在途的 this.loading Promise，读回旧 defaultId 回滚 UI（红）。
  it('BUG-829：load() 与 makeDefault() 重叠时，makeDefault 强制重拉并稳定落在新 defaultId', async () => {
    let currentDefault = 'ceo'
    let listCalls = 0
    let releaseFirstList = (): void => {}
    const firstListGate = new Promise<void>((resolve) => { releaseFirstList = resolve })
    const remote: PresetRosterRemoteLike = {
      list: async () => {
        listCalls += 1
        const snapshotDefault = currentDefault
        if (listCalls === 1) await firstListGate
        return {
          ok: true,
          value: { presets: ALL_15_PRESETS.map(p => ({ ...p, isDefault: p.id === snapshotDefault })) },
        }
      },
      select: async (_sid, id) => ({ ok: true, value: id }),
    }
    const ctrl = new CuratedPresetSettingsController(
      remote,
      COMPANY_PRESET_PICKER_CONFIG,
      () => ({
        update: async (_ns, patch) => {
          currentDefault = patch.selectedDefault
          return { ok: true, value: { selectedDefault: currentDefault } }
        },
      }),
      () => 'settings unavailable',
    )
    const initialLoad = ctrl.load()
    const synced: string[] = []
    const makeDef = ctrl.makeDefault('cmo', async (id) => { synced.push(id); return undefined })
    await new Promise(resolve => setTimeout(resolve, 10))
    releaseFirstList()
    await Promise.all([initialLoad, makeDef])
    expect(listCalls).toBe(2)
    expect(synced).toEqual(['cmo'])
    expect(ctrl.store.getSnapshot().defaultId).toBe('cmo')
  })
})

describe('curated preset picker — DSH SlotTestRuntime priority -1 shadowing, zh/en, and HMR two-half safety', () => {
  it('shadows priority 0 baseline across hero/header/settings, filters 15->6, switches zh<->en cleanly, and restores priority 0 on dispose', async () => {
    const harness = await createCompanySlotRuntime('zh')
    let defaultPresetId = 'ceo'
    const selectCalls: Array<{ readonly sid: string; readonly preset: string }> = []
    const defaultUpdates: string[] = []

    const agentPresetsRemote: PresetRosterRemoteLike = {
      list: async () => ({
        ok: true,
        value: {
          presets: ALL_15_PRESETS.map(row => ({ ...row, isDefault: row.id === defaultPresetId })),
        },
      }),
      select: async (sid, preset) => {
        selectCalls.push({ sid, preset })
        if (preset === 'cfo') {
          return { ok: false, error: { code: 'agent-preset/invalid', message: 'budget lock', details: { reason: 'CFO locked in probe' } } }
        }
        await harness.setSessionProjection(SessionId(sid), { agentPreset: preset })
        return { ok: true, value: preset }
      },
    }
    const settingsRemote: SettingsRemoteLike = {
      update: async (_ns, patch) => {
        defaultPresetId = patch.selectedDefault
        defaultUpdates.push(patch.selectedDefault)
        return { ok: true, value: { selectedDefault: defaultPresetId } }
      },
    }

    harness.remote.provideNamespaces({
      agentPresets: agentPresetsRemote,
      settings: settingsRemote,
    })

    await harness.runtime.declare({
      'conversation.hero.agentPreset': { kind: 'single', scope: 'session-maybe' },
      'conversation.session.header.actions': { kind: 'list', scope: 'session' },
      'settings.section': { kind: 'list', scope: 'root' },
      'company.hq.roles.default': { kind: 'single', scope: 'root' },
    })

    // Mount baseline priority-0 neighbor plugin (simulating upstream `ui-agent-preset`).
    const baselineHandle = await harness.mountPlugin({
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.hero.agentPreset', () =>
          ctx.slots.register({ name: 'conversation.hero.agentPreset', priority: 0 }, () =>
            createElement('button', { 'data-upstream-seat': 'true' }, 'Upstream Seat (15 items)')))
        ctx.slots.inject('conversation.session.header.actions', () =>
          ctx.slots.register({ name: 'conversation.session.header.actions', id: 'agent-preset', order: -10, priority: 0 }, () =>
            createElement('span', { 'data-upstream-header': 'true' }, 'Upstream Header')))
        ctx.slots.inject('settings.section', () =>
          ctx.slots.register({ name: 'settings.section', id: 'agent-presets', order: 20, priority: 0, label: () => 'Agent 预设' }, () =>
            createElement('div', { 'data-upstream-settings': 'true' }, 'Upstream Settings (15 YAML rows)')))
      },
    })

    // Mount curated preset picker (`priority: -1` shadowing, default `shadow-default-only`).
    const curatedHandle = await harness.mountPlugin({
      inject: ['slots', 'sessions', 'remote', 'remote.agentPresets'],
      apply(ctx) {
        registerCuratedPresetPicker(ctx, COMPANY_PRESET_PICKER_CONFIG)
      },
    })
    await flushMicrotasks()

    // Seed a blank CEO session and two out-of-allowlist sessions (`standard`, `worker`).
    const blankId = SessionId('blank-ceo-1')
    await harness.sessions.add({ id: blankId, summary: { blank: true } })
    const blankRef = harness.sessions.retain(blankId, { source: 'mainView' })
    await harness.setSessionProjection(blankId, { agentPreset: 'ceo' })

    const stdId = SessionId('std-chat-1')
    await harness.sessions.add({ id: stdId, summary: { blank: false } })
    const stdRef = harness.sessions.retain(stdId, { source: 'mainView' })
    await harness.setSessionProjection(stdId, { agentPreset: 'standard' })

    const workerId = SessionId('worker-sub-1')
    await harness.sessions.add({ id: workerId, summary: { blank: false } })
    const workerRef = harness.sessions.retain(workerId, { source: 'mainView' })
    await harness.setSessionProjection(workerId, { agentPreset: 'worker' })

    // 1. Hero seat: curated picker wins over priority 0 neighbor, opens 6 executive roles only.
    const heroView = harness.runtime.renderSlot('conversation.hero.agentPreset', {}, { session: blankRef })
    await vi.waitFor(() => {
      expect(heroView.container.querySelector('[data-company-preset-seat]')).not.toBeNull()
    })
    expect(heroView.container.querySelector('[data-upstream-seat]')).toBeNull()
    const seatBtn = heroView.container.querySelector('[data-company-preset-seat]') as HTMLButtonElement
    expect(seatBtn.textContent).toContain('CEO')

    await act(async () => {
      seatBtn.click()
    })
    await vi.waitFor(() => {
      const items = document.body.querySelectorAll('[role="menuitem"]')
      expect(items.length).toBe(6)
    })
    const menuItems = [...document.body.querySelectorAll('[role="menuitem"]')].map(el => el.textContent ?? '')
    const menuSurfaceText = document.body.querySelector('[role="menu"]')?.textContent ?? ''
    expect(menuSurfaceText).toContain('统筹调度')
    expect(menuSurfaceText).toContain('专项直聊')
    expect(document.body.querySelector('[role="separator"]')).not.toBeNull()
    expect(menuItems.join('\n')).toContain('CEO · 首席执行官')
    expect(menuItems.join('\n')).toContain('VP-Eng · 工程副总裁')
    expect(menuItems.join('\n')).toContain('CMO · 首席营销官')
    expect(menuItems.join('\n')).toContain('VP-Sales · 销售副总裁')
    expect(menuItems.join('\n')).toContain('COO · 首席运营官')
    expect(menuItems.join('\n')).toContain('CFO · 首席财务官')
    for (const forbidden of ['Worker', '质量环', '标准模式', 'PTC', '极简', '创造模式']) {
      expect(menuItems.join('\n')).not.toContain(forbidden)
    }

    // Select VP-Eng -> fires remote.agentPresets.select
    const vpEngItem = [...document.body.querySelectorAll('[role="menuitem"]')].find(el => (el.textContent ?? '').includes('VP-Eng')) as HTMLElement
    await act(async () => {
      vpEngItem.click()
    })
    await flushMicrotasks()
    expect(selectCalls).toEqual([{ sid: 'blank-ceo-1', preset: 'vp-eng' }])
    expect(seatBtn.textContent).toContain('VP-Eng')

    // Refusal Toast & rollback
    await act(async () => {
      seatBtn.click()
    })
    await vi.waitFor(() => {
      expect(document.body.querySelectorAll('[role="menuitem"]').length).toBe(6)
    })
    const cfoItem = [...document.body.querySelectorAll('[role="menuitem"]')].find(el => (el.textContent ?? '').includes('CFO')) as HTMLElement
    await act(async () => {
      cfoItem.click()
    })
    await vi.waitFor(() => {
      expect(document.body.textContent).toContain('CFO locked in probe')
    })

    // 2. Session header label: executive role + out-of-allowlist fallback ('标准模式' / 'Worker（执行手）')
    const headerView = harness.runtime.renderSlot('conversation.session.header.actions', {}, { session: blankRef })
    await vi.waitFor(() => {
      expect(headerView.container.querySelector('[data-company-preset-header="vp-eng"]')).not.toBeNull()
    })
    expect(headerView.container.querySelector('[data-upstream-header]')).toBeNull()

    headerView.update({}, { session: stdRef })
    await vi.waitFor(() => {
      expect(headerView.container.textContent).toContain('标准模式')
    })
    headerView.update({}, { session: workerRef })
    await vi.waitFor(() => {
      expect(headerView.container.textContent).toContain('Worker（执行手）')
    })

    // BUG-600：子会话继承了父会话 agentPreset='ceo'，顶栏角色标必须识别父会话 subagentCatalog 中的真实高管角色（vp-eng），
    // 不得把子会话顶栏标成 CEO。
    const leadParentId = SessionId('lead-parent-bug600')
    const subVpEngId = SessionId('sub-vpeng-bug600')
    await harness.sessions.add({ id: leadParentId, summary: { blank: false } })
    await harness.sessions.add({ id: subVpEngId, summary: { blank: false, origin: 'subagent', parentId: leadParentId } })
    const subVpEngRef = harness.sessions.retain(subVpEngId, { source: 'mainView' })
    await harness.setSessionProjection(leadParentId, {
      agentPreset: 'ceo',
      subagentCatalog: [{ id: subVpEngId, name: 'vp-eng-q3', mode: 'continuable' }],
    })
    await harness.setSessionProjection(subVpEngId, { agentPreset: 'ceo' })
    headerView.update({}, { session: subVpEngRef })
    await vi.waitFor(() => {
      expect(headerView.container.querySelector('[data-company-preset-header="vp-eng"]')).not.toBeNull()
    })
    headerView.update({}, { session: workerRef })
    subVpEngRef.release()

    // 3. Company Roles default selector: renders the current default and updates via remote.settings.update
    const defaultView = harness.runtime.renderSlot('company.hq.roles.default', {})
    await vi.waitFor(() => {
      expect(defaultView.container.querySelector('[data-company-default-role-button]')).not.toBeNull()
    })
    const defaultButton = defaultView.container.querySelector('[data-company-default-role-button]') as HTMLButtonElement
    expect(defaultButton.textContent).toContain('CEO')
    await act(async () => { defaultButton.click() })
    await vi.waitFor(() => { expect(document.body.querySelectorAll('[role="menuitem"]').length).toBe(6) })
    const vpEngDefaultItem = [...document.body.querySelectorAll('[role="menuitem"]')].find(el => (el.textContent ?? '').includes('VP-Eng')) as HTMLElement
    await act(async () => { vpEngDefaultItem.click() })
    await flushMicrotasks()
    expect(defaultUpdates).toEqual(['vp-eng'])
    expect(defaultView.container.textContent).toContain('VP-Eng')

    // 4. Live zh -> en switching: zero CJK and zero raw i18n keys
    await act(async () => {
      await harness.setLocale('en')
      headerView.update({}, { session: stdRef })
      await flushMicrotasks()
    })
    const enSeatText = seatBtn.textContent ?? ''
    assertEnglishUiClean(enSeatText, 'hero seat en')
    expect(enSeatText).not.toMatch(/\b(?:presetPicker|roles)\.\w+/)
    const enHeaderStdText = headerView.container.textContent ?? ''
    expect(enHeaderStdText).toContain('Standard mode')
    assertEnglishUiClean(enHeaderStdText, 'header standard en')
    const enDefaultText = defaultView.container.textContent ?? ''
    assertEnglishUiClean(enDefaultText, 'company roles default selector en')
    expect(enDefaultText).toContain('New session default')
    expect(enDefaultText).toContain('VP-Eng')
    expect(enDefaultText).not.toMatch(/\b(?:presetPicker|roles)\.\w+/)

    // Reopen hero menu in English to verify bilingual group labels have 0 CJK
    await act(async () => {
      seatBtn.click()
    })
    await vi.waitFor(() => {
      expect(document.body.querySelectorAll('[role="menuitem"]').length).toBe(6)
    })
    const enMenuText = document.body.querySelector('[role="menu"]')?.textContent ?? ''
    assertEnglishUiClean(enMenuText, 'hero menu en')
    expect(enMenuText).toContain('Orchestration')
    expect(enMenuText).toContain('Direct specialists')
    await act(async () => {
      seatBtn.click()
    })

    // 5. Two-half HMR safety: dispose curated plugin ONLY -> 0 curated registrations remain AND priority-0 neighbor immediately resurfaces!
    expect(harness.slotEntries('conversation.hero.agentPreset')).toHaveLength(2)
    expect(harness.slotEntries('conversation.session.header.actions')).toHaveLength(2)
    expect(harness.slotEntries('settings.section')).toHaveLength(1)
    expect(harness.slotEntries('company.hq.roles.default')).toHaveLength(1)
    headerView.update({}, { session: blankRef })
    await act(async () => {
      await curatedHandle.dispose()
      await flushMicrotasks()
    })
    expect(harness.slotEntries('conversation.hero.agentPreset')).toHaveLength(1)
    expect(harness.slotEntries('conversation.session.header.actions')).toHaveLength(1)
    expect(harness.slotEntries('settings.section')).toHaveLength(1)
    expect(harness.slotEntries('company.hq.roles.default')).toHaveLength(0)
    expect(heroView.container.querySelector('[data-company-preset-seat]')).toBeNull()
    expect(heroView.container.querySelector('[data-upstream-seat]')).not.toBeNull()
    expect(headerView.container.querySelector('[data-upstream-header]')).not.toBeNull()

    await baselineHandle.dispose()
    await harness.dispose()
  })

  it('V6.5 复审回归：真实 Cordis 未注入 remote.settings 时直接读 remote.settings 会抛错，设置页经子 fiber + scoped.get 安全更新默认角色', async () => {
    const harness = await createCompanySlotRuntime('zh')
    let defaultPresetId = 'ceo'
    const updates: string[] = []
    const agentPresetsRemote: PresetRosterRemoteLike = {
      list: async () => ({
        ok: true,
        value: {
          presets: ALL_15_PRESETS.map(row => ({ ...row, isDefault: row.id === defaultPresetId })),
        },
      }),
      select: async (_sid, preset) => ({ ok: true, value: preset }),
    }
    const settingsRemote: SettingsRemoteLike = {
      update: async (_ns, patch) => {
        defaultPresetId = patch.selectedDefault
        updates.push(patch.selectedDefault)
        return { ok: true, value: { selectedDefault: defaultPresetId } }
      },
    }
    harness.remote.provideNamespaces({
      agentPresets: agentPresetsRemote,
      settings: settingsRemote,
    })
    // Simulate real Cordis `tracker.associate = 'remote'` throw when accessing `remote.settings` without `'remote.settings'` in inject.
    Object.defineProperty(harness.ctx.get('remote'), 'settings', {
      configurable: true,
      get() {
        throw new Error('cannot get property "remote.settings" without inject')
      },
    })
    await harness.runtime.declare({
      'conversation.hero.agentPreset': { kind: 'single', scope: 'session-maybe' },
      'conversation.session.header.actions': { kind: 'list', scope: 'session' },
      'settings.section': { kind: 'list', scope: 'root' },
      'company.hq.roles.default': { kind: 'single', scope: 'root' },
    })
    const curatedHandle = await harness.mountPlugin({
      inject: ['slots', 'sessions', 'remote', 'remote.agentPresets'],
      apply(ctx) {
        registerCuratedPresetPicker(ctx, COMPANY_PRESET_PICKER_CONFIG)
      },
    })
    await flushMicrotasks()
    const defaultView = harness.runtime.renderSlot('company.hq.roles.default', {})
    await vi.waitFor(() => {
      expect(defaultView.container.querySelector('[data-company-default-role-button]')).not.toBeNull()
    })
    const defaultButton = defaultView.container.querySelector('[data-company-default-role-button]') as HTMLButtonElement
    await act(async () => { defaultButton.click() })
    await vi.waitFor(() => { expect(document.body.querySelectorAll('[role="menuitem"]').length).toBe(6) })
    const cfoDefaultItem = [...document.body.querySelectorAll('[role="menuitem"]')].find(el => (el.textContent ?? '').includes('CFO')) as HTMLElement
    await act(async () => {
      cfoDefaultItem.click()
      await flushMicrotasks()
    })
    expect(updates).toEqual(['cfo'])
    await curatedHandle.dispose()
    await harness.dispose()
  })

  it('forwards options.onComposedError when remote.agentPresets.composed throws', async () => {
    const boom = new Error('composed failed in mount')
    const seen: Array<{ error: unknown; sessionId: string }> = []
    const harness = await createCompanySlotRuntime('zh')
    harness.remote.provideNamespaces({
      agentPresets: {
        list: async () => ({ ok: true as const, value: { presets: ALL_15_PRESETS } }),
        select: async (_sid: string, id: string) => ({ ok: true as const, value: id }),
        composed: async () => { throw boom },
      },
    })
    await harness.runtime.declare({
      'conversation.hero.agentPreset': { kind: 'single', scope: 'session-maybe' },
      'conversation.session.header.actions': { kind: 'list', scope: 'session' },
      'settings.section': { kind: 'list', scope: 'root' },
    })
    const curatedHandle = await harness.mountPlugin({
      inject: ['slots', 'sessions', 'remote', 'remote.agentPresets'],
      apply(ctx) {
        registerCuratedPresetPicker(ctx, COMPANY_PRESET_PICKER_CONFIG, {
          onComposedError: (error, sessionId) => { seen.push({ error, sessionId }) },
        })
      },
    })
    const errSid = SessionId('s-composed-err')
    await harness.sessions.add({ id: errSid, summary: { blank: false } })
    const errRef = harness.sessions.retain(errSid, { source: 'mainView' })
    harness.runtime.renderSlot('conversation.hero.agentPreset', {}, { session: errRef })
    await vi.waitFor(() => {
      expect(seen).toEqual([{ error: boom, sessionId: 's-composed-err' }])
    })
    await curatedHandle.dispose()
    await harness.dispose()
  })
})

// 负例留证 2026-12-27：非 blank 但 agentPresetSelectable 的会话 select 先 stage 再被 !blank 分支清掉（无 RPC、current 却改了），
// BUG-1208 用例红；走 select RPC 后绿。BUG-1208
// 负例留证 2026-12-27：无 agentPreset 记录的会话 load 不算 composed → current=''，chip 不渲染，BUG-1210 用例红；读 composed fallback 后绿。BUG-1210
// 负例留证 2026-12-27：空 roster 的 unavailable 状态只渲染空 <ul>，settingsEmpty 文案到不了，BUG-1209 用例红；空 options 也渲染文案后绿。BUG-1209
describe('B4 · preset picker selectable / composed / 空 roster（BUG-1208 / BUG-1210 / BUG-1209）', () => {
  const roster = async () => ({ ok: true as const, value: { presets: ALL_15_PRESETS } })

  it('BUG-1208：blank=false 且 agentPresetSelectable=true 的会话 select 会发 RPC 且 current 跟随结果；不可选会话不变', async () => {
    const select = vi.fn(async (_sid: string, id: string) => ({ ok: true as const, value: id }))
    const remote: PresetRosterRemoteLike = { list: roster, select }
    const session: CuratedPresetSessionLike = {
      id: 's-started-selectable',
      blank: false,
      projectionValues: { agentPreset: 'ceo', agentPresetSelectable: true },
    }
    const c = new CuratedPresetSeatController(remote, COMPANY_PRESET_PICKER_CONFIG, () => session)
    await c.load()
    expect(c.store.getSnapshot().current).toBe('ceo')
    const outcome = await c.select('cfo')
    expect(outcome).toEqual({ kind: 'applied' })
    expect(select).toHaveBeenCalledWith('s-started-selectable', 'cfo')
    expect(c.store.getSnapshot().current).toBe('cfo')

    const select2 = vi.fn(async (_sid: string, id: string) => ({ ok: true as const, value: id }))
    const locked: CuratedPresetSessionLike = { id: 's-locked', blank: false, projectionValues: { agentPreset: 'ceo' } }
    const c2 = new CuratedPresetSeatController({ list: roster, select: select2 }, COMPANY_PRESET_PICKER_CONFIG, () => locked)
    await c2.load()
    expect(await c2.select('cfo')).toEqual({ kind: 'unchanged' })
    expect(select2).not.toHaveBeenCalled()
    expect(c2.store.getSnapshot().current).toBe('ceo')
  })

  it('BUG-1210：无 agentPreset 记录的会话 load 用 composed fallback 得到 current', async () => {
    const composed = vi.fn(async () => ({ ok: true as const, value: 'ceo' as string | null }))
    const remote: PresetRosterRemoteLike = {
      list: roster,
      select: vi.fn(async (_sid: string, id: string) => ({ ok: true as const, value: id })),
      composed,
    }
    const session: CuratedPresetSessionLike = { id: 's-imported', blank: true, projectionValues: {} }
    const c = new CuratedPresetSeatController(remote, COMPANY_PRESET_PICKER_CONFIG, () => session)
    await c.load()
    expect(composed).toHaveBeenCalledWith('s-imported')
    expect(c.store.getSnapshot().current).toBe('ceo')

    // composed 缺席 / null → current 仍空（不伪造）
    const noComposed: PresetRosterRemoteLike = {
      list: roster,
      select: vi.fn(async (_sid: string, id: string) => ({ ok: true as const, value: id })),
      composed: async () => ({ ok: true as const, value: null }),
    }
    const c2 = new CuratedPresetSeatController(noComposed, COMPANY_PRESET_PICKER_CONFIG, () => session)
    await c2.load()
    expect(c2.store.getSnapshot().current).toBe('')
  })

  it('BUG-1209：unavailable 空 roster 渲染 settingsEmpty 文案，不再空 <ul>', async () => {
    const ctrl = new CuratedPresetSettingsController(
      { list: async () => ({ ok: true as const, value: { presets: [] } }), select: async () => ({ ok: true as const, value: '' }) },
      COMPANY_PRESET_PICKER_CONFIG,
      () => undefined,
      () => 'unavailable',
    )
    await ctrl.load()
    const snap = ctrl.store.getSnapshot()
    expect(snap.status).toBe('unavailable')
    const html = renderToStaticMarkup(createElement(CuratedDefaultRoleSelect, {
      useCuratedPresetSettings: (sel: (s: unknown) => unknown) => sel(snap),
      load: () => Promise.resolve(),
      makeDefault: () => Promise.resolve(),
      resolveDisplay: (id: string) => ({ name: id }),
      t: translator(zh),
    } as ComponentProps<typeof CuratedDefaultRoleSelect>))
    expect(html).toContain('当前部署未加载可用的公司角色')
    expect(html).not.toContain('<ul')
  })

  it('BUG-1209 盲审：idle/loading 显示加载文案，error 只显示错误（不误报 settingsEmpty）', () => {
    const render = (snap: unknown): string => renderToStaticMarkup(createElement(CuratedDefaultRoleSelect, {
      useCuratedPresetSettings: (sel: (s: unknown) => unknown) => sel(snap),
      load: () => Promise.resolve(),
      makeDefault: () => Promise.resolve(),
      resolveDisplay: (id: string) => ({ name: id }),
      t: translator(zh),
    } as ComponentProps<typeof CuratedDefaultRoleSelect>))
    const idle = render({ status: 'idle', error: null, saving: false, options: [], defaultId: '' })
    expect(idle).not.toContain('当前部署未加载可用的公司角色')
    expect(idle).toContain('正在加载公司角色')
    const loading = render({ status: 'loading', error: null, saving: false, options: [], defaultId: '' })
    expect(loading).not.toContain('当前部署未加载可用的公司角色')
    expect(loading).toContain('正在加载公司角色')
    const error = render({ status: 'error', error: 'boom', saving: false, options: [], defaultId: '' })
    expect(error).toContain('boom')
    expect(error).not.toContain('当前部署未加载可用的公司角色')
  })

  it('BUG-1210 盲审：等待 composed 期间的 selection refusal 不被 load 的旧 error 快照抹掉', async () => {
    let resolveComposed!: (value: { ok: true; value: string | null }) => void
    const composed = vi.fn(() => new Promise<{ ok: true; value: string | null }>((resolve) => { resolveComposed = resolve }))
    const select = vi.fn(async () => ({ ok: false as const, error: { message: 'This session has already started' } }))
    const session: CuratedPresetSessionLike = { id: 's-race', blank: true, projectionValues: {} }
    const c = new CuratedPresetSeatController(
      { list: async () => ({ ok: true as const, value: { presets: ALL_15_PRESETS } }), select, composed },
      COMPANY_PRESET_PICKER_CONFIG,
      () => session,
    )
    const loading = c.load()
    await flushMicrotasks()
    expect(composed).toHaveBeenCalled()
    const outcome = await c.select('cfo')
    expect(outcome).toEqual({ kind: 'refused', reason: 'This session has already started' })
    resolveComposed({ ok: true, value: 'ceo' })
    await loading
    expect(c.store.getSnapshot().error).toEqual(expect.objectContaining({ reason: 'This session has already started' }))
  })
})

// 负例留证 2026-12-27：header label 只订阅 snapshot.status → 同 status 的 roster 元数据刷新不重渲染（name/description 留旧值），BUG-1239 用例红；订阅整个快照后绿。BUG-1239
// 负例留证 2026-12-27：composed fallback 首次成功后永久缓存 → composition 变了再 load 也不重读，BUG-1241 用例红；每次 load 重读 composed 后绿。BUG-1241
describe('B4 · preset picker 元数据刷新与 composed 重读', () => {
  it('BUG-1239：roster 元数据刷新（status 仍 ready）时 header label 的 name/description 跟着变', async () => {
    let presets: AgentPresetRowLike[] = [
      { id: 'ceo', isDefault: true, name: 'CEO Old', description: 'Old desc' },
    ]
    const ctrl = new CuratedPresetSettingsController(
      { list: async () => ({ ok: true as const, value: { presets } }), select: async () => ({ ok: true as const, value: 'ceo' }) },
      COMPANY_PRESET_PICKER_CONFIG,
      () => undefined,
      () => 'unavailable',
    )
    await ctrl.load()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const useCuratedPresetSettings = <S>(selector: (s: CuratedPresetSettingsState) => S): S =>
      useSyncExternalStore(listener => ctrl.store.subscribe(listener), () => selector(ctrl.store.getSnapshot()))
    try {
      await act(async () => {
        root.render(createElement(CuratedPresetHeaderLabel, {
          sessionId: SessionId('s-header-1239'),
          useSessions: (sel: (state: unknown) => unknown) => sel({
            byId: {},
            projectionsBySession: { 's-header-1239': { values: { agentPreset: 'ceo' } } },
          }),
          useCuratedPresetSettings,
          allById: () => ctrl.allById,
          load: async () => {},
          resolveDisplay: (id: string, row?: AgentPresetRowLike) => ({
            name: row?.name ?? id,
            ...(row?.description === undefined ? {} : { description: row.description }),
          }),
          t: translator(zh),
        } as ComponentProps<typeof CuratedPresetHeaderLabel>))
      })
      expect(host.textContent).toContain('CEO Old')
      presets = [{ id: 'ceo', isDefault: true, name: 'CEO New', description: 'New desc' }]
      await act(async () => { await ctrl.load() })
      expect(host.textContent).toContain('CEO New')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('BUG-1241：remote.composed 变化后再次 load，current 跟到新 preset；null 时清空不冒充旧值', async () => {
    let composedValue: string | null = 'ceo'
    const composed = vi.fn(async () => ({ ok: true as const, value: composedValue }))
    const remote: PresetRosterRemoteLike = {
      list: async () => ({ ok: true as const, value: { presets: ALL_15_PRESETS } }),
      select: vi.fn(async (_sid: string, id: string) => ({ ok: true as const, value: id })),
      composed,
    }
    const session: CuratedPresetSessionLike = { id: 's-imp-1241', blank: true, projectionValues: {} }
    const c = new CuratedPresetSeatController(remote, COMPANY_PRESET_PICKER_CONFIG, () => session)
    await c.load()
    expect(c.store.getSnapshot().current).toBe('ceo')
    composedValue = 'cfo'
    await c.load()
    expect(composed).toHaveBeenCalledTimes(2)
    expect(c.store.getSnapshot().current).toBe('cfo')
    composedValue = null
    await c.load()
    expect(c.store.getSnapshot().current).toBe('')
  })
})

/**
 * Curated preset picker 边界补测：
 * - 空/缺省 allowlist、无名行、默认回退；
 * - roster 错误只落一次（既有拒绝对象不覆盖）、busy 栅栏、异常（Error / string）与无 details.reason 的拒绝；
 * - settings controller 的 roster/update 错误、过期响应、并发 makeDefault、空默认与 sync 失败。
 */
describe('curated preset picker — 边界补测（BUG-1104）', () => {
  const CONFIG: CuratedPresetPickerConfig = {
    primaryIds: ['ceo'],
    secondaryIds: ['cfo'],
  }

  const ROWS: readonly AgentPresetRowLike[] = [
    { id: 'ceo', isDefault: true, name: 'CEO' },
    { id: 'cfo', isDefault: false, name: 'CFO' },
  ]

  describe('filterCuratedOptions 边界', () => {
    it('省略 secondary allowlist、无名行与 default 回退（options[0] → presets[0] → 空串）', () => {
      const nameless = filterCuratedOptions([{ id: 'solo' }], { primaryIds: ['solo'] })
      expect(nameless.options).toEqual([{ id: 'solo', group: 'primary', isDefault: false }])
      expect('name' in nameless.options[0]!).toBe(false)
      expect('description' in nameless.options[0]!).toBe(false)
      expect(nameless.defaultId).toBe('solo')

      expect(filterCuratedOptions([], { primaryIds: [] }).defaultId).toBe('')

      const dedup = filterCuratedOptions(
        [{ id: 'a' }, { id: 'b', broken: 'missing' }],
        { primaryIds: ['ghost', 'a', 'a'], secondaryIds: ['b', 'a'] },
      )
      expect(dedup.options.map(option => option.id)).toEqual(['a'])
      expect(dedup.allById['b']?.broken).toBe('missing')
      expect(dedup.allById['ghost']).toBeUndefined()
    })

    it('presetOfSession 只接受非空字符串投影', () => {
      expect(presetOfSession({ id: 's', projectionValues: { agentPreset: 'ceo' } })).toBe('ceo')
      expect(presetOfSession({ id: 's', projectionValues: { agentPreset: '' } })).toBeUndefined()
      expect(presetOfSession({ id: 's', projectionValues: { agentPreset: 42 } })).toBeUndefined()
      expect(presetOfSession(undefined)).toBeUndefined()
    })
  })

  describe('CuratedPresetSeatController 错误/拒绝边界', () => {
    it('roster 失败只落一次；已有拒绝对象时后续失败/成功都保留该对象', async () => {
      let listResult: Awaited<ReturnType<PresetRosterRemoteLike['list']>> = {
        ok: false,
        error: { message: 'roster down' },
      }
      const sessionRef: { current: CuratedPresetSessionLike | undefined } = { current: undefined }
      const select = vi.fn<PresetRosterRemoteLike['select']>(async (_sid, _id) => ({
        ok: false as const,
        error: { message: 'bad preset', details: { reason: 'locked' } },
      }))
      const controller = new CuratedPresetSeatController(
        { list: async () => listResult, select },
        CONFIG,
        () => sessionRef.current,
      )

      await controller.load()
      expect(controller.store.getSnapshot().error).toBe('roster down')

      listResult = { ok: true, value: { presets: ROWS } }
      sessionRef.current = { id: 's-blank', blank: true, projectionValues: { agentPreset: 'ceo' } }
      await controller.load()
      expect(controller.store.getSnapshot().error).toBeNull()
      expect(controller.store.getSnapshot().current).toBe('ceo')

      expect(await controller.select('cfo')).toEqual({ kind: 'refused', reason: 'locked' })
      const refusal = controller.store.getSnapshot().error
      expect(refusal).toMatchObject({ reason: 'locked', preset: { id: 'cfo' } })

      listResult = { ok: false, error: { message: 'roster down again' } }
      await controller.load()
      expect(controller.store.getSnapshot().error).toBe(refusal)

      listResult = { ok: true, value: { presets: ROWS } }
      await controller.load()
      expect(controller.store.getSnapshot().error).toBe(refusal)
    })

    it('无 details.reason 用 error.message；未知 preset 用占位对象；成功但 value 不同返回 unchanged', async () => {
      let session: CuratedPresetSessionLike = {
        id: 's-blank',
        blank: true,
        projectionValues: { agentPreset: 'ceo' },
      }
      const select = vi.fn<PresetRosterRemoteLike['select']>()
        .mockResolvedValueOnce({ ok: false, error: { message: 'denied by host' } })
        .mockResolvedValueOnce({ ok: true, value: 'ceo' })
      const controller = new CuratedPresetSeatController(
        { list: async () => ({ ok: true, value: { presets: ROWS } }), select },
        CONFIG,
        () => session,
      )
      await controller.load()

      expect(await controller.select('ghost')).toEqual({ kind: 'refused', reason: 'denied by host' })
      const refused = controller.store.getSnapshot().error
      expect(refused).toMatchObject({ reason: 'denied by host', preset: { id: 'ghost' } })
      expect(controller.store.getSnapshot().current).toBe('ceo')

      // staged=ceo，host 返回的 value=ceo（staged 在发 RPC 前已 clear，所以 current 落 result.value）
      expect(await controller.select('cfo')).toEqual({ kind: 'unchanged' })
      expect(controller.store.getSnapshot().current).toBe('ceo')

      // 会话没有 agentPreset 投影时 current 回退为空串
      session = { id: 's-blank', blank: true, projectionValues: {} }
      await controller.load()
      expect(controller.store.getSnapshot().current).toBe('')
    })

    // 负例留证 2026-12-23：BUG-1104 —— CuratedPresetSeatController.load 未捕获 remote.list() reject。
    it('BUG-1104：remote.list() reject 时不抛未捕获拒绝并写入 snapshot.error', async () => {
      const controller = new CuratedPresetSeatController(
        { list: async () => { throw new Error('roster transport failed') }, select: vi.fn() },
        CONFIG,
        () => undefined,
      )
      await expect(controller.load()).resolves.toBeUndefined()
      expect(controller.store.getSnapshot().error).toBe('roster transport failed')
    })

    it('select 抛 Error / 抛字符串都折成 refused；busy 时 select/apply 直接 unchanged', async () => {
      const session: CuratedPresetSessionLike = {
        id: 's-blank',
        blank: true,
        projectionValues: { agentPreset: 'ceo' },
      }
      let reject!: (reason: unknown) => void
      const gate = new Promise<never>((_resolve, rejectPromise) => { reject = rejectPromise })
      const select = vi.fn<PresetRosterRemoteLike['select']>()
        .mockImplementationOnce(() => gate)
        .mockRejectedValueOnce(new Error('select exploded'))
        .mockRejectedValueOnce('string exploded')
      const controller = new CuratedPresetSeatController(
        { list: async () => ({ ok: true, value: { presets: ROWS } }), select },
        CONFIG,
        () => session,
      )
      await controller.load()

      const busySelect = controller.select('cfo')
      await Promise.resolve()
      expect(controller.store.getSnapshot().busy).toBe(true)
      expect(await controller.select('ceo')).toEqual({ kind: 'unchanged' })
      expect(await controller.apply()).toEqual({ kind: 'unchanged' })
      reject(new Error('first failure'))
      expect(await busySelect).toEqual({ kind: 'refused', reason: 'first failure' })
      expect(controller.store.getSnapshot().busy).toBe(false)

      expect(await controller.select('cfo')).toEqual({ kind: 'refused', reason: 'select exploded' })
      expect(await controller.select('cfo')).toEqual({ kind: 'refused', reason: 'string exploded' })
    })

    it('dismissRefusal 只认同一对象；blankSessionId 与 syncBlankSession 的守卫', async () => {
      let session: CuratedPresetSessionLike | undefined = { id: 's-blank', blank: true, projectionValues: { agentPreset: 'ceo' } }
      const select = vi.fn<PresetRosterRemoteLike['select']>(async (_sid, id) => ({ ok: true, value: id }))
      const controller = new CuratedPresetSeatController(
        { list: async () => ({ ok: true, value: { presets: ROWS } }), select },
        CONFIG,
        () => session,
      )
      await controller.load()

      expect(controller.blankSessionId()).toBe('s-blank')
      session = { id: 's-started', blank: false }
      expect(controller.blankSessionId()).toBeUndefined()
      expect(await controller.syncBlankSession('s-blank', 'cfo')).toBeUndefined()
      expect(select).not.toHaveBeenCalled()

      // blank 但 sessionId 不匹配也拒绝
      session = { id: 's-other-blank', blank: true }
      expect(await controller.syncBlankSession('s-blank', 'cfo')).toBeUndefined()

      controller.dismissRefusal(null)
      controller.dismissRefusal('not-a-refusal-object')
      // 不在当前 error 上的对象不生效
      controller.dismissRefusal({ preset: { id: 'ceo' }, reason: 'stale' })

      // sync 命中 refusal 时把 reason 返回给调用方
      session = { id: 's-blank', blank: true, projectionValues: { agentPreset: 'ceo' } }
      select.mockResolvedValueOnce({ ok: false, error: { message: 'sync refused' } })
      expect(await controller.syncBlankSession('s-blank', 'cfo')).toBe('sync refused')
    })

    it('readComposed 失败时回调 onComposedError 并仍返回 undefined 不阻断 roster 展示', async () => {
      const boom = new Error('composed rpc down')
      const onComposedError = vi.fn<(error: unknown, sessionId: string) => void>()
      const session: CuratedPresetSessionLike = { id: 's-no-preset', blank: false }
      const controller = new CuratedPresetSeatController(
        {
          list: async () => ({ ok: true, value: { presets: ROWS } }),
          select: async (_sid, id) => ({ ok: true, value: id }),
          composed: async () => { throw boom },
        },
        CONFIG,
        () => session,
        { id: undefined },
        onComposedError,
      )
      await controller.load()
      expect(onComposedError).toHaveBeenCalledTimes(1)
      expect(onComposedError).toHaveBeenCalledWith(boom, 's-no-preset')
      expect(controller.store.getSnapshot().current).toBe('')
      expect(controller.store.getSnapshot().options.length).toBeGreaterThan(0)
    })
  })

  describe('CuratedPresetSettingsController 错误与并发边界', () => {
    it('roster 失败 / 抛 Error / 抛字符串都进 error；过期拒绝不覆盖新结果', async () => {
      let rejectStale!: (reason: unknown) => void
      const list = vi.fn<PresetRosterRemoteLike['list']>()
        .mockResolvedValueOnce({ ok: false, error: { message: 'roster denied' } })
        .mockRejectedValueOnce(new Error('list exploded'))
        .mockRejectedValueOnce('string list exploded')
        .mockImplementationOnce(() => new Promise((_resolve, reject) => { rejectStale = reject }))
        .mockResolvedValueOnce({ ok: true, value: { presets: ROWS } })
      const controller = new CuratedPresetSettingsController(
        { list, select: async (_sid, id) => ({ ok: true, value: id }) },
        CONFIG,
        () => undefined,
        () => 'unavailable',
      )

      await controller.load()
      expect(controller.store.getSnapshot().status).toBe('error')
      expect(controller.store.getSnapshot().error).toBe('roster denied')

      await controller.load()
      expect(controller.store.getSnapshot().error).toBe('list exploded')

      await controller.load()
      expect(controller.store.getSnapshot().error).toBe('string list exploded')

      const stale = controller.load()
      const fresh = controller.load({ force: true })
      await fresh
      expect(controller.store.getSnapshot().status).toBe('ready')
      rejectStale(new Error('stale boom'))
      await stale
      expect(controller.store.getSnapshot().status).toBe('ready')
      expect(controller.store.getSnapshot().error).toBeNull()
    })

    it('makeDefault：update 失败、同步失败、非 Error 抛出、空默认跳过 sync 与并发 saving 栅栏', async () => {
      let currentDefault = 'ceo'
      let roster: AgentPresetRowLike[] = ROWS.map(row => ({ ...row, isDefault: row.id === currentDefault }))
      let emptyRoster = false
      let updateOutcome: { readonly ok: boolean; readonly message?: string } = { ok: true }
      let rejectWith: unknown
      let releaseUpdate: (() => void) | undefined
      let blockUpdate = false
      const update = vi.fn<SettingsRemoteLike['update']>(async (_ns, patch) => {
        if (blockUpdate) await new Promise<void>((resolve) => { releaseUpdate = resolve })
        if (rejectWith !== undefined) {
          const thrown = rejectWith
          rejectWith = undefined
          throw thrown
        }
        if (!updateOutcome.ok) return { ok: false as const, error: { message: updateOutcome.message ?? 'write denied' } }
        currentDefault = patch.selectedDefault
        roster = ROWS.map(row => ({ ...row, isDefault: row.id === currentDefault }))
        return { ok: true as const, value: { selectedDefault: currentDefault } }
      })
      const controller = new CuratedPresetSettingsController(
        {
          list: async () => ({ ok: true, value: { presets: emptyRoster ? [] : roster } }),
          select: async (_sid, id) => ({ ok: true, value: id }),
        },
        CONFIG,
        () => ({ update }),
        () => 'unavailable',
      )
      await controller.load()
      expect(controller.store.getSnapshot().defaultId).toBe('ceo')

      updateOutcome = { ok: false, message: 'write denied' }
      await controller.makeDefault('cfo')
      expect(controller.store.getSnapshot().error).toBe('write denied')
      expect(controller.store.getSnapshot().saving).toBe(false)
      updateOutcome = { ok: true }

      const sync = vi.fn(async () => 'sync failed')
      await controller.makeDefault('cfo', sync)
      expect(sync).toHaveBeenCalledWith('cfo')
      expect(controller.store.getSnapshot().error).toBe('sync failed')

      rejectWith = 'string update exploded'
      await controller.makeDefault('cfo')
      expect(controller.store.getSnapshot().error).toBe('string update exploded')

      // 并发第二次 makeDefault 被 saving 栅栏挡掉，update 只发一次
      blockUpdate = true
      const first = controller.makeDefault('cfo')
      await Promise.resolve()
      expect(controller.store.getSnapshot().saving).toBe(true)
      await controller.makeDefault('ceo')
      expect(update).toHaveBeenCalledTimes(4)
      blockUpdate = false
      releaseUpdate?.()
      await first
      expect(controller.store.getSnapshot().saving).toBe(false)

      // load 后 defaultId 为空 ⇒ 不调用 sync
      emptyRoster = true
      const emptySync = vi.fn(async () => undefined)
      await controller.makeDefault('cfo', emptySync)
      expect(emptySync).not.toHaveBeenCalled()
      expect(controller.store.getSnapshot().defaultId).toBe('')
      expect(controller.store.getSnapshot().error).toBeNull()
    })

    it('status=error 与 status=idle 下并发 makeDefault 仍走互斥锁且立即置 saving=true（W1-S4 判别联合）', async () => {
      let listOk = false
      let releaseUpdate: (() => void) | undefined
      const update = vi.fn<SettingsRemoteLike['update']>(async (_ns, patch) => {
        await new Promise<void>((resolve) => { releaseUpdate = resolve })
        listOk = true
        return { ok: true as const, value: { selectedDefault: patch.selectedDefault } }
      })
      const controller = new CuratedPresetSettingsController(
        {
          list: async () => listOk
            ? { ok: true, value: { presets: ROWS } }
            : { ok: false, error: { message: 'transient roster failure' } },
          select: async (_sid, id) => ({ ok: true, value: id }),
        },
        CONFIG,
        () => ({ update }),
        () => 'unavailable',
      )

      // 先加载成功一次拿 options，再触发一次 reload 失败进入 status='error' 但仍展示列表的场景
      listOk = true
      await controller.load()
      expect(controller.store.getSnapshot().status).toBe('ready')
      listOk = false
      await controller.load({ force: true })
      const errSnap = controller.store.getSnapshot()
      expect(errSnap.status).toBe('error')
      expect(errSnap.error).toBe('transient roster failure')
      expect(errSnap.saving).toBe(false)
      expect(errSnap.options).toHaveLength(2)

      // 在 status='error' 下发起 makeDefault：立刻 saving=true 且第二次并发调用被互斥锁拦下
      const first = controller.makeDefault('cfo')
      await Promise.resolve()
      const inflight = controller.store.getSnapshot()
      expect(inflight.status).toBe('error')
      expect(inflight.saving).toBe(true)
      await controller.makeDefault('ceo')
      expect(update).toHaveBeenCalledTimes(1)
      releaseUpdate?.()
      await first
      const settled = controller.store.getSnapshot()
      expect(settled.status).toBe('ready')
      expect(settled.saving).toBe(false)
      expect(settled.error).toBeNull()

      // status='idle' 尚未 load 时也受 savingInFlight 互斥保护
      let releaseIdle: (() => void) | undefined
      const idleUpdate = vi.fn<SettingsRemoteLike['update']>(async (_ns, patch) => {
        await new Promise<void>((resolve) => { releaseIdle = resolve })
        return { ok: true as const, value: { selectedDefault: patch.selectedDefault } }
      })
      const idleController = new CuratedPresetSettingsController(
        { list: async () => ({ ok: true, value: { presets: ROWS } }), select: async (_sid, id) => ({ ok: true, value: id }) },
        CONFIG,
        () => ({ update: idleUpdate }),
        () => 'unavailable',
      )
      expect(idleController.store.getSnapshot().status).toBe('idle')
      const idleFirst = idleController.makeDefault('cfo')
      await Promise.resolve()
      await idleController.makeDefault('ceo')
      expect(idleUpdate).toHaveBeenCalledTimes(1)
      releaseIdle?.()
      await idleFirst
      expect(idleController.store.getSnapshot().status).toBe('ready')
      expect(idleController.store.getSnapshot().saving).toBe(false)
    })
  })

  it('Wave 3 UI-28: selectable stays true when current is empty, chip shows placeholder, and menu closes on sessionId switch', async () => {
    const remote: PresetRosterRemoteLike = {
      list: async () => ({ ok: true as const, value: { presets: ALL_15_PRESETS } }),
      select: async (_sid, id) => ({ ok: true as const, value: id }),
    }
    const controller = new CuratedPresetSeatController(
      remote,
      COMPANY_PRESET_PICKER_CONFIG,
      () => ({ id: 's-no-preset', blank: false, projectionValues: { agentPresetSelectable: true } }),
    )
    await controller.load()
    expect(controller.store.getSnapshot().current).toBe('')
    expect(controller.store.getSnapshot().selectable).toBe(true)

    const harness = await createCompanySlotRuntime('zh')
    harness.remote.provideNamespaces({ agentPresets: remote })
    await harness.runtime.declare({
      'conversation.hero.agentPreset': { kind: 'single', scope: 'session-maybe' },
    })
    const handle = await harness.mountPlugin({
      inject: ['slots', 'sessions', 'remote', 'remote.agentPresets'],
      apply(ctx) {
        registerCuratedPresetPicker(ctx, COMPANY_PRESET_PICKER_CONFIG)
      },
    })
    await flushMicrotasks()

    const s1 = SessionId('started-selectable-1')
    await harness.sessions.add({ id: s1, summary: { blank: false } })
    const ref1 = harness.sessions.retain(s1, { source: 'mainView' })
    await harness.setSessionProjection(s1, { agentPresetSelectable: true })

    const s2 = SessionId('blank-other-2')
    await harness.sessions.add({ id: s2, summary: { blank: true } })
    const ref2 = harness.sessions.retain(s2, { source: 'mainView' })
    await harness.setSessionProjection(s2, { agentPreset: 'ceo' })

    try {
      const view = harness.runtime.renderSlot('conversation.hero.agentPreset', {}, { session: ref1 })
      await vi.waitFor(() => {
        expect(view.container.querySelector('[data-company-preset-seat]')).not.toBeNull()
      })
      const seat1 = view.container.querySelector('[data-company-preset-seat]') as HTMLButtonElement
      expect(seat1.textContent).toContain(zh['presetPicker.selectPlaceholder'])

      await act(async () => { seat1.click() })
      await vi.waitFor(() => {
        expect(seat1.getAttribute('aria-expanded')).toBe('true')
      })

      await act(async () => {
        view.update({}, { session: ref2 })
        await flushMicrotasks()
      })
      const seat2 = view.container.querySelector('[data-company-preset-seat]') as HTMLButtonElement
      expect(seat2.getAttribute('aria-expanded')).toBe('false')
    } finally {
      ref1.release()
      ref2.release()
      await handle.dispose()
      await harness.dispose()
    }
  })
})
