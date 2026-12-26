/**
 * S1 duty-host 组合层（registerDutyConsultHost）接线覆盖（零 `vi.mock`）：
 * 通过 `options.deps` 注入网络/轮询/端口副作用边界，保留 `collaboration-inbox-store` 等真实落盘路径，
 * 覆盖 Hub 路径的 worker/relay/docs/pulse/outbox 与回调、非 Hub 路由登记、磁盘独立性与席位隔离早退。
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import {
  EMPTY_COLLABORATION_INBOX,
  type CollaborationInboxSnapshot,
} from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'
import type { DutyConsultReply, DutyOwnerAnswer } from '../../../packages/company-pack/src/host/company-node/duty-shell.ts'
import type { HubMessageView } from '../../../packages/company-pack/src/host/hub/hub-store.ts'
import {
  readCollaborationInboxState,
  updateCollaborationInbox,
} from '../../../packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import {
  registerDutyConsultHost,
  type DutyHostDeps,
  type RegisterDutyConsultHostOptions,
} from '../../../packages/company-pack/src/host/company-node/duty-host.ts'
import { blockCompanyWrites, unblockCompanyWrites } from '../../../packages/company-pack/src/host/run-bundle/write-gate.ts'
import { removeTextInside, writeTextInside } from '../../../packages/company-pack/src/host/fs/safe-file.ts'

interface FollowupAgent {
  readonly followup: (message: unknown) => void
}

interface ScopeLike {
  readonly get: (name: string) => unknown
  readonly effect: (fn: () => unknown, label?: string) => () => void
  readonly on: (event: string, cb: (...args: unknown[]) => void) => () => void
}

type WorkerOptions = Parameters<DutyHostDeps['startHubDutyWorker']>[0]
type ShellOptions = Parameters<DutyHostDeps['createDutyShell']>[0]
type RelayOptions = Parameters<DutyHostDeps['startOwnerAnswerRelay']>[0]
type DocsOptions = Parameters<DutyHostDeps['startHubDocsBridge']>[0]
type ConsultRouteDeps = Parameters<DutyHostDeps['registerCompanyNodeConsultRoute']>[1]
type PostNoticeInput = Parameters<DutyHostDeps['postHubNoticeDurably']>[0]
type RouteInput = Parameters<DutyHostDeps['routeIncomingHubNotice']>[0]

interface HarnessState {
  injectCallbacks: Array<(scope: unknown) => void>
  injectDeps: string[][]
  warnings: string[]
  effectLabels: string[]
  effects: Array<() => unknown>
  disposers: Array<() => void>
  scopeOnHandlers: Map<string, Array<(...args: unknown[]) => void>>
  workerOptions: WorkerOptions | undefined
  workerStops: number
  postNoticeInputs: PostNoticeInput[]
  postNoticeThrows: boolean
  consultRouteArgs: { readonly webServer: unknown; readonly deps: ConsultRouteDeps } | undefined
  consultRouteStops: number
  shellOptions: ShellOptions | undefined
  shellThrows: boolean
  consultReply: DutyConsultReply | undefined
  consultCalls: number
  relayOptions: RelayOptions | undefined
  relayStops: number
  docsOptions: DocsOptions | undefined
  docsStops: number
  pulseCalls: number
  pulseReject: boolean
  routeInputs: RouteInput[]
  routeDeliver: boolean
  updateCalls: string[]
  updateThrows: boolean
  agentBySession: Map<string, FollowupAgent>
  roster: readonly { readonly id?: unknown; readonly broken?: unknown }[]
  defaultPreset: string | undefined
  listThrows: boolean
}

function createHarness(): HarnessState {
  return {
    injectCallbacks: [],
    injectDeps: [],
    warnings: [],
    effectLabels: [],
    effects: [],
    disposers: [],
    scopeOnHandlers: new Map(),
    workerOptions: undefined,
    workerStops: 0,
    postNoticeInputs: [],
    postNoticeThrows: false,
    consultRouteArgs: undefined,
    consultRouteStops: 0,
    shellOptions: undefined,
    shellThrows: false,
    consultReply: undefined,
    consultCalls: 0,
    relayOptions: undefined,
    relayStops: 0,
    docsOptions: undefined,
    docsStops: 0,
    pulseCalls: 0,
    pulseReject: false,
    routeInputs: [],
    routeDeliver: false,
    updateCalls: [],
    updateThrows: false,
    agentBySession: new Map(),
    roster: [{ id: 'cfo' }],
    defaultPreset: 'cfo',
    listThrows: false,
  }
}

let H = createHarness()

function makeDeps(): Partial<DutyHostDeps> {
  return {
    postHubNoticeDurably: async (input) => {
      H.postNoticeInputs.push(input)
      if (H.postNoticeThrows) throw new Error('notice failed')
      return {
        delivery: 'sent',
        dedupKey: input.dedupKey ?? 'k-1',
        message: {
          id: 'n-1', seq: 1, fromSeat: 'cfo', toSeat: input.to, threadKey: input.threadKey,
          kind: 'notice', state: 'sent', body: input.body, createdAt: 1, updatedAt: 1,
        },
      }
    },
    flushHubNoticeOutbox: async () => 0,
    startHubDutyWorker: (options) => {
      H.workerOptions = options
      return { stop: async () => { H.workerStops += 1 } }
    },
    startHubDocsBridge: (options) => {
      H.docsOptions = options
      return { stop: async () => { H.docsStops += 1 } }
    },
    refreshCompanyPulseIfEnabled: async () => {
      H.pulseCalls += 1
      if (H.pulseReject) throw new Error('pulse failed')
    },
    startOwnerAnswerRelay: (options) => {
      H.relayOptions = options
      return () => { H.relayStops += 1 }
    },
    registerCompanyNodeConsultRoute: (webServer, deps) => {
      H.consultRouteArgs = { webServer, deps }
      return () => { H.consultRouteStops += 1 }
    },
    createDutyShell: (options) => {
      if (H.shellThrows) throw new Error('shell init failed')
      H.shellOptions = options
      return {
        async consult(): Promise<DutyConsultReply> {
          H.consultCalls += 1
          return H.consultReply ?? { ok: true, text: 'ANSWER', sessionId: 'duty-x' }
        },
        dispose(): void {},
      }
    },
    createDutyAgentPort: () => ({
      ensure: async () => ({
        id: SessionId('duty-stub'),
        onEvent: () => () => {},
        followup: () => {},
      }),
    }),
    routeIncomingHubNotice: (input) => {
      H.routeInputs.push(input)
      if (H.routeDeliver) input.deliverOwnerAnswer(input.message, 'owner text')
      return true
    },
    deliverPendingOwnerAnswers: () => 0,
    readCollaborationInboxState: workspace => readCollaborationInboxState(workspace),
    updateCollaborationInbox: (workspace, updater) => {
      H.updateCalls.push(workspace)
      if (H.updateThrows) throw new Error('inbox write failed')
      return updateCollaborationInbox(workspace, updater)
    },
  }
}

const roots: string[] = []
afterEach(() => {
  while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true })
  H = createHarness()
})

function setupDirs(): { dshHome: string; ownerWorkspace: string; dutyWorkspace: string } {
  const root = mkdtempSync(join(tmpdir(), 'dsh-duty-host-'))
  roots.push(root)
  const dshHome = join(root, 'home')
  const ownerWorkspace = join(root, 'owner-workspace')
  const dutyWorkspace = join(dshHome, 'duty-workspace')
  mkdirSync(join(dutyWorkspace, '.dsh-company'), { recursive: true })
  writeFileSync(join(dutyWorkspace, '.dsh-company', 'bundle.json'), '{}')
  mkdirSync(join(ownerWorkspace, '.dsh-company'), { recursive: true })
  return { dshHome, ownerWorkspace, dutyWorkspace }
}

function makeCtx(): Context {
  const ctx = new Context()
  Object.assign(ctx, {
    logger: { warn: (msg: string) => { H.warnings.push(msg) } },
    inject: (deps: string[], callback: (scope: unknown) => void) => {
      H.injectDeps.push(deps)
      H.injectCallbacks.push(callback)
    },
  })
  return ctx
}

function defaultServices(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    webServer: { register: () => () => {} },
    agents: { get: (id: string) => H.agentBySession.get(id) },
    agentPresets: {
      list: async () => {
        if (H.listThrows) throw new Error('list failed')
        return H.roster
      },
      defaultId: H.defaultPreset,
    },
    sessionPersistence: {},
    workspaceRegistry: { archivedSessionIds: [] },
    approval: {},
    agentDefaultModel: {},
    sessionTitle: {},
    ...overrides,
  }
}

function makeScope(services: Record<string, unknown>): ScopeLike {
  return {
    get: (name: string) => services[name],
    effect: (fn: () => unknown, label?: string) => {
      H.effects.push(fn)
      H.effectLabels.push(label ?? '')
      const disposer = fn()
      if (typeof disposer !== 'function') return () => {}
      const release = disposer as () => void
      H.disposers.push(release)
      return () => { release() }
    },
    on: (event: string, cb: (...args: unknown[]) => void) => {
      const list = H.scopeOnHandlers.get(event) ?? []
      list.push(cb)
      H.scopeOnHandlers.set(event, list)
      return () => {
        H.scopeOnHandlers.set(event, list.filter(item => item !== cb))
      }
    },
  }
}

const flush = async (): Promise<void> => {
  await new Promise(resolve => setTimeout(resolve, 0))
}

function registerAndInject(options: RegisterDutyConsultHostOptions, services = defaultServices()): string[] {
  const ctx = makeCtx()
  registerDutyConsultHost(ctx, { deps: makeDeps(), ...options })
  const callback = H.injectCallbacks[H.injectCallbacks.length - 1]
  if (callback === undefined) throw new Error('inject callback not registered')
  callback(makeScope(services))
  return H.warnings
}

function requireWorker(): WorkerOptions {
  const workerOptions = H.workerOptions
  if (workerOptions === undefined) throw new Error('hub duty worker was not started')
  return workerOptions
}

function requireShell(): ShellOptions {
  const shellOptions = H.shellOptions
  if (shellOptions === undefined) throw new Error('DutyShell options were not captured')
  return shellOptions
}

function requireRelay(): RelayOptions {
  const relayOptions = H.relayOptions
  if (relayOptions === undefined) throw new Error('owner answer relay was not started')
  return relayOptions
}

function requireDocs(): DocsOptions {
  const docsOptions = H.docsOptions
  if (docsOptions === undefined) throw new Error('hub docs bridge was not started')
  return docsOptions
}

function requireConsultRoute(): { readonly webServer: unknown; readonly deps: ConsultRouteDeps } {
  const consultRouteArgs = H.consultRouteArgs
  if (consultRouteArgs === undefined) throw new Error('consult route was not registered')
  return consultRouteArgs
}

function currentInbox(workspace: string): CollaborationInboxSnapshot {
  const state = readCollaborationInboxState(workspace)
  return state.kind === 'ok' ? state.snapshot : EMPTY_COLLABORATION_INBOX
}

describe('duty-host S1 组合层', () => {
  it('returns early for undefined self and unavailable/missing duty disk', () => {
    const ctx = makeCtx()
    registerDutyConsultHost(ctx, { self: undefined, dshHome: '/tmp/nope', ownerWorkspace: '', deps: makeDeps() })
    expect(H.injectCallbacks).toHaveLength(0)

    const missing = makeCtx()
    registerDutyConsultHost(missing, { self: 'cfo', dshHome: '/definitely/missing-dsh', ownerWorkspace: '', deps: makeDeps() })
    expect(H.injectCallbacks).toHaveLength(0)
    expect(H.warnings.length).toBeGreaterThan(0)
  })

  it('hub path: wires worker/relay/docs/pulse and exercises all callbacks', async () => {
    const { dshHome, ownerWorkspace } = setupDirs()
    const services = defaultServices()
    registerAndInject({
      self: 'cfo', dshHome, ownerWorkspace,
      hub: { url: 'http://hub.local', companyId: 'co' }, hubToken: 'hub-token',
    }, services)
    await flush()

    const workerOptions = requireWorker()
    const shellOptions = requireShell()
    expect(H.effectLabels).toEqual(expect.arrayContaining([
      'company-node: hub duty worker', 'company-node: owner-answer relay',
      'company-node: hub docs bridge', 'company-node: hub pulse refresh',
    ]))
    expect(H.pulseCalls).toBeGreaterThan(0)
    expect(shellOptions.archivedIds()).toEqual([])

    // consult closure → 真实落盘 collaboration-inbox + 各种状态 + inbox 写错捕获
    H.consultReply = { ok: true, text: 'ANSWER', sessionId: 'duty-x' }
    await workerOptions.consult({ consultId: 'c-1', from: 'ceo', to: 'cfo', threadKey: 't1', prompt: 'q1' })
    expect(H.updateCalls.length).toBeGreaterThan(0)
    expect(currentInbox(ownerWorkspace).dutyAnswered.find(item => item.consultId === 'c-1')?.status).toBe('tier1-answered')

    H.consultReply = { ok: false, failure: 'blocked', needsOwner: true, diagnostic: 'D', sessionId: 'duty-y' }
    await workerOptions.consult({ consultId: 'c-2', from: 'ceo', to: 'cfo', threadKey: 't1', prompt: 'q2' })
    expect(currentInbox(ownerWorkspace).dutyAnswered.find(item => item.consultId === 'c-2')?.status).toBe('needs-owner')

    // BUG-893：失败回复（ok=false）不得写成 tier1-answered
    H.consultReply = { ok: false, failure: 'timeout', diagnostic: 'timeout', sessionId: 'duty-z' }
    await workerOptions.consult({ consultId: 'c-2b', from: 'ceo', to: 'cfo', threadKey: 't1', prompt: 'q2b' })
    expect(currentInbox(ownerWorkspace).dutyAnswered.find(item => item.consultId === 'c-2b')?.status).toBe('failed')

    H.updateThrows = true
    await workerOptions.consult({ consultId: 'c-3', from: 'ceo', to: 'cfo', threadKey: 't1', prompt: 'q3' })
    H.updateThrows = false

    // notice → route → deliverOwnerAnswerNotice (BUG-807: correlated only; drop duty-* and uncorrelated)
    const hubMessage: HubMessageView = {
      id: 'n-1', seq: 1, fromSeat: 'ceo', toSeat: 'cfo', threadKey: 't1', parentId: 'c-out-1', kind: 'notice',
      state: 'sent', body: 'B', createdAt: 1, updatedAt: 1,
    }
    updateCollaborationInbox(ownerWorkspace, current => ({
      ...current,
      outboundConsults: [{ consultId: 'c-out-1', toSeat: 'ceo', threadKey: 't1', createdAt: '2026-12-20T00:00:00Z' }],
    }))
    H.routeDeliver = true
    await workerOptions.notice?.(hubMessage)
    expect(H.routeInputs.length).toBe(1)
    const followup = vi.fn()
    H.agentBySession.set('t1', { followup })
    const { parentId: _dropParent, ...withoutParent } = hubMessage
    await workerOptions.notice?.(withoutParent)
    await workerOptions.notice?.({ ...hubMessage, parentId: 'unknown-consult' })
    await workerOptions.notice?.({ ...hubMessage, threadKey: 'duty-evil-g1' })
    expect(followup).not.toHaveBeenCalled()
    await workerOptions.notice?.(hubMessage)
    expect(followup).toHaveBeenCalledOnce()
    workerOptions.onError?.(new Error('worker failed'))

    // onOwnerAnswer: inbox write + notice with dedupKey; missing questionCallId; both failure catches
    const onOwnerAnswer = shellOptions.onOwnerAnswer
    if (onOwnerAnswer === undefined) throw new Error('onOwnerAnswer callback was not supplied')
    const okAnswer: DutyOwnerAnswer = {
      ok: true, consultId: 'c-1', sessionId: 'd-1', generation: 1, from: 'ceo', to: 'cfo', threadKey: 't1', text: 'owner text', questionCallId: 'q1',
    }
    await onOwnerAnswer(okAnswer)
    expect(H.postNoticeInputs.some(input => typeof input.dedupKey === 'string')).toBe(true)
    await onOwnerAnswer({
      ok: false, failure: 'blocked', consultId: 'c-2', sessionId: 'd-2', generation: 1, from: 'ceo', to: 'cfo', threadKey: 't1', diagnostic: 'diag',
    })
    expect(H.postNoticeInputs.length).toBeGreaterThanOrEqual(2)
    await onOwnerAnswer({
      ok: false, failure: 'timeout', consultId: 'c-3', sessionId: 'd-3', generation: 1, from: 'ceo', to: 'cfo', threadKey: 't1',
    })
    H.updateThrows = true
    await onOwnerAnswer({
      ok: true, consultId: 'c-4', sessionId: 'd-4', generation: 1, from: 'ceo', to: 'cfo', threadKey: 't1', text: 'x',
    })
    H.updateThrows = false
    H.postNoticeThrows = true
    await onOwnerAnswer({
      ok: true, consultId: 'c-5', sessionId: 'd-5', generation: 1, from: 'ceo', to: 'cfo', threadKey: 't1', text: 'x',
    })
    H.postNoticeThrows = false

    // relay subscribe/onError; docs bridge onError
    const relayOptions = requireRelay()
    const unsubscribe = relayOptions.subscribe(() => {})
    for (const handler of H.scopeOnHandlers.get('session/event') ?? []) handler({}, {})
    expect(typeof unsubscribe).toBe('function')
    unsubscribe()
    relayOptions.onError?.(new Error('relay failed'))
    requireDocs().onError?.(new Error('docs failed'))

    // pulse rejection catch + disposers (abort/clearInterval/worker stop)
    H.pulseReject = true
    const pulseEffect = H.effects.find((_, index) => H.effectLabels[index] === 'company-node: hub pulse refresh')
    H.effects.forEach((fn, index) => {
      if (H.effectLabels[index] === 'company-node: hub pulse refresh') fn()
    })
    expect(pulseEffect).toBeDefined()
    await flush()
    H.pulseReject = false
    for (const dispose of H.disposers) dispose()
    await flush()
    expect(H.workerStops).toBeGreaterThan(0)
    expect(H.docsStops).toBeGreaterThan(0)
    expect(H.relayStops).toBeGreaterThan(0)
    expect(H.warnings.length).toBeGreaterThan(0)
  })

  it('early returns: preset list failure, isolation failure, missing hub token, shell failure', async () => {
    const dirs = setupDirs()
    H.listThrows = true
    registerAndInject({ self: 'cfo', dshHome: dirs.dshHome, ownerWorkspace: dirs.ownerWorkspace, hub: { url: 'http://hub.local', companyId: 'co' }, hubToken: 'tok' })
    await flush()
    H.listThrows = false

    H.roster = [{ id: 'cfo' }, { id: 'ceo' }]
    registerAndInject({ self: 'cfo', dshHome: dirs.dshHome, ownerWorkspace: dirs.ownerWorkspace, hub: { url: 'http://hub.local', companyId: 'co' }, hubToken: 'tok' })
    await flush()
    H.roster = [{ id: 'cfo' }]

    const saved = process.env.COMPANY_HUB_TOKEN
    delete process.env.COMPANY_HUB_TOKEN
    registerAndInject({ self: 'cfo', dshHome: dirs.dshHome, ownerWorkspace: dirs.ownerWorkspace, hub: { url: 'http://hub.local', companyId: 'co' } })
    await flush()
    if (saved !== undefined) process.env.COMPANY_HUB_TOKEN = saved

    H.shellThrows = true
    registerAndInject({ self: 'cfo', dshHome: dirs.dshHome, ownerWorkspace: dirs.ownerWorkspace, hub: { url: 'http://hub.local', companyId: 'co' }, hubToken: 'tok' })
    await flush()
    H.shellThrows = false

    expect(H.warnings.length).toBeGreaterThanOrEqual(4)
  })

  it('non-hub path registers the consult route; missing services or webServer return early', async () => {
    const dirs = setupDirs()
    const ctx = makeCtx()
    registerDutyConsultHost(ctx, { self: 'cfo', dshHome: dirs.dshHome, ownerWorkspace: '', deps: makeDeps() })
    const callback = H.injectCallbacks[0]
    if (callback === undefined) throw new Error('no inject callback')

    // Falsy webServer → return before async work
    callback(makeScope(defaultServices({ webServer: undefined })))
    await flush()
    expect(H.consultRouteArgs).toBeUndefined()

    // Missing each required service → readDutyAgentServices returns undefined
    for (const key of ['agents', 'agentPresets', 'sessionPersistence', 'workspaceRegistry', 'approval', 'agentDefaultModel', 'sessionTitle']) {
      const services = defaultServices()
      Reflect.deleteProperty(services, key)
      callback(makeScope(services))
    }
    await flush()
    expect(H.consultRouteArgs).toBeUndefined()

    callback(makeScope(defaultServices()))
    await flush()
    const args = requireConsultRoute()
    H.consultReply = { ok: true, text: 'ROUTE-OK' }
    const result = await args.deps.consult({ consultId: 'c-1', from: 'ceo', to: 'cfo', threadKey: 't1', prompt: 'q' })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.text).toBe('ROUTE-OK')
    for (const dispose of H.disposers) dispose()
    expect(H.consultRouteStops).toBeGreaterThan(0)
  })

  // 负例留证 2026-12-20：BUG-809 —— `write-gate` 生效时 `duty-host` 仍启动 hub duty worker 与 docs bridge，
  //   且 `writeTextInside`/`removeTextInside` 绕过停写闸（红）。
  it('BUG-809：停写闸生效时 duty-host 拒绝启动 worker/docs bridge，且 writeTextInside/removeTextInside 拒写', async () => {
    const dirs = setupDirs()
    const token = Symbol('bug-809')
    blockCompanyWrites('lease held', 'lease held', token)
    try {
      const ctx = makeCtx()
      registerDutyConsultHost(ctx, {
        self: 'cfo',
        dshHome: dirs.dshHome,
        ownerWorkspace: dirs.ownerWorkspace,
        hub: { url: 'http://hub.local', companyId: 'co' },
        hubToken: 'tok',
        deps: makeDeps(),
      })
      for (const cb of H.injectCallbacks) cb(makeScope(defaultServices()))
      await flush()
      expect(H.workerOptions).toBeUndefined()
      expect(H.docsOptions).toBeUndefined()

      const target = join(dirs.ownerWorkspace, 'blocked.md')
      expect(writeTextInside(dirs.ownerWorkspace, target, 'NO')).toBe(false)
      expect(existsSync(target)).toBe(false)
      unblockCompanyWrites(token)
      expect(writeTextInside(dirs.ownerWorkspace, target, 'YES')).toBe(true)
      blockCompanyWrites('lease held', 'lease held', token)
      expect(removeTextInside(dirs.ownerWorkspace, target)).toBe(false)
      expect(existsSync(target)).toBe(true)
      unblockCompanyWrites(token)

      // 目标工作区自身 bundle.json 为更高版本（v: 99）时，即使全局写闸未锁也拒绝写删
      const v99Ws = join(dirs.ownerWorkspace, '../v99-ws')
      mkdirSync(join(v99Ws, '.dsh-company'), { recursive: true })
      writeFileSync(join(v99Ws, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))
      const existing = join(v99Ws, 'keep.md')
      writeFileSync(existing, 'KEEP')
      expect(writeTextInside(v99Ws, join(v99Ws, 'new.md'), 'NO')).toBe(false)
      expect(existsSync(join(v99Ws, 'new.md'))).toBe(false)
      expect(removeTextInside(v99Ws, existing)).toBe(false)
      expect(existsSync(existing)).toBe(true)
    } finally {
      unblockCompanyWrites(token)
    }
  })
})
