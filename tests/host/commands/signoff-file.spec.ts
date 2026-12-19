import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { registerSignoffTool } from '../../../packages/company-pack/src/host/commands/signoff-tool.ts'
import { readCollaborationInbox, writeCollaborationInbox } from '../../../packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { EMPTY_COLLABORATION_INBOX } from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'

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
