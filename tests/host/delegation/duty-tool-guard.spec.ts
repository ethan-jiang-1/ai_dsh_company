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
import { registerDutyToolGuard } from '../../../packages/company-pack/src/host/delegation/duty-tool-guard.ts'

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

describe('duty_session tool guard (BUG-756)', () => {
  it('BUG-756：duty 的 ask_user_question 只允许省略 timeout 或 1..120 秒；owner 仍可用 -1', async () => {
    const host = await mountDutyGuardHost()
    const owner = await host.createAgent('owner-ask-756')
    const duty = await host.createAgent('duty-ask-756-g1')

    const ownerUnlimited = await host.invoke(owner, { timeout: -1 })
    expect(ownerUnlimited.isError).toBe(false)
    expect(host.executed()).toBe(1)

    for (const timeout of [-1, 0, 121, 1.5]) {
      const before = host.executed()
      const result = await host.invoke(duty, { timeout })
      expect(result.isError, `timeout=${String(timeout)}`).toBe(true)
      expect(host.executed(), `timeout=${String(timeout)}`).toBe(before)
    }

    for (const args of [{}, { timeout: 1 }, { timeout: 120 }]) {
      const before = host.executed()
      const result = await host.invoke(duty, args)
      expect(result.isError, JSON.stringify(args)).toBe(false)
      expect(host.executed(), JSON.stringify(args)).toBe(before + 1)
    }
  })
})
