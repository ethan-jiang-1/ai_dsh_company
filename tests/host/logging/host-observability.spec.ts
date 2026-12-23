import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import { Session, SessionStore, pluginRecordOf } from '@deepseek-ai/dsh-session-store'
import {
  createLiveSession,
  createUnpublishedSession,
  MemorySessionDataService,
  mountAgentLoopTestDependencies,
  mountAgentLoopTestHarness,
} from '@deepseek-ai/dsh-agent-loop-testkit'
import { defineContentToolFixture, executeModelToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  HOST_LOG_REL,
  companyLogger,
  installCompanyHostLogger,
  recordCompanySessionTrace,
  redactLogText,
} from '../../../packages/company-pack/src/host/logging/host-observability.ts'
import { registerPrdGate } from '../../../packages/company-pack/src/host/commands/prd-gate.ts'
import { registerTeamSeatGuard } from '../../../packages/company-pack/src/host/delegation/team-seat-guard.ts'
import { registerSubagentRetry } from '../../../packages/company-pack/src/host/delegation/subagent-retry.ts'
import { registerClientDiagnostics } from '../../../packages/company-pack/src/host/commands/client-diagnostics.ts'
import { createCompanyLanguageState } from '../../../packages/company-pack/src/host/language/company-language.ts'
import { LEASE_HEARTBEAT_MS, acquireCompanyLease, leasePath, readCompanyLeaseStatus } from '../../../packages/company-pack/src/host/run-bundle/lease.ts'
import { unblockCompanyWrites } from '../../../packages/company-pack/src/host/run-bundle/write-gate.ts'
const CJK_IDEOGRAPH_RE = /[\u3400-\u9fff]/u
const CHINESE_PUNCT_RE = /[、；：（）「」【】，。？！《》“”]/u
const RAW_ISO_TIMESTAMP_RE = /\d{4}-\d{2}-\d{2}T\d{2}:/

function assertEnglishUiClean(rendered: string, context = 'rendered en output'): void {
  expect(rendered.trim(), `${context}: expected non-empty output`).not.toBe('')
  expect(rendered, `${context}: leaked CJK characters`).not.toMatch(CJK_IDEOGRAPH_RE)
  expect(rendered, `${context}: leaked Chinese punctuation`).not.toMatch(CHINESE_PUNCT_RE)
  expect(rendered, `${context}: leaked raw ISO timestamp`).not.toMatch(RAW_ISO_TIMESTAMP_RE)
}

const tempDirs: string[] = []
const sessionContexts: Context[] = []
function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

async function makeDetachedSession(id: SessionId): Promise<Session> {
  const ctx = new Context()
  sessionContexts.push(ctx)
  await ctx.plugin(MemorySessionDataService)
  return createUnpublishedSession(ctx, { id })
}

afterEach(async () => {
  vi.useRealTimers()
  unblockCompanyWrites()
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
  while (sessionContexts.length > 0) await sessionContexts.pop()?.fiber.dispose()
})

describe('Host 原生留痕层（host-observability）', () => {
  it('常驻 Cordis exporter（levels:{default:2}）捕获 warn/info/error、过滤无关子系统、脱敏并支持轮转与 dispose', async () => {
    const home = makeTempDir('host-obs-')
    const ctx = new Context()
    const hostLog = installCompanyHostLogger(ctx, home, { workspace: '/repo/ws', maxBytes: 512, ringLimit: 10 })

    companyLogger(ctx, 'lease').warn('company-pack: lease warning http://127.0.0.1/?token=tok_secret_123 Bearer abcdef123456 sk-secret999999')
    companyLogger(ctx, 'workspace').info('company-pack: workspace ready')
    ctx.logger('unrelated-vendor-plugin').warn('should not be captured')

    expect(hostLog.count()).toBe(2)
    const entries = hostLog.recent(5)
    expect(entries).toHaveLength(2)
    expect(entries[0]).toMatchObject({ level: 'warn', name: 'company:lease', workspace: '/repo/ws' })
    expect(entries[0]!.message).toContain('token=<redacted>')
    expect(entries[0]!.message).toContain('Bearer <redacted>')
    expect(entries[0]!.message).toContain('sk-<redacted>')
    expect(entries[0]!.message).not.toContain('tok_secret_123')
    expect(entries[0]!.message).not.toContain('abcdef123456')
    expect(entries[0]!.message).not.toContain('secret999999')

    const logFile = join(home, HOST_LOG_REL)
    expect(existsSync(logFile)).toBe(true)
    const lines = readFileSync(logFile, 'utf8').trim().split('\n').map(line => JSON.parse(line) as { name: string; level: string })
    expect(lines.map(l => `${l.level}:${l.name}`)).toEqual(['warn:company:lease', 'info:company:workspace'])

    // 触发 512B 轮转：生成 .1 备份
    for (let i = 0; i < 6; i += 1) {
      companyLogger(ctx, 'gate').warn(`company-pack: padding-${String(i)}-${'x'.repeat(120)}`)
    }
    expect(existsSync(`${logFile}.1`)).toBe(true)

    // dispose 后不再写入内存环或文件
    const beforeDisposeCount = hostLog.count()
    await ctx.fiber.dispose()
    companyLogger(ctx, 'lease').warn('company-pack: after dispose should not be recorded')
    expect(hostLog.count()).toBe(beforeDisposeCount)
  })

  it('recordCompanySessionTrace 写原生 ignorable plugin:company/* 记录，零污染模型消息；非 Session 桩 fail-safe', async () => {
    const session = await makeDetachedSession(SessionId('sess-obs-1'))
    const seq = recordCompanySessionTrace(session, 'plugin:company/present-gate', {
      outcome: 'deny',
      slug: 'demo-motion',
      reason: 'validation-failed',
      errorsCount: 2,
      durationMs: 14,
    })
    expect(seq).toBe(0)
    const events = session.snapshotEvents()
    expect(events).toHaveLength(1)
    expect(events[0]?.ignorable).toBe(true)
    const parsed = pluginRecordOf(events[0]!)
    expect(parsed).toMatchObject({
      type: 'plugin:company/present-gate',
      data: { outcome: 'deny', slug: 'demo-motion', reason: 'validation-failed', errorsCount: 2, durationMs: 14 },
    })
    // 纯 log-only：绝不进入模型可见消息历史
    expect(session.deriveMessages()).toEqual([])

    // 非真实 Session 桩安全返回 undefined，绝不抛错
    expect(recordCompanySessionTrace({ header: { cwd: '/tmp' } }, 'plugin:company/seat-guard', {
      tool: 'spawn_teammate',
      preset: 'worker',
      reason: 'support-seat-no-team',
    })).toBeUndefined()
  })

  it('安全格式化结构化日志参数，并跳过空消息与无关命名空间', async () => {
    const home = makeTempDir('host-obs-format-')
    const ctx = new Context()
    const hostLog = installCompanyHostLogger(ctx, home)

    companyLogger(ctx, 'fmt').warn('company-pack: fmt %o %o %o %o', 'text', 7n, null, { a: 1 })
    companyLogger(ctx, 'fmt').warn('company-pack: err %O', new Error('boom'))
    const unserializable: Record<string, unknown> = {}
    Object.defineProperty(unserializable, 'x', { enumerable: true, get() { throw new Error('getter') } })
    companyLogger(ctx, 'fmt').warn('company-pack: bad %O', unserializable)
    companyLogger(ctx, 'fmt').warn('')
    ctx.logger('unrelated-vendor-plugin').warn('x %o', { a: 1 })

    expect(hostLog.count()).toBe(3)
    const messages = hostLog.recent(5).map(entry => entry.message)
    expect(messages[0]).toContain('text 7n null {"a":1}')
    expect(messages[1]).toContain('boom')
    expect(messages[2]).toContain('[Unserializable]')
    await ctx.fiber.dispose()
  })

  it('registerPrdGate 端到端写入 plugin:company/present-gate（allow / deny / skip / error）并镜像 warn', async () => {
    const home = makeTempDir('host-obs-gate-')
    const ws = makeTempDir('host-obs-ws-')
    mkdirSync(join(ws, '.dsh-company', 'deliverables', 'bad-slug'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company', 'deliverables', 'bad-slug', 'meta.md'), 'numbering: bad-value\n', 'utf8')
    mkdirSync(join(ws, '.dsh-company', 'deliverables', 'old-slug'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company', 'deliverables', 'old-slug', 'meta.md'), 'title: legacy\n', 'utf8')

    const ctx = new Context()
    const hostLog = installCompanyHostLogger(ctx, home, { workspace: ws })
    await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' } })
    ctx.tools.register(defineContentToolFixture({
      name: 'present',
      description: 'fixture present',
      parameters: {
        files: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: true,
            properties: { path: { type: 'string' } },
          },
        },
      },
      async execute() { return [{ type: 'text', text: 'ok' }] },
    }))
    const harness = await mountAgentLoopTestHarness(ctx)
    const agent = await harness.create(SessionId('sess-gate-1'), {}, { cwd: ws })

    const runWithGate = async (
      callId: string,
      path: string,
      overrides: Parameters<typeof registerPrdGate>[1] = {},
    ) => {
      const gateFiber = ctx.plugin({
        inject: ['tools'],
        apply: (child) => { registerPrdGate(child, overrides) },
      })
      await gateFiber
      try {
        return await executeModelToolFixture(ctx, {
          callId: ToolCallId(callId),
          name: 'present',
          arguments: { files: [{ path }] },
          agent,
          signal: new AbortController().signal,
        })
      } finally {
        await gateFiber.dispose()
      }
    }

    // 1. deny 分支（非法 numbering）
    const denyRes = await runWithGate('gate-deny', join(ws, '.dsh-company', 'deliverables', 'bad-slug', 'final.md'))
    expect(denyRes.isError).toBe(true)

    // 2. skip 分支（旧动议无 numbering）
    const skipRes = await runWithGate('gate-skip', join(ws, '.dsh-company', 'deliverables', 'old-slug', 'final.md'))
    expect(skipRes.isError).toBe(false)

    // 3. allow 分支（合法 numbering + 通过校验）
    const allowRes = await runWithGate('gate-allow', join(ws, '.dsh-company', 'deliverables', 'ok-slug', 'final.md'), {
      readFile: (_root, rel) => {
        if (rel.endsWith('meta.md')) return { kind: 'text', text: 'numbering: identity\n' }
        if (rel.endsWith('drafts/mrd.md')) return { kind: 'text', text: '# MRD\n' }
        if (rel.endsWith('drafts/prd.md')) return { kind: 'text', text: '# PRD\n' }
        return { kind: 'missing' }
      },
      check: () => ({ ok: true, errors: [], mrdCount: 1, reqCount: 1, acCount: 1 }),
      checkReq: () => ({
        ok: true,
        skipped: false,
        reason: '',
        errors: [],
        warnings: [],
        layers: [],
        index: { definitions: [], edges: [], counts: { MR: 0, REQ: 0, IF: 0, TC: 0, AC: 0 }, matrix: {}, uncovered: [], exemptedNoGo: [] },
      }),
    })
    expect(allowRes.isError).toBe(false)

    // 4. error 分支（同步 tools.guard 捕获异常、留痕、打 warn 并 fail-closed 拒绝）
    const errRes = await runWithGate('gate-error', join(ws, '.dsh-company', 'deliverables', 'ok-slug', 'final.md'), {
      readFile: () => { throw new Error('boom-io') },
    })
    expect(errRes.isError).toBe(true)
    if (errRes.isError) {
      expect(errRes.error.message).toContain('fail-closed')
      expect(errRes.error.message).not.toContain('boom-io')
    }

    const records = agent.session.snapshotEvents().map(e => pluginRecordOf(e)).filter(Boolean)
    expect(records.map(r => r?.data)).toEqual([
      expect.objectContaining({ outcome: 'deny', slug: 'bad-slug', reason: 'invalid-numbering' }),
      expect.objectContaining({ outcome: 'skip', slug: 'old-slug', reason: 'no-numbering' }),
      expect.objectContaining({ outcome: 'allow', slug: 'ok-slug', errorsCount: 0 }),
      expect.objectContaining({ outcome: 'error', reason: 'boom-io' }),
    ])
    expect(hostLog.recent(10).some(e => e.level === 'warn' && e.name === 'company:gate' && e.message.includes('bad-slug'))).toBe(true)
    expect(hostLog.recent(10).some(e => e.level === 'warn' && e.message.includes('boom-io'))).toBe(true)
    await ctx.fiber.dispose()
  })

  it('seat-guard / subagent-retry 均在真实 Session 写原生 plugin:company/* 留痕', async () => {
    const home = makeTempDir('host-obs-deleg-')
    const ctx = new Context()
    const hostLog = installCompanyHostLogger(ctx, home, { workspace: '/repo/ws' })
    const session = await makeDetachedSession(SessionId('sess-deleg-1'))

    // 1. team-seat-guard 拒绝 support preset 调用团队任务板工具
    let guardFn: ((exec: { readonly name: string }) => string | undefined) | undefined
    const agentCtx = {
      get: (key: string) => key === 'tools'
        ? { guard: (fn: (exec: { readonly name: string }) => string | undefined) => { guardFn = fn; return () => {} } }
        : key === 'agentPresets' ? { composedPreset: () => 'worker' } : undefined,
      inject: (_deps: readonly string[], cb: (scope: unknown) => void) =>{  cb(agentCtx) },
      effect: (fn: () => () => void) => fn(),
    }
    const listeners = new Map<string, (...args: unknown[]) => void>()
    const hostCtx = Object.assign(ctx, {
      on: (event: string, fn: (...args: unknown[]) => void) => { listeners.set(event, fn); return () => {} },
    })
    registerTeamSeatGuard(hostCtx)
    listeners.get('agent/created')?.({ agent: { ctx: agentCtx, session } })
    expect(guardFn?.({ name: 'team_task_create' })).toContain('not available')

    // 2. subagent_retry 深度越界拒绝留痕
    const registeredTools = new Map<string, { execute: (args: unknown, exec: unknown) => Promise<unknown> }>()
    const retryAgentCtx = {
      get: (key: string) => key === 'agentPresets' ? { composedPreset: () => 'vp-eng' } : undefined,
      tools: {
        register: (tool: { name: string; execute: (args: unknown, exec: unknown) => Promise<unknown> }) => {
          registeredTools.set(tool.name, tool)
          return () => {}
        },
      },
      inject: (_deps: readonly string[], cb: (scope: unknown) => void) =>{  cb(retryAgentCtx) },
      effect: (fn: () => () => void) => fn(),
    }
    const retryCtx = Object.assign(new Context(), {
      on: (event: string, fn: (...args: unknown[]) => void) => { listeners.set(`retry:${event}`, fn); return () => {} },
      inject: (_deps: readonly string[], cb: (scope: unknown) => void) =>{  cb({
        subagents: { startActivation: async () => ({ childId: 'c1', result: Promise.resolve({ stopReason: 'completed' }) }) },
        on: (event: string, fn: (...args: unknown[]) => void) => { listeners.set(`retry:${event}`, fn); return () => {} },
      }) },
    })
    registerSubagentRetry(retryCtx, { surface: { childPreset: 'worker', presets: { 'vp-eng': 1 } } })
    listeners.get('retry:agent/created')?.({ agent: { ctx: retryAgentCtx, session } })
    const retryRes = await registeredTools.get('subagent_retry')!.execute(
      { prompt: 'check', description: 'd', idempotent: true },
      { agent: { ctx: retryAgentCtx, session, options: { subagentDepth: 1 } }, signal: new AbortController().signal },
    ) as { stopReason: string }
    expect(retryRes.stopReason).toBe('depth-exceeded')

    const types = session.snapshotEvents().map(e => pluginRecordOf(e)?.type)
    expect(types).toEqual([
      'plugin:company/seat-guard',
      'plugin:company/delegation-retry',
    ])
    expect(session.deriveMessages()).toEqual([])
    expect(hostLog.recent(10).some(e => e.name === 'company:seat-guard')).toBe(true)
    await ctx.fiber.dispose()
  })

  it('/company-diagnostics status 展示租约态与最近宿主事件（中英文均干净）', async () => {
    const home = makeTempDir('host-obs-diag-')
    const lease = acquireCompanyLease(home)
    expect(lease.acquired).toBe(true)

    const ctx = new Context()
    const hostLog = installCompanyHostLogger(ctx, home, { workspace: '/repo/ws' })
    companyLogger(ctx, 'lease').info('company-pack: writer lease acquired')

    let registered: { handler: (input: { rawInput: string }) => Promise<{ kind: string; text: string }> } | undefined
    const lang = createCompanyLanguageState('zh')
    const diagCtx = {
      commands: {
        register: (def: { handler: (input: { rawInput: string }) => Promise<{ kind: string; text: string }> }) => {
          registered = def
          return () => {}
        },
      },
    }
    registerClientDiagnostics(diagCtx as unknown as Context, home, {
      language: lang,
      workspace: '/repo/ws',
      dataBlocked: false,
      hostLog,
      leaseStatus: () => readCompanyLeaseStatus(home),
    })

    const zhOut = await registered!.handler({ rawInput: 'status' })
    expect(zhOut.kind).toBe('success')
    expect(zhOut.text).toContain('writer lease: held by this host')
    expect(zhOut.text).toContain('host events: 1 entry/entries')
    expect(zhOut.text).toContain('company:lease')

    lang.set('en')
    const enOut = await registered!.handler({ rawInput: 'status' })
    expect(enOut.kind).toBe('success')
    assertEnglishUiClean(enOut.text, '/company-diagnostics status en with host events')
    expect(enOut.text).toContain('writer lease: held by this host')
    expect(enOut.text).toContain('host events: 1 entry/entries')

    if (lease.acquired) lease.release()
    await ctx.fiber.dispose()
  })

  it('redactLogText 脱敏多种密钥形状', () => {
    expect(redactLogText('url=http://x/?token=abc&a=1 auth=Bearer secretToken123 key=sk-live12345678'))
      .toBe('url=http://x/?token=<redacted>&a=1 auth=Bearer <redacted> key=sk-<redacted>')
  })

  it('B1 回归：运行期掉锁后停止心跳刷屏，readCompanyLeaseStatus 与 /company-diagnostics status 实时反映停写与接管者', async () => {
    vi.useFakeTimers()
    const home = makeTempDir('host-obs-lost-')
    let lostCalls = 0
    const lease = acquireCompanyLease(home, new Date(), process.pid, () => { lostCalls += 1 })
    expect(lease.acquired).toBe(true)

    const lang = createCompanyLanguageState('en')
    let registered: { handler: (input: { rawInput: string }) => Promise<{ kind: string; text: string }> } | undefined
    const diagCtx = {
      commands: {
        register: (def: { handler: (input: { rawInput: string }) => Promise<{ kind: string; text: string }> }) => {
          registered = def
          return () => {}
        },
      },
    }
    registerClientDiagnostics(diagCtx as unknown as Context, home, {
      language: lang,
      workspace: '/repo/ws',
      // 模拟启动时正常可写，运行期发生掉锁
      dataBlocked: false,
      leaseStatus: () => readCompanyLeaseStatus(home),
    })

    // 外部进程覆盖锁文件 token，模拟租约被接管
    writeFileSync(leasePath(home), `${JSON.stringify({ schema: 1, pid: 999999, token: 'other-host-token', startedAt: new Date().toISOString() })}\n`, 'utf8')
    // 即使在心跳触发前，readCompanyLeaseStatus 也不再谎报 held-self
    expect(readCompanyLeaseStatus(home)).toMatchObject({ state: 'held-other', pid: 999999 })

    // 推进 3 个心跳周期：onLost 只触发 1 次（定时器已停，不刷屏）
    vi.advanceTimersByTime(LEASE_HEARTBEAT_MS * 3 + 100)
    expect(lostCalls).toBe(1)

    const enOut = await registered!.handler({ rawInput: 'status' })
    expect(enOut.kind).toBe('success')
    assertEnglishUiClean(enOut.text, '/company-diagnostics status after runtime lease loss')
    expect(enOut.text).toContain('data gate: blocked (Writer lease was taken over')
    expect(enOut.text).toContain('writer lease: held by another writer (pid 999999)')

    lang.set('zh')
    const zhOut = await registered!.handler({ rawInput: 'status' })
    expect(zhOut.text).toContain('数据闸门：停写（writer lease 已被接管')
    expect(zhOut.text).toContain('writer lease: held by another writer (pid 999999)')

    if (lease.acquired) lease.release()
  })

  it('B3 回归：循环引用 Error 经 exporter 安全格式化不抛错且保留 message；真实 Session 重入 fail-safe 不抛错', async () => {
    const home = makeTempDir('host-obs-b3-')
    const ctx = new Context()
    const hostLog = installCompanyHostLogger(ctx, home, { workspace: '/repo/ws' })

    // 1. 循环引用 Error 作为第二参数不抛错、不被 JSON.stringify 吞成 {}
    const circularErr = new Error('circular-io-failure') as Error & { self?: unknown }
    circularErr.self = circularErr
    expect(() =>{  companyLogger(ctx, 'gate').warn('prd-gate: failed', circularErr) }).not.toThrow()
    const formattedMsg = hostLog.recent(5).at(-1)?.message ?? ''
    expect(formattedMsg).toContain('circular-io-failure')
    expect(formattedMsg).not.toContain('{}')

    // 2. 真实 SessionStore 回调栈重入 recordCompanySessionTrace：fail-safe 返回 undefined 且记可读 warn
    await ctx.plugin(MemorySessionDataService)
    await ctx.plugin(SessionStore)
    const liveSession = await createLiveSession(ctx, { id: SessionId('sess-reenter-1') })
    let reenterResult: unknown = 'not-called'
    ctx.on('session/event', (session) => {
      if (reenterResult !== 'not-called') return
      reenterResult = recordCompanySessionTrace(session, 'plugin:company/present-gate', {
        outcome: 'allow',
        durationMs: 1,
      }, companyLogger(ctx, 'gate'))
    })
    expect(() => liveSession.append('turn/start', { turn: 1 })).not.toThrow()
    expect(reenterResult).toBeUndefined()
    expect(hostLog.recent(10).some(e => e.level === 'warn' && e.message.includes('cannot reenter'))).toBe(true)

    await ctx.fiber.dispose()
  })

  it('subagent_retry 在启动期与等待期取消均写入 plugin:company/delegation-retry 与 company:delegation warn', async () => {
    const home = makeTempDir('host-obs-retry-abort-')
    const ctx = new Context()
    const hostLog = installCompanyHostLogger(ctx, home, { workspace: '/repo/ws' })
    const session = await makeDetachedSession(SessionId('sess-retry-abort'))
    const listeners = new Map<string, (...args: unknown[]) => void>()

    const interrupted: string[] = []
    let mode: 'start-hang' | 'result-hang' = 'start-hang'
    const retryTools = new Map<string, {
      execute: (args: unknown, exec: unknown) => Promise<{ stopReason: string; attempts: number; childIds: string[] }>
    }>()
    const retryAgentCtx = {
      get: (key: string) => key === 'agentPresets' ? { composedPreset: () => 'vp-eng' } : undefined,
      tools: {
        register: (tool: {
          name: string
          execute: (args: unknown, exec: unknown) => Promise<{ stopReason: string; attempts: number; childIds: string[] }>
        }) => {
          retryTools.set(tool.name, tool)
          return () => {}
        },
      },
      inject: (_deps: readonly string[], cb: (scope: unknown) => void) =>{  cb(retryAgentCtx) },
      effect: (fn: () => () => void) => fn(),
    }
    const retryCtx = Object.assign(ctx, {
      on: (event: string, fn: (...args: unknown[]) => void) => { listeners.set(`retry:${event}`, fn); return () => {} },
      inject: (_deps: readonly string[], cb: (scope: unknown) => void) =>{  cb({
        subagents: {
          startActivation: () => {
            if (mode === 'start-hang') return new Promise(() => {})
            return Promise.resolve({ childId: 'child-wait-1', result: new Promise(() => {}) })
          },
          interrupt: (id: string) => { interrupted.push(id) },
        },
        on: (event: string, fn: (...args: unknown[]) => void) => { listeners.set(`retry:${event}`, fn); return () => {} },
      }) },
    })
    registerSubagentRetry(retryCtx, { surface: { childPreset: 'worker', presets: { 'vp-eng': 1 } } })
    listeners.get('retry:agent/created')?.({ agent: { ctx: retryAgentCtx, session } })

    const retryTool = retryTools.get('subagent_retry')!

    // 1. 启动期 abort（startActivation 尚未完成）
    const startCtrl = new AbortController()
    const startPending = retryTool.execute(
      { description: 'start-abort', prompt: 'go', idempotent: true },
      { agent: { ctx: retryAgentCtx, session, options: { subagentDepth: 0 } }, signal: startCtrl.signal },
    )
    startCtrl.abort()
    const startOut = await startPending
    expect(startOut).toMatchObject({ stopReason: 'aborted', attempts: 0, childIds: [] })

    // 2. 等待期 abort（child 已启动，等待 activation.result 时取消）
    mode = 'result-hang'
    const waitCtrl = new AbortController()
    const waitPending = retryTool.execute(
      { description: 'wait-abort', prompt: 'go', idempotent: true },
      { agent: { ctx: retryAgentCtx, session, options: { subagentDepth: 0 } }, signal: waitCtrl.signal },
    )
    await Promise.resolve()
    await Promise.resolve()
    waitCtrl.abort()
    const waitOut = await waitPending
    expect(waitOut).toMatchObject({ stopReason: 'aborted', attempts: 1, childIds: ['child-wait-1'] })
    expect(interrupted).toEqual(['child-wait-1'])

    const records = session.snapshotEvents().map(e => pluginRecordOf(e)).filter(Boolean)
    expect(records).toHaveLength(2)
    expect(records[0]).toMatchObject({
      type: 'plugin:company/delegation-retry',
      data: { stopReason: 'aborted', attempts: 0, childIds: [] },
    })
    expect(records[1]).toMatchObject({
      type: 'plugin:company/delegation-retry',
      data: { stopReason: 'aborted', attempts: 1, childIds: ['child-wait-1'] },
    })
    expect(session.deriveMessages()).toEqual([])
    expect(hostLog.recent(10).filter(e => e.name === 'company:delegation' && e.level === 'warn' && e.message.includes('stopReason=aborted'))).toHaveLength(2)

    await ctx.fiber.dispose()
  })

  // 负例留证 2026-12-23：BUG-1083 —— redactLogText 漏脱敏大小写/Basic/短 Bearer/userinfo/JSON/env token 且 recent(NaN/0) 泄出日志。
  it('BUG-1083：redactLogText 脱敏全部凭证形态，且 recent(NaN/0/-1/0.5) 返回空数组', async () => {
    const raw = [
      'https://u:p@ss@hub/?TOKEN=upperTok1&api_key=xyz123',
      'Authorization: Basic dXNlcjpwYXNz',
      'Bearer short7',
      '{"hubToken":"s3cr3tVal","apiKey":"a\'b"}',
      'password="it\'s-a-secret"',
      "password='say \"hi\" secret'",
      'COMPANY_HUB_TOKEN=envSecret99',
    ].join(' ')
    const clean = redactLogText(raw)
    for (const secret of ['u:p@', 'ss@hub', 'upperTok1', 'xyz123', 'dXNlcjpwYXNz', 'short7', 's3cr3tVal', "a'b", "it's-a-secret", 'say "hi" secret', 'envSecret99']) {
      expect(clean).not.toContain(secret)
    }

    const home = makeTempDir('host-obs-recent-')
    const ctx = new Context()
    const hostLog = installCompanyHostLogger(ctx, home, { ringLimit: 10 })
    companyLogger(ctx, 'lease').warn('company-pack: entry one')
    companyLogger(ctx, 'lease').warn('company-pack: entry two')
    expect(hostLog.recent(Number.NaN)).toEqual([])
    expect(hostLog.recent(0)).toEqual([])
    expect(hostLog.recent(-3)).toEqual([])
    expect(hostLog.recent(0.5)).toEqual([])
    expect(hostLog.recent(1)).toHaveLength(1)
    await ctx.fiber.dispose()
  })
})
