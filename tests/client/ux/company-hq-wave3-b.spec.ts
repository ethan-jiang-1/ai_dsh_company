// @vitest-environment happy-dom
// 负例留证 2026-11-28：HQ 台账/成品漏传 useProjection ⇒ 指标递增不重读（BUG-409）；透传主会话投影后绿。BUG-409
// 负例留证 2026-11-28：HQ 会话列表直接消费 displayTitle ⇒ 未水合会话露出工作区目录名（BUG-410）；按 title 过滤后绿。BUG-410
// 负例留证 2026-12-04：HQ sessionSummaryList 未滤 standard 非公司预设 ⇒ 混入事项/可建会话（BUG-446）；加 isRoleId 守卫后绿。BUG-446
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, zh, type CompanyKey } from '../../../packages/company-pack/src/client/locales.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { EMPTY_STARTUP_OPTIONS, EMPTY_STARTUP_SETTINGS } from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'
import { CompanyHqPage, createHqSectionStore, type HqSection } from '../../../packages/company-pack/src/client/ux/company-hq.tsx'
import { registerWaveS3Ux } from '../../../packages/company-pack/src/client/ux/register-s3-ux.ts'
import { createCompanySlotRuntime, declareTestSlots } from '../../support/company-slot-runtime.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createStartupHandlers } from '../../../packages/company-pack/src/client/startup/startup-handlers.ts'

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
    // coverage：取消关闭确认框、不触发覆盖；再次点 starter 可重新打开
    const cancelBtn = document.body.querySelector('[data-starter-draft-cancel]') as HTMLButtonElement | null
    expect(cancelBtn).not.toBeNull()
    act(() => { cancelBtn!.click() })
    expect(document.body.textContent).not.toContain(zh['hq.starterDraftTitle'])
    expect(startStarterMotion).toHaveBeenCalledTimes(1)
    startStarterMotion.mockReturnValueOnce('draft-blocked')
    act(() => { firstStarter.click() })
    expect(startStarterMotion).toHaveBeenCalledTimes(2)
    const overwrite = document.body.querySelector('[data-starter-draft-overwrite]') as HTMLButtonElement | null
    expect(overwrite).not.toBeNull()
    act(() => { overwrite!.click() })
    expect(startStarterMotion).toHaveBeenCalledTimes(3)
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

    // coverage：已创建工坊会话若 cwd 与主盘不同 / 标题不再像工坊会话 → hasUncoveredWorkshopSession 逐条命中
    const created = (sessionsState.byId as Record<string, { cwd?: string; displayTitle?: string }>)['cult-cmo-1']!
    created.cwd = '/tmp/ws-other'
    await renderHq()
    created.cwd = '/tmp/ws'
    created.displayTitle = '普通会话'
    await renderHq()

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
})
