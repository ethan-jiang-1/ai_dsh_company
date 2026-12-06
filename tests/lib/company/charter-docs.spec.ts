/** V6.5 Slice 4：公司底牌、签字红线动态解析与跨盘未决计数纯函数单测（零硬编码政策数字）。 */
import { describe, expect, it } from 'vitest'
import {
  parseCompanyCharter,
  parsePolicyLines,
  parsePolicyLinesWithMeta,
  summarizeCrossWorkspacePending,
} from '../../../packages/company-pack/src/lib/company/charter-docs.ts'

describe('charter-docs · 公司底牌、红线摘要与跨工作区未决计数', () => {
  it('解析 company.md YAML frontmatter 与 sample: true / false 标记', () => {
    const sampleDoc = [
      '---',
      'company: Acme Corp (sample)',
      "productName: ''",
      'productType: business-software',
      'timeZone: Asia/Shanghai',
      'sample: true',
      '---',
      '# Company identity',
    ].join('\n')
    expect(parseCompanyCharter(sampleDoc)).toEqual({
      company: 'Acme Corp (sample)',
      productName: '',
      productType: 'business-software',
      timeZone: 'Asia/Shanghai',
      isSample: true,
    })

    const realDoc = [
      '---',
      'company: Northstar Systems',
      'productName: Northstar',
      'productType: hardware-software',
      'timeZone: UTC',
      'sample: false',
      '---',
    ].join('\n')
    expect(parseCompanyCharter(realDoc)).toEqual({
      company: 'Northstar Systems',
      productName: 'Northstar',
      productType: 'hardware-software',
      timeZone: 'UTC',
      isSample: false,
    })

    expect(parseCompanyCharter('')).toBeNull()
    expect(parseCompanyCharter('# No frontmatter')).toBeNull()
  })

  it('动态提取 policy-lines.md 一级红线条目并跳过注释与代码块', () => {
    const doc = [
      '# Policy lines',
      '> Deployment config only.',
      '',
      '- **Margin guardrail**: project margin below **34%** requires CFO + CEO sign-off.',
      '- **Discount guardrail**：discount deeper than **12%** requires dual approval.',
      '  indented detail line should not become a top-level rule.',
      '```md',
      '- **Inside fence**: ignored.',
      '```',
      '- **Parallel cap**: **6** active projects maximum.',
    ].join('\n')
    expect(parsePolicyLines(doc)).toEqual([
      { label: 'Margin guardrail', detail: 'project margin below 34% requires CFO + CEO sign-off.' },
      { label: 'Discount guardrail', detail: 'discount deeper than 12% requires dual approval.' },
      { label: 'Parallel cap', detail: '6 active projects maximum.' },
    ])
    expect(parsePolicyLines(null)).toEqual([])
  })

  it('跨工作区未决计数严格排除当前工作区、完成回执与已归档/排除会话（不串账）', () => {
    const byId = {
      's-cur': { cwd: '/ws/alpha' },
      's-other-1': { cwd: '/ws/beta' },
      's-other-2': { cwd: '/ws/beta' },
      's-other-3': { cwd: '/ws/gamma' },
      's-other-sub': { parentId: 's-other-3' },
      's-archived': { cwd: '/ws/delta' },
    }
    const items = [
      { kind: 'approval' as const, sessionId: 's-cur', id: 'a1', what: 'Current ws', since: 1 },
      { kind: 'approval' as const, sessionId: 's-other-1', id: 'a2', what: 'Beta 1', since: 2 },
      { kind: 'question' as const, sessionId: 's-other-2', id: 'q1', what: 'Beta 2', since: 3 },
      { kind: 'approval' as const, sessionId: 's-other-3', id: 'a3', what: 'Gamma 1', since: 4 },
      { kind: 'question' as const, sessionId: 's-other-sub', id: 'q2', what: 'Gamma subagent', since: 5 },
      { kind: 'completion' as const, sessionId: 's-other-3', id: 'c1', what: 'Done', since: 6 },
      { kind: 'approval' as const, sessionId: 's-archived', id: 'a4', what: 'Archived', since: 7 },
    ]
    expect(summarizeCrossWorkspacePending(items, byId, '/ws/alpha', new Set(['s-archived']))).toEqual({
      otherWorkspaces: 2,
      pendingCount: 4,
    })
    expect(summarizeCrossWorkspacePending(items, byId, undefined)).toEqual({
      otherWorkspaces: 0,
      pendingCount: 0,
    })

    // 回归：item.cwd 兜底（byId 暂缺时仍不漏算异盘未决）
    expect(summarizeCrossWorkspacePending(
      [{ kind: 'approval', sessionId: 's-missing-from-byid', cwd: '/ws/epsilon' }],
      byId,
      '/ws/alpha',
    )).toEqual({
      otherWorkspaces: 1,
      pendingCount: 1,
    })
  })

  it('V6.5 复审回归：YAML 行尾注释/引号复用 yamlScalar，policy-lines 兼容中文加粗内冒号、* 列表与上限截断诚实回报', () => {
    const withComments = [
      '---',
      'company: "Acme Corp" # primary',
      'productName: <placeholder>',
      'productType: "business-software" # default',
      'sample: true # remove after setup',
      '---',
    ].join('\n')
    expect(parseCompanyCharter(withComments)).toEqual({
      company: 'Acme Corp',
      productName: '',
      productType: 'business-software',
      timeZone: '',
      isSample: true,
    })

    const policyBullets = [
      '- **毛利线：** 低于 34% 须双签',
      '* **Discount cap**: over 12% needs CFO',
      '- **纯加粗段落** 无冒号不应误判成红线',
      ...Array.from({ length: 26 }, (_, i) => `- **Rule ${String(i + 1)}**: detail ${String(i + 1)}`),
    ].join('\n')
    const parsed = parsePolicyLinesWithMeta(policyBullets)
    expect(parsed.truncated).toBe(true)
    expect(parsed.items[0]).toEqual({ label: '毛利线', detail: '低于 34% 须双签' })
    expect(parsed.items[1]).toEqual({ label: 'Discount cap', detail: 'over 12% needs CFO' })
    expect(parsed.items.some(item => item.label === '纯加粗段落')).toBe(false)
  })
})
