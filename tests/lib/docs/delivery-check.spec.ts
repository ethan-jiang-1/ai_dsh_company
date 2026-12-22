/** delivery-check 判据的 keyless 回归（BUG-914/915）。 */
import { describe, expect, it } from 'vitest'
import { parseDeliveryRulesJson, validateDeliveryRules, type DeliveryRules } from '../../../packages/company-pack/src/lib/docs/delivery-check.ts'

// 负例留证 2026-12-21：BUG-914 —— documents:{sow:null} 抛 TypeError（应给结构化 bad-file）。
describe('BUG-914：delivery-rules 坏形状不抛 TypeError', () => {
  it('BUG-914：doc 为 null → bad-file problem 而非异常', () => {
    const rules = JSON.parse('{"documents":{"sow":null}}') as DeliveryRules
    const res = validateDeliveryRules(rules, () => ({ kind: 'missing' }))
    expect(res.ok).toBe(false)
    expect(res.problems).toEqual([{ code: 'bad-file', key: 'sow', value: 'null' }])
  })
})

// 负例留证 2026-12-21：BUG-915 —— 只查 drafts/ 前缀，drafts/../../kb/company.md 穿越通过。
describe('BUG-915：delivery-check 的 drafts 路径不许 ..', () => {
  it('BUG-915：drafts/../../kb/company.md 被拒（不调 readDraft）', () => {
    const calls: string[] = []
    const res = validateDeliveryRules(
      { documents: { sow: { file: 'drafts/../../kb/company.md' } } },
      (rel) => { calls.push(rel); return { kind: 'missing' } },
    )
    expect(res.ok).toBe(false)
    expect(res.problems[0]).toEqual({ code: 'bad-file', key: 'sow', value: 'drafts/../../kb/company.md' })
    expect(calls).toEqual([])
  })
})

// 负例留证 2026-12-23：BUG-1035 —— documents.constructor 命中 Object 原型导致 for..of 崩溃；字符串 requiredSections 逐字符迭代。
describe('BUG-1035：validateDeliveryRules 原型键与非数组 requiredSections 防护', () => {
  it('BUG-1035：documents.constructor 与非数组 requiredSections 不崩溃', () => {
    const res = validateDeliveryRules(
      { documents: { constructor: { file: 'drafts/a.md' } }, requiredSections: {} },
      () => ({ kind: 'text', text: '# Hi' }),
    )
    expect(res.ok).toBe(true)
    const nonArrRules = parseDeliveryRulesJson(JSON.stringify({
      documents: { doc: { file: 'drafts/a.md' } },
      requiredSections: { doc: 'abc' },
    }))
    expect(nonArrRules).not.toBeNull()
    const nonArr = validateDeliveryRules(nonArrRules!, () => ({ kind: 'text', text: '# Hi' }))
    expect(nonArr.ok).toBe(true)
    expect(nonArr.sections).toBe(0)
  })
})
