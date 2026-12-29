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
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../../../packages/company-pack/src/index.ts'
import { registerSignoffTool } from '../../../packages/company-pack/src/host/commands/signoff-tool.ts'
import { readCollaborationInbox, writeCollaborationInbox } from '../../../packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import * as inboxStore from '../../../packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { EMPTY_COLLABORATION_INBOX, type SignoffRequestEntry } from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'
import { blockCompanyWrites, unblockCompanyWrites } from '../../../packages/company-pack/src/host/run-bundle/write-gate.ts'
import * as companyRootModule from '../../../packages/company-pack/src/host/run-bundle/company-root.ts'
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

/**
 * request_signoff 覆盖率补钉（2026-12-22，keyless 行为用例）。
 *
 * 补 2B 多节点签核上线后新露出的真实分支：
 * - 子代理识别（顶层 delegationDepth / header.delegationDepth / options.subagentDepth /
 *   ctx 的 delegationDepthOf）四条路都拒签；
 * - 最新用户轮倒序扫描：非 user/message、source.kind≠user 跳过，turn/end 截断；
 * - 预填 requestId 与 slug 矛盾 → stale；同 slug 多请求按 line 唯一定位；无 slug 同行多条 → ambiguous；
 * - 被拒时既有 allowed-once 保护只对「确实含 allowed-once」的记录生效（否则按新决定覆盖）；
 * - 写盘失败是 Error 实例时回执带 message；写闸只有中文原因时英文模板回退原文。
 */
describe('request_signoff 覆盖率补钉', () => {
  const roots: string[] = []

  afterEach(() => {
    while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true })
    unblockCompanyWrites()
    vi.restoreAllMocks()
  })

  interface CapturedSignoff {
    readonly name: string
    execute(args: unknown, exec: unknown): Promise<{ decision: string; note: string }>
  }

  function isCapturedSignoff(value: unknown): value is CapturedSignoff {
    return typeof value === 'object' && value !== null
      && (value as { readonly name?: unknown }).name === 'request_signoff'
      && typeof (value as { readonly execute?: unknown }).execute === 'function'
  }

  const ARGS = { line: 'Margin line', summary: 'Approve' } as const

  function workspace(): string {
    const root = mkdtempSync(join(tmpdir(), 'signoff-tool-cov-'))
    roots.push(root)
    mkdirSync(join(root, '.dsh-company'), { recursive: true })
    return root
  }

  function agentCtx(preset: string): unknown {
    return { get: (name: string) => name === 'agentPresets' ? { composedPreset: () => preset } : undefined }
  }

  function harness(options: { readonly workspace?: string; readonly decision?: string; readonly onRequest?: () => void } = {}): {
    readonly signoff: CapturedSignoff
    readonly prompts: () => number
  } {
    let prompts = 0
    const registered: unknown[] = []
    const ctx = new Context()
    Object.assign(ctx, {
      tools: { register: (definition: unknown) => { registered.push(definition); return () => {} } },
      approval: { request: async () => { prompts += 1; options.onRequest?.(); return options.decision ?? 'allowed-once' } },
    })
    registerSignoffTool(ctx, options.workspace === undefined ? {} : { workspace: options.workspace })
    const signoff = registered.find(isCapturedSignoff)
    if (signoff === undefined) throw new Error('request_signoff not registered')
    return { signoff, prompts: () => prompts }
  }

  function openRequest(overrides: Partial<SignoffRequestEntry> = {}): SignoffRequestEntry {
    return {
      hubMessageId: 'msg-1',
      requestId: 'req-1',
      fromSeat: 'ceo',
      line: 'Margin line',
      summary: 'Approve',
      deliverableSlug: 'alpha-deal',
      status: 'open',
      createdAt: '2026-12-22T00:00:00.000Z',
      ...overrides,
    }
  }

  /** 无 slug 的开放请求（exactOptionalPropertyTypes 下不能显式传 deliverableSlug: undefined）。 */
  function withoutSlug(entry: SignoffRequestEntry): SignoffRequestEntry {
    return {
      hubMessageId: entry.hubMessageId,
      requestId: entry.requestId,
      fromSeat: entry.fromSeat,
      line: entry.line,
      summary: entry.summary,
      status: entry.status,
      createdAt: entry.createdAt,
    }
  }

  function seedInbox(root: string, requests: readonly SignoffRequestEntry[]): void {
    writeCollaborationInbox(root, {
      ...EMPTY_COLLABORATION_INBOX,
      signoffRequests: requests,
    })
  }

  const signal = new AbortController().signal

  it('会话 id 只在 session.header.id 上时仍可签核（sessionIdOf 的 header 回退）', async () => {
    const root = workspace()
    const { signoff } = harness({ workspace: root })
    const result = await signoff.execute(ARGS, {
      agent: { ctx: agentCtx('cfo'), session: { header: { id: 'root-cfo', cwd: root } } },
      signal,
    })
    expect(result.decision).toBe('allowed-once')
    expect(existsSync(join(root, '.dsh-company/signoffs/cfo.md'))).toBe(true)
  })

  it('子代理四路标记全部 unavailable 且不发审批：顶层 depth / header depth / options depth / ctx 深度', async () => {
    const { signoff, prompts } = harness()
    const agents: Record<string, unknown>[] = [
      { delegationDepth: 1, session: { id: 'deep-top' } },
      { session: { header: { delegationDepth: 1 } } },
      { options: { subagentDepth: 1 } },
      { ctx: agentCtx('cfo'), session: { id: 'deep-ctx' }, options: { subagentDepth: 1 } },
    ]
    for (const agent of agents) {
      const result = await signoff.execute(ARGS, { agent, signal })
      expect(result.decision).toBe('unavailable')
    }
    expect(prompts()).toBe(0)
  })

  it('读最近用户轮：跳过非 user/message 与 source.kind≠user，仍能从真实用户轮取到 slug', async () => {
    const root = workspace()
    seedInbox(root, [openRequest()])
    const { signoff } = harness({ workspace: root })
    const events = [
      { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '[deliverable: alpha-deal] please sign' }] } },
      { type: 'user/message', data: { source: { kind: 'time-context' }, text: '2026-12-22T00:00:00Z' } },
      { type: 'assistant/message', data: {} },
    ]
    const result = await signoff.execute({ line: 'Different line', summary: 'Approve' }, {
      agent: {
        ctx: agentCtx('cfo'),
        session: { id: 'root-cfo', header: { cwd: root }, readEvents: async () => events },
      },
      signal,
    })
    expect(result.decision).toBe('allowed-once')
    expect(readCollaborationInbox(root).signoffRequests[0]?.status).toBe('decided')
    expect(existsSync(join(root, '.dsh-company/deliverables/alpha-deal/signoffs/cfo.md'))).toBe(true)
  })

  it('读最近用户轮：turn/end 截断扫描，不把上一轮的旧 slug 当当前授权', async () => {
    const root = workspace()
    seedInbox(root, [openRequest()])
    const { signoff } = harness({ workspace: root })
    const events = [
      { type: 'user/message', data: { text: '[deliverable: alpha-deal] old turn' } },
      { type: 'turn/end', data: {} },
    ]
    const result = await signoff.execute({ line: 'Different line', summary: 'Approve' }, {
      agent: {
        ctx: agentCtx('cfo'),
        session: { id: 'root-cfo', header: { cwd: root }, readEvents: async () => events },
      },
      signal,
    })
    expect(result.decision).toBe('allowed-once')
    expect(readCollaborationInbox(root).signoffRequests[0]?.status).toBe('open')
    expect(existsSync(join(root, '.dsh-company/deliverables/alpha-deal/signoffs/cfo.md'))).toBe(false)
  })

  it('预填 requestId 命中但 slug 矛盾 → stale request-unmatched（不弹审批）', async () => {
    const root = workspace()
    seedInbox(root, [openRequest()])
    const { signoff, prompts } = harness({ workspace: root })
    const result = await signoff.execute(
      { line: 'Margin line', summary: '[deliverable: beta-deal] approve' },
      {
        agent: {
          ctx: agentCtx('cfo'),
          session: {
            id: 'root-cfo',
            header: { cwd: root },
            readEvents: async () => [{ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '[signoff-request: req-1] [deliverable: beta-deal] approve' }] } }],
          },
        },
        signal,
      },
    )
    expect(result.decision).toBe('request-unmatched')
    expect(prompts()).toBe(0)
    expect(readCollaborationInbox(root).signoffRequests[0]?.status).toBe('open')
  })

  it('同 slug 多请求时按 line 唯一定位（不走 ambiguous）', async () => {
    const root = workspace()
    seedInbox(root, [
      openRequest({ requestId: 'req-1', line: 'Margin line' }),
      openRequest({ requestId: 'req-2', hubMessageId: 'msg-2', line: 'Discount line' }),
    ])
    const { signoff } = harness({ workspace: root })
    const result = await signoff.execute(
      { line: 'Margin line', summary: '[deliverable: alpha-deal] approve' },
      { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root } } }, signal },
    )
    expect(result.decision).toBe('allowed-once')
    expect(readCollaborationInbox(root).signoffRequests.map(item => item.status)).toEqual(['decided', 'open'])
    expect(existsSync(join(root, '.dsh-company/deliverables/alpha-deal/signoffs/cfo.md'))).toBe(true)
  })

  it('无 slug 且同一 line 有两条开放请求 → ambiguous request-unmatched（不弹审批）', async () => {
    const root = workspace()
    seedInbox(root, [
      withoutSlug(openRequest({ requestId: 'req-1' })),
      withoutSlug(openRequest({ requestId: 'req-2', hubMessageId: 'msg-2' })),
    ])
    const { signoff, prompts } = harness({ workspace: root })
    const result = await signoff.execute(
      { line: 'Margin line', summary: 'Approve both' },
      { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root } } }, signal },
    )
    expect(result.decision).toBe('request-unmatched')
    expect(prompts()).toBe(0)
    expect(readCollaborationInbox(root).signoffRequests.map(item => item.status)).toEqual(['open', 'open'])
  })

  it('rejected 时会覆盖不含 allowed-once 的既有记录（保护只针对已批准记录）', async () => {
    const root = workspace()
    const recordPath = join(root, '.dsh-company/signoffs/cfo.md')
    mkdirSync(join(root, '.dsh-company/signoffs'), { recursive: true })
    writeFileSync(recordPath, '# Signoff record · cfo\n\n- decision: denied\n- line: Margin line\n- summary: earlier\n')
    const { signoff } = harness({ workspace: root, decision: 'rejected' })
    const result = await signoff.execute(ARGS, {
      agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root } } },
      signal,
    })
    expect(result.decision).toBe('rejected')
    const text = readFileSync(recordPath, 'utf8')
    expect(text).toContain('- decision: rejected')
    expect(text).not.toContain('- decision: denied')
  })

  it('写签核记录抛 Error 实例 → 回执带回 message（不是 [object Object]）', async () => {
    const root = workspace()
    const { signoff } = harness({ workspace: root })
    const spy = vi.spyOn(companyRootModule, 'writeCompanyAtomic').mockImplementation(() => {
      throw new Error('EIO boom')
    })
    try {
      const result = await signoff.execute(ARGS, {
        agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root } } },
        signal,
      })
      expect(result.decision).toBe('unavailable')
      expect(result.note).toContain('EIO boom')
    } finally {
      spy.mockRestore()
    }
  })

  it('全局写闸只有中文原因时（无 en）→ 回执用中文原话兜底，且不弹审批', async () => {
    const { signoff, prompts } = harness()
    blockCompanyWrites('运行中失锁')
    try {
      const result = await signoff.execute(ARGS, {
        agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo' } },
        signal,
      })
      expect(result.decision).toBe('unavailable')
      expect(result.note).toContain('运行中失锁')
      expect(prompts()).toBe(0)
    } finally {
      unblockCompanyWrites()
    }
  })

  // 防御性形状（noUncheckedIndexedAccess）：filter 出来的数组 length 声称 1 但 0 号位缺元素时，
  // 匹配器不得把 undefined 当 matched（会解引用崩），必须 fail-closed 回到 ambiguous。
  // 正常 JSON 解析不会产出这种数组；这里只用 spy 喂入畸形形状来钉住防御不变量。
  it('畸形请求数组 length=1 但 [0] 缺位：不伪造 matched，落 ambiguous 且不弹审批', async () => {
    const holey = (): SignoffRequestEntry[] => {
      const arr: SignoffRequestEntry[] = []
      arr.length = 1
      Object.defineProperty(arr, 0, { get: () => undefined, configurable: true })
      Object.defineProperty(arr, 'filter', { value: () => holey() })
      return arr
    }
    const root = workspace()
    const spy = vi.spyOn(inboxStore, 'readCollaborationInbox').mockReturnValue({
      ...EMPTY_COLLABORATION_INBOX,
      signoffRequests: holey(),
    })
    try {
      const { signoff, prompts } = harness({ workspace: root })
      for (const summary of ['[deliverable: alpha-deal] approve', 'approve']) {
        const result = await signoff.execute({ line: 'Margin line', summary }, {
          agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root } } },
          signal,
        })
        expect(result.decision).toBe('request-unmatched')
      }
      expect(prompts()).toBe(0)
    } finally {
      spy.mockRestore()
    }
  })

  // 负例留证 2026-12-23：BUG-1005 & BUG-1006 —— 模型在 args.detail 走私他人 requestId 可误关他人审批；
  //   且 line 不匹配时仍关闭请求；写签字记录失败后仍返回 allowed-once。
  describe('BUG-1005/1006：权威 requestId 绑定、line 匹配与写失败 fail-closed', () => {
    it('BUG-1005：仅 args.detail 含他人 [signoff-request: req-other] 时不得关闭目标请求；权威 user 轮 line 不匹配时返回 request-unmatched', async () => {
      const root = workspace()
      seedInbox(root, [
        openRequest({ requestId: 'req-other', line: 'Secret line', deliverableSlug: 'secret-deal' }),
      ])
      const { signoff, prompts } = harness({ workspace: root })
      // 1) Smuggled in args.detail with no user turn tag -> must NOT match or close req-other
      const smuggled = await signoff.execute(
        { line: 'Unrelated line', summary: 'Harmless', detail: 'note [signoff-request: req-other]' },
        { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root } } }, signal },
      )
      expect(smuggled.decision).toBe('allowed-once')
      expect(readCollaborationInbox(root).signoffRequests[0]?.status).toBe('open')

      // 2) Authoritative user turn has req-other, but args.line mismatches entry.line -> request-unmatched
      const beforePrompts = prompts()
      const lineMismatch = await signoff.execute(
        { line: 'Wrong line', summary: 'Approve' },
        {
          agent: {
            ctx: agentCtx('cfo'),
            session: {
              id: 'root-cfo',
              header: { cwd: root },
              readEvents: async () => [{ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '[signoff-request: req-other] approve' }] } }],
            },
          },
          signal,
        },
      )
      expect(lineMismatch.decision).toBe('request-unmatched')
      expect(prompts()).toBe(beforePrompts)
      expect(readCollaborationInbox(root).signoffRequests[0]?.status).toBe('open')
    })

    it('BUG-1006：writeCompanyAtomic 抛错时不得返回 allowed-once（fail-closed 返回 unavailable）', async () => {
      const root = workspace()
      const { signoff } = harness({ workspace: root })
      const spy = vi.spyOn(companyRootModule, 'writeCompanyAtomic').mockImplementation(() => {
        throw new Error('ENOSPC disk full')
      })
      try {
        const result = await signoff.execute(ARGS, {
          agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root } } },
          signal,
        })
        expect(result.decision).toBe('unavailable')
        expect(result.note).toContain('ENOSPC disk full')
      } finally {
        spy.mockRestore()
      }
    })

    // 负例留证 2026-12-23：BUG-1096 —— request_signoff 等待 HITL 审批返回后未复检全局写闸，仍将签字记录写入盘（红）。
    it('BUG-1096：等待 HITL 审批期间写闸开启后返回 unavailable 且不写入签字记录', async () => {
      const root = workspace()
      const { signoff } = harness({
        workspace: root,
        onRequest: () => { blockCompanyWrites('lease lost during approval') },
      })
      try {
        const result = await signoff.execute(ARGS, {
          agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root } } },
          signal,
        })
        expect(result.decision).toBe('unavailable')
        expect(existsSync(join(root, '.dsh-company/signoffs'))).toBe(false)
      } finally {
        unblockCompanyWrites()
      }
    })

    it('BUG-1096：等待 HITL 审批期间收件箱损坏或目标盘冻结时拒绝落盘签字记录', async () => {
      const root = workspace()
      seedInbox(root, [openRequest({ requestId: 'req-race', line: 'Margin line', deliverableSlug: 'alpha-deal' })])
      const { signoff } = harness({
        workspace: root,
        onRequest: () => { writeFileSync(join(root, '.dsh-company/collaboration-inbox.json'), '{broken') },
      })
      const result = await signoff.execute(
        { line: 'Margin line', summary: '[deliverable: alpha-deal] approve' },
        { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root } } }, signal },
      )
      expect(result.decision).toBe('unavailable')
      expect(existsSync(join(root, '.dsh-company/signoffs'))).toBe(false)
    })

    it('BUG-1005/1096：非权威 slug 且 line 不符不误匹配；审批等待期间目标盘冻结或同 requestId 已结案均拒写', async () => {
      // 1. non-authoritative slug (only in model args) with mismatched line -> match.kind='none', inbox stays open
      const root1 = workspace()
      seedInbox(root1, [openRequest({ requestId: 'req-mismatch', line: 'Margin line', deliverableSlug: 'alpha-deal' })])
      const h1 = harness({ workspace: root1 })
      const res1 = await h1.signoff.execute(
        { line: 'Other line', summary: '[deliverable: alpha-deal] approve' },
        { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root1 } } }, signal },
      )
      expect(res1.decision).toBe('allowed-once')
      expect(readCollaborationInbox(root1).signoffRequests[0]?.status).toBe('open')

      // 2. target workspace bundle.json corrupted during HITL wait -> unavailable, no signoff written
      const root2 = workspace()
      const h2 = harness({
        workspace: root2,
        onRequest: () => { writeFileSync(join(root2, '.dsh-company/bundle.json'), '{corrupt') },
      })
      const res2 = await h2.signoff.execute(ARGS, {
        agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root2 } } },
        signal,
      })
      expect(res2.decision).toBe('unavailable')
      expect(existsSync(join(root2, '.dsh-company/signoffs'))).toBe(false)

      // 3. same requestId decided concurrently during HITL wait -> request-unmatched, no overwrite
      const root3 = workspace()
      seedInbox(root3, [openRequest({ requestId: 'req-decided', line: 'Margin line', deliverableSlug: 'alpha-deal' })])
      const h3 = harness({
        workspace: root3,
        onRequest: () => {
          seedInbox(root3, [openRequest({ requestId: 'req-decided', line: 'Margin line', deliverableSlug: 'alpha-deal', status: 'decided' })])
        },
      })
      const res3 = await h3.signoff.execute(
        { line: 'Margin line', summary: '[deliverable: alpha-deal] approve' },
        { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root3 } } }, signal },
      )
      expect(res3.decision).toBe('request-unmatched')
      expect(existsSync(join(root3, '.dsh-company/signoffs'))).toBe(false)

      // 4. matched request already closed right before updateCollaborationInbox runs -> unchanged inbox
      const root4 = workspace()
      seedInbox(root4, [openRequest({ requestId: 'req-late', line: 'Margin line', deliverableSlug: 'alpha-deal' })])
      const origReadState = inboxStore.readCollaborationInboxState
      const readSpy = vi.spyOn(inboxStore, 'readCollaborationInboxState').mockImplementation((ws) => {
        const state = origReadState(ws)
        seedInbox(root4, [openRequest({ requestId: 'req-late', line: 'Margin line', deliverableSlug: 'alpha-deal', status: 'decided' })])
        return state
      })
      try {
        const h4 = harness({ workspace: root4 })
        const res4 = await h4.signoff.execute(
          { line: 'Margin line', summary: '[deliverable: alpha-deal] approve' },
          { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root4 } } }, signal },
        )
        expect(res4.decision).toBe('allowed-once')
        expect(readCollaborationInbox(root4).signoffRequests[0]?.status).toBe('decided')
      } finally {
        readSpy.mockRestore()
      }

      // 5. inbox deleted during HITL wait -> inboxState.kind === 'missing' (latestEntry undefined), proceeds safely
      const root5 = workspace()
      seedInbox(root5, [openRequest({ requestId: 'req-gone', line: 'Margin line', deliverableSlug: 'alpha-deal' })])
      const h5 = harness({
        workspace: root5,
        onRequest: () => { rmSync(join(root5, '.dsh-company/collaboration-inbox.json'), { force: true }) },
      })
      const res5 = await h5.signoff.execute(
        { line: 'Margin line', summary: '[deliverable: alpha-deal] approve' },
        { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root5 } } }, signal },
      )
      expect(res5.decision).toBe('allowed-once')
    })
  })

  it('R4-W0：read-only 沙箱在触发 HITL 审批与写盘前即通过工厂强执拒写', async () => {
    const root = mkdtempSync(join(tmpdir(), 'signoff-ro-'))
    const signal = new AbortController().signal
    try {
      mkdirSync(join(root, '.dsh-company'), { recursive: true })
      const ctx = new Context()
      let captured: { execute(args: unknown, exec: unknown): Promise<{ decision: string; note: string }> } | undefined
      let approvalCalls = 0
      provideTypedService(ctx, 'sandboxPolicy', { resolve: () => ({ mode: 'read-only' }) })
      provideTypedService(ctx, 'tools', {
        register: (def: { name: string; execute(args: unknown, exec: unknown): Promise<{ decision: string; note: string }> }) => {
          if (def.name === 'request_signoff') captured = def
          return () => {}
        },
      })
      provideTypedService(ctx, 'approval', {
        request: async () => {
          approvalCalls += 1
          return 'allowed-once'
        },
      })
      registerSignoffTool(ctx, { workspace: root })
      const res = await captured!.execute(
        { line: 'Margin line', summary: 'Approve below margin floor' },
        { agent: { ctx, session: { id: 'root-cfo', header: { cwd: root } } }, signal },
      )
      expect(res.decision).toBe('unavailable')
      expect(res.note).toMatch(/只读沙箱|read-only/iu)
      expect(approvalCalls).toBe(0)
      expect(existsSync(join(root, '.dsh-company/signoffs'))).toBe(false)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('covers mid-approval READ_ONLY_SANDBOX transition and best-effort hub receipt failure catch', async () => {
    const root1 = workspace()
    let mode: 'workspace-write' | 'read-only' = 'workspace-write'
    const ctx1 = new Context()
    let captured1: { execute(args: unknown, exec: unknown): Promise<{ decision: string; note: string }> } | undefined
    provideTypedService(ctx1, 'sandboxPolicy', { resolve: () => ({ mode }) })
    provideTypedService(ctx1, 'tools', {
      register: (def: { name: string; execute(args: unknown, exec: unknown): Promise<{ decision: string; note: string }> }) => {
        if (def.name === 'request_signoff') captured1 = def
        return () => {}
      },
    })
    provideTypedService(ctx1, 'approval', {
      request: async () => {
        mode = 'read-only'
        return 'allowed-once'
      },
    })
    registerSignoffTool(ctx1, { workspace: root1 })
    const roPost = await captured1!.execute(ARGS, {
      agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root1 } } },
      signal: new AbortController().signal,
    })
    expect(roPost.decision).toBe('unavailable')
    expect(roPost.note).toMatch(/read-only/iu)

    const root2 = workspace()
    seedInbox(root2, [openRequest({ requestId: 'req-notice-fail', line: 'Margin line', deliverableSlug: 'alpha-deal' })])
    const hubDuty = await import('../../../packages/company-pack/src/host/company-node/hub-duty.ts')
    const noticeSpy = vi.spyOn(hubDuty, 'postHubNoticeDurably').mockRejectedValueOnce(new Error('outbox down'))
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    try {
      const ctx2 = new Context()
      let captured2: { execute(args: unknown, exec: unknown): Promise<{ decision: string; note: string }> } | undefined
      provideTypedService(ctx2, 'tools', {
        register: (def: { name: string; execute(args: unknown, exec: unknown): Promise<{ decision: string; note: string }> }) => {
          if (def.name === 'request_signoff') captured2 = def
          return () => {}
        },
      })
      provideTypedService(ctx2, 'approval', { request: async () => 'allowed-once' })
      registerSignoffTool(ctx2, {
        workspace: root2,
        hubCollaboration: { self: 'cfo', hubUrl: 'http://127.0.0.1:9', hubToken: 'tok' },
      })
      const res2 = await captured2!.execute(
        { line: 'Margin line', summary: '[deliverable: alpha-deal] approve' },
        { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo', header: { cwd: root2 } } }, signal: new AbortController().signal },
      )
      expect(res2.decision).toBe('allowed-once')
      expect(warnSpy).toHaveBeenCalled()
    } finally {
      noticeSpy.mockRestore()
      warnSpy.mockRestore()
    }
  })
})
