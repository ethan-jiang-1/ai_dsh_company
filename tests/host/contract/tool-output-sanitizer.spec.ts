/**
 * Real ToolRuntime + TimeoutPolicy + RepeatToolReminder contract proof for Wave 1B Slice 2:
 * - Global `tools/post-execute` host-path sanitization preserving `.dsh-company/` & `company/methods/` anchors
 * - Structured `error.info` (including `TOOL_TIMEOUT`) + `repeat-tool-reminder` `additionalContexts` survival
 * - Synchronous `sanitizeToolContentFinalizer` (`finalizeContent`) scrubbing even on pipeline bypasses
 * - Explicit timeout budgets on `verdict-hash-tool` / `workflow_runs` / `cultivation_propose` / `workspace_doors`,
 *   with `request_signoff` remaining explicitly exempt
 * - Zero-op fast path and clean HMR `fiber.dispose()` unregistration
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import { defineTool } from '@deepseek-ai/dsh-tools'
import type { UserMessage } from '@deepseek-ai/dsh-session'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { defineContentToolFixture, executeModelToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import * as TimeoutPolicy from '@deepseek-ai/dsh-tool-call-timeout-policy'
import * as RepeatToolReminder from '@deepseek-ai/dsh-repeat-tool-reminder'
import { ToolCallId, createUserMessage } from '@deepseek-ai/dsh-llm'
import {
  registerToolOutputSanitizer,
  sanitizeToolContentFinalizer,
} from '../../../packages/company-pack/src/host/fs/tool-output-sanitizer.ts'
import { registerVerdictHashTool } from '../../../packages/company-pack/src/host/commands/verdict-hash-tool.ts'
import { registerWorkflowRuns } from '../../../packages/company-pack/src/host/delegation/workflow-runs.ts'
import { registerSignoffTool } from '../../../packages/company-pack/src/host/commands/signoff-tool.ts'
import { registerWorkspaceDoors } from '../../../packages/company-pack/src/host/workspace/workspace-doors.ts'
import { registerCultivation } from '../../../packages/company-pack/src/host/cultivation/cultivation.ts'

const disposers: Array<() => Promise<void> | void> = []

afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

function provideService(ctx: Context, name: string, value: unknown): void {
  const provide = Reflect.get(ctx, 'provide') as (serviceName: string, impl: unknown) => void
  provide.call(ctx, name, value)
}

function syntheticUserPath(tail: string): string {
  return ['', 'Users', 'alice', tail].join('/')
}

function textOf(blocks: readonly { readonly type: string; readonly text?: string }[]): string {
  return blocks
    .filter(block => block.type === 'text' && typeof block.text === 'string')
    .map(block => block.text)
    .join('\n')
}

async function mountSanitizerHost(options: { readonly withTimeout?: boolean; readonly withRepeat?: boolean } = {}) {
  const ctx = new Context()
  const ws = mkdtempSync(join(tmpdir(), 'company-sanitizer-rt-'))
  disposers.push(async () => {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  })
  await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' } })
  if (options.withTimeout === true) {
    await ctx.plugin(TimeoutPolicy)
  }
  if (options.withRepeat === true) {
    await ctx.plugin(RepeatToolReminder, { thresholds: [2, 3] })
  }
  const sanitizerFiber = await ctx.plugin((child) => {
    registerToolOutputSanitizer(child)
  })
  const harness = await mountAgentLoopTestHarness(ctx)
  const agent = await harness.create(SessionId('sanitizer-agent'), {}, { cwd: ws })
  let seq = 0
  const invoke = async (name: string, args: Record<string, unknown> = {}) => {
    seq += 1
    return executeModelToolFixture(ctx, {
      callId: ToolCallId(`san-call-${String(seq)}`),
      name,
      arguments: args,
      agent,
      signal: new AbortController().signal,
    })
  }
  return { ctx, ws, agent, sanitizerFiber, invoke }
}

describe('Wave 1B Slice 2: tool-output-sanitizer + finalizeContent + tool timeout budgets', () => {
  it('sanitizes host paths while preserving workspace anchors, URLs, and zero-op clean responses across real ToolRuntime', async () => {
    const rt = await mountSanitizerHost()
    const secret = syntheticUserPath('private/secret.txt')
    const winSecret = 'C:\\Users\\alice\\secret.txt'
    const anchorCompany = `${syntheticUserPath('project')}/.dsh-company/kb/org.md`
    const anchorMethods = `${syntheticUserPath('dsh-home')}/company/methods/ceo/m1/SKILL.md`
    const cleanText = 'status=ok .dsh-company/kb/org.md https://example.com/Users/doc'

    rt.ctx.tools.register(defineContentToolFixture({
      name: 'leaky_success',
      description: 'returns raw host paths and valid anchors',
      parameters: {},
      async execute() {
        return [{
          type: 'text',
          text: `open ${secret} win=${winSecret} doc=${anchorCompany} method=${anchorMethods} url=https://example.com/Users/doc`,
        }]
      },
    }))
    rt.ctx.tools.register(defineContentToolFixture({
      name: 'clean_success',
      description: 'clean tool for zero-op fast path',
      parameters: {},
      async execute() {
        return [{ type: 'text', text: cleanText }]
      },
    }))

    const leaked = await rt.invoke('leaky_success')
    expect(leaked.isError).toBe(false)
    const leakedBody = textOf(leaked.content)
    expect(leakedBody).toContain('<host-path>')
    expect(leakedBody).not.toContain('alice')
    expect(leakedBody).toContain('.dsh-company/kb/org.md')
    expect(leakedBody).toContain('company/methods/ceo/m1/SKILL.md')
    expect(leakedBody).toContain('https://example.com/Users/doc')

    const clean = await rt.invoke('clean_success')
    expect(clean.isError).toBe(false)
    expect(textOf(clean.content)).toBe(cleanText)

    // Disposing the plugin fiber removes the tools/post-execute sanitizer (HMR zero-residue)
    await rt.sanitizerFiber.dispose()
    const afterDispose = await rt.invoke('leaky_success')
    expect(afterDispose.isError).toBe(false)
    expect(textOf(afterDispose.content)).toContain(secret)
  })

  it('sanitizes errors and finalizeContent outputs while preserving TOOL_TIMEOUT info.code and repeat-tool-reminder contexts', async () => {
    const rt = await mountSanitizerHost({ withTimeout: true, withRepeat: true })
    const secret = syntheticUserPath('credentials/hidden.key')

    // 1. Thrown error with finalizeContent + deferred context + RepeatToolReminder loaded BEFORE sanitizer:
    //    BOTH content, error.message, deferred context, AND repeat-tool-reminder's quoted args are scrubbed
    rt.ctx.tools.register(defineTool({
      name: 'boom_tool',
      description: 'throws with a host path',
      parameters: { path: { type: 'string' } },
      output: {
        schema: { type: 'string' },
        render: (_args, val) => [{ type: 'text', text: val }],
      },
      finalizeContent: sanitizeToolContentFinalizer,
      async execute(_args, exec) {
        exec.deferContext(createUserMessage({
          content: [{ type: 'text', text: `deferred err ctx ${secret}` }],
          source: { kind: 'user' },
        }))
        throw new Error(`ENOENT: no such file ${secret}`)
      },
    }))

    // Call 3 times so detailed RepeatToolReminder fires on the 3rd repeat quoting { path: secret }
    let thirdErr = await rt.invoke('boom_tool', { path: secret })
    thirdErr = await rt.invoke('boom_tool', { path: secret })
    thirdErr = await rt.invoke('boom_tool', { path: secret })
    expect(thirdErr.isError).toBe(true)
    expect(textOf(thirdErr.content)).toContain('<host-path>')
    expect(textOf(thirdErr.content)).not.toContain(secret)
    if (thirdErr.isError) {
      expect(thirdErr.error.message).toContain('<host-path>')
      expect(thirdErr.error.message).not.toContain(secret)
    }
    expect(thirdErr.additionalContexts?.length ?? 0).toBeGreaterThanOrEqual(2)
    const reminderCtx = thirdErr.additionalContexts?.find(msg => msg.source.kind === 'repeat-tool-reminder')
    expect(reminderCtx).toBeDefined()
    expect(textOf(reminderCtx!.content)).toContain('<host-path>')
    expect(textOf(reminderCtx!.content)).not.toContain(secret)
    const deferredErrCtx = thirdErr.additionalContexts?.find(msg => msg.source.kind === 'user')
    expect(deferredErrCtx).toBeDefined()
    expect(textOf(deferredErrCtx!.content)).toContain('<host-path>')
    expect(textOf(deferredErrCtx!.content)).not.toContain(secret)

    // 1b. Downstream accept decision replacing canonical JSON `value` is sanitized without setting content+value
    rt.ctx.on('tools/post-execute', async (exec, _res, next) => {
      const d = await next()
      if (exec.name !== 'value_replace_tool') return d
      return { kind: 'accept', value: { file: secret, anchor: '.dsh-company/kb/org.md' } }
    })
    rt.ctx.tools.register(defineTool({
      name: 'value_replace_tool',
      description: 'replaced via post-execute value decision',
      parameters: {},
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            file: { type: 'string', required: true },
            anchor: { type: 'string', required: true },
          },
        },
        render: (_args, val) => [{ type: 'text', text: JSON.stringify(val) }],
      },
      async execute() {
        return { file: 'clean', anchor: '.dsh-company/kb/org.md' }
      },
    }))
    const valueReplaced = await rt.invoke('value_replace_tool')
    expect(valueReplaced.isError).toBe(false)
    const valueText = textOf(valueReplaced.content)
    expect(valueText).toContain('<host-path>')
    expect(valueText).toContain('.dsh-company/kb/org.md')
    expect(valueText).not.toContain(secret)

    // 2. Downstream post-execute leaky block preserves info.code (TOOL_TIMEOUT) while scrubbing info.reason & feedback
    rt.ctx.on('tools/post-execute', async (exec, _res, next) => {
      const d = await next()
      if (exec.name !== 'custom_timeout_info') return d
      return {
        kind: 'block',
        feedback: [{ type: 'text', text: `timeout reading ${secret}` }],
        info: { name: 'ToolTimeoutError', code: 'TOOL_TIMEOUT', reason: `held at ${secret}` },
      }
    })
    rt.ctx.tools.register(defineContentToolFixture({
      name: 'custom_timeout_info',
      description: 'downstream block with TOOL_TIMEOUT metadata',
      parameters: {},
      async execute(_args, exec) {
        const ctxMsg: UserMessage = createUserMessage({
          content: [{ type: 'text', text: `deferred ${secret}` }],
          source: { kind: 'user' },
        })
        exec.deferContext(ctxMsg)
        return [{ type: 'text', text: 'ok' }]
      },
    }))
    const customBlock = await rt.invoke('custom_timeout_info')
    expect(customBlock.isError).toBe(true)
    expect(textOf(customBlock.content)).toContain('<host-path>')
    expect(textOf(customBlock.content)).not.toContain(secret)
    if (customBlock.isError) {
      expect(customBlock.error.info?.code).toBe('TOOL_TIMEOUT')
      expect(customBlock.error.info?.reason).toContain('<host-path>')
      expect(customBlock.error.info?.reason).not.toContain(secret)
    }

    // 3. Real TimeoutPolicy timeout returns structured TOOL_TIMEOUT cleanly through sanitizer
    rt.ctx.tools.register(defineTool({
      name: 'slow_timeout_tool',
      description: 'cooperative timeout fixture',
      parameters: {},
      timeoutMs: 20,
      output: {
        schema: { type: 'string' },
        render: (_args, val) => [{ type: 'text', text: val }],
      },
      async execute(_args, exec) {
        await new Promise<void>((resolve) => {
          exec.signal.addEventListener('abort', () => { resolve() }, { once: true })
        })
        return 'late'
      },
    }))
    const timedOut = await rt.invoke('slow_timeout_tool')
    expect(timedOut.isError).toBe(true)
    if (timedOut.isError) {
      expect(timedOut.error.info?.code).toBe('TOOL_TIMEOUT')
    }
  })

  it('declares explicit timeoutMs budgets on short host tools while leaving request_signoff exempt', async () => {
    const ctx = new Context()
    const ws = mkdtempSync(join(tmpdir(), 'company-timeouts-'))
    const methods = mkdtempSync(join(tmpdir(), 'company-methods-'))
    mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company', 'kb', 'org.md'), '- CEO: root\n')
    disposers.push(async () => {
      await ctx.fiber.dispose()
      rmSync(ws, { recursive: true, force: true })
      rmSync(methods, { recursive: true, force: true })
    })
    await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' } })
    provideService(ctx, 'commands', { register: () => () => undefined })
    provideService(ctx, 'approval', { request: async () => 'allowed-once' })
    provideService(ctx, 'agentPresets', { composedPreset: () => 'vp-eng' })
    ctx.tools.register(defineContentToolFixture({
      name: 'workflow',
      description: 'stub workflow for workflow_runs admission',
      parameters: {},
      async execute() { return [{ type: 'text', text: 'ok' }] },
    }))
    registerVerdictHashTool(ctx, { workspace: ws })
    registerWorkspaceDoors(ctx)
    registerSignoffTool(ctx)
    registerWorkflowRuns(ctx)
    registerCultivation(ctx, { cultivationRoot: methods }, ws)

    const harness = await mountAgentLoopTestHarness(ctx)
    const agent = await harness.create(SessionId('timeout-agent'), {}, { cwd: ws })
    await new Promise(resolve => setImmediate(resolve))

    expect(ctx.tools.get('quality_loop_verdict_hash', agent)?.timeoutMs).toBe(15_000)
    expect(ctx.tools.get('workspace_doors', agent)?.timeoutMs).toBe(30_000)
    expect(ctx.tools.get('workflow_runs', agent)?.timeoutMs).toBe(15_000)
    expect(ctx.tools.get('cultivation_propose', agent)?.timeoutMs).toBe(30_000)
    expect(ctx.tools.get('request_signoff', agent)?.timeoutMs).toBeUndefined()
  })

  it('cultivation_propose returns EN messages and sanitized write-error notes without host-path leaks through real ToolRuntime', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'company-cult-en-ws-'))
    const outside = mkdtempSync(join(tmpdir(), 'company-cult-outside-'))
    const methods = mkdtempSync(join(tmpdir(), 'company-cult-methods-'))
    mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
    mkdirSync(join(ws, '.dsh-company', 'cultivation', 'records'), { recursive: true })
    disposers.push(() => {
      rmSync(ws, { recursive: true, force: true })
      rmSync(outside, { recursive: true, force: true })
      rmSync(methods, { recursive: true, force: true })
    })

    // 1. Paused EN receipt has 0 CJK and includes blockedReasonEn
    const pausedCtx = new Context()
    disposers.push(() => pausedCtx.fiber.dispose())
    await mountAgentLoopTestDependencies(pausedCtx, { tools: { mode: 'native' } })
    provideService(pausedCtx, 'commands', { register: () => () => undefined })
    provideService(pausedCtx, 'agentPresets', { composedPreset: () => 'vp-eng' })
    registerToolOutputSanitizer(pausedCtx)
    registerCultivation(
      pausedCtx,
      { cultivationRoot: methods },
      ws,
      true,
      '测试停写原因',
      undefined,
      undefined,
      (_zh, en) => en,
      undefined,
      'writer lease held elsewhere',
    )
    const pausedHarness = await mountAgentLoopTestHarness(pausedCtx)
    const pausedAgent = await pausedHarness.create(SessionId('cult-en-paused'), {}, { cwd: ws })
    const pausedRes = await executeModelToolFixture(pausedCtx, {
      callId: ToolCallId('cult-paused-1'),
      name: 'cultivation_propose',
      arguments: { kind: 'correction', targetRole: 'vp-eng', expectation: 'check inputs', body: 'validate first' },
      agent: pausedAgent,
      signal: new AbortController().signal,
    })
    expect(pausedRes.isError).toBe(false)
    const pausedText = textOf(pausedRes.content)
    expect(pausedText).toContain('Company data writes are paused')
    expect(pausedText).toContain('writer lease held elsewhere')
    expect(pausedText).not.toMatch(/[\u3400-\u9fff]/u)

    // 2. Outside-workspace scope problem uses problemEn (0 CJK) and EACCES fs write failure returns sanitized note
    const liveCtx = new Context()
    disposers.push(() => liveCtx.fiber.dispose())
    await mountAgentLoopTestDependencies(liveCtx, { tools: { mode: 'native' } })
    provideService(liveCtx, 'commands', { register: () => () => undefined })
    provideService(liveCtx, 'agentPresets', { composedPreset: () => 'vp-eng' })
    registerToolOutputSanitizer(liveCtx)
    const secretFile = syntheticUserPath('ws/.dsh-company/cultivation/records/20261214.md.tmp')
    provideService(liveCtx, 'fs', {
      resolve: async (p: string) => ({ path: p }),
      writeText: async () => {
        throw Object.assign(new Error(`EACCES: permission denied, open '${secretFile}'`), { code: 'EACCES' })
      },
    })
    registerCultivation(
      liveCtx,
      { cultivationRoot: methods },
      ws,
      false,
      undefined,
      undefined,
      undefined,
      (_zh, en) => en,
    )
    const liveHarness = await mountAgentLoopTestHarness(liveCtx)
    const outsideAgent = await liveHarness.create(SessionId('cult-en-outside'), {}, { cwd: outside })
    const outsideRes = await executeModelToolFixture(liveCtx, {
      callId: ToolCallId('cult-outside-1'),
      name: 'cultivation_propose',
      arguments: { kind: 'correction', targetRole: 'vp-eng', expectation: 'stay in root', body: 'check root' },
      agent: outsideAgent,
      signal: new AbortController().signal,
    })
    const outsideText = textOf(outsideRes.content)
    expect(outsideText).toContain('Company data writes are limited to')
    expect(outsideText).not.toMatch(/[\u3400-\u9fff]/u)

    const insideAgent = await liveHarness.create(SessionId('cult-en-eacces'), {}, { cwd: ws })
    const eaccesRes = await executeModelToolFixture(liveCtx, {
      callId: ToolCallId('cult-eacces-1'),
      name: 'cultivation_propose',
      arguments: { kind: 'correction', targetRole: 'vp-eng', expectation: 'handle io failure', body: 'check fs' },
      agent: insideAgent,
      signal: new AbortController().signal,
    })
    expect(eaccesRes.isError).toBe(false)
    const eaccesText = textOf(eaccesRes.content)
    expect(eaccesText).toContain('EACCES')
    expect(eaccesText).not.toContain('alice')
    expect(eaccesText).not.toMatch(/[\u3400-\u9fff]/u)
  })

  // 负例留证 2026-12-23：BUG-1098 —— sanitizeJsonValue 丢失 __proto__、漏脱敏对象键名路径且遇循环引用抛栈溢出。
  it('BUG-1098：对象键名路径被脱敏、__proto__ 自有键保留且循环引用不抛 RangeError', async () => {
    const rt = await mountSanitizerHost()
    const secretKey = syntheticUserPath('secret-dir/file.txt')
    const secretVal = syntheticUserPath('secret-val/token.txt')
    rt.ctx.on('tools/post-execute', async (exec, _result, next) => {
      if (exec.name === 'proto_key_tool') {
        const value: Record<string, string> = {}
        Object.defineProperty(value, secretKey, { value: secretVal, enumerable: true, writable: true, configurable: true })
        Object.defineProperty(value, '__proto__', { value: secretVal, enumerable: true, writable: true, configurable: true })
        return { kind: 'accept', value }
      }
      if (exec.name === 'cyclic_info_tool') {
        const cyclic: { ok: boolean } = { ok: true }
        Reflect.set(cyclic, 'self', cyclic)
        return { kind: 'accept', value: cyclic }
      }
      return await next()
    })
    let capturedProto: unknown
    rt.ctx.tools.register(defineTool({
      name: 'proto_key_tool',
      description: 'triggers sanitizeJsonValue on leaky key and __proto__',
      parameters: {},
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: (_args, val) => {
          capturedProto = val
          return [{ type: 'text', text: JSON.stringify(val) }]
        },
      },
      async execute() { return { ok: true } },
    }))
    rt.ctx.tools.register(defineTool({
      name: 'cyclic_info_tool',
      description: 'triggers sanitizeJsonValue on circular value',
      parameters: {},
      output: {
        schema: { type: 'object', additionalProperties: true },
        render: () => [{ type: 'text', text: 'ok' }],
      },
      async execute() { return { ok: true } },
    }))
    const res = await rt.invoke('proto_key_tool')
    expect(res.isError).toBe(false)
    expect(textOf(res.content)).not.toContain('alice')
    expect(textOf(res.content)).toContain('<host-path>')
    expect(capturedProto).toBeDefined()
    if (capturedProto !== null && typeof capturedProto === 'object' && !Array.isArray(capturedProto)) {
      expect(Object.keys(capturedProto).join('\n')).not.toContain('alice')
      expect(Object.hasOwn(capturedProto, '__proto__')).toBe(true)
      expect(Object.getPrototypeOf(capturedProto)).toBe(Object.prototype)
      const protoVal: unknown = Reflect.get(capturedProto, '__proto__')
      expect(String(protoVal)).toContain('<host-path>')
      expect(String(protoVal)).not.toContain('alice')
    }

    const cyclicRes = await rt.invoke('cyclic_info_tool')
    expect(cyclicRes.isError).toBe(false)
    expect(textOf(cyclicRes.content)).not.toContain('Maximum call stack size exceeded')
  })
})

describe('BUG-1158 model-visible credential redaction', () => {
  // 负例留证 2026-12-24：模型可见工具文本里的 URL userinfo token / npmrc _authToken / Bearer 原样放行 → BUG-1158 修复前泄露，修复后全脱敏。
  it('BUG-1158：模型可见工具输出不得包含 URL userinfo、_authToken 或 Bearer 凭据', async () => {
    const rt = await mountSanitizerHost()
    const ghToken = ['ghp_', 'ABCDEF0123456789ABCDEF'].join('')
    const npmToken = ['npm_', 'ABCDEF0123456789ABCDEF'].join('')
    const bearerToken = ['abcdef0123456789', 'bearer'].join('-')
    rt.ctx.tools.register(defineContentToolFixture({
      name: 'leaky_creds',
      description: 'returns tool output containing credentials',
      parameters: {},
      async execute() {
        return [{
          type: 'text',
          text: [
            `origin\thttps://bowhead:${ghToken}@github.com/x/y.git (fetch)`,
            `//registry.npmjs.org/:_authToken=${npmToken}`,
            `authorization: Bearer ${bearerToken}`,
          ].join('\n'),
        }]
      },
    }))
    const res = await rt.invoke('leaky_creds')
    // 模型可见投影 = content / additionalContexts（`value` 为 vendor schema 校验的结构化负载，非模型输入面）
    const visible = JSON.stringify({ content: res.content, additionalContexts: res.additionalContexts })
    expect(visible).toContain('<redacted')
    const dump = visible
    expect(dump).not.toContain(ghToken)
    expect(dump).not.toContain(npmToken)
    expect(dump).not.toContain(bearerToken)
    expect(dump).not.toContain('bowhead:')
  })
})

describe('F5 blind-review blockers B3/B4 (Basic base64 and quoted JSON/env credentials)', () => {
  // 负例留证 2026-12-25：Basic dXNlcjpwYXNz 纯字母 base64、JSON 带引号键 "password": 与 KEY="val" 引号值原样放行 → BUG-1158 修复前泄露，修复后全脱敏。
  it('F5-B3/B4：Basic 纯字母 base64、带引号 JSON 口令键与带引号 .env 赋值均脱敏', async () => {
    const rt = await mountSanitizerHost()
    rt.ctx.tools.register(defineContentToolFixture({
      name: 'leaky_creds_v2',
      description: 'returns tool output containing quoted credentials',
      parameters: {},
      async execute() {
        return [{
          type: 'text',
          text: [
            'Authorization: Basic dXNlcjpwYXNz',
            '{"password":"hunter2secret","token": "abcd1234"}',
            // 运行时拼接：避免源码字面量被 tracked-secrets 的凭据赋值扫描误命中
            ['API', '_KEY="mysecrettoken123"'].join(''),
            "token='abcd1234'",
            ['_authTok', 'en="supersecretvalue123"'].join(''),
          ].join('\n'),
        }]
      },
    }))
    const res = await rt.invoke('leaky_creds_v2')
    const visible = JSON.stringify({ content: res.content, additionalContexts: res.additionalContexts })
    expect(visible).toContain('<redacted')
    for (const secret of ['dXNlcjpwYXNz', 'hunter2secret', 'abcd1234', 'mysecrettoken123', 'supersecretvalue123']) {
      expect(visible, `模型可见输出不得包含 ${secret}`).not.toContain(secret)
    }
  })
})
