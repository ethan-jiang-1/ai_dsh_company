// @vitest-environment happy-dom
import { act, createElement, useReducer } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { defaultCompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import {
  useHqActionControllers,
  useHqCharterData,
  useHqCollaborationData,
  useHqFocusRefresh,
  useHqHistoryScan,
} from '../../../packages/company-pack/src/client/ux/hq-loaders.ts'
import { CULTIVATION_CHANGED_EVENT } from '../../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import {
  hqPageReducer,
  INITIAL_HQ_PAGE_STATE,
} from '../../../packages/company-pack/src/client/ux/hq-state.ts'

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true)

const PRIMARY = 'lead-1' as SessionId
const SELF = 'self-1' as SessionId

const roots: Array<{ root: Root; el: HTMLElement }> = []
afterEach(() => {
  while (roots.length > 0) {
    const item = roots.pop()!
    act(() => { item.root.unmount() })
    item.el.remove()
  }
  vi.useRealTimers()
  vi.restoreAllMocks()
})

function mountHook<P, R>(hook: (props: P) => R, initialProps: P): {
  readonly current: () => R
  readonly rerender: (props: P) => void
  readonly unmount: () => void
} {
  const el = document.createElement('div')
  document.body.appendChild(el)
  const root = createRoot(el)
  roots.push({ root, el })
  let latest!: R
  function Harness({ props }: { readonly props: P }): null {
    latest = hook(props)
    return null
  }
  act(() => { root.render(createElement(Harness, { props: initialProps })) })
  return {
    current: () => latest,
    rerender: (next: P) => { act(() => { root.render(createElement(Harness, { props: next })) }) },
    unmount: () => { act(() => { root.unmount() }) },
  }
}

describe('hq-loaders W2 hooks', () => {
  it('useHqFocusRefresh increments on window focus and cleans up listener on unmount', () => {
    const h = mountHook(() => useHqFocusRefresh(), undefined)
    expect(h.current()).toBe(0)
    act(() => { window.dispatchEvent(new Event('focus')) })
    expect(h.current()).toBe(1)
    h.unmount()
    act(() => { window.dispatchEvent(new Event('focus')) })
    expect(h.current()).toBe(1)
  })

  it('useHqCollaborationData gates 5s poll by section and visibilityState and responds to focusTick/changed events', async () => {
    vi.useFakeTimers()
    const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
      if (path.endsWith('collaboration-inbox.json')) return { ok: true as const, text: '{}', eof: true }
      if (path.endsWith('collaboration-pulse.json')) return { ok: true as const, text: '{"enabled":false}', eof: true }
      return { ok: false as const, reason: 'read-denied:missing' }
    })
    const setRefreshTick = vi.fn()
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })

    const h = mountHook(
      ({ section, focusTick }: { section: string; focusTick: number }) => useHqCollaborationData({
        mode: 'multi-node',
        primaryId: PRIMARY,
        charterScopeKey: 'scope-1',
        section,
        refreshTick: 0,
        focusTick,
        setRefreshTick,
        readWorkspaceFile,
      }),
      { section: 'cultivation', focusTick: 0 },
    )

    const beforeCult = setRefreshTick.mock.calls.length
    act(() => { vi.advanceTimersByTime(6_000) })
    expect(setRefreshTick.mock.calls.length).toBe(beforeCult)

    h.rerender({ section: 'overview', focusTick: 0 })
    const afterOverview = setRefreshTick.mock.calls.length
    expect(afterOverview).toBeGreaterThan(beforeCult)
    act(() => { vi.advanceTimersByTime(6_000) })
    expect(setRefreshTick.mock.calls.length).toBe(afterOverview)

    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    // Flush initial overview load so inFlightRef settles false before testing visible-tab poll
    await act(async () => { await vi.advanceTimersByTimeAsync(0) })
    const beforeVisiblePoll = setRefreshTick.mock.calls.length
    act(() => { vi.advanceTimersByTime(5_000) })
    expect(setRefreshTick.mock.calls.length).toBe(beforeVisiblePoll + 1)
    h.rerender({ section: 'strategy', focusTick: 2 })
    act(() => { window.dispatchEvent(new Event(CULTIVATION_CHANGED_EVENT)) })
    expect(setRefreshTick.mock.calls.length).toBeGreaterThan(beforeVisiblePoll + 2)
    h.unmount()
  })

  it('useHqCharterData handles focusTick, read errors, and truncation flags', async () => {
    const readCompanyDoc = vi.fn(async () => ({ ok: true as const, text: '# Co\nname: Demo\n', eof: false }))
    const readPolicyLines = vi.fn(async () => { throw new Error('disk offline') })
    const h = mountHook(
      ({ focusTick }: { focusTick: number }) => useHqCharterData({
        primaryId: PRIMARY,
        charterScopeKey: 'scope-charter',
        section: 'overview',
        focusTick,
        readCompanyDoc,
        readPolicyLines,
      }),
      { focusTick: 0 },
    )
    await act(async () => { await Promise.resolve(); await Promise.resolve() })
    const state = h.current()
    expect(state.kind).toBe('ready')
    if (state.kind === 'ready') {
      expect(state.charterTruncated).toBe(true)
      expect(state.policyLines).toEqual([])
    }
    h.rerender({ focusTick: 1 })
    await act(async () => { await Promise.resolve(); await Promise.resolve() })
    expect(readCompanyDoc.mock.calls.length).toBeGreaterThanOrEqual(2)
  })

  it('useHqActionControllers routes multi-node revoke/verify fail-closed without selfSessionId and succeeds with selfSessionId', async () => {
    const run = vi.fn(async () => ({ ok: true, text: 'verified' }))
    const cultivationActions = vi.fn(() => ({ run }))
    const notify = vi.fn()
    const refreshRules = vi.fn()
    const h = mountHook(
      ({ selfSessionId }: { selfSessionId: SessionId | undefined }) => {
        const [ui, dispatchUi] = useReducer(hqPageReducer, INITIAL_HQ_PAGE_STATE)
        const ctrl = useHqActionControllers({
          t: defaultCompanyT,
          charterScopeKey: 'scope-act',
          viewerMode: 'multi-node',
          primarySeat: 'ceo',
          primaryId: PRIMARY,
          selfSessionId,
          rulesAction: ui.rulesAction,
          bucketAction: ui.bucketAction,
          bucketBusyKey: ui.bucketAction.kind === 'idle' ? null : 'busy',
          dispatchUi,
          cultivationActions,
          refreshRules,
          toastSource: { store: { getSnapshot: () => null, subscribe: () => () => {} }, notify, dismiss: () => {} },
          openInlineCoaching: undefined,
          selectCultivationRole: undefined,
          selectSection: () => {},
        })
        return { ui, ctrl }
      },
      { selfSessionId: undefined as SessionId | undefined },
    )

    await act(async () => { await h.current().ctrl.handleRevokeRule('ceo', 'my-rule') })
    expect(cultivationActions).not.toHaveBeenCalled()
    expect(h.current().ui.rulesFeedback).toBe(defaultCompanyT('toast.cultivationNeedSession'))

    await act(async () => { await h.current().ctrl.handleVerifyRule('rec-1', 'ceo', 'evidence') })
    expect(cultivationActions).not.toHaveBeenCalled()

    h.rerender({ selfSessionId: SELF })
    await act(async () => { await h.current().ctrl.handleVerifyRule('rec-1', 'ceo', '   ') })
    expect(h.current().ui.rulesFeedback).toBe(defaultCompanyT('hq.rules.verifyEvidenceRequired'))

    await act(async () => { await h.current().ctrl.handleVerifyRule('rec-1', 'ceo', 'checked in real session') })
    expect(cultivationActions).toHaveBeenCalledWith(SELF)
    expect(run).toHaveBeenCalledWith('/cultivation verify --role=ceo rec-1 pass :: checked in real session')
    expect(notify).toHaveBeenCalledWith('verified', 'success')

    await act(async () => { await h.current().ctrl.handleRevokeRule('ceo', 'my-rule') })
    expect(run).toHaveBeenCalledWith('/cultivation revoke --role=ceo my-rule')

    await act(async () => { await h.current().ctrl.handleRevokeRule('ceo', 'bad slug') })
    expect(h.current().ui.rulesFeedback).toBeTruthy()
    run.mockRejectedValueOnce(new Error('network boom'))
    await act(async () => { await h.current().ctrl.handleVerifyRule('rec-1', 'ceo', 'retry evidence') })
    expect(h.current().ui.rulesFeedback).toBe('network boom')
    run.mockResolvedValueOnce({ ok: false, text: 'denied' })
    await act(async () => { await h.current().ctrl.handleRevokeRule('ceo', 'my-rule') })
    expect(h.current().ui.rulesFeedback).toBe('denied')

    // Cover triggerInlineEnact, handleDutyCorrect, handleSuggestionAdopt/Reject, handleRequestSignoff, handleTogglePulse
    const selectCultivationRole = vi.fn()
    const selectSection = vi.fn()
    type OpenInlineFn = Parameters<typeof useHqActionControllers>[0]['openInlineCoaching']
    const h2 = mountHook(
      ({ selfSessionId, openInline }: { selfSessionId: SessionId | undefined; openInline?: OpenInlineFn }) => {
        const [ui, dispatchUi] = useReducer(hqPageReducer, INITIAL_HQ_PAGE_STATE)
        const ctrl = useHqActionControllers({
          t: defaultCompanyT,
          charterScopeKey: 'scope-act-2',
          viewerMode: 'multi-node',
          primarySeat: 'ceo',
          primaryId: PRIMARY,
          selfSessionId,
          rulesAction: ui.rulesAction,
          bucketAction: ui.bucketAction,
          bucketBusyKey: null,
          dispatchUi,
          cultivationActions,
          refreshRules,
          toastSource: undefined,
          openInlineCoaching: openInline,
          selectCultivationRole,
          selectSection,
        })
        return { ui, ctrl }
      },
      { selfSessionId: undefined as SessionId | undefined, openInline: undefined as OpenInlineFn },
    )
    act(() => { h2.current().ctrl.triggerInlineEnact('cfo') })
    expect(h2.current().ui.bucketFeedback).toBe(defaultCompanyT('toast.cultivationNeedSession'))
    await act(async () => { await h2.current().ctrl.handleSuggestionAdopt('rec-2') })
    await act(async () => { await h2.current().ctrl.handleSuggestionReject('rec-2') })

    const openInline = vi.fn()
    h2.rerender({ selfSessionId: SELF, openInline })
    act(() => { h2.current().ctrl.triggerInlineEnact('cfo') })
    expect(openInline).toHaveBeenCalledWith({ sessionId: SELF, defaultRole: 'cfo' })
    h2.rerender({ selfSessionId: SELF, openInline: undefined })
    act(() => { h2.current().ctrl.triggerInlineEnact() })
    expect(selectCultivationRole).toHaveBeenCalledWith('ceo')
    expect(selectSection).toHaveBeenCalledWith('cultivation')

    run.mockResolvedValue({ ok: true, text: 'done' })
    await act(async () => { await h2.current().ctrl.handleSuggestionAdopt('rec-3') })
    await act(async () => { await h2.current().ctrl.handleTogglePulse(true) })
    act(() => { h2.current().ctrl.setBucketAction({ kind: 'correcting', consultId: 'con-1', draft: 'fixed text', busy: false }) })
    await act(async () => { await h2.current().ctrl.handleDutyCorrect('con-1') })
    act(() => { h2.current().ctrl.setBucketAction({ kind: 'rejecting', suggestionId: 'sug-1', draft: 'nope', busy: false }) })
    await act(async () => { await h2.current().ctrl.handleSuggestionReject('sug-1') })
    act(() => { h2.current().ctrl.setBucketAction({ kind: 'requesting-signoff', role: 'cfo', line: 'Margin', summary: 'Check', slug: 'bad slug', busy: false }) })
    await act(async () => { await h2.current().ctrl.handleRequestSignoff('cfo') })
    act(() => { h2.current().ctrl.setBucketAction({ kind: 'requesting-signoff', role: 'cfo', line: 'Margin', summary: 'Check', slug: 'demo-slug', busy: false }) })
    await act(async () => { await h2.current().ctrl.handleRequestSignoff('cfo') })
    expect(run).toHaveBeenCalledWith(expect.stringContaining('/deliverables request-signoff'))
  })

  it('useHqCollaborationData surfaces truncated, malformed, read-denied exists, and non-denied inbox errors', async () => {
    let scopeSeq = 0
    const readInbox = (
      inboxRes: { ok: true; text: string; eof: boolean } | { ok: false; reason: string },
      exists?: () => Promise<boolean>,
    ) => {
      scopeSeq += 1
      const scopeKey = `scope-inbox-${String(scopeSeq)}`
      const readWorkspaceFile = vi.fn(async (_sid: SessionId, path: string) => {
        if (path.endsWith('collaboration-inbox.json')) return inboxRes
        if (path.endsWith('collaboration-pulse.json')) return { ok: true as const, text: '{}', eof: false }
        throw new Error('role interface boom')
      })
      return mountHook(
        () => useHqCollaborationData({
          mode: 'multi-node',
          primaryId: PRIMARY,
          charterScopeKey: scopeKey,
          section: 'overview',
          refreshTick: 0,
          setRefreshTick: () => {},
          readWorkspaceFile,
          workspaceFileExists: exists,
        }),
        undefined,
      )
    }
    const flush = async () => { await act(async () => { await Promise.resolve(); await Promise.resolve(); await Promise.resolve() }) }
    const trunc = readInbox({ ok: true, text: '{}', eof: false })
    await flush()
    expect(trunc.current().inboxProblem).toBe('truncated')
    expect(trunc.current().pulseTruncated).toBe(true)

    const bad = readInbox({ ok: true, text: '{not-json', eof: true })
    await flush()
    expect(bad.current().inboxProblem).toBe('malformed')

    const deniedExists = readInbox({ ok: false, reason: 'read-denied:x' }, async () => true)
    await flush()
    expect(deniedExists.current().inboxProblem).toBe('unreadable')

    const deniedThrows = readInbox({ ok: false, reason: 'read-denied:x' }, async () => { throw new Error('exists err') })
    await flush()
    expect(deniedThrows.current().inboxProblem).toBeNull()

    const otherErr = readInbox({ ok: false, reason: 'io-error' })
    await flush()
    expect(otherErr.current().inboxProblem).toBe('unreadable')

    // Blank inbox text is empty (not malformed) & read-denied without workspaceFileExists stays null
    const emptyInbox = readInbox({ ok: true, text: '   ', eof: true })
    await flush()
    expect(emptyInbox.current().inboxProblem).toBeNull()

    const deniedNoProbe = readInbox({ ok: false, reason: 'read-denied:x' })
    await flush()
    expect(deniedNoProbe.current().inboxProblem).toBeNull()

    // In-flight interval poll is skipped while a load promise is still pending
    vi.useFakeTimers()
    const setTick = vi.fn()
    const pendingReader = vi.fn(() => new Promise<{ ok: true; text: string; eof: true }>(() => {}))
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    const inFlight = mountHook(
      () => useHqCollaborationData({
        mode: 'multi-node',
        primaryId: PRIMARY,
        charterScopeKey: 'scope-inflight',
        section: 'overview',
        refreshTick: 0,
        setRefreshTick: setTick,
        readWorkspaceFile: pendingReader,
      }),
      undefined,
    )
    const ticksBefore = setTick.mock.calls.length
    act(() => { vi.advanceTimersByTime(5_500) })
    expect(setTick.mock.calls.length).toBe(ticksBefore)
    inFlight.unmount()
  })

  it('useHqHistoryScan handles shared-history disabled mode, empty targets, abort on resolve and reject', async () => {
    const basePlan = {
      ids: [] as readonly string[],
      workspaceUnknown: false,
      candidatesTotal: 0,
      candidatesCapped: 0,
      subagentsCapped: 0,
    }
    const shared = mountHook(
      () => useHqHistoryScan({
        historyScan: { ...basePlan, idsKey: 'k1', pulseKey: 'p1', targets: [] },
        pageHistory: undefined,
        useSharedHistory: true,
        sharedHistory: undefined,
        isSharedHistoryCovering: () => false,
        primaryCwd: undefined,
        hasUncoveredWorkshopSession: false,
      }),
      undefined,
    )
    expect(shared.current().kind).toBe('disabled')

    const emptyTargets = mountHook(
      () => useHqHistoryScan({
        historyScan: { ...basePlan, idsKey: 'k2', pulseKey: 'p2', targets: [] },
        pageHistory: undefined,
        useSharedHistory: false,
        sharedHistory: undefined,
        isSharedHistoryCovering: () => false,
        primaryCwd: undefined,
        hasUncoveredWorkshopSession: false,
      }),
      undefined,
    )
    expect(emptyTargets.current().kind).toBe('disabled')

    type PageFace = NonNullable<Parameters<typeof useHqHistoryScan>[0]['pageHistory']>
    type PageResult = Awaited<ReturnType<PageFace>>
    let resolvePage!: (v: PageResult) => void
    const pendingPage: PageFace = () => new Promise<PageResult>((res) => { resolvePage = res })
    const abortRes = mountHook(
      () => useHqHistoryScan({
        historyScan: { ...basePlan, idsKey: 'k3', pulseKey: 'p3', targets: [{ id: PRIMARY, address: { kind: 'session', sessionId: PRIMARY }, label: 'ceo' }] },
        pageHistory: pendingPage,
        useSharedHistory: false,
        sharedHistory: undefined,
        isSharedHistoryCovering: () => false,
        primaryCwd: undefined,
        hasUncoveredWorkshopSession: false,
      }),
      undefined,
    )
    abortRes.unmount()
    await act(async () => { resolvePage({ ok: false, error: { message: 'empty' } }); await Promise.resolve() })

    let rejectPage!: (e: Error) => void
    const failPage: PageFace = () => new Promise<never>((_res, rej) => { rejectPage = rej })
    const abortRej = mountHook(
      () => useHqHistoryScan({
        historyScan: { ...basePlan, idsKey: 'k4', pulseKey: 'p4', targets: [{ id: PRIMARY, address: { kind: 'session', sessionId: PRIMARY }, label: 'ceo' }] },
        pageHistory: failPage,
        useSharedHistory: false,
        sharedHistory: undefined,
        isSharedHistoryCovering: () => false,
        primaryCwd: undefined,
        hasUncoveredWorkshopSession: false,
      }),
      undefined,
    )
    abortRej.unmount()
    await act(async () => { rejectPage(new Error('aborted err')); await Promise.resolve() })
  })

  it('useHqActionControllers covers single-node missing primary, concurrent busy guard, error outcomes, and English copy', async () => {
    const enT: typeof defaultCompanyT = key => (key === 'meta.language' ? 'en' : defaultCompanyT(key))
    let resolveRun!: (v: { ok: boolean; text: string }) => void
    const run = vi.fn(() => new Promise<{ ok: boolean; text: string }>((res) => { resolveRun = res }))
    const cultivationActions = vi.fn(() => ({ run }))
    const h = mountHook(
      ({ primaryId }: { primaryId: SessionId | undefined }) => {
        const [ui, dispatchUi] = useReducer(hqPageReducer, INITIAL_HQ_PAGE_STATE)
        const ctrl = useHqActionControllers({
          t: enT,
          charterScopeKey: 'scope-single',
          viewerMode: 'single-host',
          primarySeat: 'ceo',
          primaryId,
          selfSessionId: undefined,
          rulesAction: ui.rulesAction,
          bucketAction: ui.bucketAction,
          bucketBusyKey: null,
          dispatchUi,
          cultivationActions,
          refreshRules: () => {},
          toastSource: undefined,
          openInlineCoaching: undefined,
          selectCultivationRole: undefined,
          selectSection: () => {},
        })
        return { ui, ctrl }
      },
      { primaryId: undefined as SessionId | undefined },
    )
    act(() => { h.current().ctrl.triggerInlineEnact() })
    await act(async () => { await h.current().ctrl.handleRevokeRule('ceo', 'r1') })
    await act(async () => { await h.current().ctrl.handleVerifyRule('id1', 'ceo', 'ev') })
    expect(cultivationActions).not.toHaveBeenCalled()

    h.rerender({ primaryId: PRIMARY })
    let first!: Promise<void>
    act(() => { first = h.current().ctrl.handleRevokeRule('ceo', 'r1') })
    await act(async () => { await h.current().ctrl.handleRevokeRule('ceo', 'r2') })
    await act(async () => { resolveRun({ ok: false, text: 'fail' }); await first })
    expect(h.current().ui.rulesFeedback).toBe('fail')

    run.mockRejectedValueOnce(new Error('revoke boom'))
    await act(async () => { await h.current().ctrl.handleRevokeRule('ceo', 'r1') })
    expect(h.current().ui.rulesFeedback).toBe('revoke boom')

    run.mockResolvedValueOnce({ ok: false, text: 'verify fail' })
    await act(async () => { await h.current().ctrl.handleVerifyRule('id1', 'ceo', 'ev') })
    expect(h.current().ui.rulesFeedback).toBe('verify fail')

    await act(async () => { await h.current().ctrl.handleDutyCorrect('c1') })
    act(() => { h.current().ctrl.setBucketAction({ kind: 'correcting', consultId: 'c1', draft: 'fix', busy: false }) })
    run.mockResolvedValueOnce({ ok: false, text: 'corr fail' })
    await act(async () => { await h.current().ctrl.handleDutyCorrect('c1') })
    expect(h.current().ui.bucketFeedback).toBe('corr fail')

    run.mockResolvedValueOnce({ ok: false, text: 'rej fail' })
    act(() => { h.current().ctrl.setBucketAction({ kind: 'rejecting', suggestionId: 's1', draft: 'no', busy: false }) })
    await act(async () => { await h.current().ctrl.handleSuggestionReject('s1') })
    expect(h.current().ui.bucketFeedback).toBe('rej fail')

    run.mockRejectedValueOnce(new Error('bucket boom'))
    await act(async () => { await h.current().ctrl.handleTogglePulse(false) })
    expect(h.current().ui.bucketFeedback).toBe('bucket boom')

    act(() => { h.current().ctrl.setBucketAction({ kind: 'requesting-signoff', role: 'cfo', line: '  ', summary: ' ', slug: '', busy: false }) })
    await act(async () => { await h.current().ctrl.handleRequestSignoff('cfo') })
  })
})
