// 负例留证 2026-12-20：BUG-780 —— 同 slug 多条开放签字请求只按 slug 命中第一条，requestId 预填未参与匹配。
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { registerSignoffTool } from '../../../packages/company-pack/src/host/commands/signoff-tool.ts'
import { readCollaborationInbox, writeCollaborationInbox } from '../../../packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { EMPTY_COLLABORATION_INBOX } from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'
import { blockCompanyWrites, unblockCompanyWrites } from '../../../packages/company-pack/src/host/run-bundle/write-gate.ts'
import * as companyRootModule from '../../../packages/company-pack/src/host/run-bundle/company-root.ts'

const roots: string[] = []
afterEach(() => {
  while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true })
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

function harness() {
  const root = mkdtempSync(join(tmpdir(), 'dsh-signoff-file-'))
  roots.push(root)
  const workspace = join(root, 'company-workspace')
  mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
  const registered: unknown[] = []
  const ctx = new Context()
  Object.assign(ctx, {
    tools: { register: (definition: unknown) => { registered.push(definition); return () => {} } },
    approval: { request: async () => 'allowed-once' },
  })
  registerSignoffTool(ctx, { workspace })
  const signoff = registered.find(isCapturedSignoff)
  if (signoff === undefined) throw new Error('request_signoff not registered')
  return { workspace, signoff }
}

function agentCtx(preset: string): unknown {
  return {
    get: (name: string) => name === 'agentPresets' ? { composedPreset: () => preset } : undefined,
  }
}

describe('request_signoff → signoffs/<role>.md', () => {
  it('Given CFO 根会话签批 allowed-once，Then 写 signoffs/cfo.md 且含决定与摘要', async () => {
    const { workspace, signoff } = harness()
    const result = await signoff.execute(
      { line: '毛利线双签', summary: '报价低于底线' },
      {
        agent: { ctx: agentCtx('cfo') },
        cwd: workspace,
        signal: new AbortController().signal,
        callId: 'call-1',
      },
    )
    expect(result.decision).toBe('allowed-once')
    const file = join(workspace, '.dsh-company', 'signoffs', 'cfo.md')
    expect(existsSync(file)).toBe(true)
    const text = readFileSync(file, 'utf8')
    expect(text).toContain('# Signoff record · cfo')
    expect(text).toContain('- decision: allowed-once')
    expect(text).toContain('- line: 毛利线双签')
    expect(text).toContain('- summary: 报价低于底线')
  })

  it('Given 非公司角色会话，Then 不写 signoffs 文件', async () => {
    const { workspace, signoff } = harness()
    await signoff.execute(
      { line: 'X', summary: 'Y' },
      {
        agent: { ctx: agentCtx('worker') },
        cwd: workspace,
        signal: new AbortController().signal,
      },
    )
    expect(existsSync(join(workspace, '.dsh-company', 'signoffs', 'worker.md'))).toBe(false)
  })

  it('2B-3: 两个动议分别写 deliverables/<slug>/signoffs/cfo.md 不覆盖，duty-* 会话不落盘，并回发 signoff-receipt', async () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-signoff-multi-'))
    roots.push(root)
    const workspace = join(root, 'company-workspace')
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    writeCollaborationInbox(workspace, {
      ...EMPTY_COLLABORATION_INBOX,
      signoffRequests: [{
        hubMessageId: 'msg-1',
        requestId: 'req-alpha',
        fromSeat: 'ceo',
        line: 'Margin line',
        summary: 'Approve alpha',
        deliverableSlug: 'alpha-deal',
        status: 'open',
        createdAt: '2026-12-19T00:00:00.000Z',
      }],
    })
    const notices: string[] = []
    const registered: unknown[] = []
    const ctx = new Context()
    Object.assign(ctx, {
      tools: { register: (definition: unknown) => { registered.push(definition); return () => {} } },
      approval: { request: async () => 'allowed-once' },
    })
    registerSignoffTool(ctx, {
      workspace,
      hubCollaboration: {
        self: 'cfo',
        hubUrl: 'http://hub.local',
        hubToken: 'tok',
        fetchImpl: async (_url, init) => {
          notices.push(init.body ?? '')
          return new Response(JSON.stringify({ ok: true, message: { id: 'n-1' } }), { status: 200 })
        },
      },
    })
    const signoff = registered.find(isCapturedSignoff)
    if (signoff === undefined) throw new Error('request_signoff not registered')

    await signoff.execute(
      { line: 'Margin line', summary: '[deliverable: alpha-deal] Approve alpha' },
      { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo' } }, signal: new AbortController().signal },
    )
    await signoff.execute(
      { line: 'Margin line', summary: 'Approve beta' },
      {
        agent: {
          ctx: agentCtx('cfo'),
          session: {
            id: 'root-cfo',
            readEvents: async () => [{ type: 'user/message', data: { content: [{ type: 'text', text: '[deliverable: beta-deal] review this' }] } }],
          },
        },
        signal: new AbortController().signal,
      },
    )
    await signoff.execute(
      { line: 'Margin line', summary: '[deliverable: duty-ignored] skip' },
      { agent: { ctx: agentCtx('cfo'), session: { id: 'duty-cfo-1' } }, signal: new AbortController().signal },
    )

    expect(existsSync(join(workspace, '.dsh-company/deliverables/alpha-deal/signoffs/cfo.md'))).toBe(true)
    expect(existsSync(join(workspace, '.dsh-company/deliverables/beta-deal/signoffs/cfo.md'))).toBe(true)
    expect(existsSync(join(workspace, '.dsh-company/deliverables/duty-ignored/signoffs/cfo.md'))).toBe(false)
    expect(readCollaborationInbox(workspace).signoffRequests[0]?.status).toBe('decided')
    expect(notices.some(raw => raw.includes('signoff-receipt') && raw.includes('alpha-deal'))).toBe(true)
  })

  it('2B-3 regression (P5): unrelated local signoff and conflicting slug do NOT hijack open signoff request', async () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-signoff-hijack-'))
    roots.push(root)
    const workspace = join(root, 'company-workspace')
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    writeCollaborationInbox(workspace, {
      ...EMPTY_COLLABORATION_INBOX,
      signoffRequests: [{
        hubMessageId: 'msg-alpha',
        requestId: 'req-alpha',
        fromSeat: 'ceo',
        line: 'Margin line',
        summary: 'Approve alpha',
        deliverableSlug: 'alpha-deal',
        status: 'open',
        createdAt: '2026-12-19T00:00:00.000Z',
      }],
    })
    const notices: string[] = []
    const registered: unknown[] = []
    const ctx = new Context()
    Object.assign(ctx, {
      tools: { register: (definition: unknown) => { registered.push(definition); return () => {} } },
      approval: { request: async () => 'allowed-once' },
    })
    registerSignoffTool(ctx, {
      workspace,
      hubCollaboration: {
        self: 'cfo',
        hubUrl: 'http://hub.local',
        hubToken: 'tok',
        fetchImpl: async (_url, init) => {
          notices.push(init.body ?? '')
          return new Response(JSON.stringify({ ok: true, message: { id: 'n-1' } }), { status: 200 })
        },
      },
    })
    const signoff = registered.find(isCapturedSignoff)
    if (signoff === undefined) throw new Error('request_signoff not registered')

    await signoff.execute(
      { line: 'Budget line', summary: 'Local office expense' },
      { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo' } }, signal: new AbortController().signal },
    )
    await signoff.execute(
      { line: 'Margin line', summary: 'Approve beta terms' },
      {
        agent: {
          ctx: agentCtx('cfo'),
          session: {
            id: 'root-cfo',
            readEvents: async () => [{ type: 'user/message', data: { content: [{ type: 'text', text: '[deliverable: beta-deal] review' }] } }],
          },
        },
        signal: new AbortController().signal,
      },
    )

    expect(existsSync(join(workspace, '.dsh-company/signoffs/cfo.md'))).toBe(true)
    expect(existsSync(join(workspace, '.dsh-company/deliverables/beta-deal/signoffs/cfo.md'))).toBe(true)
    expect(existsSync(join(workspace, '.dsh-company/deliverables/alpha-deal/signoffs/cfo.md'))).toBe(false)
    expect(readCollaborationInbox(workspace).signoffRequests[0]?.status).toBe('open')
    expect(notices).toEqual([])
  })
})


describe('request_signoff branch coverage (2B-3)', () => {
  it('readEvents fallback shapes: throwing log, non-user events and plain text payload', async () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-signoff-read-events-'))
    roots.push(root)
    const workspace = join(root, 'company-workspace')
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    const registered: unknown[] = []
    const ctx = new Context()
    Object.assign(ctx, {
      tools: { register: (definition: unknown) => { registered.push(definition); return () => {} } },
      approval: { request: async () => 'allowed-once' },
    })
    registerSignoffTool(ctx, { workspace })
    const signoff = registered.find(isCapturedSignoff)
    if (signoff === undefined) throw new Error('request_signoff not registered')

    await signoff.execute(
      { line: 'Margin line', summary: 'readEvents throws' },
      {
        agent: {
          ctx: agentCtx('cfo'),
          session: { id: 'root-cfo', readEvents: async () => { throw new Error('log unavailable') } },
        },
        signal: new AbortController().signal,
      },
    )
    expect(existsSync(join(workspace, '.dsh-company/signoffs/cfo.md'))).toBe(true)

    await signoff.execute(
      { line: 'Margin line', summary: 'plain text slug' },
      {
        agent: {
          ctx: agentCtx('cfo'),
          session: {
            id: 'root-cfo',
            readEvents: async () => [
              { type: 'assistant/message', data: { content: [{ type: 'text', text: 'ignored' }] } },
              { type: 'user/message', data: { text: '[deliverable: plain-text-deal] go ahead' } },
              { type: 'user/message', data: { content: [{ type: 'image' }] } },
            ],
          },
        },
        signal: new AbortController().signal,
      },
    )
    expect(existsSync(join(workspace, '.dsh-company/deliverables/plain-text-deal/signoffs/cfo.md'))).toBe(true)
  })

  it('no workspace options: root undefined skips writing; write failure is reported in note', async () => {
    const registered: unknown[] = []
    const ctx = new Context()
    Object.assign(ctx, {
      tools: { register: (definition: unknown) => { registered.push(definition); return () => {} } },
      approval: { request: async () => 'allowed-once' },
    })
    registerSignoffTool(ctx)
    const signoff = registered.find(isCapturedSignoff)
    if (signoff === undefined) throw new Error('request_signoff not registered')
    const noRoot = await signoff.execute(
      { line: 'Margin', summary: 'no workspace' },
      { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo' } }, signal: new AbortController().signal },
    )
    expect(noRoot.decision).toBe('allowed-once')

    const { workspace, signoff: withWorkspace } = harness()
    blockCompanyWrites('blocked for test', 'blocked for test')
    try {
      const failed = await withWorkspace.execute(
        { line: 'Margin', summary: 'write failure' },
        { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo' } }, signal: new AbortController().signal },
      )
      expect(failed.decision).toBe('unavailable')
      expect(failed.note).toContain('blocked for test')
    } finally {
      unblockCompanyWrites()
    }
    expect(existsSync(join(workspace, '.dsh-company/signoffs/cfo.md'))).toBe(false)
  })

  it('matches by line without slug and posts receipt through default fetch (no fetchImpl)', async () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-signoff-no-fetch-'))
    roots.push(root)
    const workspace = join(root, 'company-workspace')
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    writeCollaborationInbox(workspace, {
      ...EMPTY_COLLABORATION_INBOX,
      signoffRequests: [{
        hubMessageId: 'm-line',
        requestId: 'req-line',
        fromSeat: 'ceo',
        line: 'Margin receipt line',
        summary: 'Approve without slug',
        status: 'open',
        createdAt: '2026-12-19T00:00:00.000Z',
      }],
    })
    const seen: string[] = []
    const fetchStub = vi.fn(async (_url: string, init?: { readonly body?: string }) => {
      seen.push(init?.body ?? '')
      return new Response(JSON.stringify({ ok: true, message: { id: 'n-1' } }), { status: 200 })
    })
    vi.stubGlobal('fetch', fetchStub)
    try {
      const registered: unknown[] = []
      const ctx = new Context()
      Object.assign(ctx, {
        tools: { register: (definition: unknown) => { registered.push(definition); return () => {} } },
        approval: { request: async () => 'allowed-once' },
      })
      registerSignoffTool(ctx, {
        workspace,
        hubCollaboration: { self: 'cfo', hubUrl: 'http://hub.local', hubToken: 'tok' },
      })
      const signoff = registered.find(isCapturedSignoff)
      if (signoff === undefined) throw new Error('request_signoff not registered')
      await signoff.execute(
        { line: 'Margin receipt line', summary: 'Approve without slug' },
        { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo' } }, signal: new AbortController().signal },
      )
      expect(fetchStub).toHaveBeenCalledOnce()
      expect(seen[0]).toContain('signoff-receipt')
      expect(seen[0]).not.toContain('deliverableSlug')
      expect(readCollaborationInbox(workspace).signoffRequests[0]?.status).toBe('decided')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})


describe('request_signoff remaining branch coverage', () => {
  it('no agent context returns unavailable; undefined preset ctx yields empty role', async () => {
    const { signoff } = harness()
    const noAgent = await signoff.execute(
      { line: 'Margin', summary: 'no agent' },
      { signal: new AbortController().signal },
    )
    expect(noAgent.decision).toBe('unavailable')

    const noCtx = await signoff.execute(
      { line: 'Margin', summary: 'no ctx' },
      { agent: { session: { id: 'root-cfo' } }, signal: new AbortController().signal },
    )
    expect(noCtx.decision).toBe('allowed-once')
  })

  it('non-Error write failure falls back to String(error)', async () => {
    const { workspace, signoff } = harness()
    const spy = vi.spyOn(companyRootModule, 'writeCompanyAtomic').mockImplementation(() => {
      throw 'string failure'
    })
    try {
      const result = await signoff.execute(
        { line: 'Margin', summary: 'non error' },
        { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo' } }, signal: new AbortController().signal },
      )
      expect(result.decision).toBe('unavailable')
      expect(result.note).toContain('string failure')
    } finally {
      spy.mockRestore()
    }
    expect(existsSync(join(workspace, '.dsh-company/signoffs/cfo.md'))).toBe(false)
  })
})


describe('request_signoff matched-without-hub branch', () => {
  it('marks a line-matched request decided locally when no hubCollaboration is configured', async () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-signoff-no-hub-'))
    roots.push(root)
    const workspace = join(root, 'company-workspace')
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    writeCollaborationInbox(workspace, {
      ...EMPTY_COLLABORATION_INBOX,
      signoffRequests: [{
        hubMessageId: 'm-no-hub',
        requestId: 'req-no-hub',
        fromSeat: 'ceo',
        line: 'Margin no hub line',
        summary: 'Approve no hub',
        status: 'open',
        createdAt: '2026-12-19T00:00:00.000Z',
      }],
    })
    const registered: unknown[] = []
    const ctx = new Context()
    Object.assign(ctx, {
      tools: { register: (definition: unknown) => { registered.push(definition); return () => {} } },
      approval: { request: async () => 'allowed-once' },
    })
    registerSignoffTool(ctx, { workspace })
    const signoff = registered.find(isCapturedSignoff)
    if (signoff === undefined) throw new Error('request_signoff not registered')
    await signoff.execute(
      { line: 'Margin no hub line', summary: 'Approve no hub' },
      { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo' } }, signal: new AbortController().signal },
    )
    expect(readCollaborationInbox(workspace).signoffRequests[0]?.status).toBe('decided')
  })
  it('BUG-780: requestId in prefill 选中同 slug 的第二条请求，不误标第一条', async () => {
    const workspace = mkdtempSync(join(tmpdir(), 'dsh-signoff-request-id-'))
    roots.push(workspace)
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    writeCollaborationInbox(workspace, {
      ...EMPTY_COLLABORATION_INBOX,
      signoffRequests: [
        { hubMessageId: 'msg-1', requestId: 'req-1', fromSeat: 'ceo', line: 'Margin line', summary: 'Approve A', deliverableSlug: 'alpha-deal', status: 'open', createdAt: '2026-12-19T00:00:00.000Z' },
        { hubMessageId: 'msg-2', requestId: 'req-2', fromSeat: 'ceo', line: 'Margin line', summary: 'Approve B', deliverableSlug: 'alpha-deal', status: 'open', createdAt: '2026-12-19T00:00:01.000Z' },
      ],
    })
    const notices: string[] = []
    const registered: unknown[] = []
    const ctx = new Context()
    Object.assign(ctx, {
      tools: { register: (definition: unknown) => { registered.push(definition); return () => {} } },
      approval: { request: async () => 'allowed-once' },
    })
    registerSignoffTool(ctx, {
      workspace,
      hubCollaboration: {
        self: 'cfo', hubUrl: 'http://hub.local', hubToken: 'tok',
        fetchImpl: async (_url, init) => { notices.push(init.body ?? ''); return new Response(JSON.stringify({ ok: true, message: { id: 'n-1' } }), { status: 200 }) },
      },
    })
    const signoff = registered.find(isCapturedSignoff)
    if (signoff === undefined) throw new Error('request_signoff not registered')
    await signoff.execute(
      { line: 'Margin line', summary: '[deliverable: alpha-deal] Approve B', detail: 'B' },
      {
        agent: {
          ctx: agentCtx('cfo'),
          session: {
            id: 'root-cfo',
            readEvents: async () => [{ type: 'user/message', data: { content: [{ type: 'text', text: '[signoff-request: req-2] [deliverable: alpha-deal] Margin line: Approve B' }] } }],
          },
        },
        signal: new AbortController().signal, callId: 'c-1',
      },
    )
    const after = readCollaborationInbox(workspace)
    expect(after.signoffRequests.map(item => item.status)).toEqual(['open', 'decided'])
    expect(notices.some(raw => raw.includes('signoff-receipt') && raw.includes('req-2') && !raw.includes('req-1'))).toBe(true)
  })

  it('BUG-780: 同 slug/line 多条且无 requestId 时明确报 request-unmatched，不再假成功', async () => {
    const workspace = mkdtempSync(join(tmpdir(), 'dsh-signoff-ambiguous-'))
    roots.push(workspace)
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    writeCollaborationInbox(workspace, {
      ...EMPTY_COLLABORATION_INBOX,
      signoffRequests: [
        { hubMessageId: 'msg-1', requestId: 'req-1', fromSeat: 'ceo', line: 'Margin line', summary: 'Approve A', deliverableSlug: 'alpha-deal', status: 'open', createdAt: '2026-12-19T00:00:00.000Z' },
        { hubMessageId: 'msg-2', requestId: 'req-2', fromSeat: 'ceo', line: 'Margin line', summary: 'Approve B', deliverableSlug: 'alpha-deal', status: 'open', createdAt: '2026-12-19T00:00:01.000Z' },
      ],
    })
    const notices: string[] = []
    const registered: unknown[] = []
    const ctx = new Context()
    Object.assign(ctx, {
      tools: { register: (definition: unknown) => { registered.push(definition); return () => {} } },
      approval: { request: async () => 'allowed-once' },
    })
    registerSignoffTool(ctx, {
      workspace,
      hubCollaboration: {
        self: 'cfo', hubUrl: 'http://hub.local', hubToken: 'tok',
        fetchImpl: async (_url, init) => { notices.push(init.body ?? ''); return new Response(JSON.stringify({ ok: true, message: { id: 'n-1' } }), { status: 200 }) },
      },
    })
    const signoff = registered.find(isCapturedSignoff)
    if (signoff === undefined) throw new Error('request_signoff not registered')
    const result = await signoff.execute(
      { line: 'Margin line', summary: '[deliverable: alpha-deal] Approve B', detail: 'B' },
      { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo' } }, signal: new AbortController().signal, callId: 'c-1' },
    )
    expect(result.decision).toBe('request-unmatched')
    expect(result.note).toContain('无法唯一匹配')
    expect(readCollaborationInbox(workspace).signoffRequests.map(item => item.status)).toEqual(['open', 'open'])
    expect(notices).toHaveLength(0)
  })

  // 负例留证 2026-12-20：BUG-817 —— `request_signoff` 忽略 `session.header.cwd` 与写闸、允许子代理覆写人类签核、
  //   在 `matchOpenSignoffRequest` 之前弹窗审批、且回扫 8 轮旧消息（红）。
  it('BUG-817：遵循 session.header.cwd、拒绝子代理与过期请求前置拦截、仅扫最新一轮且 cancelled 不覆写 allowed-once', async () => {
    const { writeFileSync } = await import('node:fs')
    const root = mkdtempSync(join(tmpdir(), 'dsh-signoff-817-'))
    roots.push(root)
    const primary = join(root, 'primary')
    const secondary = join(root, 'secondary')
    const v99 = join(root, 'v99')
    mkdirSync(join(primary, '.dsh-company/kb'), { recursive: true })
    mkdirSync(join(secondary, '.dsh-company/kb'), { recursive: true })
    mkdirSync(join(v99, '.dsh-company'), { recursive: true })
    writeFileSync(join(v99, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))

    let prompts = 0
    let decision: string = 'allowed-once'
    const registered: unknown[] = []
    const ctx = new Context()
    Object.assign(ctx, {
      tools: { register: (definition: unknown) => { registered.push(definition); return () => {} } },
      approval: { request: async () => { prompts += 1; return decision } },
    })
    registerSignoffTool(ctx, { workspace: primary })
    const signoff = registered.find(isCapturedSignoff)!

    // 1) 副工作区签核仅落盘副工作区
    await signoff.execute(
      { line: 'Margin', summary: 'secondary ok' },
      { agent: { ctx: agentCtx('cfo'), session: { id: 's-sec', header: { cwd: secondary } } }, signal: new AbortController().signal },
    )
    expect(existsSync(join(secondary, '.dsh-company/signoffs/cfo.md'))).toBe(true)
    expect(existsSync(join(primary, '.dsh-company/signoffs/cfo.md'))).toBe(false)

    // 2) v99 目标工作区拒绝写入且不弹窗
    const beforeV99 = prompts
    const v99Res = await signoff.execute(
      { line: 'Margin', summary: 'blocked' },
      { agent: { ctx: agentCtx('cfo'), session: { id: 's-v99', header: { cwd: v99 } } }, signal: new AbortController().signal },
    )
    expect(v99Res.decision).toBe('unavailable')
    expect(prompts).toBe(beforeV99)

    // 3) 子代理（parentSession 存在）拒绝调用且不覆写已有 allowed-once
    const beforeSub = prompts
    const subRes = await signoff.execute(
      { line: 'Margin', summary: 'subagent attempt' },
      { agent: { ctx: agentCtx('cfo'), session: { id: 's-sub', header: { cwd: secondary, parentSession: 'root-ceo', origin: 'subagent' } } }, signal: new AbortController().signal },
    )
    expect(subRes.decision).toBe('unavailable')
    expect(prompts).toBe(beforeSub)
    expect(readFileSync(join(secondary, '.dsh-company/signoffs/cfo.md'), 'utf8')).toContain('allowed-once')

    // 4) cancelled 不得覆写已有 allowed-once
    decision = 'cancelled'
    await signoff.execute(
      { line: 'Margin', summary: 'cancelled later' },
      { agent: { ctx: agentCtx('cfo'), session: { id: 's-sec', header: { cwd: secondary } } }, signal: new AbortController().signal },
    )
    expect(readFileSync(join(secondary, '.dsh-company/signoffs/cfo.md'), 'utf8')).toContain('allowed-once')

    // 5) 仅扫最新一轮：Turn 1 的 [signoff-request: req-old] 不得干扰 Turn 2；显式过期 requestId 在弹窗前失败
    decision = 'allowed-once'
    const beforeStale = prompts
    const staleRes = await signoff.execute(
      { line: 'Margin', summary: 'old' },
      {
        agent: {
          ctx: agentCtx('cfo'),
          session: {
            id: 's-sec',
            header: { cwd: secondary },
            readEvents: async () => [{ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '[signoff-request: req-stale] old' }] } }],
          },
        },
        signal: new AbortController().signal,
      },
    )
    expect(staleRes.decision).toBe('request-unmatched')
    expect(prompts).toBe(beforeStale)

    const turn2Res = await signoff.execute(
      { line: 'Margin', summary: 'local turn 2' },
      {
        agent: {
          ctx: agentCtx('cfo'),
          session: {
            id: 's-sec',
            header: { cwd: secondary },
            readEvents: async () => [
              { type: 'user/message', data: { content: [{ type: 'text', text: '[signoff-request: req-old-turn1]' }] } },
              { type: 'user/message', data: { content: [{ type: 'text', text: 'unrelated local approval' }] } },
            ],
          },
        },
        signal: new AbortController().signal,
      },
    )
    expect(turn2Res.decision).toBe('allowed-once')

    // 6) 框架注入的 <system-reminder> user/message 不得遮蔽本轮真实人类提问里的 [deliverable: ...] / [signoff-request: ...]
    writeCollaborationInbox(secondary, {
      ...EMPTY_COLLABORATION_INBOX,
      signoffRequests: [
        { hubMessageId: 'm1', requestId: 'req-a', fromSeat: 'ceo', line: 'Margin line', summary: 'A', deliverableSlug: 'alpha-deal', status: 'open', createdAt: '2026-12-20T00:00:00.000Z' },
        { hubMessageId: 'm2', requestId: 'req-b', fromSeat: 'ceo', line: 'Margin line', summary: 'B', deliverableSlug: 'beta-deal', status: 'open', createdAt: '2026-12-20T00:00:00.000Z' },
      ],
    })
    const reminderRes = await signoff.execute(
      { line: 'Margin line', summary: 'Approve deal terms' },
      {
        agent: {
          ctx: agentCtx('cfo'),
          session: {
            id: 's-sec',
            header: { cwd: secondary },
            readEvents: async () => [
              { type: 'user/message', data: { content: [{ type: 'text', text: 'SIGNOFF-E2E [deliverable: beta-deal] review and sign.' }], source: { kind: 'user' } } },
              { type: 'user/message', data: { content: [{ type: 'text', text: '<system-reminder>Current cwd</system-reminder>' }] } },
              { type: 'user/message', data: { content: [{ type: 'text', text: '<system-reminder>Available skills</system-reminder>' }] } },
            ],
          },
        },
        signal: new AbortController().signal,
      },
    )
    expect(reminderRes.decision).toBe('allowed-once')
    expect(existsSync(join(secondary, '.dsh-company/deliverables/beta-deal/signoffs/cfo.md'))).toBe(true)
  })
})


// 负例留证 2026-12-21：BUG-843 —— DSH side/fork 根会话被误判子代理；模型参数覆盖权威用户轮；失锁仍弹审批；被拒早退不闭环。
describe('BUG-843：side 会话合法签核、用户轮优先、写锁与回执闭环', () => {
  it('BUG-843：origin=side + parentSession 可签核，真正的 subagent 仍被拒', async () => {
    const { workspace, signoff } = harness()
    const side = await signoff.execute(
      { line: 'Margin', summary: 'side signoff' },
      { agent: { ctx: agentCtx('cfo'), session: { id: 'side-843', header: { origin: 'side', parentSession: 'root-843', delegationDepth: 0, cwd: workspace } } }, signal: new AbortController().signal },
    )
    expect(side.decision).toBe('allowed-once')
    const sub = await signoff.execute(
      { line: 'Margin', summary: 'subagent signoff' },
      { agent: { ctx: agentCtx('cfo'), session: { id: 'sub-843', header: { origin: 'subagent', parentSession: 'root-843', delegationDepth: 1, cwd: workspace } } }, signal: new AbortController().signal },
    )
    expect(sub.decision).toBe('unavailable')
  })

  it('BUG-843：用户轮 [signoff-request: req-A]/[deliverable: deal-alpha] 优先于模型 args 的 req-B/deal-beta', async () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-signoff-843-'))
    roots.push(root)
    const workspace = join(root, 'company-workspace')
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    writeCollaborationInbox(workspace, {
      ...EMPTY_COLLABORATION_INBOX,
      signoffRequests: [
        { hubMessageId: 'm-a', requestId: 'req-A', fromSeat: 'ceo', line: 'Margin', summary: 'Approve A', deliverableSlug: 'deal-alpha', status: 'open', createdAt: '2026-12-21T00:00:00.000Z' },
        { hubMessageId: 'm-b', requestId: 'req-B', fromSeat: 'ceo', line: 'Margin', summary: 'Approve B', deliverableSlug: 'deal-beta', status: 'open', createdAt: '2026-12-21T00:00:00.000Z' },
      ],
    })
    const registered: unknown[] = []
    const ctx = new Context()
    Object.assign(ctx, { tools: { register: (definition: unknown) => { registered.push(definition); return () => {} } }, approval: { request: async () => 'allowed-once' } })
    registerSignoffTool(ctx, { workspace })
    const signoff = registered.find(isCapturedSignoff)!
    await signoff.execute(
      { line: 'Margin', summary: '[signoff-request: req-B] [deliverable: deal-beta]', detail: 'compare deliverables/deal-beta/final.md' },
      { agent: { ctx: agentCtx('cfo'), session: { id: 'root-cfo-843', header: { cwd: workspace }, readEvents: async () => [{ type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '[signoff-request: req-A] [deliverable: deal-alpha] review' }] } }] } }, signal: new AbortController().signal },
    )
    const inbox = readCollaborationInbox(workspace)
    expect(inbox.signoffRequests.find(item => item.requestId === 'req-A')?.status).toBe('decided')
    expect(inbox.signoffRequests.find(item => item.requestId === 'req-B')?.status).toBe('open')
    expect(existsSync(join(workspace, '.dsh-company/deliverables/deal-alpha/signoffs/cfo.md'))).toBe(true)
  })

  it('BUG-843：全局 write-gate 失锁在审批前返回 unavailable；既有 allowed-once 被拒仍关闭请求并回执', async () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-signoff-843b-'))
    roots.push(root)
    const workspace = join(root, 'company-workspace')
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    writeCollaborationInbox(workspace, {
      ...EMPTY_COLLABORATION_INBOX,
      signoffRequests: [{ hubMessageId: 'm-r', requestId: 'req-r', fromSeat: 'ceo', line: 'Margin', summary: 'Approve', status: 'open', createdAt: '2026-12-21T00:00:00.000Z' }],
    })
    const owner = Symbol('signoff-843-owner')
    blockCompanyWrites('lease lost 843', 'lease lost 843', owner)
    let approvalCalls = 0
    const registered: unknown[] = []
    const ctx = new Context()
    Object.assign(ctx, { tools: { register: (definition: unknown) => { registered.push(definition); return () => {} } }, approval: { request: async () => { approvalCalls += 1; return 'rejected' } } })
    registerSignoffTool(ctx, { workspace, hubCollaboration: { self: 'cfo', hubUrl: 'http://hub.local', hubToken: 'tok', fetchImpl: async () => new Response(JSON.stringify({ ok: true, message: { id: 'n-843' } }), { status: 200 }) } })
    const signoff = registered.find(isCapturedSignoff)!
    try {
      const blocked = await signoff.execute({ line: 'Margin', summary: 'blocked' }, { agent: { ctx: agentCtx('cfo'), session: { id: 'root-843b', header: { cwd: workspace } } }, signal: new AbortController().signal })
      expect(blocked.decision).toBe('unavailable')
      expect(approvalCalls).toBe(0)
    } finally { unblockCompanyWrites(owner) }
    mkdirSync(join(workspace, '.dsh-company/signoffs'), { recursive: true })
    writeFileSync(join(workspace, '.dsh-company/signoffs/cfo.md'), '# Signoff record · cfo\n\n- decision: allowed-once\n- line: Margin\n- summary: earlier\n')
    const rejected = await signoff.execute({ line: 'Margin', summary: 'Approve' }, { agent: { ctx: agentCtx('cfo'), session: { id: 'root-843b', header: { cwd: workspace } } }, signal: new AbortController().signal })
    expect(rejected.decision).toBe('rejected')
    expect(approvalCalls).toBe(1)
    expect(readCollaborationInbox(workspace).signoffRequests[0]?.status).toBe('decided')
  })

  it('W3-S1：提供 deliverableSlug 且产物存在时写入 artifactSha256；无 slug 或未落稿时不阻断且逐字节保持旧格式', async () => {
    const { createHash } = await import('node:crypto')
    const { workspace, signoff } = harness()

    // 1. 无 deliverableSlug：不输出 artifactSha256
    await signoff.execute(
      { line: '毛利线', summary: '无产物先签' },
      { agent: { ctx: agentCtx('cfo') }, cwd: workspace, signal: new AbortController().signal },
    )
    const flatText = readFileSync(join(workspace, '.dsh-company/signoffs/cfo.md'), 'utf8')
    expect(flatText).not.toContain('- artifactSha256:')

    // 2. 有 deliverableSlug 但产物尚未落盘：不阻断签批且不输出 artifactSha256
    const preRes = await signoff.execute(
      { line: '毛利线', summary: '[deliverable: pending-deal] 预签' },
      { agent: { ctx: agentCtx('cfo') }, cwd: workspace, signal: new AbortController().signal },
    )
    expect(preRes.decision).toBe('allowed-once')
    const pendingText = readFileSync(join(workspace, '.dsh-company/deliverables/pending-deal/signoffs/cfo.md'), 'utf8')
    expect(pendingText).not.toContain('- artifactSha256:')

    // 3. 有 deliverableSlug 且 final.md 存在：输出精确 sha256
    const finalContent = '# Deal Final v1\nMargin 24%\n'
    mkdirSync(join(workspace, '.dsh-company/deliverables/priced-deal'), { recursive: true })
    writeFileSync(join(workspace, '.dsh-company/deliverables/priced-deal/final.md'), finalContent, 'utf8')
    const pricedRes = await signoff.execute(
      { line: '毛利线', summary: '[deliverable: priced-deal] 终稿双签' },
      { agent: { ctx: agentCtx('cfo') }, cwd: workspace, signal: new AbortController().signal },
    )
    expect(pricedRes.decision).toBe('allowed-once')
    const pricedText = readFileSync(join(workspace, '.dsh-company/deliverables/priced-deal/signoffs/cfo.md'), 'utf8')
    const expectedSha = createHash('sha256').update(finalContent, 'utf8').digest('hex')
    expect(pricedText).toContain(`- artifactSha256: ${expectedSha}`)
  })
})
