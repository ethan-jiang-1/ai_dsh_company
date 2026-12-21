/**
 * S1 duty-host 组合层（registerDutyConsultHost）接线覆盖：
 * Hub 路径的 worker/relay/docs/pulse 效果与 onOwnerAnswer/consult/notice 回调、
 * 非 Hub 路径的 consult 路由登记、磁盘独立性与席位隔离失败早退。
 * 仅替换副作用边界（网络 worker / shell / router / inbox），直接调用回调以验证分支。
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import {
  EMPTY_COLLABORATION_INBOX,
  type CollaborationInboxSnapshot,
} from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'

interface ConsultInput {
  readonly consultId: string
  readonly from: string
  readonly to: string
  readonly threadKey: string
  readonly prompt: string
}

interface DutyReplyLike {
  readonly ok: boolean
  readonly text?: string
  readonly diagnostic?: string
  readonly needsOwner?: boolean
  readonly sessionId?: string
  readonly generation?: number
}

interface WorkerOptionsLike {
  readonly consult: (input: ConsultInput) => Promise<unknown>
  readonly notice: (message: unknown) => void | Promise<void>
  readonly onError: (error: unknown) => void
}

interface OwnerAnswerLike {
  readonly consultId: string
  readonly sessionId: string
  readonly from: string
  readonly threadKey: string
  readonly text?: string
  readonly diagnostic?: string
  readonly questionCallId?: string
}

interface ShellOptionsLike {
  readonly onOwnerAnswer?: (answer: OwnerAnswerLike) => Promise<void>
  readonly archivedIds: () => readonly unknown[]
}

interface RelayOptionsLike {
  readonly subscribe: (listener: (session: unknown, event: unknown) => void) => () => void
  readonly onError: (error: unknown) => void
}

interface DocsOptionsLike {
  readonly onError: (error: unknown) => void
}

interface ConsultRouteArgsLike {
  readonly webServer: unknown
  readonly deps: { readonly consult: (input: ConsultInput) => Promise<{ readonly text?: string }> }
}

interface RouteInputLike {
  readonly message: { readonly body: string }
  readonly deliverOwnerAnswer: (message: unknown, text: string) => void
}

interface PostNoticeInputLike {
  readonly dedupKey?: string
  readonly [key: string]: unknown
}

interface FollowupAgent {
  readonly followup: (message: unknown) => void
}

interface ScopeLike {
  readonly get: (name: string) => unknown
  readonly effect: (fn: () => unknown, label?: string) => () => void
  readonly on: (event: string, cb: (...args: unknown[]) => void) => () => void
}

const H = vi.hoisted(() => ({
  injectCallbacks: [] as Array<(scope: unknown) => void>,
  injectDeps: [] as string[][],
  warnings: [] as string[],
  effectLabels: [] as string[],
  effects: [] as Array<() => unknown>,
  disposers: [] as Array<() => void>,
  scopeOnHandlers: new Map<string, Array<(...args: unknown[]) => void>>(),
  workerOptions: undefined as WorkerOptionsLike | undefined,
  workerStops: 0,
  postNoticeInputs: [] as PostNoticeInputLike[],
  postNoticeThrows: false,
  consultRouteArgs: undefined as ConsultRouteArgsLike | undefined,
  consultRouteStops: 0,
  shellOptions: undefined as ShellOptionsLike | undefined,
  shellThrows: false,
  consultReply: undefined as DutyReplyLike | undefined,
  consultCalls: 0,
  relayOptions: undefined as RelayOptionsLike | undefined,
  relayStops: 0,
  docsOptions: undefined as DocsOptionsLike | undefined,
  docsStops: 0,
  pulseCalls: 0,
  pulseReject: false,
  routeInputs: [] as RouteInputLike[],
  routeDeliver: false,
  updateCalls: [] as string[],
  updateThrows: false,
  inbox: undefined as CollaborationInboxSnapshot | undefined,
  agentBySession: new Map<string, FollowupAgent>(),
  roster: [{ id: 'cfo' }] as readonly { readonly id?: unknown; readonly broken?: unknown }[],
  defaultPreset: 'cfo' as string | undefined,
  listThrows: false,
}))

vi.mock('../../../packages/company-pack/src/host/company-node/hub-duty.ts', () => {
  const post = vi.fn(async (input: PostNoticeInputLike) => {
    H.postNoticeInputs.push(input)
    if (H.postNoticeThrows) throw new Error('notice failed')
    return { id: 'n-1' }
  })
  return {
    postHubNotice: post,
    postHubNoticeDurably: post,
    flushHubNoticeOutbox: vi.fn(async () => 0),
    startHubDutyWorker: vi.fn((options: WorkerOptionsLike) => {
      H.workerOptions = options
      return { stop: async () => { H.workerStops += 1 } }
    }),
  }
})

vi.mock('../../../packages/company-pack/src/host/company-node/hub-docs.ts', () => ({
  startHubDocsBridge: vi.fn((options: DocsOptionsLike) => {
    H.docsOptions = options
    return { stop: async () => { H.docsStops += 1 } }
  }),
}))

vi.mock('../../../packages/company-pack/src/host/company-node/hub-pulse-sync.ts', () => ({
  refreshCompanyPulseIfEnabled: vi.fn(async () => {
    H.pulseCalls += 1
    if (H.pulseReject) throw new Error('pulse failed')
  }),
}))

vi.mock('../../../packages/company-pack/src/host/company-node/owner-answer-relay.ts', () => ({
  startOwnerAnswerRelay: vi.fn((options: RelayOptionsLike) => {
    H.relayOptions = options
    return () => { H.relayStops += 1 }
  }),
}))

vi.mock('../../../packages/company-pack/src/host/company-node/consult-http.ts', () => ({
  registerCompanyNodeConsultRoute: vi.fn((webServer: unknown, deps: ConsultRouteArgsLike['deps']) => {
    H.consultRouteArgs = { webServer, deps }
    return () => { H.consultRouteStops += 1 }
  }),
}))

vi.mock('../../../packages/company-pack/src/host/company-node/duty-shell.ts', () => ({
  DutyShell: class {
    constructor(options: ShellOptionsLike) {
      if (H.shellThrows) throw new Error('shell init failed')
      H.shellOptions = options
    }
    async consult(): Promise<DutyReplyLike> {
      H.consultCalls += 1
      return H.consultReply ?? { ok: true, text: 'ANSWER', sessionId: 'duty-x' }
    }
    dispose(): void {}
  },
}))

vi.mock('../../../packages/company-pack/src/host/company-node/duty-agent.ts', () => ({
  createDutyAgentPort: vi.fn(() => ({ ensure: async () => ({}) })),
}))

vi.mock('../../../packages/company-pack/src/host/company-node/notice-router.ts', () => ({
  routeIncomingHubNotice: vi.fn((input: RouteInputLike) => {
    H.routeInputs.push(input)
    if (H.routeDeliver) input.deliverOwnerAnswer(input.message, 'owner text')
  }),
}))

vi.mock('../../../packages/company-pack/src/host/company-node/collaboration-inbox-store.ts', () => ({
  readCollaborationInboxState: vi.fn(() => (
    H.inbox === undefined
      ? { kind: 'missing' }
      : { kind: 'ok', snapshot: H.inbox }
  )),
  updateCollaborationInbox: vi.fn(
    (workspace: string, updater: (current: CollaborationInboxSnapshot) => CollaborationInboxSnapshot) => {
      H.updateCalls.push(workspace)
      if (H.updateThrows) throw new Error('inbox write failed')
      H.inbox = updater(H.inbox ?? EMPTY_COLLABORATION_INBOX)
      return H.inbox
    },
  ),
}))

import {
  registerDutyConsultHost,
  type RegisterDutyConsultHostOptions,
} from '../../../packages/company-pack/src/host/company-node/duty-host.ts'

const roots: string[] = []
afterEach(() => {
  while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true })
  H.injectCallbacks.length = 0
  H.injectDeps.length = 0
  H.warnings.length = 0
  H.effectLabels.length = 0
  H.effects.length = 0
  H.disposers.length = 0
  H.scopeOnHandlers.clear()
  H.workerOptions = undefined
  H.workerStops = 0
  H.postNoticeInputs.length = 0
  H.postNoticeThrows = false
  H.consultRouteArgs = undefined
  H.consultRouteStops = 0
  H.shellOptions = undefined
  H.shellThrows = false
  H.consultReply = undefined
  H.consultCalls = 0
  H.relayOptions = undefined
  H.relayStops = 0
  H.docsOptions = undefined
  H.docsStops = 0
  H.pulseCalls = 0
  H.pulseReject = false
  H.routeInputs.length = 0
  H.routeDeliver = false
  H.updateCalls.length = 0
  H.updateThrows = false
  H.inbox = undefined
  H.agentBySession.clear()
  H.roster = [{ id: 'cfo' }]
  H.defaultPreset = 'cfo'
  H.listThrows = false
})

function setupDirs(): { dshHome: string; ownerWorkspace: string; dutyWorkspace: string } {
  const root = mkdtempSync(join(tmpdir(), 'dsh-duty-host-'))
  roots.push(root)
  const dshHome = join(root, 'home')
  const ownerWorkspace = join(root, 'owner-workspace')
  const dutyWorkspace = join(dshHome, 'duty-workspace')
  mkdirSync(join(dutyWorkspace, '.dsh-company'), { recursive: true })
  writeFileSync(join(dutyWorkspace, '.dsh-company', 'bundle.json'), '{}')
  mkdirSync(ownerWorkspace, { recursive: true })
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
  registerDutyConsultHost(ctx, options)
  const callback = H.injectCallbacks[H.injectCallbacks.length - 1]
  if (callback === undefined) throw new Error('inject callback not registered')
  callback(makeScope(services))
  return H.warnings
}

function requireWorker(): WorkerOptionsLike {
  const workerOptions = H.workerOptions
  if (workerOptions === undefined) throw new Error('hub duty worker was not started')
  return workerOptions
}

function requireShell(): ShellOptionsLike {
  const shellOptions = H.shellOptions
  if (shellOptions === undefined) throw new Error('DutyShell options were not captured')
  return shellOptions
}

function requireRelay(): RelayOptionsLike {
  const relayOptions = H.relayOptions
  if (relayOptions === undefined) throw new Error('owner answer relay was not started')
  return relayOptions
}

function requireDocs(): DocsOptionsLike {
  const docsOptions = H.docsOptions
  if (docsOptions === undefined) throw new Error('hub docs bridge was not started')
  return docsOptions
}

function requireConsultRoute(): ConsultRouteArgsLike {
  const consultRouteArgs = H.consultRouteArgs
  if (consultRouteArgs === undefined) throw new Error('consult route was not registered')
  return consultRouteArgs
}

describe('duty-host S1 组合层', () => {
  it('returns early for undefined self and unavailable/missing duty disk', () => {
    const ctx = makeCtx()
    registerDutyConsultHost(ctx, { self: undefined, dshHome: '/tmp/nope', ownerWorkspace: '' })
    expect(H.injectCallbacks).toHaveLength(0)

    const missing = makeCtx()
    registerDutyConsultHost(missing, { self: 'cfo', dshHome: '/definitely/missing-dsh', ownerWorkspace: '' })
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

    // consult closure → inbox summary + both statuses + inbox error catch
    H.consultReply = { ok: true, text: 'ANSWER', sessionId: 'duty-x' }
    await workerOptions.consult({ consultId: 'c-1', from: 'ceo', to: 'cfo', threadKey: 't1', prompt: 'q1' })
    expect(H.updateCalls.length).toBeGreaterThan(0)
    expect(H.inbox?.dutyAnswered[0]?.status).toBe('tier1-answered')
    H.consultReply = { ok: false, needsOwner: true, diagnostic: 'D', sessionId: 'duty-y' }
    await workerOptions.consult({ consultId: 'c-2', from: 'ceo', to: 'cfo', threadKey: 't1', prompt: 'q2' })
    expect(H.inbox?.dutyAnswered.find(item => item.consultId === 'c-2')?.status).toBe('needs-owner')
    // BUG-893：失败回复（ok=false）不得写成 tier1-answered
    H.consultReply = { ok: false, diagnostic: 'timeout', sessionId: 'duty-z' }
    await workerOptions.consult({ consultId: 'c-2b', from: 'ceo', to: 'cfo', threadKey: 't1', prompt: 'q2b' })
    expect(H.inbox?.dutyAnswered.find(item => item.consultId === 'c-2b')?.status).toBe('failed')
    H.updateThrows = true
    await workerOptions.consult({ consultId: 'c-3', from: 'ceo', to: 'cfo', threadKey: 't1', prompt: 'q3' })
    H.updateThrows = false

    // notice → route → deliverOwnerAnswerNotice (BUG-807: correlated only; drop duty-* and uncorrelated)
    const hubMessage = {
      id: 'n-1', seq: 1, fromSeat: 'ceo', toSeat: 'cfo', threadKey: 't1', parentId: 'c-out-1', kind: 'notice',
      state: 'sent', body: 'B', createdAt: 1, updatedAt: 1,
    }
    H.inbox = {
      ...(H.inbox ?? EMPTY_COLLABORATION_INBOX),
      outboundConsults: [{ consultId: 'c-out-1', toSeat: 'ceo', threadKey: 't1', createdAt: '2026-12-20T00:00:00Z' }],
    }
    H.routeDeliver = true
    await workerOptions.notice(hubMessage)
    expect(H.routeInputs.length).toBe(1)
    const followup = vi.fn()
    H.agentBySession.set('t1', { followup })
    await workerOptions.notice({ ...hubMessage, parentId: undefined })
    await workerOptions.notice({ ...hubMessage, parentId: 'unknown-consult' })
    await workerOptions.notice({ ...hubMessage, threadKey: 'duty-evil-g1' })
    expect(followup).not.toHaveBeenCalled()
    await workerOptions.notice(hubMessage)
    expect(followup).toHaveBeenCalledOnce()
    workerOptions.onError(new Error('worker failed'))

    // onOwnerAnswer: inbox write + notice with dedupKey; missing questionCallId; both failure catches
    const onOwnerAnswer = shellOptions.onOwnerAnswer
    if (onOwnerAnswer === undefined) throw new Error('onOwnerAnswer callback was not supplied')
    await onOwnerAnswer({ consultId: 'c-1', sessionId: 'd-1', from: 'ceo', threadKey: 't1', text: 'owner text', questionCallId: 'q1' })
    expect(H.postNoticeInputs.some(input => typeof input.dedupKey === 'string')).toBe(true)
    await onOwnerAnswer({ consultId: 'c-2', sessionId: 'd-2', from: 'ceo', threadKey: 't1', diagnostic: 'diag' })
    expect(H.postNoticeInputs.length).toBeGreaterThanOrEqual(2)
    await onOwnerAnswer({ consultId: 'c-3', sessionId: 'd-3', from: 'ceo', threadKey: 't1' })
    H.updateThrows = true
    await onOwnerAnswer({ consultId: 'c-4', sessionId: 'd-4', from: 'ceo', threadKey: 't1', text: 'x' })
    H.updateThrows = false
    H.postNoticeThrows = true
    await onOwnerAnswer({ consultId: 'c-5', sessionId: 'd-5', from: 'ceo', threadKey: 't1', text: 'x' })
    H.postNoticeThrows = false

    // relay subscribe/onError; docs bridge onError
    const relayOptions = requireRelay()
    const unsubscribe = relayOptions.subscribe(() => {})
    for (const handler of H.scopeOnHandlers.get('session/event') ?? []) handler({}, {})
    expect(typeof unsubscribe).toBe('function')
    unsubscribe()
    relayOptions.onError(new Error('relay failed'))
    requireDocs().onError(new Error('docs failed'))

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
    registerDutyConsultHost(ctx, { self: 'cfo', dshHome: dirs.dshHome, ownerWorkspace: '' })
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
    expect(result.text).toBe('ROUTE-OK')
    for (const dispose of H.disposers) dispose()
    expect(H.consultRouteStops).toBeGreaterThan(0)
  })

  // 负例留证 2026-12-20：BUG-809 —— `write-gate` 生效时 `duty-host` 仍启动 hub duty worker 与 docs bridge，
  //   且 `writeTextInside`/`removeTextInside` 绕过停写闸（红）。
  it('BUG-809：停写闸生效时 duty-host 拒绝启动 worker/docs bridge，且 writeTextInside/removeTextInside 拒写', async () => {
    const { blockCompanyWrites, unblockCompanyWrites } = await import('../../../packages/company-pack/src/host/run-bundle/write-gate.ts')
    const { writeTextInside, removeTextInside } = await import('../../../packages/company-pack/src/host/fs/safe-file.ts')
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
