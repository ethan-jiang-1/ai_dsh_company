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
} from '../../../packages/company-pack/src/client/preset-picker/picker-store.ts'
import {
  COMPANY_PRESET_PICKER_CONFIG,
  registerCuratedPresetPicker,
} from '../../../packages/company-pack/src/client/preset-picker/register-curated-preset-picker.ts'
import { CuratedPresetSettingsSection } from '../../../packages/company-pack/src/client/preset-picker/CuratedPresetSettingsSection.tsx'
import { CuratedPresetHeaderLabel } from '../../../packages/company-pack/src/client/preset-picker/CuratedPresetHeaderLabel.tsx'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { translateWithLocaleRuntime as translator } from '../../support/company-slot-runtime.ts'
import type {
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
    expect(COMPANY_PRESET_PICKER_CONFIG.settingsMode).toBe('shadow-default-only')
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

    // 3. Settings section: renders 6 curated executive rows grouped into lead vs specialists, updates default via remote.settings.update
    const settingsView = harness.runtime.renderSlot('settings.section', { close: () => {} })
    await vi.waitFor(() => {
      expect(settingsView.container.querySelectorAll('[data-curated-preset-id]').length).toBe(6)
    })
    expect(settingsView.container.querySelector('[data-curated-preset-group="primary"]')?.textContent).toContain('统筹调度')
    expect(settingsView.container.querySelector('[data-curated-preset-group="secondary"]')?.textContent).toContain('专项直聊')
    expect(settingsView.container.querySelector('[data-upstream-settings]')).toBeNull()
    const vpEngRow = settingsView.container.querySelector('[data-curated-preset-id="vp-eng"]')!
    const setDefaultBtn = [...vpEngRow.querySelectorAll('button')].find(btn => btn.textContent?.trim() === '设为默认')!
    await act(async () => {
      setDefaultBtn.click()
    })
    await flushMicrotasks()
    expect(defaultUpdates).toEqual(['vp-eng'])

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
    const enSettingsText = settingsView.container.textContent ?? ''
    assertEnglishUiClean(enSettingsText, 'settings section en')
    expect(enSettingsText).toContain('Orchestration')
    expect(enSettingsText).toContain('Direct specialists')
    expect(enSettingsText).not.toMatch(/\b(?:presetPicker|roles)\.\w+/)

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
    expect(harness.slotEntries('settings.section')).toHaveLength(2)
    headerView.update({}, { session: blankRef })
    await act(async () => {
      await curatedHandle.dispose()
      await flushMicrotasks()
    })
    expect(harness.slotEntries('conversation.hero.agentPreset')).toHaveLength(1)
    expect(harness.slotEntries('conversation.session.header.actions')).toHaveLength(1)
    expect(harness.slotEntries('settings.section')).toHaveLength(1)
    expect(heroView.container.querySelector('[data-company-preset-seat]')).toBeNull()
    expect(heroView.container.querySelector('[data-upstream-seat]')).not.toBeNull()
    expect(headerView.container.querySelector('[data-upstream-header]')).not.toBeNull()
    expect(settingsView.container.querySelector('[data-upstream-settings]')).not.toBeNull()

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
    })
    const curatedHandle = await harness.mountPlugin({
      inject: ['slots', 'sessions', 'remote', 'remote.agentPresets'],
      apply(ctx) {
        registerCuratedPresetPicker(ctx, COMPANY_PRESET_PICKER_CONFIG)
      },
    })
    await flushMicrotasks()
    const settingsView = harness.runtime.renderSlot('settings.section', { close: () => {} })
    await vi.waitFor(() => {
      expect(settingsView.container.querySelectorAll('[data-curated-preset-id]').length).toBe(6)
    })
    const cfoRow = settingsView.container.querySelector('[data-curated-preset-id="cfo"]')!
    const cfoDefaultBtn = [...cfoRow.querySelectorAll('button')].find(btn => btn.textContent?.trim() === '设为默认')!
    await act(async () => {
      cfoDefaultBtn.click()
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
    const html = renderToStaticMarkup(createElement(CuratedPresetSettingsSection, {
      useCuratedPresetSettings: (sel: (s: unknown) => unknown) => sel(snap),
      load: () => Promise.resolve(),
      makeDefault: () => Promise.resolve(),
      resolveDisplay: (id: string) => ({ name: id }),
      t: translator(zh),
    } as ComponentProps<typeof CuratedPresetSettingsSection>))
    expect(html).toContain('当前部署未加载可用的公司角色')
    expect(html).not.toContain('<ul')
  })

  it('BUG-1209 盲审：idle/loading 显示加载文案，error 只显示错误（不误报 settingsEmpty）', () => {
    const render = (snap: unknown): string => renderToStaticMarkup(createElement(CuratedPresetSettingsSection, {
      useCuratedPresetSettings: (sel: (s: unknown) => unknown) => sel(snap),
      load: () => Promise.resolve(),
      makeDefault: () => Promise.resolve(),
      resolveDisplay: (id: string) => ({ name: id }),
      t: translator(zh),
    } as ComponentProps<typeof CuratedPresetSettingsSection>))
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
