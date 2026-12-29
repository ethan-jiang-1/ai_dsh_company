// @vitest-environment happy-dom
/** B3 HQ cross-scope invariants, error boundaries, and seat routing (replaces 901L duplicated DOM scaffolding). */
// 负例留证 2026-12-29：charterScopeKey 切换不清三份读模型 → 旧盘 inbox 挂在新盘 HQ，scope 切换测试红；切 scope 先清后绿。BUG-1189
// 负例留证 2026-12-29：CharterLoadState 不带 companyRes.eof → 200 行截断无提示，charter 截断测试红；带 charterTruncated 后绿。BUG-1190
// 负例留证 2026-12-29：bucket1 fromSeat 直接渲染裸 role id `ceo`，多节点标签测试红；走 roleText 后绿。BUG-1191
// 负例留证 2026-12-29：multi-node self 席位动作默认 primaryId（主视图 vp-eng）→ 记错 proposerRole，路由测试红；走 selfSessionId 后绿。BUG-1194
// 负例留证 2026-12-29：坏 JSON inbox 用宽松 parseCollaborationInbox 折空 → 无 inboxProblem 且仍渲染空桶，坏 inbox 测试红；用严格结果后绿。BUG-1195
// 负例留证 2026-12-29：hqPageReducer scope-changed 不重置 rulesFilterRole → 新盘规矩被旧筛选遮空，120 轮状态机属性测试红；重置为 all 后绿。BUG-1198
import { act, createElement } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { zh } from '../../../packages/company-pack/src/client/locales.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { createViewerSeatsStore } from '../../../packages/company-pack/src/client/contract/viewer-seats.ts'
import { readStoredWorkshopSessionIds } from '../../../packages/company-pack/src/client/contract/workshop-sessions.ts'
import type { SharedHistorySnapshot } from '../../../packages/company-pack/src/client/contract/attention-source.ts'
import * as attentionHistoryModule from '../../../packages/company-pack/src/client/contract/attention-history.ts'
import { CompanyHqPage, createHqSectionStore, type HqSection } from '../../../packages/company-pack/src/client/ux/company-hq.tsx'
import {
  charterForScope,
  hqPageReducer,
  INITIAL_HQ_PAGE_STATE,
  resolveBucketActionTarget,
  type CollaborationBucketActionState,
} from '../../../packages/company-pack/src/client/ux/hq-state.ts'
import { parseCollaborationInboxResult } from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'
import { ROLE_IDS } from '../../../packages/company-pack/src/lib/shared/role-copy.ts'
import { emptyContextSources, emptyCultivationFiles, hqPageProps, makeT, mountHq, passthroughSessionProvider, type HqPageTestInput } from './company-hq-harness.ts'

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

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

function makeMultiNodeViewer(self: 'ceo' | 'cfo' = 'cfo'): ReturnType<typeof createViewerSeatsStore> {
  const store = createViewerSeatsStore()
  const seats = self === 'ceo'
    ? { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' }, ceo: { mode: 'local' } }
    : { ceo: { mode: 'remote', node: 'ceo-1', url: 'http://127.0.0.1:4100' }, cfo: { mode: 'local' } }
  expect(store.applyText(JSON.stringify({ enabled: true, self, seats }))).toBe(true)
  return store
}

function b3Props(hqStore: ReturnType<typeof createHqSectionStore>, extra: HqPageTestInput = {}) {
  return hqPageProps({
    t: makeT(zh),
    useHqSection: <S>(sel: (v: HqSection) => S) => sel(hqStore.store.getSnapshot()),
    useAttentionItems: <S>(sel: (v: readonly unknown[]) => S) => sel([]),
    selectSection: (next: HqSection) => { hqStore.select(next) },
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

async function flushTick(ms = 0): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await Promise.resolve()
    await new Promise(resolve => setTimeout(resolve, ms))
  })
}

beforeEach(() => { localStorage.clear() })

describe('B3 HQ cross-scope invariants, error boundaries, and seat routing', () => {
  it('hqPageReducer scope-changed atomically resets rules filter and action states across 120 trials', () => {
    const rng = mulberry32(202612297)
    for (let i = 0; i < 120; i += 1) {
      const role = ROLE_IDS[Math.floor(rng() * ROLE_IDS.length)]!
      const dirty = {
        ...INITIAL_HQ_PAGE_STATE,
        rulesFilterRole: role,
        rulesAction: { kind: 'revoking' as const, slug: `r-${String(i)}` },
        rulesFeedback: 'err',
        bucketAction: { kind: 'busy' as const, key: 'k' },
        bucketFeedback: 'warn',
      }
      const clean = hqPageReducer(dirty, { type: 'scope-changed' })
      expect(clean.rulesFilterRole).toBe('all')
      expect(clean.rulesAction).toEqual({ kind: 'idle' })
      expect(clean.rulesFeedback).toBeNull()
      expect(clean.bucketAction).toEqual({ kind: 'idle' })
      expect(clean.bucketFeedback).toBeNull()
      expect(charterForScope({
        kind: 'ready', scopeKey: 's1::/a', charter: null, policyLines: [],
        policyFileTruncated: false, policyItemsTruncated: false, charterTruncated: true,
      }, 's2::/b').loaded).toBe(false)
      expect(charterForScope({
        kind: 'ready', scopeKey: 's1::/a', charter: null, policyLines: [],
        policyFileTruncated: false, policyItemsTruncated: false, charterTruncated: true,
      }, 's1::/a').charterTruncated).toBe(true)
    }
    expect(parseCollaborationInboxResult('{"v":1,"lastNoticeSeq":3,').ok).toBe(false)
    expect(resolveBucketActionTarget({ mode: 'multi-node', selfSessionId: 's-ceo' as SessionId, primaryId: 's-vp-eng' as SessionId })).toEqual({ ok: true, sessionId: 's-ceo' })
  })

  it('clears stale inbox on scope switch, localizes fromSeat label, and alerts on malformed inbox', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const viewerSeatsStore = makeMultiNodeViewer('cfo')
    let pending = false
    let inboxText = makeInbox('OLD WORKSPACE ITEM')
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
      if (path !== '.dsh-company/collaboration-inbox.json') return { ok: false as const, reason: 'missing' }
      if (pending) return await new Promise<never>(() => {})
      return { ok: true as const, eof: true, text: inboxText }
    })
    let state: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> } = {
      byId: { s1: { id: 's1' as SessionId, cwd: '/ws/a', blank: false, projectionValues: { agentPreset: 'cfo' } } },
      projectionsBySession: {},
    }
    const render = () => createElement(CompanyHqPage, b3Props(hqStore, {
      useSessions: <S>(sel: (v: typeof state) => S) => sel(state),
      viewerSeatsStore,
      readWorkspaceFile,
    }))
    const { host, root } = await mountHq(render())
    try {
      const bucket = host.querySelector('[data-hq-bucket="pending-questions"]')
      expect(bucket?.textContent).toContain('OLD WORKSPACE ITEM')
      expect(bucket?.textContent).toContain('CEO')
      expect(bucket?.textContent).not.toContain('ceo')

      pending = true
      state = { byId: { s2: { id: 's2' as SessionId, cwd: '/ws/b', blank: false, projectionValues: { agentPreset: 'cfo' } } }, projectionsBySession: {} }
      await act(async () => { root.render(render()); await Promise.resolve() })
      expect(host.textContent).not.toContain('OLD WORKSPACE ITEM')

      pending = false
      inboxText = '{"v":1,"lastNoticeSeq":3,'
      state = { byId: { s3: { id: 's3' as SessionId, cwd: '/ws/c', blank: false, projectionValues: { agentPreset: 'cfo' } } }, projectionsBySession: {} }
      await act(async () => { root.render(render()); await Promise.resolve() })
      await flushTick()
      expect(host.querySelector('[data-hq-inbox-problem]')?.getAttribute('data-hq-inbox-problem')).toBe('malformed')
      expect(host.querySelector('[data-hq-bucket="pending-questions"]')).toBeNull()

      inboxText = EMPTY_INBOX
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      await flushTick()
      expect(host.querySelector('[data-hq-inbox-problem]')).toBeNull()
      expect(host.querySelector('[data-hq-bucket="pending-questions"]')).not.toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('surfaces company.md truncation and routes multi-node signoff and suggest to self seat', async () => {
    const hqStore = createHqSectionStore()
    hqStore.select('strategy')
    let eof = false
    const sessionsState = {
      byId: {
        's-vp-eng': { id: 's-vp-eng' as SessionId, cwd: '/ws', blank: false, retainedBy: { mainView: 1 }, updatedAt: 200, projectionValues: { agentPreset: 'vp-eng' } },
        's-ceo': { id: 's-ceo' as SessionId, cwd: '/ws', blank: false, updatedAt: 100, projectionValues: { agentPreset: 'ceo' } },
      },
      projectionsBySession: {},
    }
    const calls: string[] = []
    const openInlineCoaching = vi.fn()
    const viewerSeatsStore = makeMultiNodeViewer('ceo')
    const render = () => createElement(CompanyHqPage, b3Props(hqStore, {
      useSessions: <S>(sel: (v: typeof sessionsState) => S) => sel(sessionsState),
      readCompanyDoc: vi.fn(async () => ({ ok: true as const, eof, text: '# 公司身份\n公司名: Acme\n产品名: Widget\n' })),
      readPolicyLines: vi.fn(async () => ({ ok: true as const, eof: true, text: '' })),
      readWorkspaceFile: vi.fn(async (_sid: SessionId, path: string) =>
        path === '.dsh-company/collaboration-inbox.json'
          ? { ok: true as const, eof: true, text: EMPTY_INBOX }
          : { ok: false as const, reason: 'missing' }),
      cultivationActions: (sid: SessionId) => ({
        run: async (line: string) => { calls.push(`${String(sid)}:${line}`); return { ok: true as const, text: 'ok' } },
      }),
      openInlineCoaching,
      viewerSeatsStore,
    }))
    const { host, root } = await mountHq(render())
    try {
      expect(host.querySelector('[data-hq-charter-truncated]')).not.toBeNull()
      eof = true
      await act(async () => { window.dispatchEvent(new Event('focus')) })
      await flushTick()
      expect(host.querySelector('[data-hq-charter-truncated]')).toBeNull()

      hqStore.select('cultivation')
      await act(async () => { root.render(render()); await Promise.resolve() })
      await act(async () => { (host.querySelector('[data-hq-request-signoff="cfo"]') as HTMLButtonElement).click() })
      const fill = async (sel: string, val: string) => {
        const el = host.querySelector(sel) as HTMLInputElement
        await act(async () => {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, val)
          el.dispatchEvent(new Event('input', { bubbles: true }))
        })
      }
      await fill('[data-hq-request-signoff-line="cfo"]', 'Margin')
      await fill('[data-hq-request-signoff-summary="cfo"]', 'Approve beta')
      await act(async () => { (host.querySelector('[data-hq-request-signoff-send="cfo"]') as HTMLButtonElement).click(); await Promise.resolve() })
      expect(calls[0]?.startsWith('s-ceo:')).toBe(true)

      await act(async () => { (host.querySelector('[data-hq-suggest-role="cfo"]') as HTMLButtonElement).click() })
      expect((openInlineCoaching.mock.calls[0]?.[0] as { sessionId?: string } | undefined)?.sessionId).toBe('s-ceo')
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('logs non-SecurityError storage failures and degrades cleanly on loader rejections, blank scans, and pulse truncation', async () => {
    const warnings: string[] = []
    const origWarn = console.warn
    const origDesc = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
    Object.defineProperty(globalThis, 'localStorage', {
      value: { get length() { throw new Error('storage corrupted') }, key: () => null, getItem: () => null },
      configurable: true,
    })
    try {
      expect(readStoredWorkshopSessionIds()).toEqual([])
      expect(warnings.some(msg => msg.includes('workshop-sessions'))).toBe(true)
    } finally {
      console.warn = origWarn
      if (origDesc !== undefined) Object.defineProperty(globalThis, 'localStorage', origDesc)
      else Reflect.deleteProperty(globalThis, 'localStorage')
    }

    const warnSpy = vi.spyOn(console, 'warn').mockImplementation((...args: unknown[]) => { warnings.push(args.map(String).join(' ')) })
    const historySpy = vi.spyOn(attentionHistoryModule, 'readPendingAcrossSessions').mockRejectedValueOnce(new Error('history boom'))
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const sharedSnap: SharedHistorySnapshot = {
      cwd: '/ws', ready: true, items: [],
      boundary: { candidatesCapped: 0, candidatesTotal: 0, asksCapped: 0, failed: 0, window: 'none' },
    }
    const pageHistory = vi.fn(async () => ({ ok: true as const, value: { records: [], hasMore: false } }))
    const session = { id: 's-1' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'ceo' } }
    const { host, root } = await mountHq(createElement(CompanyHqPage, b3Props(hqStore, {
      useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
        sel({ byId: { 's-1': session }, projectionsBySession: {} }),
      viewerSeatsStore: makeMultiNodeViewer('ceo'),
      readWorkspaceFile: vi.fn(() => Promise.reject(new Error('ws read boom'))),
      readCompanyDoc: vi.fn(() => Promise.reject(new Error('charter boom'))),
      readPolicyLines: vi.fn(() => Promise.reject(new Error('policy boom'))),
      pageHistory,
    })))
    try {
      await flushTick(20)
      for (const scope of ['company:hq history-scan', 'company:hq role-interface', 'company:hq collaboration-inbox', 'company:hq collaboration-pulse', 'company:hq charter', 'company:hq policy-lines']) {
        expect(warnings.some(msg => msg.includes(scope))).toBe(true)
      }

      const blankSession = { id: 's-blank' as SessionId, cwd: '/ws', blank: true, retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } }
      pageHistory.mockClear()
      await act(async () => {
        root.render(createElement(CompanyHqPage, b3Props(hqStore, {
          useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
            sel({ byId: { 's-blank': blankSession }, projectionsBySession: {} }),
          pageHistory,
          sharedHistory: { getSnapshot: () => sharedSnap, subscribe: () => () => {} },
        })))
        await Promise.resolve()
      })
      expect(pageHistory).not.toHaveBeenCalled()
    } finally {
      historySpy.mockRestore()
      warnSpy.mockRestore()
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('distinguishes loading, unreadable, pulse-truncated, and titles-capped states from empty', async () => {
    let resolveInbox!: (v: { ok: true; eof: true; text: string }) => void
    const inboxPromise = new Promise<{ ok: true; eof: true; text: string }>((resolve) => { resolveInbox = resolve })
    let resolveRules!: (v: { ok: false; reason: 'unreadable' }) => void
    const rulesPromise = new Promise<{ ok: false; reason: 'unreadable' }>((resolve) => { resolveRules = resolve })
    const hqStore = createHqSectionStore()
    hqStore.select('overview')
    const viewerSeatsStore = makeMultiNodeViewer('cfo')
    const s = { id: 's-load' as SessionId, cwd: '/ws', blank: false, projectionValues: { agentPreset: 'ceo' } }
    const cappedInterface = '---\nrole: cfo\nadoptedRules: 105\npublicTitlesCapped: 5\n---\n\n## Public titles\n\n- Rule 1\n'
    const render = () => createElement(CompanyHqPage, b3Props(hqStore, {
      useSessions: <S>(sel: (v: { byId: Record<string, unknown>; projectionsBySession: Record<string, unknown> }) => S) =>
        sel({ byId: { 's-load': s }, projectionsBySession: {} }),
      cultivationFiles: { ...emptyCultivationFiles(), listRecords: vi.fn(() => rulesPromise) },
      readWorkspaceFile: vi.fn(async (_sid: SessionId, path: string) => {
        if (path === '.dsh-company/collaboration-inbox.json') return await inboxPromise
        if (path === '.dsh-company/collaboration-pulse.json') return { ok: true as const, eof: false, text: JSON.stringify({ enabled: true, finalDocs: 2, seats: [] }) }
        if (path === '.dsh-company/kb/cfo/interface.md') return { ok: true as const, eof: true, text: cappedInterface }
        return { ok: false as const, reason: 'read-denied: missing' }
      }),
      viewerSeatsStore,
    }))
    const { host, root } = await mountHq(render())
    try {
      expect(host.querySelector('[data-hq-four-buckets-loading]')).not.toBeNull()
      await act(async () => { resolveInbox({ ok: true, eof: true, text: EMPTY_INBOX }); await Promise.resolve(); await Promise.resolve() })
      expect(host.querySelector('[data-hq-pulse-truncated]')).not.toBeNull()
      expect(host.querySelector<HTMLButtonElement>('[data-hq-pulse-toggle]')?.disabled).toBe(true)

      hqStore.select('cultivation')
      await act(async () => { root.render(render()); await Promise.resolve() })
      expect(host.querySelector('[data-hq-interface-titles-capped="cfo"]')?.textContent).toContain('5')

      hqStore.select('strategy')
      await act(async () => { root.render(render()); await Promise.resolve() })
      expect(host.querySelector('[data-hq-rules-loading]')).not.toBeNull()
      await act(async () => { resolveRules({ ok: false, reason: 'unreadable' }); await Promise.resolve(); await Promise.resolve() })
      expect(host.querySelector('[data-hq-rules-unreadable]')).not.toBeNull()
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('exercises useHqActionControllers revoke, verify, and inline enact success/failure/error paths', async () => {
    const { useHqActionControllers } = await import('../../../packages/company-pack/src/client/ux/hq-loaders.ts')
    type Ctrl = ReturnType<typeof useHqActionControllers>
    let ctrl!: Ctrl
    const dispatched: unknown[] = []
    const toasts: string[] = []
    let refreshed = 0
    const openedCoaching: unknown[] = []
    const run = vi.fn<() => Promise<{ ok: boolean; text: string }>>()
    const Probe = ({
      mode = 'single-host',
      selfSessionId,
      bucketAction = { kind: 'idle' },
    }: {
      readonly mode?: 'single-host' | 'multi-node'
      readonly selfSessionId?: SessionId
      readonly bucketAction?: CollaborationBucketActionState
    }) => {
      ctrl = useHqActionControllers({
        t: makeT(zh),
        charterScopeKey: 'scope-a',
        viewerMode: mode,
        primarySeat: 'ceo',
        primaryId: 's-ceo' as SessionId,
        selfSessionId,
        rulesAction: { kind: 'idle' },
        bucketAction,
        bucketBusyKey: null,
        dispatchUi: (action) => { dispatched.push(action) },
        cultivationActions: () => ({ run }),
        refreshRules: () => { refreshed += 1 },
        toastSource: {
          store: { getSnapshot: () => ({ seq: 0, text: '' }), subscribe: () => () => {} },
          notify: (msg) => { toasts.push(msg); return toasts.length },
          dismiss: () => {},
        },
        openInlineCoaching: (req) => { openedCoaching.push(req) },
        selectCultivationRole: () => {},
        selectSection: () => {},
      })
      return null
    }

    const { host, root } = await mountHq(createElement(Probe))
    try {
      dispatched.length = 0
      ctrl.triggerInlineEnact('cfo')
      expect(openedCoaching).toEqual([{ sessionId: 's-ceo', defaultRole: 'cfo' }])

      run.mockClear()
      dispatched.length = 0
      run.mockResolvedValueOnce({ ok: true, text: 'revoked' })
      await act(async () => { await ctrl.handleRevokeRule('cfo', 'margin-check') })
      expect(run).toHaveBeenCalledTimes(1)
      expect(run.mock.calls[0]).toEqual(['/cultivation revoke --role=cfo margin-check'])
      expect(toasts).toHaveLength(1)
      expect(refreshed).toBe(0)

      run.mockClear()
      dispatched.length = 0
      run.mockResolvedValueOnce({ ok: false, text: 'revoke-fail' })
      await act(async () => { await ctrl.handleRevokeRule('cfo', 'margin-check') })
      expect(dispatched).toContainEqual({ type: 'set-rules-feedback', next: 'revoke-fail' })

      run.mockClear()
      dispatched.length = 0
      run.mockRejectedValueOnce(new Error('revoke-boom'))
      await act(async () => { await ctrl.handleRevokeRule('cfo', 'margin-check') })
      expect(dispatched).toContainEqual({ type: 'set-rules-feedback', next: 'revoke-boom' })

      run.mockClear()
      dispatched.length = 0
      await act(async () => { await ctrl.handleVerifyRule('r1', 'cfo', '   ') })
      expect(run).not.toHaveBeenCalled()
      expect(dispatched.some(a => typeof a === 'object' && a !== null && Reflect.get(a, 'type') === 'set-rules-feedback')).toBe(true)

      run.mockClear()
      dispatched.length = 0
      run.mockResolvedValueOnce({ ok: true, text: 'verified' })
      await act(async () => { await ctrl.handleVerifyRule('r1', 'cfo', 'proof') })
      expect(run).toHaveBeenCalledTimes(1)
      expect(toasts).toContain('verified')

      run.mockClear()
      dispatched.length = 0
      run.mockResolvedValueOnce({ ok: false, text: 'verify-fail' })
      await act(async () => { await ctrl.handleVerifyRule('r1', 'cfo', 'proof') })
      expect(dispatched).toContainEqual({ type: 'set-rules-feedback', next: 'verify-fail' })

      run.mockClear()
      dispatched.length = 0
      run.mockRejectedValueOnce(new Error('verify-boom'))
      await act(async () => { await ctrl.handleVerifyRule('r1', 'cfo', 'proof') })
      expect(dispatched).toContainEqual({ type: 'set-rules-feedback', next: 'verify-boom' })

      run.mockClear()
      dispatched.length = 0
      await act(async () => { root.render(createElement(Probe, { mode: 'multi-node' })) })
      ctrl.triggerInlineEnact('cfo')
      expect(run).not.toHaveBeenCalled()
      expect(dispatched.some(a => typeof a === 'object' && a !== null && Reflect.get(a, 'type') === 'set-bucket-feedback')).toBe(true)

      // Exercise bucket actions (adopt / reject / duty-correct) in single-host mode
      await act(async () => { root.render(createElement(Probe, { mode: 'single-host' })) })
      run.mockClear()
      dispatched.length = 0
      run.mockResolvedValueOnce({ ok: true, text: 'adopted' })
      await act(async () => { await ctrl.handleSuggestionAdopt('20261229-000001-ab12') })
      expect(run).toHaveBeenCalledTimes(1)
      expect(dispatched).toContainEqual({ type: 'set-bucket-feedback', next: 'adopted' })

      run.mockClear()
      dispatched.length = 0
      await act(async () => { await ctrl.handleSuggestionReject('20261229-000001-ab12') })
      expect(run).not.toHaveBeenCalled()
      expect(dispatched.some(a => typeof a === 'object' && a !== null && Reflect.get(a, 'type') === 'set-bucket-feedback')).toBe(true)

      await act(async () => {
        root.render(createElement(Probe, {
          mode: 'single-host',
          bucketAction: { kind: 'rejecting', suggestionId: '20261229-000001-ab12', draft: 'not now', busy: false },
        }))
      })
      run.mockClear()
      dispatched.length = 0
      run.mockResolvedValueOnce({ ok: false, text: 'reject-fail' })
      await act(async () => { await ctrl.handleSuggestionReject('20261229-000001-ab12') })
      expect(run).toHaveBeenCalledTimes(1)
      expect(dispatched).toContainEqual({ type: 'set-bucket-feedback', next: 'reject-fail' })

      run.mockClear()
      dispatched.length = 0
      run.mockRejectedValueOnce(new Error('bucket-boom'))
      await act(async () => { await ctrl.handleSuggestionAdopt('20261229-000001-ab13') })
      expect(dispatched).toContainEqual({ type: 'set-bucket-feedback', next: 'bucket-boom' })

      run.mockClear()
      dispatched.length = 0
      await act(async () => { await ctrl.handleDutyCorrect('c-1') })
      expect(run).not.toHaveBeenCalled()

      await act(async () => { root.render(createElement(Probe, { mode: 'multi-node' })) })
      run.mockClear()
      dispatched.length = 0
      await act(async () => { await ctrl.handleSuggestionAdopt('20261229-000001-ab14') })
      await act(async () => { await ctrl.handleSuggestionReject('20261229-000001-ab14') })
      expect(run).not.toHaveBeenCalled()
      expect(dispatched.filter(a => typeof a === 'object' && a !== null && Reflect.get(a, 'type') === 'set-bucket-feedback')).toHaveLength(2)

      // Exercise handleTogglePulse and handleRequestSignoff (invalid slug + happy path)
      await act(async () => { root.render(createElement(Probe, { mode: 'single-host' })) })
      run.mockClear()
      dispatched.length = 0
      run.mockResolvedValueOnce({ ok: true, text: 'pulsed' })
      await act(async () => { await ctrl.handleTogglePulse(true) })
      expect(run).toHaveBeenCalledTimes(1)
      expect(dispatched).toContainEqual({ type: 'set-bucket-feedback', next: 'pulsed' })

      await act(async () => {
        root.render(createElement(Probe, {
          mode: 'single-host',
          bucketAction: { kind: 'requesting-signoff', role: 'cfo', slug: 'BAD/SLUG', line: 'margin', summary: 'ok', busy: false },
        }))
      })
      run.mockClear()
      dispatched.length = 0
      await act(async () => { await ctrl.handleRequestSignoff('cfo') })
      expect(run).not.toHaveBeenCalled()
      expect(dispatched.some(a => typeof a === 'object' && a !== null && Reflect.get(a, 'type') === 'set-bucket-feedback')).toBe(true)

      await act(async () => {
        root.render(createElement(Probe, {
          mode: 'single-host',
          bucketAction: { kind: 'requesting-signoff', role: 'cfo', slug: 'demo-slug', line: 'margin', summary: 'ok', busy: false },
        }))
      })
      run.mockClear()
      dispatched.length = 0
      run.mockResolvedValueOnce({ ok: true, text: 'signed' })
      await act(async () => { await ctrl.handleRequestSignoff('cfo') })
      expect(run).toHaveBeenCalledTimes(1)
      expect(dispatched).toContainEqual({ type: 'set-bucket-feedback', next: 'signed' })
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})
