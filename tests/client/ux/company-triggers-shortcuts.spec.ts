/** Wave S2 `@` 角色提及触发器、成员对话旁路深链、分栏预设与只读快捷键单测。 */
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { PaneId } from '@deepseek-ai/dsh-client-ui-dockkit/client'
import type { ShortcutFixedCommand, ShortcutFixedInput } from '../../../vendor/dsh/packages/client/shortcuts/src/client/types.ts'
import type { CompanyKey, CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { en, zh } from '../../../packages/company-pack/src/client/locales.ts'
import { createHubSubViewStore } from '../../../packages/company-pack/src/client/contract/hub-subview-store.ts'
import {
  buildSubagentChatAddress,
  COMPANY_SHORTCUT_IDS,
  createCompanyRoleTriggerSource,
  openSplitPreset,
  openSubagentAside,
  registerCompanyShortcuts,
} from '../../../packages/company-pack/src/client/ux/company-triggers-shortcuts.ts'

const t = ((key: CompanyKey) => zh[key]) as CompanyT

// 负例留证 2026-11-27：去掉 createCompanyRoleTriggerSource 返回项的 localized section ⇒ @ 菜单分组头暴露裸 'company-roles'（BUG-390）；还原后绿。BUG-390
// 负例留证 2026-11-27：去掉 openSplitPreset review 分支 catch 块的 try 保护 ⇒ 两栏都无法挂载时直接抛未捕获异常（BUG-393）；还原后绿。BUG-393
// 负例留证 2026-11-27：去掉 observeFixedInput 对 context.modal 与 context.region === 'terminal' 的守卫 ⇒ 弹窗开启或终端聚焦时 Alt+Shift+1/2/3
// 仍切走右栏（BUG-396）；还原后绿。BUG-396
// 负例留证 2026-11-27：safeOpenHubFromShortcut 保留 `mounted === undefined` 早退而不走 openOnSessionSurface ⇒ HQ 内按 Alt+Shift+1/2/3
// 静默失效（BUG-399）；还原后绿。BUG-399
describe('Wave S2 triggers, deep links, split presets, and shortcuts', () => {
  it('@ role trigger filters company roles cleanly and picks plain reference text', async () => {
    const source = createCompanyRoleTriggerSource(t)
    expect(source.trigger).toBe('@')
    expect(source.name).toBe('company-roles')

    const controller = new AbortController()
    const all = await source.candidates({ sessionId: 's1' as SessionId }, {
      query: '',
      position: 'inline',
      drilled: false,
      signal: controller.signal,
    })
    expect(all.some(item => item.name === 'ceo')).toBe(true)
    expect(all.some(item => item.name === 'vp-eng')).toBe(true)
    expect(all.every(item => typeof item.section === 'string' && item.section.length > 0 && item.section === zh['trigger.companyRoles'])).toBe(true)

    const sourceEn = createCompanyRoleTriggerSource(((key: CompanyKey) => en[key]) as CompanyT)
    const allEn = await sourceEn.candidates({ sessionId: 's1' as SessionId }, {
      query: '',
      position: 'inline',
      drilled: false,
      signal: controller.signal,
    })
    expect(allEn.every(item => typeof item.section === 'string' && item.section.length > 0 && item.section === en['trigger.companyRoles'])).toBe(true)

    const filtered = await source.candidates({ sessionId: 's1' as SessionId }, {
      query: 'eng',
      position: 'inline',
      drilled: false,
      signal: controller.signal,
    })
    expect(filtered.some(item => item.name === 'vp-eng')).toBe(true)

    const picked = source.onPick({
      candidate: filtered[0]!,
      session: { sessionId: 's1' as SessionId },
      position: 'inline',
      via: 'menu',
      action: 'pick',
      span: { start: 0, end: 4, draftRev: 1 },
    })
    expect(picked).toEqual({ text: `@${filtered[0]!.name} ` })
  })

  it('openSubagentAside selects chat panel before opening subagentchat resource with preferNewPane', () => {
    const openResource = vi.fn()
    const selectPanel = vi.fn()
    const address = buildSubagentChatAddress('lead-1' as SessionId, 'child-eng-1' as SessionId)
    expect(address).toContain('dsh-resource://subagentchat/session/child-eng-1')
    expect(address).toContain('parent=lead-1')
    expect(address).toContain('mode=continuable')

    openSubagentAside({ openResource }, 'lead-1' as SessionId, 'child-eng-1' as SessionId, { selectPanel })
    expect(selectPanel).toHaveBeenCalledWith(null)
    expect(openResource).toHaveBeenCalledWith(address, { preferNewPane: true })
  })

  // 负例留证 2026-12-05：BUG-556 —— openSplitPreset 只看视口宽度并传 preferNewPane ⇒ 上游按真实分栏能力静默降级后第二页签顶掉源页签；本用例红；改用 split() 真实 paneId 落位后绿。
  it('BUG-556：openSplitPreset 用 split() 的真实新窗格落位目标页签，分不开时保留源页签，quiet 收起', () => {
    const store = createHubSubViewStore()
    const openTab = vi.fn()
    const toggleExpanded = vi.fn()
    const split = vi.fn(() => 'pane-2' as PaneId)
    openSplitPreset({ openTab, split }, store, 'ops')
    expect(store.store.getSnapshot().ops).toBe('presence')
    expect(store.store.getSnapshot().archive).toBe('deliverables')
    expect(openTab).toHaveBeenNthCalledWith(1, 'company-ops')
    expect(openTab).toHaveBeenNthCalledWith(2, 'company-archive', { paneId: 'pane-2' })

    openTab.mockClear()
    openSplitPreset({ openTab, split }, store, 'review')
    expect(store.store.getSnapshot().archive).toBe('deliverables')
    expect(openTab).toHaveBeenNthCalledWith(1, 'company-archive')
    expect(openTab).toHaveBeenNthCalledWith(2, 'files', { paneId: 'pane-2' })

    // 窄栏：只开主页签，绝不尝试第二栏。
    openTab.mockClear()
    split.mockClear()
    openSplitPreset({ openTab, split }, store, 'ops', 390)
    expect(openTab).toHaveBeenCalledTimes(1)
    expect(split).not.toHaveBeenCalled()

    // 分栏能力不足（宽度/预算）：split 返回 undefined ⇒ 保留源页签，不做破坏性降级。
    openTab.mockClear()
    openSplitPreset({ openTab, split: () => undefined }, store, 'review', 1024)
    expect(openTab).toHaveBeenCalledTimes(1)
    expect(openTab).toHaveBeenCalledWith('company-archive')

    openSplitPreset({ openTab, isExpanded: () => true, toggleExpanded }, store, 'quiet')
    expect(toggleExpanded).toHaveBeenCalledOnce()
    toggleExpanded.mockClear()
    openSplitPreset({ openTab, isExpanded: () => false, toggleExpanded }, store, 'quiet')
    expect(toggleExpanded).not.toHaveBeenCalled()

    // BUG-387：窄屏 (<768px) 下不强拆双分屏
    openTab.mockClear()
    openSplitPreset({ openTab }, store, 'ops', 390)
    expect(openTab).toHaveBeenCalledTimes(1)
    expect(openTab).toHaveBeenCalledWith('company-ops')

    openTab.mockClear()
    openSplitPreset({ openTab }, store, 'review', 390)
    expect(openTab).toHaveBeenCalledTimes(1)
    expect(openTab).toHaveBeenCalledWith('company-archive')

    // BUG-393：openSplitPreset review 当 files 与 company-ops fallback 均抛错时不向外抛未捕获异常
    expect(() =>{  openSplitPreset({
      mounted: { getSnapshot: () => 's1', subscribe: () => () => {} },
      openTab: () => { throw new Error('sidebarRight: no session surface is mounted') },
    }, store, 'review', 1440) }).not.toThrow()
  })

  it('registerCompanyShortcuts registers fixed commands and handles non-composing Alt+Shift+1/2/3 only', () => {
    const commands: ShortcutFixedCommand[] = []
    let listener: ((input: ShortcutFixedInput) => void) | null = null
    const openTab = vi.fn()
    const hubStore = createHubSubViewStore()
    const dispose = registerCompanyShortcuts(
      {
        registerFixed: (cmd) => {
          commands.push(cmd)
          return () => {}
        },
        observeFixedInput: (fn) => {
          listener = fn
          return () => { listener = null }
        },
      },
      {
        sidebarRight: {
          mounted: { getSnapshot: () => 's-active', subscribe: () => () => {} },
          openTab,
        },
        hubStore,
        t,
      },
    )

    expect(commands.map(cmd => cmd.id)).toEqual([
      COMPANY_SHORTCUT_IDS.ops,
      COMPANY_SHORTCUT_IDS.team,
      COMPANY_SHORTCUT_IDS.archive,
    ])

    const consume = vi.fn()
    listener!({
      type: 'keydown',
      gesture: {
        code: 'Digit2',
        control: false,
        alt: true,
        shift: true,
        meta: false,
        repeat: false,
        composing: true,
        defaultPrevented: false,
      },
      context: { region: 'page', modal: null, target: null },
      consume,
    })
    expect(consume).not.toHaveBeenCalled()
    expect(openTab).not.toHaveBeenCalled()

    listener!({
      type: 'keydown',
      gesture: {
        code: 'Digit2',
        control: false,
        alt: true,
        shift: true,
        meta: false,
        repeat: false,
        composing: false,
        defaultPrevented: false,
      },
      context: { region: 'page', modal: null, target: null },
      consume,
    })
    expect(consume).toHaveBeenCalledOnce()
    expect(openTab).toHaveBeenCalledWith('company-ops')
    expect(hubStore.store.getSnapshot().ops).toBe('attention')

    // editable 焦点区域（输入框/textarea）不劫持 Alt+Shift+数字（防止 macOS 输入字符被误触）
    const editableConsume = vi.fn()
    listener!({
      type: 'keydown',
      gesture: {
        code: 'Digit2',
        control: false,
        alt: true,
        shift: true,
        meta: false,
        repeat: false,
        composing: false,
        defaultPrevented: false,
      },
      context: { region: 'editable', modal: null, target: null },
      consume: editableConsume,
    })
    expect(editableConsume).not.toHaveBeenCalled()
    expect(openTab).toHaveBeenCalledTimes(1)

    // describeBinding 可用时采用平台键帽展示
    const describedCommands: ShortcutFixedCommand[] = []
    const disposeDescribed = registerCompanyShortcuts(
      {
        registerFixed: (cmd) => { describedCommands.push(cmd); return () => {} },
        observeFixedInput: () => () => {},
        describeBinding: binding => ({
          binding: null,
          keys: binding?.code === 'Digit1' ? ['⌥', '⇧', '1'] : ['⌥', '⇧', '2'],
          issue: null,
          conflicts: [],
        }),
      },
      {
        sidebarRight: { openTab: vi.fn() },
        hubStore,
        t,
      },
    )
    expect(describedCommands[0]?.keys).toEqual(['⌥', '⇧', '1'])
    disposeDescribed()

    const blockedConsume = vi.fn()
    listener!({
      type: 'keydown',
      gesture: {
        code: 'Digit1',
        control: false,
        alt: true,
        shift: true,
        meta: false,
        repeat: false,
        composing: false,
        defaultPrevented: false,
      },
      context: { region: 'page', modal: 'confirm-dialog', target: null },
      consume: blockedConsume,
    })
    listener!({
      type: 'keydown',
      gesture: {
        code: 'Digit3',
        control: false,
        alt: true,
        shift: true,
        meta: false,
        repeat: false,
        composing: false,
        defaultPrevented: false,
      },
      context: { region: 'terminal', modal: null, target: null },
      consume: blockedConsume,
    })
    expect(blockedConsume).not.toHaveBeenCalled()
    expect(openTab).toHaveBeenCalledTimes(1)
    dispose()
  })

  it('BUG-399：右栏未挂载时 Alt+Shift+1/2/3 经 openOnSessionSurface 切回主会话并等待 mounted 就绪后打开页签', () => {
    let listener: ((input: ShortcutFixedInput) => void) | null = null
    let mountedSession: SessionId | undefined = undefined
    const listeners = new Set<() => void>()
    const openTab = vi.fn()
    const returnToMain = vi.fn(() => {
      mountedSession = 's-restored' as SessionId
      for (const fn of listeners) fn()
    })
    const hubStore = createHubSubViewStore()
    const dispose = registerCompanyShortcuts(
      {
        registerFixed: () => () => {},
        observeFixedInput: (fn) => { listener = fn; return () => { listener = null } },
      },
      {
        sidebarRight: {
          mounted: {
            getSnapshot: () => mountedSession,
            subscribe: (fn) => { listeners.add(fn); return () => { listeners.delete(fn) } },
          },
          openTab,
        },
        hubStore,
        t,
        returnToMain,
      },
    )

    const consume = vi.fn()
    listener!({
      type: 'keydown',
      gesture: { code: 'Digit3', control: false, alt: true, shift: true, meta: false, repeat: false, composing: false, defaultPrevented: false },
      context: { region: 'page', modal: null, target: null },
      consume,
    })
    expect(consume).toHaveBeenCalledOnce()
    expect(returnToMain).toHaveBeenCalledOnce()
    expect(openTab).toHaveBeenCalledWith('company-archive')
    expect(hubStore.store.getSnapshot().archive).toBe('deliverables')
    dispose()
  })

  // 负例留证 2026-11-28：openSubagentAside 在窄屏 (<768px) 仍传 preferNewPane: true ⇒ 强拆两列 195px 裁切标签（BUG-414）；按 viewportWidth 门控即绿。BUG-414
  it('BUG-414：openSubagentAside 在 <768px 窄屏禁用 preferNewPane 分屏', async () => {
    const { openSubagentAside } = await import('../../../packages/company-pack/src/client/ux/company-triggers-shortcuts.ts')
    const openResource = vi.fn()
    const sidebarRight = { mounted: { getSnapshot: () => 's1' as SessionId, subscribe: () => () => {} }, openResource }
    openSubagentAside(sidebarRight, 's1' as SessionId, 'child-1' as SessionId, undefined, 390)
    expect(openResource).toHaveBeenLastCalledWith(
      expect.stringContaining('subagentchat/session/child-1'),
      { preferNewPane: false },
    )
    openSubagentAside(sidebarRight, 's1' as SessionId, 'child-1' as SessionId, undefined, 1280)
    expect(openResource).toHaveBeenLastCalledWith(
      expect.stringContaining('subagentchat/session/child-1'),
      { preferNewPane: true },
    )
  })

  // 负例留证 2026-12-04：BUG-486 —— openSubagentAside 硬编码 mode='continuable' ⇒ one-shot 只读子代理被打开成可写编辑器，红；透传真实 mode 后绿。
  it('BUG-486：openSubagentAside 透传真实 mode=one-shot 与 direct parent 而不硬编码 continuable', async () => {
    const { openSubagentAside } = await import('../../../packages/company-pack/src/client/ux/company-triggers-shortcuts.ts')
    const openResource = vi.fn()
    const sidebarRight = { mounted: { getSnapshot: () => 's1' as SessionId, subscribe: () => () => {} }, openResource }
    openSubagentAside(sidebarRight, 'vp-eng-1' as SessionId, 'worker-1' as SessionId, undefined, 1280, 'one-shot')
    expect(openResource).toHaveBeenLastCalledWith(
      'dsh-resource://subagentchat/session/worker-1?parent=vp-eng-1&mode=one-shot',
      { preferNewPane: true },
    )
  })

  // 负例留证 2026-12-07：BUG-602 —— openSubagentAside 未拦截 mode="external" 时错误调用 openResource 红；补拦截后绿。
  it('BUG-602：openSubagentAside 遇到 mode="external" 直接拒绝打开无效 subagentchat 资源页签', async () => {
    const { openSubagentAside } = await import('../../../packages/company-pack/src/client/ux/company-triggers-shortcuts.ts')
    const openResource = vi.fn()
    const sidebarRight = { mounted: { getSnapshot: () => 's1' as SessionId, subscribe: () => () => {} }, openResource }
    openSubagentAside(sidebarRight, 'lead-1' as SessionId, 'ext-1' as SessionId, undefined, 1280, 'external')
    expect(openResource).not.toHaveBeenCalled()
  })

  // 负例留证 2026-12-07：BUG-618 —— registerCompanyShortcuts 无 canOpen 门控 ⇒ standard / 工坊会话按 Alt+Shift+1/2/3 强行弹开作战室或档案室；补 canOpen 门控后绿。BUG-618
  it('BUG-618：canOpen 返回 false 时 Alt+Shift+1/2/3 不拦截且不打开公司页签', () => {
    let listener: ((input: ShortcutFixedInput) => void) | null = null
    const openTab = vi.fn()
    const returnToMain = vi.fn()
    const hubStore = createHubSubViewStore()
    let allowed = false
    const dispose = registerCompanyShortcuts(
      {
        registerFixed: () => () => {},
        observeFixedInput: (fn) => { listener = fn; return () => { listener = null } },
      },
      {
        sidebarRight: {
          mounted: { getSnapshot: () => 's-std', subscribe: () => () => {} },
          openTab,
        },
        hubStore,
        t,
        returnToMain,
        canOpen: () => allowed,
      },
    )

    const consume = vi.fn()
    for (const code of ['Digit1', 'Digit2', 'Digit3'] as const) {
      listener!({
        type: 'keydown',
        gesture: { code, control: false, alt: true, shift: true, meta: false, repeat: false, composing: false, defaultPrevented: false },
        context: { region: 'page', modal: null, target: null },
        consume,
      })
    }
    expect(consume).not.toHaveBeenCalled()
    expect(openTab).not.toHaveBeenCalled()
    expect(returnToMain).not.toHaveBeenCalled()

    allowed = true
    expect(listener).not.toBeNull()
    if (listener !== null) {
      Reflect.apply(listener, undefined, [{
        type: 'keyup',
        gesture: { code: 'Digit1', control: false, alt: true, shift: true, meta: false, repeat: false, composing: false, defaultPrevented: false },
        context: { region: 'page', modal: null, target: null },
        consume,
      }])
    }
    listener!({
      type: 'keydown',
      gesture: { code: 'Digit1', control: false, alt: false, shift: true, meta: false, repeat: false, composing: false, defaultPrevented: false },
      context: { region: 'page', modal: null, target: null },
      consume,
    })
    listener!({
      type: 'keydown',
      gesture: { code: 'KeyA', control: false, alt: true, shift: true, meta: false, repeat: false, composing: false, defaultPrevented: false },
      context: { region: 'page', modal: null, target: null },
      consume,
    })
    listener!({
      type: 'keydown',
      gesture: { code: 'Digit1', control: false, alt: true, shift: true, meta: false, repeat: false, composing: false, defaultPrevented: false },
      context: { region: 'page', modal: null, target: null },
      consume,
    })
    expect(consume).toHaveBeenCalledOnce()
    expect(openTab).toHaveBeenCalledWith('company-ops')
    dispose()
  })

  it('Wave 3 UX-18: Alt+Shift+2 routes to openHq("overview") when provided', () => {
    let listener: ((input: ShortcutFixedInput) => void) | null = null
    const openHq = vi.fn()
    const dispose = registerCompanyShortcuts(
      {
        registerFixed: () => () => {},
        observeFixedInput: (fn) => { listener = fn; return () => { listener = null } },
      },
      {
        sidebarRight: { mounted: { getSnapshot: () => 's-active', subscribe: () => () => {} }, openTab: vi.fn() },
        hubStore: createHubSubViewStore(),
        openHq,
        t,
      },
    )
    const consume = vi.fn()
    listener!({
      type: 'keydown',
      gesture: { code: 'Digit2', control: false, alt: true, shift: true, meta: false, repeat: false, composing: false, defaultPrevented: false },
      context: { region: 'page', modal: null, target: null },
      consume,
    })
    expect(consume).toHaveBeenCalledOnce()
    expect(openHq).toHaveBeenCalledWith('overview')
    dispose()
  })

  it('non-CEO seat appends mention-only disambiguation suffix for other roles in @ trigger', async () => {
    const controller = new AbortController()
    const source = createCompanyRoleTriggerSource(t, () => true, () => 'cfo')
    const items = await source.candidates({ sessionId: 's-cfo' as SessionId }, {
      query: '',
      position: 'inline',
      drilled: false,
      signal: controller.signal,
    })
    const cmo = items.find(i => i.name === 'cmo')
    const cfo = items.find(i => i.name === 'cfo')
    expect(cmo?.description).toContain(zh['trigger.mentionOnlySuffix'])
    expect(cfo?.description).not.toContain(zh['trigger.mentionOnlySuffix'])

    const ceoSource = createCompanyRoleTriggerSource(t, () => true, () => 'ceo')
    const ceoItems = await ceoSource.candidates({ sessionId: 's-ceo' as SessionId }, {
      query: '',
      position: 'inline',
      drilled: false,
      signal: controller.signal,
    })
    expect(ceoItems.find(i => i.name === 'cmo')?.description).not.toContain(zh['trigger.mentionOnlySuffix'])
  })
})
