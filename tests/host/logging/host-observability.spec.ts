import { Context } from '@deepseek-ai/cordis'
import { Session, SessionId, SessionStore, pluginRecordOf } from '@deepseek-ai/dsh-session'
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
import { registerDelegationControl } from '../../../packages/company-pack/src/host/delegation/delegation-control.ts'
import { registerClientDiagnostics } from '../../../packages/company-pack/src/host/commands/client-diagnostics.ts'
import { createCompanyLanguageState } from '../../../packages/company-pack/src/host/language/company-language.ts'
import { LEASE_HEARTBEAT_MS, acquireCompanyLease, leasePath, readCompanyLeaseStatus } from '../../../packages/company-pack/src/host/run-bundle/lease.ts'
import { unblockCompanyWrites } from '../../../packages/company-pack/src/host/run-bundle/write-gate.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'

const tempDirs: string[] = []
function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  vi.useRealTimers()
  unblockCompanyWrites()
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

describe('Host 原生留痕层（host-observability）', () => {
  it('常驻 Cordis exporter（levels:{default:2}）捕获 warn/info/error、过滤无关子系统、脱敏并支持轮转与 dispose', async () => {
    const home = makeTempDir('host-obs-')
    const ctx = new Context()
    const hostLog = installCompanyHostLogger(ctx, home, { workspace: '/repo/ws', maxBytes: 512, ringLimit: 10 })

    // 对照事实：Cordis 内建 buffer exporter 未设 levels（默认 INFO=1），会吞掉 WARN(2)。
    companyLogger(ctx, 'lease').warn('company-pack: lease warning http://127.0.0.1/?token=tok_secret_123 Bearer abcdef123456 sk-secret999999')
    companyLogger(ctx, 'workspace').info('company-pack: workspace ready')
    ctx.logger('unrelated-vendor-plugin').warn('should not be captured')

    // 验证 Cordis 默认 buffer 确实吞掉了 warn，证明显式 levels:{default:2} 不可或缺。
    expect(ctx.logger.buffer.some(m => m.type === 'warn' && m.name === 'company:lease')).toBe(false)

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

  it('recordCompanySessionTrace 写原生 ignorable plugin:company/* 记录，零污染模型消息；非 Session 桩 fail-safe', () => {
    const session = Session.create(SessionId('sess-obs-1'))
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

  it('registerPrdGate 端到端写入 plugin:company/present-gate（allow / deny / skip / error）并镜像 warn', async () => {
    const home = makeTempDir('host-obs-gate-')
    const ws = makeTempDir('host-obs-ws-')
    mkdirSync(join(ws, '.dsh-company', 'deliverables', 'bad-slug'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company', 'deliverables', 'bad-slug', 'meta.md'), 'numbering: bad-value\n', 'utf8')
    mkdirSync(join(ws, '.dsh-company', 'deliverables', 'old-slug'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company', 'deliverables', 'old-slug', 'meta.md'), 'title: legacy\n', 'utf8')

    const ctx = new Context()
    const hostLog = installCompanyHostLogger(ctx, home, { workspace: ws })
    let handler: ((exec: unknown, next: () => Promise<{ kind: 'allow' }>) => Promise<{ kind: string }>) | undefined
    const fakeCtx = Object.assign(ctx, {
      on: (event: string, fn: (exec: unknown, next: () => Promise<{ kind: 'allow' }>) => Promise<{ kind: string }>) => {
        if (event === 'tools/pre-execute') handler = fn
        return () => {}
      },
    })
    registerPrdGate(fakeCtx)

    const session = Session.create(SessionId('sess-gate-1'))
    const nextAllow = async () => ({ kind: 'allow' as const })

    // 1. deny 分支（非法 numbering）
    const denyRes = await handler!({
      name: 'present',
      arguments: { files: [{ path: join(ws, '.dsh-company', 'deliverables', 'bad-slug', 'final.md') }] },
      agent: { session },
    }, nextAllow)
    expect(denyRes.kind).toBe('deny')

    // 2. skip 分支（旧动议无 numbering）
    const skipRes = await handler!({
      name: 'present',
      arguments: { files: [{ path: join(ws, '.dsh-company', 'deliverables', 'old-slug', 'final.md') }] },
      agent: { session },
    }, nextAllow)
    expect(skipRes.kind).toBe('allow')

    // 3. allow 分支（合法 numbering + 通过校验）
    mkdirSync(join(ws, '.dsh-company', 'deliverables', 'ok-slug', 'drafts'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company', 'deliverables', 'ok-slug', 'meta.md'), 'numbering: identity\n', 'utf8')
    const allowRes = await handler!({
      name: 'present',
      arguments: { files: [{ path: join(ws, '.dsh-company', 'deliverables', 'ok-slug', 'final.md') }] },
      agent: { session },
    }, nextAllow)
    expect(allowRes.kind).toBe('allow')

    // 4. error 分支（复用同一 ctx：异常捕获后留痕、可读错误进 hostLog 并兜底放行）
    let errHandler: typeof handler
    registerPrdGate(Object.assign(ctx, {
      on: (_event: string, fn: typeof handler) => { errHandler = fn; return () => {} },
    }), {
      readFile: () => { throw new Error('boom-io') },
    })
    const errRes = await errHandler!({
      name: 'present',
      arguments: { files: [{ path: join(ws, '.dsh-company', 'deliverables', 'ok-slug', 'final.md') }] },
      agent: { session },
    }, nextAllow)
    expect(errRes.kind).toBe('allow')

    const records = session.snapshotEvents().map(e => pluginRecordOf(e)).filter(Boolean)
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

  it('seat-guard / subagent-retry / delegation-control 均在真实 Session 写原生 plugin:company/* 留痕', async () => {
    const home = makeTempDir('host-obs-deleg-')
    const ctx = new Context()
    const hostLog = installCompanyHostLogger(ctx, home, { workspace: '/repo/ws' })
    const session = Session.create(SessionId('sess-deleg-1'))

    // 1. team-seat-guard 拒绝 support preset 调用团队工具
    let guardFn: ((exec: { readonly name: string }) => string | undefined) | undefined
    const agentCtx = {
      get: (key: string) => key === 'tools'
        ? { guard: (fn: (exec: { readonly name: string }) => string | undefined) => { guardFn = fn; return () => {} } }
        : key === 'agentPresets' ? { composedPreset: () => 'worker' } : undefined,
      inject: (_deps: readonly string[], cb: (scope: unknown) => void) => cb(agentCtx),
      effect: (fn: () => () => void) => fn(),
    }
    const listeners = new Map<string, (...args: unknown[]) => void>()
    const hostCtx = Object.assign(ctx, {
      on: (event: string, fn: (...args: unknown[]) => void) => { listeners.set(event, fn); return () => {} },
    })
    registerTeamSeatGuard(hostCtx)
    listeners.get('agent/created')?.({ agent: { ctx: agentCtx, session } })
    expect(guardFn?.({ name: 'spawn_teammate' })).toContain('not available')

    // 2. subagent_retry 深度越界拒绝留痕
    const registeredTools = new Map<string, { execute: (args: unknown, exec: unknown) => Promise<unknown> }>()
    const retryAgentCtx = {
      get: (key: string) => key === 'agentPresets' ? { composedPreset: () => 'vp-eng' } : undefined,
      tools: { register: (tool: { name: string; execute: (args: unknown, exec: unknown) => Promise<unknown> }) => { registeredTools.set(tool.name, tool); return () => {} } },
      inject: (_deps: readonly string[], cb: (scope: unknown) => void) => cb(retryAgentCtx),
      effect: (fn: () => () => void) => fn(),
    }
    const retryCtx = Object.assign(new Context(), {
      on: (event: string, fn: (...args: unknown[]) => void) => { listeners.set(`retry:${event}`, fn); return () => {} },
      inject: (_deps: readonly string[], cb: (scope: unknown) => void) => cb({
        subagents: { startActivation: async () => ({ childId: 'c1', result: Promise.resolve({ stopReason: 'completed' }) }) },
        on: (event: string, fn: (...args: unknown[]) => void) => { listeners.set(`retry:${event}`, fn); return () => {} },
      }),
    })
    registerSubagentRetry(retryCtx, { surface: { childPreset: 'worker', presets: { 'vp-eng': 1 } } })
    listeners.get('retry:agent/created')?.({ agent: { ctx: retryAgentCtx, session } })
    const retryRes = await registeredTools.get('subagent_retry')!.execute(
      { prompt: 'check', description: 'd', idempotent: true },
      { agent: { ctx: retryAgentCtx, session, options: { subagentDepth: 1 } }, signal: new AbortController().signal },
    ) as { stopReason: string }
    expect(retryRes.stopReason).toBe('depth-exceeded')

    // 3. delegation-control list_subagents 降级留痕
    const ctrlTools = new Map<string, { execute: (args: unknown, exec: unknown) => Promise<unknown> }>()
    const ctrlAgentCtx = {
      get: (key: string) => key === 'agentPresets' ? { composedPreset: () => 'ceo' } : undefined,
      tools: { register: (tool: { name: string; execute: (args: unknown, exec: unknown) => Promise<unknown> }) => { ctrlTools.set(tool.name, tool); return () => {} } },
      inject: (_deps: readonly string[], cb: (scope: unknown) => void) => cb(ctrlAgentCtx),
      effect: (fn: () => () => void) => fn(),
    }
    const ctrlCtx = Object.assign(new Context(), {
      on: (event: string, fn: (...args: unknown[]) => void) => { listeners.set(`ctrl:${event}`, fn); return () => {} },
      get: () => undefined,
    })
    registerDelegationControl(ctrlCtx)
    listeners.get('ctrl:agent/created')?.({ agent: { ctx: ctrlAgentCtx, session } })
    await ctrlTools.get('list_subagents')!.execute({}, { agent: { ctx: ctrlAgentCtx, session }, signal: new AbortController().signal })

    const types = session.snapshotEvents().map(e => pluginRecordOf(e)?.type)
    expect(types).toEqual([
      'plugin:company/seat-guard',
      'plugin:company/delegation-retry',
      'plugin:company/delegation-control',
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
    expect(() => companyLogger(ctx, 'gate').warn('prd-gate: failed', circularErr)).not.toThrow()
    const formattedMsg = hostLog.recent(5).at(-1)?.message ?? ''
    expect(formattedMsg).toContain('circular-io-failure')
    expect(formattedMsg).not.toContain('{}')

    // 2. 真实 SessionStore 回调栈重入 recordCompanySessionTrace：fail-safe 返回 undefined 且记可读 warn
    await ctx.plugin(SessionStore)
    const liveSession = ctx.sessions.create(SessionId('sess-reenter-1'))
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
    const session = Session.create(SessionId('sess-retry-abort'))
    const listeners = new Map<string, (...args: unknown[]) => void>()

    const interrupted: string[] = []
    let mode: 'start-hang' | 'result-hang' = 'start-hang'
    const retryTools = new Map<string, { execute: (args: unknown, exec: unknown) => Promise<{ stopReason: string; attempts: number; childIds: string[] }> }>()
    const retryAgentCtx = {
      get: (key: string) => key === 'agentPresets' ? { composedPreset: () => 'vp-eng' } : undefined,
      tools: { register: (tool: { name: string; execute: (args: unknown, exec: unknown) => Promise<{ stopReason: string; attempts: number; childIds: string[] }> }) => { retryTools.set(tool.name, tool); return () => {} } },
      inject: (_deps: readonly string[], cb: (scope: unknown) => void) => cb(retryAgentCtx),
      effect: (fn: () => () => void) => fn(),
    }
    const retryCtx = Object.assign(ctx, {
      on: (event: string, fn: (...args: unknown[]) => void) => { listeners.set(`retry:${event}`, fn); return () => {} },
      inject: (_deps: readonly string[], cb: (scope: unknown) => void) => cb({
        subagents: {
          startActivation: () => {
            if (mode === 'start-hang') return new Promise(() => {})
            return Promise.resolve({ childId: 'child-wait-1', result: new Promise(() => {}) })
          },
          interrupt: (id: string) => { interrupted.push(id) },
        },
        on: (event: string, fn: (...args: unknown[]) => void) => { listeners.set(`retry:${event}`, fn); return () => {} },
      }),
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
})
