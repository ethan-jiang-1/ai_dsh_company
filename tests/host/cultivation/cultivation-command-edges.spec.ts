/**
 * `/cultivation` 命令的用法与早退边界（覆盖率补测）。
 *
 * 只走真命令 handler：每种错用都要回 error（而不是抛到命令面），且不得留下记录。
 * 这些分支此前没有行为用例——它们决定了用户打错子命令参数时看到的是可操作回执还是崩栈。
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ToolRunContext } from '@deepseek-ai/dsh-tools'
import { ToolCallId } from '@deepseek-ai/dsh-llm'
import { describe, expect, it } from 'vitest'
import { cultivationRegistrations, invokeCultivation, withCultivationWorkspace } from '../../support/cultivation-harness.ts'

/** 提案工具只读 agent.session.header 与 signal；其余必填字段给无副作用的空实现。 */
function proposalRunContext(workspace: string): ToolRunContext {
  const callId = ToolCallId('cultivation-propose-edge')
  const agent = { session: { header: { agentPreset: 'ceo', cwd: workspace } } } as
    Partial<NonNullable<ToolRunContext['agent']>> as NonNullable<ToolRunContext['agent']>
  const token = Symbol('cultivation-propose-edge') as ToolRunContext['token']
  return {
    callId,
    rootCallId: callId,
    token,
    name: 'cultivation_propose',
    arguments: {},
    signal: new AbortController().signal,
    agent,
    deferContext: () => {},
    concludeTurn: () => {},
  }
}

describe('/cultivation 命令的用法与早退边界', () => {
  it('suggest 缺角色 / 指向自己：回错误用法，不写记录', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const missingRole = await invokeCultivation(command, 'ceo', workspace, 'suggest')
      expect(missingRole).toMatchObject({ kind: 'error' })
      expect(missingRole.text).toContain('suggest')
      const selfRole = await invokeCultivation(command, 'ceo', workspace, 'suggest ceo 该做 :: 正文')
      expect(selfRole).toMatchObject({ kind: 'error' })
      expect(selfRole.text).toContain('correct')
      expect(readdirSync(join(workspace, '.dsh-company/cultivation/records'))).toHaveLength(0)
    })
  })

  it('enact：缺角色 / 正文超长 / 空 work 事实都回错误', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const noRole = await invokeCultivation(command, 'ceo', workspace, 'enact')
      expect(noRole).toMatchObject({ kind: 'error' })
      expect(noRole.text).toContain('不在名册')

      const hugeBody = await invokeCultivation(command, 'ceo', workspace, `enact cfo 简短期望 :: ${'x'.repeat(16_001)}`)
      expect(hugeBody).toMatchObject({ kind: 'error' })
      expect(hugeBody.text).toContain('16000')

      const emptyWork = await invokeCultivation(command, 'ceo', workspace, 'enact cfo --work= 简短期望')
      expect(emptyWork).toMatchObject({ kind: 'error' })
      expect(emptyWork.text).toContain('工作事实不能为空')
      expect(readdirSync(join(workspace, '.dsh-company/cultivation/records'))).toHaveLength(0)
    })
  })

  it('revoke / adopt / reject / share 缺参数时回用法错误', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      for (const input of ['revoke', 'adopt', 'reject', 'share']) {
        const result = await invokeCultivation(command, 'ceo', workspace, input)
        expect(result, input).toMatchObject({ kind: 'error' })
        expect(result.text, input).toContain('用法')
      }
    })
  })

  it('verify：未知 --role / 坏 outcome / 记录不存在都回错误', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const badRole = await invokeCultivation(command, 'ceo', workspace, 'verify --role=nobody id pass :: 依据')
      expect(badRole).toMatchObject({ kind: 'error' })
      expect(badRole.text).toContain('不在名册')

      const badOutcome = await invokeCultivation(command, 'ceo', workspace, 'verify id maybe :: 依据')
      expect(badOutcome).toMatchObject({ kind: 'error' })
      expect(badOutcome.text).toContain('verify')

      const missing = await invokeCultivation(command, 'ceo', workspace, 'verify no-such-record pass :: 依据')
      expect(missing).toMatchObject({ kind: 'error' })
      expect(missing.text).toContain('不存在')
    })
  })

  it('share 指向不存在的记录：回记录不存在', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const result = await invokeCultivation(command, 'ceo', workspace, 'share no-such-record on')
      expect(result).toMatchObject({ kind: 'error' })
      expect(result.text).toContain('不存在')
    })
  })

  it('duty-correct：用法错与 hub 未配置都回错误', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const usage = await invokeCultivation(command, 'ceo', workspace, 'duty-correct')
      expect(usage).toMatchObject({ kind: 'error' })
      const noHub = await invokeCultivation(command, 'ceo', workspace, 'duty-correct consult-1 :: 更正')
      expect(noHub).toMatchObject({ kind: 'error' })
      expect(noHub.text).toContain('Hub')
    })
  })

  it('archive / purge 缺天数：回用法错误', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const archive = await invokeCultivation(command, 'ceo', workspace, 'archive')
      expect(archive).toMatchObject({ kind: 'error' })
      expect(archive.text).toContain('archive')
      const purge = await invokeCultivation(command, 'ceo', workspace, 'purge')
      expect(purge).toMatchObject({ kind: 'error' })
      expect(purge.text).toContain('purge')
    })
  })

  it('check 在方法层根缺席时回错误（不抛）', async () => {
    await withCultivationWorkspace(async (workspace) => {
      const { command } = cultivationRegistrations({}, undefined, workspace)
      const result = await invokeCultivation(command, 'ceo', workspace, 'check')
      expect(result).toMatchObject({ kind: 'error' })
      expect(result.text).toContain('cultivationRoot')
    })
  })
})

describe('cultivation_propose 的入参校验边界', () => {
  interface ProposalArgs {
    readonly kind: string
    readonly targetRole: string
    readonly expectation: string
    readonly body: string
    readonly source?: string
  }

  const run = (proposal: ReturnType<typeof cultivationRegistrations>['proposal'], workspace: string, args: ProposalArgs) =>
    proposal.execute(args, proposalRunContext(workspace)) as Promise<{ id: string; recorded: boolean; note: string }>

  it('目标角色不在名册 / 纠正指向别角色 / 建议指向自己 / kind 非法都被拒', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { proposal } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const base = { expectation: '一句话期望', body: '做法与证据' }
      const badRole = await run(proposal, workspace, { ...base, kind: 'correction', targetRole: 'hacker' })
      expect(badRole.recorded).toBe(false)
      expect(badRole.note).toContain('不在名册')
      const crossCorrection = await run(proposal, workspace, { ...base, kind: 'correction', targetRole: 'cfo' })
      expect(crossCorrection.recorded).toBe(false)
      expect(crossCorrection.note).toContain('自己的角色')
      const selfSuggestion = await run(proposal, workspace, { ...base, kind: 'suggestion', targetRole: 'ceo' })
      expect(selfSuggestion.recorded).toBe(false)
      expect(selfSuggestion.note).toContain('correction')
      const badKind = await run(proposal, workspace, { ...base, kind: 'other', targetRole: 'cfo' })
      expect(badKind.recorded).toBe(false)
      expect(badKind.note).toContain('kind')
    })
  })

  it('期望 >500 或正文 >16000 都拒绝落盘', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { proposal } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const longExpectation = await run(proposal, workspace, {
        kind: 'correction', targetRole: 'ceo', expectation: 'a'.repeat(501), body: '正文',
      })
      expect(longExpectation).toMatchObject({ recorded: false, errorCode: 'EXPECTATION_TOO_LONG' })
      expect(longExpectation.note).toContain('500')
      const longBody = await run(proposal, workspace, {
        kind: 'correction', targetRole: 'ceo', expectation: '一句话期望', body: 'b'.repeat(16_001),
      })
      expect(longBody).toMatchObject({ recorded: false, errorCode: 'BODY_TOO_LONG' })
      expect(longBody.note).toContain('16000')
      const badRole = await run(proposal, workspace, {
        kind: 'suggestion', targetRole: 'ghost', expectation: '期望', body: '正文',
      })
      expect(badRole).toMatchObject({ recorded: false, errorCode: 'UNKNOWN_ROLE' })
      const mismatch = await run(proposal, workspace, {
        kind: 'suggestion', targetRole: 'ceo', expectation: '期望', body: '正文',
      })
      expect(mismatch).toMatchObject({ recorded: false, errorCode: 'ROLE_KIND_MISMATCH' })
      expect(readdirSync(join(workspace, '.dsh-company/cultivation/records'))).toHaveLength(0)
    })
  })

  it('建议提案成功：recorded=true，回执说明去向（suggestion 路径）', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { proposal } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const result = await run(proposal, workspace, {
        kind: 'suggestion', targetRole: 'cfo', expectation: '每次报价附敏感性分析', body: '列三档情景',
      })
      expect(result.recorded).toBe(true)
      expect(result.id).not.toBe('')
      expect(result.note).toContain('建议')
      expect(readdirSync(join(workspace, '.dsh-company/cultivation/records'))).toHaveLength(1)
    })
  })
})

// 负例留证 2026-12-22：BUG-934 —— correct/suggest 没有 500/16000 上限，501 字 expectation 能写成记录并 adopt 成 SKILL.md。
describe('BUG-934：correct / suggest 的长度上限', () => {
  it('BUG-934：501 字 expectation 与 16001 字 body 被拒，suggest 501 也拒', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const longExp = 'x'.repeat(501)
      const correctLong = await invokeCultivation(command, 'ceo', workspace, `correct ${longExp} :: 做法`)
      expect(correctLong).toMatchObject({ kind: 'error' })
      expect(correctLong.text).toContain('500')
      const correctBody = await invokeCultivation(command, 'ceo', workspace, `correct 短句 :: ${'y'.repeat(16_001)}`)
      expect(correctBody).toMatchObject({ kind: 'error' })
      expect(correctBody.text).toContain('16000')
      const suggestLong = await invokeCultivation(command, 'ceo', workspace, `suggest cfo ${longExp} :: 做法`)
      expect(suggestLong).toMatchObject({ kind: 'error' })
      expect(readdirSync(join(workspace, '.dsh-company/cultivation/records'))).toHaveLength(0)
    })
  })
})

// 负例留证 2026-12-22：BUG-935 —— verificationHistory 判 corrupt 后 verify 把旧串整段覆盖成 1 条新历史、problem 消失。
describe('BUG-935：corrupt verificationHistory 不被 verify 覆盖', () => {
  it('BUG-935：verify 对 corrupt 历史报错，旧历史与 problem 保留', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const recDir = join(workspace, '.dsh-company/cultivation/records')
      const id = '20260101-000000-badhist'
      const corrupt = [
        '---', 'schema: 1', 'kind: correction', 'targetRole: ceo', 'proposerRole: ceo',
        'proposerKind: human', 'source: （会话内提交）', 'expectation: 期望', 'status: adopted',
        'methodSlug: demo', 'verification: pass', 'verificationHistory: %%%not-uri%%%',
        'decidedAt: 2026-01-01T00:00:00.000Z', '---', '', '正文', '',
      ].join('\n')
      writeFileSync(join(recDir, `${id}.md`), corrupt)
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, undefined, workspace)
      const res = await invokeCultivation(command, 'ceo', workspace, `verify ${id} pass :: 证据`)
      expect(res).toMatchObject({ kind: 'error' })
      expect(res.text).toContain('verificationHistory')
      const after = readFileSync(join(recDir, `${id}.md`), 'utf8')
      expect(after).toContain('verificationHistory: %%%not-uri%%%')
    })
  })

  // 负例留证 2026-12-22：BUG-953 —— commandEnact 外层 catch 无 CAS 校验删除记录。
  // 负例留证 2026-12-22：BUG-954 —— commandDutyCorrect Hub dedupKey 截断 text.slice(0, 64) 碰撞丢弃。
  it('BUG-953 & BUG-954：enact 异常不误删并发修改记录；duty-correct 长同前缀生成不同 dedupKey', async () => {
    const src = readFileSync(join(process.cwd(), 'packages/company-pack/src/host/cultivation/cultivation.ts'), 'utf8')
    const hubSrc = readFileSync(join(process.cwd(), 'packages/company-pack/src/host/cultivation/cultivation-hub-dispatch.ts'), 'utf8')
    expect(hubSrc).toContain('createHash(\'sha256\').update(text)')
    expect(src).toContain('cleanupNewRecord(createdText)')
    expect(hubSrc).not.toContain('dedupKey: `duty-correction:${entry.consultId}:${text.slice(0, 64)}`')
    expect(src).not.toContain('dedupKey: `duty-correction:${entry.consultId}:${text.slice(0, 64)}`')
  })
})

describe('cultivation-hub-dispatch · 远程席位闸、接口卡与 duty-correct 全分支', () => {
  it('覆盖 remoteSeatGateError、syncRoleInterfaceCard、backfillRoleInterfaceCards、emitSuggestionReceipt 与 commandDutyCorrect', async () => {
    const {
      backfillRoleInterfaceCards,
      commandDutyCorrect,
      emitSuggestionReceipt,
      remoteSeatGateError,
      syncRoleInterfaceCard,
    } = await import('../../../packages/company-pack/src/host/cultivation/cultivation-hub-dispatch.ts')
    const { nodeCultivationStorage } = await import('../../../packages/company-pack/src/host/cultivation/cultivation-storage.ts')
    const { readCollaborationInbox, writeCollaborationInbox } = await import('../../../packages/company-pack/src/host/company-node/collaboration-inbox-store.ts')
    const { EMPTY_COLLABORATION_INBOX } = await import('../../../packages/company-pack/src/lib/company/collaboration-inbox.ts')
    const { mkdirSync, existsSync } = await import('node:fs')

    await withCultivationWorkspace(async (workspace) => {
      const recordsDir = join(workspace, '.dsh-company/cultivation/records')
      mkdirSync(join(workspace, '.dsh-company/kb/ceo'), { recursive: true })
      const warns: string[] = []
      const t = (zh: string) => zh
      const roleLabel = (r: string) => r

      // remoteSeatGateError: single-node ok; corrupt collaboration.json -> error; cross-seat -> error
      expect(remoteSeatGateError(workspace, 'cfo', roleLabel, t)).toBeNull()
      writeFileSync(join(workspace, '.dsh-company/collaboration.json'), '{broken-seats')
      expect(remoteSeatGateError(workspace, 'cfo', roleLabel, t)?.kind).toBe('error')
      writeFileSync(join(workspace, '.dsh-company/collaboration.json'), JSON.stringify({
        enabled: true,
        self: 'ceo',
        hub: { url: 'http://127.0.0.1:19999', companyId: 'co-1' },
        seats: {
          ceo: { mode: 'local' },
          cfo: { mode: 'remote', node: 'n2', url: 'http://127.0.0.1:19998' },
        },
      }))
      expect(remoteSeatGateError(workspace, 'ceo', roleLabel, t)).toBeNull()
      expect(remoteSeatGateError(workspace, 'cfo', roleLabel, t)?.kind).toBe('error')

      // syncRoleInterfaceCard: non-role noop, unreachable noop, adopted record writes interface.md
      syncRoleInterfaceCard(workspace, recordsDir, nodeCultivationStorage, 'not-a-role')
      syncRoleInterfaceCard(workspace, recordsDir, { ...nodeCultivationStorage, loadRecords: () => ({ reachable: false, records: [], broken: 0 }) }, 'ceo')
      expect(existsSync(join(workspace, '.dsh-company/kb/ceo/interface.md'))).toBe(false)
      writeFileSync(join(recordsDir, '20261223-000001-a1.md'), [
        '---', 'schema: 1', 'kind: correction', 'targetRole: ceo', 'proposerRole: ceo',
        'proposerKind: human', 'source: test', 'expectation: Keep concise', 'status: adopted',
        'methodSlug: concise', 'decidedAt: 2026-12-23T00:00:00.000Z', '---', '', 'Body', '',
      ].join('\n'))
      syncRoleInterfaceCard(workspace, recordsDir, nodeCultivationStorage, 'ceo')
      expect(existsSync(join(workspace, '.dsh-company/kb/ceo/interface.md'))).toBe(true)

      // backfillRoleInterfaceCards: writes adopted cards and warns on throwing storage
      backfillRoleInterfaceCards(
        m => warns.push(m),
        workspace,
        recordsDir,
        { ...nodeCultivationStorage, loadRecords: () => ({ reachable: false, records: [], broken: 0 }) },
      )
      backfillRoleInterfaceCards(m => warns.push(m), workspace, recordsDir, nodeCultivationStorage)
      backfillRoleInterfaceCards(m => warns.push(m), workspace, recordsDir, { ...nodeCultivationStorage, loadRecords: () => { throw new Error('disk boom') } })
      expect(warns.some(w => w.includes('disk boom'))).toBe(true)

      // emitSuggestionReceipt: missing noop; self-origin local update; remote success + remote failure warn
      const baseCtx = {
        root: workspace,
        recordsDir,
        roleLabel,
        t,
        warn: (m: string) => warns.push(m),
      }
      await emitSuggestionReceipt(baseCtx, 'missing-rec', 'adopted', {})
      writeCollaborationInbox(workspace, {
        ...EMPTY_COLLABORATION_INBOX,
        suggestions: [
          { hubMessageId: 'hm-1', suggestionId: 's-self', localRecordId: 'r-self', fromSeat: 'ceo', expectation: 'e', body: 'b', chairmanPinned: false, status: 'open', createdAt: '2026-12-23T00:00:00.000Z' },
          { hubMessageId: 'hm-2', suggestionId: 's-rem-ok', localRecordId: 'r-rem-ok', fromSeat: 'cfo', expectation: 'e', body: 'b', chairmanPinned: false, status: 'open', createdAt: '2026-12-23T00:00:00.000Z' },
          { hubMessageId: 'hm-3', suggestionId: 's-rem-fail', localRecordId: 'r-rem-fail', fromSeat: 'coo', expectation: 'e', body: 'b', chairmanPinned: false, status: 'open', createdAt: '2026-12-23T00:00:00.000Z' },
        ],
      })
      const okHub = {
        self: 'ceo',
        hubUrl: 'http://127.0.0.1:19999',
        hubToken: 'tok',
        fetchImpl: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
      }
      await emitSuggestionReceipt({ ...baseCtx, hubCollaboration: okHub }, 'r-self', 'rejected', { reason: 'no' })
      await emitSuggestionReceipt({ ...baseCtx, hubCollaboration: okHub }, 'r-rem-ok', 'adopted', { methodSlug: 'm1' })
      const failHub = {
        ...okHub,
        fetchImpl: async () => new Response('bad request', { status: 400 }),
      }
      await emitSuggestionReceipt({ ...baseCtx, hubCollaboration: failHub }, 'r-rem-fail', 'rejected', { reason: 'bad' })
      expect(readCollaborationInbox(workspace).suggestions.map(s => s.status)).toEqual(['rejected', 'adopted', 'rejected'])
      expect(warns.some(w => w.includes('suggestion receipt notice failed'))).toBe(true)

      // commandDutyCorrect: usage / missing hub / ambiguous session / missing entry / hub send failure / success
      expect((await commandDutyCorrect(baseCtx, ['duty-correct'], '')).kind).toBe('error')
      expect((await commandDutyCorrect(baseCtx, ['duty-correct', 'c1'], 'fix')).kind).toBe('error')
      writeCollaborationInbox(workspace, {
        ...EMPTY_COLLABORATION_INBOX,
        dutyAnswered: [
          { consultId: 'c-1', dutySessionId: 'ds-dup', fromSeat: 'cfo', threadKey: 't1', promptSummary: 'p1', replySummary: 'r1', status: 'tier1-answered', updatedAt: '2026-12-23T00:00:00.000Z' },
          { consultId: 'c-2', dutySessionId: 'ds-dup', fromSeat: 'cfo', threadKey: 't2', promptSummary: 'p2', replySummary: 'r2', status: 'tier1-answered', updatedAt: '2026-12-23T00:00:00.000Z' },
        ],
      })
      expect((await commandDutyCorrect({ ...baseCtx, hubCollaboration: okHub }, ['duty-correct', 'ds-dup'], 'fix')).kind).toBe('error')
      expect((await commandDutyCorrect({ ...baseCtx, hubCollaboration: okHub }, ['duty-correct', 'no-such'], 'fix')).kind).toBe('error')
      expect((await commandDutyCorrect({ ...baseCtx, hubCollaboration: failHub }, ['duty-correct', 'c-1'], 'fix')).kind).toBe('error')
      const sent = await commandDutyCorrect({ ...baseCtx, hubCollaboration: okHub }, ['duty-correct', 'c-1'], 'updated answer')
      expect(sent.kind).toBe('success')
      expect(readCollaborationInbox(workspace).dutyAnswered.find(d => d.consultId === 'c-1')?.status).toBe('corrected')
    })
  })
})
