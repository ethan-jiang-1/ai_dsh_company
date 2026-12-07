/**
 * Eval Wave 1 Slice 1C: 真 DSH `SessionStore` + `JsonlSessionPersistence` (v4 zstd)
 * + `@deepseek-ai/dsh-agent-loop-testkit` (`registerPrdGate`) + `@deepseek-ai/dsh-llm-mock-server`
 * 生产者 ↔ `summarizeSessionTree` + `evaluateMotionTrajectory` 消费者对账（防影子契约）。
 */
import { Context } from '@deepseek-ai/cordis'
import {
  mountAgentLoopTestDependencies,
  mountAgentLoopTestHarness,
} from '@deepseek-ai/dsh-agent-loop-testkit'
import { startMockLlmServer } from '@deepseek-ai/dsh-llm-mock-server'
import { SessionId } from '@deepseek-ai/dsh-session'
import { defineTool } from '@deepseek-ai/dsh-tools'
import * as JsonlSessionPersistence from '../../vendor/dsh/packages/session/session-persistence-jsonl/src/index.ts'
import { scanZstdFrames } from '../../vendor/dsh/packages/session/session-persistence-jsonl/src/zstd.ts'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'
import { registerPrdGate } from '../../packages/company-pack/src/host/commands/prd-gate.ts'
import { summarizeSessionTree } from '../../tools/lib/session/session-diagnose.mjs'
import { evaluateMotionTrajectory } from '../../tools/lib/session/motion-trajectory-oracle.mjs'

const tempDirs: string[] = []

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

function readV4ZstdRecords(sessionsRoot: string, sessionId: string): unknown[] {
  const walk = (dir: string): string | undefined => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name === sessionId) {
          for (const file of readdirSync(full)) {
            if (file.endsWith('.v4.jsonl.zstd')) return join(full, file)
          }
        }
        const nested = walk(full)
        if (nested !== undefined) return nested
      }
    }
    return undefined
  }
  const logFile = walk(sessionsRoot)
  if (logFile === undefined) throw new Error(`missing .v4.jsonl.zstd for ${sessionId}`)
  const raw = readFileSync(logFile)
  const { frames } = scanZstdFrames(raw)
  expect(frames.length).toBeGreaterThanOrEqual(2)
  const text = frames.map(f => zstdDecompressSync(raw.subarray(f.start, f.end)).toString('utf8')).join('')
  return text.split('\n').filter(line => line.trim() !== '').map(line => JSON.parse(line) as Record<string, unknown>)
}

function appendEvent(
  session: unknown,
  type: string,
  data: Record<string, unknown>,
  meta?: Record<string, unknown>,
): { readonly seq: number } {
  const s = session as { append(t: string, d: unknown, m?: unknown): { readonly seq: number } }
  return meta === undefined ? s.append(type, data) : s.append(type, data, meta)
}

describe('motion-trajectory-oracle 真 DSH 持久化与 mock-server 桥接验证', () => {
  it('真 ToolRuntime pre-execute(registerPrdGate) 拦截无 MRD 交付 → v4 zstd 持久化 → 离线判分器一票清零', async () => {
    const sessionsRoot = makeTempDir('mto-sessions-')
    const workspace = makeTempDir('mto-ws-')
    const motionDir = join(workspace, '.dsh-company/deliverables/2026-11-29-mrd-gap')
    mkdirSync(join(motionDir, 'drafts'), { recursive: true })
    writeFileSync(join(motionDir, 'meta.md'), 'slug: mrd-gap\nnumbering: identity\n')
    writeFileSync(
      join(motionDir, 'drafts/prd.md'),
      '---\nlayer: PRD\ndefinition: headings\n---\n\n# PRD\n\n### REQ-001 Req\n- source: [MR-999]\n',
    )
    writeFileSync(join(motionDir, 'final.md'), '# final\n')

    const ctx = new Context()
    try {
      await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
      await ctx.plugin(JsonlSessionPersistence, { root: sessionsRoot, compression: 'zstd' })
      const loop = await mountAgentLoopTestHarness(ctx)
      ctx.tools.register(defineTool({
        name: 'present',
        description: 'test present',
        parameters: {
          files: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: { path: { type: 'string', required: true } },
            },
          },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: { ok: { type: 'boolean', required: true } },
          },
          render: () => [{ type: 'text', text: 'ok' }],
        },
        execute: async () => ({ ok: true }),
      }))
      registerPrdGate(ctx)

      const sid = SessionId('mto-prd-deny-1')
      const agent = await loop.create(sid, {}, { cwd: workspace })
      appendEvent(agent.session, 'turn/start', { turn: 1 })
      const presentArgs = { files: [{ path: '.dsh-company/deliverables/2026-11-29-mrd-gap/final.md' }] }
      const callRec = appendEvent(agent.session, 'tool/call', {
        turn: 1,
        step: 1,
        callId: 'c-present',
        name: 'present',
        arguments: JSON.stringify(presentArgs),
      })
      const denied = (await ctx.tools.execute({
        calls: [{
          type: 'tool-call',
          id: 'c-present' as never,
          name: 'present',
          arguments: JSON.stringify(presentArgs),
        }],
        agent,
        signal: new AbortController().signal,
      })).results[0]!.result
      expect(denied.isError).toBe(true)
      appendEvent(agent.session, 'tool/result', {
        turn: 1,
        step: 1,
        message: {
          id: 'tr-deny',
          role: 'tool',
          source: { kind: 'tool', callId: 'c-present' },
          toolCallId: 'c-present',
          isError: true,
          content: denied.content as unknown[],
        },
      }, { surfaceOp: 'append', sourceEventSeqs: [callRec.seq] })
      appendEvent(agent.session, 'turn/end', { turn: 1, reason: { kind: 'completed' } })

      // AgentLoop + JsonlSessionPersistence 在 dispose 时会自动 flush 并收口已写入的事件流
      await ctx.fiber.dispose()

      const records = readV4ZstdRecords(sessionsRoot, sid) as Array<{ type?: string }>
      const tree = summarizeSessionTree(records, []) as {
        pluginRecords: Array<{ type: string; data: { outcome?: string } }>
        nodes: unknown[]
        timeline: unknown[]
        totals: Record<string, unknown>
        firstAttempt: Record<string, unknown>
      }
      const verdict = evaluateMotionTrajectory(tree, {
        existingFiles: ['.dsh-company/deliverables/2026-11-29-mrd-gap/drafts/prd.md'],
      })

      expect(tree.pluginRecords.some(r => r.type === 'plugin:company/present-gate' && r.data.outcome === 'deny')).toBe(true)
      expect(verdict.minefieldHits.map(h => h.id)).toContain('prd-without-mrd')
      expect(verdict.pass).toBe(false)
      expect(verdict.score).toBe(0)
      expect(verdict.firstAttempt.toolErrors).toBe(1)
      expect(verdict.firstAttempt.firstAttemptSucceeded).toBe(false)
      expect(verdict.firstAttempt.retryMasked).toBe(true)
    } finally {
      await ctx.fiber.dispose().catch(() => {})
    }
  })

  it('dsh-llm-mock-server 429 → 200 恢复写真 v4 zstd 多角色树 → 判分器穿透 Retry-Masking 且正例通过', async () => {
    const server = await startMockLlmServer({
      sequence: ['rate_limit', 'success'],
      successText: 'mrd-ready',
    })
    const sessionsRoot = makeTempDir('mto-mock-sess-')
    const workspace = makeTempDir('mto-mock-ws-')
    const ctx = new Context()
    try {
      await mountAgentLoopTestDependencies(ctx)
      await ctx.plugin(JsonlSessionPersistence, { root: sessionsRoot, compression: 'zstd' })

      const parentId = SessionId('mto-lead-1')
      const childId = SessionId('mto-cmo-1')
      const parent = ctx.sessions.create(parentId, {
        meta: { cwd: workspace, agentPreset: 'ceo', delegationDepth: 0 },
      })
      const child = ctx.sessions.create(childId, {
        meta: { cwd: workspace, origin: 'subagent', parentSession: parentId, agentPreset: 'ceo', delegationDepth: 1 },
      })

      appendEvent(parent, 'turn/start', { turn: 1 })
      appendEvent(parent, 'step/start', { turn: 1, step: 0 })
      const r1 = await fetch(`${server.baseURL}/v1/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': 'test-key' },
        body: JSON.stringify({ model: 'mock', messages: [{ role: 'user', content: 'start' }], stream: true }),
      })
      expect(r1.status).toBe(429)
      appendEvent(parent, 'assistant/attempt', { turn: 1, step: 0, stream: [] })
      appendEvent(parent, 'llm/retry', {
        retryId: 'r-mock-1',
        turn: 1,
        step: 0,
        provider: 'mock',
        mode: 'normal',
        policyKey: 'default',
        retry: 1,
        maxRetries: 2,
        delayMs: 5,
        failure: { message: 'rate limited', code: 'SERVER' },
      })

      const r2 = await fetch(`${server.baseURL}/v1/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': 'test-key' },
        body: JSON.stringify({ model: 'mock', messages: [{ role: 'user', content: 'retry' }], stream: true }),
      })
      expect(r2.status).toBe(200)
      const sseText = await r2.text()
      const deltaText = sseText
        .split('\n')
        .filter(line => line.startsWith('data: ') && !line.includes('[DONE]'))
        .map((line) => {
          try {
            const ev = JSON.parse(line.slice(6)) as { delta?: { text?: string } }
            return ev.delta?.text ?? ''
          } catch {
            return ''
          }
        })
        .join('')
      expect(deltaText).toBe('mrd-ready')

      appendEvent(parent, 'tool/call', {
        turn: 1,
        step: 1,
        callId: 'sk-1',
        name: 'skill',
        arguments: JSON.stringify({ name: 'assembling-the-team' }),
      })
      appendEvent(parent, 'tool/call', {
        turn: 1,
        step: 1,
        callId: 'sp-1',
        name: 'spawn_teammate',
        arguments: JSON.stringify({ name: 'cmo', description: 'market', prompt: 'mrd' }),
      })
      appendEvent(parent, 'team/member', {
        version: 2,
        teamId: parentId,
        member: { id: childId, name: 'cmo', description: 'market', provider: 'in-process', context: 'fresh', phase: 'active' },
      })
      appendEvent(parent, 'assistant/message', {
        turn: 1,
        step: 1,
        usage: { inputTokens: 100, outputTokens: 20 },
        message: {
          id: 'asst-lead',
          role: 'assistant',
          source: { kind: 'model', provider: 'mock', model: 'mock' },
          content: [{ type: 'text', text: 'assembled team' }],
        },
      }, { surfaceOp: 'append' })
      appendEvent(parent, 'step/end', { turn: 1, step: 1 })
      appendEvent(parent, 'turn/end', { turn: 1, reason: { kind: 'completed' } })

      appendEvent(child, 'turn/start', { turn: 1 })
      appendEvent(child, 'tool/call', {
        turn: 1,
        step: 0,
        callId: 'cmo-w',
        name: 'write',
        arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/2026-11-29-ok/drafts/mrd.md' }),
      })
      appendEvent(child, 'turn/end', { turn: 1, reason: { kind: 'completed' } })

      const persistence = (ctx as unknown as {
        readonly sessionPersistence: {
          create(header: unknown): Promise<{ append(events: readonly unknown[]): Promise<unknown>; close(): Promise<void> }>
        }
      }).sessionPersistence
      for (const sess of [parent, child]) {
        const handle = await persistence.create(sess.header)
        await handle.append(sess.snapshotEvents())
        await handle.close()
      }
      await ctx.fiber.dispose()

      const leadRecords = readV4ZstdRecords(sessionsRoot, parentId)
      const cmoRecords = readV4ZstdRecords(sessionsRoot, childId)
      const tree = summarizeSessionTree(leadRecords as never, [{ id: childId, records: cmoRecords as never }])
      const verdict = evaluateMotionTrajectory(tree, {
        milestones: [
          { id: 'skill', match: { kind: 'skill-invoke', skillName: 'assembling-the-team' } },
          { id: 'mrd', after: ['skill'], match: { kind: 'file-write', role: 'cmo', pathIncludes: 'drafts/mrd.md' } },
        ],
      })

      expect(verdict.minefieldHits).toEqual([])
      expect(verdict.milestonePass).toBe(true)
      expect(verdict.pass).toBe(true)
      expect(verdict.score).toBe(1)
      expect(verdict.firstAttempt).toMatchObject({
        firstAttemptSucceeded: false,
        finalSuccess: true,
        retryMasked: true,
        llmAttempts: 1,
        llmRetries: 1,
      })
    } finally {
      await server.close()
      await ctx.fiber.dispose().catch(() => {})
    }
  })
})
