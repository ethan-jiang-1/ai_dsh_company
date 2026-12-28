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
// 负例留证 2026-12-27：HQ 要务历史扫描在途不置 loading → 渲染 hq.pendingEmpty 并给 0 角标，BUG-1212 用例红；加 loading 边界后绿。BUG-1212
// 负例留证 2026-12-27：multi-node self 席位会话缺席时 runBucketAction 回落 primaryId → 命令打到 ceo 会话，BUG-1214 用例红；无 self 会话拒绝后绿。BUG-1214
// 负例留证 2026-12-27：sessionSummaryList 只按 origin=subagent 过滤 → catalog-only 子代理进入官方清单，BUG-1215 用例红；改用 isSubagentEntry 后绿。BUG-1215
// 负例留证 2026-12-27：interface.md eof=false 时直接当无名片 → 整张卡消失，BUG-1218 用例红；用前缀渲染 + truncated 提示后绿。BUG-1218
import { act, createElement, useEffect, type ComponentProps, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { createViewerSeatsStore } from '../../../packages/company-pack/src/client/contract/viewer-seats.ts'
import {
  clearHiddenWorkshopSidebarRows,
  readStoredWorkshopSessionIds,
  syncHiddenWorkshopSidebarRows,
} from '../../../packages/company-pack/src/client/contract/workshop-sessions.ts'
import { EMPTY_STARTUP_OPTIONS, EMPTY_STARTUP_SETTINGS } from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'
import {
  COMPANY_HQ_CULTIVATION_SLOT,
  CompanyHqIcon,
  CompanyHqPage,
  createHqSectionStore,
  HqCultivationConversationSlot,
  type HqFocusIntent,
  type HqSection,
} from '../../../packages/company-pack/src/client/ux/company-hq.tsx'
import { registerWaveS3Ux } from '../../../packages/company-pack/src/client/ux/register-s3-ux.ts'
import { createInlineCoachingStore } from '../../../packages/company-pack/src/client/ux/inline-coaching-overlay.tsx'
import { createCompanySlotRuntime, declareTestSlots } from '../../support/company-slot-runtime.ts'
import { registerWaveS1Ux } from '../../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import { createHubSubViewStore } from '../../../packages/company-pack/src/client/contract/hub-subview-store.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createCompanyToastSource } from '../../../packages/company-pack/src/client/ux/company-toast.tsx'
import { CULTIVATION_CHANGED_EVENT, cultivationCopyFor } from '../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import { contextPayloadText } from '../../../packages/company-pack/src/lib/cultivation/cultivation-context.ts'
import { CultivationCompose } from '../../../packages/company-pack/src/client/cultivation/CultivationCompose.tsx'
import { CultivationBoard } from '../../../packages/company-pack/src/client/cultivation/CultivationBoard.tsx'
import { StrategyPanel } from '../../../packages/company-pack/src/client/startup/StrategyPanel.tsx'
import { createStartupHandlers } from '../../../packages/company-pack/src/client/startup/startup-handlers.ts'
import { DeliverablesTab } from '../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx'
import companyHqCss from '../../../packages/company-pack/src/client/ux/company-hq.module.css'
import { LedgerTab } from '../../../packages/company-pack/src/client/tabs/LedgerTab.tsx'
import { createComposeIntentStore } from '../../../packages/company-pack/src/client/contract/compose-intent-store.ts'
import { decodeContextToken } from '../../../packages/company-pack/src/lib/cultivation/cultivation-context.ts'
import type { SharedHistorySnapshot } from '../../../packages/company-pack/src/client/contract/attention-source.ts'
import { ASKS_CAP } from '../../../packages/company-pack/src/lib/presence/attention.ts'
import * as attentionHistoryModule from '../../../packages/company-pack/src/client/contract/attention-history.ts'
import { HISTORY_PAGE_MESSAGES, type SessionPageFace } from '../../../packages/company-pack/src/client/contract/attention-history.ts'
import type { RoleId } from '../../../packages/company-pack/src/lib/shared/role-copy.ts'
import { sessionSummaryList } from '../../../packages/company-pack/src/client/ux/hq-state.ts'
import { isSubagentEntry } from '../../../packages/company-pack/src/client/contract/workspace-text.ts'
import { INTERFACE_CARD_READ_LIMIT } from '../../../packages/company-pack/src/client/contract/read-limits.ts'
import { makeSessionHistoryRecord, makeSessionPageOk } from '../../support/dsh-client-contract-fixtures.ts'

const CULTIVATION_COPY = cultivationCopyFor('zh')

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const makeT = (dict: Record<CompanyKey, string>): CompanyT =>
  ((key: CompanyKey, params?: Record<string, string | number>) => {
    const template = dict[key]
    return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, n: string) => String(params[n] ?? ''))
  }) as CompanyT

type HqIconProps = ComponentProps<typeof CompanyHqIcon>
type HqPageProps = ComponentProps<typeof CompanyHqPage>
type HqSlotProps = ComponentProps<typeof HqCultivationConversationSlot>
type HqLooseKeys =
  | 'useSessions'
  | 'useWorkspaces'
  | 'useHqSection'
  | 'useAttentionItems'
  | 'useCultivationRole'
  | 'sessions'
  | 'cultivationFiles'
  | 'readLedger'
  | 'readCatalog'
  | 'contextSources'
  | 'renderSlot'
  | 'pageHistory'
type HqPageTestInput = { [K in keyof HqPageProps]?: K extends HqLooseKeys ? unknown : HqPageProps[K] }
const HQ_VIEWS = { CultivationBoard, StrategyPanel, DeliverablesTab, LedgerTab }
const hqIconProps = (p: Partial<HqIconProps>): HqIconProps => p as HqIconProps
const hqPageProps = (p: HqPageTestInput): HqPageProps => ({ views: HQ_VIEWS, ...p }) as HqPageProps
const hqSlotProps = (p: {
  readonly sessionId?: string
  readonly useSession?: unknown
  readonly useSessions?: unknown
  readonly useConversation?: unknown
  readonly renderFactorySlot: unknown
}): HqSlotProps => p as HqSlotProps
const passthroughSessionProvider: HqPageProps['SessionProvider'] = ({ children }: { children?: ReactNode }) => children
const emptyCultivationFiles = () => ({
  listJournal: vi.fn(async () => []),
  readHead: vi.fn(async () => null),
  listRecords: vi.fn(async () => ({ ok: true as const, names: [] })),
  readRecord: vi.fn(async () => null),
})
const mountHq = async (
  element: ReturnType<typeof createElement>,
): Promise<{ host: HTMLDivElement; root: ReturnType<typeof createRoot> }> => {
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  await act(async () => {
    root.render(element)
    await Promise.resolve()
    await Promise.resolve()
    await new Promise(resolve => setTimeout(resolve, 0))
  })
  return { host, root }
}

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
const emptyContextSources = () => ({
  listSessions: () => ({ ok: true as const, value: [] }),
  listDeliverables: async () => ({ ok: true as const, value: [] }),
  readPreview: async () => ({ ok: true as const }),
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
    const backBtn = Array.from(host.querySelectorAll('button')).find(b => b.textContent?.trim() === zh['hq.returnToChat'])!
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
    expect(host.textContent).toContain(zh['hq.strategyEmpty'])
    expect(host.textContent).not.toContain(zh['hq.sessionsEmpty'])
    hqStore.select('ledger')
    await renderPage({ byId: {} })
    expect(host.textContent).toContain(zh['hq.ledgerEmpty'])

    // Switch to Cultivation Workshop & start embedded session
    hqStore.select('cultivation')
    hqStore.selectCultivationRole('ceo')
    await renderPage()
    // 培养卡 S2（走查修正）：显式选角色 ⇒ 工坊自动起（启动按钮只在错误重试态出现）
    hqStore.selectCultivationRole('ceo')
    await act(async () => { for (let i = 0; i < 6; i++) await Promise.resolve() })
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

    // 培养卡 S2（走查修正）：显式选角色 ⇒ 工坊自动起
    await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve() })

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
    expect(boardText).toContain('My double')
    expect(boardText).toContain('Needs me')
    expect(boardText).not.toMatch(/[\u3400-\u9fff]/u)
    const openCtxBtn = [...host.querySelectorAll('button')].find(btn => btn.textContent?.includes('Open session'))
    expect(openCtxBtn).toBeDefined()
    await act(async () => { openCtxBtn?.click(); await Promise.resolve() })
    expect(openContextSpy).toHaveBeenCalledWith('lead-1', expect.objectContaining({ ref: 's-ctx-1' }))

    await renderWithLang(zh)
    const boardTextZh = host.querySelector('#company-hq-segments-cultivation-panel')?.textContent ?? host.textContent ?? ''
    expect(boardTextZh).toContain('我的分身')
    expect(boardTextZh).toContain('需要我处理')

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
    // 培养卡 S2（走查修正）：显式选角色 ⇒ 自动起并撞注入的 create 失败 → 错误态
    await act(async () => { for (let i = 0; i < 10; i++) await Promise.resolve() })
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

  it('BUG-403：CompanyHqPage 的全部 SegmentedControl 标签均有匹配 tabpanel', () => {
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

    const tabs = [...host.querySelectorAll('[role="tab"]')]
    expect(tabs).toHaveLength(4)
    for (const tab of tabs) {
      const targetId = tab.getAttribute('aria-controls')!
      const panel = host.querySelector(`#${targetId}`)
      expect(panel?.getAttribute('role')).toBe('tabpanel')
    }
    act(() => { root.unmount() })
    host.remove()
  })

  it('W3：960px 居中旗舰总部展示 6 位高管名片墙与 Day-0 样板动议冷启动，并响应开会/档案/示范动议动作', async () => {
    const hqStore = createHqSectionStore()
    const startRoleSession = vi.fn()
    const openRoleProfile = vi.fn()
    const startStarterMotion = vi.fn()
    const openMotion = vi.fn()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    const renderWith = (tDict: Record<CompanyKey, string>) => {
      act(() => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(tDict),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          startRoleSession,
          openRoleProfile,
          startStarterMotion,
          openMotion,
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
    }

    renderWith(zh)
    expect(host.querySelector('[data-hq-container="960"]')).not.toBeNull()
    // 2026-12-09：班子卡墙已搬到「高管班子」页，总览只剩示例场景（见 hq-tabs-promise-vs-content）。
    expect(host.querySelectorAll('[data-hq-exec-card]')).toHaveLength(0)
    expect(host.querySelectorAll('[data-hq-starter-card]')).toHaveLength(3)

    hqStore.select('cultivation')
    renderWith(zh)
    expect(host.querySelectorAll('[data-hq-exec-card]')).toHaveLength(6)

    const startEngBtn = host.querySelector('[data-hq-start-role="vp-eng"]') as HTMLButtonElement
    act(() => { startEngBtn.click() })
    expect(startRoleSession).toHaveBeenCalledWith('vp-eng', undefined)

    const profileCfoBtn = host.querySelector('[data-hq-role-profile="cfo"]') as HTMLButtonElement
    act(() => { profileCfoBtn.click() })
    expect(openRoleProfile).toHaveBeenCalledWith('cfo', undefined)

    // 负例留证 2026-12-05：BUG-567 —— starter 带草稿时静默覆盖；本断言要求先弹确认框，覆盖只在显式确认后发生。
    hqStore.select('overview')
    renderWith(zh)
    startStarterMotion.mockReturnValueOnce('draft-blocked')
    const firstStarter = host.querySelector('[data-hq-starter-launch]') as HTMLButtonElement
    act(() => { firstStarter.click() })
    expect(startStarterMotion).toHaveBeenCalledOnce()
    expect(document.body.textContent).toContain(zh['hq.starterDraftTitle'])
    const overwrite = document.body.querySelector('[data-starter-draft-overwrite]') as HTMLButtonElement | null
    expect(overwrite).not.toBeNull()
    act(() => { overwrite!.click() })
    expect(startStarterMotion).toHaveBeenCalledTimes(2)
    expect(startStarterMotion).toHaveBeenLastCalledWith('ceo', expect.any(String), { force: true })

    // English HQ：总览（示例场景）与高管班子（班子卡墙）都零 CJK
    hqStore.select('overview')
    renderWith(en)
    expect(host.querySelectorAll('[data-hq-starter-card]')).toHaveLength(3)
    expect(host.textContent).not.toMatch(/[\u3400-\u9fff]/u)
    hqStore.select('cultivation')
    renderWith(en)
    expect(host.querySelectorAll('[data-hq-exec-card]')).toHaveLength(6)
    expect(host.textContent).not.toMatch(/[\u3400-\u9fff]/u)

    act(() => { root.unmount() })
    host.remove()
  })

  it('P1.6/P1.7：HQ 会话行展示角色徽标且空白会话不重复工作区名；台账/策略区 compact 无冗余头', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore({
      loaded: true,
      settings: EMPTY_STARTUP_SETTINGS,
      options: EMPTY_STARTUP_OPTIONS,
    })
    const sessionsState = {
      byId: {
        's-blank': { id: 's-blank' as SessionId, origin: 'human', blank: true, cwd: '/tmp/company-workspace', title: 'company-workspace', updatedAt: 200 },
        's-active': { id: 's-active' as SessionId, origin: 'human', blank: false, cwd: '/tmp/company-workspace', displayTitle: '8.8 折审批', updatedAt: 100 },
        's-delivered': { id: 's-delivered' as SessionId, origin: 'human', blank: false, cwd: '/tmp/company-workspace', displayTitle: '季度经营复盘', updatedAt: 80 },
        's-casual': { id: 's-casual' as SessionId, origin: 'human', blank: false, cwd: '/tmp/company-workspace', displayTitle: '随口问个概念', updatedAt: 60 },
        's-plain-blank': { id: 's-plain-blank' as SessionId, origin: 'human', blank: true, cwd: '/tmp/company-workspace', updatedAt: 50 },
      },
      projectionsBySession: {
        's-blank': { values: { agentPreset: 'cfo' } },
        's-active': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 2, presentedCount: 0 } } },
        's-delivered': { values: { agentPreset: 'cfo', companySessionPulse: { delegationCount: 1, presentedCount: 1 } } },
        's-casual': { values: { agentPreset: 'ceo' } },
        's-plain-blank': { values: {} },
      },
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderCurrent = async () => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '{"schema":1,"generatedAt":"","entries":[]}' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
        await Promise.resolve()
      })
    }

    await renderCurrent()
    const labels = [...host.querySelectorAll('span[title]')].map(el => el.textContent?.trim())
    expect(labels).toContain('8.8 折审批')
    expect(labels).toContain('季度经营复盘')
    // 空白会话与普通纯对话自动过滤，不污染总部重点工作列表
    expect(labels).not.toContain('随口问个概念')
    expect(labels).not.toContain('CFO 新会话')
    expect(labels).not.toContain(zh['hq.sessionUntitled'])
    expect(host.textContent).toContain(zh['hq.sessionsHiddenCasualOne'])
    expect(host.querySelector(`button[aria-label="${zh['hq.openSession']}: 8.8 折审批"]`)).not.toBeNull()
    expect(host.querySelector('[data-wk-role="ceo"]')).not.toBeNull()
    expect(host.querySelector('[data-wk-role="cfo"]')).not.toBeNull()

    hqStore.select('ledger')
    await renderCurrent()
    expect(host.textContent).not.toContain('每 30 秒同步')

    hqStore.select('strategy')
    await renderCurrent()
    expect(host.textContent).not.toContain(zh['strategy.refresh'])
    expect(host.textContent).not.toContain(zh['strategy.hint.close'])

    act(() => { root.unmount() })
    host.remove()
  })

  it('P2.1/P2.2：HQ 培养工坊支持 6 角色只读切换查看方法层（严守非 viewerRole 无写按钮）、空工坊居中态与 roleId 透传', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    hqStore.selectCultivationRole('cfo')
    const startRoleSession = vi.fn()
    const startupStore = createStartupStore()
    const sessionsState = {
      byId: {
        's-ceo': { id: 's-ceo' as SessionId, origin: 'human', cwd: '/tmp/ws', updatedAt: 100, displayTitle: 'CEO Main', retainedBy: { mainView: 1 } },
      },
      projectionsBySession: {
        's-ceo': { values: { agentPreset: 'ceo' } },
      },
    }
    const recordsText: Record<string, string> = {
      'cfo-rule.md': [
        '---',
        'schema: 2',
        'kind: suggestion',
        'targetRole: cfo',
        'proposerRole: ceo',
        'proposerKind: human',
        'source: deliverables/x/final.md',
        'expectation: 超标折扣必附 24 月 LTV 测算',
        'status: adopted',
        'methodSlug: discount-ltv-check',
        '---',
        '正文',
      ].join('\n'),
      'cfo-open.md': [
        '---',
        'schema: 2',
        'kind: correction',
        'targetRole: cfo',
        'proposerRole: cfo',
        'proposerKind: human',
        'source: deliverables/x/final.md',
        'expectation: CFO 待审项',
        'status: open',
        '---',
        '正文',
      ].join('\n'),
    }
    const contextSourcesMock = vi.fn((_sessionId: SessionId) => emptyContextSources())
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderHq = async () => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: <S>(sel: (v: string | null) => S) => sel(hqStore.cultivationRole.getSnapshot()),
          selectCultivationRole: (role: 'ceo' | 'cfo' | 'coo' | 'vp-eng' | 'vp-sales' | 'cmo' | null) => { hqStore.selectCultivationRole(role) },
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          startRoleSession,
          useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
          sessions: { retain: vi.fn((id: SessionId) => ({ id, ready: Promise.resolve({}), release: vi.fn() })), create: vi.fn(async () => 'cult-cfo-x' as SessionId) },
          cultivationFiles: {
            listJournal: vi.fn(async () => []),
            readHead: vi.fn(async () => null),
            listRecords: vi.fn(async () => ({ ok: true as const, names: Object.keys(recordsText) })),
            readRecordHead: vi.fn(async (_sid: SessionId, path: string) => {
              const name = path.split('/').at(-1) ?? ''
              return recordsText[name] ?? null
            }),
            readRecord: vi.fn(async (_sid: SessionId, path: string) => {
              const name = path.split('/').at(-1) ?? ''
              const text = recordsText[name]
              return text === undefined ? { ok: false as const, reason: 'unavailable' as const } : { ok: true as const, text, eof: true }
            }),
          },
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          contextSources: contextSourcesMock,
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
        await new Promise((resolve) => { setTimeout(resolve, 10) })
      })
    }

    await renderHq()
    // BUG-1230：非 viewer 角色专页的背景源必须走工坊 seat 会话（与 actions/openContext 同一 caller）。
    expect(contextSourcesMock.mock.calls.map(call => call[0])).toContain('cult-cfo-x')
    // 培养卡 S1（座位机制）：主会话 CEO + 选中 CFO = 显式表态 ⇒ 工坊以 cfo 自动起且就绪（retain stub 立即 ready），
    // 不再有只读视角；动作面（采纳 / 拒绝）直出。药丸已退场（S2 下钻专页的契约，见 S2 用例）。
    expect(host.textContent).toContain('discount-ltv-check')
    expect(host.querySelector('[data-hq-cultivation-readonly]')).toBeNull()
    expect(host.textContent).not.toContain('只读视角')
    const btnLabels = [...host.querySelectorAll('button')].map(b => b.textContent?.trim())
    expect(btnLabels).toContain(CULTIVATION_COPY.adopt)
    expect(btnLabels).toContain(CULTIVATION_COPY.reject)
    // 旧「开启 CFO 会话以治理」跳转按钮已不存在（工坊自动起，不再要求用户离开 HQ）
    expect(host.textContent).not.toContain('开启 CFO 会话')

    // 培养卡 S2（走查修正）：跨角色切换走「卡墙 → 培养」下钻；复位 = 回卡墙（工坊不挂，compose 在专页）
    hqStore.selectCultivationRole(null)
    await renderHq()
    expect(host.querySelector('[data-hq-executives]')).not.toBeNull()
    expect(host.querySelector('[data-hq-cultivation-anchor]')).toBeNull()
    expect([...host.querySelectorAll('button')].map(b => b.textContent?.trim())).not.toContain(CULTIVATION_COPY.composeOpen)

    // Uncontrolled mode: requestedRole 固定 cfo（深链形态）⇒ 座位按所选角色处理，无只读态
    await act(async () => {
      root.render(createElement(CompanyHqPage, hqPageProps({
        t: makeT(zh),
        useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
        useCultivationRole: <S>(sel: (v: string | null) => S) => sel('cfo'),
        useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
        selectSection: (s: HqSection) => { hqStore.select(s) },
        returnToChat: vi.fn(),
        openSession: vi.fn(),
        startRoleSession,
        useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
        sessions: { retain: vi.fn(), create: vi.fn() },
        cultivationFiles: { listJournal: vi.fn(async () => []), readHead: vi.fn(async () => null), listRecords: vi.fn(async () => ({ ok: true as const, names: [] })), readRecordHead: vi.fn(async () => null), readRecord: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })) },
        cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
        followEvents: async function* () {},
        readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
        readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
        contextSources: vi.fn(emptyContextSources),
        openContext: vi.fn(async () => ({ ok: true as const })),
        openFinal: vi.fn(),
        startupStore,
        loadStartup: vi.fn(async () => {}),
        saveStartup: vi.fn(async () => ({ ok: true as const })),
        resetStartup: vi.fn(async () => ({ ok: true as const })),
        renderSlot: () => null,
        SessionProvider: passthroughSessionProvider,
      })))
    })
    expect(host.querySelector('[data-hq-cultivation-readonly]')).toBeNull()
    // 深链固定角色时同样无只读态（无页内切换按钮可点；切角色走卡墙）

    act(() => { root.unmount() })
    host.remove()
  })

  it('S1 座位机制：主会话 CEO + 选中 CMO ⇒ 无只读横幅、写按钮在场；采纳经 CMO 工坊会话（agentPreset=cmo）执行而非主会话', async () => {
    // 培养卡 2026-12-09 S1：动作面绑「所选角色的工坊会话」，host 角色闸（认执行会话的 preset）天然通过；
    // 旧行为（绑主会话 + 角色≠viewerRole 即只读）必须消失。
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    hqStore.selectCultivationRole('cmo')
    const startupStore = createStartupStore()
    const sessionsState = {
      byId: {
        's-ceo': { id: 's-ceo' as SessionId, origin: 'human', cwd: '/tmp/ws', updatedAt: 100, displayTitle: 'CEO Main', retainedBy: { mainView: 1 } },
      },
      projectionsBySession: {
        's-ceo': { values: { agentPreset: 'ceo' } },
      },
    }
    const useSessionsMock = <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState)
    const release = vi.fn()
    const retain = vi.fn((id: SessionId) => ({ id, ready: Promise.resolve({}), release }))
    let createSeq = 0
    const create = vi.fn(async (opts: { agentPreset?: string }) => {
      createSeq += 1
      // 上限保护：回归时防止 act() 内无限微任务挂死（沿 BUG-384 用例写法）
      if (createSeq > 5) throw new Error('create loop guard')
      const newId = `cult-cmo-${String(createSeq)}` as SessionId
      ;(sessionsState.byId as Record<string, unknown>)[newId] = { id: newId, origin: 'human', cwd: '/tmp/ws', updatedAt: 200, displayTitle: '[培养工坊] CMO' }
      ;(sessionsState.projectionsBySession as Record<string, unknown>)[newId] = { values: { agentPreset: opts.agentPreset ?? '' } }
      return newId
    })
    const actionCalls: { sessionId: SessionId; line: string }[] = []
    const actionsBySession = vi.fn((sessionId: SessionId) => ({
      run: vi.fn(async (line: string) => { actionCalls.push({ sessionId, line }); return { ok: true as const, text: 'ok' } }),
    }))
    const recordsText: Record<string, string> = {
      'cmo-open.md': [
        '---', 'schema: 2', 'kind: correction', 'targetRole: cmo', 'proposerRole: cmo', 'proposerKind: human',
        'expectation: MRD 前先做竞品对比', 'status: open', '---', '正文',
      ].join('\n'),
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderHq = async () => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: <S>(sel: (v: string | null) => S) => sel(hqStore.cultivationRole.getSnapshot()),
          selectCultivationRole: (role: 'ceo' | 'cfo' | 'coo' | 'vp-eng' | 'vp-sales' | 'cmo' | null) => { hqStore.selectCultivationRole(role) },
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          startRoleSession: vi.fn(),
          useSessions: useSessionsMock,
          sessions: { retain, create },
          cultivationFiles: {
            listJournal: vi.fn(async () => []),
            readHead: vi.fn(async () => null),
            listRecords: vi.fn(async () => ({ ok: true as const, names: Object.keys(recordsText) })),
            readRecordHead: vi.fn(async (_sid: SessionId, path: string) => {
              const name = path.split('/').at(-1) ?? ''
              return recordsText[name] ?? null
            }),
            readRecord: vi.fn(async (_sid: SessionId, path: string) => {
              const name = path.split('/').at(-1) ?? ''
              const text = recordsText[name]
              return text === undefined ? { ok: false as const, reason: 'unavailable' as const } : { ok: true as const, text, eof: true }
            }),
          },
          cultivationActions: actionsBySession,
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
        await new Promise((resolve) => { setTimeout(resolve, 10) })
      })
    }
    await renderHq()
    for (let i = 0; i < 3; i++) await renderHq()

    // 工坊会话以 cmo 建（而非 ceo），且无只读横幅
    expect(create).toHaveBeenCalledTimes(1)
    expect(create.mock.calls[0]?.[0]).toMatchObject({ agentPreset: 'cmo' })
    expect(host.querySelector('[data-hq-cultivation-readonly]')).toBeNull()
    const btnLabels = [...host.querySelectorAll('button')].map(b => b.textContent?.trim())
    expect(btnLabels).toContain(CULTIVATION_COPY.adopt)
    expect(btnLabels).toContain(CULTIVATION_COPY.reject)

    // 点「采纳」⇒ 命令经 CMO 工坊会话执行（sessionId = cult-cmo-1），不是主会话 s-ceo
    const adoptBtn = [...host.querySelectorAll('button')].find(b => b.textContent?.trim() === CULTIVATION_COPY.adopt) as HTMLButtonElement
    await act(async () => { adoptBtn.click() })
    await renderHq()
    expect(actionCalls.length).toBeGreaterThanOrEqual(1)
    const adoptCall = actionCalls.find(c => c.line.startsWith('/cultivation adopt '))!
    expect(adoptCall?.sessionId).toBe('cult-cmo-1')
    expect(adoptCall?.line).toBe('/cultivation adopt cmo-open')
    expect(actionsBySession).not.toHaveBeenCalledWith('s-ceo')

    act(() => { root.unmount() })
    host.remove()
  })

  it('BUG-409：HQ 台账与成品透传主会话 useProjection，companySessionPulse 递增时立即失效重读', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('ledger')
    const startupStore = createStartupStore()
    let pulse = { revision: 1, presentedCount: 1, pendingSignoffs: 0, activeDelegations: 0 }
    const readCatalog = vi.fn(async () => ({
      ok: true as const,
      eof: true,
      text: JSON.stringify({ schema: 1, generatedAt: '2026-11-28T00:00:00Z', entries: [] }),
    }))
    const readLedger = vi.fn(async () => ({
      ok: true as const,
      eof: true,
      text: '| slug | 日期 | 类型 | 参与 | 墙钟 | 成品 | 一句话结论 |\n|---|---|---|---|---|---|---|\n',
    }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    const renderLedger = async () => {
      const storeState = {
        byId: {
          's-main': { id: 's-main' as SessionId, origin: 'human', blank: false, cwd: '/tmp/ws', title: 'Main', updatedAt: 100 },
        },
        projectionsBySession: {
          's-main': { values: { agentPreset: 'ceo', companySessionPulse: pulse } },
        },
      }
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: <S>(sel: (v: typeof storeState) => S) => sel(storeState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger,
          readCatalog,
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
        await Promise.resolve()
      })
    }

    await renderLedger()
    expect(readCatalog).toHaveBeenCalledTimes(1)
    expect(readLedger).toHaveBeenCalledTimes(1)

    pulse = { revision: 2, presentedCount: 2, pendingSignoffs: 0, activeDelegations: 0 }
    await renderLedger()
    expect(readCatalog).toHaveBeenCalledTimes(2)
    expect(readLedger).toHaveBeenCalledTimes(2)

    // N1：仅 primarySession.projectionValues 携带 companySessionPulse（projectionsBySession 缺该键）时也按 key 回退并触发 3→4 连续重读
    const renderFallbackPulse = async (revision: number, presentedCount: number) => {
      const fallbackState = {
        byId: {
          's-main': {
            id: 's-main' as SessionId,
            origin: 'human',
            blank: false,
            cwd: '/tmp/ws',
            title: 'Main',
            updatedAt: 100,
            projectionValues: {
              agentPreset: 'ceo',
              companySessionPulse: { revision, presentedCount, pendingSignoffs: 0, activeDelegations: 0 },
            },
          },
        },
        projectionsBySession: {
          's-main': { values: { agentPreset: 'ceo' } },
        },
      }
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: <S>(sel: (v: typeof fallbackState) => S) => sel(fallbackState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger,
          readCatalog,
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
        await Promise.resolve()
      })
    }
    await renderFallbackPulse(3, 3)
    expect(readCatalog).toHaveBeenCalledTimes(3)
    expect(readLedger).toHaveBeenCalledTimes(3)
    await renderFallbackPulse(4, 4)
    expect(readCatalog).toHaveBeenCalledTimes(4)
    expect(readLedger).toHaveBeenCalledTimes(4)

    act(() => { root.unmount() })
    host.remove()
  })

  it('BUG-410：冷启动未水合标题的非空白历史会话在 HQ 总览显示「未命名会话」而非工作区目录名（zh/en）', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const startupStore = createStartupStore()
    const sessionsState = {
      byId: {
        'cold-hist-1': {
          id: 'cold-hist-1' as SessionId,
          origin: 'human',
          blank: false,
          cwd: '/tmp/company-workspace',
          displayTitle: 'company-workspace',
          updatedAt: 300,
        },
        'cold-hist-2': {
          id: 'cold-hist-2' as SessionId,
          origin: 'human',
          blank: false,
          cwd: '/tmp/company-workspace',
          displayTitle: 'cold-hist-2',
          projectionValues: { agentPreset: 'cfo', companySessionPulse: { delegationCount: 1, presentedCount: 0 } },
          updatedAt: 200,
        },
        'named-hist-3': {
          id: 'named-hist-3' as SessionId,
          origin: 'human',
          blank: false,
          cwd: '/tmp/company-workspace',
          title: '8.8 折大客户签约评审',
          displayTitle: '8.8 折大客户签约评审',
          updatedAt: 100,
        },
        'explicit-same-as-ws': {
          id: 'explicit-same-as-ws' as SessionId,
          origin: 'human',
          blank: false,
          cwd: '/tmp/company-workspace',
          title: 'company-workspace',
          displayTitle: 'company-workspace',
          updatedAt: 90,
        },
        'blank-with-ws': {
          id: 'blank-with-ws' as SessionId,
          origin: 'human',
          blank: true,
          cwd: '/tmp/company-workspace',
          title: 'stale-title',
          displayTitle: 'company-workspace',
          updatedAt: 80,
        },
      },
      projectionsBySession: {
        'cold-hist-1': { values: { companySessionPulse: { delegationCount: 1, presentedCount: 0 } } },
        'named-hist-3': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 2, presentedCount: 0 } } },
        'explicit-same-as-ws': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1, presentedCount: 1 } } },
      },
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    const renderOverview = async (dict: Record<CompanyKey, string>) => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(dict),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
    }

    await renderOverview(zh)
    const zhLabels = [...host.querySelectorAll('span[title]')].map(el => el.textContent?.trim())
    // cold-hist-1 无持久化 title、displayTitle 为目录名 → 未命名会话；explicit-same-as-ws 显式持久化同名 title → 必须保留！
    expect(zhLabels).toContain('未命名会话')
    expect(zhLabels).toContain('CFO 未命名会话')
    expect(zhLabels).toContain('8.8 折大客户签约评审')
    expect(zhLabels).toContain('company-workspace')
    expect(zhLabels).not.toContain('新会话')
    expect(zhLabels).not.toContain('cold-hist-2')
    expect(host.querySelector('[data-wk-role="cfo"]')).not.toBeNull()

    await renderOverview(en)
    const enLabels = [...host.querySelectorAll('span[title]')].map(el => el.textContent?.trim())
    expect(enLabels).toContain('Untitled session')
    expect(enLabels).toContain('CFO untitled session')
    expect(enLabels).toContain('company-workspace')
    expect(enLabels).not.toContain('New session')

    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-11-28：CompanyHqPage 未排除 archivedSessionIds、roleStatusMap 漏算运行中子代理、切 mainSessionId 不复位受控角色且缺 cwd/无角色只读提示失真（BUG-415）；
  // 全部收紧即绿。BUG-415
  it('BUG-415：过滤已归档会话、计入运行中子代理、切会话复位受控角色、守护缺失 cwd 与无角色只读横幅', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore()
    const selectCultivationRole = vi.fn((next: Parameters<typeof hqStore.selectCultivationRole>[0]) => {
      hqStore.selectCultivationRole(next)
    })
    hqStore.selectCultivationRole('cfo')

    let sessionsState: {
      byId: Record<string, {
        id: SessionId
        origin: string
        cwd?: string
        updatedAt: number
        title?: string
        running?: boolean
        retainedBy?: { mainView: number }
      }>
      projectionsBySession: Record<string, { values: { agentPreset?: string } }>
    } = {
      byId: {
        's-arch': { id: 's-arch' as SessionId, origin: 'human', cwd: '/ws', updatedAt: 500, title: 'Archived Lead', running: true },
        's-ceo': { id: 's-ceo' as SessionId, origin: 'human', cwd: '/ws', updatedAt: 200, title: 'CEO Live', retainedBy: { mainView: 1 } },
        'sub-eng': { id: 'sub-eng' as SessionId, origin: 'subagent', cwd: '/ws', updatedAt: 400, running: true },
      },
      projectionsBySession: {
        's-arch': { values: { agentPreset: 'coo' } },
        's-ceo': { values: { agentPreset: 'ceo' } },
        'sub-eng': { values: { agentPreset: 'vp-eng' } },
      },
    }
    const useWorkspaces = <S>(sel: (s: { readonly archivedSessionIds: readonly SessionId[] }) => S): S =>
      sel({ archivedSessionIds: ['s-arch' as SessionId] })

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderPage = async () => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: <S>(sel: (v: 'ceo' | 'cfo' | null) => S) => sel(hqStore.cultivationRole.getSnapshot() as 'ceo' | 'cfo' | null),
          useWorkspaces,
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          selectCultivationRole,
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          startRoleSession: vi.fn(),
          useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
          cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
          followEvents: async function* () {},
          readLedger: async () => ({ ok: true as const, text: '' }),
          readCatalog: async () => ({ ok: true as const, text: '' }),
          contextSources: emptyContextSources,
          openContext: async () => ({ ok: true as const }),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: async () => {},
          saveStartup: async () => ({ ok: true as const }),
          resetStartup: async () => ({ ok: true as const }),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
    }

    await renderPage()
    // 2026-12-09：班子卡墙已搬到「高管班子」页，运行态断言随之在该页渲染后检查（见 hq-tabs-promise-vs-content）。
    expect(host.textContent).not.toContain('Archived Lead')
    hqStore.select('cultivation')
    hqStore.selectCultivationRole(null)
    await renderPage()
    // 已归档的 coo 不出现在活体名册；运行中子代理 vp-eng 显示为「执行中」；已归档 coo 保持「待命」
    expect(host.querySelector('[data-hq-exec-card="vp-eng"]')?.textContent).toContain(zh['hq.execStatusRunning'])
    expect(host.querySelector('[data-hq-exec-card="coo"]')?.textContent).toContain(zh['hq.execStatusReady'])

    // 切到无 cwd 的普通主会话：受控角色 cfo 复位为 null；右侧不挂死「启动培养对话」而展示缺少 cwd 说明
    hqStore.select('cultivation')
    sessionsState = {
      byId: {
        's-plain': { id: 's-plain' as SessionId, origin: 'human', updatedAt: 600, title: 'Plain Chat', retainedBy: { mainView: 1 } },
      },
      projectionsBySession: {
        's-plain': { values: {} },
      },
    }
    await renderPage()
    expect(selectCultivationRole).toHaveBeenCalledWith(null)
    // 培养卡 S2（走查修正）：复位 = 回卡墙（工坊不挂，MissingCwd 只属专页态）
    expect(host.querySelector('[data-hq-executives]')).not.toBeNull()
    expect(host.querySelector('[data-hq-cultivation-anchor]')).toBeNull()
    expect(host.textContent).not.toContain(zh['hq.cultivationMissingCwd'])

    // 培养卡 S1：无 viewer 角色时选中 CFO = 显式表态 ⇒ 不再读「活动会话为 —」，也不再有「开启 CFO 会话以治理」；
    // 缺 cwd 时工坊起不来，动作面等待，显示「正在准备 CFO 的培养会话…」而不是假按钮
    hqStore.selectCultivationRole('cfo')
    await renderPage()
    expect(host.textContent).not.toContain('活动会话为 —')
    expect(host.textContent).toContain(zh['hq.cultivationPreparingSeat'].replace('{role}', 'CFO'))
    expect(host.textContent).toContain(zh['hq.cultivationMissingCwd'])
    expect(host.querySelector('[data-hq-cultivation-readonly]')).toBeNull()

    act(() => { root.unmount() })
    host.remove()
  })

  it('BUG-415：HQ 卸载后切主会话再从左侧栏重进 main 槽，registerWaveS3Ux 自动复位受控 cultivationRole 且 dispose 零残留', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const ceoId = await harness.sessions.add({ id: 's-ceo' })
      await act(async () => {
        harness.sessions.list.update((draft) => {
          const cur = draft.byId[ceoId]
          if (cur !== undefined) {
            draft.byId[ceoId] = { ...cur, retainedBy: { mainView: 1 } }
          }
        })
      })
      harness.provideLayout(() => {})
      harness.provideSidebarRight({ initialMounted: ceoId, onOpenResource: () => {} })
      Reflect.apply(Reflect.get(harness.ctx, 'provide'), harness.ctx, ['uiWorkspace', { openSession: () => {}, startSession: () => {} }])
      harness.remote.provideNamespaces({
        session: { page: async () => ({ ok: true, value: { events: [], hasMore: false } }) },
        workspaceFiles: {},
        commands: {},
      })
      await declareTestSlots(harness.runtime, {
        'sidebar.panellist': { kind: 'list', scope: 'root' },
        main: { kind: 'keyed', scope: 'root' },
      })

      let handle!: ReturnType<typeof registerWaveS3Ux>
      const mounted = await harness.mountPlugin((ctx) => {
        handle = registerWaveS3Ux(ctx, {
          attention: createAttentionRegistry(),
          startupStore: createStartupStore(),
          createStartupHandlers,
          hqViews: HQ_VIEWS,
        })
      })
      handle.openHq('cultivation', { cultivationRole: 'cfo' })
      const mainDef = harness.slotEntries('main')[0]
      const readRole = () => {
        const props = mainDef?.inject?.() as { hooks?: { cultivationRole?: { getSnapshot: () => string | null } } } | undefined
        return props?.hooks?.cultivationRole?.getSnapshot()
      }
      expect(readRole()).toBe('cfo')

      // 模拟离开 HQ（unmount）→ 切至 vp-eng（经过空档期再进入 s-vpeng）→ 经左侧栏直接打开 main 槽（不走 openHq）
      await act(async () => {
        harness.sessions.list.update((draft) => {
          const cur = draft.byId[ceoId]
          if (cur !== undefined) draft.byId[ceoId] = { ...cur, retainedBy: { mainView: 0 } }
        })
      })
      const vpId = await harness.sessions.add({ id: 's-vpeng' })
      await act(async () => {
        harness.sessions.list.update((draft) => {
          const cur = draft.byId[vpId]
          if (cur !== undefined) {
            draft.byId[vpId] = { ...cur, retainedBy: { mainView: 1 } }
          }
        })
      })
      expect(readRole()).toBeNull()

      await mounted.dispose()
      expect(harness.slots.entries('main')).toHaveLength(0)
      expect(harness.slots.entries('sidebar.panellist')).toHaveLength(0)
    } finally {
      await harness.dispose()
    }
  })

  it('Day-0 空总部展开 3 个示例场景；且 partial liveValues 不遮蔽 summaryValues.companySessionPulse', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore()
    let sessionState: {
      byId: Record<string, {
        id: SessionId
        origin: string
        cwd: string
        updatedAt: number
        title?: string
        projectionValues?: Record<string, unknown>
      }>
      projectionsBySession: Record<string, { values: Record<string, unknown> }>
    } = {
      byId: {
        's-casual': { id: 's-casual' as SessionId, origin: 'human', cwd: '/tmp/ws', updatedAt: 100, title: '随便聊聊' },
      },
      projectionsBySession: {
        's-casual': { values: { agentPreset: 'ceo' } },
      },
    }

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderPage = async () => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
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
    }

    // Day-0（0 正式事项 + 0 待拍板）：示例场景直接展开，不折叠在 <details> 里
    await renderPage()
    const starterSection = host.querySelector('[data-hq-starter-motions]')
    expect(starterSection).not.toBeNull()
    expect(starterSection?.querySelector('details')).toBeNull()
    expect(starterSection?.textContent).toContain(zh['hq.startersHeading'])
    expect(starterSection?.querySelectorAll('[data-hq-starter-card]')).toHaveLength(3)

    // partial liveValues（仅有 agentPreset）不得遮蔽 summaryValues.companySessionPulse.delegationCount
    sessionState = {
      byId: {
        's-formal-partial': {
          id: 's-formal-partial' as SessionId,
          origin: 'human',
          cwd: '/tmp/ws',
          updatedAt: 200,
          title: '客户方案推进',
          projectionValues: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1, presentedCount: 0 } },
        },
      },
      projectionsBySession: {
        's-formal-partial': { values: { agentPreset: 'ceo' } },
      },
    }
    await renderPage()
    expect(host.querySelector('[data-hq-initiatives]')?.textContent).toContain('客户方案推进')
    expect(host.querySelector('[data-hq-starter-motions] details')).not.toBeNull()

    act(() => { root.unmount() })
    host.remove()
  })

  it('BUG-446：standard 非公司会话不进入总部事项/闲聊统计，也不作为培养工坊角色建立会话', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    const startupStore = createStartupStore()
    const createSession = vi.fn(async () => ({ ok: true as const, value: { id: 'created' as SessionId } }))
    const sessionState = {
      byId: {
        's-standard': {
          id: 's-standard' as SessionId,
          origin: 'human',
          cwd: '/tmp/ws',
          updatedAt: 500,
          running: true,
          title: '普通标准会话',
          retainedBy: { mainView: 1 },
          projectionValues: { agentPreset: 'standard', companySessionPulse: { delegationCount: 2, presentedCount: 0 } },
        },
      },
      projectionsBySession: {
        's-standard': { values: { agentPreset: 'standard', companySessionPulse: { delegationCount: 2, presentedCount: 0 } } },
      },
    }

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => {
      root.render(createElement(CompanyHqPage, hqPageProps({
        t: makeT(zh),
        useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
        useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
        selectSection: (next: HqSection) => { hqStore.select(next) },
        returnToChat: vi.fn(),
        openSession: vi.fn(),
        useSessions: (sel: (v: typeof sessionState) => unknown) => sel(sessionState),
        sessions: { retain: vi.fn(), create: createSession },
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

    expect(host.textContent).not.toContain('普通标准会话')
    expect(createSession).not.toHaveBeenCalled()

    hqStore.select('overview')
    await act(async () => {
      root.render(createElement(CompanyHqPage, hqPageProps({
        t: makeT(zh),
        useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
        useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
        selectSection: (next: HqSection) => { hqStore.select(next) },
        returnToChat: vi.fn(),
        openSession: vi.fn(),
        useSessions: (sel: (v: typeof sessionState) => unknown) => sel(sessionState),
        sessions: { retain: vi.fn(), create: createSession },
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
    expect(host.textContent).not.toContain('普通标准会话')
    expect(host.querySelector('[data-hq-starter-motions]')).not.toBeNull()

    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-12-04：① 无 mainSessionId 时 HqCultivationWorkshop 对 'hq-none' 调 useCultivationPanelData/Feedback（BUG-453 红）；
  // ② storage key 未带 viewerRole 且不校 preset/archived（BUG-454 红）；③ 工坊会话未命名且清 localStorage 后重露侧栏/抢主会话（BUG-449 红）。
  // BUG-453 BUG-454 BUG-449
  it('BUG-453 & BUG-454 & BUG-449：无主会话零 hq-none 请求；key 按角色隔离并校验 preset；工坊会话改名持久化且隐藏侧栏行', async () => {
    localStorage.clear()
    const listJournal = vi.fn(async () => [])
    const listRecords = vi.fn(async () => ({ ok: true as const, names: [] }))
    const followEvents = vi.fn(async function* () {})
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    const startupStore = createStartupStore()

    // 1. BUG-453：无主会话时零 'hq-none' 请求
    const emptyState = { byId: {}, projectionsBySession: {} }
    const host1 = document.createElement('div')
    document.body.append(host1)
    const root1 = createRoot(host1)
    await act(async () => {
      root1.render(createElement(CompanyHqPage, hqPageProps({
        t: makeT(zh),
        useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
        useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
        selectSection: (next: HqSection) => { hqStore.select(next) },
        returnToChat: vi.fn(),
        openSession: vi.fn(),
        useSessions: (sel: (v: typeof emptyState) => unknown) => sel(emptyState),
        sessions: { retain: vi.fn(), create: vi.fn() },
        cultivationFiles: { listJournal, readHead: async () => null, listRecords, readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
        cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
        followEvents,
        readLedger: async () => ({ ok: true as const, text: '' }),
        readCatalog: async () => ({ ok: true as const, text: '' }),
        contextSources: emptyContextSources,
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
    expect(listJournal).not.toHaveBeenCalled()
    expect(listRecords).not.toHaveBeenCalled()
    expect(followEvents).not.toHaveBeenCalled()
    act(() => { root1.unmount() })
    host1.remove()

    // 2. BUG-454 & BUG-449：错配 preset 不复用；新建按 mainSessionId:viewerRole 存 key、调用 rename、隐藏侧栏行且跨重载靠 title 识别
    localStorage.setItem('dsh-company-hq-cultivation:lead-x:ceo', 'old-vpeng-cult')
    const rename = vi.fn(async () => ({ ok: true as const, value: { title: '[培养工坊] CEO', seq: 1 } }))
    const create = vi.fn(async () => 'new-ceo-cult' as SessionId)
    const retain = vi.fn((id: SessionId) => ({ id, sessionId: id, ready: Promise.resolve(), release: vi.fn() }))
    const fullState = {
      byId: {
        'lead-x': { id: 'lead-x' as SessionId, origin: 'human', cwd: '/ws', updatedAt: 100, retainedBy: { mainView: 1 } },
        'old-vpeng-cult': { id: 'old-vpeng-cult' as SessionId, origin: 'human', cwd: '/ws', updatedAt: 150, projectionValues: { agentPreset: 'vp-eng' } },
        'reloaded-workshop': { id: 'reloaded-workshop' as SessionId, origin: 'human', cwd: '/ws', updatedAt: 999, title: '[培养工坊] CFO', running: true, projectionValues: { agentPreset: 'cfo' } },
      },
      projectionsBySession: {
        'lead-x': { values: { agentPreset: 'ceo' } },
        'old-vpeng-cult': { values: { agentPreset: 'vp-eng' } },
        'reloaded-workshop': { values: { agentPreset: 'cfo' } },
      },
    }
    const host2 = document.createElement('div')
    document.body.append(host2)
    const root2 = createRoot(host2)
    hqStore.selectCultivationRole('ceo')
    await act(async () => {
      root2.render(createElement(CompanyHqPage, hqPageProps({
        t: makeT(zh),
        useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
        useCultivationRole: (sel: (v: string | null) => unknown) => sel(hqStore.cultivationRole.getSnapshot()),
        selectCultivationRole: (next: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(next) },
        useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
        selectSection: (next: HqSection) => { hqStore.select(next) },
        returnToChat: vi.fn(),
        openSession: vi.fn(),
        useSessions: (sel: (v: typeof fullState) => unknown) => sel(fullState),
        sessions: { retain, create, rename },
        cultivationFiles: { listJournal, readHead: async () => null, listRecords, readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
        cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
        followEvents,
        readLedger: async () => ({ ok: true as const, text: '' }),
        readCatalog: async () => ({ ok: true as const, text: '' }),
        contextSources: emptyContextSources,
        openContext: async () => ({ ok: true as const }),
        openFinal: vi.fn(),
        startupStore,
        loadStartup: async () => {},
        saveStartup: async () => ({ ok: true as const }),
        resetStartup: async () => ({ ok: true as const }),
        SessionProvider: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
        renderSlot: () => null,
      })))
      for (let i = 0; i < 6; i++) await Promise.resolve()
    })

    // 错配 preset 的 old-vpeng-cult 不应被 retain；而应新建并 rename 且存入 :lead-x:ceo
    expect(retain).not.toHaveBeenCalledWith('old-vpeng-cult', expect.anything())
    expect(create).toHaveBeenCalledWith({ cwd: '/ws', agentPreset: 'ceo' })
    expect(rename).toHaveBeenCalledWith('new-ceo-cult', expect.stringContaining('[培养工坊]'))
    expect(localStorage.getItem('dsh-company-hq-cultivation:lead-x:ceo')).toBe('new-ceo-cult')
    // 含持久工坊标题的会话（即使不在 localStorage 中）也被隐藏出侧栏并排除在主会话之外
    const hideStyle = document.getElementById('wk-hidden-workshop-rows')?.textContent ?? ''
    expect(hideStyle).toContain('session:reloaded-workshop')
    expect(hideStyle).toContain('session:new-ceo-cult')

    // BUG-449（Blocker 复查）：模拟根生命期 registerTitle('title') 与 HQ 共存；关闭卸载 HQ 时不能把共享 #wk-hidden-workshop-rows 摘掉
    syncHiddenWorkshopSidebarRows(['reloaded-workshop', 'new-ceo-cult'], 'title')
    act(() => { root2.unmount() })
    host2.remove()
    const afterCloseStyle = document.getElementById('wk-hidden-workshop-rows')?.textContent ?? ''
    expect(afterCloseStyle).toContain('session:reloaded-workshop')
    expect(afterCloseStyle).toContain('session:new-ceo-cult')
    clearHiddenWorkshopSidebarRows('title')
    expect(document.getElementById('wk-hidden-workshop-rows')).toBeNull()
  })

  // 负例留证 2026-12-04：BUG-482 & BUG-484 —— sessions.create 未归期间取消/卸载仍先写 localStorage（BUG-482），
  // 且缺少 ISessions.rename 时跳过 open(created) 的 rename 留下永久「未命名」会话，外加 SegmentedTabPanels 缺 keepAliveVisited（BUG-484）⇒ 本组用例红；修复后绿。
  // BUG-482 BUG-484
  it('BUG-482 & BUG-484：切走 HQ 子页签不卸载工坊，且 create 未归期间卸载时不写 localStorage 但仍完成重命名不留未命名会话', async () => {
    localStorage.clear()
    let resolveCreate!: (id: SessionId) => void
    const create = vi.fn(() => new Promise<SessionId>((resolve) => { resolveCreate = resolve }))
    const sessionRename = vi.fn(async () => ({ ok: true as const }))
    const releaseFn = vi.fn()
    // 真实 DSH ISessions 无 sessions.rename 方法，只有 retain().binding.session.rename
    const retain = vi.fn((id: SessionId) => {
      let live = true
      const bound = { session: { rename: sessionRename } }
      return {
        id,
        sessionId: id,
        ready: Promise.resolve(),
        get binding() {
          if (!live) throw new Error(`Session reference "${id}" is released`)
          return bound
        },
        release: () => {
          live = false
          releaseFn()
        },
      }
    })
    const fullState = {
      byId: {
        'lead-z': { id: 'lead-z' as SessionId, origin: 'human', cwd: '/ws', updatedAt: 100, retainedBy: { mainView: 1 } },
      },
      projectionsBySession: {
        'lead-z': { values: { agentPreset: 'ceo' } },
      },
    }
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    const startupStore = createStartupStore()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderProps = (): ComponentProps<typeof CompanyHqPage> => hqPageProps(({
      t: makeT(zh),
      useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
      useCultivationRole: (sel: (v: string | null) => unknown) => sel(hqStore.cultivationRole.getSnapshot()),
      selectCultivationRole: (next: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(next) },
      useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
      selectSection: (next: HqSection) => { hqStore.select(next) },
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      useSessions: (sel: (v: typeof fullState) => unknown) => sel(fullState),
      sessions: { retain, create },
      cultivationFiles: {
        listJournal: async () => [],
        readHead: async () => null,
        listRecords: async () => ({ ok: true as const, names: [] }),
        readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }),
      },
      cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
      followEvents: async function* () {},
      readLedger: async () => ({ ok: true as const, text: '' }),
      readCatalog: async () => ({ ok: true as const, text: '' }),
      contextSources: () => ({
        listSessions: () => ({ ok: true as const, value: [] }),
        listDeliverables: async () => ({ ok: true as const, value: [] }),
        readPreview: async () => ({ ok: true as const }),
      }),
      openContext: async () => ({ ok: true as const }),
      openFinal: vi.fn(),
      startupStore,
      loadStartup: async () => {},
      saveStartup: async () => ({ ok: true as const }),
      resetStartup: async () => ({ ok: true as const }),
      SessionProvider: ({ children }: { children?: ReactNode }) => createElement('div', { 'data-workshop-mount': '' }, children),
      renderSlot: () => null,
    }))

    await act(async () => {
      root.render(createElement(CompanyHqPage, renderProps()))
      await Promise.resolve()
    })
    // 培养卡 S2（走查修正）：显式选角色 ⇒ 自动起
    hqStore.selectCultivationRole('ceo')
    await act(async () => {
      root.render(createElement(CompanyHqPage, renderProps()))
      for (let i = 0; i < 6; i++) await Promise.resolve()
    })
    expect(create).toHaveBeenCalledTimes(1)

    // 1. 切到 HQ 总览子页签时，因为 keepAliveVisited，cultivation 面板中的工坊宿主仍在（未被卸载取消）
    await act(async () => {
      hqStore.select('overview')
      root.render(createElement(CompanyHqPage, renderProps()))
      await Promise.resolve()
    })
    expect(host.querySelector(`#company-hq-segments-cultivation-panel .${companyHqCss['wk-hq-cultivation-split']}`)).not.toBeNull()

    // 2. 在 create 尚未返回时彻底卸载 HQ，再 resolveCreate：不写 localStorage，但仍通过 retain.binding.session.rename 命名并释放
    await act(async () => {
      root.unmount()
      resolveCreate('ghost-workshop-1' as SessionId)
      for (let i = 0; i < 6; i++) await Promise.resolve()
    })
    host.remove()
    expect(localStorage.getItem('dsh-company-hq-cultivation:lead-z:ceo')).toBeNull()
    expect(sessionRename).toHaveBeenCalledWith(expect.stringContaining('[培养工坊]'))
    expect(releaseFn).toHaveBeenCalled()
  })

  // 负例留证 2026-12-05：BUG-540 —— CompanyHqPage 跨会话子代理待办点击按钮直接传裸 item.jumpTo 给 openSession ⇒ 在真实 SessionManager 下未加载 Lead 的子代理抛
  // sessions.retain: unknown session；传结构化地址后绿。
  it('BUG-540：CompanyHqPage 点击未打开 Lead 名下子代理待办传递 { parentSessionId, childSessionId, mode }', async () => {
    const openSession = vi.fn()
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore()
    const host = document.createElement('div')
    document.body.appendChild(host)
    const root = createRoot(host)

    await act(async () => {
      root.render(createElement(CompanyHqPage, hqPageProps({
        t: makeT(zh),
        useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
        useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
        selectSection: (next: 'overview' | 'ledger' | 'strategy' | 'cultivation') => { hqStore.select(next) },
        returnToChat: vi.fn(),
        openSession,
        useWorkspaces: (sel: (v: { archivedSessionIds: readonly string[] }) => unknown) => sel({ archivedSessionIds: [] }),
        useSessions: (sel: (v: {
          byId: Record<string, unknown>
          projectionsBySession: Record<string, { values: Record<string, unknown> } | undefined>
        }) => unknown) => sel({
          byId: {
            'lead-a': { id: 'lead-a', cwd: '/ws', updatedAt: 20, retainedBy: { mainView: 1 } },
            'lead-b': {
              id: 'lead-b',
              cwd: '/ws',
              updatedAt: 10,
              projectionValues: {
                agentPreset: 'ceo',
                subagentCatalog: [{ id: 'child-b', mode: 'continuable', label: 'VP-Eng' }],
              },
            },
          },
          projectionsBySession: {
            'lead-a': { values: { agentPreset: 'ceo' } },
          },
        }),
        sessions: { list: { getSnapshot: () => ({ byId: {} }), subscribe: () => () => {} }, create: async () => 'x', retain: () => ({ release: () => {} }) },
        cultivationFiles: {
          listJournal: async () => [],
          readHead: async () => null,
          listRecords: async () => ({ ok: true as const, names: [] }),
          readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }),
        },
        cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
        followEvents: async function* () {},
        readLedger: async () => ({ ok: true as const, text: '' }),
        readCatalog: async () => ({ ok: true as const, text: '' }),
        pageHistory: async (req: { address: { kind: string; childSessionId?: string }; throughSeq: number }) => {
          if (req.throughSeq === Number.MAX_SAFE_INTEGER) {
            return { ok: true as const, value: { records: [{ event: { seq: 1, time: 100 } }], hasMore: false } }
          }
          if (req.address.kind === 'subagent' && req.address.childSessionId === 'child-b') {
            return {
              ok: true as const,
              value: {
                records: [{
                  event: {
                    seq: 1,
                    type: 'approval/asked',
                    time: 200,
                    data: { id: 'apr-hq-b', toolName: 'request_signoff', reason: 'HQ 子代理审批' },
                  },
                }],
                hasMore: false,
              },
            }
          }
          return { ok: true as const, value: { records: [], hasMore: false } }
        },
        contextSources: emptyContextSources,
        openContext: async () => ({ ok: true as const }),
        openFinal: vi.fn(),
        startupStore,
        loadStartup: async () => {},
        saveStartup: async () => ({ ok: true as const }),
        resetStartup: async () => ({ ok: true as const }),
        SessionProvider: ({ children }: { children?: ReactNode }) => createElement('div', {}, children),
        renderSlot: () => null,
      })))
      for (let i = 0; i < 6; i++) await Promise.resolve()
    })

    const jumpBtn = [...host.querySelectorAll('button')].find(btn => btn.getAttribute('aria-label')?.includes('HQ 子代理审批'))
    expect(jumpBtn).not.toBeUndefined()
    await act(async () => { jumpBtn!.click() })
    expect(openSession).toHaveBeenCalledWith({
      parentSessionId: 'lead-b',
      childSessionId: 'child-b',
      mode: 'continuable',
    })
    await act(async () => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-12-05：BUG-533 & BUG-534 —— ① sessionRename 解构脱靶调用丢 this 导致真实 Session.prototype.rename 抛 TypeError；
  // ② 失效 key catch 清掉 localStorage 却未 setStartedSession(storageKey) 导致重渲染中断新建并退回空白，红；绑定调用并标记 started 后绿。
  it('BUG-533 & BUG-534：工坊绑定 this 调用 session.rename；stale key 失败转建新会话期间重渲染不中断也不清空错误', async () => {
    localStorage.clear()
    localStorage.setItem('dsh-company-hq-cultivation:lead-f:ceo', 'dead-stale-workshop')
    const remoteRenameCalls: string[] = []
    class PrototypeSession {
      readonly remote = {
        rename: async (title: string) => {
          remoteRenameCalls.push(title)
          return { ok: true as const }
        },
      }
      rename(title: string) {
        return this.remote.rename(title)
      }
    }
    let resolveCreate!: (id: SessionId) => void
    const create = vi.fn(() => new Promise<SessionId>((resolve) => { resolveCreate = resolve }))
    const retain = vi.fn((id: SessionId) => {
      if (id === 'dead-stale-workshop') {
        return { id, sessionId: id, ready: Promise.reject(new Error('unknown session')), release: vi.fn() }
      }
      let live = true
      const bound = { session: new PrototypeSession() }
      const releaseSpy = vi.fn(() => { live = false })
      return {
        id,
        sessionId: id,
        ready: Promise.resolve(),
        get binding() {
          if (!live) throw new Error(`Session reference "${id}" is released`)
          return bound
        },
        release: releaseSpy,
      }
    })
    let tick = 100
    const buildState = () => ({
      byId: { 'lead-f': { id: 'lead-f' as SessionId, origin: 'human', cwd: '/ws', updatedAt: tick, retainedBy: { mainView: 1 } } },
      projectionsBySession: { 'lead-f': { values: { agentPreset: 'ceo' } } },
    })
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    hqStore.selectCultivationRole('ceo')
    const startupStore = createStartupStore()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderProps = (): ComponentProps<typeof CompanyHqPage> => (hqPageProps({
      t: makeT(zh),
      useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
      useCultivationRole: (sel: (v: string | null) => unknown) => sel(hqStore.cultivationRole.getSnapshot()),
      selectCultivationRole: (next: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(next) },
      useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
      selectSection: (next: HqSection) => { hqStore.select(next) },
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      useSessions: (sel: (v: ReturnType<typeof buildState>) => unknown) => sel(buildState()),
      sessions: { retain, create },
      cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
      cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
      followEvents: async function* () {},
      readLedger: async () => ({ ok: true as const, text: '' }),
      readCatalog: async () => ({ ok: true as const, text: '' }),
      contextSources: emptyContextSources,
      openContext: async () => ({ ok: true as const }),
      openFinal: vi.fn(),
      startupStore,
      loadStartup: async () => {},
      saveStartup: async () => ({ ok: true as const }),
      resetStartup: async () => ({ ok: true as const }),
      SessionProvider: ({ children }: { children?: ReactNode }) => createElement('div', { 'data-workshop-mount': '' }, children),
      renderSlot: () => null,
    }))

    await act(async () => {
      root.render(createElement(CompanyHqPage, renderProps()))
      for (let i = 0; i < 6; i++) await Promise.resolve()
    })
    // 在 create 尚未返回时触发一次父组件重渲染（验证 stale key catch 清 storage 后未因 hasStoredKey=false 自取消）
    tick = 101
    await act(async () => {
      root.render(createElement(CompanyHqPage, renderProps()))
      resolveCreate('fresh-workshop-f' as SessionId)
      for (let i = 0; i < 6; i++) await Promise.resolve()
    })

    expect(host.querySelector('[data-workshop-mount]')).not.toBeNull()
    expect(remoteRenameCalls[0]).toContain('[培养工坊]')
    expect(localStorage.getItem('dsh-company-hq-cultivation:lead-f:ceo')).toBe('fresh-workshop-f')
    await act(async () => { root.unmount() })
    host.remove()
  })

  it('V6.5 Slice 4：董事长四正交经营空间（Day 0 sample 软提示、跨盘未决计数不串账、底牌与红线活读、规矩库筛选与一键撤回、英文零残中）', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, productType: 'business-software', deliveryMode: 'project-services' },
      options: { ...EMPTY_STARTUP_OPTIONS, productTypes: ['business-software', 'hardware-software'], deliveryModes: ['project-services', 'managed-service'] },
    })
    const openWorkspaceFile = vi.fn()
    const openInlineCoaching = vi.fn()
    const executedCmds: string[] = []

    const activeRecordMd = [
      '---',
      'kind: suggestion',
      'targetRole: cfo',
      'proposerRole: ceo',
      'proposerKind: human',
      'source: chairman',
      'status: adopted',
      'methodSlug: method-cfo-1',
      'createdAt: 2026-12-06T01:00:00Z',
      'decidedAt: 2026-12-06T01:00:00Z',
      'expectation: 报价前先核对现金流',
      '---',
      '核对现金流后再签字。',
    ].join('\n')

    const sampleCompanyMd = [
      '---',
      'company: Northstar Sample Co',
      'productName: Northstar',
      'productType: business-software',
      'timeZone: Asia/Shanghai',
      'sample: true',
      '---',
      '# Company identity',
    ].join('\n')

    const policyLinesMd = [
      '# Policy lines',
      '- **Margin guardrail**: project margin below **34%** requires dual sign-off.',
      '- **Parallel cap**: **6** concurrent projects maximum.',
    ].join('\n')

    const livePending = [
      { kind: 'approval' as const, sessionId: 'lead-a', id: 'a-local', what: 'Local signoff', since: 1 },
      { kind: 'approval' as const, sessionId: 'lead-other', id: 'a-other', what: 'Other workspace signoff', since: 2 },
    ]
    const sessionState = {
      byId: {
        'lead-a': { id: 'lead-a' as SessionId, cwd: '/ws/alpha', blank: false, title: 'Pricing Review', retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 2 } } },
        'lead-other': { id: 'lead-other' as SessionId, cwd: '/ws/beta', blank: false, title: 'Beta Deal', projectionValues: { agentPreset: 'ceo' } },
      },
      projectionsBySession: {
        'lead-a': { values: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 2 } } },
        'lead-other': { values: { agentPreset: 'ceo' } },
      },
    }

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    let policyEof = true
    const listJournalSpy = vi.fn(async () => [])
    const listRecordsSpy = vi.fn(async () => ({ ok: true as const, names: ['r-cfo-1.md'] }))
    const stableReadCompanyDoc = async () => ({ ok: true as const, text: sampleCompanyMd, eof: true })
    const stableReadPolicyLines = async () => ({ ok: true as const, text: policyLinesMd, eof: policyEof })
    const renderWith = async (dict: Record<CompanyKey, string>, section: HqSection) => {
      hqStore.select(section)
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(dict),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel(livePending),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          openWorkspaceFile,
          openInlineCoaching,
          useSessions: (sel: (v: typeof sessionState) => unknown) => sel(sessionState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: {
            listJournal: listJournalSpy,
            readHead: async () => null,
            readJournalMore: async () => null,
            listRecords: listRecordsSpy,
            readRecordHead: async () => activeRecordMd,
            readRecord: async () => ({ ok: true as const, text: activeRecordMd, eof: true }),
          },
          cultivationActions: () => ({
            run: async (line: string) => {
              executedCmds.push(line)
              return { ok: true as const, text: 'ok' }
            },
          }),
          followEvents: async function* () {},
          readLedger: async () => ({ ok: true as const, text: '', eof: true }),
          readCatalog: async () => ({ ok: true as const, text: '', eof: true }),
          readCompanyDoc: stableReadCompanyDoc,
          readPolicyLines: stableReadPolicyLines,
          contextSources: emptyContextSources,
          openContext: async () => ({ ok: true as const }),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: async () => {},
          saveStartup: async () => ({ ok: true as const }),
          resetStartup: async () => ({ ok: true as const }),
          SessionProvider: ({ children }: { children?: ReactNode }) => createElement('div', null, children),
          renderSlot: () => null,
        })))
        for (let i = 0; i < 6; i++) await Promise.resolve()
      })
    }

    // 1) Briefing: workspace focus, cross-workspace subtle counter (BUG-563: beta item NOT mixed into pending list!), Day 0 sample
    // banner, LIVE active rule count (with ZERO journal RPCs!), and 1-click Enact Rule
    await renderWith(zh, 'overview')
    expect(host.querySelector('[data-hq-workspace-focus]')?.textContent).toContain('alpha')
    expect(host.querySelector('[data-hq-cross-ws-notice]')?.textContent).toContain('1')
    expect(host.querySelector('[data-hq-pending]')?.textContent).toContain('Local signoff')
    expect(host.querySelector('[data-hq-pending]')?.textContent).not.toContain('Other workspace signoff')
    expect(host.querySelector('[data-hq-day0-banner]')).not.toBeNull()
    expect(listJournalSpy).not.toHaveBeenCalled()

    // 2026-12-09：班子卡墙已搬到「高管班子」页（hq-tabs-promise-vs-content）；生效规矩计数与一键立规矩在该页断言。
    // 计数来自 records 汇总，不因 6 张卡多打 journal RPC（该页工坊自身读 journal 另计，故不再断 strict zero）。
    await renderWith(zh, 'cultivation')
    expect(host.querySelector('[data-hq-exec-card="cfo"]')?.textContent).toContain('1 条生效规矩')
    // 规矩计数来自 records 汇总：两条 listRecords（页面摘要扫描 + 该页工坊自身），不随 6 张卡线性增长。
    expect(listRecordsSpy.mock.calls.length).toBeLessThanOrEqual(2)

    const enactBtn = host.querySelector('[data-hq-enact-role="cfo"]') as HTMLButtonElement
    await act(async () => { enactBtn.click() })
    expect(openInlineCoaching).toHaveBeenCalledWith({ sessionId: 'lead-a', defaultRole: 'cfo' })

    // 2) Charter & Rules: live company.md, live policy-lines.md (plus eof:false truncation notice), localized StrategyPanel, inline
    // verify with --role + evidence, and 1-click revoke
    policyEof = false
    await renderWith(zh, 'strategy')
    expect(host.querySelector('[data-hq-charter-card]')?.textContent).toContain('Northstar Sample Co')
    expect(host.querySelector('[data-hq-charter-card]')?.textContent).toContain(zh['strategy.option.businessSoftware'])
    expect(host.querySelector('[data-hq-policy-lines-card]')?.textContent).toContain('Margin guardrail')
    expect(host.querySelector('[data-hq-policy-lines-card]')?.textContent).toContain('34%')
    expect(host.querySelector('[data-hq-policy-truncated]')).not.toBeNull()
    expect(host.querySelector('[data-hq-rules-library]')?.textContent).toContain('报价前先核对现金流')

    const openFileBtn = host.querySelector('[data-hq-open-policy-file]') as HTMLButtonElement
    await act(async () => { openFileBtn.click() })
    expect(openWorkspaceFile).toHaveBeenCalledWith('lead-a', '.dsh-company/kb/policy-lines.md')

    // Inline verification flow: clicking verify opens 1-line evidence input and submits /cultivation verify --role=cfo <id> pass ::
    // <evidence>
    const verifyBtn = host.querySelector('[data-hq-rule-verify="r-cfo-1"]') as HTMLButtonElement
    await act(async () => { verifyBtn.click() })
    const verifyInput = host.querySelector('[data-hq-rule-verify-input]') as HTMLInputElement
    expect(verifyInput).not.toBeNull()
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(verifyInput, '本轮方案已自动核对现金流')
      verifyInput.dispatchEvent(new Event('input', { bubbles: true }))
    })
    const verifyConfirmBtn = host.querySelector('[data-hq-rule-verify-confirm]') as HTMLButtonElement
    await act(async () => { verifyConfirmBtn.click(); await Promise.resolve(); await Promise.resolve() })
    expect(executedCmds).toContain('/cultivation verify --role=cfo r-cfo-1 pass :: 本轮方案已自动核对现金流')

    const revokeBtn = host.querySelector('[data-hq-rule-revoke="method-cfo-1"]') as HTMLButtonElement
    await act(async () => { revokeBtn.click(); await Promise.resolve(); await Promise.resolve() })
    expect(executedCmds).toContain('/cultivation revoke --role=cfo method-cfo-1')

    // 3) English locale: zero Chinese residue on Charter & Briefing (dynamic user record text excluded)
    await renderWith(en, 'overview')
    expect(host.querySelector('[data-hq-day0-banner]')?.textContent).not.toMatch(/[\u4e00-\u9fff]/)
    expect(host.querySelector('[data-hq-cross-ws-notice]')?.textContent).not.toMatch(/[\u4e00-\u9fff]/)

    await act(async () => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-12-07：BUG-594 —— 从会话工具栏点击 StrategyButton 打开 HQ 时未把 [data-hq-strategy-section] 滚入视口 ⇒ 策略面板被压在底牌与红线卡片之下首屏不可见；本用例红；
  // 补齐 focusTarget 锚点滚动后绿。
  // 负例留证 2026-12-07：BUG-595 —— HqCultivationWorkshop 只读横幅点「新开高管会话」未透传 primaryWorkspaceId ⇒ 多工作区下在错误工作区建会；本用例红；透传 primaryWorkspaceId 后绿。
  it('BUG-594 & BUG-595：策略入口打开 HQ 自动滚到 [data-hq-strategy-section]，培养工坊新开高管会话透传 primaryWorkspaceId', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore()
    const startRoleSession = vi.fn()
    const scrollIntoView = vi.fn()
    const sessionsState = {
      byId: {
        'lead-ws2': {
          id: 'lead-ws2' as SessionId,
          origin: 'human',
          cwd: '/ws/beta',
          updatedAt: 500,
          title: 'Beta Launch',
          retainedBy: { mainView: 1 },
          projectionValues: { agentPreset: 'ceo' },
        },
      },
      projectionsBySession: {
        'lead-ws2': { values: { agentPreset: 'ceo' } },
      },
    }
    const useWorkspaces = <S>(sel: (s: {
      readonly archivedSessionIds: readonly SessionId[]
      readonly items: readonly { readonly workspaceId: string; readonly sessionIds: readonly string[] }[]
    }) => S): S => sel({
      archivedSessionIds: [],
      items: [{ workspaceId: 'ws-beta', sessionIds: ['lead-ws2'] }],
    })

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)

    const renderSection = async (sec: HqSection, cultRole: 'cfo' | null = null) => {
      hqStore.select(sec)
      hqStore.selectCultivationRole(cultRole)
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: <S>(sel: (v: 'cfo' | null) => S) => sel(hqStore.cultivationRole.getSnapshot() as 'cfo' | null),
          useHqFocus: sel => sel(hqStore.focusTarget.getSnapshot()),
          clearHqFocus: () => { hqStore.clearFocus() },
          useWorkspaces,
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          selectCultivationRole: (r: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(r) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          startRoleSession,
          useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
          cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
          followEvents: async function* () {},
          readLedger: async () => ({ ok: true as const, text: '' }),
          readCatalog: async () => ({ ok: true as const, text: '' }),
          contextSources: emptyContextSources,
          openContext: async () => ({ ok: true as const }),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: async () => {},
          saveStartup: async () => ({ ok: true as const }),
          resetStartup: async () => ({ ok: true as const }),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
    }

    // BUG-594: requesting focus on 'strategy-panel' scrolls [data-hq-strategy-section] into view
    await renderSection('strategy')
    const strategySec = host.querySelector('[data-hq-strategy-section]') as HTMLElement | null
    expect(strategySec).not.toBeNull()
    strategySec!.scrollIntoView = scrollIntoView
    hqStore.requestFocus?.('strategy-panel')
    await renderSection('strategy')
    expect(scrollIntoView).toHaveBeenCalledTimes(1)

    // 培养卡 S2：卡墙「以此角色开会」按钮接原 BUG-595 判据——透传 primaryWorkspaceId（'ws-beta'）
    // 旧「只读横幅内的开启 CFO 会话」已随座位机制退场；开会入口回到卡上（对齐「以此角色开会」既有语义）。
    await renderSection('cultivation', null)
    const startBtn = host.querySelector('[data-hq-start-role="cfo"]') as HTMLButtonElement | undefined
    expect(startBtn).toBeDefined()
    await act(async () => { startBtn!.click() })
    expect(startRoleSession).toHaveBeenCalledWith('cfo', 'ws-beta')

    await act(async () => { root.unmount() })
    host.remove()
  })

  it('S2 下钻专页：角色 = null ⇒ 卡墙（每卡「培养」+ 待批数）且无药丸；选中角色 ⇒ 专页标题 + 返回、无卡墙；深链直落专页', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore()
    const startRoleSession = vi.fn()
    const sessionsState = {
      byId: {
        'lead-2': { id: 'lead-2' as SessionId, origin: 'human', cwd: '/tmp/ws', updatedAt: 100, displayTitle: 'CEO Main', retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } },
      },
    }
    const recordsText: Record<string, string> = {
      'cmo-open.md': ['---', 'schema: 2', 'kind: correction', 'targetRole: cmo', 'proposerRole: cmo', 'proposerKind: human', 'expectation: MRD 前先做竞品对比', 'status: open', '---', '正文'].join('\n'),
      'cmo-rule.md': ['---', 'schema: 2', 'kind: suggestion', 'targetRole: cmo', 'proposerRole: ceo', 'proposerKind: human', 'expectation: 数据标注来源', 'status: adopted', 'methodSlug: cite-sources', '---', '正文'].join('\n'),
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderBench = async (role: 'cmo' | null) => {
      hqStore.select('cultivation')
      hqStore.selectCultivationRole(role)
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: <S>(sel: (v: 'cmo' | null) => S) => sel(hqStore.cultivationRole.getSnapshot() as 'cmo' | null),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          selectCultivationRole: (r: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(r) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          startRoleSession,
          useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
          sessions: { retain: vi.fn((id: SessionId) => ({ id, ready: Promise.resolve({}), release: vi.fn() })), create: vi.fn(async () => 'cult-x' as SessionId) },
          cultivationFiles: {
            listJournal: vi.fn(async () => []),
            readHead: vi.fn(async () => null),
            listRecords: vi.fn(async () => ({ ok: true as const, names: Object.keys(recordsText) })),
            readRecordHead: vi.fn(async (_sid: SessionId, path: string) => recordsText[path.split('/').at(-1) ?? ''] ?? null),
            readRecord: vi.fn(async (_sid: SessionId, path: string) => {
              const text = recordsText[path.split('/').at(-1) ?? '']
              return text === undefined ? { ok: false as const, reason: 'unavailable' as const } : { ok: true as const, text, eof: true }
            }),
          },
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
        await new Promise((resolve) => { setTimeout(resolve, 10) })
      })
    }

    // 角色为 null：卡墙在场（6 卡），每卡有「培养」；无药丸组
    await renderBench(null)
    expect(host.querySelectorAll('[data-hq-exec-card]')).toHaveLength(6)
    expect(host.querySelector('[data-hq-cultivate="cmo"]')).not.toBeNull()
    expect(host.querySelectorAll('[data-hq-cultivation-role]')).toHaveLength(0)
    // 卡上显示待批数（CMO 有 1 条 open）
    const cmoCard = host.querySelector('[data-hq-exec-card="cmo"]')
    expect(cmoCard?.textContent).toContain(zh['hq.execPendingSuggestions'].replace('{count}', '1'))

    // 点 CMO 的「培养」⇒ selectCultivationRole('cmo')；随后专页渲染：标题 + 返回，卡墙与药丸退场
    const cultivateBtn = host.querySelector('[data-hq-cultivate="cmo"]') as HTMLButtonElement
    await act(async () => { cultivateBtn.click() })
    await renderBench('cmo')
    expect(host.querySelector('[data-hq-cultivation-detail]')).not.toBeNull()
    expect(host.textContent).toContain(zh['hq.cultivateHeading'].replace('{role}', 'CMO · 首席营销官'))
    expect(host.querySelector('[data-hq-cultivation-back]')).not.toBeNull()
    expect(host.querySelector('[data-hq-executives]')).toBeNull()
    expect(host.querySelectorAll('[data-hq-cultivation-role]')).toHaveLength(0)
    await act(async () => {
      (host.querySelector('[data-hq-cultivation-back]') as HTMLButtonElement).click()
    })
    await renderBench(null)
    expect(host.querySelector('[data-hq-executives]')).not.toBeNull()

    act(() => { root.unmount() })
    host.remove()
  })

  it('S4 规矩库同源：底牌页规矩库撤回后，高管班子卡墙的规矩计数同源更新（同一 records 读模型，CULTIVATION_CHANGED_EVENT 唤醒）', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore()
    const activeRecordMd = ['---', 'schema: 2', 'kind: suggestion', 'targetRole: cmo', 'proposerRole: ceo', 'proposerKind: human', 'expectation: 市场数据必须标注来源与日期', 'status: adopted', 'methodSlug: cite-sources', '---', '正文'].join('\n')
    let revoked = false
    const listRecordsSpy = vi.fn(async () => ({ ok: true as const, names: revoked ? [] : ['cmo-rule.md'] }))
    const readRecordHeadSpy = vi.fn(async () => (revoked ? null : activeRecordMd))
    const executedCmds: string[] = []
    const sessionsState = {
      byId: {
        'lead-3': { id: 'lead-3' as SessionId, origin: 'human', cwd: '/tmp/ws', updatedAt: 100, displayTitle: 'CEO Main', retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } },
      },
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderAt = async (section: HqSection) => {
      hqStore.select(section)
      hqStore.selectCultivationRole(null)
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
          sessions: { retain: vi.fn((id: SessionId) => ({ id, ready: Promise.resolve({}), release: vi.fn() })), create: vi.fn(async () => 'cult-y' as SessionId) },
          cultivationFiles: {
            listJournal: vi.fn(async () => []),
            readHead: vi.fn(async () => null),
            listRecords: listRecordsSpy,
            readRecordHead: readRecordHeadSpy,
            readRecord: vi.fn(async () => ({ ok: true as const, text: activeRecordMd, eof: true })),
          },
          // 与生产 makeCultivationActions 同形：成功后广播 CULTIVATION_CHANGED_EVENT（cultivation-actions.ts L349）
          cultivationActions: () => ({
            run: vi.fn(async (line: string) => {
              executedCmds.push(line)
              if (line.startsWith('/cultivation revoke')) revoked = true
              window.dispatchEvent(new Event(CULTIVATION_CHANGED_EVENT))
              return { ok: true as const, text: '已撤回' }
            }),
          }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
        await new Promise((resolve) => { setTimeout(resolve, 10) })
      })
    }

    // 卡墙：CMO 卡显示「1 条规矩」
    await renderAt('cultivation')
    expect(host.querySelector('[data-hq-exec-card="cmo"]')?.textContent).toContain(zh['hq.execActiveRules'].replace('{count}', '1'))

    // 底牌页规矩库撤回（真入口）⇒ 命令 + 事件广播
    await renderAt('strategy')
    const revokeBtn = host.querySelector('[data-hq-rule-revoke="cite-sources"]') as HTMLButtonElement
    expect(revokeBtn).not.toBeNull()
    await act(async () => { revokeBtn.click(); await Promise.resolve(); await Promise.resolve() })
    expect(executedCmds).toContain('/cultivation revoke --role=cmo cite-sources')

    // 回卡墙：CMO 卡计数消失（同一 records 读模型，撤回互通）
    await renderAt('cultivation')
    expect(host.querySelector('[data-hq-exec-card="cmo"]')?.textContent).not.toContain(zh['hq.execActiveRules'].replace('{count}', '1'))

    act(() => { root.unmount() })
    host.remove()
  })

  it('S4b 规矩库 enact 回退与 verify 键盘分支：无浮层仓时「一句话立规矩」落到专页；Escape/Enter 驱动验证输入', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore()
    const selectCultivationRole = vi.fn((next: Parameters<typeof hqStore.selectCultivationRole>[0]) => {
      hqStore.selectCultivationRole(next)
    })
    const activeRecordMd = ['---', 'schema: 2', 'kind: suggestion', 'targetRole: cmo', 'proposerRole: ceo', 'proposerKind: human', 'expectation: 市场数据必须标注来源与日期', 'status: adopted', 'methodSlug: cite-sources', '---', '正文'].join('\n')
    const executedCmds: string[] = []
    const sessionsState = {
      byId: {
        'lead-9': { id: 'lead-9' as SessionId, origin: 'human', cwd: '/tmp/ws', updatedAt: 100, displayTitle: 'CEO Main', retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } },
      },
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderAt = async (section: HqSection) => {
      hqStore.select(section)
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: <S>(sel: (v: string | null) => S) => sel(hqStore.cultivationRole.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          selectCultivationRole,
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
          sessions: { retain: vi.fn((id: SessionId) => ({ id, ready: Promise.resolve({}), release: vi.fn() })), create: vi.fn(async () => 'cult-9' as SessionId) },
          cultivationFiles: {
            listJournal: vi.fn(async () => []),
            readHead: vi.fn(async () => null),
            listRecords: vi.fn(async () => ({ ok: true as const, names: ['cmo-rule.md'] })),
            readRecordHead: vi.fn(async () => activeRecordMd),
            readRecord: vi.fn(async () => ({ ok: true as const, text: activeRecordMd, eof: true })),
          },
          cultivationActions: () => ({ run: vi.fn(async (line: string) => { executedCmds.push(line); return { ok: true as const, text: 'ok' } }) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
        await new Promise((resolve) => { setTimeout(resolve, 10) })
      })
    }

    // 底牌页「一句话立规矩」：无浮层仓 ⇒ 回退落专页（selectCultivationRole('ceo') + select('cultivation')）
    await renderAt('strategy')
    const enactBtn = host.querySelector('[data-hq-rules-new]') as HTMLButtonElement
    expect(enactBtn).not.toBeNull()
    await act(async () => { enactBtn.click() })
    expect(selectCultivationRole).toHaveBeenCalledWith('ceo')
    expect(hqStore.store.getSnapshot()).toBe('cultivation')

    // 验证输入键盘分支：Escape 取消、Enter 提交
    await renderAt('strategy')
    const verifyBtn = host.querySelector('[data-hq-rule-verify="cmo-rule"]') as HTMLButtonElement
    expect(verifyBtn).not.toBeNull()
    await act(async () => { verifyBtn.click() })
    const verifyInput = host.querySelector('[data-hq-rule-verify-input]') as HTMLInputElement
    expect(verifyInput).not.toBeNull()
    await act(async () => {
      verifyInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    })
    expect(host.querySelector('[data-hq-rule-verify-input]')).toBeNull()
    await act(async () => { verifyBtn.click() })
    const verifyInput2 = host.querySelector('[data-hq-rule-verify-input]') as HTMLInputElement
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(verifyInput2, '本轮方案已核对')
      verifyInput2.dispatchEvent(new Event('input', { bubbles: true }))
      verifyInput2.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
      await Promise.resolve(); await Promise.resolve()
    })
    expect(executedCmds).toContain('/cultivation verify --role=cmo cmo-rule pass :: 本轮方案已核对')

    act(() => { root.unmount() })
    host.remove()
  })

  // 负例留证 2026-12-07：BUG-600 —— roleStatusMap 未优先解析子代理名册角色且漏按父链 cwd 隔离时，CMO/CEO/CFO 状态断言红；
  // 负例留证 2026-12-07：BUG-601 —— CompanyHqPage 传原始 archivedSet 给 HqCultivationWorkshop 时自动重连已归档父会话子会话红；改传 expandedArchivedSet 后绿。
  // 负例留证 2026-12-07：BUG-607 —— .wk-hq-header 缺失 data-window-drag 属性时本用例红；补齐 data-window-drag="" 后绿。
  it('BUG-600 & BUG-601 & BUG-607：HQ roleStatusMap 识别子代理真实角色并按工作区隔离运行态，工坊使用 expandedArchivedSet，且顶栏带 data-window-drag', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore()
    const retain = vi.fn(() => ({
      id: 'archived-child-cult' as SessionId,
      ready: Promise.resolve({}),
      release: vi.fn(),
    }))
    const sessionsState = {
      current: 'lead-ws-a' as SessionId,
      byId: {
        'lead-ws-a': {
          id: 'lead-ws-a' as SessionId,
          origin: 'human',
          cwd: '/tmp/ws-a',
          updatedAt: 200,
          running: false,
          displayTitle: 'WS-A 动议',
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [{ id: 'sub-cmo-a', name: 'cmo', mode: 'continuable' }],
          },
        },
        'sub-cmo-a': {
          id: 'sub-cmo-a' as SessionId,
          origin: 'subagent',
          parentId: 'lead-ws-a',
          running: true,
          displayTitle: 'CMO 子会话',
          projectionValues: { agentPreset: 'ceo' },
        },
        'lead-ws-b': {
          id: 'lead-ws-b' as SessionId,
          origin: 'human',
          cwd: '/tmp/ws-b',
          updatedAt: 190,
          running: false,
          displayTitle: 'WS-B 动议',
          projectionValues: {
            agentPreset: 'ceo',
            subagentCatalog: [{ id: 'sub-cfo-b', name: 'cfo', mode: 'continuable' }],
          },
        },
        'sub-cfo-b': {
          id: 'sub-cfo-b' as SessionId,
          origin: 'subagent',
          parentId: 'lead-ws-b',
          running: true,
          displayTitle: 'WS-B CFO 子会话',
          projectionValues: { agentPreset: 'cfo' },
        },
        'archived-parent': {
          id: 'archived-parent' as SessionId,
          origin: 'human',
          cwd: '/tmp/ws-a',
          updatedAt: 50,
          running: false,
          projectionValues: { agentPreset: 'ceo' },
        },
        'archived-child-cult': {
          id: 'archived-child-cult' as SessionId,
          origin: 'subagent',
          parentId: 'archived-parent',
          cwd: '/tmp/ws-a',
          updatedAt: 51,
          running: false,
          projectionValues: { agentPreset: 'cfo' },
        },
      },
      projectionsBySession: {
        'lead-ws-a': { values: { agentPreset: 'ceo', subagentCatalog: [{ id: 'sub-cmo-a', name: 'cmo', mode: 'continuable' }] } },
        'sub-cmo-a': { values: { agentPreset: 'ceo' } },
      },
    }
    const useWorkspaces = <S>(sel: (v: {
      archivedSessionIds: readonly string[]
      workspaces: readonly { id: string; path: string; title: string; sessionIds: readonly string[] }[]
    }) => S) => sel({
      archivedSessionIds: ['archived-parent'],
      workspaces: [
        { id: 'ws-a', path: '/tmp/ws-a', title: 'ws-a', sessionIds: ['lead-ws-a'] },
        { id: 'ws-b', path: '/tmp/ws-b', title: 'ws-b', sessionIds: ['lead-ws-b'] },
      ],
    })

    // 预置工坊缓存指向已归档父会话下的子会话 archived-child-cult，验证 expandedArchivedSet 阻止自动重连
    window.sessionStorage.setItem('dsh-company-hq-cultivation:lead-ws-a:ceo:cfo', 'archived-child-cult')

    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderSec = async (sec: HqSection, cultRole: 'cfo' | null = null) => {
      hqStore.select(sec)
      hqStore.selectCultivationRole(cultRole)
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: <S>(sel: (v: 'cfo' | null) => S) => sel(hqStore.cultivationRole.getSnapshot() as 'cfo' | null),
          useWorkspaces,
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          selectCultivationRole: (r: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(r) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          startRoleSession: vi.fn(),
          useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
          sessions: { retain, create: vi.fn() },
          cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
          cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
          followEvents: async function* () {},
          readLedger: async () => ({ ok: true as const, text: '' }),
          readCatalog: async () => ({ ok: true as const, text: '' }),
          contextSources: emptyContextSources,
          openContext: async () => ({ ok: true as const }),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: async () => {},
          saveStartup: async () => ({ ok: true as const }),
          resetStartup: async () => ({ ok: true as const }),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
    }

    try {
      await renderSec('overview')
      // BUG-607：DSH 0.2.2 macOS Desktop 要求占领顶部标题栏的 HQ 顶栏声明 data-window-drag。
      const hqHeader = host.querySelector(`.${companyHqCss['wk-hq-header']}`)
      expect(hqHeader?.hasAttribute('data-window-drag')).toBe(true)

      // 2026-12-09：班子卡墙已搬到「高管班子」页，名册断言在该页渲染后检查（见 hq-tabs-promise-vs-content）。
      await renderSec('cultivation')
      const cmoRow = host.querySelector('[data-hq-exec-card="cmo"]')
      const ceoRow = host.querySelector('[data-hq-exec-card="ceo"]')
      const cfoRow = host.querySelector('[data-hq-exec-card="cfo"]')
      // BUG-600：sub-cmo-a 继承 ceo 预设但名册为 cmo ⇒ CMO 必须为执行中，CEO 不得误标执行中；ws-b 的 sub-cfo-b（cwd=undefined）不得串台到 ws-a 的 CFO
      expect(cmoRow?.textContent).toContain('执行中')
      expect(ceoRow?.textContent).not.toContain('执行中')
      expect(cfoRow?.textContent).not.toContain('执行中')

      // BUG-601：工坊收到 expandedArchivedSet ⇒ 不会自动 retain 已归档父会话下的子会话 archived-child-cult
      await renderSec('cultivation', 'cfo')
      expect(retain).not.toHaveBeenCalledWith('archived-child-cult', expect.anything())
    } finally {
      window.sessionStorage.removeItem('dsh-company-hq-cultivation:lead-ws-a:ceo:cfo')
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-07：BUG-619 —— HqCultivationWorkshop 在 <SessionProvider> 仍挂载期间同步 reference.release() 抛 is released、
  // 忽略 DSH 0.2.2 openState==='error' 卡死伪 ready、open() 前预写 localStorage 在途中取消后泄漏脏键与未命名会话 ⇒ 三场景红；作用域门控+延迟释放+openState自愈+成功后写缓存后绿。
  // BUG-619
  it('BUG-619：按 DSH 0.2.2 SessionReference 契约避免 release 抛错、自愈 openState=error 并防取消写脏缓存', async () => {
    localStorage.clear()
    const listeners = new Map<string, Set<() => void>>()
    const mkStrictRef = (id: SessionId, opts: {
      openState?: 'open' | 'error'
      delayReady?: boolean
      onRename?: (title: string) => void
    } = {}) => {
      let live = true
      let resolveReady!: () => void
      let rejectReady!: (err: Error) => void
      const ready = opts.delayReady === true
        ? new Promise<void>((res, rej) => { resolveReady = res; rejectReady = rej })
        : Promise.resolve()
      const subs = listeners.get(id) ?? new Set<() => void>()
      listeners.set(id, subs)
      const sessionObj = {
        getSnapshot: () => ({ openState: opts.openState ?? 'open', openError: opts.openState === 'error' ? { message: 'corrupt' } : null }),
        rename: async (title: string) => { opts.onRename?.(title) },
      }
      const refObj = {
        id,
        sessionId: id,
        ready,
        get binding() {
          if (!live) throw new Error(`Session reference "${id}" is released`)
          return ({ session: sessionObj } as object) as ReturnType<HqPageProps['sessions']['retain']>['binding']
        },
        release: () => {
          if (!live) return
          live = false
          for (const fn of Array.from(subs)) fn()
          rejectReady?.(new Error(`Session reference "${id}" is released`))
        },
        [Symbol.dispose]: () => { refObj.release() },
        resolve: () =>{  resolveReady?.() },
        isLive: () => live,
        subscribe: (fn: () => void) => { subs.add(fn); return () => { subs.delete(fn) } },
      }
      return refObj
    }

    const strictControls = new Map<string, ReturnType<typeof mkStrictRef>>()
    const StrictSessionProvider: HqPageProps['SessionProvider'] = ({ session, children }) => {
      if (session !== undefined) {
        void session.binding // Read binding on render; throws if released while mounted!
      }
      const ctrl = session === undefined ? undefined : strictControls.get(String(session.sessionId))
      useEffect(() => ctrl?.subscribe(() => {
        if (session !== undefined) void session.binding // Read binding synchronously if notified before unmount!
      }), [ctrl, session])
      return createElement('div', { 'data-strict-session-provider': session === undefined ? '' : String(session.sessionId) }, children)
    }

    // Scenario 1 & 2: stored broken session has openState='error' -> heals to fresh session; then switching mainSessionId releases
    // cleanly without throwing
    localStorage.setItem('dsh-company-hq-cultivation:lead-a:ceo', 'broken-cult-1')
    const brokenRef = mkStrictRef('broken-cult-1' as SessionId, { openState: 'error' })
    const healedRef = mkStrictRef('healed-cult-1' as SessionId, { openState: 'open' })
    const refB = mkStrictRef('cult-b-1' as SessionId, { openState: 'open' })
    strictControls.set('broken-cult-1', brokenRef)
    strictControls.set('healed-cult-1', healedRef)
    strictControls.set('cult-b-1', refB)
    const createCalls: string[] = []
    const retain = vi.fn((id: SessionId) => {
      if (id === 'broken-cult-1') return brokenRef
      if (id === 'healed-cult-1') return healedRef
      return refB
    })
    const create = vi.fn(async () => {
      createCalls.push('healed-cult-1')
      return 'healed-cult-1' as SessionId
    })

    const sessionsState = {
      byId: {
        'lead-a': { id: 'lead-a' as SessionId, origin: 'human', cwd: '/tmp/ws-a', updatedAt: 100, retainedBy: { mainView: 1 } },
        'lead-b': { id: 'lead-b' as SessionId, origin: 'human', cwd: '/tmp/ws-b', updatedAt: 90 },
      },
      projectionsBySession: {
        'lead-a': { values: { agentPreset: 'ceo' } },
        'lead-b': { values: { agentPreset: 'ceo' } },
      },
    }
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    const startupStore = createStartupStore()
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderWithSessions = async () => {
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
          useSessions: (sel: (v: typeof sessionsState) => unknown) => sel(sessionsState),
          sessions: { retain, create },
          cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
          cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
          followEvents: async function* () {},
          readLedger: async () => ({ ok: true as const, text: '' }),
          readCatalog: async () => ({ ok: true as const, text: '' }),
          contextSources: emptyContextSources,
          openContext: async () => ({ ok: true as const }),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: async () => {},
          saveStartup: async () => ({ ok: true as const }),
          resetStartup: async () => ({ ok: true as const }),
          SessionProvider: StrictSessionProvider,
          renderSlot: () => createElement('div', { 'data-workshop-rendered': '1' }),
        })))
        for (let i = 0; i < 6; i += 1) await Promise.resolve()
      })
    }

    hqStore.selectCultivationRole('ceo')
    await renderWithSessions()
    expect(createCalls).toEqual(['healed-cult-1'])
    expect(localStorage.getItem('dsh-company-hq-cultivation:lead-a:ceo')).toBe('healed-cult-1')
    expect(host.querySelector('[data-strict-session-provider="healed-cult-1"]')).not.toBeNull()

    // Switch active mainView session -> MUST NOT throw "Session reference is released" while unmounting StrictSessionProvider
    sessionsState.byId['lead-a'] = { id: 'lead-a' as SessionId, origin: 'human', cwd: '/tmp/ws-a', updatedAt: 100 } as typeof sessionsState.byId['lead-a']
    sessionsState.byId['lead-b'] = { id: 'lead-b' as SessionId, origin: 'human', cwd: '/tmp/ws-b', updatedAt: 200, retainedBy: { mainView: 1 } } as typeof sessionsState.byId['lead-b']
    await renderWithSessions()
    expect(healedRef.isLive()).toBe(false)

    // Scenario 3: cancelling while new created session's reference.ready is still pending MUST NOT leak into localStorage
    await act(async () => { root.unmount() })
    localStorage.clear()
    const renamedAbort: string[] = []
    const delayedRef = mkStrictRef('abort-cult-1' as SessionId, {
      openState: 'open',
      delayReady: true,
      onRename: (title) => { renamedAbort.push(title) },
    })
    const host3 = document.createElement('div')
    document.body.append(host3)
    const root3 = createRoot(host3)
    const abortSessionsState = {
      byId: { 'lead-c': { id: 'lead-c' as SessionId, origin: 'human', cwd: '/tmp/ws-c', updatedAt: 100, retainedBy: { mainView: 1 } } },
      projectionsBySession: { 'lead-c': { values: { agentPreset: 'ceo' } } },
    }
    const hqStore3 = createHqSectionStore()
    hqStore3.select('cultivation')
    await act(async () => {
      root3.render(createElement(CompanyHqPage, hqPageProps({
        t: makeT(zh),
        useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore3.store.getSnapshot()),
        useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
        selectSection: (next: HqSection) => { hqStore3.select(next) },
        returnToChat: vi.fn(),
        openSession: vi.fn(),
        useSessions: (sel: (v: typeof abortSessionsState) => unknown) => sel(abortSessionsState),
        sessions: {
          retain: vi.fn(() => delayedRef),
          create: vi.fn(async () => 'abort-cult-1' as SessionId),
        },
        cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
        cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
        followEvents: async function* () {},
        readLedger: async () => ({ ok: true as const, text: '' }),
        readCatalog: async () => ({ ok: true as const, text: '' }),
        contextSources: emptyContextSources,
        openContext: async () => ({ ok: true as const }),
        openFinal: vi.fn(),
        startupStore: createStartupStore(),
        loadStartup: async () => {},
        saveStartup: async () => ({ ok: true as const }),
        resetStartup: async () => ({ ok: true as const }),
        SessionProvider: StrictSessionProvider,
        renderSlot: () => createElement('div', { 'data-workshop-rendered': '1' }),
      })))
    })
    const startBtn = [...host3.querySelectorAll('button')].find(btn => btn.textContent?.includes('启动培养对话'))
    await act(async () => {
      startBtn?.click()
      await Promise.resolve()
      await Promise.resolve()
    })
    await act(async () => { root3.unmount() })
    expect(localStorage.getItem('dsh-company-hq-cultivation:lead-c:ceo')).toBeNull()
    host.remove()
    host3.remove()
  })

  // 负例留证 2026-12-07：BUG-622 —— CompanyHqPage 仅按 origin!=='subagent' 过滤后取活跃 mainView ⇒ 主视图停在工作区 B 的 subagent 上时回落更近更新的工作区 A
  // 并加载错公司文档红；沿 parentId 归到根会话 lead-b 后绿。BUG-622
  it('BUG-622：主视图为子代理会话时 HQ 锚定其根会话所在工作区 B 而非错切较新的工作区 A', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore()
    const sessionsState = {
      byId: {
        'lead-a': { id: 'lead-a' as SessionId, origin: 'human', cwd: '/tmp/ws-a', updatedAt: 999 },
        'lead-b': { id: 'lead-b' as SessionId, origin: 'human', cwd: '/tmp/ws-b', updatedAt: 10 },
        'sub-b': { id: 'sub-b' as SessionId, origin: 'subagent', parentId: 'lead-b', updatedAt: 50, retainedBy: { mainView: 1 } },
      },
      projectionsBySession: {
        'lead-a': { values: { agentPreset: 'ceo' } },
        'lead-b': { values: { agentPreset: 'ceo' } },
        'sub-b': { values: { agentPreset: 'vp-eng' } },
      },
    }
    const readCompanyDoc = vi.fn(async (id: SessionId) => ({ ok: true as const, text: `doc:${String(id)}`, eof: true }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: (sel: (v: typeof sessionsState) => unknown) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
          cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
          followEvents: async function* () {},
          readLedger: async () => ({ ok: true as const, text: '' }),
          readCatalog: async () => ({ ok: true as const, text: '' }),
          readCompanyDoc,
          contextSources: emptyContextSources,
          openContext: async () => ({ ok: true as const }),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: async () => {},
          saveStartup: async () => ({ ok: true as const }),
          resetStartup: async () => ({ ok: true as const }),
          SessionProvider: passthroughSessionProvider,
          renderSlot: () => null,
        })))
        await Promise.resolve()
      })
      expect(readCompanyDoc).toHaveBeenCalledWith('lead-b', expect.any(AbortSignal))
      expect(readCompanyDoc).not.toHaveBeenCalledWith('lead-a', expect.any(AbortSignal))
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-07：BUG-628 —— CompanyHqPage 混用 policyRes.eof===false 与 parsedPolicy.truncated ⇒ 仅 26 条红线（<40 行 eof=true）
  // 却误报「前 500 行被截断」红；拆分文件行数截断与条目上限提示后绿。BUG-628
  it('BUG-628：policy-lines 超 24 条但 eof=true 时只报条目上限，绝不误报前 500 行截断', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('strategy')
    const startupStore = createStartupStore()
    const sessionsState = {
      byId: { 'lead-a': { id: 'lead-a' as SessionId, origin: 'human', cwd: '/tmp/ws-policy', updatedAt: 100, retainedBy: { mainView: 1 } } },
      projectionsBySession: { 'lead-a': { values: { agentPreset: 'ceo' } } },
    }
    const linesText = Array.from({ length: 26 }, (_, idx) => `- **红线 ${String(idx + 1)}**：毛利不低于 ${String(25 + (idx % 5))}%`).join('\n')
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: (sel: (v: typeof sessionsState) => unknown) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: { listJournal: async () => [], readHead: async () => null, listRecords: async () => ({ ok: true as const, names: [] }), readRecord: async () => ({ ok: false as const, reason: 'unavailable' as const }) },
          cultivationActions: () => ({ run: async () => ({ ok: true as const, text: 'ok' }) }),
          followEvents: async function* () {},
          readLedger: async () => ({ ok: true as const, text: '' }),
          readCatalog: async () => ({ ok: true as const, text: '' }),
          readCompanyDoc: async () => ({ ok: true as const, text: '# Charter\n- company: Demo', eof: true }),
          readPolicyLines: async () => ({ ok: true as const, text: linesText, eof: true }),
          contextSources: emptyContextSources,
          openContext: async () => ({ ok: true as const }),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: async () => {},
          saveStartup: async () => ({ ok: true as const }),
          resetStartup: async () => ({ ok: true as const }),
          SessionProvider: passthroughSessionProvider,
          renderSlot: () => null,
        })))
        await Promise.resolve()
        await Promise.resolve()
      })
      const policyCard = host.querySelector('[data-hq-policy-lines-card]')
      const truncatedBanner = policyCard?.querySelector('[data-hq-policy-truncated]')?.textContent ?? ''
      expect(truncatedBanner).not.toBe('')
      expect(truncatedBanner).not.toContain('500')
      expect(truncatedBanner).toContain('24')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-09：HQ 页签名不兑现页内。把班子卡墙放回 overview 面板 ⇒ 本用例第 1/2 步红（overview 出现 6 张卡、
  // cultivation 为 0）；hq.tab.overview 改回「今日早报」或 hq.outcomes.title 改回「决策与成品档案」⇒ 页签名/页内标题断言红。
  // 2026-12-09 培养卡 S2 修订：深链带受控角色 ⇒ 直落培养专页（卡墙退场、锚点滚动删除）——恢复滚动或让深链落卡墙都红。
  it('HQ 页签名实对齐：班子卡归位「高管班子」、页签名 = 页内标题、深链直落培养专页（不滚动）', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore()
    const startRoleSession = vi.fn()
    const openRoleProfile = vi.fn()
    const scrollIntoView = vi.fn()
    const sessionsState = {
      byId: {
        'lead-a': {
          id: 'lead-a' as SessionId,
          origin: 'human',
          cwd: '/ws/alpha',
          updatedAt: 400,
          title: 'Alpha Lead',
          retainedBy: { mainView: 1 },
          projectionValues: { agentPreset: 'ceo' },
        },
      },
      projectionsBySession: { 'lead-a': { values: { agentPreset: 'ceo' } } },
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const render = async (dict: Record<CompanyKey, string> = zh, role: 'cfo' | null = null) => {
      hqStore.selectCultivationRole(role)
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(dict),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: (sel: (v: 'cfo' | null) => unknown) => sel(hqStore.cultivationRole.getSnapshot() as 'cfo' | null),
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          selectCultivationRole: (next: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          startRoleSession,
          openRoleProfile,
          useSessions: (sel: (v: typeof sessionsState) => unknown) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
    }

    try {
      // 1) 总览不再承接班子卡：只剩待拍板 / 进行中 / 示例场景
      hqStore.select('overview')
      await render()
      expect(host.querySelectorAll('[data-hq-exec-card]')).toHaveLength(0)
      expect(host.querySelector('[data-hq-executives]')).toBeNull()

      // 2) 班子卡归「高管班子」页，且仍在培养板之前（卡墙 = 该页的名片头）
      hqStore.select('cultivation')
      await render()
      const cards = [...host.querySelectorAll('[data-hq-exec-card]')]
      expect(cards).toHaveLength(6)
      const bench = host.querySelector('[data-hq-space="bench"]')!
      expect(cards.every(card => bench.contains(card))).toBe(true)
      // 培养卡 S2（走查修正）：null 态 = 只有卡墙，工坊锚点不挂载
      expect(host.querySelector('[data-hq-cultivation-anchor]')).toBeNull()

      // 3) 卡墙动作原样可用
      act(() => { (host.querySelector('[data-hq-start-role="vp-eng"]') as HTMLButtonElement).click() })
      expect(startRoleSession).toHaveBeenCalledWith('vp-eng', undefined)
      act(() => { (host.querySelector('[data-hq-role-profile="cfo"]') as HTMLButtonElement).click() })
      expect(openRoleProfile).toHaveBeenCalledWith('cfo', 'lead-a')

      // 4) 培养卡 S2：深链（带受控角色）进本页 ⇒ 直落培养专页（卡墙退场），全程零滚动（滚动逻辑已删）。
      ;(bench as HTMLElement).scrollIntoView = scrollIntoView
      hqStore.select('cultivation')
      await render(zh, 'cfo')
      expect(host.querySelector('[data-hq-cultivation-detail]')).not.toBeNull()
      expect(host.querySelector('[data-hq-executives]')).toBeNull()
      expect(scrollIntoView).toHaveBeenCalledTimes(0)
      await render(zh, 'cfo')
      expect(scrollIntoView).toHaveBeenCalledTimes(0)
      await render(zh, null)
      expect(host.querySelector('[data-hq-executives]')).not.toBeNull()
      expect(scrollIntoView).toHaveBeenCalledTimes(0)
      hqStore.select('overview')
      await render(zh, 'cfo')
      hqStore.select('cultivation')
      await render(zh, 'cfo')
      expect(host.querySelector('[data-hq-cultivation-detail]')).not.toBeNull()
      expect(scrollIntoView).toHaveBeenCalledTimes(0)

      // 5) 页签名：zh / en 各自成对，且 en 零 CJK
      // 字面量钉住（拿词典自比等于没钉）：改名 / 回退旧文案都必须红。
      const tabTexts = () => [...host.querySelectorAll('[role="tab"]')].map(tab => (tab.textContent ?? '').trim())
      expect(tabTexts()).toEqual(['要务', '决策与成品', '底牌与规矩', '高管班子'])
      await render(en)
      expect(tabTexts()).toEqual(['Priorities', 'Decisions & Outcomes', 'Charter & Rules', 'Executive Bench'])
      expect(host.textContent).not.toMatch(/[\u3400-\u9fff]/u)
      await render(zh)

      // 6) 名 = 页内标题：决策与成品页的 H2 与页签名逐字一致
      hqStore.select('ledger')
      await render()
      const ledgerHeading = host.querySelector('[data-hq-space="outcomes"] h2')
      expect(ledgerHeading?.textContent).toBe('决策与成品')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-09（培养卡 S2 修订）：从聊天点「培养」而 HQ 尚未打开时冷挂载——深链直落培养专页
  //（卡墙退场）且零滚动（锚点滚动已随专页删除；恢复滚动即红）。
  it('HQ 深链：首次冷挂载带受控角色 ⇒ 直落培养专页且零滚动', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    hqStore.selectCultivationRole('cfo')
    const startupStore = createStartupStore()
    const mountScroll = vi.fn()
    // happy-dom 的 Element 未实现 scrollIntoView：临时挂一个可观测实现，退出时按原状还原（不 cast 原型）。
    const hadOwnScroll = Object.prototype.hasOwnProperty.call(Element.prototype, 'scrollIntoView')
    const originalScroll: unknown = Reflect.get(Element.prototype, 'scrollIntoView')
    Object.defineProperty(Element.prototype, 'scrollIntoView', { value: mountScroll, configurable: true, writable: true })
    const sessionsState = {
      byId: {
        'lead-a': {
          id: 'lead-a' as SessionId,
          origin: 'human',
          cwd: '/ws/alpha',
          updatedAt: 400,
          title: 'Alpha Lead',
          retainedBy: { mainView: 1 },
          projectionValues: { agentPreset: 'ceo' },
        },
      },
      projectionsBySession: { 'lead-a': { values: { agentPreset: 'ceo' } } },
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: (sel: (v: 'cfo' | null) => unknown) => sel(hqStore.cultivationRole.getSnapshot() as 'cfo' | null),
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: (sel: (v: typeof sessionsState) => unknown) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
      expect(host.querySelector('[data-hq-cultivation-detail]')).not.toBeNull()
      expect(host.querySelector('[data-hq-executives]')).toBeNull()
      expect(mountScroll).toHaveBeenCalledTimes(0)
    } finally {
      if (hadOwnScroll) Object.defineProperty(Element.prototype, 'scrollIntoView', { value: originalScroll, configurable: true, writable: true })
      else Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-09：页签不像页签。换回 SegmentedControl（无 data-size、标签只能纯文本）⇒ S2 用例红；
  // 把「返回对话」放回页签行（tablist 同容器）⇒ 位置断言红；角标写死或忽略有界 ⇒ 角标断言红。接回后绿。
  it('HQ 页签用上游页面级 SegmentedTabs：独占一行、返回链接前置、要务带待拍板角标', async () => {
    const hqStore = createHqSectionStore()
    const startupStore = createStartupStore()
    const sessionsState = {
      byId: {
        'lead-a': {
          id: 'lead-a' as SessionId,
          origin: 'human',
          cwd: '/ws/alpha',
          updatedAt: 400,
          title: 'Alpha Lead',
          retainedBy: { mainView: 1 },
          projectionValues: { agentPreset: 'ceo' },
        },
      },
      projectionsBySession: { 'lead-a': { values: { agentPreset: 'ceo' } } },
    }
    const pendingItems = [
      { kind: 'approval' as const, sessionId: 'lead-a', what: 'request_signoff: margin', whatToken: { kind: 'approval' as const, toolName: 'request_signoff', reason: 'margin' }, since: 10 },
      { kind: 'approval' as const, sessionId: 'lead-a', what: 'request_signoff: budget', whatToken: { kind: 'approval' as const, toolName: 'request_signoff', reason: 'budget' }, since: 11 },
    ]
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const render = async (overrides: { readonly pageHistory?: unknown; readonly pendingItems?: readonly unknown[] } = {}) => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: (sel: (v: HqSection) => unknown) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel(overrides.pendingItems ?? pendingItems),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: (sel: (v: typeof sessionsState) => unknown) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore,
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
          ...overrides,
        })))
      })
    }

    try {
      await render()
      const tablist = host.querySelector('[role="tablist"]') as HTMLElement
      // 1) 上游 SegmentedTabs：页面级页签（带 data-size），不是卡片内的模式开关
      expect(tablist.getAttribute('data-size')).toBe('sm')
      expect(tablist.parentElement?.querySelector('[data-hq-back]')).toBeNull()

      // 2) 「返回对话」是头部左上返回链接，且排在标题与页签之前
      const back = host.querySelector('[data-hq-back]') as HTMLButtonElement
      expect(back.textContent?.trim()).toBe(zh['hq.returnToChat'])
      const title = host.querySelector('header h1')!
      expect(back.compareDocumentPosition(title) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
      expect(title.compareDocumentPosition(tablist) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

      // 3) 每个页签的 id / aria-controls 与既有 tabpanel 命名保持一致
      const tabs = [...host.querySelectorAll<HTMLElement>('[role="tab"]')]
      expect(tabs.map(tab => tab.id)).toEqual([
        'company-hq-segments-overview',
        'company-hq-segments-ledger',
        'company-hq-segments-strategy',
        'company-hq-segments-cultivation',
      ])
      for (const tab of tabs) {
        expect(host.querySelector(`#${tab.getAttribute('aria-controls')!}`)?.getAttribute('role')).toBe('tabpanel')
      }

      // 4) 要务角标 = 待拍板数；其它页签无角标
      const overviewTab = tabs[0]!
      const badge = overviewTab.querySelector('[data-hq-pending-badge]')
      expect(badge?.textContent).toBe('2')
      expect(badge?.parentElement?.getAttribute('title')).toBe('2 项待你拍板')
      expect(tabs.slice(1).every(tab => tab.querySelector('[data-hq-pending-badge]') === null)).toBe(true)

      // 5) 待拍板清零时角标消失
      await render({ pendingItems: [] })
      expect(host.querySelector('[data-hq-pending-badge]')).toBeNull()

      // 6) 历史窗口被截断（有界）时角标只报下限，不假装精确
      await render({ pageHistory: async () => { throw new Error('history unavailable') } })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      const boundedBadge = host.querySelector('[data-hq-pending-badge]')
      expect(boundedBadge?.textContent).toBe('2+')
      expect(boundedBadge?.parentElement?.getAttribute('title')).toBe('至少 2 项待你拍板')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('2B-1 interface.md：multi-node 席位墙显示公开计数与勾选标题，single-host 不显示', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    const viewerSeatsStore = createViewerSeatsStore()
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
      if (path === '.dsh-company/kb/cfo/interface.md') {
        return {
          ok: true as const,
          eof: true,
          text: '---\nrole: cfo\nadoptedRules: 2\n---\n\n# Role interface card: cfo\n\n## Public titles\n\n- Margin floor check\n',
        }
      }
      return { ok: false as const, reason: 'missing' }
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const session = { id: 's-1' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'ceo' } }
    const render = async (): Promise<void> => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
            sel({ byId: { 's-1': session }, projectionsBySession: {} }),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readWorkspaceFile,
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore: createStartupStore(),
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          viewerSeatsStore,
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    }
    try {
      await render()
      expect(host.querySelector('[data-hq-interface-card]')).toBeNull()
      expect(readWorkspaceFile).not.toHaveBeenCalled()

      expect(viewerSeatsStore.applyText(JSON.stringify({
        enabled: true,
        self: 'ceo',
        seats: { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } },
      }))).toBe(true)
      await render()
      expect(host.querySelector('[data-hq-interface-count="cfo"]')?.textContent).toBe('已采纳 2 条规矩')
      expect(host.querySelector('[data-hq-interface-titles="cfo"]')?.textContent).toContain('Margin floor check')
      expect(host.querySelector('[data-hq-interface-card="ceo"]')).toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('2B-2 四桶协作收件箱：multi-node 显示四桶、桶 2 不计入角标、支持更正/采纳/拒绝与远端席位提建议', async () => {
    const hqStore = createHqSectionStore()
    const viewerSeatsStore = createViewerSeatsStore()
    expect(viewerSeatsStore.applyText(JSON.stringify({
      enabled: true,
      self: 'cfo',
      seats: {
        ceo: { mode: 'remote', node: 'ceo-1', url: 'http://127.0.0.1:4100' },
        cfo: { mode: 'local' },
      },
    }))).toBe(true)
    const run = vi.fn(async (line: string) => ({ ok: true as const, text: `ok: ${line}` }))
    const openSession = vi.fn()
    const openInlineCoaching = vi.fn()
    const inboxJson = JSON.stringify({
      v: 1,
      lastNoticeSeq: 7,
      dutyAnswered: [
        {
          consultId: 'c-needs',
          dutySessionId: 'duty-needs-21',
          fromSeat: 'ceo',
          threadKey: 't1',
          promptSummary: 'Need owner pricing approval',
          replySummary: 'Waiting on owner',
          status: 'needs-owner',
          updatedAt: '2026-12-19T01:00:00Z',
        },
        {
          consultId: 'c-done',
          dutySessionId: 'duty-done-1',
          fromSeat: 'ceo',
          threadKey: 't2',
          promptSummary: 'Overnight cash question',
          replySummary: 'Shared cash band',
          status: 'tier1-answered',
          updatedAt: '2026-12-19T02:00:00Z',
        },
      ],
      suggestions: [
        {
          hubMessageId: 'm-1',
          suggestionId: 's-1',
          fromSeat: 'ceo',
          expectation: 'Lead with cash impact',
          body: 'Check runway first',
          chairmanPinned: true,
          localRecordId: 'rec-s1',
          status: 'open',
          createdAt: '2026-12-19T03:00:00Z',
        },
      ],
      outboundSuggestions: [
        {
          suggestionId: 'out-1',
          toSeat: 'ceo',
          localRecordId: 'rec-out-1',
          expectation: 'Summarize trade-offs',
          chairmanPinned: false,
          status: 'adopted',
          createdAt: '2026-12-19T02:30:00Z',
        },
      ],
      signoffRequests: [],
      corrections: [],
    })
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
      if (path === '.dsh-company/collaboration-inbox.json') {
        return { ok: true as const, eof: true, text: inboxJson }
      }
      return { ok: false as const, reason: 'missing' }
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const session = { id: 's-cfo' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'cfo' } }
    const render = async (): Promise<void> => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession,
          openInlineCoaching,
          useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
            sel({ byId: { 's-cfo': session }, projectionsBySession: {} }),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readWorkspaceFile,
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore: createStartupStore(),
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          viewerSeatsStore,
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    }
    try {
      await render()
      expect(host.querySelector('[data-hq-four-buckets]')).not.toBeNull()
      // Bucket 1 durable fallback (1) + Bucket 3 open suggestion (1) = 2; Bucket 2 is non-blocking.
      expect(host.querySelector('[data-hq-pending-badge]')?.textContent).toBe('2')
      expect(host.querySelector('[data-hq-bucket="pending-questions"]')?.textContent).toContain('Need owner pricing approval')
      expect(host.querySelector('[data-hq-bucket="duty-answered"]')?.textContent).toContain('Overnight cash question')
      expect(host.querySelector('[data-hq-chairman-pinned]')).not.toBeNull()

      // Bucket 2 non-waking duty correction
      const toggleCorrect = host.querySelector('[data-hq-duty-correct-toggle="c-done"]') as HTMLButtonElement
      await act(async () => { toggleCorrect.click() })
      const correctInput = host.querySelector('[data-hq-duty-correct-input="c-done"]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(correctInput, 'Revised cash range')
        correctInput.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const sendCorrect = host.querySelector('[data-hq-duty-correct-send="c-done"]') as HTMLButtonElement
      await act(async () => { sendCorrect.click(); await Promise.resolve() })
      expect(run).toHaveBeenCalledWith('/cultivation duty-correct c-done :: Revised cash range')

      // Bucket 3 adopt
      const adoptBtn = host.querySelector('[data-hq-suggestion-adopt="rec-s1"]') as HTMLButtonElement
      await act(async () => { adoptBtn.click(); await Promise.resolve() })
      expect(run).toHaveBeenCalledWith('/cultivation adopt rec-s1')

      // Bucket 3 reject inline
      const rejectToggle = host.querySelector('[data-hq-suggestion-reject-toggle="rec-s1"]') as HTMLButtonElement
      await act(async () => { rejectToggle.click() })
      const rejectInput = host.querySelector('[data-hq-suggestion-reject-input="rec-s1"]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(rejectInput, 'Already covered')
        rejectInput.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const rejectConfirm = host.querySelector('[data-hq-suggestion-reject="rec-s1"]') as HTMLButtonElement
      await act(async () => { rejectConfirm.click(); await Promise.resolve() })
      expect(run).toHaveBeenCalledWith('/cultivation reject rec-s1 :: Already covered')

      // Seat wall remote suggestion button + outbound receipt badge
      hqStore.select('cultivation')
      await render()
      expect(host.querySelector('[data-hq-outbound-suggestion="ceo"]')?.textContent).toContain('建议已采纳')
      const suggestCeoBtn = host.querySelector('[data-hq-suggest-role="ceo"]') as HTMLButtonElement
      await act(async () => { suggestCeoBtn.click() })
      expect(openInlineCoaching).toHaveBeenCalledWith({ sessionId: 's-cfo', defaultRole: 'ceo' })
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('2B-3 & 2B-4: 桶 4 预填本人根会话、远端请求签字与公司脉搏自愿开关', async () => {
    const hqStore = createHqSectionStore()
    const viewerSeatsStore = createViewerSeatsStore()
    expect(viewerSeatsStore.applyText(JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: {
        ceo: { mode: 'local' },
        cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' },
      },
    }))).toBe(true)
    const run = vi.fn(async (line: string) => ({ ok: true as const, text: `ok: ${line}` }))
    const startStarterMotion = vi.fn(() => 'started' as const)
    let pulseEnabled = false
    const inboxJson = JSON.stringify({
      v: 1,
      lastNoticeSeq: 3,
      dutyAnswered: [],
      suggestions: [],
      outboundSuggestions: [],
      signoffRequests: [{
        hubMessageId: 'm-sign',
        requestId: 'req-alpha',
        fromSeat: 'cfo',
        line: 'Margin line',
        summary: 'Approve alpha discount',
        deliverableSlug: 'alpha-deal',
        status: 'open',
        createdAt: '2026-12-19T04:00:00Z',
      }],
      corrections: [],
    })
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
      if (path === '.dsh-company/collaboration-inbox.json') return { ok: true as const, eof: true, text: inboxJson }
      if (path === '.dsh-company/collaboration-pulse.json') {
        return {
          ok: true as const,
          eof: true,
          text: JSON.stringify({
            v: 1,
            enabled: pulseEnabled,
            updatedAt: '2026-12-19T05:00:00Z',
            finalDocs: 3,
            seats: pulseEnabled ? [{ seat: 'ceo', consults: 2, pending: 1 }] : [],
          }),
        }
      }
      return { ok: false as const, reason: 'missing' }
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const session = { id: 's-ceo' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'ceo' } }
    const render = async (): Promise<void> => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          startStarterMotion,
          useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
            sel({ byId: { 's-ceo': session }, projectionsBySession: {} }),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readWorkspaceFile,
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore: createStartupStore(),
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          viewerSeatsStore,
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    }
    try {
      await render()
      // Pulse disabled by default: card hidden, toggle turns it on
      expect(host.querySelector('[data-hq-company-pulse]')).toBeNull()
      const toggleOn = host.querySelector('[data-hq-pulse-toggle]') as HTMLButtonElement
      await act(async () => { toggleOn.click(); await Promise.resolve() })
      expect(run).toHaveBeenCalledWith('/company-settings pulse on')

      // Pulse enabled: metadata counts rendered
      pulseEnabled = true
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(host.querySelector('[data-hq-company-pulse]')?.textContent).toContain('共享终稿 3 份')
      expect(host.querySelector('[data-hq-company-pulse]')?.textContent).toContain('咨询 2 · 待办 1')

      // Bucket 4 open signoff -> own root session prefill with [deliverable: alpha-deal]
      const signBtn = host.querySelector('[data-hq-signoff-open="req-alpha"]') as HTMLButtonElement
      await act(async () => { signBtn.click() })
      expect(startStarterMotion).toHaveBeenCalledWith(
        'ceo',
        expect.stringContaining('[deliverable: alpha-deal]'),
        undefined,
      )
      expect(startStarterMotion).toHaveBeenCalledWith(
        'ceo',
        expect.stringContaining('[signoff-request: req-alpha]'),
        undefined,
      )

      // Seat wall remote signoff request form
      hqStore.select('cultivation')
      await render()
      const openReqForm = host.querySelector('[data-hq-request-signoff="cfo"]') as HTMLButtonElement
      await act(async () => { openReqForm.click() })
      const slugInput = host.querySelector('[data-hq-request-signoff-slug="cfo"]') as HTMLInputElement
      const lineInput = host.querySelector('[data-hq-request-signoff-line="cfo"]') as HTMLInputElement
      const summaryInput = host.querySelector('[data-hq-request-signoff-summary="cfo"]') as HTMLInputElement
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(slugInput, 'beta-deal')
        slugInput.dispatchEvent(new Event('input', { bubbles: true }))
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(lineInput, 'Margin')
        lineInput.dispatchEvent(new Event('input', { bubbles: true }))
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(summaryInput, 'Approve beta')
        summaryInput.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const sendReq = host.querySelector('[data-hq-request-signoff-send="cfo"]') as HTMLButtonElement
      await act(async () => { sendReq.click(); await Promise.resolve() })
      expect(run).toHaveBeenCalledWith('/deliverables request-signoff cfo Margin --slug=beta-deal :: Approve beta')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

})


describe('registerWaveS3Ux 2B branch coverage', () => {
  it('wires readWorkspaceFile, openInlineCoaching and contextSources archivedIds callback', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      harness.provideLayout(vi.fn())
      harness.provideSidebarRight({ initialMounted: 's-ready' as SessionId, onOpenResource: vi.fn() })
      const provideUiWorkspace = (name: string, service: unknown): void => {
        const ctxTarget = harness.ctx as { provide: (name: string, service: unknown) => void }
        ctxTarget.provide(name, service)
      }
      provideUiWorkspace('uiWorkspace', { openSession: vi.fn(), startSession: vi.fn() })
      const read = vi.fn(async () => ({ ok: true, value: { text: '{"v":1}', eof: true } }))
      harness.remote.provideNamespaces({
        session: { follow: async function* () {} },
        workspaceFiles: { read },
        commands: { execute: async () => ({ ok: true }) },
      })
      const declareSchema = (schema: unknown): Promise<unknown> => {
        const runtimeTarget = harness.runtime as { declare: (schema: unknown) => Promise<unknown> }
        return runtimeTarget.declare(schema)
      }
      await declareSchema({
        'sidebar.panellist': { kind: 'list', scope: 'root' },
        main: { kind: 'keyed', scope: 'root' },
      })
      const inlineCoachingStore = createInlineCoachingStore()
      const mounted = await harness.mountPlugin((ctx) => {
        registerWaveS3Ux(ctx, {
          attention: createAttentionRegistry(),
          startupStore: createStartupStore(),
          createStartupHandlers,
          hqViews: HQ_VIEWS,
          toastSource: createCompanyToastSource(),
          inlineCoachingStore,
        })
      })
      const injectedRaw = harness.slotEntries('main')[0]?.inject?.() ?? {}
      const injected = injectedRaw as {
        readWorkspaceFile?: (sessionId: SessionId, path: string, limit: number, signal: AbortSignal) => Promise<unknown>
        openInlineCoaching?: (req: unknown) => void
        contextSources: (sessionId: SessionId) => unknown
      }
      expect(injected.readWorkspaceFile).toBeDefined()
      await injected.readWorkspaceFile?.('s1' as SessionId, '.dsh-company/collaboration-inbox.json', 4500, new AbortController().signal)
      expect(read).toHaveBeenCalled()
      injected.openInlineCoaching?.({ sessionId: 's1' as SessionId, defaultRole: 'ceo' })
      expect(inlineCoachingStore.store.getSnapshot()).toEqual({ sessionId: 's1', defaultRole: 'ceo' })
      const sources = injected.contextSources('s1' as SessionId) as {
        listSessions: (currentSessionId: string, targetRole: string) => unknown
      }
      expect(sources.listSessions('s1', 'ceo')).toBeTruthy()
      await mounted.dispose()
    } finally {
      await harness.dispose()
    }
  })
})


describe('2B-2 四桶分支补全', () => {
  it('owner-answered/corrected 行、空回车、错误回执、无 slug 签字与脉搏失败分支', async () => {
    const hqStore = createHqSectionStore()
    const viewerSeatsStore = createViewerSeatsStore()
    viewerSeatsStore.applyText(JSON.stringify({
      enabled: true,
      self: 'cfo',
      seats: {
        ceo: { mode: 'remote', node: 'ceo-1', url: 'http://127.0.0.1:4100' },
        cfo: { mode: 'local' },
      },
    }))
    const run = vi.fn(async (_line: string): Promise<{ readonly ok: boolean; readonly text: string }> => ({ ok: true, text: 'ok' }))
    const inboxJson = JSON.stringify({
      v: 1,
      lastNoticeSeq: 1,
      dutyAnswered: [
        {
          consultId: 'c-owner', dutySessionId: 'duty-owner-1', fromSeat: 'ceo', threadKey: 't1',
          promptSummary: '', replySummary: '', status: 'owner-answered', updatedAt: '2026-12-19T01:00:00Z',
        },
        {
          consultId: 'c-corr', dutySessionId: 'duty-corr-1', fromSeat: 'ceo', threadKey: 't2',
          promptSummary: 'Correct me', replySummary: 'ok', status: 'corrected', updatedAt: '2026-12-19T02:00:00Z',
        },
      ],
      suggestions: [{
        hubMessageId: 'm-1', suggestionId: 's-1', fromSeat: 'ceo', expectation: 'Lead with cash', body: 'x',
        chairmanPinned: false, localRecordId: 'rec-s1', status: 'open', createdAt: '2026-12-19T03:00:00Z',
      }, {
        hubMessageId: 'm-2', suggestionId: 's-2', fromSeat: 'ceo', expectation: 'Adopted tip', body: 'body2',
        chairmanPinned: false, localRecordId: 'rec-s2', status: 'adopted', createdAt: '2026-12-19T03:01:00Z',
      }, {
        hubMessageId: 'm-3', suggestionId: 's-3', fromSeat: 'ceo', expectation: 'Rejected tip', body: '',
        chairmanPinned: false, localRecordId: 'rec-s3', status: 'rejected', createdAt: '2026-12-19T03:02:00Z',
      }],
      outboundSuggestions: [],
      signoffRequests: [{
        hubMessageId: 'm-sig-d', requestId: 'req-decided', fromSeat: 'ceo', line: 'Margin', summary: 'Done',
        status: 'decided', createdAt: '2026-12-19T03:03:00Z',
      }],
      corrections: [
        { hubMessageId: 'm-corr-1', fromSeat: 'ceo', dutySessionId: 'duty-corr-1', text: 'Fix floor', receivedAt: '2026-12-19T04:00:00Z' },
        { hubMessageId: 'm-corr-2', fromSeat: 'ghost', dutySessionId: 'duty-corr-1', text: 'Anonymous', receivedAt: '2026-12-19T04:01:00Z' },
      ],
    })
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
      if (path === '.dsh-company/collaboration-inbox.json') return { ok: true as const, eof: true, text: inboxJson }
      return { ok: false as const, reason: 'missing' as const }
    })
    const pendingItems = [{
      kind: 'question' as const, sessionId: 'duty-attn-1', what: 'Need owner', detail: 'Need owner',
      since: 100, id: 'attn-1',
    }]
    const sessionsState = {
      byId: {
        's-cfo': { id: 's-cfo' as SessionId, origin: 'human', cwd: '/ws', blank: false, projectionValues: { agentPreset: 'cfo' } },
        'duty-attn-1': { id: 'duty-attn-1' as SessionId, origin: 'human', cwd: '/ws', blank: false, projectionValues: { agentPreset: 'cfo' } },
      },
      projectionsBySession: {},
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const render = async (): Promise<void> => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel(pendingItems),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readWorkspaceFile,
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore: createStartupStore(),
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          viewerSeatsStore,
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    }
    const click = async (el: Element | null): Promise<void> => {
      expect(el).not.toBeNull()
      await act(async () => { (el as HTMLElement).click(); await Promise.resolve() })
    }
    const press = async (el: Element | null, init: KeyboardEventInit = { key: 'Enter' }): Promise<void> => {
      expect(el).not.toBeNull()
      await act(async () => { el!.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, ...init })); await Promise.resolve() })
    }
    const setValue = async (el: Element | null, value: string): Promise<void> => {
      expect(el).not.toBeNull()
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, value)
        el!.dispatchEvent(new Event('input', { bubbles: true }))
      })
    }
    try {
      await render()
      expect(host.querySelector('[data-hq-bucket="duty-answered"]')?.textContent).toContain('duty-owner-1')
      expect(host.querySelector('[data-hq-bucket="duty-answered"]')?.textContent).toContain('Correct me')
      expect(host.querySelector('[data-hq-bucket="pending-questions"]')?.textContent).toContain('Need owner')

      // toggle corrected item open then close (isCorrecting true arm)
      await click(host.querySelector('[data-hq-duty-correct-toggle="c-corr"]'))
      expect(host.querySelector('[data-hq-duty-correct-input="c-corr"]')).not.toBeNull()
      await click(host.querySelector('[data-hq-duty-correct-toggle="c-corr"]'))
      expect(host.querySelector('[data-hq-duty-correct-input="c-corr"]')).toBeNull()

      // reopen; Enter with empty text returns early; non-Enter/composing/229 are ignored
      await click(host.querySelector('[data-hq-duty-correct-toggle="c-corr"]'))
      const corrInput = host.querySelector('[data-hq-duty-correct-input="c-corr"]')
      await press(corrInput)
      await press(corrInput, { key: 'a' })
      await press(corrInput, { key: 'Enter', isComposing: true })
      const k229 = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })
      Object.defineProperty(k229, 'keyCode', { value: 229 })
      await act(async () => { corrInput!.dispatchEvent(k229); await Promise.resolve() })
      expect(run).not.toHaveBeenCalled()

      await setValue(host.querySelector('[data-hq-duty-correct-input="c-corr"]'), 'Fix it')
      run.mockResolvedValueOnce({ ok: false as const, text: 'ERR-CORR' })
      await click(host.querySelector('[data-hq-duty-correct-send="c-corr"]'))
      expect(host.textContent).toContain('ERR-CORR')

      // adopt error outcome
      run.mockResolvedValueOnce({ ok: false as const, text: 'ERR-ADOPT' })
      await click(host.querySelector('[data-hq-suggestion-adopt="rec-s1"]'))
      expect(host.textContent).toContain('ERR-ADOPT')

      // reject empty Enter -> draft.ok false; then error outcome
      await click(host.querySelector('[data-hq-suggestion-reject-toggle="rec-s1"]'))
      await press(host.querySelector('[data-hq-suggestion-reject-input="rec-s1"]'))
      await setValue(host.querySelector('[data-hq-suggestion-reject-input="rec-s1"]'), 'No good')
      run.mockResolvedValueOnce({ ok: false as const, text: 'ERR-REJECT' })
      await click(host.querySelector('[data-hq-suggestion-reject="rec-s1"]'))
      expect(host.textContent).toContain('ERR-REJECT')

      // pulse toggle error outcome
      run.mockResolvedValueOnce({ ok: false as const, text: 'ERR-PULSE' })
      await click(host.querySelector('[data-hq-pulse-toggle]'))
      expect(host.textContent).toContain('ERR-PULSE')

      // signoff form: Enter with empty line, then with line set but empty summary, then submit without slug
      hqStore.select('cultivation')
      await render()
      await click(host.querySelector('[data-hq-request-signoff="ceo"]'))
      await press(host.querySelector('[data-hq-request-signoff-summary="ceo"]'))
      await setValue(host.querySelector('[data-hq-request-signoff-line="ceo"]'), 'Margin')
      await press(host.querySelector('[data-hq-request-signoff-summary="ceo"]'))
      await setValue(host.querySelector('[data-hq-request-signoff-summary="ceo"]'), 'Approve')
      run.mockResolvedValueOnce({ ok: false as const, text: 'ERR-SIGNOFF' })
      await click(host.querySelector('[data-hq-request-signoff-send="ceo"]'))
      expect(run).toHaveBeenLastCalledWith('/deliverables request-signoff ceo Margin :: Approve')
      hqStore.select('overview')
      await render()
      expect(host.textContent).toContain('ERR-SIGNOFF')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})

describe('2B round1 UI — BUG-776/794/795/781', () => {
  it('收件箱错误态、slug 校验、多条 outbound suggestion 与 outbound 签字回执均可见', async () => {
    const hqStore = createHqSectionStore()
    const viewerSeatsStore = createViewerSeatsStore()
    viewerSeatsStore.applyText(JSON.stringify({
      enabled: true, self: 'cfo',
      seats: {
        ceo: { mode: 'remote', node: 'ceo-1', url: 'http://127.0.0.1:4100' },
        cfo: { mode: 'local' },
      },
    }))
    const run = vi.fn(async (_line: string) => ({ ok: true as const, text: 'ok' }))
    const outboundInflight = JSON.stringify({
      v: 1, lastNoticeSeq: 1,
      dutyAnswered: [], suggestions: [], signoffRequests: [], corrections: [],
      outboundSuggestions: [
        { suggestionId: 'out-1', toSeat: 'ceo', localRecordId: 'r1', expectation: 'First', chairmanPinned: false, status: 'adopted', createdAt: 't1' },
        { suggestionId: 'out-2', toSeat: 'ceo', localRecordId: 'r2', expectation: 'Second', chairmanPinned: false, status: 'sent', createdAt: 't2' },
      ],
      outboundSignoffs: [{
        requestId: 'req-out', toSeat: 'ceo', line: 'Margin', summary: 'Approve alpha', deliverableSlug: 'alpha',
        status: 'decided', decision: 'allowed-once', signoffPath: '.dsh-company/deliverables/alpha/signoffs/ceo.md',
        createdAt: 't1', decidedAt: 't2',
      }],
    })
    type InboxRead = { readonly ok: true; readonly eof: boolean; readonly text: string }
      | { readonly ok: false; readonly reason: string }
    let inboxResponse: InboxRead = { ok: true, eof: true, text: outboundInflight }
    let inboxExists = false
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
      if (path === '.dsh-company/collaboration-inbox.json') return inboxResponse
      return { ok: false as const, reason: 'missing' }
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const session = { id: 's-cfo' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'cfo' } }
    const render = async (): Promise<void> => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
            sel({ byId: { 's-cfo': session }, projectionsBySession: {} }),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readWorkspaceFile,
          workspaceFileExists: vi.fn(async () => inboxExists),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore: createStartupStore(),
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          viewerSeatsStore,
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    }
    try {
      await render()
      const outboundSignoff = host.querySelector('[data-hq-outbound-signoff="req-out"]')
      expect(outboundSignoff?.textContent).toContain('已签：allowed-once')
      expect(outboundSignoff?.textContent).toContain('.dsh-company/deliverables/alpha/signoffs/ceo.md')

      hqStore.select('cultivation')
      await render()
      expect(host.querySelectorAll('[data-hq-outbound-suggestion="ceo"]')).toHaveLength(2)
      expect(host.querySelectorAll('[data-hq-outbound-suggestion="ceo"]')[0]?.textContent).toContain('建议已采纳')
      expect(host.querySelectorAll('[data-hq-outbound-suggestion="ceo"]')[1]?.textContent).toContain('已提建议（待对方处理）')

      // BUG-776: truncated / unreadable inbox shows an explicit error instead of silently empty buckets
      hqStore.select('overview')
      await render()
      inboxResponse = { ok: true, eof: false, text: outboundInflight }
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(host.querySelector('[data-hq-inbox-problem="truncated"]')).not.toBeNull()

      // BUG-776: the real too-large/read-failure shape is `ok:false` + read-denied;
      // only the existence probe can tell it from a missing file.
      inboxResponse = { ok: false, reason: 'read-denied:.dsh-company/collaboration-inbox.json' }
      inboxExists = true
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(host.querySelector('[data-hq-inbox-problem="unreadable"]')).not.toBeNull()

      // BUG-794: slug with a space is rejected before a command is sent
      inboxResponse = { ok: true, eof: true, text: outboundInflight }
      hqStore.select('cultivation')
      await render()
      const openForm = host.querySelector('[data-hq-request-signoff="ceo"]') as HTMLButtonElement
      await act(async () => { openForm.click() })
      const setInput = async (selector: string, value: string): Promise<void> => {
        const input = host.querySelector(selector) as HTMLInputElement
        await act(async () => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, value)
          input.dispatchEvent(new Event('input', { bubbles: true }))
        })
      }
      await setInput('[data-hq-request-signoff-slug="ceo"]', 'alpha deal')
      await setInput('[data-hq-request-signoff-line="ceo"]', 'Margin')
      await setInput('[data-hq-request-signoff-summary="ceo"]', 'Approve')
      const send = host.querySelector('[data-hq-request-signoff-send="ceo"]') as HTMLButtonElement
      await act(async () => { send.click(); await Promise.resolve() })
      expect(run).not.toHaveBeenCalled()
      hqStore.select('overview')
      await render()
      expect(host.textContent).toContain('不能包含空格')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-20：BUG-812 / BUG-828 / BUG-829 —— duty-* 劫持 primarySession、
  //   aborted workspaceFileExists 清空数据、双击重复发签核、::/--slug= 注入与 cultivation 页签无反馈（红）。
  it('BUG-812 / BUG-828 / BUG-829：排除 duty-* 作主会话、abort 守卫、ref 防重入、拒绝 ::/--slug= 注入且 cultivation 页签可见反馈', async () => {
    const hqStore = createHqSectionStore()
    const viewerSeatsStore = createViewerSeatsStore()
    viewerSeatsStore.applyText(JSON.stringify({
      enabled: true, self: 'cfo',
      seats: {
        ceo: { mode: 'remote', node: 'ceo-1', url: 'http://127.0.0.1:4100' },
        cfo: { mode: 'local' },
      },
    }))
    let releaseRun = (): void => {}
    const runGate = new Promise<{ ok: true; text: string }>((resolve) => {
      releaseRun = () => { resolve({ ok: true, text: 'SENT-ONCE' }) }
    })
    const run = vi.fn(async (_line: string) => runGate)
    let releaseExists = (): void => {}
    let existsSignal: AbortSignal | undefined
    const existsGate = new Promise<boolean>((resolve) => {
      releaseExists = () => { resolve(true) }
    })
    const inboxJson = JSON.stringify({
      v: 1, lastNoticeSeq: 1,
      dutyAnswered: [{ consultId: 'c1', dutySessionId: 'duty-1', fromSeat: 'ceo', threadKey: 't', promptSummary: 'Q', replySummary: 'A', status: 'tier1-answered', updatedAt: 't' }],
      suggestions: [], signoffRequests: [], corrections: [], outboundSuggestions: [], outboundSignoffs: [],
    })
    let inboxMode: 'ok' | 'denied' = 'ok'
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
      if (path === '.dsh-company/collaboration-inbox.json') {
        return inboxMode === 'ok'
          ? { ok: true as const, eof: true, text: inboxJson }
          : { ok: false as const, reason: 'read-denied:.dsh-company/collaboration-inbox.json' }
      }
      return { ok: false as const, reason: 'missing' }
    })
    const workspaceFileExists = vi.fn(async (_sid: SessionId, _path: string, signal?: AbortSignal) => {
      existsSignal = signal
      return existsGate
    })
    const pendingItems = [{ kind: 'question' as const, sessionId: 'duty-abc-g1', what: 'Duty Q', detail: 'Duty Q', since: 100, id: 'dq-1' }]
    let currentById: Record<string, {
      id: SessionId
      origin: string
      cwd: string
      updatedAt: number
      blank: boolean
      retainedBy?: { mainView: number }
      projectionValues: { agentPreset: string }
    }> = {
      'owner-cfo': { id: 'owner-cfo' as SessionId, origin: 'human', cwd: '/ws', updatedAt: 100, blank: false, projectionValues: { agentPreset: 'cfo' } },
      'duty-abc-g1': { id: 'duty-abc-g1' as SessionId, origin: 'human', cwd: '/duty-ws', updatedAt: 200, blank: false, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'cfo' } },
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const render = async (): Promise<void> => {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel(pendingItems),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: <S>(sel: (v: { byId: typeof currentById; projectionsBySession: Record<string, unknown> }) => S) =>
            sel({ byId: currentById, projectionsBySession: {} }),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readWorkspaceFile,
          workspaceFileExists,
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          startupStore: createStartupStore(),
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          viewerSeatsStore,
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
    }
    const fillInput = async (selector: string, value: string): Promise<void> => {
      const target = host.querySelector(selector)
      if (!(target instanceof HTMLInputElement)) throw new Error(`missing input: ${selector}`)
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(target, value)
        target.dispatchEvent(new Event('input', { bubbles: true }))
      })
    }
    try {
      await render()
      // BUG-812 & BUG-828: duty-abc-g1 is NOT picked as primarySession; its question IS shown in bucket 1 and inbox loads from owner-cfo
      expect(readWorkspaceFile).toHaveBeenCalledWith(
        'owner-cfo',
        '.dsh-company/collaboration-inbox.json',
        expect.anything(),
        expect.anything(),
      )
      expect(host.querySelector('[data-hq-bucket="pending-questions"]')?.textContent).toContain('Duty Q')
      expect(host.querySelector('[data-hq-bucket="duty-answered"]')?.textContent).toContain('Q')

      // BUG-828: aborted workspaceFileExists does NOT wipe inbox or set unreadable
      inboxMode = 'denied'
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(existsSignal?.aborted).toBe(false)
      inboxMode = 'ok'
      currentById = {
        ...currentById,
        'owner-cfo': { ...currentById['owner-cfo']!, cwd: '/ws-b' },
      }
      await render()
      expect(existsSignal?.aborted).toBe(true)
      await act(async () => { releaseExists(); await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(host.querySelector('[data-hq-inbox-problem="unreadable"]')).toBeNull()

      // BUG-829: :: or --slug= in line rejected with feedback VISIBLE inside cultivation tab
      hqStore.select('cultivation')
      await render()
      await act(async () => { (host.querySelector('[data-hq-request-signoff="ceo"]') as HTMLButtonElement).click() })
      await fillInput('[data-hq-request-signoff-line="ceo"]', 'Margin::Q4')
      await fillInput('[data-hq-request-signoff-summary="ceo"]', 'Approve')
      await act(async () => { (host.querySelector('[data-hq-request-signoff-send="ceo"]') as HTMLButtonElement).click(); await Promise.resolve() })
      expect(run).not.toHaveBeenCalled()
      expect(host.querySelector('[data-hq-signoff-feedback]')?.textContent ?? '').not.toBe('')

      await fillInput('[data-hq-request-signoff-line="ceo"]', 'Margin --slug=other')
      await act(async () => { (host.querySelector('[data-hq-request-signoff-send="ceo"]') as HTMLButtonElement).click(); await Promise.resolve() })
      expect(run).not.toHaveBeenCalled()

      // BUG-828: synchronous double-click only dispatches once
      await fillInput('[data-hq-request-signoff-line="ceo"]', 'Margin')
      const sendBtn = host.querySelector('[data-hq-request-signoff-send="ceo"]') as HTMLButtonElement
      await act(async () => {
        sendBtn.click()
        sendBtn.click()
        await Promise.resolve()
      })
      expect(run).toHaveBeenCalledTimes(1)
      await act(async () => { releaseRun(); await Promise.resolve() })
      // BUG-829: post-submit success feedback remains visible directly in cultivation tab after form closes
      expect(host.querySelector('[data-hq-request-signoff-form="ceo"]')).toBeNull()
      expect(host.querySelector('[data-hq-signoff-feedback]')?.textContent ?? '').toContain('SENT-ONCE')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})


// 负例留证 2026-12-21：BUG-864 —— Bucket 3 采纳/拒绝固定发 primaryId，异席本地 CEO 会话被主机拒。
describe('BUG-864：Bucket 3 路由到 self 席位', () => {
  it('BUG-864：primary 为 vp-eng 时采纳/拒绝仍发往 self=ceo 会话', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const viewerSeatsStore = createViewerSeatsStore()
    expect(viewerSeatsStore.applyText(JSON.stringify({
      enabled: true, self: 'ceo', seats: { 'vp-eng': { mode: 'local' } },
    }))).toBe(true)
    const calls: Array<{ readonly sid: string; readonly line: string }> = []
    const cultivationActions = (sid: SessionId) => ({
      run: async (line: string) => { calls.push({ sid: String(sid), line }); return { ok: true as const, text: `ok: ${line}` } },
    })
    const inboxJson = JSON.stringify({
      v: 1, lastNoticeSeq: 0, dutyAnswered: [], outboundSuggestions: [], signoffRequests: [], corrections: [],
      suggestions: [{
        hubMessageId: 'm-864', suggestionId: 's-864', fromSeat: 'vp-eng', expectation: 'Lead with cash',
        body: 'Check runway', chairmanPinned: false, localRecordId: 'rec-864', status: 'open', createdAt: '2026-12-21T00:00:00Z',
      }],
    })
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => (
      path === '.dsh-company/collaboration-inbox.json'
        ? { ok: true as const, eof: true, text: inboxJson }
        : { ok: false as const, reason: 'missing' }
    ))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(), openSession: vi.fn(),
          useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) => sel({
            byId: {
              's-ceo': { id: 's-ceo', cwd: '/ws', blank: false, projectionValues: { agentPreset: 'ceo' } },
              's-vp-eng': { id: 's-vp-eng', cwd: '/ws', blank: false, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'vp-eng' } },
            },
            projectionsBySession: {},
          }),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions,
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readWorkspaceFile,
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(), startupStore: createStartupStore(),
          loadStartup: vi.fn(async () => {}), saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          viewerSeatsStore, renderSlot: () => null, SessionProvider: passthroughSessionProvider,
        })))
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      const adopt = host.querySelector('[data-hq-suggestion-adopt="rec-864"]') as HTMLButtonElement | null
      expect(adopt).not.toBeNull()
      await act(async () => { adopt!.click(); await Promise.resolve() })
      expect(calls[0]?.sid).toBe('s-ceo')
      expect(calls[0]?.line).toContain('/cultivation adopt rec-864')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-23：BUG-1047 —— runBucketAction 无 catch，RPC reject 时吞错且抛 unhandled rejection；
  // BUG-1049 —— HQ 列表手写对象展开导致 liveValues 中 undefined 键覆盖 summaryValues 的 companySessionPulse。
  it('BUG-1047：治理动作 RPC reject 时写入可读错误提示且不抛 unhandled rejection', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const viewerSeatsStore = createViewerSeatsStore()
    expect(viewerSeatsStore.applyText(JSON.stringify({
      enabled: true, self: 'ceo', seats: { 'vp-eng': { mode: 'local' } },
    }))).toBe(true)
    const cultivationActions = () => ({
      run: async () => { throw new Error('bucket rpc down') },
    })
    const inboxJson = JSON.stringify({
      v: 1, lastNoticeSeq: 0, dutyAnswered: [], outboundSuggestions: [], signoffRequests: [], corrections: [],
      suggestions: [{
        hubMessageId: 'm-1047', suggestionId: 's-1047', fromSeat: 'vp-eng', expectation: 'Lead with cash',
        body: 'Check runway', chairmanPinned: false, localRecordId: 'rec-1047', status: 'open', createdAt: '2026-12-23T00:00:00Z',
      }],
    })
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => (
      path === '.dsh-company/collaboration-inbox.json'
        ? { ok: true as const, eof: true, text: inboxJson }
        : { ok: false as const, reason: 'missing' }
    ))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(), openSession: vi.fn(),
          useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) => sel({
            byId: {
              's-ceo': {
                id: 's-ceo', cwd: '/ws', blank: false, retainedBy: { mainView: 1 },
                projectionValues: { agentPreset: 'ceo', companySessionPulse: { delegationCount: 1, presentedCount: 0, revision: 1 } },
              },
            },
            projectionsBySession: {
              's-ceo': { values: { agentPreset: 'ceo', companySessionPulse: undefined } },
            },
          }),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions,
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readWorkspaceFile,
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(), startupStore: createStartupStore(),
          loadStartup: vi.fn(async () => {}), saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          viewerSeatsStore, renderSlot: () => null, SessionProvider: passthroughSessionProvider,
        })))
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      // BUG-1049：liveValues 里的 undefined 不得抹掉 summaryValues 的 companySessionPulse（否则 s-ceo 退化为 normal 隐藏）。
      expect(host.querySelector('[data-hq-initiative-stage="initiative"]')).not.toBeNull()
      const adopt = host.querySelector('[data-hq-suggestion-adopt="rec-1047"]') as HTMLButtonElement | null
      expect(adopt).not.toBeNull()
      await act(async () => { adopt!.click(); await Promise.resolve(); await Promise.resolve() })
      expect(host.textContent).toContain('bucket rpc down')
      expect(adopt!.disabled).toBe(false)
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-23：BUG-1048 —— HqCultivationWorkshop isKnownCultivationRef 分支打开失败未释放 retain 引用。
  it('BUG-1048：工坊 isKnownCultivationRef 分支打开失败时释放 SessionReference', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    hqStore.selectCultivationRole('ceo')
    const release = vi.fn()
    const retain = vi.fn(() => ({
      id: 's-known' as SessionId,
      ready: Promise.reject(new Error('open known boom')),
      release,
    }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useCultivationRole: (sel: (v: string | null) => unknown) => sel(hqStore.cultivationRole.getSnapshot()),
          selectCultivationRole: (next: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(next) },
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(), openSession: vi.fn(),
          useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) => sel({
            byId: {
              's-known': {
                id: 's-known', cwd: '/ws', blank: false, title: '[培养工坊] CEO',
                retainedBy: { mainView: 1 },
                projectionValues: { agentPreset: 'ceo' },
              },
            },
            projectionsBySession: {},
          }),
          sessions: { retain, create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: async () => ({ ok: true as const, text: '' }) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(), startupStore: createStartupStore(),
          loadStartup: vi.fn(async () => {}), saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          viewerSeatsStore: createViewerSeatsStore(),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
      expect(retain).toHaveBeenCalledTimes(1)
      expect(release).toHaveBeenCalledTimes(1)
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  // 负例留证 2026-12-23：L1 盲审 Blocker 3 —— 桶动作在途时 duty-correct-toggle 与 request-signoff 必须 disabled，防止清掉 busy 态与新草稿。
  it('bucket RPC 在途时 duty-correct-toggle 与 request-signoff 按钮保持禁用且不覆盖 busy 状态', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const viewerSeatsStore = createViewerSeatsStore()
    expect(viewerSeatsStore.applyText(JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: {
        ceo: { mode: 'local' },
        cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' },
      },
    }))).toBe(true)
    let resolveRpc: (value: { ok: true; text: string }) => void = () => {}
    const run = vi.fn(() => new Promise<{ ok: true; text: string }>((resolve) => { resolveRpc = resolve }))
    const inboxJson = JSON.stringify({
      v: 1,
      lastNoticeSeq: 1,
      dutyAnswered: [
        {
          consultId: 'c-busy',
          dutySessionId: 'duty-cfo-g1',
          fromSeat: 'cfo',
          threadKey: 't-busy',
          promptSummary: 'Q',
          replySummary: 'A',
          status: 'tier1-answered',
          updatedAt: '2026-12-23T00:00:00.000Z',
        },
      ],
      suggestions: [
        {
          hubMessageId: 'm-busy',
          suggestionId: 'sg-busy',
          fromSeat: 'cfo',
          expectation: 'Rule',
          body: 'B',
          chairmanPinned: false,
          localRecordId: 'rec-busy',
          status: 'open',
          createdAt: '2026-12-23T00:00:00.000Z',
        },
      ],
      outboundSuggestions: [],
      signoffRequests: [],
      corrections: [],
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const render = () => act(async () => {
      root.render(createElement(CompanyHqPage, hqPageProps({
        t: makeT(zh),
        useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
        useCultivationRole: (sel: (v: string | null) => unknown) => sel(hqStore.cultivationRole.getSnapshot()),
        selectCultivationRole: (next: Parameters<typeof hqStore.selectCultivationRole>[0]) => { hqStore.selectCultivationRole(next) },
        useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
        selectSection: (s: HqSection) => { hqStore.select(s) },
        returnToChat: vi.fn(), openSession: vi.fn(),
        useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) => sel({
          byId: { 's-ceo': { id: 's-ceo', cwd: '/ws', blank: false, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } } },
          projectionsBySession: {},
        }),
        sessions: { retain: vi.fn(), create: vi.fn() },
        cultivationFiles: emptyCultivationFiles(),
        cultivationActions: () => ({ run }),
        followEvents: async function* () {},
        readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
        readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
        readWorkspaceFile: vi.fn(async (_sid: SessionId, rel: string) => (
          rel.endsWith('collaboration-inbox.json')
            ? { ok: true as const, eof: true, text: inboxJson }
            : { ok: false as const, reason: 'missing' }
        )),
        contextSources: vi.fn(emptyContextSources),
        openContext: vi.fn(async () => ({ ok: true as const })),
        openFinal: vi.fn(), startupStore: createStartupStore(),
        loadStartup: vi.fn(async () => {}), saveStartup: vi.fn(async () => ({ ok: true as const })),
        resetStartup: vi.fn(async () => ({ ok: true as const })),
        viewerSeatsStore,
        renderSlot: () => null,
        SessionProvider: passthroughSessionProvider,
      })))
    })
    try {
      await render()
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)) })
      const adoptBtn = host.querySelector('[data-hq-suggestion-adopt="rec-busy"]') as HTMLButtonElement
      const correctToggle = host.querySelector('[data-hq-duty-correct-toggle="c-busy"]') as HTMLButtonElement
      expect(adoptBtn).not.toBeNull()
      expect(correctToggle).not.toBeNull()
      await act(async () => { adoptBtn.click() })
      expect(correctToggle.disabled).toBe(true)

      hqStore.select('cultivation')
      await render()
      const signoffBtn = host.querySelector('[data-hq-request-signoff="cfo"]') as HTMLButtonElement
      expect(signoffBtn).not.toBeNull()
      expect(signoffBtn.disabled).toBe(true)

      await act(async () => { resolveRpc({ ok: true, text: 'ok' }); await Promise.resolve() })
      expect(signoffBtn.disabled).toBe(false)
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})

// 2026-12-25 覆盖率补齐：HQ focus 意图在非 strategy 分区被清；无主会话时 strategy 锚点未挂载则保留意图；
// readPolicyLines 在而 readCompanyDoc 缺席时 charter 走 unavailable 空态。
describe('2026-12-25 coverage：focus 清理与 charter 缺失分支', () => {
  it('focus 意图在非 strategy 分区被清；strategy 无主会话时锚点缺席不清意图', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    hqStore.requestFocus('strategy-panel')
    const clearHqFocus = vi.fn(() => { hqStore.clearFocus() })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const props = () => hqPageProps({
      t: makeT(zh),
      useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
      useHqFocus: <S>(sel: (v: HqFocusIntent | null) => S) => sel(hqStore.focusTarget.getSnapshot()),
      clearHqFocus,
      useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
      selectSection: (s: HqSection) => { hqStore.select(s) },
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      startRoleSession: vi.fn(),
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
    try {
      await act(async () => { root.render(createElement(CompanyHqPage, props())) })
      expect(clearHqFocus).toHaveBeenCalled()
      expect(hqStore.focusTarget.getSnapshot()).toBeNull()

      hqStore.select('strategy')
      hqStore.requestFocus('strategy-panel')
      await act(async () => { root.render(createElement(CompanyHqPage, props())) })
      expect(clearHqFocus).toHaveBeenCalledTimes(1)
      expect(hqStore.focusTarget.getSnapshot()).not.toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('readPolicyLines 在而 readCompanyDoc 缺席 ⇒ charter 空态、红线仍加载', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('strategy')
    const sessionsState = {
      byId: { 'lead-a': { id: 'lead-a' as SessionId, origin: 'human', cwd: '/ws', updatedAt: 100, retainedBy: { mainView: 1 } } },
      projectionsBySession: {},
    }
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          readPolicyLines: vi.fn(async () => ({ ok: true as const, text: '- **红线 1**：毛利不低于 25%\n', eof: true })),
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
        await Promise.resolve()
        await Promise.resolve()
      })
      const charter = host.querySelector('[data-hq-charter-card]')
      expect(charter).not.toBeNull()
      expect(charter?.textContent).toContain(zh['hq.charter.unreadable'])
      expect(host.querySelector('[data-hq-policy-lines-card]')?.textContent).toContain('红线 1')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  const createSharedStub = (initial: SharedHistorySnapshot) => {
    let current = initial
    const listeners = new Set<() => void>()
    return {
      getSnapshot: () => current,
      subscribe: (fn: () => void) => {
        listeners.add(fn)
        return () => { listeners.delete(fn) }
      },
      set: (next: SharedHistorySnapshot) => {
        current = next
        for (const fn of Array.from(listeners)) fn()
      },
    }
  }

  it('sharedHistory 覆盖当前工作区时 HQ 零次调用 pageHistory 并渲染共享历史项与 4 类边界提示；不匹配时回退本地扫描', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const sessionsState = {
      byId: { 'lead-a': { id: 'lead-a' as SessionId, origin: 'human', cwd: '/ws/a', updatedAt: 100, retainedBy: { mainView: 1 } } },
      projectionsBySession: { 'lead-a': { values: { agentPreset: 'ceo' } } },
    }
    const pageHistory = vi.fn(async ({ throughSeq }: { throughSeq: number }) => {
      if (throughSeq === Number.MAX_SAFE_INTEGER) {
        return { ok: true as const, value: { records: [{ event: { seq: 1 } }], hasMore: false } }
      }
      return {
        ok: true as const,
        value: {
          records: [
            { event: { seq: 1, type: 'approval/asked', time: 50, data: { id: 'apr-fallback', toolName: 'bash', reason: 'Fallback scan item' } } },
          ],
          hasMore: false,
        },
      }
    })
    const sharedHistory = createSharedStub({
      cwd: '/ws/a',
      ready: true,
      items: [
        {
          kind: 'approval',
          who: 'lead-a',
          what: 'Shared approval item',
          time: 10,
          jumpTo: 'lead-a',
          id: 'apr-shared-1',
        },
      ],
      boundary: {
        candidatesCapped: 3,
        candidatesTotal: 23,
        asksCapped: 2,
        failed: 1,
        window: 'some',
      },
    })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const renderHq = () => createElement(CompanyHqPage, hqPageProps({
      t: makeT(zh),
      useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
      useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
      selectSection: (next: HqSection) => { hqStore.select(next) },
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
      sessions: { retain: vi.fn(), create: vi.fn() },
      cultivationFiles: emptyCultivationFiles(),
      cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
      followEvents: async function* () {},
      readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
      readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
      contextSources: vi.fn(emptyContextSources),
      openContext: vi.fn(async () => ({ ok: true as const })),
      openFinal: vi.fn(),
      pageHistory,
      sharedHistory,
      startupStore: createStartupStore(),
      loadStartup: vi.fn(async () => {}),
      saveStartup: vi.fn(async () => ({ ok: true as const })),
      resetStartup: vi.fn(async () => ({ ok: true as const })),
      renderSlot: () => null,
      SessionProvider: passthroughSessionProvider,
    }))
    try {
      await act(async () => {
        root.render(renderHq())
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(pageHistory).not.toHaveBeenCalled()
      expect(host.textContent).toContain('Shared approval item')
      expect(host.textContent).toContain(zh['attention.candidatesCapped'].replace('{count}', '3'))
      expect(host.textContent).toContain(zh['attention.asksCapped'].replace('{count}', '2').replace('{limit}', String(ASKS_CAP)))
      expect(host.textContent).toContain(zh['attention.historyFailedOne'])
      expect(host.textContent).toContain(zh['attention.historyWindow'].replace('{count}', String(HISTORY_PAGE_MESSAGES)))
      expect(host.querySelector('[data-hq-pending-badge]')?.textContent).toBe('1+')

      // cwd 不匹配时应回退到本地 pageHistory 扫描
      await act(async () => {
        sharedHistory.set({
          cwd: '/ws/other',
          ready: true,
          items: [],
          boundary: { candidatesCapped: 0, candidatesTotal: 0, asksCapped: 0, failed: 0, window: 'none' },
        })
        await new Promise(resolve => setTimeout(resolve, 0))
      })
      expect(pageHistory).toHaveBeenCalled()
      expect(host.textContent).toContain('Fallback scan item')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('sharedHistory 覆盖状态 false→true→false 切换时清空本地 historyState 与 lastIdsKeyRef，不闪现旧审批', async () => {
    const emptyBoundary = { candidatesCapped: 0, candidatesTotal: 0, asksCapped: 0, failed: 0, window: 'none' as const }
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const sessionsState = {
      byId: { s1: { id: 's1' as SessionId, origin: 'human', cwd: '/ws/a', updatedAt: 100, retainedBy: { mainView: 1 } } },
      projectionsBySession: { s1: { values: { agentPreset: 'ceo' } } },
    }
    let pendingFallback = false
    const pageHistory = vi.fn(async ({ throughSeq }: { throughSeq: number }) => {
      if (pendingFallback) return await new Promise<never>(() => {})
      if (throughSeq === Number.MAX_SAFE_INTEGER) {
        return { ok: true as const, value: { records: [{ event: { seq: 1 } }], hasMore: false } }
      }
      return {
        ok: true as const,
        value: {
          records: [
            {
              event: {
                seq: 1,
                type: 'approval/asked',
                time: 50,
                data: { id: 'apr-stale', toolName: 'bash', reason: 'Stale fallback approval' },
              },
            },
          ],
          hasMore: false,
        },
      }
    })
    const sharedHistory = createSharedStub({ cwd: '/ws/other', ready: true, items: [], boundary: emptyBoundary })
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          pageHistory,
          sharedHistory,
          startupStore: createStartupStore(),
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
        await new Promise(resolve => setTimeout(resolve, 0))
      })
      expect(host.textContent).toContain('Stale fallback approval')
      const callsAfterFirstFallback = pageHistory.mock.calls.length

      // 切到 sharedHistory 覆盖状态（true）
      await act(async () => {
        sharedHistory.set({ cwd: '/ws/a', ready: true, items: [], boundary: emptyBoundary })
        await Promise.resolve()
      })
      expect(host.textContent).not.toContain('Stale fallback approval')

      // 切回不匹配（false）且新扫描挂起：不得闪现上一轮本地历史审批
      pendingFallback = true
      await act(async () => {
        sharedHistory.set({ cwd: '/ws/other', ready: true, items: [], boundary: emptyBoundary })
        await Promise.resolve()
      })
      expect(pageHistory.mock.calls.length).toBeGreaterThan(callsAfterFirstFallback)
      expect(host.textContent).not.toContain('Stale fallback approval')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('registerWaveS3Ux 透传 sharedHistory 到 main 槽 inject()', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      harness.provideLayout(vi.fn())
      harness.provideSidebarRight({ initialMounted: 's1' as SessionId, onOpenResource: vi.fn() })
      ;(harness.ctx as { provide(name: string, impl: unknown): void }).provide('uiWorkspace', {
        openSession: vi.fn(),
        startSession: vi.fn(),
      })
      harness.remote.provideNamespaces({
        session: { follow: async function* () {} },
        workspaceFiles: { read: async () => ({ ok: true, value: { text: '', eof: true } }) },
        commands: { execute: async () => ({ ok: true }) },
      })
      await harness.runtime.declare({
        'sidebar.panellist': { kind: 'list', scope: 'root' },
        main: { kind: 'keyed', scope: 'root' },
      })
      const sharedHistory = {
        getSnapshot: () => ({
          cwd: undefined,
          ready: false,
          items: [],
          boundary: { candidatesCapped: 0, candidatesTotal: 0, asksCapped: 0, failed: 0, window: 'none' as const },
        }),
        subscribe: () => () => {},
      }
      await harness.mountPlugin((ctx) => {
        registerWaveS3Ux(ctx, {
          attention: createAttentionRegistry(),
          startupStore: createStartupStore(),
          createStartupHandlers,
          hqViews: HQ_VIEWS,
          toastSource: createCompanyToastSource(),
          sharedHistory,
        })
      })
      const injected = harness.slotEntries('main')[0]?.inject?.() as { sharedHistory?: unknown }
      expect(injected.sharedHistory).toBe(sharedHistory)
    } finally {
      await harness.dispose()
    }
  })
})

// 负例留证 2026-12-27：HQ 把 historyCandidates ok:false（primary cwd 未解析）压成 total=0 → 绝对「当前没有需要你拍板的事项」+ 无边界提示
// （BUG-1197 用例红）；带 workspaceUnknown 边界后绿。BUG-1197
describe('BUG-1197：HQ 的 workspace-unknown 边界不得压成绝对 0', () => {
  it('primary cwd 未解析时渲染「工作区还没就绪」边界且不说「当前没有需要你拍板的事项」', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const unknownState = {
      byId: { 'lead-x': { id: 'lead-x' as SessionId, origin: 'human', updatedAt: 100, retainedBy: { mainView: 1 } } },
      projectionsBySession: {},
    }
    const knownState = {
      byId: { 'lead-x': { id: 'lead-x' as SessionId, origin: 'human', cwd: '/ws/a', updatedAt: 100, retainedBy: { mainView: 1 } } },
      projectionsBySession: {},
    }
    let sessionsState: typeof unknownState | typeof knownState = unknownState
    const pageHistory = vi.fn(async ({ throughSeq }: { throughSeq: number }) => ({
      ok: true as const,
      value: {
        records: throughSeq === Number.MAX_SAFE_INTEGER ? [{ event: { seq: 1 } }] : [],
        hasMore: false,
      },
    }))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const render = () => createElement(CompanyHqPage, hqPageProps({
      t: makeT(zh),
      useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
      useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
      selectSection: (next: HqSection) => { hqStore.select(next) },
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      useSessions: <S>(sel: (v: typeof unknownState) => S) => sel(sessionsState),
      sessions: { retain: vi.fn(), create: vi.fn() },
      cultivationFiles: emptyCultivationFiles(),
      cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
      followEvents: async function* () {},
      readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
      readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
      contextSources: vi.fn(emptyContextSources),
      openContext: vi.fn(async () => ({ ok: true as const })),
      openFinal: vi.fn(),
      pageHistory,
      startupStore: createStartupStore(),
      loadStartup: vi.fn(async () => {}),
      saveStartup: vi.fn(async () => ({ ok: true as const })),
      resetStartup: vi.fn(async () => ({ ok: true as const })),
      renderSlot: () => null,
      SessionProvider: passthroughSessionProvider,
    }))
    try {
      await act(async () => {
        root.render(render())
        await Promise.resolve()
        await Promise.resolve()
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(host.textContent).toContain(zh['attention.historyWorkspaceUnknown'])
      expect(host.textContent).not.toContain(zh['hq.pendingEmpty'])

      // 负控：cwd 已解析、扫描为空 → 正常空态且无 workspace-unknown 边界
      sessionsState = knownState
      await act(async () => {
        root.render(render())
        await Promise.resolve()
        await Promise.resolve()
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(host.textContent).toContain(zh['hq.pendingEmpty'])
      expect(host.textContent).not.toContain(zh['attention.historyWorkspaceUnknown'])
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})

// B3 回归组：HQ 跨 scope 状态、错误态、截断、fromSeat 本地化与 self 席位路由。
// 负例留证 2026-12-27：charterScopeKey 切换不清三份读模型 → 旧盘 inbox 挂在新盘 HQ，BUG-1189 用例红；切 scope 先清后绿。BUG-1189
// 负例留证 2026-12-27：scope 切换不重置 rulesFilterRole → 新盘规矩被旧筛选遮空，BUG-1198 用例红；重置为 all 后绿。BUG-1198
// 负例留证 2026-12-27：multi-node self 席位动作默认 primaryId（主视图 vp-eng）→ 记错 proposerRole，BUG-1194 用例红；走 selfSessionId 后绿。BUG-1194
// 负例留证 2026-12-27：CharterLoadState 不带 companyRes.eof → 200 行截断无提示，BUG-1190 用例红；带 charterTruncated 后绿。BUG-1190
// 负例留证 2026-12-27：坏 JSON inbox 用宽松 parseCollaborationInbox 折空 → 无 inboxProblem 且仍渲染空桶，BUG-1195 用例红；用严格结果后绿。BUG-1195
// 负例留证 2026-12-27：bucket1 fromSeat 直接渲染裸 role id `ceo`，BUG-1191 用例红；走 roleText 后绿。BUG-1191
describe('B3 · HQ 跨 scope 状态、错误态与席位路由（BUG-1189/1198/1194/1190/1195/1191）', () => {
  const EMPTY_INBOX = JSON.stringify({
    v: 1, lastNoticeSeq: 0, dutyAnswered: [], suggestions: [], outboundSuggestions: [], signoffRequests: [], corrections: [],
  })
  const makeInbox = (summary: string): string => JSON.stringify({
    v: 1,
    lastNoticeSeq: 1,
    dutyAnswered: [{
      consultId: 'c-needs', dutySessionId: 'duty-needs-1', fromSeat: 'ceo', threadKey: 't1',
      promptSummary: summary, replySummary: '', status: 'needs-owner', updatedAt: '2026-12-19T01:00:00Z',
    }],
    suggestions: [], outboundSuggestions: [], signoffRequests: [], corrections: [],
  })

  const makeMultiNodeViewer = (): ReturnType<typeof createViewerSeatsStore> => {
    const store = createViewerSeatsStore()
    expect(store.applyText(JSON.stringify({
      enabled: true,
      self: 'cfo',
      seats: { ceo: { mode: 'remote', node: 'ceo-1', url: 'http://127.0.0.1:4100' }, cfo: { mode: 'local' } },
    }))).toBe(true)
    return store
  }

  it('BUG-1189：切换主会话/工作区后旧盘四桶收件箱立即消失（新读在途也不挂旧条目）', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const viewerSeatsStore = makeMultiNodeViewer()
    let pending = false
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
      if (path !== '.dsh-company/collaboration-inbox.json') return { ok: false as const, reason: 'missing' }
      if (pending) return await new Promise<never>(() => {})
      return { ok: true as const, eof: true, text: makeInbox('OLD WORKSPACE ITEM') }
    })
    const s1 = { id: 's1' as SessionId, cwd: '/ws/a', blank: false, projectionValues: { agentPreset: 'cfo' } }
    const s2 = { id: 's2' as SessionId, cwd: '/ws/b', blank: false, projectionValues: { agentPreset: 'cfo' } }
    let state: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> } = { byId: { s1 }, projectionsBySession: {} }
    const { host, root } = await mountHq(createElement(CompanyHqPage, hqPageProps({
      t: makeT(zh),
      useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
      useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
      selectSection: (next: HqSection) => { hqStore.select(next) },
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      useSessions: <S>(sel: (v: typeof state) => S) => sel(state),
      sessions: { retain: vi.fn(), create: vi.fn() },
      cultivationFiles: emptyCultivationFiles(),
      cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
      followEvents: async function* () {},
      readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
      readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
      contextSources: vi.fn(emptyContextSources),
      openContext: vi.fn(async () => ({ ok: true as const })),
      openFinal: vi.fn(),
      viewerSeatsStore,
      readWorkspaceFile,
      startupStore: createStartupStore(),
      loadStartup: vi.fn(async () => {}),
      saveStartup: vi.fn(async () => ({ ok: true as const })),
      resetStartup: vi.fn(async () => ({ ok: true as const })),
      renderSlot: () => null,
      SessionProvider: passthroughSessionProvider,
    })))
    try {
      expect(host.querySelector('[data-hq-bucket="pending-questions"]')?.textContent).toContain('OLD WORKSPACE ITEM')
      pending = true
      state = { byId: { s2 }, projectionsBySession: {} }
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (next: HqSection) => { hqStore.select(next) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: <S>(sel: (v: typeof state) => S) => sel(state),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          viewerSeatsStore,
          readWorkspaceFile,
          startupStore: createStartupStore(),
          loadStartup: vi.fn(async () => {}),
          saveStartup: vi.fn(async () => ({ ok: true as const })),
          resetStartup: vi.fn(async () => ({ ok: true as const })),
          renderSlot: () => null,
          SessionProvider: passthroughSessionProvider,
        })))
        await Promise.resolve()
      })
      expect(host.querySelector('[data-hq-bucket="pending-questions"]')?.textContent ?? '').not.toContain('OLD WORKSPACE ITEM')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('BUG-1191：多节点 bucket1 的 fromSeat 渲染本地化角色标签（CEO），不是裸 role id', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const viewerSeatsStore = makeMultiNodeViewer()
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) =>
      path === '.dsh-company/collaboration-inbox.json'
        ? { ok: true as const, eof: true, text: makeInbox('Need owner pricing approval') }
        : { ok: false as const, reason: 'missing' })
    const s = { id: 's-cfo' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'cfo' } }
    const { host, root } = await mountHq(createElement(CompanyHqPage, hqPageProps({
      t: makeT(zh),
      useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
      useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
      selectSection: (next: HqSection) => { hqStore.select(next) },
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
        sel({ byId: { 's-cfo': s }, projectionsBySession: {} }),
      sessions: { retain: vi.fn(), create: vi.fn() },
      cultivationFiles: emptyCultivationFiles(),
      cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
      followEvents: async function* () {},
      readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
      readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
      contextSources: vi.fn(emptyContextSources),
      openContext: vi.fn(async () => ({ ok: true as const })),
      openFinal: vi.fn(),
      viewerSeatsStore,
      readWorkspaceFile,
      startupStore: createStartupStore(),
      loadStartup: vi.fn(async () => {}),
      saveStartup: vi.fn(async () => ({ ok: true as const })),
      resetStartup: vi.fn(async () => ({ ok: true as const })),
      renderSlot: () => null,
      SessionProvider: passthroughSessionProvider,
    })))
    try {
      const bucket = host.querySelector('[data-hq-bucket="pending-questions"]')
      expect(bucket?.textContent).toContain('CEO')
      expect(bucket?.textContent).not.toContain('ceo')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('BUG-1195：坏 JSON inbox → inboxProblem 告警且不渲染四桶空态；合法 inbox 负控正常', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const viewerSeatsStore = makeMultiNodeViewer()
    let inboxText = '{"v":1,"lastNoticeSeq":3,'
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) =>
      path === '.dsh-company/collaboration-inbox.json'
        ? { ok: true as const, eof: true, text: inboxText }
        : { ok: false as const, reason: 'missing' })
    const s = { id: 's-cfo' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'cfo' } }
    const render = () => createElement(CompanyHqPage, hqPageProps({
      t: makeT(zh),
      useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
      useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
      selectSection: (next: HqSection) => { hqStore.select(next) },
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
        sel({ byId: { 's-cfo': s }, projectionsBySession: {} }),
      sessions: { retain: vi.fn(), create: vi.fn() },
      cultivationFiles: emptyCultivationFiles(),
      cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
      followEvents: async function* () {},
      readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
      readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
      contextSources: vi.fn(emptyContextSources),
      openContext: vi.fn(async () => ({ ok: true as const })),
      openFinal: vi.fn(),
      viewerSeatsStore,
      readWorkspaceFile,
      startupStore: createStartupStore(),
      loadStartup: vi.fn(async () => {}),
      saveStartup: vi.fn(async () => ({ ok: true as const })),
      resetStartup: vi.fn(async () => ({ ok: true as const })),
      renderSlot: () => null,
      SessionProvider: passthroughSessionProvider,
    }))
    const { host, root } = await mountHq(render())
    try {
      const alert = host.querySelector('[data-hq-inbox-problem]')
      expect(alert).not.toBeNull()
      expect(alert?.getAttribute('data-hq-inbox-problem')).toBe('malformed')
      expect(host.querySelector('[data-hq-bucket="pending-questions"]')).toBeNull()

      inboxText = EMPTY_INBOX
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(host.querySelector('[data-hq-inbox-problem]')).toBeNull()
      expect(host.querySelector('[data-hq-bucket="pending-questions"]')).not.toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('BUG-1190：company.md 读到 200 行上限（eof=false）显示截断提示；eof=true 负控无提示', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('strategy')
    let eof = false
    const sessionsState = {
      byId: { 'lead-a': { id: 'lead-a' as SessionId, origin: 'human', cwd: '/ws', updatedAt: 100, retainedBy: { mainView: 1 } } },
      projectionsBySession: {},
    }
    const render = () => createElement(CompanyHqPage, hqPageProps({
      t: makeT(zh),
      useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
      useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
      selectSection: (next: HqSection) => { hqStore.select(next) },
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
      sessions: { retain: vi.fn(), create: vi.fn() },
      cultivationFiles: emptyCultivationFiles(),
      cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
      followEvents: async function* () {},
      readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
      readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
      readCompanyDoc: vi.fn(async () => ({ ok: true as const, eof, text: '# 公司身份\n公司名: Acme\n产品名: Widget\n' })),
      readPolicyLines: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
      contextSources: vi.fn(emptyContextSources),
      openContext: vi.fn(async () => ({ ok: true as const })),
      openFinal: vi.fn(),
      startupStore: createStartupStore(),
      loadStartup: vi.fn(async () => {}),
      saveStartup: vi.fn(async () => ({ ok: true as const })),
      resetStartup: vi.fn(async () => ({ ok: true as const })),
      renderSlot: () => null,
      SessionProvider: passthroughSessionProvider,
    }))
    const { host, root } = await mountHq(render())
    try {
      expect(host.querySelector('[data-hq-charter-truncated]')).not.toBeNull()
      expect(host.querySelector('[data-hq-charter-card]')?.textContent).toMatch(/截断/)
      eof = true
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(host.querySelector('[data-hq-charter-truncated]')).toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('BUG-1198：scope 切换后 rulesFilterRole 重置为 all，新盘 CEO 规矩可见', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('strategy')
    const s1 = { id: 's1' as SessionId, origin: 'human', cwd: '/ws/a', updatedAt: 100, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } }
    const s2 = { id: 's2' as SessionId, origin: 'human', cwd: '/ws/b', updatedAt: 200, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } }
    let state: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> } = { byId: { s1 }, projectionsBySession: {} }
    const RECORD = ['---', 'schema: 2', 'kind: suggestion', 'targetRole: ceo', 'proposerRole: ceo', 'proposerKind: human', 'expectation: CEO-ONLY-RULE', 'status: adopted', 'methodSlug: ceo-rule', '---', '正文'].join('\n')
    const records: Record<string, Record<string, string>> = {
      s1: { 'ceo-rule.md': RECORD },
      s2: { 'ceo-rule2.md': RECORD },
    }
    const cultivationFiles = {
      listJournal: vi.fn(async () => []),
      readHead: vi.fn(async () => null),
      listRecords: vi.fn(async (sid: SessionId) => ({ ok: true as const, names: Object.keys(records[String(sid)] ?? {}) })),
      readRecordHead: vi.fn(async (sid: SessionId, path: string) => (records[String(sid)] ?? {})[path.split('/').at(-1) ?? ''] ?? null),
      readRecord: vi.fn(async (sid: SessionId, path: string) => {
        const text = (records[String(sid)] ?? {})[path.split('/').at(-1) ?? '']
        return text === undefined ? { ok: false as const, reason: 'unavailable' } : { ok: true as const, text, eof: true }
      }),
    }
    const render = () => createElement(CompanyHqPage, hqPageProps({
      t: makeT(zh),
      useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
      useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
      selectSection: (next: HqSection) => { hqStore.select(next) },
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      useSessions: <S>(sel: (v: typeof state) => S) => sel(state),
      sessions: { retain: vi.fn(), create: vi.fn() },
      cultivationFiles,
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
    }))
    const { host, root } = await mountHq(render())
    try {
      expect(host.textContent).toContain('CEO-ONLY-RULE')
      const pill = host.querySelector('[data-hq-rules-filter="cfo"]') as HTMLButtonElement
      await act(async () => { pill.click() })
      state = { byId: { s2 }, projectionsBySession: {} }
      await act(async () => { root.render(render()); await Promise.resolve() })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(host.querySelector('[data-hq-rules-filter="cfo"]')?.getAttribute('aria-pressed')).toBe('false')
      expect(host.textContent).toContain('CEO-ONLY-RULE')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('BUG-1194：multi-node 下 self=ceo、主视图=vp-eng 时 request-signoff 与 suggest 都走 self 席位会话', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('cultivation')
    const viewerSeatsStore = createViewerSeatsStore()
    expect(viewerSeatsStore.applyText(JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } },
    }))).toBe(true)
    const calls: Array<{ sid: string; line: string }> = []
    const openInlineCoaching = vi.fn()
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) =>
      path === '.dsh-company/collaboration-inbox.json'
        ? { ok: true as const, eof: true, text: EMPTY_INBOX }
        : { ok: false as const, reason: 'missing' })
    const sessions = {
      byId: {
        's-vp-eng': { id: 's-vp-eng', cwd: '/ws', blank: false, retainedBy: { mainView: 1 }, updatedAt: 200, projectionValues: { agentPreset: 'vp-eng' } },
        's-ceo': { id: 's-ceo', cwd: '/ws', blank: false, updatedAt: 100, projectionValues: { agentPreset: 'ceo' } },
      },
      projectionsBySession: {},
    }
    const { host, root } = await mountHq(createElement(CompanyHqPage, hqPageProps({
      t: makeT(zh),
      useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
      useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
      selectSection: (next: HqSection) => { hqStore.select(next) },
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      useSessions: <S>(sel: (v: typeof sessions) => S) => sel(sessions),
      sessions: { retain: vi.fn(), create: vi.fn() },
      cultivationFiles: emptyCultivationFiles(),
      cultivationActions: (sid: SessionId) => ({
        run: async (line: string) => { calls.push({ sid: String(sid), line }); return { ok: true as const, text: `ok: ${line}` } },
      }),
      followEvents: async function* () {},
      readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
      readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
      contextSources: vi.fn(emptyContextSources),
      openContext: vi.fn(async () => ({ ok: true as const })),
      openFinal: vi.fn(),
      viewerSeatsStore,
      readWorkspaceFile,
      openInlineCoaching,
      startupStore: createStartupStore(),
      loadStartup: vi.fn(async () => {}),
      saveStartup: vi.fn(async () => ({ ok: true as const })),
      resetStartup: vi.fn(async () => ({ ok: true as const })),
      renderSlot: () => null,
      SessionProvider: passthroughSessionProvider,
    })))
    try {
      const openForm = host.querySelector('[data-hq-request-signoff="cfo"]') as HTMLButtonElement
      expect(openForm).not.toBeNull()
      await act(async () => { openForm.click() })
      const fillFields = async (entries: readonly (readonly [string, string])[]): Promise<void> => {
        for (const [selector, value] of entries) {
          const field = host.querySelector(selector) as HTMLInputElement
          await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(field, value)
            field.dispatchEvent(new Event('input', { bubbles: true }))
          })
        }
      }
      await fillFields([
        ['[data-hq-request-signoff-line="cfo"]', 'Margin'],
        ['[data-hq-request-signoff-summary="cfo"]', 'Approve beta'],
      ])
      const send = host.querySelector('[data-hq-request-signoff-send="cfo"]') as HTMLButtonElement
      await act(async () => { send.click(); await Promise.resolve() })
      expect(calls[0]?.sid).toBe('s-ceo')

      const suggest = host.querySelector('[data-hq-suggest-role="cfo"]') as HTMLButtonElement
      await act(async () => { suggest.click() })
      expect(openInlineCoaching).toHaveBeenCalled()
      expect((openInlineCoaching.mock.calls[0]?.[0] as { sessionId?: string } | undefined)?.sessionId).toBe('s-ceo')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('readStoredWorkshopSessionIds 遇非 SecurityError 的 localStorage 异常时记录告警并返回空表', () => {
    const warnings: string[] = []
    const origWarn = console.warn
    const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        get length() { throw new Error('storage corrupted') },
        key: () => null,
        getItem: () => null,
      },
      configurable: true,
    })
    try {
      expect(readStoredWorkshopSessionIds()).toEqual([])
      expect(warnings.some(msg => msg.includes('workshop-sessions') && msg.includes('storage corrupted'))).toBe(true)
    } finally {
      console.warn = origWarn
      if (origDesc !== undefined) Object.defineProperty(globalThis, 'localStorage', origDesc)
      else Reflect.deleteProperty(globalThis, 'localStorage')
    }
  })

  it('hq-loaders 与 history-scan 遇到 Promise reject 时记录告警并安全降级', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const viewerSeatsStore = createViewerSeatsStore()
    expect(viewerSeatsStore.applyText(JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } },
    }))).toBe(true)
    const warnings: string[] = []
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => {
      warnings.push(args.map(String).join(' '))
    })
    const historySpy = vi.spyOn(attentionHistoryModule, 'readPendingAcrossSessions')
      .mockRejectedValueOnce(new Error('history boom'))
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    const session = { id: 's-1' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'ceo' } }
    try {
      await act(async () => {
        root.render(createElement(CompanyHqPage, hqPageProps({
          t: makeT(zh),
          useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
          useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
          selectSection: (s: HqSection) => { hqStore.select(s) },
          returnToChat: vi.fn(),
          openSession: vi.fn(),
          useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
            sel({ byId: { 's-1': session }, projectionsBySession: {} }),
          sessions: { retain: vi.fn(), create: vi.fn() },
          cultivationFiles: emptyCultivationFiles(),
          cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
          followEvents: async function* () {},
          readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
          readWorkspaceFile: vi.fn(() => Promise.reject(new Error('ws read boom'))),
          readCompanyDoc: vi.fn(() => Promise.reject(new Error('charter boom'))),
          readPolicyLines: vi.fn(() => Promise.reject(new Error('policy boom'))),
          pageHistory: vi.fn(async () => ({ ok: true as const, value: { records: [], hasMore: false } })),
          contextSources: vi.fn(emptyContextSources),
          openContext: vi.fn(async () => ({ ok: true as const })),
          openFinal: vi.fn(),
          viewerSeatsStore,
        })))
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
      expect(warnings.some(msg => msg.includes('company:hq history-scan'))).toBe(true)
      expect(warnings.some(msg => msg.includes('company:hq role-interface'))).toBe(true)
      expect(warnings.some(msg => msg.includes('company:hq collaboration-inbox'))).toBe(true)
      expect(warnings.some(msg => msg.includes('company:hq collaboration-pulse'))).toBe(true)
      expect(warnings.some(msg => msg.includes('company:hq charter'))).toBe(true)
      expect(warnings.some(msg => msg.includes('company:hq policy-lines'))).toBe(true)
    } finally {
      historySpy.mockRestore()
      warnSpy.mockRestore()
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('W1A：collaboration-pulse.json 截断（eof=false）渲染 [data-hq-pulse-truncated]；publicTitlesCapped>0 触发 interface 截断提示', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const viewerSeatsStore = makeMultiNodeViewer()
    const cappedInterfaceMd = [
      '---',
      'role: cfo',
      'adoptedRules: 105',
      'publicTitlesCapped: 5',
      '---',
      '',
      '# Role interface card: cfo',
      '',
      '## Public titles',
      '',
      '- Rule 1',
    ].join('\n')
    let pulseEof = false
    const s = { id: 's-cfo' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'cfo' } }
    const render = () => createElement(CompanyHqPage, hqPageProps({
      t: makeT(zh),
      useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
      useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
      selectSection: (next: HqSection) => { hqStore.select(next) },
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
        sel({ byId: { 's-cfo': s }, projectionsBySession: {} }),
      sessions: { retain: vi.fn(), create: vi.fn() },
      cultivationFiles: emptyCultivationFiles(),
      cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
      followEvents: async function* () {},
      readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
      readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
      readWorkspaceFile: vi.fn(async (_sid: SessionId, path: string) => {
        if (path === '.dsh-company/collaboration-pulse.json') {
          return { ok: true as const, eof: pulseEof, text: JSON.stringify({ enabled: true, finalDocs: 2, seats: [] }) }
        }
        if (path === '.dsh-company/kb/cfo/interface.md') {
          return { ok: true as const, eof: true, text: cappedInterfaceMd }
        }
        if (path === '.dsh-company/collaboration-inbox.json') {
          return { ok: true as const, eof: true, text: EMPTY_INBOX }
        }
        return { ok: false as const, reason: 'missing' }
      }),
      contextSources: vi.fn(emptyContextSources),
      openContext: vi.fn(async () => ({ ok: true as const })),
      openFinal: vi.fn(),
      viewerSeatsStore,
      startupStore: createStartupStore(),
      loadStartup: vi.fn(async () => {}),
      saveStartup: vi.fn(async () => ({ ok: true as const })),
      resetStartup: vi.fn(async () => ({ ok: true as const })),
      renderSlot: () => null,
      SessionProvider: passthroughSessionProvider,
    }))
    const { host, root } = await mountHq(render())
    try {
      expect(host.querySelector('[data-hq-pulse-truncated]')).not.toBeNull()
      expect(host.querySelector<HTMLButtonElement>('[data-hq-pulse-toggle]')?.disabled).toBe(true)
      hqStore.select('cultivation')
      await act(async () => { root.render(render()); await Promise.resolve() })
      expect(host.querySelector('[data-hq-interface-truncated="cfo"]')).toBeNull()
      expect(host.querySelector('[data-hq-interface-titles-capped="cfo"]')?.textContent).toContain('5')

      hqStore.select('overview')
      pulseEof = true
      await act(async () => { root.render(render()); window.dispatchEvent(new Event('focus')) })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(host.querySelector('[data-hq-pulse-truncated]')).toBeNull()
      expect(host.querySelector<HTMLButtonElement>('[data-hq-pulse-toggle]')?.disabled).toBe(false)
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('C1: blank primary session is not scanned and stored/titled workshop sessions keep sharedHistory active', async () => {
    const storageKey = 'dsh-company-hq-cultivation:lead-a:cfo'
    localStorage.setItem(storageKey, 'ws-stored')
    const emptyBoundary = { candidatesCapped: 0, candidatesTotal: 0, asksCapped: 0, failed: 0, window: 'none' as const }
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const pageHistory = vi.fn(async () => ({ ok: true as const, value: { records: [], hasMore: false } }))
    const sharedSnap: SharedHistorySnapshot = { cwd: '/ws/a', ready: true, items: [], boundary: emptyBoundary }
    const sharedHistory: {
      getSnapshot: () => SharedHistorySnapshot
      subscribe: (fn: () => void) => () => void
    } = {
      getSnapshot: () => sharedSnap,
      subscribe: () => () => {},
    }
    const sessionsState = {
      byId: {
        'lead-a': { id: 'lead-a' as SessionId, origin: 'human', cwd: '/ws/a', updatedAt: 100, blank: true, retainedBy: { mainView: 1 } },
        'ws-stored': { id: 'ws-stored' as SessionId, origin: 'human', cwd: '/ws/a', updatedAt: 90 },
      },
      projectionsBySession: { 'lead-a': { values: { agentPreset: 'ceo' } } },
    }
    const render = (sh: typeof sharedHistory | undefined) => createElement(CompanyHqPage, hqPageProps({
      t: makeT(zh),
      useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
      useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
      selectSection: (next: HqSection) => { hqStore.select(next) },
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
      sessions: { retain: vi.fn(), create: vi.fn() },
      cultivationFiles: emptyCultivationFiles(),
      cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
      followEvents: async function* () {},
      readLedger: vi.fn(async () => ({ ok: true as const, text: '' })),
      readCatalog: vi.fn(async () => ({ ok: true as const, text: '' })),
      contextSources: vi.fn(emptyContextSources),
      openContext: vi.fn(async () => ({ ok: true as const })),
      openFinal: vi.fn(),
      pageHistory,
      ...(sh === undefined ? {} : { sharedHistory: sh }),
      startupStore: createStartupStore(),
      loadStartup: vi.fn(async () => {}),
      saveStartup: vi.fn(async () => ({ ok: true as const })),
      resetStartup: vi.fn(async () => ({ ok: true as const })),
      renderSlot: () => null,
      SessionProvider: passthroughSessionProvider,
    }))
    const { host, root } = await mountHq(render(sharedHistory))
    try {
      expect(pageHistory).not.toHaveBeenCalled()
      await act(async () => { root.render(render(undefined)); await Promise.resolve() })
      expect(pageHistory).not.toHaveBeenCalled()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
      localStorage.removeItem(storageKey)
    }
  })

  it('W1B loading states: four-buckets and rules library distinguish loading/unreadable from empty', async () => {
    let resolveInbox!: (v: { ok: true; eof: true; text: string }) => void
    const inboxPromise = new Promise<{ ok: true; eof: true; text: string }>((resolve) => { resolveInbox = resolve })
    let resolveRules!: (v: { ok: true; names: string[] } | { ok: false; reason: 'missing' | 'unreadable' }) => void
    const rulesPromise = new Promise<{ ok: true; names: string[] } | { ok: false; reason: 'missing' | 'unreadable' }>((resolve) => {
      resolveRules = resolve
    })
    const viewerSeatsStore = makeMultiNodeViewer()
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const s = { id: 's-load' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'ceo' } }
    const render = (listRecordsFn: () => Promise<{ ok: true; names: string[] } | { ok: false; reason: 'missing' | 'unreadable' }>) =>
      createElement(CompanyHqPage, hqPageProps({
        t: makeT(zh),
        useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
        useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
        selectSection: (next: HqSection) => { hqStore.select(next) },
        returnToChat: vi.fn(),
        openSession: vi.fn(),
        useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
          sel({ byId: { 's-load': s }, projectionsBySession: {} }),
        sessions: { retain: vi.fn(), create: vi.fn() },
        cultivationFiles: {
          ...emptyCultivationFiles(),
          listRecords: vi.fn(listRecordsFn),
        },
        cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
        followEvents: async function* () {},
        readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
        readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
        readWorkspaceFile: vi.fn(async (_sid: SessionId, path: string) => {
          if (path === '.dsh-company/collaboration-inbox.json') return await inboxPromise
          return { ok: false as const, reason: 'read-denied: missing' }
        }),
        contextSources: vi.fn(emptyContextSources),
        openContext: vi.fn(async () => ({ ok: true as const })),
        openFinal: vi.fn(),
        viewerSeatsStore,
        startupStore: createStartupStore(),
        loadStartup: vi.fn(async () => {}),
        saveStartup: vi.fn(async () => ({ ok: true as const })),
        resetStartup: vi.fn(async () => ({ ok: true as const })),
        renderSlot: () => null,
        SessionProvider: passthroughSessionProvider,
      }))
    const { host, root } = await mountHq(render(() => rulesPromise))
    try {
      expect(host.querySelector('[data-hq-four-buckets-loading]')).not.toBeNull()
      expect(host.textContent).not.toContain(zh['hq.fourBuckets.bucket1Empty'])
      await act(async () => {
        resolveInbox({ ok: true, eof: true, text: EMPTY_INBOX })
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(host.querySelector('[data-hq-four-buckets-loading]')).toBeNull()
      expect(host.textContent).toContain(zh['hq.fourBuckets.bucket1Empty'])

      hqStore.select('strategy')
      await act(async () => { root.render(render(() => rulesPromise)); await Promise.resolve() })
      expect(host.querySelector('[data-hq-rules-loading]')).not.toBeNull()
      expect(host.textContent).not.toContain(zh['hq.rules.empty'])
      await act(async () => {
        resolveRules({ ok: false, reason: 'unreadable' })
        await Promise.resolve()
        await Promise.resolve()
      })
      expect(host.querySelector('[data-hq-rules-loading]')).toBeNull()
      expect(host.querySelector('[data-hq-rules-unreadable]')).not.toBeNull()
      expect(host.textContent).not.toContain(zh['hq.rules.empty'])
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('covers useWorkspaceItems non-array fallback, multi-node missing selfSessionId enact notice, rule verify/revoke errors, and hq-loaders timer + throw fallbacks', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] })
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const viewerSeatsStore = makeMultiNodeViewer()
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    let inboxCalls = 0
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
      if (path === '.dsh-company/collaboration-inbox.json') {
        inboxCalls += 1
        return { ok: false as const, reason: 'read-denied: missing' }
      }
      return { ok: false as const, reason: 'read-denied: missing' }
    })
    const workspaceFileExists = vi.fn(async () => {
      throw new Error('exists-probe-boom')
    })
    const readCompanyDoc = vi.fn(async () => { throw new Error('charter-boom') })
    const readPolicyLines = vi.fn(async () => { throw new Error('policy-boom') })
    const runAction = vi.fn(async () => { throw new Error('action-boom') })
    const recordHead = [
      '---',
      'kind: suggestion',
      'targetRole: cfo',
      'proposerRole: ceo',
      'proposerKind: human',
      'source: chairman',
      'status: adopted',
      'methodSlug: method-cfo-err',
      'createdAt: 2026-12-06T01:00:00Z',
      'decidedAt: 2026-12-06T01:00:00Z',
      'expectation: Check margin',
      '---',
      'Check margin before signoff.',
    ].join('\n')
    const sessionsState = {
      byId: {
        'lead-x': { id: 'lead-x' as SessionId, origin: 'human', cwd: '/ws', updatedAt: 100, blank: false, projectionValues: { agentPreset: 'ceo' } },
        // Subagent with self seat preset is ignored when selecting selfSessionId (line 447)
        'sub-self': { id: 'sub-self' as SessionId, origin: 'subagent', parentId: 'lead-x', cwd: '/ws', updatedAt: 90, blank: false, projectionValues: { agentPreset: 'cfo' } },
      },
      projectionsBySession: {},
    }
    const render = () => createElement(CompanyHqPage, hqPageProps({
      t: makeT(zh),
      useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
      useWorkspaces: <S>(sel: (v: { readonly items: string; readonly archivedSessionIds: readonly string[] }) => S) =>
        sel({ items: 'not-an-array', archivedSessionIds: [] }),
      useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
      selectSection: (next: HqSection) => { hqStore.select(next) },
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
      sessions: { retain: vi.fn(), create: vi.fn() },
      cultivationFiles: {
        ...emptyCultivationFiles(),
        listRecords: vi.fn(async () => ({ ok: true as const, names: ['r-err.md'] })),
        readRecordHead: vi.fn(async () => recordHead),
        readRecord: vi.fn(async () => ({ ok: true as const, eof: true, text: recordHead })),
      },
      cultivationActions: () => ({ run: runAction }),
      followEvents: async function* () {},
      readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
      readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
      readWorkspaceFile,
      workspaceFileExists,
      readCompanyDoc,
      readPolicyLines,
      contextSources: vi.fn(emptyContextSources),
      openContext: vi.fn(async () => ({ ok: true as const })),
      openFinal: vi.fn(),
      viewerSeatsStore,
      startupStore: createStartupStore(),
      loadStartup: vi.fn(async () => {}),
      saveStartup: vi.fn(async () => ({ ok: true as const })),
      resetStartup: vi.fn(async () => ({ ok: true as const })),
      renderSlot: () => null,
      SessionProvider: passthroughSessionProvider,
    }))
    const { host, root } = await mountHq(render())
    try {
      await act(async () => { await vi.advanceTimersByTimeAsync(0) })
      const initialCalls = inboxCalls
      expect(workspaceFileExists).toHaveBeenCalled()
      expect(readCompanyDoc).toHaveBeenCalled()
      expect(readPolicyLines).toHaveBeenCalled()
      // 5s collaboration polling interval in multi-node mode (hq-loaders.ts line 121)
      await act(async () => { await vi.advanceTimersByTimeAsync(5000) })
      expect(inboxCalls).toBeGreaterThan(initialCalls)

      // Missing selfSessionId in multi-node mode surfaces cultivationNeedSession feedback on enact
      hqStore.select('cultivation')
      await act(async () => { root.render(render()); await vi.advanceTimersByTimeAsync(0) })
      const enactBtn = host.querySelector('[data-hq-enact-role="cfo"]') as HTMLButtonElement | null
      expect(enactBtn).not.toBeNull()
      await act(async () => { enactBtn!.click() })
      expect(host.textContent).toContain(zh['toast.cultivationNeedSession'])

      // Rule verify empty evidence + revoke thrown error set feedback message
      hqStore.select('strategy')
      await act(async () => { root.render(render()); await Promise.resolve(); await Promise.resolve() })
      const verifyBtn = host.querySelector('[data-hq-rule-verify="r-err"]') as HTMLButtonElement | null
      expect(verifyBtn).not.toBeNull()
      await act(async () => { verifyBtn!.click() })
      const confirmBtn = host.querySelector('[data-hq-rule-verify-confirm]') as HTMLButtonElement | null
      expect(confirmBtn).not.toBeNull()
      await act(async () => { confirmBtn!.click(); await Promise.resolve(); await Promise.resolve() })
      expect(host.textContent).toContain(zh['hq.rules.verifyEvidenceRequired'])

      const revokeBtn = host.querySelector('[data-hq-rule-revoke="method-cfo-err"]') as HTMLButtonElement | null
      expect(revokeBtn).not.toBeNull()
      await act(async () => { revokeBtn!.click(); await Promise.resolve(); await Promise.resolve() })
      expect(host.textContent).toContain('action-boom')

      // Verify with non-empty evidence throwing action-boom also sets feedback
      await act(async () => { verifyBtn!.click() })
      const verifyInput = host.querySelector('[data-hq-rule-verify-input]') as HTMLInputElement | null
      expect(verifyInput).not.toBeNull()
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(verifyInput!, 'checked')
        verifyInput!.dispatchEvent(new Event('input', { bubbles: true }))
      })
      const confirmBtn2 = host.querySelector('[data-hq-rule-verify-confirm]') as HTMLButtonElement | null
      expect(confirmBtn2).not.toBeNull()
      await act(async () => { confirmBtn2!.click(); await Promise.resolve(); await Promise.resolve() })
      expect(host.textContent).toContain('action-boom')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
      warnSpy.mockRestore()
      vi.useRealTimers()
    }
  })

  it('hq-loaders treats empty inbox as non-malformed and omits unreadable problem on read-denied without workspaceFileExists', async () => {
    const viewerSeatsStore = makeMultiNodeViewer()
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const s = { id: 's-empty-inbox' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'ceo' } }
    const render = (inboxRes: { ok: true; eof: true; text: string } | { ok: false; reason: string }) =>
      createElement(CompanyHqPage, hqPageProps({
        t: makeT(zh),
        useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
        useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
        selectSection: (next: HqSection) => { hqStore.select(next) },
        returnToChat: vi.fn(),
        openSession: vi.fn(),
        useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
          sel({ byId: { 's-empty-inbox': s }, projectionsBySession: {} }),
        sessions: { retain: vi.fn(), create: vi.fn() },
        cultivationFiles: emptyCultivationFiles(),
        cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
        followEvents: async function* () {},
        readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
        readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
        readWorkspaceFile: vi.fn(async (_sid: SessionId, path: string) => (
          path === '.dsh-company/collaboration-inbox.json' ? inboxRes : { ok: false as const, reason: 'read-denied: missing' }
        )),
        contextSources: vi.fn(emptyContextSources),
        openContext: vi.fn(async () => ({ ok: true as const })),
        openFinal: vi.fn(),
        viewerSeatsStore,
        startupStore: createStartupStore(),
        loadStartup: vi.fn(async () => {}),
        saveStartup: vi.fn(async () => ({ ok: true as const })),
        resetStartup: vi.fn(async () => ({ ok: true as const })),
        renderSlot: () => null,
        SessionProvider: passthroughSessionProvider,
      }))
    const { host, root } = await mountHq(render({ ok: true, eof: true, text: '' }))
    try {
      await act(async () => { await Promise.resolve(); await Promise.resolve() })
      expect(host.querySelector('[data-hq-inbox-problem]')).toBeNull()
      await act(async () => { root.render(render({ ok: false, reason: 'read-denied: missing' })); await Promise.resolve(); await Promise.resolve() })
      expect(host.querySelector('[data-hq-inbox-problem]')).toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})

/** Round 3 · B1-a/c HQ 回归：在途 loading 边界、self 席位拒绝、catalog-only 过滤、interface 截断边界。 */
describe('HQ Round 3 与动作失败边界（BUG-1212 / BUG-1214 / BUG-1215 / BUG-1218）', () => {
  function baseProps(t: CompanyT, extra: HqPageTestInput): HqPageProps {
    return hqPageProps({
      t,
      views: HQ_VIEWS,
      useAttentionItems: (sel: (v: readonly unknown[]) => unknown) => sel([]),
      selectSection: vi.fn(),
      returnToChat: vi.fn(),
      openSession: vi.fn(),
      sessions: { retain: vi.fn(), create: vi.fn() },
      cultivationFiles: emptyCultivationFiles(),
      cultivationActions: () => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }),
      followEvents: async function* () {},
      readLedger: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
      readCatalog: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
      contextSources: vi.fn(emptyContextSources),
      openContext: vi.fn(async () => ({ ok: true as const })),
      openFinal: vi.fn(),
      startupStore: createStartupStore(),
      loadStartup: vi.fn(async () => {}),
      saveStartup: vi.fn(async () => ({ ok: true as const })),
      resetStartup: vi.fn(async () => ({ ok: true as const })),
      renderSlot: () => null,
      SessionProvider: passthroughSessionProvider,
      ...extra,
    })
  }

  async function flush(): Promise<void> {
    await act(async () => {
      await Promise.resolve()
      await Promise.resolve()
      await new Promise(resolve => setTimeout(resolve, 0))
    })
  }

  describe('B1-a · HQ 历史扫描在途 loading 边界（BUG-1212）', () => {
    it('BUG-1212：pageHistory 永不 resolve 时不出现「没有需要你拍板的事项」绝对空态，无精确 0 角标；resolve 后正常显示', async () => {
      const hqStore = createHqSectionStore()
      hqStore.select('overview')
      const byId = {
        'lead-a': { id: 'lead-a' as SessionId, cwd: '/ws/a', updatedAt: 100, retainedBy: { mainView: 1 } },
        'sib-a': { id: 'sib-a' as SessionId, cwd: '/ws/a', updatedAt: 50 },
      }
      let resolveFull!: (value: ReturnType<typeof makeSessionPageOk>) => void
      const pending = new Promise<ReturnType<typeof makeSessionPageOk>>((resolve) => { resolveFull = resolve })
      const pageHistory = vi.fn<SessionPageFace>(async (request) => {
        if (request.maxMessages === 1) return makeSessionPageOk([makeSessionHistoryRecord({ type: 'turn/start', seq: 1, time: 1, data: {} })])
        return await pending
      })
      const pageProps = baseProps(makeT(zh), {
        useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
        useSessions: <S>(sel: (v: { byId: typeof byId; projectionsBySession: Record<string, never> }) => S) =>
          sel({ byId, projectionsBySession: {} }),
        pageHistory,
      })
      // 盲审补：无 effect 的首帧（SSR）也不许闪 pendingEmpty。
      const firstPaint = renderToStaticMarkup(createElement(CompanyHqPage, pageProps))
      expect(firstPaint).not.toContain(zh['hq.pendingEmpty'])
      expect(firstPaint).toContain(zh['attention.historyScanning'])
      const { host, root } = await mountHq(createElement(CompanyHqPage, pageProps))
      try {
        expect(pageHistory).toHaveBeenCalled()
        expect(host.textContent).not.toContain(zh['hq.pendingEmpty'])
        expect(host.textContent).toContain(zh['attention.historyScanning'])
        expect(host.querySelector('[data-hq-pending-badge]')).toBeNull()

        await act(async () => {
          resolveFull(makeSessionPageOk([
            makeSessionHistoryRecord({
              type: 'approval/asked',
              seq: 2,
              time: 1000,
              data: { id: 'apr-inflight', toolName: 'bash', reason: 'P1 approval after scan' },
            }),
          ]))
          await Promise.resolve()
        })
        await flush()
        expect(host.textContent).toContain('P1 approval after scan')
        expect(host.textContent).not.toContain(zh['attention.historyScanning'])
        expect(host.querySelector('[data-hq-pending-badge]')).not.toBeNull()
      } finally {
        await act(async () => { root.unmount() })
        host.remove()
      }
    })
  })

  describe('B1-c · multi-node self 席位缺席不回落 primary（BUG-1214）', () => {
    it('BUG-1214：self=cfo 无席位会话时点 pulse toggle 不调用 cultivationActions，且给出拒绝提示', async () => {
      const hqStore = createHqSectionStore()
      hqStore.select('overview')
      const byId = {
        'lead-a': {
          id: 'lead-a' as SessionId,
          cwd: '/ws/a',
          updatedAt: 100,
          retainedBy: { mainView: 1 },
          projectionValues: { agentPreset: 'ceo' },
        },
      }
      const projectionsBySession = { 'lead-a': { values: { agentPreset: 'ceo' } } }
      const seatsStore = createViewerSeatsStore()
      expect(seatsStore.applyText(JSON.stringify({
        enabled: true,
        self: 'cfo',
        seats: { ceo: { mode: 'remote', node: 'ceo', url: 'http://127.0.0.1:3191' } },
      }))).toBe(true)
      const actionFactory = vi.fn(() => ({ run: vi.fn(async () => ({ ok: true as const, text: 'ok' })) }))
      const { host, root } = await mountHq(createElement(CompanyHqPage, baseProps(makeT(zh), {
        useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
        useSessions: <S>(sel: (v: { byId: typeof byId; projectionsBySession: typeof projectionsBySession }) => S) =>
          sel({ byId, projectionsBySession }),
        viewerSeatsStore: seatsStore,
        cultivationActions: actionFactory,
      })))
      try {
        const toggle = host.querySelector('[data-hq-pulse-toggle]') as HTMLButtonElement | null
        expect(toggle).not.toBeNull()
        await act(async () => {
          toggle!.click()
          await Promise.resolve()
          await Promise.resolve()
        })
        await flush()
        expect(actionFactory).not.toHaveBeenCalled()
        expect(host.textContent).toContain(zh['toast.cultivationNeedSession'])
      } finally {
        await act(async () => { root.unmount() })
        host.remove()
      }
    })
  })

  describe('B1-c · HQ 会话清单只用 isSubagentEntry 判据（BUG-1215）', () => {
    it('BUG-1215：catalog-only 子代理不进 sessionSummaryList，也不能当 primary', () => {
      const catalog = [{ id: 'child-worker', mode: 'continuable', label: '调研员' }]
      const byId = {
        'lead-a': {
          id: 'lead-a' as SessionId,
          cwd: '/ws/a',
          updatedAt: 100,
          retainedBy: { mainView: 1 },
          projectionValues: { agentPreset: 'ceo', subagentCatalog: catalog },
        },
        'child-worker': {
          id: 'child-worker' as SessionId,
          cwd: '/ws/a',
          updatedAt: 110,
          parentId: 'lead-a' as SessionId,
          projectionValues: { agentPreset: 'ceo' },
        },
      }
      expect(isSubagentEntry('child-worker', byId['child-worker'], byId, {})).toBe(true)
      const list = sessionSummaryList({ byId, projectionsBySession: {} }, new Set())
      expect(list.map(row => String(row.id))).toEqual(['lead-a'])
    })
  })

  describe('B1-a · interface.md eof=false 仍出名片并带截断边界（BUG-1218）', () => {
    it('BUG-1218：120 行上限的 eof=false 前缀仍有名片 + truncated 提示', async () => {
      const hqStore = createHqSectionStore()
      hqStore.select('cultivation')
      const viewerSeatsStore = createViewerSeatsStore()
      const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
        if (path === '.dsh-company/kb/cfo/interface.md') {
          return {
            ok: true as const,
            eof: false,
            text: '---\nrole: cfo\nadoptedRules: 2\n---\n\n# Role interface card: cfo\n\n## Public titles\n\n- Margin floor check\n',
          }
        }
        return { ok: false as const, reason: 'missing' }
      })
      const session = { id: 's-1' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'ceo' } }
      const { host, root } = await mountHq(createElement(CompanyHqPage, baseProps(makeT(zh), {
        useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
        useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
          sel({ byId: { 's-1': session }, projectionsBySession: {} }),
        selectSection: (s: HqSection) => { hqStore.select(s) },
        readWorkspaceFile,
        viewerSeatsStore,
      })))
      try {
        expect(viewerSeatsStore.applyText(JSON.stringify({
          enabled: true,
          self: 'ceo',
          seats: { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } },
        }))).toBe(true)
        await flush()
        expect(host.querySelector('[data-hq-interface-count="cfo"]')?.textContent).toContain('已采纳 2 条规矩')
        expect(host.querySelector('[data-hq-interface-titles="cfo"]')?.textContent).toContain('Margin floor check')
        const truncated = host.querySelector('[data-hq-interface-truncated="cfo"]')
        expect(truncated?.textContent).toContain(zh['hq.interface.truncated'].replace('{limit}', String(INTERFACE_CARD_READ_LIMIT)))
      } finally {
        await act(async () => { root.unmount() })
        host.remove()
      }
    })
  })

  describe('HQ 动作失败与边界分支覆盖', () => {
    it('rules library：verify 空依据 / 失败 / 抛错、revoke 失败 / 抛错，以及无 openInlineCoaching 时回退切换培养区', async () => {
      const hqStore = createHqSectionStore()
      hqStore.select('strategy')
      const recordText = [
        '---',
        'schema: 2',
        'kind: correction',
        'targetRole: ceo',
        'proposerRole: ceo',
        'proposerKind: human',
        'source: chairman',
        'status: adopted',
        'methodSlug: rule-alpha',
        'createdAt: 2026-12-20T00:00:00.000Z',
        'decidedAt: 2026-12-20T00:00:00.000Z',
        'expectation: Always verify unit economics first.',
        '---',
        'Always verify unit economics first.',
      ].join('\n')
      const runMock = vi.fn(async (_line: string) => ({ ok: false as const, text: 'denied by host' }))
      const cultivationFiles = {
        listJournal: vi.fn(async () => []),
        readHead: vi.fn(async () => null),
        listRecords: vi.fn(async () => ({ ok: true as const, names: ['rec-1.md'] })),
        readRecordHead: vi.fn(async () => recordText),
        readRecord: vi.fn(async () => ({ ok: true as const, eof: true, text: recordText })),
      }
      const selectSection = vi.fn((s: HqSection) => { hqStore.select(s) })
      const selectCultivationRole = vi.fn((r: RoleId | null) => { hqStore.selectCultivationRole(r) })
      const session = { id: 's-1' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'ceo' } }
      const { host, root } = await mountHq(createElement(CompanyHqPage, baseProps(makeT(zh), {
        useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
        useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
          sel({ byId: { 's-1': session }, projectionsBySession: {} }),
        selectSection,
        selectCultivationRole,
        cultivationFiles,
        cultivationActions: () => ({ run: runMock }),
      })))
      try {
        await flush()
        const verifyBtn = host.querySelector('[data-hq-rule-verify="rec-1"]') as HTMLButtonElement | null
        expect(verifyBtn).not.toBeNull()
        await act(async () => { verifyBtn!.click() })
        const confirmBtn = host.querySelector('[data-hq-rule-verify-confirm]') as HTMLButtonElement
        await act(async () => { confirmBtn.click() })
        expect(host.textContent).toContain(zh['hq.rules.verifyEvidenceRequired'])

        const input = host.querySelector('[data-hq-rule-verify-input]') as HTMLInputElement
        await act(async () => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(input, 'checked Q4 deck')
          input.dispatchEvent(new Event('input', { bubbles: true }))
        })
        await act(async () => { confirmBtn.click() })
        await flush()
        expect(host.textContent).toContain('denied by host')

        runMock.mockRejectedValueOnce(new Error('verify boom'))
        await act(async () => { confirmBtn.click() })
        await flush()
        expect(host.textContent).toContain('verify boom')

        runMock.mockRejectedValueOnce('verify string fail')
        await act(async () => { confirmBtn.click() })
        await flush()
        expect(host.textContent).toContain('verify string fail')

        await act(async () => { (host.querySelector('[data-hq-rule-verify-cancel]') as HTMLButtonElement).click() })
        runMock.mockResolvedValueOnce({ ok: false as const, text: 'revoke denied' })
        await act(async () => { (host.querySelector('[data-hq-rule-revoke="rule-alpha"]') as HTMLButtonElement).click() })
        await flush()
        expect(host.textContent).toContain('revoke denied')

        runMock.mockRejectedValueOnce(new Error('revoke boom'))
        await act(async () => { (host.querySelector('[data-hq-rule-revoke="rule-alpha"]') as HTMLButtonElement).click() })
        await flush()
        expect(host.textContent).toContain('revoke boom')

        runMock.mockRejectedValueOnce('revoke string fail')
        await act(async () => { (host.querySelector('[data-hq-rule-revoke="rule-alpha"]') as HTMLButtonElement).click() })
        await flush()
        expect(host.textContent).toContain('revoke string fail')

        await act(async () => { (host.querySelector('[data-hq-rules-new]') as HTMLButtonElement).click() })
        expect(selectCultivationRole).toHaveBeenCalledWith('ceo')
        expect(selectSection).toHaveBeenCalledWith('cultivation')
      } finally {
        await act(async () => { root.unmount() })
        host.remove()
      }
    })

    it('four buckets：duty-correct / adopt / reject 失败与 pulse 抛错均如实写入 feedback', async () => {
      const hqStore = createHqSectionStore()
      hqStore.select('overview')
      const viewerSeatsStore = createViewerSeatsStore()
      expect(viewerSeatsStore.applyText(JSON.stringify({
        enabled: true,
        self: 'ceo',
        seats: { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } },
      }))).toBe(true)
      const inboxJson = JSON.stringify({
        v: 1,
        updatedAt: '2026-12-19T03:00:00Z',
        dutyAnswered: [
          {
            consultId: 'c-done',
            dutySessionId: 'duty-done-1',
            fromSeat: 'cfo',
            threadKey: 't2',
            promptSummary: 'Overnight cash question',
            replySummary: 'Shared cash band',
            status: 'tier1-answered',
            updatedAt: '2026-12-19T02:00:00Z',
          },
        ],
        suggestions: [
          {
            hubMessageId: 'm-1',
            suggestionId: 's-1',
            fromSeat: 'cfo',
            expectation: 'Lead with cash impact',
            body: 'Check runway first',
            chairmanPinned: true,
            localRecordId: 'rec-s1',
            status: 'open',
            createdAt: '2026-12-19T03:00:00Z',
          },
        ],
        outboundSuggestions: [],
        signoffRequests: [],
        corrections: [],
      })
      const runMock = vi.fn(async (_line: string) => ({ ok: false as const, text: 'bucket denied' }))
      const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
        if (path === '.dsh-company/collaboration-inbox.json') return { ok: true as const, eof: true, text: inboxJson }
        return { ok: false as const, reason: 'missing' }
      })
      const session = { id: 's-ceo' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'ceo' } }
      const { host, root } = await mountHq(createElement(CompanyHqPage, baseProps(makeT(zh), {
        useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
        useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
          sel({ byId: { 's-ceo': session }, projectionsBySession: {} }),
        selectSection: (s: HqSection) => { hqStore.select(s) },
        readWorkspaceFile,
        viewerSeatsStore,
        cultivationActions: () => ({ run: runMock }),
      })))
      try {
        await flush()
        await act(async () => { (host.querySelector('[data-hq-duty-correct-toggle="c-done"]') as HTMLButtonElement).click() })
        const corrInput = host.querySelector('[data-hq-duty-correct-input="c-done"]') as HTMLInputElement
        await act(async () => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(corrInput, 'fix band')
          corrInput.dispatchEvent(new Event('input', { bubbles: true }))
        })
        runMock.mockResolvedValueOnce({ ok: false as const, text: 'correct failed' })
        await act(async () => { (host.querySelector('[data-hq-duty-correct-send="c-done"]') as HTMLButtonElement).click() })
        await flush()
        expect(host.textContent).toContain('correct failed')

        runMock.mockResolvedValueOnce({ ok: false as const, text: 'adopt failed' })
        await act(async () => { (host.querySelector('[data-hq-suggestion-adopt="rec-s1"]') as HTMLButtonElement).click() })
        await flush()
        expect(host.textContent).toContain('adopt failed')

        await act(async () => { (host.querySelector('[data-hq-suggestion-reject-toggle="rec-s1"]') as HTMLButtonElement).click() })
        const rejInput = host.querySelector('[data-hq-suggestion-reject-input="rec-s1"]') as HTMLInputElement
        await act(async () => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(rejInput, 'not now')
          rejInput.dispatchEvent(new Event('input', { bubbles: true }))
        })
        runMock.mockResolvedValueOnce({ ok: false as const, text: 'reject failed' })
        await act(async () => { (host.querySelector('[data-hq-suggestion-reject="rec-s1"]') as HTMLButtonElement).click() })
        await flush()
        expect(host.textContent).toContain('reject failed')

        runMock.mockRejectedValueOnce(new Error('pulse boom'))
        await act(async () => { (host.querySelector('[data-hq-pulse-toggle]') as HTMLButtonElement).click() })
        await flush()
        expect(host.textContent).toContain('pulse boom')

        runMock.mockRejectedValueOnce('pulse string fail')
        await act(async () => { (host.querySelector('[data-hq-pulse-toggle]') as HTMLButtonElement).click() })
        await flush()
        expect(host.textContent).toContain('pulse string fail')
      } finally {
        await act(async () => { root.unmount() })
        host.remove()
      }
    })

    it('request-signoff：非法 line（含 ::）、非法 slug 与 host 拒绝均被拦截并给出反馈', async () => {
      const hqStore = createHqSectionStore()
      hqStore.select('cultivation')
      const viewerSeatsStore = createViewerSeatsStore()
      expect(viewerSeatsStore.applyText(JSON.stringify({
        enabled: true,
        self: 'ceo',
        seats: { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } },
      }))).toBe(true)
      const runMock = vi.fn<(_line: string) => Promise<{ ok: true; text: string } | { ok: false; text: string }>>(
        async () => ({ ok: false, text: 'signoff rejected' }),
      )
      const openInlineCoaching = vi.fn()
      const session = { id: 's-ceo' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'ceo' } }
      const { host, root } = await mountHq(createElement(CompanyHqPage, baseProps(makeT(zh), {
        useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
        useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
          sel({ byId: { 's-ceo': session }, projectionsBySession: {} }),
        selectSection: (s: HqSection) => { hqStore.select(s) },
        viewerSeatsStore,
        openInlineCoaching,
        cultivationActions: () => ({ run: runMock }),
      })))
      try {
        await flush()
        const setVal = async (el: HTMLInputElement, val: string): Promise<void> => {
          await act(async () => {
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, val)
            el.dispatchEvent(new Event('input', { bubbles: true }))
          })
        }
        await act(async () => { (host.querySelector('[data-hq-enact-role="ceo"]') as HTMLButtonElement).click() })
        expect(openInlineCoaching).toHaveBeenCalledWith({ sessionId: 's-ceo', defaultRole: 'ceo' })

        await act(async () => { (host.querySelector('[data-hq-request-signoff="cfo"]') as HTMLButtonElement).click() })
        const slugInput = host.querySelector('[data-hq-request-signoff-slug="cfo"]') as HTMLInputElement
        const lineInput = host.querySelector('[data-hq-request-signoff-line="cfo"]') as HTMLInputElement
        const summaryInput = host.querySelector('[data-hq-request-signoff-summary="cfo"]') as HTMLInputElement
        const sendBtn = host.querySelector('[data-hq-request-signoff-send="cfo"]') as HTMLButtonElement

        await setVal(lineInput, 'bad :: line')
        await setVal(summaryInput, 'approve')
        await act(async () => { sendBtn.click() })
        expect(host.textContent).toContain(zh['hq.requestSignoff.invalidLine'])

        await setVal(lineInput, 'budget')
        await setVal(slugInput, 'BAD SLUG!')
        await act(async () => { sendBtn.click() })
        expect(host.textContent).toContain(zh['hq.requestSignoff.invalidSlug'])

        await setVal(slugInput, 'q4-plan')
        await act(async () => { sendBtn.click() })
        await flush()
        expect(host.textContent).toContain('signoff rejected')
        expect(runMock).toHaveBeenCalledTimes(1)

        runMock.mockResolvedValueOnce({ ok: true as const, text: 'signoff sent' })
        await act(async () => { sendBtn.click() })
        await flush()
        expect(host.textContent).toContain('signoff sent')
        expect(host.querySelector('[data-hq-request-signoff-form="cfo"]')).toBeNull()
      } finally {
        await act(async () => { root.unmount() })
        host.remove()
      }
    })
  })
})
