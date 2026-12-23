/** 培养背景引用（contexts）的 host 行为（R5-23 拆族；临时真实盘）。 */
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { encodeContextToken, parseContextPayload, pickSessionTurn, contextPayloadText } from '../../../packages/company-pack/src/lib/cultivation/cultivation-context.ts'
import { parseRecord, recordText, WORK_TEXT_LIMIT } from '../../../packages/company-pack/src/lib/cultivation/cultivation.ts'

import { cultivationRegistrations, invokeCultivation, withCultivationWorkspace } from '../../support/cultivation-harness.ts'

describe('可选参考背景（RFC：命令只带引用，host 读后写 contexts）', () => {
  const at = '2026-10-23T14:02:00.000Z'
  const events = [
    { type: 'turn/start', data: { turn: 1 }, time: at },
    { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '用户：收口前把未决项列一下……' }] }, time: at },
    { type: 'assistant/message', data: { turn: 1, step: 1, message: { content: [{ type: 'text', text: '分身：已收口，未决项 0……' }] } }, time: at },
  ]
  const query = (over: Record<string, unknown> = {}) => ({
    observeSession: async (sessionId: string) => ({
      header: { id: sessionId, agentPreset: 'cfo', origin: undefined, parentSession: undefined },
      events,
    }),
    readTitleSnapshots: async () => [{ status: 'fulfilled', value: { title: '收口检查' } }],
    ...over,
  })
  const tokenOf = (ref: Record<string, unknown>, mode: 'correct' | 'suggest' = 'correct'): string => {
    const encoded = encodeContextToken({ v: 1, mode, ...(mode === 'suggest' ? { targetRole: 'cfo' } : {}), items: [ref] })
    if (!encoded.ok) throw new Error(encoded.problem)
    return encoded.token
  }
  const recordsOf = (workspace: string) => {
    const dir = join(workspace, '.dsh-company', 'cultivation', 'records')
    if (!existsSync(dir)) return []
    return readdirSync(dir).filter(name => name.endsWith('.md')).map((name) => {
      const record = parseRecord(name.replace(/\.md$/, ''), readFileSync(join(dir, name), 'utf8'))
      if (record === null) throw new Error(`记录形状坏：${name}`)
      return record
    })
  }

  it('correct + 合法 ref：host 读一轮、正文可空、source 人话、contexts 落盘', async () => {
    await withCultivationWorkspace(async (workspace) => {
      const { command } = cultivationRegistrations({}, query())
      const result = await invokeCultivation(command, 'ceo', workspace,
        `correct --context=${tokenOf({ kind: 'session', ref: 'session-1', label: '收口检查', role: 'ceo' })} 收口前逐项列出未决项 ::`)
      expect(result).toMatchObject({ kind: 'success' })
      const record = recordsOf(workspace)[0]!
      expect(record.body).toBe('')
      expect(record.source).toBe('会话「收口检查」')
      expect(record.contexts?.[0]).toMatchObject({
        kind: 'session',
        ref: 'session-1',
        title: '收口检查',
        turn: 1,
        truncated: false,
      })
      expect(record.contexts?.[0]?.excerpt).toContain('用户：收口前把未决项列一下')
      expect(record.contexts?.[0]?.excerpt).toContain('分身：已收口')
      expect(result.text).toContain('背景「收口检查」')
    })
  })

  it('suggest + 合法 ref：targetRole/proposerRole 不变，背景随记录走', async () => {
    await withCultivationWorkspace(async (workspace) => {
      const { command } = cultivationRegistrations({}, query())
      const result = await invokeCultivation(command, 'ceo', workspace,
        `suggest cfo --context=${tokenOf({ kind: 'session', ref: 'session-1' }, 'suggest')} 结论先列假设 ::`)
      expect(result).toMatchObject({ kind: 'success' })
      const record = recordsOf(workspace)[0]!
      expect(record.targetRole).toBe('cfo')
      expect(record.proposerRole).toBe('ceo')
      expect(record.contexts?.[0]?.kind).toBe('session')
    })
  })

  it('无 flag + 空正文仍拒；记录零落盘（旧路径不变）', async () => {
    await withCultivationWorkspace(async (workspace) => {
      const { command } = cultivationRegistrations({}, query())
      const result = await invokeCultivation(command, 'ceo', workspace, 'correct 收口前逐项列出未决项 ::')
      expect(result).toMatchObject({ kind: 'error' })
      expect(result.text).toBe('正文不能为空（:: 之后写做法与证据；或至少写清这次工作）。')
      expect(recordsOf(workspace)).toHaveLength(0)
    })
  })

  it('--work= 落记录 work 字段；有 work 时空正文放行；空值/坏编码/超限拒', async () => {
    await withCultivationWorkspace(async (workspace) => {
      const { command } = cultivationRegistrations({}, query())
      const empty = await invokeCultivation(command, 'ceo', workspace, 'correct --work= 期望 ::')
      expect(empty).toMatchObject({ kind: 'error' })

      const bad = await invokeCultivation(command, 'ceo', workspace, 'correct --work=%zz 期望 ::')
      expect(bad).toMatchObject({ kind: 'error' })
      expect(bad.text).toContain('URI')

      const tooLong = await invokeCultivation(command, 'ceo', workspace,
        `correct --work=${encodeURIComponent('很'.repeat(WORK_TEXT_LIMIT + 1))} 期望 :: `)
      expect(tooLong).toMatchObject({ kind: 'error' })
      expect(tooLong.text).toContain('工作事实最多')

      const ok = await invokeCultivation(command, 'ceo', workspace,
        `correct --work=${encodeURIComponent('预算评审的结论没列关键假设')} 期望行为 :: `)
      expect(ok).toMatchObject({ kind: 'success' })
      const [record] = recordsOf(workspace)
      expect(record).toMatchObject({ work: '预算评审的结论没列关键假设', status: 'open' })
    })
  })

  it('坏 token / 读不到 / child parent 不符：error 且零落盘', async () => {
    await withCultivationWorkspace(async (workspace) => {
      const badToken = await invokeCultivation(cultivationRegistrations({}, query()).command, 'ceo', workspace,
        'correct --context=bad$token 期望 ::')
      expect(badToken).toMatchObject({ kind: 'error' })
      expect(badToken.text).toContain('base64url')

      const failed = await invokeCultivation(cultivationRegistrations({}, query({
        observeSession: async () => { throw new Error('disk gone') },
      })).command, 'ceo', workspace, `correct --context=${tokenOf({ kind: 'session', ref: 'session-1' })} 期望 ::`)
      expect(failed).toMatchObject({ kind: 'error' })
      expect(failed.text).toContain('这段背景读不到')

      const mismatch = await invokeCultivation(cultivationRegistrations({}, query({
        observeSession: async (sessionId: string) => ({
          header: { id: sessionId, agentPreset: 'cfo', origin: 'subagent', parentSession: 'other-parent' },
          events,
        }),
      })).command, 'ceo', workspace,
      `correct --context=${tokenOf({ kind: 'session', ref: 'child-1', parentSessionId: 'parent-1', mode: 'continuable' })} 期望 ::`)
      expect(mismatch).toMatchObject({ kind: 'error' })
      expect(mismatch.text).toContain('不是这个 parent')
      expect(recordsOf(workspace)).toHaveLength(0)
    })
  })

  it('成品 ref 只在成品目录里认；缺失给可读错误', async () => {
    await withCultivationWorkspace(async (workspace) => {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb', 'deliverables-index.json'), JSON.stringify({
        schema: 1,
        entries: [{
          slug: 'budget-review', result: 'accepted', kickoff: '2026-10-22',
          summary: '结论：先列假设，再给数字。', path: '.dsh-company/deliverables/budget-review/final.md',
        }],
      }))
      const { command } = cultivationRegistrations({}, query())
      const ok = await invokeCultivation(command, 'ceo', workspace,
        `suggest cfo --context=${tokenOf({ kind: 'deliverable', ref: '.dsh-company/deliverables/budget-review/final.md' }, 'suggest')} 结论先列假设 ::`)
      expect(ok).toMatchObject({ kind: 'success' })
      const record = recordsOf(workspace)[0]!
      expect(record.contexts?.[0]).toMatchObject({ kind: 'deliverable', title: 'budget-review', subtitle: 'accepted' })
      expect(record.source).toBe('成品「budget-review」（accepted）')

      const missing = await invokeCultivation(command, 'ceo', workspace,
        `suggest cfo --context=${tokenOf({ kind: 'deliverable', ref: '.dsh-company/deliverables/nope/final.md' }, 'suggest')} 期望 ::`)
      expect(missing).toMatchObject({ kind: 'error' })
      expect(missing.text).toContain('没有这个成品')
      expect(recordsOf(workspace)).toHaveLength(1)
    })
  })

  it('旧语法：--context（无 =）仍按期望句处理，不误判为背景', async () => {
    await withCultivationWorkspace(async (workspace) => {
      const { command } = cultivationRegistrations({}, query())
      const result = await invokeCultivation(command, 'ceo', workspace, 'correct --context is confusing :: 做法与证据。')
      expect(result).toMatchObject({ kind: 'success' })
      const record = recordsOf(workspace)[0]!
      expect(record.expectation).toBe('--context is confusing')
      expect(record.contexts).toEqual([])
    })
  })

  it('contexts 在 adopt / reject / verify 后存活', async () => {
    await withCultivationWorkspace(async (workspace, methods) => {
      const context = {
        kind: 'session' as const, ref: 'session-1', title: '收口检查', excerpt: '用户：……', turn: 1,
      }
      const write = (id: string): void => {
        writeFileSync(join(workspace, '.dsh-company', 'cultivation', 'records', `${id}.md`), recordText({
          kind: 'correction', targetRole: 'cfo', proposerRole: 'cfo', proposerKind: 'human',
          source: '会话「收口检查」', expectation: '收口前逐项列出未决项', body: '', contexts: [context],
        }))
      }
      write('20261023-140200-aaaa')
      write('20261023-140201-bbbb')
      write('20261023-140202-cccc')
      const { command } = cultivationRegistrations({ cultivationRoot: methods }, query())
      expect(await invokeCultivation(command, 'cfo', workspace, 'adopt 20261023-140200-aaaa')).toMatchObject({ kind: 'success' })
      expect(await invokeCultivation(command, 'cfo', workspace, 'reject 20261023-140201-bbbb :: 证据不足')).toMatchObject({ kind: 'success' })
      expect(await invokeCultivation(command, 'cfo', workspace, 'adopt 20261023-140202-cccc')).toMatchObject({ kind: 'success' })
      expect(await invokeCultivation(command, 'cfo', workspace, 'verify 20261023-140202-cccc pass :: 下一次同类检查按期列出了未决事项。')).toMatchObject({ kind: 'success' })
      for (const id of ['20261023-140200-aaaa', '20261023-140201-bbbb', '20261023-140202-cccc']) {
        const record = parseRecord(id, readFileSync(join(workspace, '.dsh-company', 'cultivation', 'records', `${id}.md`), 'utf8'))
        expect(record?.contexts).toEqual([context])
      }
    })
  })

  // 负例留证 2026-11-27：host/cultivation-context-read.ts 与 decodeContextToken 硬编码中文 ⇒ en 命令上下文读报错泄漏中文（BUG-405）；加 t/lang 后全英文即绿。BUG-405
  it('en 模式下坏 token / 无 sessionQuery / 读失败 / 子会话校验 / 缺成品均输出无中文英文错误（BUG-405）', async () => {
    const cjk = /[\u4e00-\u9fff]/
    await withCultivationWorkspace(async (workspace) => {
      const en = (_zh: string, enText: string) => enText

      const badToken = await invokeCultivation(
        cultivationRegistrations({}, query(), workspace, undefined, undefined, undefined, en).command,
        'ceo', workspace, 'correct --context=bad$token Expect ::',
      )
      expect(badToken.kind).toBe('error')
      expect(badToken.text).not.toMatch(cjk)

      const noQuery = await invokeCultivation(
        cultivationRegistrations({}, undefined, workspace, undefined, undefined, undefined, en).command,
        'ceo', workspace, `correct --context=${tokenOf({ kind: 'session', ref: 'session-1' })} Expect ::`,
      )
      expect(noQuery.kind).toBe('error')
      expect(noQuery.text).not.toMatch(cjk)

      const failed = await invokeCultivation(
        cultivationRegistrations({}, query({ observeSession: async () => { throw new Error('disk gone') } }), workspace, undefined, undefined, undefined, en).command,
        'ceo', workspace, `correct --context=${tokenOf({ kind: 'session', ref: 'session-1' })} Expect ::`,
      )
      expect(failed.kind).toBe('error')
      expect(failed.text).toContain('disk gone')
      expect(failed.text).not.toMatch(cjk)

      const mismatch = await invokeCultivation(
        cultivationRegistrations({}, query({
          observeSession: async (sessionId: string) => ({
            header: { id: sessionId, agentPreset: 'cfo', origin: 'subagent', parentSession: 'other-parent' },
            events,
          }),
        }), workspace, undefined, undefined, undefined, en).command,
        'ceo', workspace, `correct --context=${tokenOf({ kind: 'session', ref: 'child-1', parentSessionId: 'parent-1', mode: 'continuable' })} Expect ::`,
      )
      expect(mismatch.kind).toBe('error')
      expect(mismatch.text).not.toMatch(cjk)

      const notSubagent = await invokeCultivation(
        cultivationRegistrations({}, query({
          observeSession: async (sessionId: string) => ({
            header: { id: sessionId, agentPreset: 'cfo', origin: 'root', parentSession: 'parent-1' },
            events,
          }),
        }), workspace, undefined, undefined, undefined, en).command,
        'ceo', workspace, `correct --context=${tokenOf({ kind: 'session', ref: 'child-1', parentSessionId: 'parent-1', mode: 'continuable' })} Expect ::`,
      )
      expect(notSubagent.kind).toBe('error')
      expect(notSubagent.text).not.toMatch(cjk)

      const noTurn = await invokeCultivation(
        cultivationRegistrations({}, query({
          observeSession: async (sessionId: string) => ({ header: { id: sessionId, agentPreset: 'cfo' }, events: [] }),
        }), workspace, undefined, undefined, undefined, en).command,
        'ceo', workspace, `correct --context=${tokenOf({ kind: 'session', ref: 'session-1', turn: 2 })} Expect ::`,
      )
      expect(noTurn.kind).toBe('error')
      expect(noTurn.text).not.toMatch(cjk)

      const missingCatalog = await invokeCultivation(
        cultivationRegistrations({}, query(), workspace, undefined, undefined, undefined, en).command,
        'ceo', workspace, `suggest cfo --context=${tokenOf({ kind: 'deliverable', ref: '.dsh-company/deliverables/nope/final.md' }, 'suggest')} Expect ::`,
      )
      expect(missingCatalog.kind).toBe('error')
      expect(missingCatalog.text).not.toMatch(cjk)

      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb', 'deliverables-index.json'), JSON.stringify({ schema: 1, entries: [] }))
      const missingEntry = await invokeCultivation(
        cultivationRegistrations({}, query(), workspace, undefined, undefined, undefined, en).command,
        'ceo', workspace, `suggest cfo --context=${tokenOf({ kind: 'deliverable', ref: '.dsh-company/deliverables/nope/final.md' }, 'suggest')} Expect ::`,
      )
      expect(missingEntry.kind).toBe('error')
      expect(missingEntry.text).not.toMatch(cjk)

      // BUG-415 Blocker 1：host readContext 在 en 模式下必须透传 lang='en' 给 pickSessionTurn，落盘摘录不得出现「用户：/分身：」
      const enEvents = [
        { type: 'turn/start', data: { turn: 1 }, time: at },
        { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: 'Check pending items' }] }, time: at },
        { type: 'assistant/message', data: { turn: 1, step: 1, message: { content: [{ type: 'text', text: 'Zero pending items' }] } }, time: at },
      ]
      const enSaved = await invokeCultivation(
        cultivationRegistrations({}, query({
          observeSession: async (sessionId: string) => ({ header: { id: sessionId, agentPreset: 'cfo' }, events: enEvents }),
        }), workspace, undefined, undefined, undefined, en).command,
        'ceo', workspace, `correct --context=${tokenOf({ kind: 'session', ref: 'session-en', label: 'Closeout' })} List pending items ::`,
      )
      expect(enSaved.kind).toBe('success')
      const created = recordsOf(workspace)
      expect(created).toHaveLength(1)
      expect(created[0]!.contexts?.[0]?.excerpt).toContain('User:')
      expect(created[0]!.contexts?.[0]?.excerpt).toContain('Double:')
      expect(created[0]!.contexts?.[0]?.excerpt).not.toMatch(cjk)
    })
  })

  // 负例留证 2026-12-04：BUG-498 & BUG-499 —— readSessionContext 从未释放 observeSession 返回的 Symbol.dispose 租约，
  // readDeliverableContext 在 slug 缺且 label 全空白时产出空 title "" 污染落盘 ⇒ 以下两用例红；finally 释放 + 空白回退后绿。
  it('BUG-498：readSessionContext 在成功与各类提前返回路径均释放 observeSession 的 Symbol.dispose 租约', async () => {
    await withCultivationWorkspace(async (workspace) => {
      let activeLeases = 0
      let totalDisposed = 0
      const leasedQuery = (headerOver: Record<string, unknown> = {}, evOver = events) => ({
        observeSession: async (sessionId: string) => {
          activeLeases += 1
          return {
            header: { id: sessionId, agentPreset: 'cfo', origin: undefined, parentSession: undefined, ...headerOver },
            events: evOver,
            [Symbol.dispose]: () => {
              activeLeases -= 1
              totalDisposed += 1
            },
          }
        },
        readTitleSnapshots: async () => [{ status: 'fulfilled', value: { title: '收口检查' } }],
      })

      const okRes = await invokeCultivation(
        cultivationRegistrations({}, leasedQuery()).command,
        'ceo', workspace,
        `correct --context=${tokenOf({ kind: 'session', ref: 's-ok', label: 'ok' })} 期望 ::`,
      )
      expect(okRes.kind).toBe('success')
      expect(activeLeases).toBe(0)
      expect(totalDisposed).toBe(1)

      const badRes = await invokeCultivation(
        cultivationRegistrations({}, leasedQuery({}, [])).command,
        'ceo', workspace,
        `correct --context=${tokenOf({ kind: 'session', ref: 's-empty', turn: 99 })} 期望 ::`,
      )
      expect(badRes.kind).toBe('error')
      expect(activeLeases).toBe(0)
      expect(totalDisposed).toBe(2)

      const noSnapshotsRes = await invokeCultivation(
        cultivationRegistrations({}, {
          observeSession: async (sessionId: string) => ({
            header: { id: sessionId },
            events,
          }),
        }).command,
        'ceo', workspace,
        `correct --context=${tokenOf({ kind: 'session', ref: 's-notitle' })} 默认轮次标题 ::`,
      )
      expect(noSnapshotsRes.kind).toBe('success')
    })
  })

  it('BUG-499：deliverables-index 条目缺 slug 且 ref.label 为纯空白时，fallback 到非空默认标题而不污染记录', async () => {
    await withCultivationWorkspace(async (workspace) => {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(
        join(workspace, '.dsh-company/kb', 'deliverables-index.json'),
        JSON.stringify({
          schema: 1,
          entries: [{ path: '.dsh-company/deliverables/unnamed/final.md', result: 'accepted', summary: '已交付摘要' }],
        }),
      )
      const { command } = cultivationRegistrations({}, query())
      const res = await invokeCultivation(
        command,
        'cfo',
        workspace,
        `correct --context=${tokenOf({ kind: 'deliverable', ref: '.dsh-company/deliverables/unnamed/final.md', label: '   ' })} 核对标题 ::`,
      )
      expect(res.kind).toBe('success')
      const created = recordsOf(workspace)
      expect(created[0]!.contexts?.[0]?.title).toBe('成品')
      expect(created[0]!.contextProblem).toBeNull()
    })
  })

  // 负例留证 2026-12-22：BUG-949 —— 省略 parentSessionId 即可绕过 subagent 归属校验读取任意子会话。
  // 负例留证 2026-12-22：BUG-950 —— catalog.json 裸 readFileSync 跟随 symlink 泄漏仓外 JSON。
  // 负例留证 2026-12-22：BUG-952 —— pickSessionTurn 放行负 turn，序列化后被 parseContextPayload 判损坏。
  it('BUG-949 & BUG-950 & BUG-952：subagent 必填 parentSessionId；catalog symlink 被拒；负 turn 不自损坏', async () => {
    await withCultivationWorkspace(async (workspace) => {
      const subQuery = {
        observeSession: async (sessionId: string) => ({
          header: { id: sessionId, agentPreset: 'cfo', origin: 'subagent', parentSession: 'other-parent' },
          events,
        }),
      }
      const { command } = cultivationRegistrations({}, subQuery)
      const rSub = await invokeCultivation(
        command,
        'ceo',
        workspace,
        `correct --context=${tokenOf({ kind: 'session', ref: 'child-1' })} 越权读 ::`,
      )
      expect(rSub.kind).toBe('error')

      const external = join(workspace, '../ext-secret-950.json')
      writeFileSync(external, JSON.stringify({ entries: [{ path: '.dsh-company/deliverables/d1/final.md', slug: 's', summary: 'LEAKED' }] }))
      const catPath = join(workspace, '.dsh-company/kb/deliverables-index.json')
      mkdirSync(join(catPath, '..'), { recursive: true })
      symlinkSync(external, catPath)
      const rSym = await invokeCultivation(
        command,
        'ceo',
        workspace,
        `correct --context=${tokenOf({ kind: 'deliverable', ref: '.dsh-company/deliverables/d1/final.md' })} 读成品 ::`,
      )
      expect(rSym.kind).toBe('error')

      const picked = pickSessionTurn([
        { type: 'turn/start', data: { turn: -1 } },
        { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'hi' }] } } },
      ], undefined)
      expect(picked?.turn ?? 0).toBeGreaterThanOrEqual(0)
      const rt = parseContextPayload(contextPayloadText([{
        kind: 'session', ref: 's1', title: 'T', subtitle: 'S', turn: picked?.turn ?? 0, excerpt: 'hi', truncated: false,
      }]))
      expect(rt.problem).toBeNull()
      // 超过 CONTEXT_RECORD_MAX_BYTES 必须拒收
      expect(parseContextPayload('x'.repeat(9000)).problem).not.toBeNull()
    })
  })
})

// 负例留证 2026-12-23：BUG-1007 —— readSessionContext 仅比对不可信的 ref.parentSessionId，未核验真实调用会话 ID。
describe('BUG-1007：subagent 上下文读取核验真实调用会话 ID', () => {
  it('BUG-1007：传入他人子会话 ID 与其真实 parentSessionId 时仍被拒绝读取，真实父会话可读取', async () => {
    await withCultivationWorkspace(async (workspace) => {
      const at = '2026-10-23T14:02:00.000Z'
      const sampleEvents = [
        { type: 'turn/start', data: { turn: 1 }, time: at },
        { type: 'user/message', data: { source: { kind: 'user' }, content: [{ type: 'text', text: '用户：check' }] }, time: at },
        { type: 'assistant/message', data: { turn: 1, step: 1, message: { content: [{ type: 'text', text: '分身：ok' }] } }, time: at },
      ]
      const subQuery = {
        observeSession: async (sessionId: string) => ({
          header: { id: sessionId, agentPreset: 'cfo', origin: 'subagent', parentSession: 'victim-parent' },
          events: sampleEvents,
        }),
      }
      const { command } = cultivationRegistrations({}, subQuery)
      const encoded = encodeContextToken({
        v: 1,
        mode: 'correct',
        items: [{ kind: 'session', ref: 'victim-child', parentSessionId: 'victim-parent', mode: 'continuable' }],
      })
      if (!encoded.ok) throw new Error(encoded.problem)
      const spoofed = await invokeCultivation(
        command,
        'ceo',
        workspace,
        `correct --context=${encoded.token} 越权读 ::`,
        'attacker-session',
      )
      expect(spoofed.kind).toBe('error')

      const owner = await invokeCultivation(
        command,
        'ceo',
        workspace,
        `correct --context=${encoded.token} 合法读 ::`,
        'victim-parent',
      )
      expect(owner.kind).toBe('success')

      // Direct readContext edge coverage: throwing String(), missing ctx.get, invalid catalog JSON, unsupported kind
      const { readContext } = await import('../../../packages/company-pack/src/host/cultivation/cultivation-context-read.ts')
      const { Context } = await import('@deepseek-ai/cordis')
      const poisoned = { toString() { throw new Error('cant stringify') } }
      const throwQueryCtx = new Context()
      vi.spyOn(throwQueryCtx, 'get').mockImplementation((name: string) => (
        name === 'sessionQuery' ? { observeSession: async () => { throw poisoned } } : undefined
      ))
      const poisonRes = await readContext(throwQueryCtx, workspace, { kind: 'session', ref: 's1' })
      expect('problem' in poisonRes).toBe(true)

      const noGetCtx = {} as Parameters<typeof readContext>[0]
      expect('problem' in (await readContext(noGetCtx, workspace, { kind: 'session', ref: 's1' }))).toBe(true)

      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/deliverables-index.json'), '{broken-json')
      expect('problem' in (await readContext(throwQueryCtx, workspace, { kind: 'deliverable', ref: 'x' }))).toBe(true)
      writeFileSync(join(workspace, '.dsh-company/kb/deliverables-index.json'), JSON.stringify({ schema: 1 }))
      expect('problem' in (await readContext(throwQueryCtx, workspace, { kind: 'deliverable', ref: 'x' }))).toBe(true)

      const badKind = await readContext(throwQueryCtx, workspace, { kind: 'unknown' as 'session', ref: 'x' })
      expect('problem' in badKind).toBe(true)
    })
  })
})
