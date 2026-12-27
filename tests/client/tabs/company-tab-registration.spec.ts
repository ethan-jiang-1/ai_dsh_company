// @vitest-environment happy-dom
// 负例留证 2026-12-04：OpsGuideEntry 未调 useTabInfo.tab.actions.openTab(kind, { replaceTab: true }) 且 entryId 存在时强制回退 copy.description ⇒
// BUG-460 红；收紧后绿。BUG-460
// 负例留证 2026-12-04：company-ops openSession 与 company-archive openFinal/openMotion 未调用 returnToMain / openOnSessionSurface ⇒ HQ
// 态不退遮罩且右栏抛错，BUG-464 红；收紧后绿。BUG-464
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { Context } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { SidebarRightTabRegistry } from '@deepseek-ai/dsh-client-ui-sidebar-right/tab-registry'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import type { CompanyTabRegistrationData } from '../../../packages/company-pack/src/client/tabs/company-tab-registration.ts'
import { ArchiveHubTab, OpsHubTab } from '../../../packages/company-pack/src/client/tabs/company-hub-tabs.tsx'
import { createHubSubViewStore, type HubSubViewState } from '../../../packages/company-pack/src/client/contract/hub-subview-store.ts'
import {
  ArchiveTabTitle, OpsTabTitle,
  ArchiveGuideEntry, OpsGuideEntry,
  ArchiveGuideIcon, OpsGuideIcon,
  TAB_IDENTITY,
} from '../../../packages/company-pack/src/client/contract/tab-icons.tsx'
import tabIconsCss from '../../../packages/company-pack/src/client/contract/tab-icons.module.css'
import { describe, expect, it, onTestFinished, vi } from 'vitest'
import { registerCompanyTabs } from '../../../packages/company-pack/src/client/tabs/company-tab-registration.ts'
import { TAB_COPY_KEYS, tabCopyFor, type FaceKey } from '../../../packages/company-pack/src/client/contract/tab-copy.ts'
import { en, zh } from '../../../packages/company-pack/src/client/locales.ts'
import { translateWithLocaleRuntime } from '../../support/company-slot-runtime.ts'
import { installGlobalStyles } from '../../../packages/company-pack/src/client/contract/global-style-mount.ts'
import { readClientGlobalCss } from '../../support/client-css-sources.ts'

const EXPECTED_TYPES = [
  { id: 'dsh-company-pack/ops', kind: 'company-ops', title: zh['tabs.ops.label'], order: 20, description: zh['tabs.ops.description'] },
  { id: 'dsh-company-pack/archive', kind: 'company-archive', title: zh['tabs.archive.label'], order: 30, description: zh['tabs.archive.description'] },
] as const

const BODY_COMPONENTS = [OpsHubTab, ArchiveHubTab]
const TITLE_COMPONENTS = [OpsTabTitle, ArchiveTabTitle]
const GUIDE_COMPONENTS = [OpsGuideEntry, ArchiveGuideEntry]
const GUIDE_ICONS = [OpsGuideIcon, ArchiveGuideIcon]
const BODY_SLOT = 'sidebar.right.pane.tab'
const TITLE_SLOT = 'sidebar.right.pane.tab.title'
const GUIDE_SLOT = 'sidebar.right.tab.guide.entry'
const BODY_OWNER = 'company.test.body-owner'
const TITLE_OWNER = 'company.test.title-owner'
const GUIDE_OWNER = 'company.test.guide-owner'
const EMPTY_ENTRY = () => null
const KEYED_SESSION = { kind: 'keyed', scope: 'session' } as const

function tabData(
  t: CompanyTabRegistrationData['t'] = ((key: keyof typeof zh) => zh[key]) as CompanyTabRegistrationData['t'],
  withSplit = false,
) {
  const attention = createAttentionRegistry()
  const pending = { kind: 'question', sessionId: 'test-session', what: 'Open item', since: 1 } as const
  attention.begin(pending)
  const data: CompanyTabRegistrationData = {
    attention,
    leadOf: vi.fn((sessionId: SessionId) => sessionId),
    follow: vi.fn(async function* () {}),
    floatTab: vi.fn(),
    unfloatTab: vi.fn(),
    pageHistory: vi.fn(async () => ({ ok: false as const })),
    openMember: vi.fn(async () => {}),
    readLedger: vi.fn(async () => ({ ok: true as const, text: 'ledger text', eof: true })),
    readCatalog: vi.fn(async () => ({ ok: true as const, text: 'catalog text', eof: true })),
    ...(withSplit ? { openSplit: vi.fn() } : {}),
    t,
  }
  return { data, pending }
}

function mountCompanyTabs(ctx: Context, data: CompanyTabRegistrationData) {
  return ctx.plugin({
    inject: ['slots', 'sidebarRightTabs', 'sidebarRight', 'uiWorkspace'],
    apply: (scoped) => { registerCompanyTabs(scoped, data) },
  })
}

function mountRootDeclarations(ctx: Context) {
  return ctx.plugin({
    inject: ['slots'],
    apply: (scoped) => {
      Reflect.apply(scoped.slots.register, scoped.slots, [{
        name: 'root',
        children: {
          [BODY_OWNER]: { kind: 'single', scope: 'root' },
          [TITLE_OWNER]: { kind: 'single', scope: 'root' },
          [GUIDE_OWNER]: { kind: 'single', scope: 'root' },
        },
      }, EMPTY_ENTRY])
    },
  })
}

function mountKeyedDeclaration(ctx: Context, owner: string, slot: string) {
  return ctx.plugin({
    inject: ['slots'],
    apply: (scoped) => {
      Reflect.apply(scoped.slots.register, scoped.slots, [{ name: owner, children: { [slot]: KEYED_SESSION } }, EMPTY_ENTRY])
    },
  })
}

async function mountHarness(
  t?: CompanyTabRegistrationData['t'],
  withSplit = false,
  mounted?: { readonly getSnapshot: () => string | undefined; readonly subscribe: (listener: () => void) => () => void },
) {
  const ctx = new Context()
  const slots = new SlotRegistry(ctx)
  const sidebarRightTabs = new SidebarRightTabRegistry(ctx)
  const { data, pending } = tabData(t, withSplit)
  const openTab = vi.fn()
  const openResource = vi.fn()
  const openSession = vi.fn()
  ctx.provide('sidebarRightTabs', sidebarRightTabs)
  ctx.provide('sidebarRight', {
    openTab,
    openResource,
    ...(mounted === undefined ? {} : { mounted }),
  })
  ctx.provide('uiWorkspace', { openSession })
  onTestFinished(async () => { await ctx.fiber.dispose() })
  const companyFiber = mountCompanyTabs(ctx, data)
  onTestFinished(async () => { await companyFiber.dispose() })
  await companyFiber.await()
  return { ctx, slots, sidebarRightTabs, data, pending, openTab, openResource, openSession, companyFiber }
}

async function declareRoot(harness: Awaited<ReturnType<typeof mountHarness>>) {
  const fiber = mountRootDeclarations(harness.ctx)
  onTestFinished(async () => { await fiber.dispose() })
  await fiber.await()
  return fiber
}

async function declareSlot(harness: Awaited<ReturnType<typeof mountHarness>>, owner: string, slot: string) {
  const fiber = mountKeyedDeclaration(harness.ctx, owner, slot)
  onTestFinished(async () => { await fiber.dispose() })
  await fiber.await()
  return fiber
}

describe('company tab registration', () => {
  it('registers all tab types and guide icons before any slot declaration', async () => {
    const harness = await mountHarness()
    const declaredTypes = harness.sidebarRightTabs.entries()
    expect(declaredTypes.map(({ id, kind, title, guide }) => ({
      id, kind, title: title(''), guide: guide?.map(entry => [entry.id, entry.order, entry.title(), entry.description?.()]),
    }))).toEqual(EXPECTED_TYPES.map(type => ({
      id: type.id,
      kind: type.kind,
      title: type.title,
      guide: [[type.id, type.order, type.title, type.description]],
    })))
    expect(declaredTypes.map(definition => definition.guide?.[0]?.icon)).toEqual(GUIDE_ICONS)

    // 类型阶段已注册，但三个 slots.inject 都在等真实 SlotRegistry 声明，不提前注册。
    expect(harness.slots.entries(BODY_SLOT)).toEqual([])
    expect(harness.slots.entries(TITLE_SLOT)).toEqual([])
    expect(harness.slots.entries(GUIDE_SLOT)).toEqual([])
  })

  it('mounts body, title and guide only after declarations, with injected data intact', async () => {
    const harness = await mountHarness(undefined, true)
    await declareRoot(harness)
    const bodyFiber = await declareSlot(harness, BODY_OWNER, BODY_SLOT)
    const bodyEntries = harness.slots.entries(BODY_SLOT)
    expect(bodyEntries.map(entry => entry.options.key)).toEqual(EXPECTED_TYPES.map(type => type.id))
    expect(bodyEntries.every(entry => entry.locale === 'company'), 'body 槽必须拿到 company t seat').toBe(true)
    expect(bodyEntries.map(entry => entry.component)).toEqual(BODY_COMPONENTS)
    expect(harness.slots.entries(TITLE_SLOT)).toEqual([])
    expect(harness.slots.entries(GUIDE_SLOT)).toEqual([])

    const bodyProps = bodyEntries.map(entry => entry.inject?.() ?? {})
    const hubStore = createHubSubViewStore()
    const opsProps = bodyProps[0]!
    expect(opsProps.floatTab).toBe(harness.data.floatTab)
    expect(opsProps.unfloatTab).toBe(harness.data.unfloatTab)
    expect(opsProps.leadOf).toBe(harness.data.leadOf)
    expect(opsProps.follow).toBe(harness.data.follow)
    expect(opsProps.attention).toBe(harness.data.attention)
    expect((opsProps.attention as typeof harness.data.attention).list()).toEqual([harness.pending])
    expect((opsProps.hooks as { hubState: { getSnapshot(): HubSubViewState } }).hubState.getSnapshot().ops).toBe('presence')
    ;(opsProps.selectSection as typeof hubStore.select)('ops', 'board')
    expect((opsProps.hooks as { hubState: { getSnapshot(): HubSubViewState } }).hubState.getSnapshot().ops).toBe('board')
    ;(opsProps.openSession as (sessionId: SessionId) => void)('test-session' as SessionId)
    expect(harness.openSession).toHaveBeenCalledWith('test-session')
    const member = { id: 'member-1', role: 'teammate' } as const
    await (opsProps.openMember as CompanyTabRegistrationData['openMember'])('child-session' as SessionId, member)
    expect(harness.data.openMember).toHaveBeenCalledWith('child-session', member)

    const archiveProps = bodyProps[1]!
    expect(archiveProps.floatTab).toBe(harness.data.floatTab)
    expect(archiveProps.unfloatTab).toBe(harness.data.unfloatTab)
    const signal = new AbortController().signal
    await expect((archiveProps.readLedger as CompanyTabRegistrationData['readLedger'])('lead-session' as SessionId, signal)).resolves.toEqual({ ok: true, text: 'ledger text', eof: true })
    expect(harness.data.readLedger).toHaveBeenCalledWith('lead-session', signal)
    expect(archiveProps.readCatalog).toBe(harness.data.readCatalog)
    await expect((archiveProps.readCatalog as CompanyTabRegistrationData['readCatalog'])('lead-session' as SessionId, signal)).resolves.toEqual({ ok: true, text: 'catalog text', eof: true })
    expect(harness.data.readCatalog).toHaveBeenCalledWith('lead-session', signal)
    ;(archiveProps.openFinal as (sid: SessionId, path: string) => void)('lead-session' as SessionId, 'final.md')
    ;(archiveProps.openMotion as (sid: SessionId, slug: string) => void)('lead-session' as SessionId, 'demo-slug')
    expect(harness.openResource).toHaveBeenCalledTimes(2)

    // Render GuideIcon / GuideEntry / TabTitle variations (with/without className & empty description)
    expect(renderToStaticMarkup(createElement(OpsGuideIcon, { size: 18, className: 'extra' }))).toContain('extra')
    expect(renderToStaticMarkup(createElement(ArchiveGuideIcon, {}))).toContain('<svg')
    expect(renderToStaticMarkup(createElement(OpsGuideEntry, { kind: 'company-ops', description: '', openTab: vi.fn(), t: harness.data.t }))).toContain(zh['tabs.ops.label'])
    const opsTitleMarkup = renderToStaticMarkup(createElement(OpsTabTitle, { t: harness.data.t }))
    expect(opsTitleMarkup).toContain(zh['tabs.ops.label'])
    expect(opsTitleMarkup).toContain(`<span class="${tabIconsCss['wk-tab-title']}"`)
    expect(opsTitleMarkup).toContain(`<span class="${tabIconsCss['wk-tab-icon']} ${tabIconsCss['wk-tone-overview']}" aria-hidden="true">`)
    expect(opsTitleMarkup).not.toContain(`${tabIconsCss['wk-tab-title']} ${tabIconsCss['wk-tone-overview']}`)
    const archiveTitleMarkup = renderToStaticMarkup(createElement(ArchiveTabTitle, { t: harness.data.t }))
    expect(archiveTitleMarkup).toContain(`<span class="${tabIconsCss['wk-tab-icon']} ${tabIconsCss['wk-tone-archive']}" aria-hidden="true">`)
    expect(archiveTitleMarkup).not.toContain(`${tabIconsCss['wk-tab-title']} ${tabIconsCss['wk-tone-archive']}`)

    const titleFiber = await declareSlot(harness, TITLE_OWNER, TITLE_SLOT)
    expect(harness.slots.entries(TITLE_SLOT).map(entry => entry.options.key)).toEqual(EXPECTED_TYPES.map(type => type.id))
    expect(harness.slots.entries(TITLE_SLOT).map(entry => entry.component)).toEqual(TITLE_COMPONENTS)
    expect(harness.slots.entries(TITLE_SLOT).every(entry => entry.locale === 'company'), 'title 槽必须拿到 company t seat').toBe(true)
    expect(harness.slots.entries(GUIDE_SLOT)).toEqual([])

    const guideFiber = await declareSlot(harness, GUIDE_OWNER, GUIDE_SLOT)
    const guideEntries = harness.slots.entries(GUIDE_SLOT)
    expect(guideEntries.map(entry => entry.options.key)).toEqual(EXPECTED_TYPES.map(type => type.id))
    expect(guideEntries.map(entry => entry.component)).toEqual(GUIDE_COMPONENTS)
    expect(guideEntries.every(entry => entry.locale === 'company'), 'guide 槽必须拿到 company t seat').toBe(true)
    for (const [index, entry] of guideEntries.entries()) {
      const props = entry.inject?.() ?? {}
      expect(Object.keys(props)).toEqual(['openTab'])
      ;(props.openTab as (kind: string) => void)(EXPECTED_TYPES[index]!.kind)
    }
    expect(harness.openTab.mock.calls).toEqual(EXPECTED_TYPES.map(type => [type.kind]))

    await bodyFiber.dispose()
    await titleFiber.dispose()
    await guideFiber.dispose()
  })

  it('页签 title/guide 文案随 locale 实时切换（不是注册时捕获）', async () => {
    let dict: Record<string, string> = zh
    const t = ((key: string) => dict[key] ?? key) as CompanyTabRegistrationData['t']
    const harness = await mountHarness(t)
    const ops = harness.sidebarRightTabs.entries().find(definition => definition.id === 'dsh-company-pack/ops')
    expect(ops, 'ops tab type').toBeDefined()
    expect(ops!.title('')).toBe(zh['tabs.ops.label'])
    expect(ops!.guide?.[0]?.description?.()).toBe(zh['tabs.ops.description'])
    dict = en
    expect(ops!.title('')).toBe(en['tabs.ops.label'])
    expect(ops!.guide?.[0]?.description?.()).toBe(en['tabs.ops.description'])
    dict = zh
    expect(ops!.title('')).toBe(zh['tabs.ops.label'])
  })

  it('collapses one declaration at a time; reinstallation and final unload stay scoped', async () => {
    const harness = await mountHarness()
    await declareRoot(harness)
    let bodyFiber = await declareSlot(harness, BODY_OWNER, BODY_SLOT)
    for (const entry of harness.slots.entries(BODY_SLOT)) entry.inject?.()
    let titleFiber = await declareSlot(harness, TITLE_OWNER, TITLE_SLOT)
    let guideFiber = await declareSlot(harness, GUIDE_OWNER, GUIDE_SLOT)

    await bodyFiber.dispose()
    expect(harness.slots.entries(BODY_SLOT)).toEqual([])
    expect(harness.slots.entries(TITLE_SLOT).map(entry => entry.options.key)).toEqual(EXPECTED_TYPES.map(type => type.id))
    expect(harness.slots.entries(GUIDE_SLOT).map(entry => entry.options.key)).toEqual(EXPECTED_TYPES.map(type => type.id))
    bodyFiber = await declareSlot(harness, BODY_OWNER, BODY_SLOT)
    expect(harness.slots.entries(BODY_SLOT).map(entry => entry.component)).toEqual(BODY_COMPONENTS)

    await titleFiber.dispose()
    expect(harness.slots.entries(TITLE_SLOT)).toEqual([])
    expect(harness.slots.entries(BODY_SLOT).map(entry => entry.options.key)).toEqual(EXPECTED_TYPES.map(type => type.id))
    expect(harness.slots.entries(GUIDE_SLOT).map(entry => entry.options.key)).toEqual(EXPECTED_TYPES.map(type => type.id))
    titleFiber = await declareSlot(harness, TITLE_OWNER, TITLE_SLOT)
    expect(harness.slots.entries(TITLE_SLOT).map(entry => entry.component)).toEqual(TITLE_COMPONENTS)

    await guideFiber.dispose()
    expect(harness.slots.entries(GUIDE_SLOT)).toEqual([])
    expect(harness.slots.entries(BODY_SLOT).map(entry => entry.options.key)).toEqual(EXPECTED_TYPES.map(type => type.id))
    expect(harness.slots.entries(TITLE_SLOT).map(entry => entry.options.key)).toEqual(EXPECTED_TYPES.map(type => type.id))
    guideFiber = await declareSlot(harness, GUIDE_OWNER, GUIDE_SLOT)
    const restoredGuideEntries = harness.slots.entries(GUIDE_SLOT)
    expect(restoredGuideEntries.map(entry => entry.component)).toEqual(GUIDE_COMPONENTS)
    for (const [index, entry] of restoredGuideEntries.entries()) {
      const props = entry.inject?.() ?? {}
      ;(props.openTab as (kind: string) => void)(EXPECTED_TYPES[index]!.kind)
    }
    expect(harness.openTab.mock.calls).toHaveLength(EXPECTED_TYPES.length)

    await harness.companyFiber.dispose()
    expect(harness.sidebarRightTabs.entries()).toEqual([])
    expect(harness.sidebarRightTabs.guide()).toEqual([])
    expect(harness.slots.entries(BODY_SLOT)).toEqual([])
    expect(harness.slots.entries(TITLE_SLOT)).toEqual([])
    expect(harness.slots.entries(GUIDE_SLOT)).toEqual([])
    await bodyFiber.dispose()
    await titleFiber.dispose()
    await guideFiber.dispose()
  })

  // 负例留证 2026-12-08：BUG-637。真树把 `openTab` 改回裸 `scoped.sidebarRight.openTab(kind)` 后，
  // 本用例在"会话面未挂载"档直接抛 `sidebarRight: no session surface is mounted`（探索扫描里成 pageerror）；
  // 改走 `openOnSessionSurface` 后不抛、并在 `mounted` 就绪后补开页签。
  it('BUG-637：指南入口 openTab 走右栏守卫（无会话面时不抛同步错误，挂载就绪后再开）', async () => {
    const surface: { ready: string | undefined } = { ready: undefined }
    const listeners = new Set<() => void>()
    const mounted = {
      getSnapshot: (): string | undefined => surface.ready,
      subscribe: (listener: () => void): (() => void) => {
        listeners.add(listener)
        return () => { listeners.delete(listener) }
      },
    }
    const harness = await mountHarness(undefined, false, mounted)
    await declareRoot(harness)
    await declareSlot(harness, GUIDE_OWNER, GUIDE_SLOT)
    const injected = harness.slots.entries(GUIDE_SLOT)[0]?.inject?.() ?? {}
    expect(injected.openTab).toBeDefined()
    expect(() => { (injected.openTab as (kind: string) => void)(EXPECTED_TYPES[0].kind) }).not.toThrow()
    expect(harness.openTab).not.toHaveBeenCalled()

    surface.ready = 'session-surface'
    for (const listener of listeners) listener()
    await new Promise(resolve => setTimeout(resolve, 0))
    expect(harness.openTab).toHaveBeenCalledWith(EXPECTED_TYPES[0].kind)
  })

  it('全部 13 项页签/分段壳的 zh/en copy 与 Title/GuideEntry 组件均无中文泄漏且映射正确（真 LocaleRuntime）', () => {
    const CJK = /[\u3400-\u9fff]/u
    const zhT = translateWithLocaleRuntime(zh)
    const enT = translateWithLocaleRuntime(en)
    const faces = Object.keys(TAB_COPY_KEYS) as FaceKey[]
    expect(faces).toHaveLength(13)
    for (const face of faces) {
      const zhCopy = tabCopyFor(face, zhT)
      const enCopy = tabCopyFor(face, enT)
      for (const field of ['label', 'tooltip', 'description'] as const) {
        expect(zhCopy[field].trim(), `${face}.${field} zh`).not.toBe('')
        expect(enCopy[field].trim(), `${face}.${field} en`).not.toBe('')
        expect(enCopy[field], `${face}.${field} en 混入中文`).not.toMatch(CJK)
        expect(enCopy[field], `${face}.${field} 两种语言相同`).not.toBe(zhCopy[field])
      }
      expect(renderToStaticMarkup(createElement(TAB_IDENTITY[face].Title, { t: zhT }))).toContain(zhCopy.label)
      const enTitle = renderToStaticMarkup(createElement(TAB_IDENTITY[face].Title, { t: enT }))
      expect(enTitle).toContain(enCopy.label)
      expect(enTitle).not.toContain(zhCopy.label)
      expect(
        renderToStaticMarkup(createElement(TAB_IDENTITY[face].Entry, { t: enT, kind: face, openTab: () => {} })),
      ).toContain(enCopy.label)
    }
    expect(tabCopyFor('ops', zhT).label).toBe('作战室')
    expect(tabCopyFor('ops', enT).label).toBe('War Room')
    expect(tabCopyFor('archive', zhT).label).toBe('档案室')
    expect(tabCopyFor('archive', enT).label).toBe('Archives')
    expect(tabCopyFor('attention', enT).label).toBe('Inbox')
    expect(tabCopyFor('catalog', enT).label).toBe('Deliverables')
    expect(tabCopyFor('cultivation', enT).label).toBe('Cultivation')
  })

  it('BUG-460：sidebar.right.tab.guide.entry 优先使用 useTabInfo.tab.actions.openTab(..., { replaceTab: true }) 且 entryId 传 undefined description 时不强制回退', async () => {
    ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
    const tabOpen = vi.fn()
    const fallbackOpen = vi.fn()
    const useTabInfo = () => ({ tab: { actions: { openTab: tabOpen } } })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      const entryProps = {
        entryId: 'dsh-company-pack/ops',
        kind: 'company-ops',
        title: zh['tabs.ops.label'],
        description: undefined,
        useTabInfo,
        openTab: fallbackOpen,
        t: ((key: keyof typeof zh) => zh[key]) as CompanyTabRegistrationData['t'],
      }
      root.render(createElement(OpsGuideEntry, entryProps as Parameters<typeof OpsGuideEntry>[0]))
    })
    expect(host.querySelector(`.${tabIconsCss['wk-guide-entry-desc']}`)).toBeNull()
    expect(host.textContent).not.toContain(zh['tabs.ops.description'])
    const btn = host.querySelector(`button.${tabIconsCss['wk-guide-entry']}`) as HTMLButtonElement | null
    expect(btn).not.toBeNull()
    await act(async () => {
      btn!.click()
    })
    expect(tabOpen).toHaveBeenCalledWith('company-ops', { replaceTab: true })
    expect(fallbackOpen).not.toHaveBeenCalled()
    act(() => { root.unmount() })
    host.remove()
  })

  it('BUG-464：company-ops openSession 与 company-archive openFinal/openMotion 均触发 returnToMain 关闭 HQ 面板', async () => {
    const ctx = new Context()
    const slots = new SlotRegistry(ctx)
    const sidebarRightTabs = new SidebarRightTabRegistry(ctx)
    const returnToMain = vi.fn()
    const openResource = vi.fn()
    const openSession = vi.fn()
    const { data } = tabData()
    const withReturn = { ...data, returnToMain }
    ctx.provide('sidebarRightTabs', sidebarRightTabs)
    ctx.provide('sidebarRight', { openTab: vi.fn(), openResource })
    ctx.provide('uiWorkspace', { openSession })
    onTestFinished(async () => { await ctx.fiber.dispose() })
    const companyFiber = mountCompanyTabs(ctx, withReturn)
    onTestFinished(async () => { await companyFiber.dispose() })
    await companyFiber.await()
    const rootFiber = mountRootDeclarations(ctx)
    onTestFinished(async () => { await rootFiber.dispose() })
    await rootFiber.await()
    const bodyFiber = mountKeyedDeclaration(ctx, BODY_OWNER, BODY_SLOT)
    onTestFinished(async () => { await bodyFiber.dispose() })
    await bodyFiber.await()

    const bodyEntries = slots.entries(BODY_SLOT)
    const opsProps = bodyEntries[0]!.inject?.() ?? {}
    const archiveProps = bodyEntries[1]!.inject?.() ?? {}
    ;(opsProps.openSession as (sessionId: SessionId) => void)('s-hq' as SessionId)
    expect(openSession).toHaveBeenCalledWith('s-hq')
    expect(returnToMain).toHaveBeenCalledTimes(1)

    ;(archiveProps.openFinal as (sid: SessionId, path: string) => void)('lead-1' as SessionId, 'final.md')
    ;(archiveProps.openMotion as (sid: SessionId, slug: string) => void)('lead-1' as SessionId, 'slug-1')
    expect(openResource).toHaveBeenCalledTimes(2)
    expect(returnToMain).toHaveBeenCalledTimes(3)
  })

  // 负例留证 2026-12-04：BUG-483 —— baseHubInject 返回静态 t: data.t 覆盖 SlotRegistry 的响应式 localeSeat.t，热切语言不重算 useMemo ⇒ 本用例红；移除静态 t 注入后绿。BUG-483
  it('BUG-483：ops 与 archive 聚合页签 inject() 不注入静态 t，由框架按 locale: COMPANY_NS 注入响应式 t', async () => {
    const ctx = new Context()
    const slots = new SlotRegistry(ctx)
    const sidebarRightTabs = new SidebarRightTabRegistry(ctx)
    const { data } = tabData()
    ctx.provide('sidebarRightTabs', sidebarRightTabs)
    ctx.provide('sidebarRight', { openTab: vi.fn(), openResource: vi.fn() })
    ctx.provide('uiWorkspace', { openSession: vi.fn() })
    onTestFinished(async () => { await ctx.fiber.dispose() })
    const companyFiber = mountCompanyTabs(ctx, data)
    onTestFinished(async () => { await companyFiber.dispose() })
    await companyFiber.await()
    const rootFiber = mountRootDeclarations(ctx)
    onTestFinished(async () => { await rootFiber.dispose() })
    await rootFiber.await()
    const bodyFiber = mountKeyedDeclaration(ctx, BODY_OWNER, BODY_SLOT)
    onTestFinished(async () => { await bodyFiber.dispose() })
    await bodyFiber.await()

    const bodyEntries = slots.entries(BODY_SLOT)
    const opsProps = bodyEntries[0]!.inject?.() ?? {}
    const archiveProps = bodyEntries[1]!.inject?.() ?? {}
    expect(Object.keys(opsProps)).not.toContain('t')
    expect(Object.keys(archiveProps)).not.toContain('t')
    ;(opsProps as { consumeOpsFocus?: () => void }).consumeOpsFocus?.()
  })

  // 负例留证 2026-12-07：BUG-605 —— GuideEntryWithTabInfo 漏调 close() 且在 standard 非公司会话未隐藏入口时本用例红；补齐 close?.() 与非公司门控后绿。
  it('BUG-605：GuideEntryWithTabInfo 替换打开后同步 close() 防僵尸指南标签，且 standard 非公司会话隐藏作战室/档案室入口', async () => {
    const openTab = vi.fn()
    const close = vi.fn()
    const useTabInfo = () => ({ tab: { actions: { openTab, close } } })
    const makeSessionsHook = (preset: string) => {
      const state = {
        byId: { 's-guide': { projectionValues: { agentPreset: preset } } },
        projectionsBySession: { 's-guide': { values: { agentPreset: preset } } },
      }
      return (sel: (s: typeof state) => unknown) => sel(state)
    }

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      // 1) 公司会话：渲染入口卡，点击后依次调 openTab(kind, { replaceTab: true }) 与 close()
      await act(async () => {
        root.render(createElement(OpsGuideEntry, {
          entryId: 'dsh-company-pack/ops',
          kind: 'company-ops',
          sessionId: 's-guide',
          useSessions: makeSessionsHook('ceo'),
          useTabInfo,
          t: translateWithLocaleRuntime(zh),
        } as Parameters<typeof OpsGuideEntry>[0]))
      })
      const btn = host.querySelector(`button.${tabIconsCss['wk-guide-entry']}`) as HTMLButtonElement | null
      expect(btn).not.toBeNull()
      await act(async () => { btn!.click() })
      expect(openTab).toHaveBeenCalledWith('company-ops', { replaceTab: true })
      expect(close).toHaveBeenCalledTimes(1)

      // 2) 非公司 standard 会话：不渲染按钮，输出隐藏占位标记让原生指南页彻底不泄漏公司页签
      await act(async () => {
        root.render(createElement(OpsGuideEntry, {
          entryId: 'dsh-company-pack/ops',
          kind: 'company-ops',
          sessionId: 's-guide',
          useSessions: makeSessionsHook('standard'),
          useTabInfo,
          t: translateWithLocaleRuntime(zh),
        } as Parameters<typeof OpsGuideEntry>[0]))
      })
      expect(host.querySelector(`button.${tabIconsCss['wk-guide-entry']}`)).toBeNull()
      expect(host.querySelector('[data-company-guide-entry-hidden="company-ops"]')).not.toBeNull()

      const fallbackOpenTab = vi.fn()
      await act(async () => {
        root.render(createElement(OpsGuideEntry, {
          entryId: 'dsh-company-pack/ops',
          kind: 'company-ops',
          sessionId: 's-guide',
          useSessions: makeSessionsHook('ceo'),
          useTabInfo: () => ({}),
          openTab: fallbackOpenTab,
          t: translateWithLocaleRuntime(zh),
        } as Parameters<typeof OpsGuideEntry>[0]))
      })
      await act(async () => { (host.querySelector(`button.${tabIconsCss['wk-guide-entry']}`) as HTMLButtonElement).click() })
      await act(async () => {
        root.render(createElement(OpsGuideEntry, {
          entryId: 'dsh-company-pack/ops',
          kind: 'company-ops',
          sessionId: 's-guide',
          useSessions: makeSessionsHook('ceo'),
          openTab: fallbackOpenTab,
          t: translateWithLocaleRuntime(zh),
        } as Parameters<typeof OpsGuideEntry>[0]))
      })
      await act(async () => { (host.querySelector(`button.${tabIconsCss['wk-guide-entry']}`) as HTMLButtonElement).click() })
      await act(async () => {
        root.render(createElement(OpsGuideEntry, {
          entryId: 'dsh-company-pack/ops',
          kind: 'company-ops',
          sessionId: 's-guide',
          useSessions: makeSessionsHook('ceo'),
          useTabInfo: () => ({ tab: { actions: {} } }),
          openTab: fallbackOpenTab,
          t: translateWithLocaleRuntime(zh),
        } as Parameters<typeof OpsGuideEntry>[0]))
      })
      await act(async () => { (host.querySelector(`button.${tabIconsCss['wk-guide-entry']}`) as HTMLButtonElement).click() })
      expect(fallbackOpenTab).toHaveBeenCalledTimes(3)

      // 盲审补强：真 DSH GuideBody 会在 .entryCell 与槽组件间包一层 <span data-slot>，CSS 必须跨 data-slot 折叠直接子项 .entryCell
      const disposeStyles = installGlobalStyles(readClientGlobalCss())
      try {
        const css = document.head.querySelector('style[data-company-pack="styles"]')?.textContent ?? ''
        expect(css).toContain('[data-sidebar-right-guide] > :has([data-company-guide-entry-hidden])')
      } finally {
        disposeStyles()
      }
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})
