/**
 * host 半 request_signoff 行为 spec（测试宪法 §2「pack 导出/注册面」行；插件证据阶梯台阶二）。
 *
 * 台阶分工：导出形态守卫（pack-exports.spec）钉台阶一；本文件钉台阶二——**真插件体**
 * （`apply` 经 `defineTool` 注册的 registry-ready 定义）+ **只 stand-in 审批边界**（ctx.approval）；
 * 真挂载由 preset-smoke 兜（台阶四）；人回路证据在 attention/human-loop 录制（台阶五）。
 * 纯函数映射（signoffReason/Note）已有 signoff.spec——这里测的是 execute 分支与参数透传线。
 *
 * defineTool 包装层先做 schema 校验再进 userExecute（vendor core/tools schema.ts），
 * 所以"缺必填参数"分支也走真校验，不抄 schema 形状。
 */
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import { apply } from '../../../packages/company-pack/src/index.ts'
import { signoffDecisionNote, signoffReason } from '../../../packages/company-pack/src/lib/accounting/signoff.ts'
import { provideTypedService } from '../../support/typed-host-fixtures.ts'

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

/** 启动真实 Cordis `Context` 并挂载 `apply`；只提供 tools/approval/commands/workspaceRegistry 边界。 */
async function harness(approve: 'allowed-once' | 'denied') {
  const registered: Array<{
    name: string
    execute(args: unknown, exec: { agent?: unknown; callId?: string; signal: AbortSignal }): Promise<{
      decision: string
      note: string
    }>
  }> = []
  const requests: Array<Record<string, unknown>> = []
  const ctx = new Context()
  provideTypedService(ctx, 'tools', {
    register: (def: {
      name: string
      execute: (args: Record<string, unknown>, exec: Record<string, unknown>) => Promise<{
        decision: string
        note: string
      }>
    }) => {
      registered.push(def)
      return () => {}
    },
  })
  provideTypedService(ctx, 'approval', {
    request: async (req: Record<string, unknown>) => {
      requests.push(req)
      return approve
    },
  })
  provideTypedService(ctx, 'commands', { register: () => () => {} })
  provideTypedService(ctx, 'workspaceRegistry', {
    list: () => [],
    getDefaultWorkspaceId: () => undefined,
    create: async (path: string) => ({ id: 'ws-1', path }),
  })

  const root = mkdtempSync(join(tmpdir(), 'signoff-tool-'))
  const workspace = join(root, 'company-workspace')
  mkdirSync(workspace, { recursive: true })
  const saved = {
    DSH_HOME: process.env.DSH_HOME,
    DSH_COMPANY_HOME: process.env.DSH_COMPANY_HOME,
    DSH_COMPANY_BOOTSTRAP: process.env.DSH_COMPANY_BOOTSTRAP,
  }
  process.env.DSH_HOME = root
  process.env.DSH_COMPANY_HOME = workspace
  process.env.DSH_COMPANY_BOOTSTRAP = 'off'
  try {
    await apply(ctx, {})
  } finally {
    disposers.push(() => ctx.fiber.dispose())
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) Reflect.deleteProperty(process.env, key)
      else process.env[key] = value
    }
    rmSync(root, { recursive: true, force: true })
  }
  const signoff = registered.find(r => r.name === 'request_signoff')
  if (signoff === undefined) throw new Error('apply 没有注册 request_signoff 工具')
  return { captured: signoff, requests, signal: new AbortController().signal }
}

const ARGS = { line: '毛利线双签', summary: '报价低于签字线，需要人工决定。' } as const

describe('request_signoff · execute 行为（真 defineTool 包装 + stub 审批边界）', () => {
  it('注册面：工具名与必填参数经真 schema 校验（缺 line 即拒，不进审批）', async () => {
    const { captured } = await harness('allowed-once')
    expect(captured.name).toBe('request_signoff')
    await expect(captured.execute({ summary: '缺签字线' }, { agent: {}, signal: new AbortController().signal }))
      .rejects.toThrow()
  })

  it('fail-closed：无发起会话（agent 缺席）→ unavailable，且不触达审批边界', async () => {
    const { captured, requests } = await harness('allowed-once')
    const result = await captured.execute(ARGS, { signal: new AbortController().signal })
    expect(result.decision).toBe('unavailable')
    expect(result.note).toContain('会话')
    expect(requests, '无 agent 时不许发审批请求').toEqual([])
  })

  it('透传线：reason 按判据单一来源映射，decision 原样返回、note 走同一映射', async () => {
    const { captured, requests, signal } = await harness('allowed-once')
    const result = await captured.execute(ARGS, { agent: {}, callId: 'call-1', signal })
    expect(result).toEqual({
      decision: 'allowed-once',
      note: signoffDecisionNote('allowed-once'),
    })
    expect(requests).toHaveLength(1)
    expect(requests[0]!.toolName).toBe('request_signoff')
    expect(requests[0]!.reason).toBe(signoffReason(ARGS))
    expect(requests[0]!.displayReason).toEqual({
      zh: signoffReason(ARGS, zh => zh),
      en: signoffReason(ARGS, (_zh, en) => en),
    })
    expect((requests[0]!.displayReason as { en: string }).en).not.toMatch(/[：（）]/)
    expect(requests[0]!.agent).toEqual({})
    expect(requests[0]!.callId).toBe('call-1')
    expect(requests[0]!.signal).toBe(signal)
  })

  it('callId 缺省时请求里不带 callId 键（可选参数不撒谎）', async () => {
    const { captured, requests } = await harness('denied')
    await captured.execute(ARGS, { agent: {}, signal: new AbortController().signal })
    expect('callId' in requests[0]!).toBe(false)
    expect(requests[0]!.toolName).toBe('request_signoff')
  })

  it('V6.5 Slice 3：可选 metric 与 stances 经真 defineTool schema 校验并写入 approval reason（不旁路审批链）', async () => {
    const { captured, requests, signal } = await harness('allowed-once')
    const enrichedArgs = {
      ...ARGS,
      detail: '方案 A 26% / 方案 B 31%',
      metric: { label: '毛利率', actual: '26%', threshold: '34%' },
      stances: [
        { role: 'cfo', verdict: '反对', summary: '低于毛利底线' },
        { role: 'vp-sales', verdict: '支持', summary: '战略标杆客户' },
      ],
    } as const
    const result = await captured.execute(enrichedArgs, { agent: {}, callId: 'call-s3', signal })
    expect(result.decision).toBe('allowed-once')
    expect(requests).toHaveLength(1)
    expect(requests[0]!.reason).toBe(signoffReason(enrichedArgs))
    expect(requests[0]!.reason).toContain('[metric] 毛利率 | 26% | 34%')
    expect(requests[0]!.reason).toContain('[stance] cfo | 反对 | 低于毛利底线')
  })
})
