/**
 * 培养读模型（`src/lib/cultivation/cultivation.ts`）的纯函数判据（R5-23，2026-11-03 从 929 行 spec 拆出）。
 *
 * 为什么拆：原 `cultivation.spec.ts` 同时覆盖 lib 读模型与 host 命令/存储/背景四模块；失败时
 * 只报一个 929 行文件。纯函数（毫秒级、无 I/O）与真临时盘 host 行为分开，导航与失败定位都更短。
 */
import { describe, expect, it } from 'vitest'
import { parseFrontmatter } from '../../../tools/lib/core/repo-markdown.ts'
import {
  CULTIVATION_ROLES,
  PREVIEW_LIMIT,
  feedbackItems,
  inboxRows,
  journalTitle,
  methodSkillProblem,
  methodSkillText,
  parseRecord,
  recordInbox,
  recordStampOf,
  recordText,
  timeLabel,
  VERIFICATION_EVIDENCE_LIMIT,
  VERIFICATION_HISTORY_LIMIT,
  type CultivationRecord,
} from '../../../packages/company-pack/src/lib/cultivation/cultivation.ts'

describe('recordStampOf / timeLabel（S9 场景轮：面板此前完全没有时间信息）', () => {
  it('真实形状的 id 解析出本地时间；非该形状给 null（不猜）', () => {
    const at = recordStampOf('20261018-141107-ux9a')
    expect(at).not.toBeNull()
    const d = new Date(at!)
    expect([d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()])
      .toEqual([2026, 10, 18, 14, 11, 7])
    expect(recordStampOf('r-1')).toBeNull()
    expect(recordStampOf('uxwalk-20261018-reject')).toBeNull()   // 前缀有日期但缺 HHMMSS ⇒ 不认
  })

  // 负例留证 2026-11-24：只判 NaN 不判往返 ⇒ 00 月/13 月/61 日被 Date 进位成合法时间。BUG-378
  it('不存在的日期/时间返回 null（不靠 Date 进位）', () => {
    expect(recordStampOf('20260000-000000-x')).toBeNull()
    expect(recordStampOf('20261301-000000-x')).toBeNull()
    expect(recordStampOf('20261132-000000-x')).toBeNull()
    expect(recordStampOf('20261120-246000-x')).toBeNull()
    expect(recordStampOf('20261120-235960-x')).toBeNull()
    expect(recordStampOf('20261120-153000-abcd')).not.toBeNull()
  })

  it('标签从"刚刚"到"年-月-日"分档（越近越粗，人一眼能比新旧）', () => {
    const at = new Date(2026, 9, 18, 14, 11, 7).getTime()
    const at2 = (ms: number) => at + ms
    expect(timeLabel(at, at2(10_000))).toBe('刚刚')
    expect(timeLabel(at, at2(5 * 60_000))).toBe('5 分钟前')
    expect(timeLabel(at, at2(3 * 3_600_000))).toBe('3 小时前')
    // 24h 内一律"N 小时前"（比"昨天"更精确）；"昨天"留给跨过一个日历日但仍相关的那些
    expect(timeLabel(at, new Date(2026, 9, 19, 9, 0, 0).getTime())).toBe('18 小时前')
    expect(timeLabel(at, new Date(2026, 9, 19, 23, 0, 0).getTime())).toBe('昨天 14:11')
    expect(timeLabel(at, new Date(2026, 9, 25, 9, 0, 0).getTime())).toBe('10-18 14:11')
    expect(timeLabel(at, new Date(2027, 0, 3, 9, 0, 0).getTime())).toBe('2026-10-18 14:11')
  })
})

describe('journalTitle', () => {
  it('优先取首个标题行；无标题取首段非空行', () => {
    expect(journalTitle('# 对账模块评估\n\n结论：接得住。')).toBe('对账模块评估')
    expect(journalTitle('## 2026-09-22 复盘\n细节…')).toBe('2026-09-22 复盘')
    expect(journalTitle('\n\n结论先行：三件事。\n后续')).toBe('结论先行：三件事。')
  })

  it('长标题截断；空文本给（空）', () => {
    expect(journalTitle(`# ${'长'.repeat(80)}`)).toBe(`${'长'.repeat(60)}…`)
    expect(journalTitle('   \n\n')).toBe('（空）')
  })
})

describe('inboxRows', () => {
  it('每角色一行：计数 + 文件名倒序前 3 条预览；已读条目用标题、未读降级文件名', () => {
    const rows = inboxRows(
      { ceo: ['b.md', 'a.md', 'c.md', 'd.md'], coo: ['only.md'] },
      { 'ceo/d.md': '# 最新复盘', 'ceo/c.md': '结论：预算内。' },
    )
    expect(rows).toHaveLength(CULTIVATION_ROLES.length)
    const ceo = rows.find(row => row.role === 'ceo')!
    expect(ceo.count).toBe(4)
    expect(ceo.entries.map(entry => entry.name)).toEqual(['d.md', 'c.md', 'b.md'])
    expect(ceo.entries[0]!.title).toBe('最新复盘')
    expect(ceo.entries[1]!.title).toBe('结论：预算内。')
    expect(ceo.entries[2]!.title).toBe('b') // 未读 → 文件名去后缀
    const coo = rows.find(row => row.role === 'coo')!
    expect(coo.count).toBe(1)
    expect(coo.entries).toHaveLength(1)
  })

  it('缺角色清单 = 0 条待审（不撒谎：全部存量就是待审）', () => {
    const rows = inboxRows({}, {})
    for (const row of rows) {
      expect(row.count).toBe(0)
      expect(row.entries).toHaveLength(0)
    }
    expect(rows.map(row => row.label)).toEqual(['CEO', 'VP-Eng', 'VP-Sales', 'COO', 'CFO', 'CMO'])
  })

  it('预览上限 = PREVIEW_LIMIT', () => {
    const names = Array.from({ length: 10 }, (_, i) => `j${String(i)}.md`)
    const [ceo] = inboxRows({ ceo: names }, {})
    expect(ceo!.entries).toHaveLength(PREVIEW_LIMIT)
    expect(ceo!.count).toBe(10)
  })

  // 2026-10-13 培养卡 V2（数据诚实）：清单不可达 ≠ 0——目录缺失/断流必须以「不可达」态
  // 呈现，不许折成「无待审」（负例 = 旧实现把缺失当 0）。
  it('清单不可达 → 该角色行 reach=unreachable（不是 0 待审）', () => {
    const rows = inboxRows({ ceo: ['a.md'], cfo: null }, {})
    const ceo = rows.find(row => row.role === 'ceo')!
    const cfo = rows.find(row => row.role === 'cfo')!
    expect(ceo.reach).toBe('ok')
    expect(ceo.count).toBe(1)
    expect(cfo.reach).toBe('unreachable')
    expect(cfo.count).toBe(0)
    expect(cfo.entries).toHaveLength(0)
  })
})

// ── 培养记录读模型（2026-10-13 卡：本人教学 / 跨角色建议 / 采纳回执）──
// 记录 = 公司盘 cultivation/records/*.md，frontmatter 扁平字段（手解析，不引 yaml 进浏览器包）。
describe('培养记录：写读往返与坏形状', () => {
  const draft = {
    kind: 'correction',
    targetRole: 'ceo',
    proposerRole: 'ceo',
    proposerKind: 'human',
    source: '.dsh-company/deliverables/x/final.md',
    expectation: '收口前逐项列出未决项',
    body: '做法：收口盘点先列未决清单，再下结论。',
  } as const

  it('recordText → parseRecord 往返保住全部领域字段', () => {
    const text = recordText(draft)
    const record = parseRecord('20261013-120000-closing', text)
    expect(record).not.toBeNull()
    expect(record!.id).toBe('20261013-120000-closing')
    expect(record!.kind).toBe('correction')
    expect(record!.targetRole).toBe('ceo')
    expect(record!.proposerRole).toBe('ceo')
    expect(record!.proposerKind).toBe('human')
    expect(record!.source).toBe('.dsh-company/deliverables/x/final.md')
    expect(record!.expectation).toBe('收口前逐项列出未决项')
    expect(record!.status).toBe('open')
    expect(record!.title).toBe('做法：收口盘点先列未决清单，再下结论。')
  })

  it('记录格式带 schema: 1；旧记录缺字段按 1 读（迁移最小面）', () => {
    const text = recordText(draft)
    expect(text).toContain('schema: 1')
    expect(parseRecord('r-schema', text)!.schema).toBe(1)
    const legacy = text.replace('schema: 1\n', '')
    expect(parseRecord('r-legacy', legacy)!.schema).toBe(1)
  })

  it('正文进客户端读模型（S4）：多行原样带出——判断必须先有材料', () => {
    const text = recordText({
      ...draft,
      body: '做法：先列未决清单，按 owner 分行。\n证据：.dsh-company/deliverables/x/final.md 第 3 节；口径 A :: 口径 B。',
    })
    const record = parseRecord('r-body', text)!
    expect(record.body).toBe('做法：先列未决清单，按 owner 分行。\n证据：.dsh-company/deliverables/x/final.md 第 3 节；口径 A :: 口径 B。')
    expect(record.title).toBe('做法：先列未决清单，按 owner 分行。')
  })

  it('采纳后的记录：status/methodSlug/decidedAt/verification/reason 带出', () => {
    const text = recordText(draft)
      .replace('status: open', 'status: adopted\nmethodSlug: closing-checklist\ndecidedAt: 2026-10-13T12:05:00.000Z')
    const record = parseRecord('r1', text)!
    expect(record.status).toBe('adopted')
    expect(record.methodSlug).toBe('closing-checklist')
    expect(record.decidedAt).toBe('2026-10-13T12:05:00.000Z')
    const rejected = parseRecord('r2', recordText({ ...draft, kind: 'suggestion', targetRole: 'cfo', proposerRole: 'ceo' })
      .replace('status: open', 'status: rejected\nreason: 数字口径已有 KB 单一来源'))!
    expect(rejected.status).toBe('rejected')
    expect(rejected.reason).toBe('数字口径已有 KB 单一来源')
    expect(rejected.kind).toBe('suggestion')
  })

  it('验证历史保存每次后续工作的结论、依据和时间；旧记录仍可读取', () => {
    const history = [
      { outcome: 'fail' as const, evidence: '新预算复盘仍未列出敏感性假设。', at: '2026-10-29T10:00:00.000Z' },
      { outcome: 'pass' as const, evidence: '后续复盘列出了假设及影响区间。', at: '2026-10-29T11:00:00.000Z' },
    ]
    const text = recordText(draft).replace('status: open', [
      'status: adopted',
      'verification: pass',
      `verificationHistory: ${encodeURIComponent(JSON.stringify(history))}`,
    ].join('\n'))
    const record = parseRecord('r-history', text)!
    expect(record).toMatchObject({ status: 'adopted', verification: 'pass', verificationHistory: history })
    const legacyText = recordText(draft)
      .replace('source: .dsh-company/deliverables/x/final.md\n', '')
      .replace('status: open', 'status: adopted\nverification: fail')
    const legacy = parseRecord('r-legacy-verification', legacyText)!
    expect(legacy.verification).toBe('fail')
    expect(legacy.source).toBe('')
    expect(legacy.verificationHistory).toEqual([])
    const tooManyEntries = Array.from({ length: VERIFICATION_HISTORY_LIMIT + 1 }, (_, index) => ({
      outcome: 'pass', evidence: `工作 ${String(index)}`, at: '2026-10-29T10:00:00.000Z',
    }))
    const malformedHistoryText = recordText(draft).replace('status: open', [
      'status: adopted',
      `verificationHistory: ${encodeURIComponent(JSON.stringify(tooManyEntries))}`,
    ].join('\n'))
    const tooManyParsed = parseRecord('r-too-many', malformedHistoryText)
    expect(tooManyParsed).toMatchObject({ status: 'adopted', verificationHistory: [] })
    expect(typeof tooManyParsed?.verificationHistoryProblem).toBe('string')
    const tooLongEvidence = [{ outcome: 'pass', evidence: 'x'.repeat(VERIFICATION_EVIDENCE_LIMIT + 1), at: '2026-10-29T10:00:00.000Z' }]
    const tooLongHistoryText = recordText(draft).replace('status: open', [
      'status: adopted',
      `verificationHistory: ${encodeURIComponent(JSON.stringify(tooLongEvidence))}`,
    ].join('\n'))
    expect(parseRecord('r-too-long', tooLongHistoryText)?.verificationHistoryProblem).toBeDefined()
  })

  it('坏形状给 null（面板不撒谎也不崩）：无 frontmatter / 枚举外值 / 缺必填', () => {
    expect(parseRecord('r', '没有 frontmatter 的正文')).toBeNull()
    expect(parseRecord('r', '---\nkind: weird\n---\n正文')).toBeNull()
    expect(parseRecord('r', '---\nkind: correction\n---\n正文')).toBeNull() // 缺 targetRole 等
  })

  it('W1-S4：CultivationRecord 按 status 判别联合剥离跨状态非法字段', () => {
    const dirtyOpen = parseRecord('r-open', recordText(draft).replace(
      'status: open',
      'status: open\nmethodSlug: stray-method\nreason: stray-reason\ndecidedAt: 2026-12-26T00:00:00.000Z\nrevokedAt: 2026-12-26T00:00:00.000Z\nverification: pass\npublicTitle: true',
    ))!
    expect(dirtyOpen.status).toBe('open')
    expect(dirtyOpen.methodSlug).toBeUndefined()
    expect(dirtyOpen.reason).toBeUndefined()
    expect(dirtyOpen.decidedAt).toBeUndefined()
    expect(dirtyOpen.revokedAt).toBeUndefined()
    expect(dirtyOpen.verification).toBeUndefined()
    expect(dirtyOpen.publicTitle).toBeUndefined()

    const dirtyAdopted = parseRecord('r-adopted', recordText(draft).replace(
      'status: open',
      'status: adopted\nmethodSlug: keep-me\nreason: stray-reason\npublicTitle: true',
    ))!
    expect(dirtyAdopted.status).toBe('adopted')
    if (dirtyAdopted.status === 'adopted') {
      expect(dirtyAdopted.methodSlug).toBe('keep-me')
      expect(dirtyAdopted.publicTitle).toBe(true)
      expect(dirtyAdopted.reason).toBeUndefined()
    }

    const dirtyRejected = parseRecord('r-rejected', recordText(draft).replace(
      'status: open',
      'status: rejected\nreason: keep-reason\nmethodSlug: stray-method\nrevokedAt: 2026-12-26T00:00:00.000Z\nverification: pass\npublicTitle: true',
    ))!
    expect(dirtyRejected.status).toBe('rejected')
    if (dirtyRejected.status === 'rejected') {
      expect(dirtyRejected.reason).toBe('keep-reason')
      expect(dirtyRejected.methodSlug).toBeUndefined()
      expect(dirtyRejected.revokedAt).toBeUndefined()
      expect(dirtyRejected.verification).toBeUndefined()
      expect(dirtyRejected.publicTitle).toBeUndefined()
    }
  })
})

describe('recordInbox：按 viewer 角色分箱（V7 归属过滤 + 回执）', () => {
  type BaseOverrides = Partial<Omit<CultivationRecord, 'status' | 'methodSlug' | 'reason' | 'verification' | 'decidedAt' | 'revokedAt' | 'publicTitle'>> & (
    | { readonly status?: 'open' }
    | { readonly status: 'adopted'; readonly methodSlug?: string; readonly verification?: 'pending' | 'pass' | 'fail'; readonly decidedAt?: string; readonly revokedAt?: string; readonly publicTitle?: boolean }
    | { readonly status: 'rejected'; readonly reason?: string; readonly decidedAt?: string }
  )
  const base = (over: BaseOverrides): CultivationRecord => {
    const common = {
      id: over.id ?? 'r',
      kind: over.kind ?? 'correction',
      targetRole: over.targetRole ?? 'ceo',
      proposerRole: over.proposerRole ?? 'ceo',
      proposerKind: over.proposerKind ?? 'human',
      source: over.source ?? 's',
      expectation: over.expectation ?? 'e',
      title: over.title ?? 't',
      body: over.body ?? '',
    } as const
    if (over.status === 'adopted') {
      return {
        ...common,
        status: 'adopted',
        ...(over.methodSlug === undefined ? {} : { methodSlug: over.methodSlug }),
        ...(over.verification === undefined ? {} : { verification: over.verification }),
        ...(over.decidedAt === undefined ? {} : { decidedAt: over.decidedAt }),
        ...(over.revokedAt === undefined ? {} : { revokedAt: over.revokedAt }),
        ...(over.publicTitle === undefined ? {} : { publicTitle: over.publicTitle }),
      }
    }
    if (over.status === 'rejected') {
      return {
        ...common,
        status: 'rejected',
        ...(over.reason === undefined ? {} : { reason: over.reason }),
        ...(over.decidedAt === undefined ? {} : { decidedAt: over.decidedAt }),
      }
    }
    return { ...common, status: 'open' }
  }

  it('需要我处理 = open 且 target=viewer；我的提案含回执；已采纳 = adopted 且 target=viewer', () => {
    const records = [
      base({ id: 'a', targetRole: 'cfo', proposerRole: 'ceo', kind: 'suggestion' }),          // CFO 的待办
      base({ id: 'b', targetRole: 'ceo', proposerRole: 'cfo', kind: 'suggestion' }),          // CEO 的待办（跨角色进我屋）
      base({ id: 'c', targetRole: 'ceo', proposerRole: 'ceo', status: 'adopted', methodSlug: 'closing-checklist' }),
      base({ id: 'd', targetRole: 'cfo', proposerRole: 'ceo', status: 'rejected', reason: '口径走 KB' }), // 我提的，被拒（有回执）
    ]
    const inbox = recordInbox(records, 'ceo')
    expect(inbox.needsDecision.map(r => r.id)).toEqual(['b'])
    expect(inbox.mine.map(r => r.id)).toEqual(['a', 'c', 'd'])
    expect(inbox.adoptedForViewer.map(r => r.id)).toEqual(['c'])
    // CFO 视角：a 是它的待办，c（CEO 已采纳）不进它的已采纳箱
    const cfoInbox = recordInbox(records, 'cfo')
    expect(cfoInbox.needsDecision.map(r => r.id)).toEqual(['a'])
    expect(cfoInbox.adoptedForViewer).toHaveLength(0)
  })

  it('viewer 缺席（未选角色）→ 四个箱全空，不猜身份', () => {
    const records = [base({ id: 'a' })]
    expect(recordInbox(records, '')).toEqual({ needsDecision: [], mine: [], adoptedForViewer: [], processedForViewer: [] })
  })
})

describe('methodSkillText：部署进方法层的 SKILL.md（D17 只写方法论）', () => {
  it('frontmatter 带 name/description（skill-filesystem 发现必需），正文为做法', () => {
    const text = methodSkillText({ slug: 'closing-checklist', expectation: '收口前逐项列出未决项', body: '收口三步：列未决、对稿面、再结论。' })
    expect(text).toContain('---\nname: closing-checklist\n')
    expect(text).toContain('description: "收口前逐项列出未决项"')
    expect(text).toContain('收口三步：列未决、对稿面、再结论。')
  })

  // 负例留证 2026-11-24：description 改回裸插值 ⇒ 下面用例红（parseFrontmatter 报 YAML 错误）。BUG-351
  it('任意合法期望句都编码成可解析 YAML，description 逐字还原', () => {
    const expectations = [
      '接口报错: 收口前先列未决项',
      '[TODO] 先核对基线',
      'a * b 与 c # d',
      '含 "引号" 与 \\ 反斜杠',
      '123',
      'true',
      '{x: y}',
    ]
    for (const expectation of expectations) {
      const text = methodSkillText({ slug: 'm-1', expectation, body: '' })
      const parsed = parseFrontmatter(text)
      expect(parsed.present, expectation).toBe(true)
      expect(parsed.error, expectation).toBeUndefined()
      expect((parsed.data as Record<string, unknown>)['description'], expectation).toBe(expectation)
      expect(methodSkillProblem(text, 'm-1', expectation), expectation).toBeNull()
    }
  })

  it('自检能识别被改坏的 frontmatter', () => {
    const good = methodSkillText({ slug: 'm-1', expectation: '正常期望', body: '' })
    expect(methodSkillProblem(good, 'm-1', '正常期望')).toBeNull()
    expect(methodSkillProblem(good, 'm-2', '正常期望')).toBe('name-mismatch')
    expect(methodSkillProblem(good.replace('"正常期望"', '正常期望'), 'm-1', '正常期望')).toBe('description-mismatch')
    expect(methodSkillProblem('no-frontmatter', 'm-1', '正常期望')).toBe('frontmatter-shape')
  })
})

// feedback 读模型半边（D1「两者都要」的读模型侧，2026-10-03）：事件流 → 赞/踩当前态。
// wire 形状 = vendor message-feedback 的会话事件（put 载荷 { item }、delete 载荷 { messageId }）。
describe('feedbackItems', () => {
  const put = (messageId: string, rating: 'positive' | 'negative', updatedAt: number, note?: string) =>
    ({ type: 'feedback/message-put', data: { sessionId: 's1', item: { messageId, rating, note, version: 'v', createdAt: updatedAt - 1, updatedAt } } })

  it('put → 当前态一条；note 与 rating 原样带出', () => {
    const rows = feedbackItems([put('m1', 'positive', 100, '好判断')])
    expect(rows).toEqual([{ messageId: 'm1', rating: 'positive', note: '好判断', updatedAt: 100 }])
  })

  it('同一 messageId 二次 put = upsert（最新覆盖）；delete = 移除', () => {
    expect(feedbackItems([put('m1', 'positive', 100), put('m1', 'negative', 200)])).toEqual([{ messageId: 'm1', rating: 'negative', updatedAt: 200 }])
    expect(feedbackItems([put('m1', 'positive', 100), { type: 'feedback/message-delete', data: { sessionId: 's1', messageId: 'm1' } }])).toEqual([])
  })

  it('多条按 updatedAt 倒序（最新在前）', () => {
    const rows = feedbackItems([put('a', 'positive', 10), put('b', 'negative', 30), put('c', 'positive', 20)])
    expect(rows.map(r => r.messageId)).toEqual(['b', 'c', 'a'])
  })

  it('非 feedback 事件与坏形状一律跳过（wire 边界不信任）', () => {
    expect(feedbackItems([
      { type: 'turn/start', data: {} },
      { type: 'feedback/message-put', data: null },
      { type: 'feedback/message-put', data: { item: { messageId: '', rating: 'positive', updatedAt: 1 } } },
      { type: 'feedback/message-put', data: { item: { messageId: 'x', rating: 'weird', updatedAt: 1 } } },
      { type: 'feedback/message-put', data: {} },
      { type: 'feedback/message-delete', data: null },
      { type: 'feedback/message-delete', data: { messageId: 123 } },
      null,
    ])).toEqual([])
  })
})

// 同一记录不能同时出现在两个箱子里（BUG-309）：自己提、自己拒的记录已经在 `mine` 里带回执，
// 再进 `processedForViewer` 会让面板同一行出现两次。
// 负例留证 2026-11-22：去掉 proposerRole 过滤后 `vitest run tests/lib/cultivation/cultivation.spec.ts` 1 failed（self-rejected 同时进两个箱子）。BUG-309
describe('recordInbox：自己提自己拒只进 mine（BUG-309）', () => {
  const base = {
    schema: 1 as const, kind: 'correction' as const, targetRole: 'ceo', proposerRole: 'ceo', proposerKind: 'human' as const,
    source: 's', expectation: 'e', body: '', title: 't', methodSlug: undefined, reason: 'r', decidedAt: '2026-11-22T00:00:00.000Z',
  }
  it('self-rejected ⇒ mine 有、processedForViewer 无', () => {
    const inbox = recordInbox([{ ...base, id: '20261122-000000-self', status: 'rejected' }] as never, 'ceo')
    expect(inbox.mine.map(record => record.id)).toEqual(['20261122-000000-self'])
    expect(inbox.processedForViewer).toEqual([])
  })

  it('别人提、我拒 ⇒ processedForViewer 有、mine 无', () => {
    const inbox = recordInbox([{ ...base, id: '20261122-000000-other', proposerRole: 'cfo', status: 'rejected' }] as never, 'ceo')
    expect(inbox.processedForViewer.map(record => record.id)).toEqual(['20261122-000000-other'])
    expect(inbox.mine).toEqual([])
  })

  // 负例留证 2026-12-07：BUG-629 —— SUBMITTED_RECORD_ID_RE 使用 \\S+ 在全角 `（` 前不断开 ⇒ 中文回执整句被吞进 ID 致 justSaved 高亮失效红；收紧正则捕获组后绿。BUG-629
  // 负例留证 2026-12-25：BUG-1183 —— 旧夹具含 no-colon-line / bad-key，R8-F4 收紧 splitFrontmatter 后
  // 整块 present:false → parseRecord null → `pnpm exec vitest run tests/lib/cultivation/cultivation.spec.ts`
  // 1 failed（expected undefined to be 'corrupt'）；改夹具后绿。
  it('BUG-629 / BUG-1183：extractSubmittedRecordId 从紧凑中文提交回执精确抽出记录 ID（不吞全角括号后缀）', async () => {
    const { extractSubmittedRecordId, methodSkillProblem } = await import('../../../packages/company-pack/src/lib/cultivation/cultivation-record.ts')
    expect(extractSubmittedRecordId('已提交培养记录 20261207-050214-ab12（纠正，待你采纳）。培养页可查收件箱。')).toBe('20261207-050214-ab12')
    expect(extractSubmittedRecordId('Submitted cultivation record 20261207-050214-cd34 (correction). Check Inbox.')).toBe('20261207-050214-cd34')
    expect(methodSkillProblem('no-frontmatter', 'm1', 'exp')).toBe('frontmatter-shape')
    expect(methodSkillProblem('---\nname: m1\nextra: x\ndescription: "exp"\n---\n', 'm1', 'exp')).toBe('frontmatter-shape')
    const badVhRec = parseRecord(
      'bad-vh',
      `---\nkind: correction\ntargetRole: ceo\nproposerRole: cfo\nproposerKind: human\nexpectation: ok\nverificationHistory: ${encodeURIComponent('[123]')}\n---\nbody`,
    )
    expect(badVhRec?.verificationHistoryProblem).toBe('corrupt')
    // BUG-1183：R8-F4 收紧 frontmatter 信封后，非映射块（无冒号行 / 带连字符键）整条记录被拒 → parseRecord null。
    expect(parseRecord('bad-envelope', '---\nno-colon-line\nbad-key: skip\nkind: correction\n---\nbody')).toBeNull()
  })
})

// 2026-12-25 覆盖率补齐：recordFrontmatter 的非法键跳过、坏引号原样保留、recordBody 无 frontmatter 分支。
describe('培养记录：frontmatter 非法键 / 坏引号 / recordBody 无 frontmatter', () => {
  const base = {
    kind: 'correction',
    targetRole: 'ceo',
    proposerRole: 'cfo',
    proposerKind: 'human',
    source: 's',
    expectation: 'e',
    body: 'body',
  } as const

  it('非字母键被跳过而记录仍可读；坏引号值原样保留', async () => {
    const { recordBody } = await import('../../../packages/company-pack/src/lib/cultivation/cultivation-record.ts')
    const withBadKey = recordText(base).replace('status: open', 'bad-key: skip\nstatus: open')
    const parsed = parseRecord('bad-key', withBadKey)
    expect(parsed).not.toBeNull()
    expect(parsed?.expectation).toBe('e')

    const withBadQuote = recordText(base).replace('expectation: e', 'expectation: "unterminated')
    const quoted = parseRecord('bad-quote', withBadQuote)
    expect(quoted?.expectation).toBe('"unterminated')

    expect(recordBody('没有 frontmatter 的正文')).toBeNull()
    expect(recordBody(recordText(base))).toBe('\nbody\n')
  })

  it('description 是合法 JSON 但与期望不一致 ⇒ description-mismatch', () => {
    const good = methodSkillText({ slug: 'm-1', expectation: '正常期望', body: '' })
    expect(methodSkillProblem(good.replace('"正常期望"', '"别的东西"'), 'm-1', '正常期望')).toBe('description-mismatch')
  })

  it('recordStampOf 与 cultivation-context 安全引用边缘分支', async () => {
    const { recordStampOf } = await import('../../../packages/company-pack/src/lib/cultivation/cultivation-record.ts')
    const { encodeContextToken, isSafeContextRef } = await import('../../../packages/company-pack/src/lib/cultivation/cultivation-context.ts')
    expect(recordStampOf('20260230-120000-ab12')).toBeNull()
    expect(recordStampOf('not-a-timestamp')).toBeNull()
    expect(isSafeContextRef('deliverable', '../escape')).toBe(false)
    expect(isSafeContextRef('deliverable', '/abs')).toBe(false)
    expect(isSafeContextRef('deliverable', 'a\\b')).toBe(false)
    expect(isSafeContextRef('deliverable', 'dir/file.md')).toBe(true)
    expect(isSafeContextRef('session', 'bad ref!')).toBe(false)
    expect(isSafeContextRef('unknown' as 'session', 'x')).toBe(false)
    const badCmds: unknown[] = [
      null,
      { v: 1, mode: 'correct', extra: 1, items: [] },
      { v: 2, mode: 'correct', items: [] },
      { v: 1, mode: 'bad', items: [] },
      { v: 1, mode: 'correct', targetRole: 'ceo', items: [] },
      { v: 1, mode: 'suggest', targetRole: 'ghost', items: [] },
      { v: 1, mode: 'correct', items: 'not-array' },
      { v: 1, mode: 'correct', items: [] },
      { v: 1, mode: 'correct', items: [null] },
      { v: 1, mode: 'correct', items: [{ kind: 'bad', ref: 'x' }] },
      { v: 1, mode: 'correct', items: [{ kind: 'deliverable', ref: 'a/b.md', turn: 0 }] },
      { v: 1, mode: 'correct', items: [{ kind: 'session', ref: 's1', turn: -1 }] },
      { v: 1, mode: 'correct', items: [{ kind: 'session', ref: 's1', label: 'a\u0000b' }] },
      { v: 1, mode: 'correct', items: [{ kind: 'session', ref: 's1', role: 'a\u0000b' }] },
      { v: 1, mode: 'correct', items: [{ kind: 'session', ref: 's1', parentSessionId: 'p1' }] },
      { v: 1, mode: 'correct', items: [{ kind: 'deliverable', ref: 'a/b.md', parentSessionId: 'p1', mode: 'one-shot' }] },
      { v: 1, mode: 'correct', items: [{ kind: 'session', ref: 's1', parentSessionId: 'bad!', mode: 'one-shot' }] },
      { v: 1, mode: 'correct', items: [{ kind: 'session', ref: 's1', parentSessionId: 'p1', mode: 'weird' }] },
    ]
    for (const bad of badCmds) expect(encodeContextToken(bad, 'en').ok).toBe(false)
  })
})
