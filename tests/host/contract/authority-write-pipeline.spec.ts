/**
 * 权威文件写拒绝的**真工具管线**证据（BUG-695/696/697/698 复核补强）。
 *
 * 判据层（`workspace-fence-rules.spec.ts`）只证明 fenced tool + anchor 的宣判；本 spec 走真实
 * `ToolRuntime` + `NativeToolExecutor` + 真实 `@deepseek-ai/dsh-tool-fs`，证明模型发出的
 * `write` 调用在**落盘前**被 `tools/pre-execute` 的水位拦下，磁盘零字节。
 *
 * 负例留证 2026-12-14：卸掉 `registerWorkspaceFence`（或让 hostOwnedWorkspaceWrite 放行）⇒
 * AGENTS.md / overrides / startup.json / bundle.json / deliverables-index 五条 `isError` 断言红；
 * 接回绿。
 */
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { executeModelToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import * as ToolFs from '../../../vendor/dsh/packages/fs/tool-fs/src/index.ts'
import { ToolCallId } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { registerWorkspaceFence } from '../../../packages/company-pack/src/host/fs/workspace-fence.ts'

const disposers: Array<() => Promise<void> | void> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

describe('权威文件写拒绝（真 tool-fs 管线）', () => {
  it('角色写 AGENTS/overrides/startup/bundle/index 全部落盘前拒绝，普通文件正常写', async () => {
    const root = mkdtempSync(join(tmpdir(), 'authority-write-'))
    const ws = join(root, 'ws')
    const pack = join(root, 'pack')
    const content = join(pack, 'content')
    mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
    mkdirSync(content, { recursive: true })
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose(), () => { rmSync(root, { recursive: true, force: true }) })
    await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' }, workingDirectory: true })
    await ctx.plugin(ToolFs, {})
    registerWorkspaceFence(ctx, {
      contentDir: content,
      packRoot: pack,
      workspace: ws,
      wikiRootFor: () => undefined,
      presetOf: () => 'ceo',
    })
    const harness = await mountAgentLoopTestHarness(ctx)
    const agent = await harness.create(SessionId('s1'), {}, { cwd: ws })

    const attempt = async (rel: string, contentText: string) => executeModelToolFixture(ctx, {
      callId: ToolCallId(`w-${rel.replaceAll('/', '-')}`),
      name: 'write',
      agent,
      arguments: { file_path: join(ws, rel), content: contentText },
      signal: new AbortController().signal,
    })

    for (const rel of [
      'AGENTS.md',
      'CLAUDE.md',
      'packages/app/AGENTS.local.md',
      '.dsh-company/overrides/AGENTS.md',
      '.dsh-company/startup.json',
      '.dsh-company/bundle.json',
      '.dsh-company/kb/deliverables-index.json',
    ]) {
      const result = await attempt(rel, 'HOSTILE')
      expect(result.isError, rel).toBe(true)
      expect(existsSync(join(ws, rel)), rel).toBe(false)
    }

    const own = await attempt('notes.md', '# notes\n')
    expect(own.isError).toBe(false)
    expect(existsSync(join(ws, 'notes.md'))).toBe(true)
    // 对照：交付草稿仍可写（代笔/独占是 compliance-guards 的判据，不是围栏）
    const draft = await attempt('.dsh-company/deliverables/m1/drafts/vp-eng.md', '# draft\n')
    expect(draft.isError).toBe(false)
    expect(existsSync(join(ws, '.dsh-company/deliverables/m1/drafts/vp-eng.md'))).toBe(true)
    writeFileSync(join(ws, 'marker.txt'), 'ok')
  })

  it('单调性：下游 tools/pre-execute 返回 allow 仍无法推翻 tools.guard() 越界拒绝', async () => {
    const root = mkdtempSync(join(tmpdir(), 'authority-mono-'))
    const ws = join(root, 'ws')
    const outside = join(root, 'outside')
    const pack = join(root, 'pack')
    const content = join(pack, 'content')
    mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
    mkdirSync(outside, { recursive: true })
    mkdirSync(content, { recursive: true })
    const ctx = new Context()
    disposers.push(() => ctx.fiber.dispose(), () => { rmSync(root, { recursive: true, force: true }) })
    await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' }, workingDirectory: true })
    await ctx.plugin(ToolFs, {})
    ctx.on('tools/pre-execute', async () => ({ kind: 'allow' }))
    registerWorkspaceFence(ctx, {
      contentDir: content,
      packRoot: pack,
      workspace: ws,
      wikiRootFor: () => undefined,
      presetOf: () => 'ceo',
    })
    const harness = await mountAgentLoopTestHarness(ctx)
    const agent = await harness.create(SessionId('s-mono'), {}, { cwd: ws })
    const res = await executeModelToolFixture(ctx, {
      callId: ToolCallId('w-mono-outside'),
      name: 'write',
      agent,
      arguments: { file_path: join(outside, 'escape.txt'), content: 'ESCAPE' },
      signal: new AbortController().signal,
    })
    expect(res.isError).toBe(true)
    expect(existsSync(join(outside, 'escape.txt'))).toBe(false)
  })
})
