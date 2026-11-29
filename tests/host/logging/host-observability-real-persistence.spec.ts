/**
 * DSH-native in-process real persistence ↔ host observability ↔ `session-diagnose` tree contract.
 *
 * Sunk from Charter B E2E exploration and BUG-421/422/423 ("shadow event / format drift"):
 * boots REAL Cordis `Context` + REAL `SessionStore` + REAL `JsonlSessionPersistence` (zstd v4)
 * + REAL `installCompanyHostLogger` + REAL `recordCompanySessionTrace` + REAL `gateToolCall`
 * (present-gate evaluator) + REAL `registerTeamSeatGuard`, flushes real multi-frame `.v4.jsonl.zstd`
 * files to disk, splits frames via DSH's `scanZstdFrames`, decompresses them with Node's native
 * `zstdDecompressSync`, and feeds both the real persisted event streams AND real
 * `logs/company-host.log` into `summarizeSessionEvents` / `summarizeSessionTree`.
 *
 * Proves (keyless, <0.5s, zero subprocesses, zero hand-crafted JSONL):
 * 1. Producer ↔ Disk Format (v4 zstd) ↔ Consumer (`session-diagnose --tree`) 3-way agreement:
 *    if DSH changes v4 header/zstd/plugin-record envelope or `session-diagnose` drifts onto a
 *    shadow field, this spec fails immediately.
 * 2. Real `plugin:company/present-gate` & `plugin:company/seat-guard` ignorable records survive
 *    zstd v4 persistence and decode verbatim in `summarizeSessionTree().pluginRecords`.
 * 3. Real multi-role parent + child sessions (linked via `parentSession` & `team/member`)
 *    aggregate accurately (`totals.roles === 2`, depth=0/1) and correlate real `company-host.log`
 *    entries (with secret token redaction intact).
 * 4. Real `tool/call(ask_user_question)` ↔ `tool/result` clears pending questions, while an
 *    unanswered `ask_user_question` surfaces as `waiting-user` in `interruptedHints`.
 *
 * Does NOT prove: real DeepSeek model behavior or browser rendering.
 */
import { Context } from '@deepseek-ai/cordis'
import SessionStore, { SessionId } from '@deepseek-ai/dsh-session'
import * as JsonlSessionPersistence from '../../../vendor/dsh/packages/session/session-persistence-jsonl/src/index.ts'
import { scanZstdFrames } from '../../../vendor/dsh/packages/session/session-persistence-jsonl/src/zstd.ts'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'
import {
  HOST_LOG_REL,
  companyLogger,
  installCompanyHostLogger,
  recordCompanySessionTrace,
  redactLogText,
} from '../../../packages/company-pack/src/host/logging/host-observability.ts'
import { gateToolCall } from '../../../packages/company-pack/src/host/commands/prd-gate.ts'
import { registerTeamSeatGuard } from '../../../packages/company-pack/src/host/delegation/team-seat-guard.ts'
import { validateProductDocs } from '../../../packages/company-pack/src/lib/docs/prd-check.ts'
import { listCompanyDraftsAt, readCompanyFileAt } from '../../../packages/company-pack/src/host/run-bundle/company-root.ts'
import {
  summarizeSessionEvents,
  summarizeSessionTree,
} from '../../../tools/lib/session/session-diagnose.mjs'

const tempDirs: string[] = []

interface DiagnoseSummaryView {
  readonly pendingQuestions: readonly unknown[]
  readonly commands: readonly { readonly name: string; readonly outcome: string }[]
  readonly pluginRecords: readonly { readonly type: string; readonly data: Record<string, unknown> }[]
}

interface DiagnoseTreeView {
  readonly totals: { readonly roles: number }
  readonly nodes: readonly {
    readonly id: string
    readonly role: string
    readonly depth: number
    readonly interruptedHints: readonly { readonly turn: number; readonly kind: string; readonly detail: string }[]
  }[]
  readonly pluginRecords: readonly { readonly role: string; readonly type: string; readonly data: Record<string, unknown> }[]
  readonly correlatedLogs: { readonly host: readonly unknown[] }
}

function appendEvent(
  session: { append: (...args: unknown[]) => unknown },
  type: string,
  data: Record<string, unknown>,
  meta?: Record<string, unknown>,
): { readonly seq: number } {
  return (meta === undefined ? session.append(type, data) : session.append(type, data, meta)) as { readonly seq: number }
}

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

/** Find the real persisted `.jsonl.zstd` file written by DSH JsonlSessionPersistence for a session id. */
function findPersistedSessionFile(sessionsRoot: string, sessionId: string): string {
  const walk = (dir: string): string | undefined => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name === sessionId) {
          for (const child of readdirSync(full)) {
            if (child.startsWith('session') && child.endsWith('.jsonl.zstd')) return join(full, child)
          }
        }
        const nested = walk(full)
        if (nested !== undefined) return nested
      }
    }
    return undefined
  }
  const found = walk(sessionsRoot)
  if (found === undefined) throw new Error(`No persisted .jsonl.zstd found for session ${sessionId} under ${sessionsRoot}`)
  return found
}

function readRealZstdRecords(filePath: string): readonly Record<string, unknown>[] {
  const bytes = readFileSync(filePath)
  const scanned = scanZstdFrames(bytes)
  expect(scanned.frames.length, `expected multi-frame zstd (header + body) in ${filePath}`).toBeGreaterThanOrEqual(2)
  const text = scanned.frames
    .map(frame => zstdDecompressSync(bytes.subarray(frame.start, frame.end)).toString('utf8'))
    .join('')
  return text
    .split('\n')
    .filter(line => line.trim() !== '')
    .map(line => JSON.parse(line) as Record<string, unknown>)
}

afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

describe('DSH real v4 zstd persistence ↔ host observability ↔ session-diagnose tree contract', () => {
  it('persists real Lead + Child sessions, plugin:company/* traces, ask_user_question, and company-host.log and decodes them identically in summarizeSessionTree', async () => {
    const home = makeTempDir('dsh-real-persist-')
    const workspace = join(home, 'workspace')
    const sessionsRoot = join(home, 'sessions')
    mkdirSync(join(workspace, '.dsh-company/deliverables/2026-11-29-bad-motion/drafts'), { recursive: true })
    // Seed a deliverable with drafts/mrd.md + drafts/prd.md but missing root meta.md so real present-gate DENIES it!
    writeFileSync(join(workspace, '.dsh-company/deliverables/2026-11-29-bad-motion/drafts/mrd.md'), '# MRD\n', 'utf8')
    writeFileSync(join(workspace, '.dsh-company/deliverables/2026-11-29-bad-motion/drafts/prd.md'), '# PRD\n', 'utf8')
    writeFileSync(join(workspace, '.dsh-company/deliverables/2026-11-29-bad-motion/final.md'), '# Final\n', 'utf8')

    const ctx = new Context()
    await ctx.plugin(SessionStore)
    await ctx.plugin(JsonlSessionPersistence, { root: sessionsRoot, compression: 'zstd' })
    const hostLog = installCompanyHostLogger(ctx, home, { workspace })

    const leadId = SessionId('lead-real-persist-001')
    const childId = SessionId('child-real-persist-002')

    const lead = ctx.sessions.create(leadId, { meta: { cwd: workspace, agentPreset: 'ceo', delegationDepth: 0 } })
    const child = ctx.sessions.create(childId, {
      meta: { cwd: workspace, agentPreset: 'vp-eng', parentSession: leadId, delegationDepth: 1 },
    })

    // 1. Lead turn 1: real team/member, real command/run+done, real present-gate deny trace, real ask_user_question answered
    const leadRaw = lead as unknown as { append: (...args: unknown[]) => unknown }
    const childRaw = child as unknown as { append: (...args: unknown[]) => unknown }
    lead.append('turn/start', { turn: 1 })
    appendEvent(leadRaw, 'team/member', {
      memberId: childId,
      sessionId: childId,
      name: 'vp-eng',
      phase: 'running',
    })
    appendEvent(leadRaw, 'command/run', { commandId: 'cmd-1', name: 'company-diagnostics', args: 'status' })
    appendEvent(leadRaw, 'command/done', { commandId: 'cmd-1', kind: 'success', text: 'healthy' })

    // Trigger REAL gateToolCall and record its trace through REAL recordCompanySessionTrace
    const gateTraces: Array<Record<string, unknown>> = []
    const decision = gateToolCall(
      {
        name: 'present',
        arguments: { files: [{ path: '.dsh-company/deliverables/2026-11-29-bad-motion/final.md' }] },
        cwd: workspace,
        agent: { session: lead },
      },
      {
        check: validateProductDocs,
        readFile: readCompanyFileAt,
        listDrafts: listCompanyDraftsAt,
        logger: companyLogger(ctx, 'gate'),
        onTrace: (trace) => {
          gateTraces.push(trace as unknown as Record<string, unknown>)
          recordCompanySessionTrace(lead, 'plugin:company/present-gate', trace)
        },
      },
    )
    expect(decision?.kind).toBe('deny')
    expect(gateTraces).toHaveLength(1)

    // Trigger REAL registerTeamSeatGuard on a real Cordis support-agent child context
    registerTeamSeatGuard(ctx)
    const seatGuards: Array<(exec: { readonly name: string }) => string | undefined> = []
    const supportAgentCtx = ctx.extend()
    supportAgentCtx.provide('agentPresets', { composedPreset: () => 'worker-researcher' } as never)
    supportAgentCtx.provide('tools', {
      guard: (fn: (exec: { readonly name: string }) => string | undefined) => {
        seatGuards.push(fn)
        return () => {}
      },
    } as never)
    ;(ctx as unknown as { emit: (ev: string, payload: unknown) => void }).emit('agent/created', {
      agent: { ctx: supportAgentCtx, session: lead },
    })
    await Promise.resolve()
    expect(seatGuards, 'registerTeamSeatGuard must attach a tool guard on support preset agent').toHaveLength(1)
    const seatDenial = seatGuards[0]!({ name: 'spawn_teammate' })
    expect(seatDenial).toContain('not available to this seat')
    companyLogger(ctx, 'gate').warn('company-pack: present denied url=http://127.0.0.1/?token=tok_leak_check')

    // Answered ask_user_question in turn 1 (with real DSH surfaceOp + sourceEventSeqs)
    const askCallEvt = appendEvent(leadRaw, 'tool/call', {
      turn: 1,
      step: 1,
      callId: 'ask-answered',
      name: 'ask_user_question',
      arguments: '{"questions":[{"question":"Proceed?"}]}',
    })
    appendEvent(leadRaw, 'tool/result', {
      turn: 1,
      step: 1,
      message: {
        role: 'tool',
        id: 'tr-1',
        source: { kind: 'tool', callId: 'ask-answered' },
        toolCallId: 'ask-answered',
        isError: false,
        content: [{ type: 'text', text: 'yes' }],
      },
    }, { surfaceOp: 'append', sourceEventSeqs: [askCallEvt.seq] })
    lead.append('turn/end', { turn: 1, reason: { kind: 'completed' } })

    // 2. Child turn 1: interrupted while waiting on an unanswered ask_user_question
    child.append('turn/start', { turn: 1 })
    appendEvent(childRaw, 'tool/call', {
      turn: 1,
      step: 1,
      callId: 'ask-open',
      name: 'ask_user_question',
      arguments: '{"questions":[{"question":"Approve spec?"}]}',
    })

    // Materialize BOTH sessions through DSH's shipped JsonlSessionPersistence (zstd v4) — identical to scaffold.ts persistSeedSession
    const persistence = (ctx as unknown as {
      readonly sessionPersistence: {
        create(header: unknown): Promise<{ append(events: readonly unknown[]): Promise<unknown>; close(): Promise<void> }>
      }
    }).sessionPersistence
    for (const sess of [lead, child]) {
      const handle = await persistence.create(sess.header)
      await handle.append(sess.snapshotEvents())
      await handle.close()
    }

    // Dispose cleanly so host logger & persistence handles release
    await ctx.fiber.dispose()
    expect(hostLog.count()).toBeGreaterThanOrEqual(1)

    // 3. Read REAL persisted zstd v4 files back from disk
    const leadFile = findPersistedSessionFile(sessionsRoot, leadId)
    const childFile = findPersistedSessionFile(sessionsRoot, childId)
    const leadRecords = readRealZstdRecords(leadFile)
    const childRecords = readRealZstdRecords(childFile)

    const hostLogPath = join(home, HOST_LOG_REL)
    expect(existsSync(hostLogPath)).toBe(true)
    const hostLogRaw = readFileSync(hostLogPath, 'utf8')
    expect(hostLogRaw, 'secret token must be redacted in persisted company-host.log').not.toContain('tok_leak_check')
    const hostLogs = hostLogRaw.trim().split('\n').map(l => JSON.parse(l) as Record<string, unknown>)

    // 4. Feed real persisted streams into session-diagnose consumer
    const leadSummary = summarizeSessionEvents(leadRecords, { recent: 1 }) as DiagnoseSummaryView
    expect(leadSummary.pendingQuestions, 'answered ask_user_question must be cleared').toEqual([])
    expect(leadSummary.commands).toMatchObject([{ name: 'company-diagnostics', outcome: 'success' }])
    expect(leadSummary.pluginRecords.map(r => r.type)).toEqual([
      'plugin:company/present-gate',
      'plugin:company/seat-guard',
    ])

    const tree = summarizeSessionTree(leadRecords, [{ id: childId, records: childRecords }], { hostLogs }) as DiagnoseTreeView
    expect(tree.totals.roles).toBe(2)
    expect(tree.nodes.map(n => ({ role: n.role, depth: n.depth }))).toEqual([
      { role: 'ceo', depth: 0 },
      { role: 'vp-eng', depth: 1 },
    ])
    const childNode = tree.nodes.find(n => n.id === childId)
    expect(childNode?.interruptedHints).toMatchObject([{ turn: 1, kind: 'waiting-user', detail: 'ask_user_question' }])
    expect(tree.pluginRecords).toHaveLength(2)
    expect(tree.pluginRecords[0]).toMatchObject({
      role: 'ceo',
      type: 'plugin:company/present-gate',
      data: expect.objectContaining({ outcome: 'deny' }),
    })
    expect(tree.pluginRecords[1]).toMatchObject({
      role: 'ceo',
      type: 'plugin:company/seat-guard',
      data: expect.objectContaining({ tool: 'spawn_teammate', preset: 'worker-researcher', reason: 'support-seat-no-team' }),
    })
    expect(tree.correlatedLogs.host.length).toBeGreaterThanOrEqual(2)
  })

  it('all 4 plugin:company/* trace schemas pass DSH lossless JSON persistence and decode cleanly', async () => {
    const home = makeTempDir('dsh-real-persist-all4-')
    const workspace = join(home, 'workspace')
    const sessionsRoot = join(home, 'sessions')
    mkdirSync(workspace, { recursive: true })

    const ctx = new Context()
    await ctx.plugin(SessionStore)
    await ctx.plugin(JsonlSessionPersistence, { root: sessionsRoot, compression: 'zstd' })

    const id = SessionId('all4-traces-001')
    const session = ctx.sessions.create(id, { meta: { cwd: workspace, agentPreset: 'ceo', delegationDepth: 0 } })
    session.append('turn/start', { turn: 1 })
    recordCompanySessionTrace(session, 'plugin:company/present-gate', { outcome: 'allow', slug: '2026-11-29-alpha', durationMs: 5 })
    recordCompanySessionTrace(session, 'plugin:company/seat-guard', { tool: 'spawn_teammate', preset: 'verifier', reason: 'blocked' })
    recordCompanySessionTrace(session, 'plugin:company/delegation-retry', {
      preset: 'vp-eng',
      attempts: 2,
      maxAttempts: 2,
      stopReason: 'completed',
      exhausted: false,
      idempotent: true,
      childIds: ['c1', 'c2'],
    })
    recordCompanySessionTrace(session, 'plugin:company/delegation-control', {
      action: 'list_subagents',
      outcome: 'degraded',
      count: 2,
      degradedCount: 1,
      detail: 'child missing',
    })
    session.append('turn/end', { turn: 1, reason: { kind: 'completed' } })

    const persistence = (ctx as unknown as {
      readonly sessionPersistence: {
        create(header: unknown): Promise<{ append(events: readonly unknown[]): Promise<unknown>; close(): Promise<void> }>
      }
    }).sessionPersistence
    const handle = await persistence.create(session.header)
    await handle.append(session.snapshotEvents())
    await handle.close()
    await ctx.fiber.dispose()

    const file = findPersistedSessionFile(sessionsRoot, id)
    const records = readRealZstdRecords(file)
    const summary = summarizeSessionEvents(records, { recent: 1 }) as DiagnoseSummaryView
    expect(summary.pluginRecords.map(r => r.type)).toEqual([
      'plugin:company/present-gate',
      'plugin:company/seat-guard',
      'plugin:company/delegation-retry',
      'plugin:company/delegation-control',
    ])
  })

  it('installCompanyHostLogger filters non-company noise, redacts Bearer/sk/token, formats Error/BigInt/Circular safely, bounds ring, and stops on dispose', async () => {
    const home = makeTempDir('dsh-host-log-defensive-')
    const ctx = new Context()
    const hostLog = installCompanyHostLogger(ctx, home, { ringLimit: 2 })

    // Non-Session input must silently return undefined without throwing
    expect(recordCompanySessionTrace({ fake: true }, 'plugin:company/seat-guard', {
      tool: 'spawn_teammate',
      preset: 'worker',
      reason: 'noop',
    })).toBeUndefined()

    // Fallback plain-object logger path
    const fallbackCalls: string[] = []
    const fallbackLog = companyLogger({
      logger: {
        info: (m: string) => fallbackCalls.push(`i:${m}`),
        warn: (m: string) => fallbackCalls.push(`w:${m}`),
        error: (m: string) => fallbackCalls.push(`e:${m}`),
      },
    } as never, 'test')
    fallbackLog.info('a')
    fallbackLog.warn('b')
    fallbackLog.error('c')
    expect(fallbackCalls).toEqual(['i:a', 'w:b', 'e:c'])

    // Redaction unit verification across all 3 secret patterns
    expect(redactLogText('url=?token=secret123 auth=Bearer abcdef123456 key=sk-live_99999999')).toBe(
      'url=?token=<redacted> auth=Bearer <redacted> key=sk-<redacted>',
    )

    // Unrelated Cordis logger is filtered out; company-prefixed message & company:* subsystem are captured
    ctx.logger('unrelated-core').warn('should not enter company-host.log')
    expect(hostLog.count()).toBe(0)

    hostLog.setWorkspace('/ws/alpha')
    const circular: Record<string, unknown> = { num: 7n, err: new Error('inner') }
    circular['self'] = circular
    const log = companyLogger(ctx, 'gate')
    log.info('entry-1 Bearer secretToken12345 %o', new TypeError('bad arg'))
    log.warn('entry-2 sk-abcdefgh1234 %o %o %o', circular, 42n, null)
    ctx.logger('generic').warn('prd-gate: entry-3 captured via message prefix')

    expect(hostLog.count()).toBe(3)
    const recent = hostLog.recent(5)
    expect(recent).toHaveLength(2)
    expect(recent[0]?.workspace).toBe('/ws/alpha')
    expect(recent[0]?.message).toContain('[Circular]')
    expect(recent[0]?.message).toContain('7n')
    expect(recent[0]?.message).not.toContain('sk-abcdefgh1234')
    expect(recent[1]?.message).toContain('prd-gate: entry-3')

    const disk = readFileSync(join(home, HOST_LOG_REL), 'utf8')
    expect(disk).toContain('TypeError: bad arg')
    expect(disk).not.toContain('secretToken12345')
    expect(disk).not.toContain('sk-abcdefgh1234')

    // Dispose is idempotent and halts further writes
    hostLog.dispose()
    hostLog.dispose()
    log.error('entry-4-after-dispose')
    expect(hostLog.count()).toBe(3)

    await ctx.fiber.dispose()
  })
})
