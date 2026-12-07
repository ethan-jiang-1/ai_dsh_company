/** support preset 的 team 座位守卫（BUG-072/076）：九件套都在工具面，但调用全部被拒。 */
import { afterEach, describe, expect, it } from 'vitest'
import {
  registerTeamSeatGuard,
  supportTeamDenial,
} from '../../../packages/company-pack/src/host/delegation/team-seat-guard.ts'
import { TEAM_SURFACE_TOOLS } from '../../../packages/company-pack/src/host/delegation/seat.ts'
import { Context, createRealAgentHarness, emitAgentCreated } from '../../support/cordis-agent-harness.ts'

type Guard = (exec: { readonly name: string }) => string | undefined

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

/**
 * 真实 Cordis `Context` + `createRealAgentHarness` 夹具：
 * 通过真实 `agent.ctx.inject(['agentPresets', 'tools'], ...)` 与 `scope.effect` 挂载 guard。
 */
async function mount(preset: string | undefined): Promise<Guard[]> {
  const host = new Context()
  const agentHarness = createRealAgentHarness(preset === undefined ? {} : { preset })
  disposers.push(() => agentHarness.disposeAgent(host), () => host.fiber.dispose())
  registerTeamSeatGuard(host)
  emitAgentCreated(host, agentHarness.agent)
  await new Promise((resolve) => { setImmediate(resolve) })
  return [...agentHarness.guards]
}

describe('supportTeamDenial', () => {
  it('只对非角色 support preset 的 team_task_* 工具给理由', () => {
    expect(supportTeamDenial('worker', 'team_task_list')).toContain('support capability seat')
    expect(supportTeamDenial('quality-loop-verifier', 'team_task_create')).toContain('quality-loop-verifier')
    expect(supportTeamDenial('worker', 'write')).toBeUndefined()
    expect(supportTeamDenial('ceo', 'team_task_create')).toBeUndefined()
    expect(supportTeamDenial(undefined, 'team_task_create')).toBeUndefined()
  })
})

describe('registerTeamSeatGuard', () => {
  it('worker root: 一条 guard 拒全部四件 team_task_* 工具', async () => {
    const guards = await mount('worker')
    expect(guards).toHaveLength(1)
    for (const tool of TEAM_SURFACE_TOOLS) {
      const denial = guards[0]?.({ name: tool })
      expect(denial, tool).toContain(`"${tool}" is not available to this seat`)
      expect(denial, tool).toContain('worker')
    }
    // 非 team 工具不在拒绝范围。
    expect(guards[0]?.({ name: 'write' })).toBeUndefined()
    expect(guards[0]?.({ name: 'bash' })).toBeUndefined()
  })

  it('ceo root: 不装 guard', async () => {
    expect(await mount('ceo')).toHaveLength(0)
  })

  it('没有 preset 服务: 不猜，不装 guard', async () => {
    expect(await mount(undefined)).toHaveLength(0)
  })
})
