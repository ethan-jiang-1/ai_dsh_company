// 负例留证 2026-12-19：若撤掉宿主席位闸（targetRole !== self 拦截）或撤掉 /cultivation share 刷新
// kb/<role>/interface.md，下列用例即红。
// 负例留证 2026-12-20：BUG-792 —— 已 adopted 记录没有启动回填时，registerCultivation 后仍无 interface.md。
// 负例留证 2026-12-20：BUG-779 —— duty-correct 按 dutySessionId 只命中第一条同会话代答记录。
/**
 * 证明什么：多节点模式下宿主席位闸拦截跨席 enact/adopt/reject/revoke/verify/share，
 * 单机模式行为不变，且本人 adopt/enact/revoke/share 原子刷新 `kb/<role>/interface.md`（仅计数与已勾选标题）。
 * 不证明什么：Hub 同步与浏览器席位墙展示（见 `checks/lanes/preset.entry.ts` 与 `tests/client/ux/company-hq.spec.ts`）。
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { registerCultivation } from '../../../packages/company-pack/src/host/cultivation/cultivation.ts'
import { parseRoleInterfaceCard } from '../../../packages/company-pack/src/lib/company/role-interface-card.ts'
import { nodeCultivationStorage } from '../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts'
import { readCollaborationInbox, updateCollaborationInbox } from '../../../packages/company-pack/src/host/company-node/collaboration-inbox-store.ts'
import { decodeHubNoticePayload, upsertDutyAnsweredEntry, upsertIncomingSuggestion } from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'
import * as collabCopy from '../../../packages/company-pack/src/host/company-node/collaboration-copy.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'
import type { CompanyHubFetch } from '../../../packages/company-pack/src/host/company-node/provider.ts'

const roots: string[] = []
afterEach(() => {
  while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true })
})

interface CommandDef {
  readonly name: string
  handler(input: { readonly rawInput: string; readonly agent: unknown }): Promise<{ readonly kind: string; readonly text: string }>
}

function makeRunner(cmd: CommandDef, workspace: string) {
  return (role: string, rawInput: string) => cmd.handler({
    rawInput,
    agent: {
      ctx: { get: (name: string) => name === 'agentPresets' ? { composedPreset: () => role } : undefined },
      session: { header: { cwd: workspace, agentPreset: role } },
    },
  })
}

function setup(options: { readonly multiNode?: boolean; readonly self?: string } = {}) {
  const base = mkdtempSync(join(tmpdir(), 'dsh-cultivation-interface-'))
  roots.push(base)
  const workspace = join(base, 'ws')
  const methodsRoot = join(base, 'methods')
  mkdirSync(join(workspace, '.dsh-company', 'kb'), { recursive: true })
  mkdirSync(methodsRoot, { recursive: true })
  if (options.multiNode === true) {
    const self = options.self ?? 'ceo'
    writeFileSync(join(workspace, '.dsh-company', 'collaboration.json'), JSON.stringify({
      enabled: true,
      self,
      seats: {
        ...(self === 'ceo' ? { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } } : { ceo: { mode: 'remote', node: 'ceo-1', url: 'http://127.0.0.1:4100' } }),
      },
    }))
  }
  const commands = new Map<string, CommandDef>()
  const ctx = new Context()
  Object.assign(ctx, {
    tools: { register: () => () => {} },
    commands: { register: (def: CommandDef) => { commands.set(def.name, def); return () => {} } },
  })
  registerCultivation(ctx, { cultivationRoot: methodsRoot }, workspace, false)
  const cmd = commands.get('cultivation')
  if (cmd === undefined) throw new Error('cultivation command not registered')
  return { workspace, methodsRoot, run: makeRunner(cmd, workspace) }
}

describe('2B-1 host seat gate + /cultivation share + interface.md', () => {
  it('blocks cross-seat enact/adopt/reject/verify/revoke/share when collaboration is multi-node', async () => {
    const { workspace, run } = setup({ multiNode: true, self: 'ceo' })
    const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
    const cfoRecId = nodeCultivationStorage.writeRecord(recordsDir, {
      kind: 'suggestion',
      targetRole: 'cfo',
      proposerRole: 'ceo',
      proposerKind: 'human',
      source: 'test',
      expectation: 'Check cash runway',
      body: 'Detail',
    })
    expect((await run('ceo', 'enact cfo Force rule :: body')).kind).toBe('error')
    expect((await run('ceo', `adopt ${cfoRecId}`)).kind).toBe('error')
    expect((await run('ceo', `reject ${cfoRecId} :: nope`)).kind).toBe('error')
    expect((await run('ceo', `share ${cfoRecId} on`)).kind).toBe('error')
    expect((await run('ceo', 'revoke --role=cfo some-method')).kind).toBe('error')
    expect((await run('ceo', `verify --role=cfo ${cfoRecId} pass :: ok`)).kind).toBe('error')
    expect(existsSync(join(workspace, '.dsh-company', 'kb', 'cfo', 'interface.md'))).toBe(false)
  })

  it('keeps single-host enact on another role working unchanged', async () => {
    const { run } = setup({ multiNode: false })
    const res = await run('ceo', 'enact cfo Always include sensitivity :: body')
    expect(res.kind).toBe('success')
  })

  it('updates kb/<self>/interface.md on enact, share on/off, and revoke without leaking unchecked titles', async () => {
    const { workspace, run } = setup({ multiNode: true, self: 'cfo' })
    const first = await run('cfo', 'enact cfo --slug=rule-one State margin floor :: SECRET-BODY-1')
    const second = await run('cfo', 'enact cfo --slug=rule-two SECRET-UNCHECKED :: SECRET-BODY-2')
    expect(first.kind).toBe('success')
    expect(second.kind).toBe('success')

    const interfaceFile = join(workspace, '.dsh-company', 'kb', 'cfo', 'interface.md')
    expect(existsSync(interfaceFile)).toBe(true)
    const initial = parseRoleInterfaceCard(readFileSync(interfaceFile, 'utf8'))
    expect(initial).toEqual({ role: 'cfo', adoptedRules: 2, publicTitles: [] })

    const id1 = /rule\s+([^\s(（]+)/i.exec(first.text)?.[1] ?? /规矩\s+([^\s(（]+)/.exec(first.text)?.[1]
    expect(id1).toBeTruthy()
    const shareOn = await run('cfo', `share ${id1!} on`)
    expect(shareOn.kind).toBe('success')
    const afterOn = parseRoleInterfaceCard(readFileSync(interfaceFile, 'utf8'))
    expect(afterOn).toEqual({ role: 'cfo', adoptedRules: 2, publicTitles: ['State margin floor'] })
    expect(readFileSync(interfaceFile, 'utf8')).not.toContain('SECRET-UNCHECKED')
    expect(readFileSync(interfaceFile, 'utf8')).not.toContain('SECRET-BODY-1')

    const shareOff = await run('cfo', `share ${id1!} off`)
    expect(shareOff.kind).toBe('success')
    expect(parseRoleInterfaceCard(readFileSync(interfaceFile, 'utf8'))).toEqual({ role: 'cfo', adoptedRules: 2, publicTitles: [] })

    const revoke = await run('cfo', 'revoke rule-two')
    expect(revoke.kind).toBe('success')
    expect(parseRoleInterfaceCard(readFileSync(interfaceFile, 'utf8'))).toEqual({ role: 'cfo', adoptedRules: 1, publicTitles: [] })
  })

  it('fails closed when collaboration.json is malformed', async () => {
    const { workspace, run } = setup({ multiNode: false })
    writeFileSync(join(workspace, '.dsh-company', 'collaboration.json'), '{not-valid-json')
    const res = await run('ceo', 'enact ceo Should be refused :: body')
    expect(res.kind).toBe('error')
    expect(res.text).toMatch(/collaboration\.json/)
  })

  it('forwards cross-node suggest, posts adopt/reject receipts, and sends duty-correct notices', async () => {
    const posted: Array<{ readonly to: string; readonly threadKey: string; readonly body: string }> = []
    const fetchImpl: CompanyHubFetch = async (_url, init) => {
      const parsed = JSON.parse(init.body ?? '{}') as { readonly to: string; readonly threadKey: string; readonly body: string }
      posted.push(parsed)
      return new Response(JSON.stringify({
        ok: true,
        message: {
          id: `notice-${String(posted.length)}`,
          seq: posted.length,
          fromSeat: 'ceo',
          toSeat: parsed.to,
          threadKey: parsed.threadKey,
          kind: 'notice',
          state: 'sent',
          body: parsed.body,
          createdAt: 1,
          updatedAt: 1,
        },
      }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    const base = mkdtempSync(join(tmpdir(), 'dsh-cultivation-hub-'))
    roots.push(base)
    const workspace = join(base, 'ws')
    const methodsRoot = join(base, 'methods')
    mkdirSync(join(workspace, '.dsh-company', 'kb'), { recursive: true })
    mkdirSync(methodsRoot, { recursive: true })
    writeFileSync(join(workspace, '.dsh-company', 'collaboration.json'), JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } },
      hub: { url: 'http://127.0.0.1:4100', companyId: 'co' },
    }))
    const commands = new Map<string, CommandDef>()
    const ctx = new Context()
    Object.assign(ctx, {
      tools: { register: () => () => {} },
      commands: { register: (def: CommandDef) => { commands.set(def.name, def); return () => {} } },
    })
    registerCultivation(ctx, {
      cultivationRoot: methodsRoot,
      hubCollaboration: { self: 'ceo', hubUrl: 'http://127.0.0.1:4100', hubToken: 't', fetchImpl },
    }, workspace, false)
    const cmd = commands.get('cultivation')!
    const run = makeRunner(cmd, workspace)

    const sug = await run('ceo', 'suggest cfo Check runway :: Include 12m plan')
    expect(sug.kind).toBe('success')
    expect(posted).toHaveLength(1)
    expect(posted[0]?.to).toBe('cfo')
    expect(decodeHubNoticePayload(posted[0]!.body)).toMatchObject({
      kind: 'suggestion',
      expectation: 'Check runway',
      chairmanPinned: true,
    })
    expect(readCollaborationInbox(workspace).outboundSuggestions).toHaveLength(1)

    const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
    const incomingId = nodeCultivationStorage.writeRecord(recordsDir, {
      kind: 'suggestion',
      targetRole: 'ceo',
      proposerRole: 'cfo',
      proposerKind: 'human',
      source: 'hub-notice:n1',
      expectation: 'Add sensitivity table',
      body: 'Body',
    })
    updateCollaborationInbox(workspace, cur => upsertIncomingSuggestion(cur, {
      hubMessageId: 'n1',
      suggestionId: 'sug-in-1',
      fromSeat: 'cfo',
      expectation: 'Add sensitivity table',
      body: 'Body',
      chairmanPinned: false,
      localRecordId: incomingId,
      status: 'open',
      createdAt: '2026-12-19T00:00:00.000Z',
    }))
    const rej = await run('ceo', `reject ${incomingId} :: Not needed`)
    expect(rej.kind).toBe('success')
    expect(decodeHubNoticePayload(posted[1]!.body)).toMatchObject({
      kind: 'suggestion-receipt',
      suggestionId: 'sug-in-1',
      outcome: 'rejected',
    })

    updateCollaborationInbox(workspace, cur => upsertDutyAnsweredEntry(cur, {
      consultId: 'consult-1',
      dutySessionId: 'duty-abc-g1',
      fromSeat: 'cfo',
      threadKey: 'cfo-s1',
      promptSummary: 'Margin?',
      replySummary: '25%',
      status: 'tier1-answered',
      updatedAt: '2026-12-19T00:00:00.000Z',
    }))
    const corr = await run('ceo', 'duty-correct duty-abc-g1 :: Floor was updated')
    expect(corr.kind).toBe('success')
    expect(decodeHubNoticePayload(posted[2]!.body)).toEqual({
      kind: 'duty-correction',
      consultId: 'consult-1',
      dutySessionId: 'duty-abc-g1',
      text: 'Floor was updated',
    })
    expect(readCollaborationInbox(workspace).dutyAnswered[0]?.status).toBe('corrected')
  })

  it('keeps every collaboration-copy .en receipt free of CJK characters', () => {
    const pairs = [
      collabCopy.seatTableCorruptPair(),
      collabCopy.remoteSeatGatePair('CFO', 'cfo', 'CEO', 'ceo'),
      collabCopy.shareUsagePair(),
      collabCopy.shareOwnerOnlyPair('CFO', 'cfo'),
      collabCopy.shareNotEligiblePair('r1'),
      collabCopy.shareCasConflictPair('r1'),
      collabCopy.shareUpdatedPair('r1', true),
      collabCopy.shareUpdatedPair('r1', false),
      collabCopy.dutyCorrectUsagePair(),
      collabCopy.dutyCorrectMissingPair('duty-1'),
      collabCopy.dutyCorrectHubMissingPair(),
      collabCopy.dutyCorrectSentPair('duty-1', 'CFO', 'cfo'),
      collabCopy.dutyCorrectFailedPair('boom'),
      collabCopy.suggestForwardedSuffixPair('CFO', 'cfo'),
      collabCopy.suggestForwardFailedSuffixPair('boom'),
      collabCopy.auditSeatGatePair('CFO', 'cfo'),
      collabCopy.auditSeatTableCorruptPair(),
      collabCopy.requestSignoffUsagePair(),
      collabCopy.requestSignoffInvalidSlugPair('bad'),
      collabCopy.requestSignoffSelfPair(),
      collabCopy.requestSignoffHubMissingPair(),
      collabCopy.requestSignoffSentPair('CFO', 'cfo', 'margin', 'motion-a'),
      collabCopy.requestSignoffFailedPair('boom'),
      collabCopy.pulseUsagePair(),
      collabCopy.pulseSingleHostPair(),
      collabCopy.pulseUpdatedPair(true),
      collabCopy.pulseUpdatedPair(false),
      collabCopy.pulseSyncWarnPair('boom'),
      collabCopy.pulseTableCorruptPair(),
    ]
    for (const pair of pairs) assertEnglishUiClean(pair.en, 'collaboration-copy.en')
  })
  it('BUG-792: 启动时为已有的 adopted 记录回填 interface.md', async () => {
    const base = mkdtempSync(join(tmpdir(), 'dsh-cultivation-interface-backfill-'))
    roots.push(base)
    const workspace = join(base, 'ws')
    const methodsRoot = join(base, 'methods')
    mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
    mkdirSync(methodsRoot, { recursive: true })
    const recordsDir = join(workspace, '.dsh-company', 'cultivation', 'records')
    const id = nodeCultivationStorage.writeRecord(recordsDir, {
      kind: 'correction', targetRole: 'cfo', proposerRole: 'cfo', proposerKind: 'human',
      source: 'legacy', expectation: 'Existing adopted rule', body: 'Body',
    })
    const text = nodeCultivationStorage.readRecord(recordsDir, id)?.text ?? ''
    expect(nodeCultivationStorage.updateRecord(recordsDir, id, {
      status: 'adopted', methodSlug: 'legacy-rule', decidedAt: '2026-01-01T00:00:00.000Z',
    }, text)).toBe(true)
    const ctx = new Context()
    Object.assign(ctx, { tools: { register: () => () => {} }, commands: { register: () => () => {} } })
    registerCultivation(ctx, { cultivationRoot: methodsRoot }, workspace, false)
    const file = join(workspace, '.dsh-company', 'kb', 'cfo', 'interface.md')
    expect(existsSync(file)).toBe(true)
    expect(parseRoleInterfaceCard(readFileSync(file, 'utf8'))).toEqual({
      role: 'cfo', adoptedRules: 1, publicTitles: [],
    })
  })

  it('BUG-779: duty-correct 用 consultId 命中同一 dutySessionId 的第二条记录', async () => {
    const base = mkdtempSync(join(tmpdir(), 'dsh-duty-correct-consult-'))
    roots.push(base)
    const workspace = join(base, 'ws')
    const methodsRoot = join(base, 'methods')
    mkdirSync(join(workspace, '.dsh-company', 'kb'), { recursive: true })
    mkdirSync(methodsRoot, { recursive: true })
    writeFileSync(join(workspace, '.dsh-company', 'collaboration.json'), JSON.stringify({
      enabled: true, self: 'cfo',
      seats: { ceo: { mode: 'remote', node: 'ceo-1', url: 'http://127.0.0.1:4100' } },
      hub: { url: 'http://127.0.0.1:4100', companyId: 'co' },
    }))
    const posted: string[] = []
    const commands = new Map<string, CommandDef>()
    const ctx = new Context()
    Object.assign(ctx, {
      tools: { register: () => () => {} },
      commands: { register: (def: CommandDef) => { commands.set(def.name, def); return () => {} } },
    })
    registerCultivation(ctx, {
      cultivationRoot: methodsRoot,
      hubCollaboration: {
        self: 'cfo', hubUrl: 'http://127.0.0.1:4100', hubToken: 't',
        fetchImpl: async (_url, init) => {
          posted.push(init.body ?? '')
          return new Response(JSON.stringify({ ok: true, message: { id: 'n' } }), { status: 200 })
        },
      },
    }, workspace, false)
    updateCollaborationInbox(workspace, cur => upsertDutyAnsweredEntry(cur, {
      consultId: 'consult-old', dutySessionId: 'duty-x-g1', fromSeat: 'ceo', threadKey: 'thread-old',
      promptSummary: 'OLD', replySummary: 'old', status: 'tier1-answered', updatedAt: 't',
    }))
    updateCollaborationInbox(workspace, cur => upsertDutyAnsweredEntry(cur, {
      consultId: 'consult-new', dutySessionId: 'duty-x-g1', fromSeat: 'cmo', threadKey: 'thread-new',
      promptSummary: 'NEW', replySummary: 'new', status: 'needs-owner', updatedAt: 't',
    }))
    const cmd = commands.get('cultivation')
    if (cmd === undefined) throw new Error('cultivation command not registered')
    const run = makeRunner(cmd, workspace)
    const res = await run('cfo', 'duty-correct consult-new :: correction for new')
    expect(res.kind).toBe('success')
    const sent = JSON.parse(posted[0] ?? '{}') as { readonly to?: string; readonly threadKey?: string; readonly body?: string; readonly parentId?: string }
    const payload = JSON.parse((sent.body ?? '').slice('dsh-notice:v1:'.length)) as { readonly dutySessionId?: string; readonly consultId?: string }
    expect(sent).toMatchObject({ to: 'cmo', threadKey: 'thread-new', parentId: 'consult-new' })
    expect(payload).toMatchObject({ dutySessionId: 'duty-x-g1', consultId: 'consult-new' })
  })

  // 负例留证 2026-12-23：BUG-1019 —— commandDutyCorrect 在 Hub 通知已发出后裸调 updateCollaborationInbox，坏收件箱下抛未捕获 Error。
  it('BUG-1019：损坏收件箱下 duty-correct 主副作用完成后不抛未捕获 Error，返回可读告警', async () => {
    const { workspace, methodsRoot } = setup({ multiNode: true, self: 'cfo' })
    const commands = new Map<string, CommandDef>()
    const ctx = new Context()
    Object.assign(ctx, {
      tools: { register: () => () => {} },
      commands: { register: (def: CommandDef) => { commands.set(def.name, def); return () => {} } },
    })
    registerCultivation(ctx, {
      cultivationRoot: methodsRoot,
      hubCollaboration: {
        self: 'cfo', hubUrl: 'http://127.0.0.1:4100', hubToken: 't',
        fetchImpl: async () => {
          // Simulate inbox corruption right as the Hub notice succeeds (before post-commit inbox update)
          writeFileSync(join(workspace, '.dsh-company', 'collaboration-inbox.json'), '{not-json')
          return new Response(JSON.stringify({ ok: true, message: { id: 'n' } }), { status: 200 })
        },
      },
    }, workspace, false)
    updateCollaborationInbox(workspace, cur => upsertDutyAnsweredEntry(cur, {
      consultId: 'consult-1019', dutySessionId: 'duty-x-g1', fromSeat: 'cmo', threadKey: 'thread-1019',
      promptSummary: 'Q', replySummary: 'A', status: 'needs-owner', updatedAt: 't',
    }))
    const cmd = commands.get('cultivation')
    if (cmd === undefined) throw new Error('cultivation command not registered')
    const run = makeRunner(cmd, workspace)
    const res = await run('cfo', 'duty-correct consult-1019 :: fix')
    expect(res.kind).toBe('success')
    expect(res.text).toContain('collaboration inbox')
  })

  it('Wave 3 UX-01 Path A: local adopt/reject/share --role=<target> works while remote seat gate fails closed', async () => {
    const local = setup({ multiNode: false })
    const s1 = await local.run('ceo', 'suggest cfo Check burn :: Detail')
    const id1 = /20\d{6}-[a-z0-9-]+/.exec(s1.text)?.[0]
    expect(id1).toBeDefined()
    const adoptLocal = await local.run('ceo', `adopt --role=cfo ${id1!}`)
    expect(adoptLocal.kind).toBe('success')
    const shareLocal = await local.run('ceo', `share --role=cfo ${id1!} on`)
    expect(shareLocal.kind).toBe('success')

    const s2 = await local.run('ceo', 'suggest cfo Second rule :: Detail')
    const id2 = /20\d{6}-[a-z0-9-]+/.exec(s2.text)?.[0]
    expect(id2).toBeDefined()
    const rejectLocal = await local.run('ceo', `reject --role=cfo ${id2!} :: Not now`)
    expect(rejectLocal.kind).toBe('success')

    const remote = setup({ multiNode: true, self: 'ceo' })
    const remoteRecords = join(remote.workspace, '.dsh-company', 'cultivation', 'records')
    const rid = nodeCultivationStorage.writeRecord(remoteRecords, {
      kind: 'suggestion',
      targetRole: 'cfo',
      proposerRole: 'ceo',
      proposerKind: 'human',
      source: 'test',
      expectation: 'Remote guarded',
      body: 'Body',
    })
    expect((await remote.run('ceo', `adopt --role=cfo ${rid}`)).kind).toBe('error')
    expect((await remote.run('ceo', `reject --role=cfo ${rid} :: Nope`)).kind).toBe('error')
    expect((await remote.run('ceo', `share --role=cfo ${rid} on`)).kind).toBe('error')
  })
})
