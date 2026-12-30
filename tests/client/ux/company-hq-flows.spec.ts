// @vitest-environment happy-dom
// 负例留证 2026-12-20：BUG-776 —— inbox 截断/不可读被静默当空四桶；改错误态提示后绿。BUG-776
/** company-hq.spec.ts 拆分（二）：2B 分支补全 / 2B UI / BUG-864 / coverage / BUG-1197，共享 harness 在 company-hq-harness.ts。 */
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { cultivationCopyEn, en, zh } from '../../../packages/company-pack/src/client/locales.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { createViewerSeatsStore } from '../../../packages/company-pack/src/client/contract/viewer-seats.ts'
import { CompanyHqPage, createHqSectionStore, type HqFocusIntent, type HqSection } from '../../../packages/company-pack/src/client/ux/company-hq.tsx'
import { registerWaveS3Ux } from '../../../packages/company-pack/src/client/ux/register-s3-ux.ts'
import { createInlineCoachingStore } from '../../../packages/company-pack/src/client/ux/inline-coaching-overlay.tsx'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createCompanyToastSource } from '../../../packages/company-pack/src/client/ux/company-toast.tsx'
import { createStartupHandlers } from '../../../packages/company-pack/src/client/startup/startup-handlers.ts'
import type { SharedHistorySnapshot } from '../../../packages/company-pack/src/client/contract/attention-source.ts'
import { ASKS_CAP } from '../../../packages/company-pack/src/lib/presence/attention.ts'
import { HISTORY_PAGE_MESSAGES } from '../../../packages/company-pack/src/client/contract/attention-history.ts'

import { makeT, HQ_VIEWS, hqPageProps, passthroughSessionProvider, emptyCultivationFiles, emptyContextSources } from './company-hq-harness.ts'

beforeEach(() => {
  localStorage.clear()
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
      expect(host.querySelector('[data-hq-bucket="duty-answered"]')?.textContent).toContain('值班代答记录')
      expect(host.querySelector('[data-hq-bucket="duty-answered"]')?.textContent).not.toContain('duty-owner-1')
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
      expect(host.querySelector('#company-hq-segments-cultivation-panel')?.textContent).toContain('ERR-SIGNOFF')
      hqStore.select('overview')
      await render()
      expect(host.querySelector('#company-hq-segments-overview-panel')?.textContent).not.toContain('ERR-SIGNOFF')
      expect(host.querySelector('#company-hq-segments-cultivation-panel')?.hasAttribute('hidden')).toBe(true)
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
      expect(outboundSignoff?.textContent).toContain('已签：已批准（本次）')
      expect(outboundSignoff?.textContent).not.toContain('.dsh-company/deliverables/alpha/signoffs/ceo.md')
      expect(outboundSignoff?.querySelector('[title=".dsh-company/deliverables/alpha/signoffs/ceo.md"]')).not.toBeNull()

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
      await act(async () => {
        (host.querySelector('[data-hq-cultivation-start]') as HTMLButtonElement).click()
        await new Promise(resolve => setTimeout(resolve, 20))
      })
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
      expect(host.textContent).not.toContain(zh['hq.day0Welcome.title'])

      // 负控：cwd 已解析、扫描为空 → 正常 Day-0 空盘欢迎态且无 workspace-unknown 边界
      sessionsState = knownState
      await act(async () => {
        root.render(render())
        await Promise.resolve()
        await Promise.resolve()
      })
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 0)) })
      expect(host.textContent).toContain(zh['hq.day0Welcome.title'])
      expect(host.textContent).not.toContain(zh['attention.historyWorkspaceUnknown'])
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })

  it('UI-18 / UI-21：底牌红线脱敏 request_signoff，EN 词条自然干净且 ZH 零「其它」错别字', async () => {
    expect(cultivationCopyEn.boardMyDouble('CEO')).toBe('CEO · Methods & Rules')
    expect(en['deliverables.loading']).toBe('Loading deliverables…')
    expect(Object.values(en).some(v => v === 'From CEO')).toBe(false)
    expect(Object.values(zh).some(v => v.includes('其它'))).toBe(false)

    const { HqCharterAndPolicyCards } = await import('../../../packages/company-pack/src/client/ux/hq-governance-sections.tsx')
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    try {
      await act(async () => {
        root.render(createElement(HqCharterAndPolicyCards, {
          t: makeT(zh),
          sessionId: 's-gov' as SessionId,
          charterLoaded: true,
          activeCharter: { company: 'Acme', productName: 'Widget', productType: '', timeZone: 'UTC', isSample: false },
          activeCharterTruncated: false,
          activePolicyLines: [{ label: '折扣审批', detail: '低于 8 折须走 `request_signoff` 双签' }],
          activePolicyFileTruncated: false,
          activePolicyItemsTruncated: false,
          onTriggerStarter: vi.fn(),
        }))
      })
      expect(host.textContent).not.toContain('request_signoff')
      expect(host.textContent).toContain(zh['attention.tool.requestSignoff'])
    } finally {
      await act(async () => { root.unmount() })
      host.remove()
    }
  })
})

// B3 回归组：HQ 跨 scope 状态、错误态、截断、fromSeat 本地化与 self 席位路由。
