// @vitest-environment happy-dom
/** company-hq.spec.ts 拆分：B3 · HQ 跨 scope 状态、错误态与席位路由（BUG-1189/1198/1194/1190/1195/1191），共享 harness 在 company-hq-harness.ts。 */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { createViewerSeatsStore } from '../../../packages/company-pack/src/client/contract/viewer-seats.ts'
import { readStoredWorkshopSessionIds } from '../../../packages/company-pack/src/client/contract/workshop-sessions.ts'
import { CompanyHqPage, createHqSectionStore, type HqSection } from '../../../packages/company-pack/src/client/ux/company-hq.tsx'
import type { SharedHistorySnapshot } from '../../../packages/company-pack/src/client/contract/attention-source.ts'
import * as attentionHistoryModule from '../../../packages/company-pack/src/client/contract/attention-history.ts'

import { makeT, hqPageProps, passthroughSessionProvider, emptyCultivationFiles, mountHq, emptyContextSources } from './company-hq-harness.ts'

beforeEach(() => {
  localStorage.clear()
})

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
