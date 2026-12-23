/**
 * Duty 会话的工具参数边界（BUG-756）：`ask_user_question` 不允许用 `timeout:-1` 或超过
 * 值班咨询 120 秒预算的等待，owner 会话保持 vendor 默认语义。
 *
 * 证明：真 `ToolRuntime` 的同步 `tools.guard()` 按 agent 区分 duty；被拒调用不进入工具执行。
 * 不证明：vendor timed ask 在真实浏览器中的 120 秒收尾（S1 keyless 车道与真 key 认证另证）。
 */
// 负例留证 2026-12-18：BUG-756 —— 去掉 duty 的 timeout 守卫或允许 -1 ⇒ duty 被拒/owner 仍放行断言红；接回即绿。
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { SessionId } from '@deepseek-ai/dsh-session'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { mountAgentLoopTestDependencies, mountAgentLoopTestHarness } from '@deepseek-ai/dsh-agent-loop-testkit'
import { defineContentToolFixture, executeModelToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { dutyToolDenyReason, registerDutyToolGuard } from '../../../packages/company-pack/src/host/delegation/duty-tool-guard.ts'

const disposers: Array<() => Promise<void> | void> = []

afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

async function mountDutyGuardHost() {
  const ctx = new Context()
  const ws = mkdtempSync(join(tmpdir(), 'duty-tool-guard-'))
  disposers.push(async () => {
    await ctx.fiber.dispose()
    rmSync(ws, { recursive: true, force: true })
  })

  await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' } })
  let executed = 0
  ctx.tools.register(defineContentToolFixture({
    name: 'ask_user_question',
    description: 'fixture ask tool',
    parameters: { timeout: { type: 'number' } },
    async execute() {
      executed += 1
      return [{ type: 'text', text: 'ASK-EXECUTED' }]
    },
  }))
  await ctx.plugin((child) => {
    registerDutyToolGuard(child)
  })
  const harness = await mountAgentLoopTestHarness(ctx)
  let seq = 0
  const invoke = async (agent: Awaited<ReturnType<typeof harness.create>>, args: Record<string, unknown>) => {
    seq += 1
    return executeModelToolFixture(ctx, {
      callId: ToolCallId(`duty-guard-${String(seq)}`),
      name: 'ask_user_question',
      arguments: args,
      agent,
      signal: new AbortController().signal,
    })
  }
  return {
    createAgent: (id: string) => harness.create(SessionId(id), {}, { cwd: ws }),
    invoke,
    executed: () => executed,
  }
}

describe('duty_session tool guard (BUG-756 / BUG-808)', () => {
  // 负例留证 2026-12-20：BUG-808 —— Host 级单调守卫只检查 `ask_user_question`（且上限 120s/允许省略），
  //   外部/Web UI 恢复 `duty-*` 会话后可直接调用 `write`/`web_fetch`/`subagent`/`vp_cmo` 等全量工具（红）。
  it('BUG-756 / BUG-808：duty 统一 1..60s 必填 timeout 且 Host 守卫拒非白名单工具；owner 不受影响', async () => {
    const host = await mountDutyGuardHost()
    const owner = await host.createAgent('owner-ask-756')
    const duty = await host.createAgent('duty-ask-756-g1')

    const ownerUnlimited = await host.invoke(owner, { timeout: -1 })
    expect(ownerUnlimited.isError).toBe(false)
    expect(host.executed()).toBe(1)

    for (const args of [{}, { timeout: -1 }, { timeout: 0 }, { timeout: 61 }, { timeout: 120 }, { timeout: 1.5 }]) {
      const before = host.executed()
      const result = await host.invoke(duty, args)
      expect(result.isError, JSON.stringify(args)).toBe(true)
      expect(host.executed(), JSON.stringify(args)).toBe(before)
    }

    for (const args of [{ timeout: 1 }, { timeout: 60 }]) {
      const before = host.executed()
      const result = await host.invoke(duty, args)
      expect(result.isError, JSON.stringify(args)).toBe(false)
      expect(host.executed(), JSON.stringify(args)).toBe(before + 1)
    }

    const { dutyToolDenyReason } = await import('../../../packages/company-pack/src/host/delegation/duty-tool-guard.ts')
    for (const blocked of ['write', 'edit', 'web_fetch', 'subagent', 'vp_cmo', 'schedule_create', 'present', 'mcp__playwright-mcp__browser_evaluate']) {
      expect(dutyToolDenyReason({ name: blocked, agent: { session: { id: 'duty-resumed-g1' } } }), blocked).toBeDefined()
      expect(dutyToolDenyReason({ name: blocked, agent: { session: { header: { id: 'duty-header-g1' } } } }), `${blocked}:header`).toBeDefined()
      expect(dutyToolDenyReason({ name: blocked, agent: { session: { id: 'owner-normal' } } }), `${blocked}:owner`).toBeUndefined()
    }
    expect(dutyToolDenyReason({ name: 'read', agent: { session: { id: 'duty-resumed-g1' } } })).toBeUndefined()
  })
})


// 负例留证 2026-12-21：BUG-854 —— 值班守卫只读取启动期 tier1Scope，运行期失锁后仍放行 draft write。
describe('BUG-854：duty draft 写实时复核写锁与目标盘停写', () => {
  it('BUG-854：全局写锁激活后 draft write 被拒，解除后恢复放行', async () => {
    const { dutyToolDenyReason } = await import('../../../packages/company-pack/src/host/delegation/duty-tool-guard.ts')
    const { blockCompanyWrites, unblockCompanyWrites } = await import('../../../packages/company-pack/src/host/run-bundle/write-gate.ts')
    const owner = Symbol('duty-test')
    const options = { self: 'cfo', dutyWorkspace: join(tmpdir(), 'duty-ws-854'), tier1Scope: 'draft' as const }
    const exec = {
      name: 'write',
      arguments: { file_path: '.dsh-company/deliverables/d1/drafts/cfo.md' },
      agent: { session: { id: 'duty-cfo-854' } },
    }
    blockCompanyWrites('lease lost in test', 'lease lost in test', owner)
    try {
      expect(dutyToolDenyReason(exec, options)).toContain('Duty draft writes paused')
    } finally {
      unblockCompanyWrites(owner)
    }
    expect(dutyToolDenyReason(exec, options)).toBeUndefined()
  })
})

// 负例留证 2026-12-22：BUG-984 —— registerDutyToolGuard 丢弃 disposer 且空 dutyWorkspace 回退 cwd。
describe('BUG-984：duty 守卫 disposer 进 ctx.effect 且空 dutyWorkspace fail-closed', () => {
  it('BUG-984：卸载 effect 调用 tools.guard 返回的 disposer；空 dutyWorkspace 拒写', async () => {
    const { Context } = await import('@deepseek-ai/cordis')
    const { dutyToolDenyReason, registerDutyToolGuard } = await import('../../../packages/company-pack/src/host/delegation/duty-tool-guard.ts')
    let disposed = 0
    const root = new Context()
    root.provide('tools', { guard: () => () => { disposed += 1 } })
    const fiber = root.plugin({
      name: 'duty-guard-test',
      apply(scope: typeof root) {
        registerDutyToolGuard(scope, { self: 'cfo', tier1Scope: 'draft', dutyWorkspace: '' })
      },
    })
    await fiber
    await fiber.dispose()
    expect(disposed).toBe(1)
    expect(dutyToolDenyReason({
      name: 'write',
      arguments: { file_path: '.dsh-company/deliverables/d1/drafts/cfo.md' },
      agent: { session: { id: 'duty-cfo-984' } },
    }, { self: 'cfo', tier1Scope: 'draft', dutyWorkspace: '' })).toBeDefined()
  })

  // 负例留证 2026-12-23：BUG-1090 —— dutyToolDenyReason 按 dutyWorkspace 而非会话实时 cwd 解析相对路径，造成守卫与执行器基准分裂（红）。
  it('BUG-1090：相对路径在会话 cwd 与 dutyWorkspace 不同时被按真实 cwd 拦截', () => {
    expect(dutyToolDenyReason({
      name: 'write',
      arguments: { file_path: '.dsh-company/deliverables/d1/drafts/cfo.md' },
      agent: { session: { id: 'duty-cfo-1090', header: { cwd: '/other/project' } } },
    }, { self: 'cfo', tier1Scope: 'draft', dutyWorkspace: '/dsh/duty-ws' })).toBeDefined()
  })
})
