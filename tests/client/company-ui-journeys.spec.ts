// @vitest-environment happy-dom
/**
 * Company Web UI 8 Golden Interactive Journeys (`shape: generator`, keyless, ZERO `as never` / `as unknown as`).
 *
 * Covers the cross-panel, cold-start, draft-safety, stateful form, focus-handoff,
 * archive+undo+pin, and EN error-path journeys that isolated panel rendering cannot observe.
 */
// 负例留证 2026-12-05：撤掉 J1 零工作区/零会话防退保护（BUG-565/566）、J2 未发送草稿确认（BUG-567）、J3 跨面板 `cultivationRole` 透传/会话域解析（BUG-544/547）、
// J4 空白会话斜杠 Toast（BUG-554）、J5 `StrategyPanel` 失败重置（BUG-564）与 `CultivationCompose` Turn-1 `--context`（BUG-562）、
// J6 Dock/新会话还焦（BUG-550/572）、J7 归档撤销恢复（BUG-573）、或 J8 `en` 命令错误路径（BUG-552）中的任一项 ⇒ 对应 Journey 用例立即红灯；还原后绿。
// BUG-544 BUG-547 BUG-550 BUG-552 BUG-554 BUG-562 BUG-564 BUG-565 BUG-566 BUG-567 BUG-572 BUG-573
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type { SidebarRightTabInfo } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { RemoteError, SlotTestRuntime } from '@deepseek-ai/dsh-client-test-runtime'
import { frames, ok, openStream } from '@deepseek-ai/dsh-remote-mock'
import { bundleRoster, WEB_PROFILE_BUNDLES } from '@deepseek-ai/dsh-client-test-runtime/assembly/bundle-roster'
import { createClientTest } from '@deepseek-ai/dsh-client-test-runtime/assembly'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as companyClient from '../../packages/company-pack/src/client/index.ts'
import primitivesCss from '../../packages/company-pack/src/client/contract/primitives.module.css'
import cultivationCss from '../../packages/company-pack/src/client/cultivation/cultivation.module.css'
import strategyPanelCss from '../../packages/company-pack/src/client/startup/StrategyPanel.module.css'
import { COMPANY_NS, en as companyEn, zh as companyZh } from '../../packages/company-pack/src/client/locales.ts'
import { S1_CLIENT_SURFACE_IDS } from '../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import { COMPANY_HQ_PANEL_ID } from '../../packages/company-pack/src/client/ux/company-hq.tsx'
import {
  companyMotionAddress,
  companyRoleAddress,
  makeMotionCheckRunner,
  translateResourceFailure,
} from '../../packages/company-pack/src/client/ux/company-resources.tsx'
import { StrategyPanel } from '../../packages/company-pack/src/client/startup/StrategyPanel.tsx'
import { createStartupStore } from '../../packages/company-pack/src/client/contract/startup-store.ts'
import { installNewSessionFocusReturn } from '../../packages/company-pack/src/client/wiring/new-session-focus-return.ts'
import { createArchiveFallback } from '../../packages/company-pack/src/client/wiring/session-archive-fallback.ts'
import { cultivationCopyFor } from '../../packages/company-pack/src/client/contract/cultivation-actions.ts'
import { CultivationCompose } from '../../packages/company-pack/src/client/cultivation/CultivationCompose.tsx'
import type { ContextSessionRow, CultivationContextSources } from '../../packages/company-pack/src/client/contract/cultivation-context-data.ts'
import { decodeContextToken } from '../../packages/company-pack/src/lib/cultivation/cultivation-context.ts'
import { EMPTY_STARTUP_OPTIONS, EMPTY_STARTUP_SETTINGS } from '../../packages/company-pack/src/lib/startup/startup-settings.ts'
import { asSessionId } from '../support/dsh-contract-fixtures.ts'
import { assertEnglishUiClean } from '../support/i18n-assertions.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const roster = bundleRoster(
  [...WEB_PROFILE_BUNDLES, 'dsh-company-pack'],
  undefined,
  { get: (name: string) => name === 'profileContext' ? { name: 'web' } : undefined },
).closure(['dsh-company-pack'])

const clientTest = createClientTest({
  roster,
  provide: { 'dsh-company-pack': companyClient },
})

const mountedRoots: Array<{ root: Root; container: HTMLElement }> = []
const activeRuntimes: SlotTestRuntime[] = []

afterEach(async () => {
  while (activeRuntimes.length > 0) {
    const rt = activeRuntimes.pop()!
    await rt.dispose()
  }
  while (mountedRoots.length > 0) {
    const entry = mountedRoots.pop()!
    act(() => { entry.root.unmount() })
    entry.container.remove()
  }
  document.body.innerHTML = ''
})

function makeWorkspaceView(input: {
  readonly id: string
  readonly path: string
  readonly title: string
  readonly sessionIds: readonly SessionId[]
}) {
  return {
    workspaceId: input.id,
    path: input.path,
    title: input.title,
    sessionIds: input.sessionIds,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T10:00:00Z',
  }
}

function makeSidebarTabInfo(contentId: string, kind = 'dsh-company-pack/tab'): SidebarRightTabInfo {
  const controller = new AbortController()
  return {
    sidebar: { expanded: true, fullscreen: false },
    panel: { id: 'pane-1' as SidebarRightTabInfo['panel']['id'], isFloating: false },
    tab: {
      id: 'tab-1' as SidebarRightTabInfo['tab']['id'],
      kind,
      title: 'Test Tab',
      contentId,
      visible: true,
      navigation: { address: contentId, params: undefined, revision: 1 },
      signal: controller.signal,
      actions: {
        bindCommands: () => () => {},
        openResource: () => {},
        openTab: () => {},
        close: () => {},
      },
    },
  }
}

interface JourneyInputState {
  readonly draft: string
  readonly attachmentIds: readonly string[]
  readonly draftRev: number
  readonly phase: 'plain'
}

function makeInputActions(onDraftChange?: (text: string) => void) {
  return {
    captureInsertion: () => ({ start: 0, end: 0, draftRev: 0 }),
    insertText: (text: string) => { onDraftChange?.(text); return true },
    setDraft: (text: string) => { onDraftChange?.(text) },
    persistDraft: () => {},
    addAttachments: () => true,
    removeAttachment: () => {},
    pruneAttachments: () => {},
    submit: () => {},
  }
}

async function createJourneyRenderer(lang: 'zh' | 'en' = 'zh', opts: {
  readonly onDraftChange?: (text: string) => void
  readonly resourceValue?: unknown
  readonly resourceFailure?: RemoteError
} = {}) {
  const rt = await SlotTestRuntime.create()
  activeRuntimes.push(rt)
  const locale = new LocaleRuntime(rt.ctx)
  locale.register(COMPANY_NS, { zh: companyZh, en: companyEn })
  locale.setLocale(lang)
  rt.ctx.provide('locale', locale)
  rt.slots.installLocale(locale)

  const inputState: JourneyInputState = {
    draft: '',
    attachmentIds: [],
    draftRev: 0,
    phase: 'plain',
  }
  const inputActions = makeInputActions(opts.onDraftChange)
  const useInput = <S>(sel: (s: JourneyInputState) => S): S => sel(inputState)
  const useResource = (_address: string) => {
    if (opts.resourceFailure !== undefined) {
      return { status: 'failed' as const, value: undefined, failure: opts.resourceFailure }
    }
    if (opts.resourceValue !== undefined) {
      return { status: 'live' as const, value: opts.resourceValue, failure: undefined }
    }
    return { status: 'none' as const, value: undefined, failure: undefined }
  }

  await rt.declare({
    'shell.overlay': { kind: 'list', scope: 'root' },
    'sidebar.right.pane.tab': { kind: 'keyed', scope: 'session' },
    'conversation.input.left': { kind: 'list', scope: 'session' },
  } as Parameters<SlotTestRuntime['declare']>[0])

  const seedSession = async (input: {
    readonly id: SessionId
    readonly title: string
    readonly cwd?: string
    readonly preset?: string
    readonly retainedMain?: boolean
    readonly projectionValues?: Readonly<Record<string, unknown>>
  }) => {
    await rt.sessions.add({ id: input.id })
    await act(async () => {
      rt.sessions.list.update((draft) => {
        const existing = draft.byId[input.id]
        if (existing !== undefined) {
          draft.byId[input.id] = {
            ...existing,
            title: input.title,
            displayTitle: input.title,
            ...(input.cwd === undefined ? {} : { cwd: input.cwd }),
            ...(input.retainedMain === true ? { retainedBy: { mainView: 1 } } : {}),
          }
        }
        const values = input.projectionValues ?? (input.preset === undefined ? undefined : { agentPreset: input.preset })
        if (values !== undefined) {
          draft.projectionsBySession = {
            ...draft.projectionsBySession,
            [input.id]: { state: 'ready', error: null, values },
          }
        }
      })
    })
    return rt.sessions.retain(input.id)
  }

  const regSlots = rt.slots as { register(opts: Record<string, unknown>, comp: unknown): () => void }
  return { rt, locale, inputActions, useResource, useInput, regSlots, seedSession }
}

async function mountNode(node: ReturnType<typeof createElement>): Promise<HTMLElement> {
  const container = document.createElement('div')
  document.body.append(container)
  const root = createRoot(container)
  mountedRoots.push({ root, container })
  await act(async () => {
    root.render(node)
    await Promise.resolve()
  })
  return container
}

async function flushMicrotasks(rounds = 8): Promise<void> {
  await act(async () => {
    for (let i = 0; i < rounds; i += 1) {
      await Promise.resolve()
    }
  })
}

async function setControlValue(input: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> {
  const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
  await act(async () => {
    Object.getOwnPropertyDescriptor(proto, 'value')?.set?.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  })
}

function baseUnaryMocks(extra: Readonly<Record<string, unknown>> = {}) {
  return {
    'workspaceFiles/read': ok({ text: '', eof: true }),
    'workspaceFiles/list': ok({ entries: [] }),
    'session/page': ok({ records: [], hasMore: false }),
    'session/projections': ok(null),
    'settings/mutate': ok({
      autoGenerate: false,
      ns: 'locale',
      schema: {},
      value: { preference: 'en' },
      applies: 'live',
      secrets: [],
      revision: 1,
    }),
    'session/create': ok({ sessionId: 'sess-blank-created' }),
    'commands/execute': ok({ result: { kind: 'success', text: '' } }),
    ...extra,
  }
}

describe('Company Web UI 8 Golden Interactive Journeys (zero-cast whole-client & interactive flows)', () => {
  clientTest('J1 Cold-start 0-workspace / 0-session HQ guard keeps HQ open and renders visible toast · BUG-565 BUG-566', async ({ mock, start }) => {
    mock.load({
      unary: baseUnaryMocks({ 'session/list': ok({ items: [] }) }),
      stream: { 'session/follow': frames([]) },
    })

    const client = await start()
    client.ctx.get('locale')!.setLocale('en')
    const layout = client.ctx.get('layout')!
    const sidebarRight = client.ctx.get('sidebarRight')!
    const uiWorkspace = client.ctx.get('uiWorkspace')!
    const selectPanelSpy = vi.spyOn(layout, 'selectPanel')
    const openResourceSpy = vi.spyOn(sidebarRight, 'openResource')
    const startSessionSpy = vi.spyOn(uiWorkspace, 'startSession')
    // Cold boot lands on Dream Team HQ (double rAF); J1 only asserts user actions do not bounce to chat.
    await act(async () => {
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => { requestAnimationFrame(() => { resolve() }) })
      })
    })
    selectPanelSpy.mockClear()

    const slots = client.ctx.get('slots')!
    const hqEntry = slots.entries('main').find(e => e.options.key === COMPANY_HQ_PANEL_ID)!
    const toastEntry = slots.entries('shell.overlay').find(e => e.options.id === S1_CLIENT_SURFACE_IDS.toastOverlay)!
    const hqProps = hqEntry.inject!() as {
      readonly startRoleSession: (roleId: 'vp-eng') => void
      readonly openRoleProfile: (roleId: 'vp-eng') => void
      readonly startStarterMotion: (roleId: 'ceo', prompt: string) => string
    }

    const renderer = await createJourneyRenderer('en')
    renderer.regSlots.register({
      name: 'shell.overlay',
      id: S1_CLIENT_SURFACE_IDS.toastOverlay,
      locale: COMPANY_NS,
      inject: toastEntry.inject,
    }, toastEntry.component)
    renderer.rt.renderSlot('shell.overlay', {})

    await act(async () => {
      hqProps.startRoleSession('vp-eng')
      hqProps.openRoleProfile('vp-eng')
    })
    const starterStatus = hqProps.startStarterMotion('ceo', 'Kickoff')
    await renderer.rt.flush()

    expect(starterStatus).toBe('no-workspace')
    expect(selectPanelSpy, '0-workspace actions must keep HQ open (BUG-565/566)').not.toHaveBeenCalled()
    expect(openResourceSpy).not.toHaveBeenCalled()
    expect(startSessionSpy).not.toHaveBeenCalled()
    expect(document.body.textContent ?? '').toContain(companyEn['toast.roleSessionNeedWorkspace'])
  })

  clientTest('J2 Unsent-draft overwrite protection blocks starter overwrite and preserves draft · BUG-567', async ({ mock, start }) => {
    const s1 = asSessionId('sess-j2-draft')
    const ws1 = makeWorkspaceView({ id: 'ws-j2', path: '/tmp/ws-j2', title: 'WS J2', sessionIds: [s1] })
    mock.load({
      unary: baseUnaryMocks({
        'session/create': ok({ sessionId: s1 }),
        'session/list': ok({
          items: [
            { sessionId: s1, title: 'CEO Draft Lead', cwd: '/tmp/ws-j2', running: false, blank: false, updatedAt: Date.parse('2026-12-01T10:00:00Z') },
          ],
        }),
      }),
      stream: {
        'workspace/follow': openStream([{ type: 'baseline', value: { items: [ws1], archivedSessionIds: [], pinnedSessionIds: [] } }]),
        'session/control': openStream([{ type: 'baseline', value: { projections: { [s1]: { asOfSeq: 0, values: { agentPreset: 'ceo' } } } } }]),
        'session/follow': frames([]),
      },
    })

    const client = await start()
    const sessions = client.ctx.get('sessions')!
    await sessions.refresh()
    const uiWorkspace = client.ctx.get('uiWorkspace')!
    const startSessionSpy = vi.spyOn(uiWorkspace, 'startSession')

    const ref = sessions.retain(s1, { source: 'mainView' })
    await ref.ready
    await flushMicrotasks(10)

    const binding = sessions.binding(s1)!
    const conv = binding.ctx.get('conversation')!
    conv.input.requestDraftInitialization(binding, { prompt: '未发送的重要草稿内容', whenDraftExists: 'replace' })
    await flushMicrotasks(4)
    expect(conv.input.for(binding.ctx).state.getSnapshot().draft).toBe('未发送的重要草稿内容')
    const mainRetainedIds = Object.values(sessions.list.getSnapshot().byId)
      .filter((row): row is NonNullable<typeof row> => row !== undefined && (row.retainedBy?.mainView ?? 0) > 0)
      .map(row => row.id)
    expect(mainRetainedIds).toEqual([s1])
    expect(sessions.binding(s1)?.ctx.get('conversation')?.input.for(binding.ctx).state.getSnapshot().draft).toBe('未发送的重要草稿内容')

    const slots = client.ctx.get('slots')!
    const hqEntry = slots.entries('main').find(e => e.options.key === COMPANY_HQ_PANEL_ID)!
    const hqProps = hqEntry.inject!() as {
      readonly startStarterMotion: (roleId: 'ceo', prompt: string, opts?: { readonly force?: boolean }) => string
    }

    expect(hqProps.startStarterMotion('ceo', 'New starter prompt')).toBe('draft-blocked')
    expect(startSessionSpy, 'BUG-567: starter launch must block without force').not.toHaveBeenCalled()
    expect(conv.input.for(binding.ctx).state.getSnapshot().draft).toBe('未发送的重要草稿内容')

    expect(hqProps.startStarterMotion('ceo', 'New starter prompt', { force: true })).toBe('started')
    expect(startSessionSpy).toHaveBeenCalledTimes(1)
    ref.release()
  })

  clientTest('J3 Cross-panel RoleProfile -> HQ forwards cultivationRole AND HQ -> RoleProfile scopes session · BUG-544 BUG-547', async ({ mock, start }) => {
    const leadAlpha = asSessionId('sess-j3-alpha')
    const stdMain = asSessionId('sess-j3-std')
    const wsAlpha = makeWorkspaceView({ id: 'ws-j3-alpha', path: '/tmp/ws-j3-alpha', title: 'Alpha', sessionIds: [leadAlpha] })
    const wsStd = makeWorkspaceView({ id: 'ws-j3-std', path: '/tmp/ws-j3-std', title: 'Std', sessionIds: [stdMain] })
    mock.load({
      unary: baseUnaryMocks({
        'session/list': ok({
          items: [
            { sessionId: leadAlpha, title: 'Alpha Lead', cwd: '/tmp/ws-j3-alpha', running: false, blank: false, updatedAt: Date.parse('2026-12-01T10:00:00Z') },
            { sessionId: stdMain, title: 'Standard Main', cwd: '/tmp/ws-j3-std', running: false, blank: false, updatedAt: Date.parse('2026-12-01T10:01:00Z') },
          ],
        }),
      }),
      stream: {
        'workspace/follow': openStream([{ type: 'baseline', value: { items: [wsAlpha, wsStd], archivedSessionIds: [], pinnedSessionIds: [] } }]),
        'session/control': openStream([{
          type: 'baseline',
          value: { projections: { [leadAlpha]: { asOfSeq: 0, values: { agentPreset: 'ceo' } }, [stdMain]: { asOfSeq: 0, values: { agentPreset: 'standard' } } } },
        }]),
        'session/follow': frames([]),
      },
    })

    const client = await start()
    const sessions = client.ctx.get('sessions')!
    await sessions.refresh()
    const mainRef = sessions.retain(leadAlpha, { source: 'mainView' })
    await flushMicrotasks(8)
    const sidebarRight = client.ctx.get('sidebarRight')!
    const openResourceSpy = vi.spyOn(sidebarRight, 'openResource')
    const slots = client.ctx.get('slots')!
    const roleEntry = slots.entries('sidebar.right.pane.tab').find(e => e.options.key === 'dsh-company-pack/role-profile')!
    const hqEntry = slots.entries('main').find(e => e.options.key === COMPANY_HQ_PANEL_ID)!
    const hqInject = hqEntry.inject!() as {
      readonly hooks: {
        readonly hqSection: { getSnapshot(): string }
        readonly cultivationRole: { getSnapshot(): string | null }
      }
      readonly openRoleProfile: (roleId: 'vp-eng', sessionId?: SessionId) => void
    }

    // 1. HQ -> RoleProfile includes ?session= (BUG-547)
    hqInject.openRoleProfile('vp-eng', leadAlpha)
    await flushMicrotasks(8)
    expect(openResourceSpy, 'BUG-547: HQ -> RoleProfile must include ?session= in resource URI')
      .toHaveBeenCalledWith(`dsh-resource://company-role/vp-eng?session=${encodeURIComponent(leadAlpha)}`)
    mainRef.release()

    // 2. RoleProfile -> HQ cultivate button forwards cultivationRole (BUG-544)
    const renderer = await createJourneyRenderer('zh', {
      resourceValue: { roleId: 'vp-eng', sessionId: leadAlpha, recentMotions: [], partialWarnings: [] },
    })
    const sessRef = await renderer.seedSession({
      id: leadAlpha,
      title: 'Alpha Lead',
      cwd: '/tmp/ws-j3-alpha',
      preset: 'ceo',
      retainedMain: true,
    })
    const roleAddr = companyRoleAddress('vp-eng', leadAlpha)
    renderer.regSlots.register({
      name: 'sidebar.right.pane.tab',
      key: 'dsh-company-pack/role-profile',
      locale: COMPANY_NS,
      inject: () => ({
        ...roleEntry.inject!(),
        useTabInfo: () => makeSidebarTabInfo(roleAddr, 'dsh-company-pack/role-profile'),
        useResource: renderer.useResource,
      }),
    }, roleEntry.component)
    const view = renderer.rt.renderSlot('sidebar.right.pane.tab', {}, { entryKey: 'dsh-company-pack/role-profile', session: sessRef })
    await renderer.rt.flush()

    const cultivateBtn = view.container.querySelector<HTMLButtonElement>('[data-role-cultivate]')
    expect(cultivateBtn).not.toBeNull()
    await act(async () => { cultivateBtn!.click() })
    await flushMicrotasks()

    expect(hqInject.hooks.hqSection.getSnapshot()).toBe('cultivation')
    expect(hqInject.hooks.cultivationRole.getSnapshot(), 'BUG-544: RoleProfile -> HQ must forward cultivationRole').toBe('vp-eng')
  })

  clientTest('J4 Blank-session slash command emits visible toast feedback · BUG-554', async ({ mock, start }) => {
    const blankId = asSessionId('sess-j4-blank')
    const ws = makeWorkspaceView({ id: 'ws-j4', path: '/tmp/ws-j4', title: 'WS J4', sessionIds: [blankId] })
    mock.load({
      unary: baseUnaryMocks({
        'session/list': ok({
          items: [
            { sessionId: blankId, title: 'Blank Lead', cwd: '/tmp/ws-j4', running: false, blank: true, updatedAt: Date.parse('2026-12-01T10:00:00Z') },
          ],
        }),
      }),
      stream: {
        'workspace/follow': openStream([{ type: 'baseline', value: { items: [ws], archivedSessionIds: [], pinnedSessionIds: [] } }]),
        'session/control': openStream([{ type: 'baseline', value: { projections: { [blankId]: { asOfSeq: 0, values: { agentPreset: 'ceo' } } } } }]),
        'session/follow': frames([]),
      },
    })

    const client = await start()
    client.ctx.get('locale')!.setLocale('en')
    await client.ctx.get('sessions')!.refresh()
    const slots = client.ctx.get('slots')!
    const toastEntry = slots.entries('shell.overlay').find(e => e.options.id === S1_CLIENT_SURFACE_IDS.toastOverlay)!

    const renderer = await createJourneyRenderer('en')
    renderer.regSlots.register({
      name: 'shell.overlay',
      id: S1_CLIENT_SURFACE_IDS.toastOverlay,
      locale: COMPANY_NS,
      inject: toastEntry.inject,
    }, toastEntry.component)
    renderer.rt.renderSlot('shell.overlay', {})

    await act(async () => {
      const bus = client.ctx as { emit(event: string, ...args: readonly unknown[]): void }
      bus.emit('command/executed', blankId, 'req', { kind: 'success', text: 'REQ checklist ready' })
    })
    await renderer.rt.flush()

    expect(document.body.textContent ?? '').toContain('/req')
    expect(document.body.textContent ?? '').toContain('REQ checklist ready')
  })

  it('J5 Form fail->reset clears stale draft AND CultivationCompose Turn-1 encodes turn=1 · BUG-562 BUG-564', async () => {
    // Part 1: StrategyPanel failed save -> Reset clears stale wiki draft (BUG-564)
    const renderer = await createJourneyRenderer('en')
    const stratSess = await renderer.seedSession({
      id: asSessionId('sess-j5-strat'),
      title: 'Strategy Lead',
      cwd: '/tmp/ws-j5',
      preset: 'ceo',
      retainedMain: true,
    })
    const store = createStartupStore({
      loaded: true,
      settings: { ...EMPTY_STARTUP_SETTINGS, wiki: null },
      options: EMPTY_STARTUP_OPTIONS,
    })
    renderer.regSlots.register({
      name: 'sidebar.right.pane.tab',
      key: 'dsh-company-pack/strategy',
      locale: COMPANY_NS,
      inject: () => ({
        store,
        load: async () => {},
        save: async () => ({ ok: false, message: 'invalid wiki' }),
        reset: async () => ({ ok: true }),
        useTabInfo: () => makeSidebarTabInfo('dsh-company-pack/strategy', 'dsh-company-pack/strategy'),
      }),
    }, StrategyPanel)
    const stratView = renderer.rt.renderSlot('sidebar.right.pane.tab', {}, { entryKey: 'dsh-company-pack/strategy', session: stratSess })
    await renderer.rt.flush()

    const wikiInput = stratView.container.querySelector<HTMLInputElement>('input')
    expect(wikiInput).not.toBeNull()
    await act(async () => { wikiInput!.focus() })
    await setControlValue(wikiInput!, '/bad/wiki/path')
    await act(async () => {
      wikiInput!.blur()
      wikiInput!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
    })
    await flushMicrotasks()
    expect(stratView.container.textContent ?? '').toContain('invalid wiki')

    const resetBtn = stratView.container.querySelector<HTMLButtonElement>(`.${strategyPanelCss['wk-strategy-reset']}`)
    expect(resetBtn).not.toBeNull()
    await act(async () => { resetBtn!.click() })
    await flushMicrotasks()
    expect(stratView.container.querySelector<HTMLInputElement>('input')?.value, 'BUG-564: Reset must clear failed wiki draft').toBe('')

    // Part 2: CultivationCompose Turn-1 preview encodes turn: 1 into submitted --context (BUG-562)
    const sentLines: string[] = []
    const row: ContextSessionRow = {
      sessionId: 'sess-j5-compose',
      title: 'Two-turn motion',
      role: 'ceo',
      member: false,
      at: 1,
      current: true,
      ref: { kind: 'session', ref: 'sess-j5-compose', label: 'Two-turn motion', role: 'ceo' },
    }
    const sources: CultivationContextSources = {
      listSessions: () => ({ ok: true, value: [row] }),
      listDeliverables: async () => ({ ok: true, value: [] }),
      readPreview: async () => ({
        ok: true,
        turn: { turn: 1, text: 'Turn 1 body' },
      }),
    }
    const composeHost = await mountNode(createElement(CultivationCompose, {
      viewerRole: 'ceo',
      currentSessionId: 'sess-j5-compose',
      sources,
      actions: {
        run: async (line: string) => {
          sentLines.push(line)
          return { ok: true, text: 'submitted' }
        },
      },
    }))
    await flushMicrotasks()

    const openBtn = composeHost.querySelector<HTMLButtonElement>(`.${cultivationCss['wk-cultivation-main-entry']} button`)
    expect(openBtn).not.toBeNull()
    await act(async () => { openBtn!.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0) }) })
    await flushMicrotasks(12)
    expect(composeHost.querySelector(`.${cultivationCss['wk-cultivation-context-card']}`), 'auto session context must finish loading before submit').not.toBeNull()

    const expectedInput = composeHost.querySelector<HTMLInputElement>(`.${cultivationCss['wk-cultivation-compose-form']} input`)
    expect(expectedInput).not.toBeNull()
    await setControlValue(expectedInput!, 'Keep Turn 1 in context payload')

    const copy = cultivationCopyFor('zh')
    const submitBtn = [...composeHost.querySelectorAll<HTMLButtonElement>('button')]
      .find(btn => (btn.textContent ?? '').trim() === copy.submit)
    expect(submitBtn).toBeDefined()
    expect(submitBtn!.disabled).toBe(false)
    await act(async () => { submitBtn!.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    await act(async () => { await new Promise((resolve) => { setTimeout(resolve, 0) }) })
    await flushMicrotasks(8)

    expect(sentLines, `problem=${composeHost.querySelector(`.${cultivationCss['wk-cultivation-problem']}`)?.textContent ?? ''}`).toHaveLength(1)
    const tokenMatch = /--context=(\S+)/.exec(sentLines[0]!)
    expect(tokenMatch).not.toBeNull()
    const decoded = decodeContextToken(tokenMatch![1]!)
    expect(decoded.ok).toBe(true)
    if (decoded.ok) expect(decoded.command.items[0]?.turn, 'BUG-562: submitted --context must carry previewed turn=1').toBe(1)
  })

  clientTest('J6 Focus handoff restores composer focus on MotionCommandDock insert and no-op New Session · BUG-550 BUG-572', async ({ mock, start }) => {
    const s1 = asSessionId('sess-j6-focus')
    const ws = makeWorkspaceView({ id: 'ws-j6', path: '/tmp/ws-j6', title: 'WS J6', sessionIds: [s1] })
    mock.load({
      unary: baseUnaryMocks({
        'session/list': ok({
          items: [
            { sessionId: s1, title: 'CEO Active Session', cwd: '/tmp/ws-j6', running: false, blank: false, updatedAt: Date.parse('2026-12-01T10:00:00Z') },
          ],
        }),
      }),
      stream: {
        'workspace/follow': openStream([{ type: 'baseline', value: { items: [ws], archivedSessionIds: [], pinnedSessionIds: [] } }]),
        'session/control': openStream([{ type: 'baseline', value: { projections: { [s1]: { asOfSeq: 0, values: { agentPreset: 'ceo', companySessionPulse: { revision: 1, delegationCount: 1 } } } } } }]),
        'session/follow': frames([]),
      },
    })

    const client = await start()
    client.ctx.get('locale')!.setLocale('en')
    const dockEntry = client.ctx.get('slots')!.entries('conversation.input.left').find(e => e.options.id === S1_CLIENT_SURFACE_IDS.motionDock)!

    const composerEl = document.createElement('div')
    composerEl.setAttribute('data-composer-input', '')
    composerEl.tabIndex = 0
    document.body.append(composerEl)

    let focusedCount = 0
    const renderer = await createJourneyRenderer('en')
    const sessRef = await renderer.seedSession({
      id: s1,
      title: 'CEO Active Session',
      cwd: '/tmp/ws-j6',
      retainedMain: true,
      projectionValues: { agentPreset: 'ceo', companySessionPulse: { revision: 1, delegationCount: 1 } },
    })
    renderer.regSlots.register({
      name: 'conversation.input.left',
      id: S1_CLIENT_SURFACE_IDS.motionDock,
      locale: COMPANY_NS,
      inject: () => ({
        ...(dockEntry.inject as (id: SessionId) => Record<string, unknown>)(s1),
        useInput: renderer.useInput,
        inputActions: renderer.inputActions,
        focusComposer: () => { focusedCount += 1; composerEl.focus() },
      }),
    }, dockEntry.component)
    const dockView = renderer.rt.renderSlot('conversation.input.left', {}, { session: sessRef })
    await renderer.rt.flush()

    const trigger = dockView.container.querySelector<HTMLButtonElement>('[data-company-checks-menu]')
    expect(trigger).not.toBeNull()
    await act(async () => { trigger!.click() })
    await flushMicrotasks()
    const firstMenuItem = document.querySelector<HTMLElement>('[role="menuitem"]')
    expect(firstMenuItem).not.toBeNull()
    await act(async () => { firstMenuItem!.click() })
    await flushMicrotasks()

    expect(focusedCount, 'BUG-550: MotionCommandDock insert must invoke focusComposer').toBe(1)
    expect(document.activeElement).toBe(composerEl)

    // Blank New Session no-op click focus handoff (BUG-572)
    const newBtn = document.createElement('button')
    newBtn.setAttribute('aria-label', 'New Session')
    document.body.append(newBtn)
    const focusedIds: string[] = []
    const disposeFocus = installNewSessionFocusReturn(document, {
      win: window,
      newSessionLabel: () => 'New Session',
      currentSession: () => s1,
      focusComposer: (id) => { focusedIds.push(id); composerEl.focus(); return true },
    })
    newBtn.focus()
    newBtn.click()
    await new Promise((resolve) => { window.setTimeout(resolve, 10) })
    expect(focusedIds).toEqual([s1])
    expect(document.activeElement).toBe(composerEl)
    disposeFocus()
  })

  it('J7 Archive + Undo + Pin lifecycle picks same-workspace neighbor and restores pin · BUG-573', () => {
    const s1 = 'sess-j7-pinned'
    const s2 = 'sess-j7-next'
    let sessions = [
      { id: s1, retainedBy: { mainView: 1 } },
      { id: s2 },
    ]
    let archived: string[] = []
    let pinned: string[] = [s1]
    const opened: string[] = []
    const pinnedCalls: string[] = []

    const fallback = createArchiveFallback({
      readSessions: () => sessions,
      readWorkspaces: () => ({
        items: [{ workspaceId: 'w-j7', sessionIds: [s1, s2] }],
        archivedSessionIds: archived,
        pinnedSessionIds: pinned,
      }),
      openSession: (id) => { opened.push(id) },
      pinSession: (id) => { pinnedCalls.push(id) },
    })

    fallback.observe()
    sessions = [{ id: s1 }, { id: s2 }]
    archived = [s1]
    pinned = []
    fallback.observe()
    expect(opened).toEqual([s2])

    // Undo restores selection & pin
    sessions = [{ id: s1 }, { id: s2, retainedBy: { mainView: 1 } }]
    archived = []
    fallback.observe()
    expect(opened).toEqual([s2, s1])
    expect(pinnedCalls).toEqual([s1])
  })

  clientTest('J8 EN client command-check & resource error-path sweep produces zero CJK characters · BUG-552', async ({ mock, start }) => {
    const s1 = asSessionId('sess-j8-en')
    const ws = makeWorkspaceView({ id: 'ws-j8', path: '/tmp/ws-j8', title: 'WS J8', sessionIds: [s1] })
    mock.load({
      unary: baseUnaryMocks({
        'session/list': ok({
          items: [
            { sessionId: s1, title: 'EN Motion Session', cwd: '/tmp/ws-j8', running: false, blank: false, updatedAt: Date.parse('2026-12-01T10:00:00Z') },
          ],
        }),
      }),
      stream: {
        'workspace/follow': openStream([{ type: 'baseline', value: { items: [ws], archivedSessionIds: [], pinnedSessionIds: [] } }]),
        'session/control': openStream([{ type: 'baseline', value: { projections: { [s1]: { asOfSeq: 0, values: { agentPreset: 'ceo' } } } } }]),
        'session/follow': frames([]),
      },
    })

    const client = await start()
    client.ctx.get('locale')!.setLocale('en')
    const enT = client.ctx.get('locale')!.bind(COMPANY_NS)

    const translated = [
      translateResourceFailure(undefined, enT, 'resource.motion.notFound'),
      translateResourceFailure(new RemoteError('session/not-found', 'Missing deliverable', { sessionId: s1 }), enT, 'resource.motion.notFound'),
      translateResourceFailure(new RemoteError('gateway/internal', 'Ledger unreadable', {}), enT, 'resource.motion.notFound'),
      translateResourceFailure(new RemoteError('gateway/cancelled', 'Request cancelled', {}), enT, 'resource.motion.notFound'),
    ]
    for (const msg of translated) {
      assertEnglishUiClean(msg, 'J8 EN translateResourceFailure')
    }

    const runner = makeMotionCheckRunner({
      execute: async (_sid, line) => ok({ result: { kind: 'error', text: `Check rejected for ${line}` } }),
    }, id => id)
    for (const kind of ['req', 'prd', 'delivery'] as const) {
      const checkRes = await runner(s1, kind, 'missing-slug')
      expect(checkRes.ok).toBe(false)
      assertEnglishUiClean(checkRes.text, `J8 EN makeMotionCheckRunner(${kind})`)
    }

    const motionEntry = client.ctx.get('slots')!.entries('sidebar.right.pane.tab').find(e => e.options.key === 'dsh-company-pack/motion-dossier')!
    const motionAddr = companyMotionAddress(s1, 'missing-slug')
    const renderer = await createJourneyRenderer('en', {
      resourceFailure: new RemoteError('session/not-found', 'Motion missing', { sessionId: s1 }),
    })
    const sessRef = await renderer.seedSession({
      id: s1,
      title: 'EN Motion Session',
      cwd: '/tmp/ws-j8',
      preset: 'ceo',
      retainedMain: true,
    })
    renderer.regSlots.register({
      name: 'sidebar.right.pane.tab',
      key: 'dsh-company-pack/motion-dossier',
      locale: COMPANY_NS,
      inject: () => ({
        ...motionEntry.inject!(),
        useTabInfo: () => makeSidebarTabInfo(motionAddr, 'dsh-company-pack/motion-dossier'),
        useResource: renderer.useResource,
      }),
    }, motionEntry.component)
    const view = renderer.rt.renderSlot('sidebar.right.pane.tab', {}, { entryKey: 'dsh-company-pack/motion-dossier', session: sessRef })
    await renderer.rt.flush()

    const errText = view.container.querySelector(`.${primitivesCss['wk-error']}`)?.textContent ?? ''
    expect(errText.length).toBeGreaterThan(0)
    assertEnglishUiClean(errText, 'J8 EN MotionDossierTab missing resource error')
  })
})
