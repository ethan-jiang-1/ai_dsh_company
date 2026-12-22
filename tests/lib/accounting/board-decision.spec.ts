/** V6.5 Slice 3 闸门 A：董事会分歧决策元数据解析与零误劫持纯函数单测。 */
import { describe, expect, it } from 'vitest'
import {
  formatBoardDecisionDetail,
  formatBoardDecisionQuestion,
  parseBoardDecisionMeta,
  parseStanceKind,
} from '../../../packages/company-pack/src/lib/accounting/board-decision.ts'

describe('board-decision · 严格解析与普通提问零劫持', () => {
  it('往返解析 board-decision fenced JSON（含红线对照、高管立场与补充说明）', () => {
    const detail = formatBoardDecisionDetail({
      topic: '企业版年度定价方案',
      metrics: [
        { label: '毛利率', actual: '26%', threshold: '34%', tone: 'danger' },
        { label: '回款周期', actual: '30 天', threshold: '45 天', tone: 'ok' },
      ],
      stances: [
        { role: 'cfo', stance: 'oppose', label: '反对', summary: '毛利低于红线 4 个百分点。' },
        { role: 'vp-sales', stance: 'support', label: '支持', summary: '可拿下标杆客户并带动后续增购。' },
      ],
      notes: '需董事长定夺是否给一次性特批或要求客户分期。',
    })
    const parsed = parseBoardDecisionMeta({ id: 'q1', question: '请选择定价路径', detail })
    expect(parsed).toEqual({
      topic: '企业版年度定价方案',
      metrics: [
        { label: '毛利率', actual: '26%', threshold: '34%', tone: 'danger' },
        { label: '回款周期', actual: '30 天', threshold: '45 天', tone: 'ok' },
      ],
      stances: [
        { role: 'cfo', roleId: 'cfo', stance: 'oppose', label: '反对', summary: '毛利低于红线 4 个百分点。' },
        { role: 'vp-sales', roleId: 'vp-sales', stance: 'support', label: '支持', summary: '可拿下标杆客户并带动后续增购。' },
      ],
      notes: '需董事长定夺是否给一次性特批或要求客户分期。',
    })
  })

  it('支持显式 <!-- company-board-decision --> 行协议', () => {
    const detail = [
      '<!-- company-board-decision -->',
      'topic: Q4 渠道返点政策',
      'metric: 渠道折扣 | 8.2 折 | 8.8 折 | warn',
      'stance: cfo | oppose | 财务风控 | 折让过深将拉低季度现金流。',
      'stance: vp-sales | caution | 附条件 | 若签约满两年可接受。',
      '额外背景：大客户本周五截止。',
    ].join('\n')
    const parsed = parseBoardDecisionMeta({ id: 'q2', detail })
    expect(parsed).toEqual({
      topic: 'Q4 渠道返点政策',
      metrics: [{ label: '渠道折扣', actual: '8.2 折', threshold: '8.8 折', tone: 'warn' }],
      stances: [
        { role: 'cfo', roleId: 'cfo', stance: 'oppose', label: '财务风控', summary: '折让过深将拉低季度现金流。' },
        { role: 'vp-sales', roleId: 'vp-sales', stance: 'caution', label: '附条件', summary: '若签约满两年可接受。' },
      ],
      notes: '额外背景：大客户本周五截止。',
    })
  })

  it('严格拒绝普通 ask_user_question、plan-review、空结构与畸形 JSON（零误劫持）', () => {
    expect(parseBoardDecisionMeta(null)).toBeNull()
    expect(parseBoardDecisionMeta({ id: 'q1', question: '你要什么颜色？' })).toBeNull()
    expect(parseBoardDecisionMeta({ id: 'q1', detail: '普通说明文案，没有结构化标记。' })).toBeNull()
    expect(parseBoardDecisionMeta({ id: 'q1', detail: '```json\n{"metrics":[{"label":"A","actual":"1"}]}\n```' })).toBeNull()
    expect(parseBoardDecisionMeta({ id: 'q1', detail: '```board-decision\n{invalid json\n```' })).toBeNull()
    expect(parseBoardDecisionMeta({ id: 'q1', detail: '```board-decision\n{"metrics":[],"stances":[]}\n```' })).toBeNull()
    const validDetail = formatBoardDecisionDetail({
      metrics: [{ label: 'M', actual: '1' }],
      stances: [],
    })
    expect(parseBoardDecisionMeta({ id: 'p1', detail: validDetail, intent: { kind: 'plan-review' } })).toBeNull()
  })

  it('真 DSH tool-ask-user 输出形态（无 detail，元数据嵌在 question 字段）正常解析并剥离原始 JSON/标记为 cleanQuestion', () => {
    const questionText = formatBoardDecisionQuestion('请董事长拍板企业版续约折扣路径：', {
      topic: '企业版续约定价',
      metrics: [{ label: '毛利率', actual: '26%', threshold: '34%', tone: 'danger' }],
      stances: [{ role: 'cfo', stance: 'oppose', label: '反对', summary: '低于毛利底线。' }],
    })
    // 真实 vendor/dsh tool-ask-user / questionsOf 仅透传 { id, question, header, options, multiSelect }，无 detail 字段
    const parsed = parseBoardDecisionMeta({ id: 'q-live', question: questionText })
    expect(parsed).toEqual({
      topic: '企业版续约定价',
      metrics: [{ label: '毛利率', actual: '26%', threshold: '34%', tone: 'danger' }],
      stances: [{ role: 'cfo', roleId: 'cfo', stance: 'oppose', label: '反对', summary: '低于毛利底线。' }],
      cleanQuestion: '请董事长拍板企业版续约折扣路径：',
    })

    // HTML marker 嵌在 question 字段同样返回 cleanQuestion
    const markedQuestion = [
      '请确认渠道返点特批方案',
      '<!-- company-board-decision -->',
      'topic: 渠道返点',
      'metric: 返点率 | 12% | 10% | warn',
      'stance: vp-sales | support | 支持 | 带动续约',
    ].join('\n')
    const parsedMarked = parseBoardDecisionMeta({ id: 'q-marked', question: markedQuestion })
    expect(parsedMarked?.cleanQuestion).toBe('请确认渠道返点特批方案')
    expect(parsedMarked?.topic).toBe('渠道返点')
    expect(parsedMarked?.metrics).toHaveLength(1)
    expect(parsedMarked?.stances).toHaveLength(1)
  })

  it('V6.5 复审回归：中文附条件/否定立场不误绿、formatBoardDecisionQuestion 保真 notes、全角分隔符兼容', () => {
    expect(parseStanceKind('附条件支持')).toBe('caution')
    expect(parseStanceKind('有条件支持')).toBe('caution')
    expect(parseStanceKind('不支持')).toBe('oppose')
    expect(parseStanceKind('不建议推进')).toBe('oppose')
    expect(parseStanceKind('不反对')).toBe('caution')
    expect(parseStanceKind('支持')).toBe('support')

    const withNotes = formatBoardDecisionQuestion('请拍板折扣', {
      topic: '折扣特批',
      metrics: [{ label: '毛利', actual: '27%', threshold: '34%', tone: 'warn' }],
      stances: [{ role: 'cfo', stance: 'caution', label: '附条件支持', summary: '需绑定二期增购条款' }],
      notes: '客户要求周五前回复。',
    })
    const parsed = parseBoardDecisionMeta({ id: 'q-notes', question: withNotes })
    expect(parsed?.cleanQuestion).toContain('请拍板折扣')
    expect(parsed?.cleanQuestion).toContain('客户要求周五前回复。')

    const fullwidthMarked = [
      '<!-- company-board-decision -->',
      'topic：渠道返点',
      'metric：返点率｜12%｜10%｜warning',
      'stance：cfo｜附条件支持｜须先收 50% 预付款',
      '请董事长确认返点方案',
    ].join('\n')
    const parsedFw = parseBoardDecisionMeta({ id: 'q-fw', question: fullwidthMarked })
    expect(parsedFw?.topic).toBe('渠道返点')
    expect(parsedFw?.metrics[0]?.tone).toBe('warn')
    expect(parsedFw?.stances[0]?.stance).toBe('caution')
    expect(parsedFw?.cleanQuestion).toBe('请董事长确认返点方案')
  })
})

// 负例留证 2026-12-22：BUG-998 —— parseStanceKind 把「无条件支持」「反对，除非满足条件」误判为 caution。
describe('BUG-998：parseStanceKind 否定与除非条件边界', () => {
  it('BUG-998：无条件支持 → support；反对，除非满足条件 → oppose；附条件支持 → caution', async () => {
    const { parseStanceKind } = await import('../../../packages/company-pack/src/lib/accounting/board-decision.ts')
    expect(parseStanceKind('无条件支持')).toBe('support')
    expect(parseStanceKind('反对，除非满足条件')).toBe('oppose')
    expect(parseStanceKind('不反对，除非满足条件')).toBe('caution')
    expect(parseStanceKind('附条件支持')).toBe('caution')
  })
})
