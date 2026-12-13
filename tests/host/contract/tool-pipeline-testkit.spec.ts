/**
 * DSH 0.2.2 `@deepseek-ai/dsh-tool-testkit` + `unsupportedModel` real `ToolExecutionPipeline` contract spec.
 *
 * Proves (keyless, real `ToolRuntime` + `ToolExecutionPipeline` + `NativeToolExecutor`, zero fake `TestToolsService`):
 * 1. `defineContentToolFixture` + `executeToolFixture` run `prepare -> dispatch -> complete` with real JSON
 *    schema validation and real `tools.guard()` (`tools/pre-execute`) blocking.
 * 2. `executeModelToolFixture` executes company's real `registerVerdictHashTool` through the real model
 *    tool executor (including JSON encoding/decoding + schema rejection on malformed args), and cleanly
 *    unregisters on `fiber.dispose()` leaving neighbor tools intact (two-half HMR safety).
 * 3. `unsupportedModel()` from `@deepseek-ai/dsh-agent-loop-testkit` works as a structural `Agent` model
 *    fixture without hand-casting `as never`.
 *
 * Does NOT prove: full LLM multi-turn dialogue (covered by `replay.e2e.mjs` and `behavior-eval.entry.mjs`).
 */
import { afterEach, describe, expect, it } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import * as ToolFs from '../../../vendor/dsh/packages/fs/tool-fs/src/index.ts'
import {
  defineContentToolFixture,
  executeModelToolFixture,
  executeToolFixture,
} from '@deepseek-ai/dsh-tool-testkit'
import {
  mountAgentLoopTestDependencies,
  mountAgentLoopTestHarness,
  unsupportedModel,
} from '@deepseek-ai/dsh-agent-loop-testkit'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { registerVerdictHashTool, verdictBodyHash } from '../../../packages/company-pack/src/host/commands/verdict-hash-tool.ts'
import { createCompanyLanguageState } from '../../../packages/company-pack/src/host/language/company-language.ts'
import { evaluateCompanyComplianceGuard } from '../../../packages/company-pack/src/host/delegation/compliance-guards.ts'

const disposers: Array<() => Promise<void> | void> = []

afterEach(async () => {
  while (disposers.length > 0) {
    await disposers.pop()!()
  }
})

describe('DSH 0.2.2 @deepseek-ai/dsh-tool-testkit real ToolExecutionPipeline contract', () => {
  it('runs real ToolExecutionPipeline prepare/guard/dispatch/complete with company compliance guard via executeToolFixture', async () => {
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose())
    await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' } })

    const writeFixture = defineContentToolFixture({
      name: 'write',
      description: 'Test write fixture',
      parameters: {
        file_path: { type: 'string', description: 'Target path' },
      },
      async execute(args) {
        return [{ type: 'text', text: `wrote:${args.file_path}` }]
      },
    })
    ctx.tools.register(writeFixture)

    // Wire real company compliance guard through DSH monotonic `ctx.tools.guard()`
    const guardDisposable = ctx.tools.guard(exec =>
      evaluateCompanyComplianceGuard('vp-eng', { name: exec.name, arguments: exec.arguments }))

    const signal = new AbortController().signal
    const blocked = await executeToolFixture(ctx, {
      callId: ToolCallId('call-blocked-1'),
      name: 'write',
      arguments: { file_path: '.dsh-company/deliverables/2026-12-07-demo/final.md' },
      signal,
    })
    expect(blocked.isError).toBe(true)
    expect(JSON.stringify(blocked.content)).toContain('final.md')

    const allowed = await executeToolFixture(ctx, {
      callId: ToolCallId('call-ok-1'),
      name: 'write',
      arguments: { file_path: '.dsh-company/deliverables/2026-12-07-demo/drafts/vp-eng.md' },
      signal,
    })
    expect(allowed.isError).toBe(false)
    expect(JSON.stringify(allowed.content)).toContain('wrote:.dsh-company/deliverables/2026-12-07-demo/drafts/vp-eng.md')

    // Dispose guard and verify block lifts cleanly
    guardDisposable()
    const afterDispose = await executeToolFixture(ctx, {
      callId: ToolCallId('call-after-1'),
      name: 'write',
      arguments: { file_path: '.dsh-company/deliverables/2026-12-07-demo/final.md' },
      signal,
    })
    expect(afterDispose.isError).toBe(false)
  })

  it('drives company registerVerdictHashTool through executeModelToolFixture with two-half HMR cleanup and unsupportedModel', async () => {
    const body = '# Demo Deliverable\n\nAll gates verified.\n'
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose())
    await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' } })

    // Verify 0.2.2 unsupportedModel() structural fixture fails loudly if accidentally invoked (zero casts)
    expect(() => unsupportedModel().current()).toThrow(/does not support model selection/)

    // Register a neighbor built-in fixture to prove two-half HMR safety
    ctx.tools.register(defineContentToolFixture({
      name: 'neighbor_ping',
      description: 'Neighbor built-in tool',
      parameters: {},
      async execute() {
        return [{ type: 'text', text: 'pong' }]
      },
    }))

    // Register company tool inside a disposable child plugin declaring inject: ['tools']
    const childFiber = ctx.plugin({
      name: 'test-verdict-hash',
      inject: ['tools'],
      apply(childCtx) {
        registerVerdictHashTool(childCtx)
      },
    })
    await childFiber

    const signal = new AbortController().signal
    const okResult = await executeModelToolFixture(ctx, {
      callId: ToolCallId('call-vh-ok'),
      name: 'quality_loop_verdict_hash',
      arguments: { action: 'hash', body },
      signal,
    })
    expect(okResult.isError).toBe(false)
    expect(JSON.stringify(okResult.content)).toContain(verdictBodyHash(body))

    // Malformed args (missing required action / invalid enum) must be rejected by real JSON schema validation
    const badArgs = await executeModelToolFixture(ctx, {
      callId: ToolCallId('call-vh-bad'),
      name: 'quality_loop_verdict_hash',
      arguments: { action: 'invalid_action' },
      signal,
    })
    expect(badArgs.isError).toBe(true)

    // Two-half HMR check: disposing company plugin removes its tool while neighbor stays active
    await childFiber.dispose()
    const afterUnload = await executeModelToolFixture(ctx, {
      callId: ToolCallId('call-vh-gone'),
      name: 'quality_loop_verdict_hash',
      arguments: { action: 'hash', body },
      signal,
    })
    expect(afterUnload.isError).toBe(true)

    const neighborStillAlive = await executeModelToolFixture(ctx, {
      callId: ToolCallId('call-neighbor-ok'),
      name: 'neighbor_ping',
      arguments: {},
      signal,
    })
    expect(neighborStillAlive.isError).toBe(false)
    expect(JSON.stringify(neighborStillAlive.content)).toContain('pong')
  })
})

// 负例留证 2026-12-14：BUG-688 —— 守卫退回单字段短路时，带无害 `path` 遮蔽 `file_path` 的调用会在
// 真实 @deepseek-ai/dsh-tool-fs 下落盘 final.md（本用例 isError=false 且磁盘出现字节 → 红）；
// 收全候选后 deny 且磁盘零写入。
describe('真实 tool-fs 下的路径遮蔽负例（BUG-688）', () => {
  it('冗余 path 不得遮蔽真实 file_path：final.md 独占在真实落盘管线仍生效', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'tool-fs-688-'))
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose(), () => { rmSync(ws, { recursive: true, force: true }) })
    try {
      mkdirSync(join(ws, '.dsh-company', 'deliverables', 'm1', 'drafts'), { recursive: true })
      mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
      await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' }, workingDirectory: true })
      await ctx.plugin(ToolFs, {})
      const harness = await mountAgentLoopTestHarness(ctx)
      const vpEng = await harness.create(SessionId('s1'), {}, { cwd: ws })
      ctx.tools.guard(exec => evaluateCompanyComplianceGuard('vp-eng', {
        name: exec.name,
        arguments: exec.arguments,
        agent: exec.agent ?? vpEng,
      }))

      const finalPath = join(ws, '.dsh-company/deliverables/m1/final.md')
      const bypass = await executeModelToolFixture(ctx, {
        callId: ToolCallId('shadow-final'),
        name: 'write',
        agent: vpEng,
        arguments: { path: join(ws, 'notes.md'), file_path: finalPath, content: 'HACKED_FINAL_BY_VP_ENG' },
        signal: new AbortController().signal,
      })
      expect(bypass.isError).toBe(true)
      expect(existsSync(finalPath)).toBe(false)

      // 对照：同一管线写自己的草稿仍成功落盘（证明不是整类写被拦）
      const own = await executeModelToolFixture(ctx, {
        callId: ToolCallId('own-draft'),
        name: 'write',
        agent: vpEng,
        arguments: { path: join(ws, 'notes.md'), file_path: join(ws, '.dsh-company/deliverables/m1/drafts/vp-eng.md'), content: '# own draft' },
        signal: new AbortController().signal,
      })
      expect(own.isError).toBe(false)
      expect(existsSync(join(ws, '.dsh-company/deliverables/m1/drafts/vp-eng.md'))).toBe(true)
    } finally {
      await ctx.fiber.dispose()
    }
  })
})

// 负例留证 2026-12-14：BUG-715 —— verdict 工具声明 language 却不读时，en 公司仍收到英文（字符串还带 pause/forbidden 语义）；
// 这里钉住 en 回执全英文、zh 回执全中文，并随语言重注册。
describe('quality_loop_verdict_hash 回执随公司语言（BUG-715）', () => {
  const CJK = /[\u3400-\u9fff]/u
  const run = async (language: 'en' | 'zh') => {
    const ws = mkdtempSync(join(tmpdir(), `verdict-i18n-${language}-`))
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose(), () => { rmSync(ws, { recursive: true, force: true }) })
    await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' } })
    registerVerdictHashTool(ctx, { workspace: ws, dataBlocked: false, language: createCompanyLanguageState(language) })
    const result = await executeModelToolFixture(ctx, {
      callId: ToolCallId(`verdict-${language}`),
      name: 'quality_loop_verdict_hash',
      arguments: { action: 'check', path: 'notes.md' },
      signal: new AbortController().signal,
    })
    return JSON.stringify(result.content)
  }

  it('en 公司回执全英文；zh 公司回执全中文', async () => {
    const en = await run('en')
    expect(en).not.toMatch(CJK)
    expect(en.toLowerCase()).toContain('invalid or unreadable')
    const zh = await run('zh')
    expect(zh).toMatch(CJK)
  })
})
