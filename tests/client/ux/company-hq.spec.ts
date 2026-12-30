// @vitest-environment happy-dom
// 负例留证 2026-12-20：BUG-776 —— inbox 截断/不可读被静默当空四桶；改错误态提示后绿。
/** Wave S3 全局总部 (`main` 面板 + `sidebar.panellist` + 内嵌培养会话) 单测。 */
// 负例留证 2026-11-26：en 字典混入 CJK ⇒ company-hq.spec.ts BUG-308 用例红；清除后绿。BUG-308
// 负例留证 2026-11-26：去掉 company-hq.tsx catch 后 `if (cancelled) return` 守卫 ⇒ BUG-348 用例红（卸载后清 storage key 并建孤儿会话）；还原后绿。BUG-348
// 负例留证 2026-11-27：把 CompanyHqPage 改回 `primarySession = sessionList[0]` 且不追踪 knownCultivationIds ⇒ BUG-384 用例红（create 被调用 6 次陷入循环）；
// 还原后绿。BUG-384
// 负例留证 2026-11-27：去掉 HqCultivationWorkshop / CultivationBoard 的 `language` 同步 ⇒ BUG-385 用例红（en 界面仍渲染「我的分身」）；还原后绿。BUG-385
// 负例留证 2026-11-27：HQ 台账与策略恢复传 `floatTab: noopFloat` 且 PanelFrame 忽略 floatTab 可选性 ⇒ BUG-391 用例红（HQ 内嵌卡片仍出现「浮出」死按钮）；还原后绿。BUG-391
// 负例留证 2026-11-27：HqCultivationConversationSlot 传 `hero: true`、
// 或去掉 HqCultivationWorkshop 的 `retryNonce`/`mainSessionId` 复位及 HQ 总览 `pageHistory` 合并 ⇒ BUG-393 用例红；还原后绿。BUG-393
// 负例留证 2026-11-27：openCultivation 仅弹 toast 不入 composeIntentStore ⇒ HQ 培养表单不自动展开也无来源背景预填（BUG-398）；接通后绿。BUG-398
// 负例留证 2026-11-27：CultivationCompose 缺少 intentScope 区分 HQ 与侧栏实例且 deliverables-archive 未归一 ⇒ 侧栏表单先消费并误吞 HQ 意图或归档路径拒收（BUG-399）；还原后绿。BUG-399
// 负例留证 2026-11-27：CompanyHqPage 的 SegmentedControl 缺配对 id="company-hq-segments-<sec>-panel" role="tabpanel" ⇒ 4 个分段标签全产悬空
// aria-controls（BUG-403）；接入 SegmentedTabPanels 后绿。BUG-403
// 负例留证 2026-11-28：CompanyHqPage 渲染 DeliverablesTab / LedgerTab 时漏传 useProjection ⇒ companySessionPulse 递增后 readCatalog / readLedger
// 均停留在 1 次不重读（BUG-409）；透传 primarySession 投影后绿。BUG-409
// 负例留证 2026-11-28：CompanyHqPage 会话列表直接消费 displayTitle 且仅对 blank=true 滤目录名 ⇒ 冷启动非空白未命名会话露出 company-workspace 目录名（BUG-410）；
// 改按上游 title 口径过滤目录名/ID 兜底后绿。BUG-410
// 负例留证 2026-12-04：CompanyHqPage sessionSummaryList 未过滤 standard 非公司预设且 HqCultivationWorkshop 把 standard 当可创建目标 ⇒ 普通会话混入 HQ 正式事项或拿
// standard 建培养会话，BUG-446 用例红；加 isRoleId 守卫后绿。BUG-446
// 负例留证 2026-12-04：HQ 行内「进入会话」按钮缺区分 aria-label 且 hiddenCasual=1 用复数 ⇒ BUG-447 用例红；补齐单数键与 aria-label 后绿。BUG-447
import { act, createElement, type ReactNode } from 'react'
import { CULTIVATION_COPY, makeT, HQ_VIEWS, hqIconProps, hqPageProps, hqSlotProps, passthroughSessionProvider, emptyCultivationFiles, emptyContextSources } from './company-hq-harness.ts'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, zh, type CompanyKey } from '../../../packages/company-pack/src/client/locales.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { createViewerSeatsStore } from '../../../packages/company-pack/src/client/contract/viewer-seats.ts'
import { EMPTY_STARTUP_OPTIONS, EMPTY_STARTUP_SETTINGS } from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'
import { COMPANY_HQ_CULTIVATION_SLOT, CompanyHqIcon, CompanyHqPage, createHqSectionStore, HqCultivationConversationSlot, type HqSection } from '../../../packages/company-pack/src/client/ux/company-hq.tsx'
import { registerWaveS3Ux } from '../../../packages/company-pack/src/client/ux/register-s3-ux.ts'
import { createCompanySlotRuntime, declareTestSlots } from '../../support/company-slot-runtime.ts'
import { registerWaveS1Ux } from '../../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import { createHubSubViewStore } from '../../../packages/company-pack/src/client/contract/hub-subview-store.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createCompanyToastSource } from '../../../packages/company-pack/src/client/ux/company-toast.tsx'
import { contextPayloadText } from '../../../packages/company-pack/src/lib/cultivation/cultivation-context.ts'
import { CultivationCompose } from '../../../packages/company-pack/src/client/cultivation/CultivationCompose.tsx'
import { createStartupHandlers } from '../../../packages/company-pack/src/client/startup/startup-handlers.ts'
import { createComposeIntentStore } from '../../../packages/company-pack/src/client/contract/compose-intent-store.ts'
import { decodeContextToken } from '../../../packages/company-pack/src/lib/cultivation/cultivation-context.ts'

it('S1 viewerSeats：旧单机 DOM 零差异；多节点只显示位置徽标与 self 的本地动作', async () => {
  const hqStore = createHqSectionStore()
  const startRoleSession = vi.fn()
  const startStarterMotion = vi.fn()
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  const viewerSeatsStore = createViewerSeatsStore()
  const sharedProps = (tDict: Record<CompanyKey, string>) => hqPageProps({
    t: makeT(tDict),
    useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
    useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
    selectSection: (s: HqSection) => { hqStore.select(s) },
    returnToChat: vi.fn(),
    openSession: vi.fn(),
    startRoleSession,
    openRoleProfile: vi.fn(),
    startStarterMotion,
    openMotion: vi.fn(),
    useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
      sel({ byId: {}, projectionsBySession: {} }),
    sessions: { retain: vi.fn(), create: vi.fn() },
    cultivationFiles: emptyCultivationFiles(),
    cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
    followEvents: async function* () {},
    readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
    readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
    contextSources: vi.fn(emptyContextSources),
    openContext: vi.fn(async () => ({ ok: true as const })),
    openFinal: vi.fn(),
    startupStore: createStartupStore(),
    loadStartup: vi.fn(async () => {}),
    saveStartup: vi.fn(async () => ({ ok: true as const })),
    resetStartup: vi.fn(async () => ({ ok: true as const })),
    renderSlot: () => null,
    SessionProvider: passthroughSessionProvider,
  })
  const render = async (tDict: Record<CompanyKey, string>, withStore: boolean): Promise<void> => {
    await act(async () => {
      root.render(createElement(CompanyHqPage, {
        ...sharedProps(tDict),
        ...(withStore ? { viewerSeatsStore } : {}),
      }))
    })
  }

  try {
    hqStore.select('cultivation')
    await render(zh, false)
    const legacyWithoutStore = host.innerHTML
    await render(zh, true)
    expect(host.innerHTML).toBe(legacyWithoutStore)
    expect(host.querySelectorAll('[data-hq-exec-card]')).toHaveLength(6)
    expect(host.querySelector('[data-hq-seat-position]')).toBeNull()

    expect(viewerSeatsStore.applyText(JSON.stringify({
      enabled: true,
      self: 'cfo',
      seats: { ceo: { mode: 'remote', node: 'ceo', url: 'http://127.0.0.1:3191' } },
    }))).toBe(true)
    await render(zh, true)
    expect(host.querySelectorAll('[data-hq-exec-card]')).toHaveLength(6)
    expect(host.querySelector('[data-hq-seat-position="cfo"]')?.textContent).toContain(zh['hq.execSeatSelf'])
    expect(host.querySelector('[data-hq-seat-position="ceo"]')?.getAttribute('data-position')).toBe('remote')
    expect(host.querySelector('[data-hq-seat-position="ceo"]')?.textContent).toContain(zh['hq.execSeatRemote'])
    expect(host.querySelector('[data-hq-seat-position="cmo"]')?.getAttribute('data-position')).toBe('unlisted')
    expect(host.querySelector('[data-hq-seat-position="cmo"]')?.textContent).toContain(zh['hq.execSeatUnlisted'])
    expect(host.querySelector('[data-hq-start-role="cfo"]')).not.toBeNull()
    expect(host.querySelector('[data-hq-start-role="ceo"]')).toBeNull()
    expect(host.querySelector('[data-hq-role-profile="ceo"]')).not.toBeNull()

    hqStore.select('overview')
    await render(zh, true)
    const starter = host.querySelector('[data-hq-starter-launch]') as HTMLButtonElement
    expect(starter).not.toBeNull()
    act(() => { starter.click() })
    expect(startStarterMotion).toHaveBeenLastCalledWith('cfo', expect.any(String), undefined)
  } finally {
    await act(async () => { root.unmount() })
    host.remove()
  }
})
beforeEach(() => {
  localStorage.clear()
})

describe('Wave S3 CompanyHqPage & HqCultivationConversationSlot', () => {
  it('renders CompanyHqIcon in both idle and active states, and HQ copy has zero CJK in en (BUG-308)', () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    act(() => {
      root.render(createElement(CompanyHqIcon, hqIconProps({ size: 18, active: true })))
    })
    expect(host.querySelector('[data-company-hq-icon="active"]')).not.toBeNull()

    act(() => {
      root.render(createElement(CompanyHqIcon, hqIconProps({ size: 16, active: false })))
    })
    expect(host.querySelector('[data-company-hq-icon="idle"]')).not.toBeNull()

    const hqKeys = Object.keys(zh).filter(k => k.startsWith('hq.')) as CompanyKey[]
    for (const key of hqKeys) {
      expect(zh[key].trim()).not.toBe('')
      expect(en[key].trim()).not.toBe('')
      expect(en[key]).not.toMatch(/[\u3400-\u9fff]/u)
    }

    act(() => { root.unmount() })
    host.remove()
  })

  it('switches sections (overview/ledger/strategy/cultivation), triggers returnToChat, and hosts embedded SessionProvider', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore({
      loaded: true,
      settings: EMPTY_STARTUP_SETTINGS,
      options: EMPTY_STARTUP_OPTIONS,
      optionsProblem: null,
    })
    const returnToChat = vi.fn()
    const openSession = vi.fn()
    const release = vi.fn()
    const retain = vi.fn(() => ({
      id: 'cult-s-1' as SessionId,
      ready: Promise.resolve({}),
      release,
    }))
    const create = vi.fn(async () => 'cult-s-1' as SessionId)
    const renderSlot = vi.fn((name: string) => createElement('div', { 'data-rendered-slot': name }, 'Embedded Chat'))

    const sessionState = {
      byId: {
        'lead-1': {
          id: 'lead-1' as SessionId,
          origin: 'human',
          cwd: '/tmp/ws',
          updatedAt: 100,
          running: false,
          displayTitle: 'Lead Session',
        },
        'casual-1': {
          id: 'casual-1' as SessionId,
          origin: 'human',
          cwd: '/tmp/ws',
          updatedAt: 90,
          running: false,
          displayTitle: '润色一句微信',
        },
      },
      projectionsBySession: {
        'lead-1': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 2, presentedCount: 0 } } },
        'casual-1': { values: { agentPreset: 'ceo' } },
      },
    }

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    const renderPage = async (
      overrides?: {
        byId?: Record<string, unknown>
        attention?: readonly Record<string, unknown>[]
        pageHistory?: (...args: unknown[]) => Promise<unknown>
      },
    ) => {
      const currentState = overrides?.byId === undefined
        ? sessionState
        : { byId: overrides.byId, projectionsBySession: {} }
      const pending = overrides?.attention ?? []
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: (sel: (v: string | null) => unknown) => sel(hqStore.cultivationRole.getSnapshot()),
          selectCultivationRole: (next: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(next) },
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel(pending),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          returnToChat,
          openSession,
          useSessions: (sel: (v: typeof sessionState) => unknown) => sel(currentState as typeof sessionState),
          ...(overrides?.pageHistory === undefined ? {} : { pageHistory: overrides.pageHistory }),
          sessions: { retain, create },
          cultivationFiles: {
            listJournal: async () => [],
            readHead: async () => null,
            listRecords: async () => ({ ok: true as const, names: [] }),
            readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }),
          },
          cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
          followEvents: async function* () {},
          readLedger: async () => ({ ok: true as const, text: '# Ledger' }),
          readCatalog: async () => ({ ok: true as const, text: '{"entries":[]}' }),
          contextSources: () => ({ entries: [] }),
          openContext: async () => ({ ok: true as const }),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: async () => {},
          saveStartup: async () => ({ ok: true as const }),
          resetStartup: async () => ({ ok: true as const }),
          SessionProvider: ({ children }: { children?: ReactNode }) => createElement('div', { 'data-session-provider': '1' }, children),
          renderSlot,
        })))
      })
    }

    await renderPage({
      attention: [
        { kind: 'approval', sessionId: 'lead-1', id: 'a1', what: 'Signoff item', since: 10 },
        { kind: 'escalation', sessionId: 'lead-1', id: 'e1', what: 'Needs CEO', since: 11 },
      ],
      pageHistory: async () => { throw new Error('history unavailable') },
    })
    await act(async () => { await Promise.resolve() })
    expect(host.querySelector('[data-company-hq]')).not.toBeNull()
    expect(host.textContent).toContain('Lead Session')
    expect(host.textContent).toContain('Signoff item')

    // openSession works from both session row and pending attention row
    const openBtns = Array.from(host.querySelectorAll('button')).filter(b => b.textContent?.trim() === zh['hq.openSession'])
    await act(async () => { for (const btn of openBtns) btn.click() })
    expect(openSession).toHaveBeenCalledWith('lead-1')

    // Return to Chat invokes layout.selectPanel(null)
    const backBtn = host.querySelector('[data-hq-back]') as HTMLButtonElement
    expect(backBtn).not.toBeNull()
    expect(backBtn.textContent?.trim()).toContain(zh['hq.returnToSession'].replace('{title}', 'Lead Session'))
    await act(async () => { backBtn.click() })
    expect(returnToChat).toHaveBeenCalledOnce()

    // Switch through ledger and strategy sections (populated and empty primarySession)
    hqStore.select('overview')
    hqStore.select('ledger')
    await renderPage()
    const ledgerFloatBtns = [...host.querySelectorAll('button')].filter(b => b.textContent?.trim() === zh['panel.float'])
    expect(ledgerFloatBtns).toHaveLength(0)
    hqStore.select('strategy')
    await renderPage()
    const strategyFloatBtns = [...host.querySelectorAll('button')].filter(b => b.textContent?.trim() === zh['panel.float'])
    expect(strategyFloatBtns).toHaveLength(0)
    await renderPage({ byId: {} })
    expect(host.textContent).toContain(zh['hq.empty.charter.title'])
    expect(host.textContent).not.toContain(zh['hq.sessionsEmpty'])
    hqStore.select('ledger')
    await renderPage({ byId: {} })
    expect(host.textContent).toContain(zh['hq.empty.archive.title'])

    // Switch to Cultivation Workshop & start embedded session
    hqStore.select('cultivation')
    hqStore.selectCultivationRole('ceo')
    await renderPage()
    // UX-01（方案 A）：显式选角色不自动建会话，点「启动培养对话」才惰性连接工坊会话
    expect(create).not.toHaveBeenCalled()
    await act(async () => {
      (host.querySelector('[data-hq-cultivation-start]') as HTMLButtonElement).click()
      for (let i = 0; i < 6; i++) await Promise.resolve()
    })
    expect(create).toHaveBeenCalledOnce()
    expect(retain).toHaveBeenCalledWith('cult-s-1', { source: 'companyCultivation' })
    expect(renderSlot).toHaveBeenCalledWith(COMPANY_HQ_CULTIVATION_SLOT, {})
    expect(host.querySelector('[data-rendered-slot="company.hq.cultivation.conversation"]')).not.toBeNull()

    // Unmount releases retained cultivation SessionReference cleanly
    act(() => { root.unmount() })
    expect(release).toHaveBeenCalledOnce()
    host.remove()
  })

  it('BUG-348：unmount before stored retain rejects preserves storage key and avoids orphan create', async () => {
    const hqStore348 = createHqSectionStore()
    hqStore348.select('cultivation')
    hqStore348.selectCultivationRole('ceo')
    localStorage.setItem('dsh-company-hq-cultivation:lead-1:ceo', 'stale-cult')
    let rejectReady!: (err: Error) => void
    const release = vi.fn()
    const retain = vi.fn(() => ({
      id: 'stale-cult' as SessionId,
      ready: new Promise((_resolve, reject) => { rejectReady = reject }),
      release,
    }))
    const create = vi.fn(async () => 'orphan-never' as SessionId)
    const startupStore = createStartupStore()
    const sessionState = {
      byId: { 'lead-1': { id: 'lead-1' as SessionId, origin: 'human', cwd: '/tmp/ws', updatedAt: 100 } },
      projectionsBySession: { 'lead-1': { values: { agentPreset: 'ceo' } } },
    }

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(CompanyHqPage, hqPageProps({
        t: makeT(zh),
        useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore348.store.getSnapshot()),
        useCultivationRole: (sel: (v: string | null) => unknown) => sel(hqStore348.cultivationRole.getSnapshot()),
        selectCultivationRole: (next: Parameters<typeof hqStore348.selectCultivationRole>[0]) => { hqStore348.selectCultivationRole(next) },
        useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
        selectSection: (next: HqSection) => { hqStore348.select(next) },
        returnToChat: vi.fn(),
        openSession: vi.fn(),
        useSessions: (sel: (v: typeof sessionState) => unknown) => sel(sessionState),
        sessions: { retain, create },
        cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
        cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
        followEvents: async function* () {},
        readLedger: async () => ({ ok: true as const, text: '' }),
        readCatalog: async () => ({ ok: true as const, text: '' }),
        contextSources: () => ({ entries: [] }),
        openContext: async () => ({ ok: true as const }),
        openFinal: vi.fn(),
        startupStore,
        loadStartup: async () => {},
        saveStartup: async () => ({ ok: true as const }),
        resetStartup: async () => ({ ok: true as const }),
        SessionProvider: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
        renderSlot: () => null,
      })))
    })

    act(() => { root.unmount() })
    rejectReady(new Error('not found'))
    await Promise.resolve()
    await Promise.resolve()

    expect(release).toHaveBeenCalled()
    expect(localStorage.getItem('dsh-company-hq-cultivation:lead-1:ceo')).toBe('stale-cult')
    expect(create).not.toHaveBeenCalled()
    host.remove()
  })

  it('HqCultivationConversationSlot renders conversation.content with variant embedded', () => {
    const renderFactorySlot = vi.fn((
      _slot: string,
      _opts: unknown,
      config?: { slots?: { views?: (props: { renderSlot: (n: string, args: unknown) => ReactNode }) => ReactNode } },
    ) => {
      const inner = config?.slots?.views?.({
        renderSlot: (name: string, args: unknown) => createElement('span', { 'data-inner-view': `${name}:${JSON.stringify(args)}` }),
      })
      return createElement('div', { 'data-embedded-ok': '1' }, inner)
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    act(() => {
      root.render(createElement(HqCultivationConversationSlot, hqSlotProps({
        sessionId: 'cult-1',
        useSession: (sel: (v: {
          blank: boolean
          awaitingFirstTurn: boolean
          running: boolean
          promptAttempted: boolean
          openState: string
          subagent?: { address: { mode: string }; parentAvailable?: boolean }
        }) => unknown) =>
          sel({ blank: true, awaitingFirstTurn: false, running: false, promptAttempted: false, openState: 'open' }),
        useConversation: (sel: (v: { activeTargets: Set<string> }) => unknown) => sel({ activeTargets: new Set() }),
        useSessions: (sel: (v: { byId: Record<string, { blank: boolean }> }) => unknown) => sel({ byId: { 'cult-1': { blank: true } } }),
        renderFactorySlot,
      })))
    })
    expect(renderFactorySlot).toHaveBeenCalled()
    expect(renderFactorySlot.mock.calls.at(-1)?.[0]).toBe('conversation.content')
    const factoryProps = renderFactorySlot.mock.calls.at(-1)?.[1] as {
      variant?: unknown
      phase?: unknown
      hero?: unknown
      onWorkspaceSelected?: unknown
    } | undefined
    expect(factoryProps).toMatchObject({ variant: 'embedded', phase: 'active', hero: false })
    expect(typeof factoryProps?.onWorkspaceSelected).toBe('function')
    expect(typeof (renderFactorySlot.mock.calls.at(-1)?.[2] as { readonly slots?: unknown } | undefined)?.slots).toBe('object')
    expect(host.querySelector('[data-inner-view*="conversation.session"]')).not.toBeNull()

    act(() => {
      root.render(createElement(HqCultivationConversationSlot, hqSlotProps({
        sessionId: 'cult-1',
        useSession: (sel: (v: {
          blank: boolean
          awaitingFirstTurn: boolean
          running: boolean
          promptAttempted: boolean
          openState: string
        }) => unknown) =>
          sel({ blank: true, awaitingFirstTurn: true, running: true, promptAttempted: true, openState: 'loading' }),
        useConversation: (sel: (v: { activeTargets: Set<string> }) => unknown) => sel({ activeTargets: new Set(['t1']) }),
        useSessions: (sel: (v: { byId: Record<string, { blank: boolean }> }) => unknown) => sel({ byId: { 'cult-1': { blank: false } } }),
        renderFactorySlot,
      })))
    })
    expect(renderFactorySlot.mock.calls.at(-1)?.[0]).toBe('conversation.content')
    const factoryPropsAfterLoad = renderFactorySlot.mock.calls.at(-1)?.[1] as {
      variant?: unknown
      phase?: unknown
      hero?: unknown
      onWorkspaceSelected?: unknown
    } | undefined
    expect(factoryPropsAfterLoad).toMatchObject({ variant: 'embedded', phase: 'active', hero: false })
    expect(typeof factoryPropsAfterLoad?.onWorkspaceSelected).toBe('function')
    expect(typeof (renderFactorySlot.mock.calls.at(-1)?.[2] as { readonly slots?: unknown } | undefined)?.slots).toBe('object')
    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-12-05：BUG-567 —— starter 带草稿时静默覆盖；本组用例要求先确认、force 才覆盖。
  describe('BUG-567：starter 草稿确认与 HQ 零会话/零工作区守卫', () => {
  // 负例留证 2026-12-05：BUG-547 —— openRoleProfile 忽略 HQ 已解析的 primarySession、回落到 mainView ⇒ 异盘/standard 主视图下打开错盘档案；本用例红；按显式 session 拼资源地址后绿。
    describe('BUG-547：HQ 主会话锚定', () => {
      it('BUG-566：registerWaveS3Ux opens HQ via openHq, wires all HQ actions + delayed sidebarRight mount, and disposes cleanly (HMR)', async () => {
        const harness = await createCompanySlotRuntime('zh')
        try {
          const selectPanel = vi.fn()
          const openResource = vi.fn()
          const openSession = vi.fn()
          const startSession = vi.fn()
          const toastSource = createCompanyToastSource()
          harness.provideLayout(selectPanel)
          const sidebar = harness.provideSidebarRight({ initialMounted: undefined, onOpenResource: openResource })
          Reflect.apply(Reflect.get(harness.ctx, 'provide'), harness.ctx, ['uiWorkspace', { openSession, startSession }])
          harness.remote.provideNamespaces({
            session: { follow: async function* () {} },
            workspaceFiles: { read: async () => ({ ok: true, value: { text: '', eof: true } }) },
            commands: { execute: async () => ({ ok: true }) },
          })
          await declareTestSlots(harness.runtime, {
            'sidebar.panellist': { kind: 'list', scope: 'root' },
            'sidebar.panellist.trailing': { kind: 'list', scope: 'root' },
            main: { kind: 'keyed', scope: 'root' },
          })

          let handle!: ReturnType<typeof registerWaveS3Ux>
          const mounted = await harness.mountPlugin((ctx) => {
            handle = registerWaveS3Ux(ctx, {
              attention: createAttentionRegistry(),
              startupStore: createStartupStore(),
              createStartupHandlers,
              hqViews: HQ_VIEWS,
              toastSource,
            })
          })

          handle.openHq()
          handle.openHq('cultivation')
          handle.openHq('cultivation', { cultivationRole: 'vp-eng' })
          expect(selectPanel).toHaveBeenCalledTimes(3)
          const navDef = harness.slotEntries('sidebar.panellist')[0]
          expect(navDef?.options.label?.()).toBe(zh['hq.panel'])
          expect(harness.slotEntries(COMPANY_HQ_CULTIVATION_SLOT)).toHaveLength(1)
          const mainDef = harness.slotEntries('main')[0]
          const injected = mainDef?.inject?.() as {
            hooks: { hqSection: { getSnapshot(): string }; cultivationRole: { getSnapshot(): string | null } }
            selectSection: (section: string) => void
            selectCultivationRole: (role: string | null) => void
            clearHqFocus: () => void
            returnToChat: () => void
            openSession: (sessionId: SessionId) => void
            startRoleSession: (role: string, workspaceId?: string) => void
            startStarterMotion: (role: string, prompt: string, options?: { readonly force?: boolean }) => 'started' | 'draft-blocked' | 'no-workspace'
            openMotion: (sessionId: SessionId, slug: string) => void
            openFinal: (sessionId: SessionId, path: string) => void
            openWorkspaceFile: (sessionId: SessionId, path: string) => void
            pageHistory?: unknown
            openRoleProfile: (role: string, sessionId?: SessionId) => void
          }
          expect(injected.hooks.cultivationRole.getSnapshot()).toBe('vp-eng')
          expect(injected.pageHistory).toBeUndefined()

          // 负例留证 2026-12-05：BUG-565 —— 零会话 openRoleProfile 先关 HQ 再静默超时、零工作区 startRoleSession 清空主视图；
          // 下列断言在修复前红（selectPanel 多一次 / Toast 为空），加前置守卫与引导后绿。
          const panelCallsBefore = selectPanel.mock.calls.length
          injected.openRoleProfile('vp-eng')
          expect(selectPanel).toHaveBeenCalledTimes(panelCallsBefore)
          expect(openResource).not.toHaveBeenCalled()
          expect(toastSource.store.getSnapshot()?.text).toBe(zh['toast.roleProfileNeedSession'])
          injected.startRoleSession('cfo')
          expect(selectPanel).toHaveBeenCalledTimes(panelCallsBefore)
          expect(startSession).not.toHaveBeenCalled()
          expect(toastSource.store.getSnapshot()?.text).toBe(zh['toast.roleSessionNeedWorkspace'])

          // BUG-567：主视图会话有未发送草稿时，starter 必须返回 draft-blocked 而不是覆盖；force 才越过草稿守卫。
          const sDraft = await harness.sessions.add({ id: 's-draft' })
          const draftRef = harness.sessions.retain('s-draft' as SessionId)
          // retain 会重写 retainedBy，故 mainView 必须在 retain 之后设置。
          harness.sessions.list.update((draft) => {
            for (const [id, row] of Object.entries(draft.byId)) {
              if (row !== undefined) draft.byId[id as SessionId] = { ...row, retainedBy: {} }
            }
            const row = draft.byId[sDraft]
            if (row !== undefined) draft.byId[sDraft] = { ...row, retainedBy: { mainView: 1 } }
          })
          Reflect.apply(Reflect.get(harness.ctx, 'provide'), harness.ctx, ['conversation', {
            input: {
              for: () => ({ state: { getSnapshot: () => ({ draft: 'DRAFT-HQ-KEEP-9f2' }) } }),
            },
          }])
          const draftBinding = harness.sessions.binding('s-draft')
          expect(draftBinding).toBeDefined()
          const conv = draftBinding?.ctx.get('conversation') as { input: { for: (ctx: unknown) => { state: { getSnapshot: () => { draft: string } } } } } | undefined
          expect(conv).toBeDefined()
          expect(conv?.input.for(draftBinding!.ctx).state.getSnapshot().draft).toBe('DRAFT-HQ-KEEP-9f2')
          const panelsBeforeDraft = selectPanel.mock.calls.length
          expect(injected.startStarterMotion('ceo', 'starter prompt')).toBe('draft-blocked')
          expect(selectPanel).toHaveBeenCalledTimes(panelsBeforeDraft)
          expect(startSession).not.toHaveBeenCalled()
          expect(injected.startStarterMotion('ceo', 'starter prompt', { force: true })).toBe('no-workspace')
          draftRef.release()
          injected.selectSection('ops')
          expect(injected.hooks.hqSection.getSnapshot()).toBe('ops')
          injected.selectCultivationRole('cfo')
          expect(injected.hooks.cultivationRole.getSnapshot()).toBe('cfo')
          injected.openSession('s-open' as SessionId)
          expect(openSession).toHaveBeenCalledWith('s-open')
          // BUG-565 正向面：HQ 下发了工作区时 startRoleSession 仍按既有契约开会（零工作区才拦截）。
          injected.startRoleSession('cfo', 'ws-1')
          // 负例留证 2026-12-05：BUG-566 —— 零工作区「试用此场景」先关 HQ 再失败；断言留在 HQ 且给引导。
          const callsBeforeStarter = startSession.mock.calls.length
          const panelsBeforeStarter = selectPanel.mock.calls.length
          injected.startStarterMotion('cfo', 'start')
          expect(startSession).toHaveBeenCalledTimes(callsBeforeStarter)
          expect(selectPanel).toHaveBeenCalledTimes(panelsBeforeStarter)
          expect(toastSource.store.getSnapshot()?.text).toBe(zh['toast.roleSessionNeedWorkspace'])

          // Exercise delayed sidebarRight.mounted subscription path (BUG-393)
          // BUG-547/565：openRoleProfile 现在优先消费 HQ 显式下发的 primarySession；零会话会引导而不关 HQ。
          const sOther = await harness.sessions.add({ id: 's-other' })
          const sMain = await harness.sessions.add({ id: 's-open' })
          act(() => {
            harness.sessions.list.update((draft) => {
              const other = draft.byId[sOther]
              if (other !== undefined) draft.byId[sOther] = { ...other, retainedBy: {} }
              const item = draft.byId[sMain]
              if (item !== undefined) draft.byId[sMain] = { ...item, retainedBy: { mainView: 1 } }
            })
          })
          injected.openRoleProfile('cfo', sMain)
          expect(openResource).not.toHaveBeenCalled()
          sidebar.setMounted('s-open' as SessionId)
          expect(openResource).toHaveBeenCalledTimes(1)
          // BUG-547：HQ 显式主会话必须进入资源地址，不能回落到 mainView 或右栏宿主。
          expect(openResource).toHaveBeenCalledWith(expect.stringContaining('?session=s-open'))
          injected.clearHqFocus()
          injected.openRoleProfile('ceo', sMain)
          injected.openMotion(sMain, 'm1')
          injected.openFinal(sMain, 'kb/a.md')
          injected.openWorkspaceFile(sMain, 'kb/policy-lines.md')
          expect(openResource).toHaveBeenCalledTimes(5)

          await mounted.dispose()
          expect(harness.slots.entries('sidebar.panellist')).toHaveLength(0)
          expect(harness.slots.entries('main')).toHaveLength(0)
          expect(harness.slots.entries(COMPANY_HQ_CULTIVATION_SLOT)).toHaveLength(0)
          // Calling openHq after dispose is a safe no-op
          handle.openHq('overview')
        } finally {
          await harness.dispose()
        }
      })
    })
  })

  // 负例留证 2026-12-05：BUG-565 —— 零会话 openRoleProfile 先关 HQ 再静默超时、零工作区 startRoleSession 直接清空主视图；本用例红；前置守卫 + 引导 Toast 后绿。
  it('BUG-565：零会话/零工作区时留在 HQ 并给出可读引导，不静默清空主视图', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const selectPanel = vi.fn()
      const openResource = vi.fn()
      const startSession = vi.fn()
      harness.provideLayout(selectPanel)
      harness.provideSidebarRight({ initialMounted: 's-ready' as SessionId, onOpenResource: openResource })
      Reflect.apply(Reflect.get(harness.ctx, 'provide'), harness.ctx, ['uiWorkspace', { openSession: vi.fn(), startSession }])
      harness.remote.provideNamespaces({
        session: { follow: async function* () {} },
        workspaceFiles: { read: async () => ({ ok: true, value: { text: '', eof: true } }) },
        commands: { execute: async () => ({ ok: true }) },
      })
      await declareTestSlots(harness.runtime, {
        'sidebar.panellist': { kind: 'list', scope: 'root' },
        'sidebar.panellist.trailing': { kind: 'list', scope: 'root' },
        main: { kind: 'keyed', scope: 'root' },
      })
      const toastSource = createCompanyToastSource()
      const mounted = await harness.mountPlugin((ctx) => {
        registerWaveS3Ux(ctx, {
          attention: createAttentionRegistry(),
          startupStore: createStartupStore(),
          createStartupHandlers,
          hqViews: HQ_VIEWS,
          toastSource,
        })
      })
      const injected = harness.slotEntries('main')[0]?.inject?.() as {
        openRoleProfile: (role: string) => void
        startRoleSession: (role: string) => void
        openFinal: (s: SessionId, path: string) => void
      }
      // TestWorkspaces 默认 items = [] 且会话表为空：两条入口都必须被守卫拦在 HQ 内。
      injected.openRoleProfile('vp-eng')
      expect(selectPanel).not.toHaveBeenCalled()
      expect(openResource).not.toHaveBeenCalled()
      expect(toastSource.store.getSnapshot()?.text).toBe(zh['toast.roleProfileNeedSession'])
      injected.startRoleSession('cfo')
      expect(selectPanel).not.toHaveBeenCalled()
      expect(startSession).not.toHaveBeenCalled()
      expect(toastSource.store.getSnapshot()?.text).toBe(zh['toast.roleSessionNeedWorkspace'])
      openResource.mockImplementationOnce(() => { throw 'string-open-failure' })
      injected.openFinal('s-any' as SessionId, '.dsh-company/deliverables/m/final.md')
      expect(toastSource.store.getSnapshot()?.text).toContain('string-open-failure')
      const origGet = (harness.ctx as { get?: unknown }).get
      Object.defineProperty(harness.ctx, 'get', { value: undefined, configurable: true })
      const plainInject = harness.slotEntries('main')[0]?.inject?.() as {
        openFinal?: (s: SessionId, p: string) => void
        startRoleSession?: (role: string) => void
      }
      plainInject?.startRoleSession?.('cfo')
      Object.defineProperty(harness.ctx, 'get', { value: origGet, configurable: true })
      expect(typeof plainInject?.openFinal).toBe('function')
      await mounted.dispose()
    } finally {
      await harness.dispose()
    }
  })

  it('BUG-384：creating a cultivation session updates store updatedAt without bouncing primarySession or looping create', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    hqStore.selectCultivationRole('ceo')
    const startupStore = createStartupStore()
    let storeState: {
      byId: Record<string, { id: SessionId; origin: string; cwd: string; updatedAt: number; displayTitle?: string }>
      projectionsBySession: Record<string, { values: { agentPreset: string } }>
    } = {
      byId: {
        'lead-1': { id: 'lead-1' as SessionId, origin: 'human', cwd: '/tmp/ws', updatedAt: 100, displayTitle: 'CEO Main' },
      },
      projectionsBySession: {
        'lead-1': { values: { agentPreset: 'ceo' } },
      },
    }
    const listeners = new Set<() => void>()
    const useSessionsMock = (sel: (v: typeof storeState) => unknown) => sel(storeState)

    let seq = 0
    const release = vi.fn()
    const retain = vi.fn((id: SessionId) => ({
      id,
      ready: Promise.resolve({}),
      release,
    }))
    const create = vi.fn(async () => {
      seq += 1
      const newId = `cult-new-${String(seq)}` as SessionId
      // 模拟真实 DSH sessions store：刚创建的顶层会话拥有最新 updatedAt，排到 sessionList[0]
      // 上限保护：防止回归时在 React act() 内无限微任务挂死测试进程
      if (seq <= 5) {
        storeState = {
          byId: {
            ...storeState.byId,
            [newId]: { id: newId, origin: 'human', cwd: '/tmp/ws', updatedAt: 200 + seq, displayTitle: 'Cultivation' },
          },
          projectionsBySession: {
            ...storeState.projectionsBySession,
            [newId]: { values: { agentPreset: 'ceo' } },
          },
        }
        for (const fn of listeners) fn()
      }
      return newId
    })
    const renderSlot = vi.fn((name: string) => createElement('div', { 'data-rendered-slot': name }, 'Embedded Chat'))

    const sessionsStub = { retain, create }
    const startupFiles = { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) }
    const actionsStub = () => ({ run: async () => ({ ok: true as const, text: 'ok' }) })
    const followStub = async function* () {}
    const readEmpty = async () => ({ ok: true as const, text: '' })
    const contextStub = () => ({ entries: [] })
    const openContextStub = async () => ({ ok: true as const })
    const openFinalStub = vi.fn()
    const loadStub = async () => {}
    const saveStub = async () => ({ ok: true as const })
    const resetStub = async () => ({ ok: true as const })
    const returnStub = vi.fn()
    const openSessionStub = vi.fn()
    const selectSectionStub = (next: HqSection) => { hqStore.select(next) }
    const SessionProviderStub = ({ children }: { children?: ReactNode }) => createElement('div', { 'data-session-provider': '1' }, children)

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderCurrent = () => createElement(CompanyHqPage, hqPageProps({
      t: makeT(zh),
      useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
      useCultivationRole: (sel: (v: string | null) => unknown) => sel(hqStore.cultivationRole.getSnapshot()),
      selectCultivationRole: (next: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(next) },
      useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
      selectSection: selectSectionStub,
      returnToChat: returnStub,
      openSession: openSessionStub,
      useSessions: useSessionsMock,
      sessions: sessionsStub,
      cultivationFiles: startupFiles,
      cultivationActions: actionsStub,
      followEvents: followStub,
      readLedger: readEmpty,
      readCatalog: readEmpty,
      contextSources: contextStub,
      openContext: openContextStub,
      openFinal: openFinalStub,
      startupStore,
      loadStartup: loadStub,
      saveStartup: saveStub,
      resetStartup: resetStub,
      SessionProvider: SessionProviderStub,
      renderSlot,
    }))

    listeners.add(() => {
      root.render(renderCurrent())
    })

    await act(async () => {
      root.render(renderCurrent())
    })

    // UX-01（方案 A）：显式选角色不自动建会话，点「启动培养对话」才创建
    expect(create).not.toHaveBeenCalled()
    await act(async () => {
      (host.querySelector('[data-hq-cultivation-start]') as HTMLButtonElement).click()
      for (let i = 0; i < 10; i++) await Promise.resolve()
    })

    expect(create).toHaveBeenCalledTimes(1)
    expect(retain).toHaveBeenCalledWith('cult-new-1', { source: 'companyCultivation' })
    expect(host.querySelector('[data-rendered-slot="company.hq.cultivation.conversation"]')).not.toBeNull()
    expect(host.textContent).not.toContain(zh['hq.cultivationCreating'])
    expect(localStorage.getItem('dsh-company-hq-cultivation:lead-1:ceo')).toBe('cult-new-1')

    act(() => { root.unmount() })
    host.remove()
  })

  it('BUG-385：opening HQ cultivation workshop directly in en locale renders English CultivationBoard without Chinese copy', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    hqStore.selectCultivationRole('ceo')
    const startupStore = createStartupStore()
    const sessionState = {
      byId: { 'lead-1': { id: 'lead-1' as SessionId, origin: 'human', cwd: '/tmp/ws', updatedAt: 100 } },
      projectionsBySession: { 'lead-1': { values: { agentPreset: 'ceo' } } },
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    const encodedCtx = contextPayloadText([{ kind: 'session', ref: 's-ctx-1', title: 'Ctx Session', excerpt: 'line one' }])
    const openRec = [
      '---', 'schema: 2', 'kind: correction', 'targetRole: ceo', 'proposerRole: ceo', 'proposerKind: human',
      'expectation: Check en openContext', 'status: open', `contexts: ${encodedCtx}`,
      '---', 'Details.',
    ].join('\n')
    const openContextSpy = vi.fn(async () => ({ ok: true as const }))
    const renderWithLang = async (dict: Record<CompanyKey, string>) => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(dict),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: (sel: (v: string | null) => unknown) => sel(hqStore.cultivationRole.getSnapshot()),
          selectCultivationRole: (next: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(next) },
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: (sel: (v: typeof sessionState) => unknown) => sel(sessionState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: {
            listJournal: async () => [],
            readHead: async () => null,
            listRecords: async () => ({ ok: true as const, names: ['r-en.md'] }),
            readRecordHead: async () => openRec,
            readRecord: async () => ({ ok: true as const, eof: true, text: openRec }),
          },
          cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
          followEvents: async function* () {},
          readLedger: async () => ({ ok: true as const, text: '' }),
          readCatalog: async () => ({ ok: true as const, text: '' }),
          contextSources: () => ({ entries: [] }),
          openContext: openContextSpy,
          openFinal: vi.fn(),
          startupStore,
          loadStartup: async () => {},
          saveStartup: async () => ({ ok: true as const }),
          resetStartup: async () => ({ ok: true as const }),
          SessionProvider: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
          renderSlot: () => null,
        })))
      })
    }

    await renderWithLang(en)
    await act(async () => { await Promise.resolve(); await Promise.resolve() })
    const boardText = host.querySelector('#company-hq-segments-cultivation-panel')?.textContent ?? host.textContent ?? ''
    expect(boardText).toContain('CEO · Methods & Rules')
    expect(boardText).toContain('Needs me')
    expect(boardText).not.toMatch(/[\u3400-\u9fff]/u)
    const openCtxBtn = [...host.querySelectorAll('button')].find(btn => btn.textContent?.includes('Open session'))
    expect(openCtxBtn).toBeDefined()
    await act(async () => { openCtxBtn?.click(); await Promise.resolve() })
    expect(openContextSpy).toHaveBeenCalledWith('lead-1', expect.objectContaining({ ref: 's-ctx-1' }))

    await renderWithLang(zh)
    const boardTextZh = host.querySelector('#company-hq-segments-cultivation-panel')?.textContent ?? host.textContent ?? ''
    expect(boardTextZh).toContain('培养与方法')
    expect(boardTextZh).toContain('需要我处理')
    expect(host.querySelector('[data-hq-cultivation-samples]')).not.toBeNull()

    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-11-27：HQ 总览会话标签与待办行恢复裸 item.id.slice(0,8) / item.kind / item.what ⇒ 露出 session- / approval /
  // request_signoff:（BUG-390）；还原后绿。BUG-390
  it('BUG-390：HQ 总览剥离 session- 前缀并本地化待办类别与 request_signoff', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const startupStore = createStartupStore()
    const sessionState = {
      byId: {
        'session-abc12345def': { id: 'session-abc12345def' as SessionId, title: 'Main CEO Session', origin: 'human', cwd: '/tmp/ws', updatedAt: 100 },
        'session-ws-b': { id: 'session-ws-b' as SessionId, title: 'Other Workspace', origin: 'human', cwd: '/tmp/other', updatedAt: 90 },
      },
      projectionsBySession: {
        'session-abc12345def': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1, presentedCount: 0 } } },
        'session-ws-b': { values: { agentPreset: 'ceo' } },
      },
    }
    // BUG-563：异盘活体待办不得进本盘 HQ 总览。
    const pendingItems = [{
      kind: 'approval' as const,
      sessionId: 'session-abc12345def',
      what: 'request_signoff: margin check',
      whatToken: { kind: 'approval' as const, toolName: 'request_signoff', reason: 'margin check' },
      since: 10,
    }, {
      kind: 'approval' as const,
      sessionId: 'session-ws-b',
      what: 'foreign workspace approval',
      whatToken: { kind: 'approval' as const, toolName: 'request_signoff', reason: 'foreign' },
      since: 11,
    }]
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(CompanyHqPage, hqPageProps({
        t: makeT(zh),
        useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
        useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel(pendingItems),
        selectSection: (next: HqSection) => { hqStore.select(next) },
        returnToChat: vi.fn(),
        openSession: vi.fn(),
        useSessions: (sel: (v: typeof sessionState) => unknown) => sel(sessionState),
        sessions: { retain: vi.fn(), create: vi.fn() },
        cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
        cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
        followEvents: async function* () {},
        readLedger: async () => ({ ok: true as const, text: '' }),
        readCatalog: async () => ({ ok: true as const, text: '' }),
        contextSources: () => ({ entries: [] }),
        openContext: async () => ({ ok: true as const }),
        openFinal: vi.fn(),
        startupStore,
        loadStartup: async () => {},
        saveStartup: async () => ({ ok: true as const }),
        resetStartup: async () => ({ ok: true as const }),
        SessionProvider: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
        renderSlot: () => null,
      })))
    })

    const overviewText = host.textContent ?? ''
    expect(overviewText).toContain('Main CEO Session')
    expect(overviewText).toContain(zh['sessionStage.initiative'])
    expect(overviewText).not.toContain('abc12345')
    expect(overviewText).not.toContain('session- ')
    expect(overviewText).not.toContain('session-abc')
    expect(overviewText).toContain(zh['attention.kind.approval'])
    expect(overviewText).toContain(zh['attention.tool.requestSignoff'])
    expect(overviewText).not.toContain('approvalrequest_signoff:')
    expect(overviewText).not.toContain('request_signoff:')
    // BUG-563：异盘活体待办不得出现在本盘 HQ（本盘条目仍正常渲染）。
    expect(overviewText).not.toContain('foreign')
    // 顺序守卫：待拍板 + 重要事项在首屏（示例区之前），且已有正式事项时示例区折叠进 <details>。
    // 2026-12-09：班子卡墙已搬到「高管班子」页（hq-tabs-promise-vs-content），本页不再有高管墙；
    // 原「待拍板在高管墙之前」的顺序断言随之失去对象，改为守住仍在同页的示例区顺序。
    const pendingEl = host.querySelector('[data-hq-pending]')!
    const startersEl = host.querySelector('[data-hq-starter-motions]')!
    expect(pendingEl.compareDocumentPosition(startersEl) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(host.querySelector('[data-hq-starter-motions] details')).not.toBeNull()

    act(() => { root.unmount() })
    host.remove()
  })

  it('BUG-393：失败重试用 retryNonce 真正重试；切 mainSessionId 后 started 复位且不静默建会话；总览待办合并历史重建', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    hqStore.selectCultivationRole('ceo')
    const startupStore = createStartupStore()
    const createFn = vi.fn()
      .mockRejectedValueOnce(new Error('boom-create-failed'))
      .mockResolvedValueOnce('cult-new-2')
    const retain = vi.fn((id: SessionId) => ({ id, ready: Promise.resolve({}), release: vi.fn() }))
    let storeState = {
      byId: {
        s1: { id: 's1' as SessionId, cwd: '/tmp/ws', updatedAt: 100, retainedBy: { mainView: 1 } as Record<string, number>, displayTitle: 'S1' },
        s2: { id: 's2' as SessionId, cwd: '/tmp/ws', updatedAt: 50, retainedBy: {} as Record<string, number>, displayTitle: 'S2' },
      },
      projectionsBySession: {
        s1: { values: { agentPreset: 'ceo' } },
        s2: { values: { agentPreset: 'ceo' } },
      },
    }
    const pageHistory = vi.fn(async ({ throughSeq }: { throughSeq: number }) => {
      if (throughSeq === Number.MAX_SAFE_INTEGER) {
        return { ok: true as const, value: { records: [{ event: { seq: 1 } }], hasMore: false } }
      }
      return {
        ok: true as const,
        value: {
          records: [
            { event: { seq: 1, type: 'approval/asked', time: 50, data: { id: 'app-hist-1', callId: 'call-hist-1', toolName: 'bash', reason: 'History check' } } },
          ],
          hasMore: false,
        },
      }
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderNode = () => createElement(CompanyHqPage, hqPageProps({
      t: makeT(zh),
      useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
      useCultivationRole: (sel: (v: string | null) => unknown) => sel(hqStore.cultivationRole.getSnapshot()),
      selectCultivationRole: (next: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(next) },
      useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
      selectSection: (next: HqSection) => { hqStore.select(next) },
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      useSessions: (sel: (v: typeof storeState) => unknown) => sel(storeState),
      sessions: { retain, create: createFn },
      cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
      cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
      followEvents: async function* () {},
      readLedger: async () => ({ ok: true as const, text: '' }),
      readCatalog: async () => ({ ok: true as const, text: '' }),
      contextSources: () => ({ entries: [] }),
      openContext: async () => ({ ok: true as const }),
      openFinal: vi.fn(),
      pageHistory,
      startupStore,
      loadStartup: async () => {},
      saveStartup: async () => ({ ok: true as const }),
      resetStartup: async () => ({ ok: true as const }),
      SessionProvider: ({ children }: { children?: ReactNode }) => createElement('div', { 'data-session-provider': '1' }, children),
      renderSlot: (name: string) => createElement('div', { 'data-rendered-slot': name }, 'Embedded Chat'),
    }))

    await act(async () => { root.render(renderNode()) })
    // UX-01（方案 A）：惰性工坊——点「启动培养对话」才发起 create 并撞注入失败 → 错误态
    expect(createFn).not.toHaveBeenCalled()
    await act(async () => {
      (host.querySelector('[data-hq-cultivation-start]') as HTMLButtonElement).click()
      for (let i = 0; i < 10; i++) await Promise.resolve()
    })
    expect(createFn).toHaveBeenCalledTimes(1)
    expect(host.textContent).toContain('boom-create-failed')

    // 重试按钮必须真正再次触发 create
    const retryBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === zh['hq.cultivationStart'])!
    await act(async () => { retryBtn.click(); await Promise.resolve(); await Promise.resolve() })
    expect(createFn).toHaveBeenCalledTimes(2)
    expect(retain).toHaveBeenCalledWith('cult-new-2', { source: 'companyCultivation' })

    // 切换到新主会话 s2：started 自动复位，不静默新建培养会话
    storeState = {
      ...storeState,
      byId: {
        s1: { ...storeState.byId.s1, retainedBy: {} },
        s2: { ...storeState.byId.s2, retainedBy: { mainView: 1 } },
      },
    }
    await act(async () => { root.render(renderNode()); await Promise.resolve(); await Promise.resolve() })
    expect(createFn).toHaveBeenCalledTimes(2)
    // 培养卡 S2（走查修正）：切主会话复位受控角色 ⇒ 回卡墙（工坊不挂），无启动按钮、不静默重生
    expect(host.querySelector('[data-hq-executives]')).not.toBeNull()
    expect(host.querySelector('[data-hq-cultivation-anchor]')).toBeNull()
    expect([...host.querySelectorAll('button')].some(b => b.textContent?.trim() === zh['hq.cultivationStart'])).toBe(false)

    // 总览页待办合并 pageHistory 历史重建项
    hqStore.select('overview')
    await act(async () => {
      root.render(renderNode())
      await new Promise(resolve => setTimeout(resolve, 0))
    })
    expect(host.textContent).toContain('History check')

    act(() => { root.unmount() })
    host.remove()
  })

  it('BUG-398：从 final.md 发起复盘培养后跳转 HQ 时自动展开 CultivationCompose 并预填交付背景', async () => {
    const hqStore = createHqSectionStore()
    const hubStore = createHubSubViewStore()
    const composeIntentStore = createComposeIntentStore()
    const harness = await createCompanySlotRuntime('zh')
    try {
      harness.provideLayout(vi.fn())
      harness.provideSidebarRight({ initialMounted: 's1' as SessionId, onOpenTab: vi.fn() })
      await harness.sessions.add({ id: 's1' })
      harness.sessions.list.update((draft) => {
        draft.projectionsBySession = {
          ...draft.projectionsBySession,
          ['s1' as SessionId]: { revision: 1, values: { agentPreset: 'ceo' } },
        }
      })
      await declareTestSlots(harness.runtime, {
        'sidebar.right.tab.document.actions': { kind: 'list', scope: 'root' },
      })
      const s1Handle = await harness.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, {
          attention: createAttentionRegistry(),
          hubStore,
          composeIntentStore,
          openHq: (section) => { if (section !== undefined) hqStore.select(section) },
        })
      })
      const docEntry = harness.slotEntries('sidebar.right.tab.document.actions')[0]
      const registeredCultivate = (
        docEntry?.inject?.() as { openCultivation?: (ctx?: { messageId?: string; filePath?: string }) => void } | undefined
      )?.openCultivation

      registeredCultivate?.({ filePath: '/ws/.dsh-company/deliverables/2026-11-27-demo/final.md' })
      expect(hqStore.store.getSnapshot()).toBe('cultivation')

      const startupStore = createStartupStore()
      const storeState = {
        byId: { s1: { id: 's1' as SessionId, origin: 'human', cwd: '/ws', updatedAt: 100, displayTitle: 'Main', retainedBy: { mainView: 1 } } },
        projectionsBySession: { s1: { values: { agentPreset: 'ceo' } } },
      }
      const submittedLines: string[] = []
      const host = document.createElement('div')
      document.body.append(host)
      const root = createRoot(host)
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: (sel: (v: string | null) => unknown) => sel(hqStore.cultivationRole.getSnapshot()),
          selectCultivationRole: (next: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(next) },
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: (sel: (v: typeof storeState) => unknown) => sel(storeState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
          cultivationActions: () => ({ run: async (line: string) => { submittedLines.push(line); return { ok: true as const, text: '已提交培养记录 r-398' } } }),
          followEvents: async function* () {},
          readLedger: async () => ({ ok: true as const, text: '' }),
          readCatalog: async () => ({ ok: true as const, text: '' }),
          contextSources: emptyContextSources,
          openContext: async () => ({ ok: true as const }),
          openFinal: vi.fn(),
          startupStore,
          composeIntentStore,
          loadStartup: async () => {},
          saveStartup: async () => ({ ok: true as const }),
          resetStartup: async () => ({ ok: true as const }),
          SessionProvider: ({ children }: { children?: ReactNode }) => createElement('div', { 'data-session-provider': '1' }, children),
          renderSlot: () => createElement('div', null),
        })))
        await Promise.resolve()
      })

      expect(host.querySelector('textarea')).not.toBeNull()
      expect(host.textContent).toContain('2026-11-27-demo')
      expect(host.textContent).toContain('.dsh-company/deliverables/2026-11-27-demo/final.md')

      // BUG-398 盲审阻断补测：绝对路径归一成安全工作区相对路径，填期望后点提交可通过 encodeContextToken 并落盘命令行
      const expectationInput = host.querySelector('input') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')?.set?.call(expectationInput, '交付前补充验收成本清单')
        expectationInput.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const submitBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === CULTIVATION_COPY.submit)!
      await act(async () => {
        submitBtn.click()
        await Promise.resolve()
      })
      expect(submittedLines).toHaveLength(1)
      expect(submittedLines[0]).toContain('--context=')
      const ctxToken = /--context=(\S+)/.exec(submittedLines[0] ?? '')?.[1]
      expect(decodeContextToken(ctxToken!)).toMatchObject({
        ok: true,
        command: { items: [{ kind: 'deliverable', ref: '.dsh-company/deliverables/2026-11-27-demo/final.md', label: '2026-11-27-demo' }] },
      })

      // 非工作区相对交付路径不注入无效 ref（避免提交被 encodeContextToken 拒收）
      await act(async () => {
        registeredCultivate?.({ filePath: '/tmp/outside.md' })
        await Promise.resolve()
      })
      expect(host.textContent).not.toContain('outside.md')

      // BUG-399：deliverables-archive 终稿也可归一并提交
      await act(async () => {
        registeredCultivate?.({ filePath: '/ws/.dsh-company/deliverables-archive/2026-11-27-archived/final.md' })
        await Promise.resolve()
      })
      expect(host.textContent).toContain('.dsh-company/deliverables-archive/2026-11-27-archived/final.md')

      act(() => { root.unmount() })
      host.remove()
      await s1Handle.dispose()
    } finally {
      await harness.dispose()
    }
  })

  it('BUG-399：双挂载 CultivationCompose 时 target=hq 只被 HQ 实例消费，不被侧栏抢占；openDeliverables 成功回调在异步切换后触发', async () => {
    const sidebarHost = document.createElement('div')
    const hqHost = document.createElement('div')
    document.body.append(sidebarHost, hqHost)
    const rSide = createRoot(sidebarHost)
    const rHq = createRoot(hqHost)
    const actions = { run: async () => ({ ok: true as const, text: 'ok' }) }

    const stubSources = {
      listSessions: () => ({ ok: true as const, value: [] }),
      listDeliverables: async () => ({ ok: true as const, value: [] }),
      readPreview: async () => ({ ok: true as const }),
    }
    const intentStore = createComposeIntentStore()
    await act(async () => {
      rSide.render(createElement(CultivationCompose, { viewerRole: 'ceo', actions, intentScope: 'sidebar', intentStore, sources: stubSources, currentSessionId: 's1' }))
      rHq.render(createElement(CultivationCompose, { viewerRole: 'ceo', actions, intentScope: 'hq', intentStore, sources: stubSources, currentSessionId: 's1' }))
    })
    await act(async () => {
      intentStore.publish({ filePath: '/ws/.dsh-company/deliverables-archive/2026-11-27-old/final.md', target: 'hq' })
      await Promise.resolve()
    })
    expect(sidebarHost.querySelector('textarea')).toBeNull()
    expect(hqHost.querySelector('textarea')).not.toBeNull()
    expect(hqHost.textContent).toContain('.dsh-company/deliverables-archive/2026-11-27-old/final.md')

    act(() => { rSide.unmount(); rHq.unmount() })
    sidebarHost.remove()
    hqHost.remove()

    // openDeliverables 异步切换前不预判 toast.reviewOpened；mounted 就绪后才弹
    const harness = await createCompanySlotRuntime('zh')
    try {
      const openTab = vi.fn()
      const sidebar = harness.provideSidebarRight({ initialMounted: undefined, onOpenTab: openTab })
      const selectPanel = vi.fn(() => {
        sidebar.setMounted('s-ready' as SessionId)
      })
      harness.provideLayout(selectPanel)
      await declareTestSlots(harness.runtime, {
        'shell.overlay': { kind: 'list', scope: 'root' },
        'sidebar.right.tab.document.actions': { kind: 'list', scope: 'root' },
      })
      const s1Handle = await harness.mountPlugin((ctx) => {
        registerWaveS1Ux(ctx, { attention: createAttentionRegistry(), hubStore: createHubSubViewStore() })
      })
      const overlayEntry = harness.slotEntries('shell.overlay')[0]
      const toastInj = overlayEntry?.inject?.() as { hooks?: { toastState?: { getSnapshot(): unknown } } } | undefined
      const readToast = () => toastInj?.hooks?.toastState?.getSnapshot() as { text?: string } | undefined
      const docEntry = harness.slotEntries('sidebar.right.tab.document.actions')[0]
      const openDeliv = (docEntry?.inject?.() as { openDeliverables?: (p?: string) => void } | undefined)?.openDeliverables

      // 1. 先测 openTab 抛错 ⇒ 不弹 reviewOpened 成功提示
      openTab.mockImplementationOnce(() => { throw new Error('surface failed') })
      openDeliv?.()
      expect(readToast()?.text).toBe('surface failed')

      // 2. 再测成功切换 ⇒ 才弹 reviewOpened
      sidebar.setMounted(undefined)
      openDeliv?.()
      expect(readToast()?.text).toBe(zh['toast.reviewOpened'])
      await s1Handle.dispose()
    } finally {
      await harness.dispose()
    }
  })

  it('Review 02：CompanyHqPage 不再有四页签，一次只渲染当前 section', () => {
    const hqStore = createHqSectionStore()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    act(() => {
      root.render(createElement(CompanyHqPage, hqPageProps({
        t: makeT(zh),
        useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
        useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
        selectSection: (s: HqSection) => { hqStore.select(s) },
        returnToChat: vi.fn(),
        openSession: vi.fn(),
        useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
          sel({ byId: {}, projectionsBySession: {} }),
        sessions: { retain: vi.fn(), create: vi.fn() },
        cultivationFiles: emptyCultivationFiles(),
        cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
        followEvents: async function* () {},
        readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
        readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
        contextSources: vi.fn(emptyContextSources),
        openContext: vi.fn(async () => ({ ok: true as const })),
        openFinal: vi.fn(),
        startupStore: createStartupStore(),
        loadStartup: vi.fn(async () => {}),
        saveStartup: vi.fn(async () => ({ ok: true as const })),
        resetStartup: vi.fn(async () => ({ ok: true as const })),
        renderSlot: () => null,
        SessionProvider: passthroughSessionProvider,
      })))
    })

    expect(host.querySelectorAll('[role="tab"]')).toHaveLength(0)
    expect(host.querySelector('[role="tablist"]')).toBeNull()
    expect(host.querySelector('[data-hq-section="overview"]')).not.toBeNull()
    act(() => { root.unmount() })
    host.remove()
  })
})

describe('composeIntent messageId → 展开培养（coverage）', () => {
  it('messageId intent（无 filePath）触发 selectCultivationRole(viewerRole)', async () => {
    const hqStore = createHqSectionStore()
    const composeIntentStore = createComposeIntentStore()
    composeIntentStore.publish({ messageId: 'm-1', target: 'hq' })
    const selectCultivationRole = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const state = {
      byId: { 'lead-1': { id: 'lead-1', origin: 'human', cwd: '/ws', updatedAt: 100, displayTitle: 'Lead', retainedBy: { mainView: 1 } } },
      projectionsBySession: { 'lead-1': { values: { agentPreset: 'ceo' } } },
    }
    try {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          startRoleSession: vi.fn(),
          openRoleProfile: vi.fn(),
          startStarterMotion: vi.fn(),
          openMotion: vi.fn(),
          useSessions: (sel: (v: typeof state) => unknown) => sel(state),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore: createStartupStore(),
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
          composeIntentStore,
          selectCultivationRole,
        })))
        await Promise.resolve()
      })
      expect(selectCultivationRole).toHaveBeenCalledWith('ceo')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})

// ── 以下为原 register-s3-ux-edge-paths.spec.ts 合并（W5 补丁测试并入 HQ 主 spec）──────

describe('registerWaveS3Ux 边界补测', () => {
  it('main 槽注入的 workspaceFileExists 真探测文件；mainView 的 subagent 无父可归时 mainViewSessionIdOf 走 rootId undefined', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      harness.provideLayout(vi.fn())
      harness.provideSidebarRight({ initialMounted: 's-ready' as SessionId, onOpenResource: vi.fn() })
      ;(harness.ctx as { provide(name: string, impl: unknown): void }).provide('uiWorkspace', {
        openSession: vi.fn(),
        startSession: vi.fn(),
      })
      const list = vi.fn(async () => ({ ok: true as const, value: { entries: [{ name: 'startup.json' }] } }))
      const read = vi.fn(async () => ({ ok: true as const, value: { text: '{"v":1}', eof: true } }))
      harness.remote.provideNamespaces({
        session: { follow: async function* () {} },
        workspaceFiles: { read, list },
        commands: { execute: async () => ({ ok: true }) },
      })
      await harness.runtime.declare({
        'sidebar.panellist': { kind: 'list', scope: 'root' },
        'sidebar.panellist.trailing': { kind: 'list', scope: 'root' },
        main: { kind: 'keyed', scope: 'root' },
      })

      await harness.mountPlugin((ctx) => {
        registerWaveS3Ux(ctx, {
          attention: createAttentionRegistry(),
          startupStore: createStartupStore(),
          createStartupHandlers,
          hqViews: HQ_VIEWS,
          toastSource: createCompanyToastSource(),
        })
      })

      const injected = harness.slotEntries('main')[0]?.inject?.() as {
        workspaceFileExists: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<boolean>
      }
      expect(injected.workspaceFileExists).toBeTypeOf('function')
      await expect(
        injected.workspaceFileExists('s-ready' as SessionId, '.dsh-company/startup.json', new AbortController().signal),
      ).resolves.toBe(true)
      expect(list).toHaveBeenCalledWith('s-ready', '.dsh-company', expect.any(AbortSignal))

      // 一个 origin=subagent 但无 parentId 的会话被标成 mainView：root 解析为 undefined，不得抛错。
      await harness.sessions.add({ id: 's-orphan', summary: { origin: 'subagent' } })
      const orphanRef = harness.sessions.retain('s-orphan' as SessionId, { source: 'mainView' })
      expect(harness.sessions.list.getSnapshot().byId['s-orphan' as SessionId]?.retainedBy?.mainView ?? 0).toBeGreaterThan(0)
      orphanRef.release()
    } finally {
      await harness.dispose()
    }
  })
})
