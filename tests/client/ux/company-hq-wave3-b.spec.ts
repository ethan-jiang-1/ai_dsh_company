// @vitest-environment happy-dom
// 负例留证 2026-11-28：HQ 台账/成品漏传 useProjection ⇒ 指标递增不重读（BUG-409）；透传主会话投影后绿。BUG-409
// 负例留证 2026-11-28：HQ 会话列表直接消费 displayTitle ⇒ 未水合会话露出工作区目录名（BUG-410）；按 title 过滤后绿。BUG-410
// 负例留证 2026-12-04：HQ sessionSummaryList 未滤 standard 非公司预设 ⇒ 混入事项/可建会话（BUG-446）；加 isRoleId 守卫后绿。BUG-446
import { act, createElement, type ComponentProps, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, zh, type CompanyKey } from '../../../packages/company-pack/src/client/locales.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { clearHiddenWorkshopSidebarRows, syncHiddenWorkshopSidebarRows } from '../../../packages/company-pack/src/client/contract/workshop-sessions.ts'
import { EMPTY_STARTUP_OPTIONS, EMPTY_STARTUP_SETTINGS } from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'
import { CompanyHqPage, createHqSectionStore, type HqSection } from '../../../packages/company-pack/src/client/ux/company-hq.tsx'
import { registerWaveS3Ux } from '../../../packages/company-pack/src/client/ux/register-s3-ux.ts'
import { createCompanySlotRuntime, declareTestSlots } from '../../support/company-slot-runtime.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { CULTIVATION_CHANGED_EVENT } from '../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import { createStartupHandlers } from '../../../packages/company-pack/src/client/startup/startup-handlers.ts'
import companyHqCss from '../../../packages/company-pack/src/client/ux/company-hq.module.css'

import { CULTIVATION_COPY, makeT, HQ_VIEWS, hqPageProps, passthroughSessionProvider, emptyCultivationFiles, emptyContextSources } from './company-hq-harness.ts'

beforeEach(() => {
  localStorage.clear()
})

describe('Wave S3 CompanyHqPage · B（W3/席位/工坊/四桶等）', () => {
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

})
