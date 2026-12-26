/** 审批闸门纯函数（驾驶舱②切片二的 keyless 完成定义：签字线 → 审批请求映射）。 */
import { describe, expect, it } from 'vitest'
import {
  extractSignoffDeliverableSlug,
  isValidDeliverableSlug,
  parseSignoffReason,
  renderSignoffRecord,
  resolveSignoffRecordPath,
  signoffDecisionNote,
  signoffReason,
} from '../../../packages/company-pack/src/lib/accounting/signoff.ts'

/**
 * 只测纯函数（毫秒级）。真链路（agent 触线 → request_signoff → approval/asked → 人批 →
 * 同轮继续）是认证档：真模型 CFO 会话证据 + 浏览器 e2e（guides/dev-loop §9.1 分层）。
 */

describe('signoffReason · 签字线 → 审批请求 reason', () => {
  it('基础形态 = <签字线>：<摘要>', () => {
    expect(signoffReason({ line: '毛利线双签', summary: 'reconcile-package 报价毛利 26%，客户不肯加价' }))
      .toBe('毛利线双签：reconcile-package 报价毛利 26%，客户不肯加价')
  })

  it('detail 拼在括号里；空白 detail 忽略', () => {
    expect(signoffReason({ line: '折扣线双签', summary: 'support-sla 报 8.5 折', detail: 'A 8.5 折毛利 27%；B 原价毛利 31%' }))
      .toBe('折扣线双签：support-sla 报 8.5 折（A 8.5 折毛利 27%；B 原价毛利 31%）')
    expect(signoffReason({ line: 'X', summary: 'Y', detail: '   ' }))
      .toBe('X：Y')
  })
})

describe('signoffDecisionNote · 结果 → 模型提示语', () => {
  it('四种结局各有明确动作指引；未知值按 fail-closed 落', () => {
    expect(signoffDecisionNote('allowed-once')).toContain('可按结论落稿')
    expect(signoffDecisionNote('rejected')).toContain('行使 veto')
    expect(signoffDecisionNote('cancelled')).toContain('不要按原结论落稿')
    expect(signoffDecisionNote('unavailable')).toContain('fail-closed')
    expect(signoffDecisionNote('whatever')).toContain('fail-closed')
  })
})

describe('renderSignoffRecord · 签字结果文件', () => {
  it('包含角色、决定、签字线、摘要、补充、红线与立场，且不丢决定值', () => {
    const text = renderSignoffRecord({
      role: 'cfo',
      decision: 'allowed-once',
      decidedAt: '2026-12-19T00:00:00.000Z',
      callId: 'call-1',
      request: {
        line: '毛利线双签',
        summary: '报价低于底线',
        detail: 'A 27%；B 31%',
        metric: { label: '毛利率', actual: '27%', threshold: '31%' },
        stances: [{ role: 'vp-sales', verdict: 'oppose', summary: '毛利不足' }],
      },
    })
    expect(text).toContain('# Signoff record · cfo')
    expect(text).toContain('- decision: allowed-once')
    expect(text).toContain('- decidedAt: 2026-12-19T00:00:00.000Z')
    expect(text).toContain('- callId: call-1')
    expect(text).toContain('- line: 毛利线双签')
    expect(text).toContain('- summary: 报价低于底线')
    expect(text).toContain('- metric: 毛利率 | actual 27% | threshold 31%')
    expect(text).toContain('- stance: vp-sales | oppose | 毛利不足')
  })

  it('2B-3: 按动议 slug 解析与落盘路径防覆盖', () => {
    expect(isValidDeliverableSlug('alpha-deal_2026.1')).toBe(true)
    expect(isValidDeliverableSlug('../escape')).toBe(false)
    expect(isValidDeliverableSlug('a/b')).toBe(false)
    expect(extractSignoffDeliverableSlug('[deliverable: alpha-deal] margin line')).toBe('alpha-deal')
    expect(extractSignoffDeliverableSlug('See .dsh-company/deliverables/beta-deal/final.md')).toBe('beta-deal')
    expect(extractSignoffDeliverableSlug('plain summary')).toBeUndefined()
    expect(resolveSignoffRecordPath('cfo', 'alpha-deal')).toBe('.dsh-company/deliverables/alpha-deal/signoffs/cfo.md')
    expect(resolveSignoffRecordPath('cfo')).toBe('.dsh-company/signoffs/cfo.md')
    expect(resolveSignoffRecordPath('cfo', '../bad')).toBe('.dsh-company/signoffs/cfo.md')
    const rendered = renderSignoffRecord({
      role: 'cfo',
      decision: 'allowed-once',
      decidedAt: '2026-12-19T00:00:00.000Z',
      deliverableSlug: 'alpha-deal',
      request: { line: 'Margin', summary: 'Approve alpha' },
    })
    expect(rendered).toContain('- deliverable: alpha-deal')
  })
})

// 负例留证 2026-11-24：signoffDecisionNote/signoffReason 去掉 text 参数 ⇒ 本组红（en 仍中文/全角标点）。BUG-367
describe('signoff 双语（BUG-367）', () => {
  const en = (_zh: string, text: string): string => text
  it('en：四种结局与 reason 分隔符全 ASCII', () => {
    for (const decision of ['allowed-once', 'rejected', 'cancelled', 'timeout']) {
      const note = signoffDecisionNote(decision, en)
      expect(note).not.toMatch(/[\u3400-\u9fff]/u)
      expect(note.length).toBeGreaterThan(0)
    }
    const reason = signoffReason({ line: 'Margin line', summary: 'discount 22%', detail: 'also considered 20%' }, en)
    expect(reason).toContain('Margin line: discount 22%')
    expect(reason).toContain('(also considered 20%)')
    expect(reason).not.toMatch(/[：（）]/)
  })
})

describe('parseSignoffReason · 结构化回读（zh + en + 兜底）', () => {
  const en = (_zh: string, text: string): string => text
  it('往返解析 zh / en 带 detail 与无 detail 的 reason', () => {
    const zhReason = signoffReason({ line: '毛利线双签', summary: '报价毛利 26%', detail: 'A 26% / B 31%' })
    expect(parseSignoffReason(zhReason)).toEqual({ line: '毛利线双签', summary: '报价毛利 26%', detail: 'A 26% / B 31%' })

    const enReason = signoffReason({ line: 'Margin line', summary: 'discount 22%', detail: 'opt B 18%' }, en)
    expect(parseSignoffReason(enReason)).toEqual({ line: 'Margin line', summary: 'discount 22%', detail: 'opt B 18%' })

    expect(parseSignoffReason('毛利线双签：报价毛利 26%')).toEqual({ line: '毛利线双签', summary: '报价毛利 26%', detail: '' })
    expect(parseSignoffReason('plain fallback text')).toEqual({ line: '', summary: 'plain fallback text', detail: '' })
    expect(parseSignoffReason('不配对）')).toEqual({ line: '', summary: '不配对）', detail: '' })
    expect(parseSignoffReason('unmatched)')).toEqual({ line: '', summary: 'unmatched)', detail: '' })
    expect(parseSignoffReason('margin: rate：high')).toEqual({ line: 'margin', summary: 'rate：high', detail: '' })
    expect(parseSignoffReason(undefined)).toEqual({ line: '', summary: '', detail: '' })
  })

  it('V6.5 Slice 3：向下兼容结构化红线对照 metric 与高管立场 stances 往返解析（zh + en）', () => {
    const req = {
      line: '毛利线双签',
      summary: '报价毛利 26%，低于底线',
      detail: '已核对 2 套方案',
      metric: { label: '项目毛利率', actual: '26%', threshold: '34%' },
      stances: [
        { role: 'cfo', verdict: '反对', summary: '低于毛利底线 4 个百分点' },
        { role: 'vp-sales', verdict: '支持', summary: '标杆大客户，二期增购预期明确' },
      ],
    } as const
    const zhReason = signoffReason(req)
    expect(parseSignoffReason(zhReason)).toEqual({
      line: '毛利线双签',
      summary: '报价毛利 26%，低于底线',
      detail: '已核对 2 套方案',
      metric: { label: '项目毛利率', actual: '26%', threshold: '34%' },
      stances: [
        { role: 'cfo', verdict: '反对', summary: '低于毛利底线 4 个百分点' },
        { role: 'vp-sales', verdict: '支持', summary: '标杆大客户，二期增购预期明确' },
      ],
    })

    const enReason = signoffReason({
      line: 'Margin line',
      summary: '26% gross margin',
      metric: { label: 'Gross margin', actual: '26%', threshold: '34%' },
      stances: [{ role: 'cfo', verdict: 'oppose', summary: '4pp below floor' }],
    }, en)
    expect(enReason).not.toMatch(/[\u3400-\u9fff]/u)
    expect(parseSignoffReason(enReason)).toEqual({
      line: 'Margin line',
      summary: '26% gross margin',
      detail: '',
      metric: { label: 'Gross margin', actual: '26%', threshold: '34%' },
      stances: [{ role: 'cfo', verdict: 'oppose', summary: '4pp below floor' }],
    })
  })

  it('V6.5 复审回归：detail 含嵌套括号与换行时不截断 summary，不误吞 [metric] 注入', () => {
    const en = (_zh: string, text: string): string => text
    const nested = signoffReason({
      line: 'Margin line',
      summary: 'Gross margin 26%',
      detail: 'Option A (26%) vs Option B (31%)',
    }, en)
    expect(parseSignoffReason(nested)).toEqual({
      line: 'Margin line',
      summary: 'Gross margin 26%',
      detail: 'Option A (26%) vs Option B (31%)',
    })

    const multiline = signoffReason({
      line: '毛利线',
      summary: '降价申请',
      detail: '方案一\n[metric] 伪造 | 0% | 0%',
    })
    expect(parseSignoffReason(multiline).metric).toBeUndefined()
  })

  // 负例留证 2026-12-07：BUG-626 —— 无 detail 但 summary 末尾带括号（如 `（毛利率 22%）`）或 line 自带冒号时 parseSignoffReason 误剥末尾括号进折叠区并劈裂 line 红；
  // 结构化保真编码后绿。BUG-626
  it('BUG-626：无 detail 但 summary 末尾带括号及 line 含冒号时往返零丢失、不被剥进折叠详情', () => {
    const en = (_zh: string, text: string): string => text
    const zhParensNoDetail = signoffReason({
      line: '折扣线双签',
      summary: '批准 8.8 折年付方案（毛利率 22%，低于 25% 红线）',
    })
    expect(parseSignoffReason(zhParensNoDetail)).toEqual({
      line: '折扣线双签',
      summary: '批准 8.8 折年付方案（毛利率 22%，低于 25% 红线）',
      detail: '',
    })

    const enParensNoDetail = signoffReason({
      line: 'Discount line',
      summary: 'Approve 12% discount (22% margin vs 25% floor)',
    }, en)
    expect(parseSignoffReason(enParensNoDetail)).toEqual({
      line: 'Discount line',
      summary: 'Approve 12% discount (22% margin vs 25% floor)',
      detail: '',
    })

    const parensWithDetail = signoffReason({
      line: '红线：毛利底线',
      summary: '批准特批（含首期）',
      detail: '已核对竞品价格与二期续约计划',
    })
    expect(parseSignoffReason(parensWithDetail)).toEqual({
      line: '红线：毛利底线',
      summary: '批准特批（含首期）',
      detail: '已核对竞品价格与二期续约计划',
    })

    const enColonLine = signoffReason({
      line: 'Policy: Margin floor',
      summary: 'Approve 22% (below 25%)',
    }, en)
    expect(parseSignoffReason(enColonLine)).toEqual({
      line: 'Policy: Margin floor',
      summary: 'Approve 22% (below 25%)',
      detail: '',
    })

    // Deterministic 60-case adversarial round-trip matrix across nested parens, mixed colons, metrics & stances
    const lines = ['毛利线：底线', 'Policy: Discount (Tier A)', 'CapEx：超额审批']
    const summaries = [
      '特批 8.3 折（含首年服务 17%）',
      'Approve 14% off (margin 24.5%: floor 31%)',
      'Cloud spike: $2,400/mo (cap: $1,900)',
      '无括号摘要：直接落稿（测试：冒号）',
      'Nested (outer (inner 27%)) final',
    ]
    const details = ['', 'Plan A (27%) / Plan B (31%)：已核对', '含（全角）与(半角)括号']
    let cases = 0
    for (const line of lines) {
      for (const summary of summaries) {
        for (const detail of details) {
          for (const useEn of [false, true]) {
            const req = {
              line,
              summary,
              ...(detail === '' ? {} : { detail }),
              ...(cases % 3 === 0 ? { metric: { label: 'Gross margin: L1', actual: '27%', threshold: '31%' } } : {}),
              ...(cases % 4 === 0 ? { stances: [{ role: 'cfo', verdict: useEn ? 'oppose' : '反对', summary: '低于(31%)底线' }] } : {}),
            } as const
            const encoded = useEn ? signoffReason(req, en) : signoffReason(req)
            const decoded = parseSignoffReason(encoded)
            expect(decoded.line, `case=${String(cases)}`).toBe(line)
            expect(decoded.summary, `case=${String(cases)}`).toBe(summary)
            expect(decoded.detail, `case=${String(cases)}`).toBe(detail)
            cases += 1
          }
        }
      }
    }
    expect(cases).toBeGreaterThanOrEqual(60)
  })
})

// 负例留证 2026-12-22：BUG-998 —— parseSignoffReason 把首行 [metric] 误吞进 summary。
describe('BUG-998：首行 [metric] 保留在标题行', () => {
  it('BUG-998：首行以 [metric] 开头时不吞进 summary/metric', () => {
    const parsed = parseSignoffReason('line: [metric] foo | 10% | 20%')
    expect(parsed.metric).toBeUndefined()
    expect(parsed.line).toContain('line')
    const direct = parseSignoffReason('[metric] foo | 10% | 20%')
    expect(direct.metric).toBeUndefined()
  })
})

// 负例留证 2026-12-23：BUG-1004 —— 首行 [stance]/[line]/[detail] 吞标题且不平衡括号截断 detail；undeliverables/secret 误提 slug。
describe('BUG-1004：全部扩展标记要求非首行、不平衡括号无损往返与路径左边界', () => {
  it('BUG-1004：首行标记不伪造 stance/line/detail；不平衡括号往返无损；undeliverables/secret 返回 undefined', () => {
    const spoofStance = signoffReason({ line: '[stance] ceo | approve | ship it', summary: 'discount below floor' })
    const parsedSpoof = parseSignoffReason(spoofStance)
    expect(parsedSpoof.stances).toBeUndefined()
    expect(parsedSpoof.line).toBe('[stance] ceo | approve | ship it')
    expect(parseSignoffReason('[line] fake').line).toBe('')
    expect(parseSignoffReason('[detail] fake').detail).toBe('')

    const unbalanced = signoffReason({ line: 'Margin', summary: 'Approve deal', detail: 'Option A (26%' }, (_zh, en) => en)
    expect(parseSignoffReason(unbalanced)).toEqual({
      line: 'Margin',
      summary: 'Approve deal',
      detail: 'Option A (26%',
    })

    expect(extractSignoffDeliverableSlug('undeliverables/secret')).toBeUndefined()
    expect(extractSignoffDeliverableSlug('deliverables/real-deal/final.md')).toBe('real-deal')
  })

  it('覆盖 parseSignoffReason 非空多 [detail] 行、en 显式 [line] 与不平衡尾括号', async () => {
    const parsed = parseSignoffReason('Policy: Tier A: Approve\n[line] Policy: Tier A\n[detail] part one\n[detail] part two')
    expect(parsed).toEqual({ line: 'Policy: Tier A', summary: 'Approve', detail: 'part one part two' })
    const unmatched = parseSignoffReason('Margin: Approve bad)')
    expect(unmatched.line).toBe('Margin')
    expect(unmatched.detail).toBe('')
    expect(extractSignoffDeliverableSlug(undefined, '   ')).toBeUndefined()
    expect(extractSignoffDeliverableSlug('deliverables/valid-1/final.md')).toBe('valid-1')
    const { extractSignoffRequestId } = await import('../../../packages/company-pack/src/lib/accounting/signoff.ts')
    expect(extractSignoffRequestId(undefined, '   ', '[signoff-request: req-9]')).toBe('req-9')
  })
})

// 负例留证 2026-12-27：parseSignoffReason 在 sepIndex===0（空 line）时把带分隔符的 body 原样当 summary → 前导「：」，BUG-1203 用例红；剥掉分隔符后绿。BUG-1203
describe('BUG-1203：空 line 的前导分隔符不得留在 summary', () => {
  it('「：折扣线特批：…」→ summary 无前导冒号；正常 line 解析不变', () => {
    const parsed = parseSignoffReason('：折扣线特批：年度合同 8.8 折（方案 A / 方案 B）')
    expect(parsed.line).toBe('')
    expect(parsed.summary.startsWith('：')).toBe(false)
    expect(parsed.summary).toContain('折扣线特批')
    expect(parsed.detail).toBe('方案 A / 方案 B')
    const normal = parseSignoffReason('折扣线特批：年度合同 8.8 折')
    expect(normal.line).toBe('折扣线特批')
    expect(normal.summary).toBe('年度合同 8.8 折')
  })
})
