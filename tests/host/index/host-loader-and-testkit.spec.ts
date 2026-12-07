/**
 * DSH-native Host testkit, Mock LLM Server, Cordis Loader/Include composition,
 * and real v4 zstd SessionStore ↔ `session-evidence.mjs` producer-consumer contract.
 *
 * Wave 3 Slice 3A: proves upstream Host test-support pillars
 * (`@deepseek-ai/dsh-agent-loop-testkit`, `@deepseek-ai/dsh-llm-mock-server`,
 * `@deepseek-ai/dsh-loader-smoke`, `@deepseek-ai/cordis-plugin-loader` / `cordis-plugin-include`)
 * plus real DSH `SessionStore` + `JsonlSessionPersistence` (v4 zstd) against
 * `tools/lib/session/session-evidence.mjs` (closing BUG-030 shadow-JSONL drift).
 *
 * Does NOT prove: real DeepSeek API behavior, live child process spawning, or browser layout.
 */
// 负例留证 2026-11-29：把 parseSessionRecords 的输入改传空串或篡改 header.agentPreset ⇒ BUG-030 用例红；还原 ⇒ 绿。BUG-030
import { Context } from '@deepseek-ai/cordis'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import { applyEntryPatches } from '@deepseek-ai/cordis-plugin-include'
import {
  mountAgentLoopTestDependencies,
  mountAgentLoopTestHarness,
} from '@deepseek-ai/dsh-agent-loop-testkit'
import { startMockLlmServer } from '@deepseek-ai/dsh-llm-mock-server'
import { resolveExampleMode } from '@deepseek-ai/dsh-loader-smoke'
import { SessionId } from '@deepseek-ai/dsh-session'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { loadCordisYaml } from '../../../tools/lib/core/repo-markdown.mjs'
import * as JsonlSessionPersistence from '../../../vendor/dsh/packages/session/session-persistence-jsonl/src/index.ts'
import { scanZstdFrames } from '../../../vendor/dsh/packages/session/session-persistence-jsonl/src/zstd.ts'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'
import { afterEach, describe, expect, it } from 'vitest'
import * as companyPackHost from '../../../packages/company-pack/src/index.ts'
import { registerPrdGate } from '../../../packages/company-pack/src/host/commands/prd-gate.ts'
import { registerSubagentRetry } from '../../../packages/company-pack/src/host/delegation/subagent-retry.ts'
import { SUBAGENT_RETRY_SURFACE } from '../../../packages/company-pack/src/lib/delegation/retry-policy.ts'
import {
  buildSessionEvidence,
  buildSessionTree,
  parseSessionRecords,
  renderSessionTreeMarkdown,
} from '../../../tools/lib/session/session-evidence.mjs'

const ROOT = resolve('.')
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

const VALID_MRD = `---\nlayer: MRD\ndefinition: json-ledger\n---\n\n\`\`\`json\n{"mrd":{"version":"0.1","status":"draft","opportunities":[{"id":"MR-001","title":"Opp","segment":"Seg","pain":"Pain","evidence":[{"kind":"fact","source":"interview"}],"recommendation":"go"}]}}\n\`\`\`\n`
const VALID_STRS = `---\nlayer: StRS\ndefinition: headings\n---\n\n### REQ-002 Stakeholder Need\n- traces: [MR-001]\n`
const VALID_PRD = `---\nlayer: PRD\ndefinition: headings\n---\n\n# PRD\n\n## Slices\n\n| slice | Goal | Requirements (explicit ids) | Exit condition |\n|---|---|---|---|\n| S1 | E2E | REQ-001 | ok |\n\n## Requirements (definition point)\n\n### REQ-001 Req\n\n- userStory: As a user I want it\n- acceptance:\n  - AC-001-1\n    - given: g\n    - when: w\n    - then: t\n- source: [MR-001]\n- traces: [REQ-002]\n- slice: S1\n- type: functional\n- priority: P0\n- status: draft\n- verification: test\n- dependsOn: []\n- openQuestions: []\n- changeLog: []\n`

describe('DSH Host Testkit + Mock LLM Server + Cordis Loader/Include + v4 zstd session-evidence', () => {
  it('dsh-agent-loop-testkit：真实 ToolRuntime pre-execute 拦截坏 PRD present 并放行合法 PRD', async () => {
    const workspace = makeTempDir('host-testkit-prd-')
    const motionDir = join(workspace, '.dsh-company/deliverables/2026-11-29-demo')
    mkdirSync(join(motionDir, 'drafts'), { recursive: true })
    writeFileSync(join(motionDir, 'meta.md'), 'slug: demo\nnumbering: identity\n')
    writeFileSync(join(motionDir, 'drafts/mrd.md'), VALID_MRD)
    writeFileSync(join(motionDir, 'drafts/strs.md'), VALID_STRS)
    writeFileSync(join(motionDir, 'drafts/prd.md'), VALID_PRD.replace('[MR-001]', '[MR-999]'))
    writeFileSync(join(motionDir, 'final.md'), '# final\n')

    const ctx = new Context()
    try {
      await mountAgentLoopTestDependencies(ctx, { workingDirectory: true })
      const loop = await mountAgentLoopTestHarness(ctx)
      let presentCalls = 0
      ctx.tools.register(defineTool({
        name: 'present',
        description: 'test present tool',
        parameters: {
          files: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                path: { type: 'string', required: true },
              },
            },
          },
        },
        output: {
          schema: {
            type: 'object',
            additionalProperties: false,
            properties: {
              presented: { type: 'boolean', required: true },
            },
          },
          render: () => [{ type: 'text', text: 'presented' }],
        },
        execute: async () => {
          presentCalls += 1
          return { presented: true }
        },
      }))
      registerPrdGate(ctx)

      const agent = await loop.create(SessionId('test-prd-gate-1'), {}, { cwd: workspace })
      const relFinal = '.dsh-company/deliverables/2026-11-29-demo/final.md'

      // 1) Invalid PRD (dangling MR-999) must be denied by real ToolRuntime pre-execute hook
      const denied = (await ctx.tools.execute({
        calls: [{
          type: 'tool-call',
          id: 'call-deny' as never,
          name: 'present',
          arguments: JSON.stringify({ files: [{ path: relFinal }] }),
        }],
        agent,
        signal: new AbortController().signal,
      })).results[0]!.result
      expect(denied.isError).toBe(true)
      expect(presentCalls).toBe(0)
      const deniedText = denied.content.map(c => (c.type === 'text' ? c.text : '')).join('\n')
      expect(deniedText).toContain('MR-999')

      // 2) Fix PRD to valid MR-001 -> real ToolRuntime pre-execute allows execution
      writeFileSync(join(motionDir, 'drafts/prd.md'), VALID_PRD)
      const allowed = (await ctx.tools.execute({
        calls: [{
          type: 'tool-call',
          id: 'call-allow' as never,
          name: 'present',
          arguments: JSON.stringify({ files: [{ path: relFinal }] }),
        }],
        agent,
        signal: new AbortController().signal,
      })).results[0]!.result
      expect(allowed.isError, JSON.stringify(allowed.content)).toBe(false)
      expect(presentCalls).toBe(1)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it.each([
    ['rate_limit', 'rate_limit -> success (429 retry)'],
    ['stream_disconnect', 'stream_disconnect -> success (reset before SSE retry)'],
    ['partial_disconnect', 'partial_disconnect -> success (mid-stream reset retry)'],
  ] as const)('dsh-llm-mock-server：真实 HTTP/SSE %s 恢复驱动 subagent_retry', async (faultBehavior, description) => {
    const server = await startMockLlmServer({
      sequence: [faultBehavior, 'success'],
      successText: 'recovered-over-http',
      partialText: 'truncated-before-reset',
      disconnectDelayMs: 15,
    })
    const ctx = new Context()
    try {
      await mountAgentLoopTestDependencies(ctx)
      const agentCtx = new Context()
      const registeredTools = new Map<string, { execute: (args: unknown, exec: unknown) => Promise<Record<string, unknown>> }>()
      agentCtx.provide('agentPresets', { composedPreset: () => 'vp-eng' } as never)
      agentCtx.provide('tools', {
        register: (tool: { name: string; execute: (args: unknown, exec: unknown) => Promise<Record<string, unknown>> }) => {
          registeredTools.set(tool.name, tool)
          return () => { registeredTools.delete(tool.name) }
        },
      } as never)

      ctx.provide('subagents', {
        startActivation: async () => {
          let deltaText = ''
          try {
            const response = await fetch(`${server.baseURL}/v1/messages`, {
              method: 'POST',
              headers: { 'content-type': 'application/json', 'x-api-key': 'test-key' },
              body: JSON.stringify({ model: 'mock', messages: [{ role: 'user', content: 'ping' }], stream: true }),
            })
            if (response.status >= 400) {
              return { childId: `c-${String(response.status)}`, result: Promise.resolve({ output: [], stopReason: 'error' }) }
            }
            const sse = await response.text()
            deltaText = sse
              .split('\n')
              .filter(l => l.startsWith('data: ') && !l.includes('[DONE]'))
              .map(l => {
                try {
                  const ev = JSON.parse(l.slice(6)) as { delta?: { text?: string } }
                  return ev.delta?.text ?? ''
                } catch {
                  return ''
                }
              })
              .join('')
          } catch {
            return { childId: `c-${faultBehavior}-reset`, result: Promise.resolve({ output: [], stopReason: 'error' }) }
          }
          if (!deltaText.includes('recovered-over-http')) {
            return { childId: 'c-partial', result: Promise.resolve({ output: [], stopReason: 'error' }) }
          }
          return {
            childId: 'c-ok',
            result: Promise.resolve({ output: [{ type: 'text', text: deltaText }], stopReason: 'completed' }),
          }
        },
        interrupt: () => {},
      } as never)

      registerSubagentRetry(ctx, { surface: SUBAGENT_RETRY_SURFACE })
      await new Promise(resolveTick => setTimeout(resolveTick, 10))
      ;(ctx as unknown as { emit(ev: string, payload: unknown): void }).emit('agent/created', {
        agent: {
          session: { header: { delegationDepth: 0 } },
          options: {},
          ctx: agentCtx,
        },
      })
      await new Promise(resolveTick => setTimeout(resolveTick, 10))

      const retryTool = registeredTools.get('subagent_retry')
      expect(retryTool, description).toBeDefined()
      const out = await retryTool!.execute(
        { prompt: 'check', description: faultBehavior, idempotent: true },
        { agent: { session: { header: { delegationDepth: 0 } }, options: {} }, signal: new AbortController().signal },
      )
      expect(out.stopReason).toBe('completed')
      expect(out.attempts).toBe(2)
      expect(out.output).toBe('recovered-over-http')
      expect(server.requests.map(r => r.behavior)).toEqual([faultBehavior, 'success'])
    } finally {
      await server.close()
      await ctx.fiber.dispose()
    }
  })

  it('dsh-llm-mock-server：context_overflow 400 结构化错误、stall 超时取消与 close() 幂等清理', async () => {
    const server = await startMockLlmServer({
      sequence: ['context_overflow', 'stall'],
      requestId: 'mock-fault-overflow',
    })
    try {
      const overflowRes = await fetch(`${server.baseURL}/v1/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': 'test-key' },
        body: JSON.stringify({ model: 'mock', messages: [{ role: 'user', content: 'huge' }], stream: true }),
      })
      expect(overflowRes.status).toBe(400)
      const overflowBody = await overflowRes.text()
      expect(overflowBody).toContain('context_length_exceeded')

      let stallAborted = false
      try {
        const stallRes = await fetch(`${server.baseURL}/v1/messages`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-api-key': 'test-key' },
          body: JSON.stringify({ model: 'mock', messages: [{ role: 'user', content: 'hang' }], stream: true }),
          signal: AbortSignal.timeout(80),
        })
        await stallRes.text()
      } catch {
        stallAborted = true
      }
      expect(stallAborted).toBe(true)
      expect(server.requests.map(r => r.behavior)).toEqual(['context_overflow', 'stall'])
    } finally {
      await server.close()
      await server.close()
    }
  })

  // 本用例只证明 patch 代数：applyEntryPatches 的合并结果与 unwrapExports 的入口形态。
  // 它**不**证明组合能启动——真 Loader boot 的证据见同目录 host-loader-composition.spec.ts
  // （DSH 台阶四 level 1；2026-11-30 拆开，此前本用例标题自称「真引擎组合」是过度声明）。
  it('patch 代数：applyEntryPatches 合并 base+web+company+preset，并保留 pack 入口形态', () => {
    expect(resolveExampleMode('src')).toBe('src')

    // 1) Real Cordis Loader unwrapExports accepts the pack host entry
    const loader = Object.create(Loader.prototype) as InstanceType<typeof Loader>
    const unwrapped = loader.unwrapExports(companyPackHost) as { inject?: unknown; apply?: unknown }
    expect(unwrapped.inject).toEqual(['tools', 'approval', 'commands', 'workspaceRegistry'])
    expect(typeof unwrapped.apply).toBe('function')

    // 2) Real cordis-plugin-include applies base + web-app + packages/company-pack/cordis.patch.yml
    const basePatch = loadCordisYaml(readFileSync(join(ROOT, 'vendor/dsh/packages/bundle/base/cordis.patch.yml'), 'utf8')) as Parameters<typeof applyEntryPatches>[1]
    const webPatch = loadCordisYaml(readFileSync(join(ROOT, 'vendor/dsh/packages/bundle/web-app/cordis.patch.yml'), 'utf8')) as Parameters<typeof applyEntryPatches>[1]
    const companyPatch = loadCordisYaml(readFileSync(join(ROOT, 'packages/company-pack/cordis.patch.yml'), 'utf8')) as Parameters<typeof applyEntryPatches>[1]

    const warnings: string[] = []
    const warn = (msg: string) => { warnings.push(msg) }
    const afterBase = applyEntryPatches([], basePatch, warn)
    const afterWeb = applyEntryPatches(afterBase, webPatch, warn)
    const patched = applyEntryPatches(afterWeb, companyPatch, warn)
    expect(patched.some(e => e.name === 'dsh-company-pack')).toBe(true)

    const ceoPatch = loadCordisYaml(
      readFileSync(join(ROOT, 'packages/company-pack/presets/ceo/agent.cordis.yml'), 'utf8'),
    ) as Parameters<typeof applyEntryPatches>[1]
    const withCeo = applyEntryPatches(patched, ceoPatch, warn)
    expect(withCeo.some(e => e.name === 'dsh-company-pack')).toBe(true)
    expect(withCeo.some(e => e.id === 'preset-ceo')).toBe(true)
    expect(withCeo.length).toBeGreaterThanOrEqual(patched.length)
    expect(warnings).toEqual([])
  })

  it('BUG-030 闭环：真 SessionStore + JsonlSessionPersistence (v4 zstd) 生产者 ↔ session-evidence.mjs 消费者', async () => {
    const sessionsRoot = makeTempDir('session-evidence-v4-')
    const workspace = makeTempDir('session-evidence-ws-')
    const ctx = new Context()
    try {
      await mountAgentLoopTestDependencies(ctx)
      await ctx.plugin(JsonlSessionPersistence, {
        root: sessionsRoot,
        compression: 'zstd',
      })
      const parentId = SessionId('ev-parent-1')
      const childId = SessionId('ev-child-1')
      const parent = ctx.sessions.create(parentId, {
        meta: {
          cwd: workspace,
          agentPreset: 'ceo',
          delegationDepth: 0,
        },
      })
      const child = ctx.sessions.create(childId, {
        meta: {
          cwd: workspace,
          origin: 'subagent',
          parentSession: parentId,
          agentPreset: 'vp-eng',
          delegationDepth: 1,
        },
      })

      const appendEvt = (
        sess: typeof parent,
        type: string,
        data: Record<string, unknown>,
        meta?: Record<string, unknown>,
      ): { readonly seq: number } => (
        (meta === undefined
          ? (sess as unknown as { append(t: string, d: unknown): unknown }).append(type, data)
          : (sess as unknown as { append(t: string, d: unknown, m: unknown): unknown }).append(type, data, meta)
        ) as { readonly seq: number }
      )

      appendEvt(parent, 'request/header', {
        header: {
          config: { provider: 'deepseek-official', model: 'deepseek-chat' },
          tools: [{ name: 'spawn_teammate' }, { name: 'write' }],
        },
        reason: 'initial',
      })
      appendEvt(parent, 'system/message', {
        turn: 1,
        step: 1,
        message: {
          id: 'sys-1',
          role: 'system',
          source: { kind: 'system-prompt' },
          content: [{ type: 'text', text: 'Company content (read-only): /pkg\nWorkflow engine contract（随 pin 更新）' }],
        },
      }, { surfaceOp: 'append' })
      appendEvt(parent, 'user/message', {
        id: 'usr-1',
        role: 'user',
        content: [{ type: 'text', text: '<available_skills>\n- `kickoff`: k\n</available_skills>' }],
        source: { kind: 'skill-catalog', form: 'catalog', entries: [{ name: 'kickoff' }] },
      }, { surfaceOp: 'append' })
      appendEvt(parent, 'subagent/catalog', { childId, mode: 'continuable', label: 'vp-eng' })
      appendEvt(parent, 'team/member', { member: { id: childId, name: 'vp-eng' } })
      const writeCall = appendEvt(parent, 'tool/call', { turn: 1, step: 1, callId: 'c1', name: 'write', arguments: JSON.stringify({ file_path: 'drafts/plan.md' }) })
      appendEvt(parent, 'tool/result', {
        turn: 1,
        step: 1,
        message: {
          id: 'tr-1',
          role: 'tool',
          source: { kind: 'tool', callId: 'c1' },
          toolCallId: 'c1',
          isError: false,
          content: [{ type: 'text', text: 'written' }],
        },
      }, { surfaceOp: 'append', sourceEventSeqs: [writeCall.seq] })
      appendEvt(parent, 'turn/end', { turn: 1, reason: { kind: 'completed' } })
      appendEvt(parent, 'assistant/message', {
        turn: 1,
        step: 1,
        message: {
          id: 'asst-1',
          role: 'assistant',
          source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-chat' },
          content: [{ type: 'text', text: 'kickoff complete' }],
        },
      }, { surfaceOp: 'append' })

      appendEvt(child, 'turn/end', { turn: 1, reason: { kind: 'completed' } })
      appendEvt(child, 'assistant/message', {
        turn: 1,
        step: 1,
        message: {
          id: 'asst-2',
          role: 'assistant',
          source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-chat' },
          content: [{ type: 'text', text: 'eng done' }],
        },
      }, { surfaceOp: 'append' })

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

      const decodeV4Zstd = (id: string): string => {
        const walk = (dir: string): string | undefined => {
          for (const entry of readdirSync(dir, { withFileTypes: true })) {
            const full = join(dir, entry.name)
            if (entry.isDirectory()) {
              if (entry.name === id) {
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
        const candidate = walk(sessionsRoot)
        if (candidate === undefined) throw new Error(`missing v4.jsonl.zstd for ${id}`)
        const raw = readFileSync(candidate)
        const { frames } = scanZstdFrames(raw)
        expect(frames.length).toBeGreaterThanOrEqual(2)
        return frames.map(f => zstdDecompressSync(raw.subarray(f.start, f.end)).toString('utf8')).join('')
      }

      const parentEvidence = buildSessionEvidence(parseSessionRecords(decodeV4Zstd(parentId)))
      const childEvidence = buildSessionEvidence(parseSessionRecords(decodeV4Zstd(childId)))

      expect(parentEvidence.header).toMatchObject({ preset: 'ceo', depth: '0', missing: false })
      expect(parentEvidence.surface.tools).toEqual(['spawn_teammate', 'write'])
      expect(parentEvidence.surface.catalog).toEqual(['kickoff'])
      expect(parentEvidence.surface.markers).toMatchObject({ handbook: true, workflowContract: true })
      expect(parentEvidence.writes).toEqual([{ turn: 1, tool: 'write', path: 'drafts/plan.md', isError: false }])
      expect(parentEvidence.children).toEqual([{ id: childId, kind: 'member', mode: 'continuable', label: 'vp-eng', name: 'vp-eng' }])
      expect(parentEvidence.finalText).toBe('kickoff complete')

      expect(childEvidence.header).toMatchObject({ preset: 'vp-eng', depth: '1', parentSession: parentId, missing: false })
      expect(childEvidence.finalText).toBe('eng done')

      const md = renderSessionTreeMarkdown(buildSessionTree(parentEvidence, [childEvidence]))
      expect(md).toContain('ceo')
      expect(md).toContain('vp-eng')
    } finally {
      await ctx.fiber.dispose().catch(() => {})
    }
  })
})
