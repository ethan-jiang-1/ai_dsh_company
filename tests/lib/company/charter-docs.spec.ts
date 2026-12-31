/** V6.5 Slice 4：公司底牌、签字红线动态解析与跨盘未决计数纯函数单测（零硬编码政策数字）。 */
import { describe, expect, it } from 'vitest'
import {
  classifyPolicyLine,
  detectComplexPolicyLabels,
  extractPolicyDetailRaw,
  formatCharterBodyForDisplay,
  parseCompanyCharter,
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
      bodyMarkdown: '# Company identity',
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
    expect(parsePolicyLinesWithMeta(doc).items).toEqual([
      { label: 'Margin guardrail', detail: 'project margin below 34% requires CFO + CEO sign-off.' },
      { label: 'Discount guardrail', detail: 'discount deeper than 12% requires dual approval.' },
      { label: 'Parallel cap', detail: '6 active projects maximum.' },
    ])
    expect(parsePolicyLinesWithMeta(null)).toEqual({ items: [], total: 0, capped: 0, truncated: false })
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

    // 负例留证 2026-12-20：BUG-828 —— duty-* 会话常驻独立 duty-ws，不得被误统计为跨工作区待办（红）。
    expect(summarizeCrossWorkspacePending(
      [{ kind: 'question', sessionId: 'duty-abc-g1', cwd: '/duty-ws' }],
      { 'duty-abc-g1': { cwd: '/duty-ws' } },
      '/ws/alpha',
    )).toEqual({
      otherWorkspaces: 0,
      pendingCount: 0,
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
    expect(parsed.items).toHaveLength(24)
    expect(parsed.total).toBe(28)
    expect(parsed.capped).toBe(4)
    expect(parsed.items[0]).toEqual({ label: '毛利线', detail: '低于 34% 须双签' })
    expect(parsed.items[1]).toEqual({ label: 'Discount cap', detail: 'over 12% needs CFO' })
    expect(parsed.items.some(item => item.label === '纯加粗段落')).toBe(false)
  })

  // 负例留证 2026-12-07：BUG-592 —— parseCompanyCharter 仅认 YAML `---` frontmatter ⇒ 旧版中文键值对 `company.md`（公司名/产品名/样例）
  // 返回 null 导致 HQ 始终显示「尚未填写公司底牌」并漏出 Day 0 引导；本用例红；兼容旧版中文键值对后绿。
  it('BUG-592：兼容无 YAML frontmatter 的旧版中文键值对 company.md（含半角/全角冒号与样例标记）', () => {
    const legacyDoc = [
      '# 公司身份（部署配置——出厂样例）',
      '',
      '公司名: 星海样例公司',
      '产品名：星海协同平台',
      '产品类型: business-software',
      '时区: Asia/Shanghai',
      '样例: true',
      '',
      '> 公司名: 引用注释里的示例不应覆盖顶层配置',
      '```md',
      '公司名: 代码块里的示例不应覆盖顶层配置',
      '```',
      '公司名: 正文重复行不应覆盖首见配置',
    ].join('\n')
    expect(parseCompanyCharter(legacyDoc)).toMatchObject({
      company: '星海样例公司',
      productName: '星海协同平台',
      productType: 'business-software',
      timeZone: 'Asia/Shanghai',
      isSample: true,
    })
    expect(parseCompanyCharter(legacyDoc)?.bodyMarkdown).not.toContain('公司名: 星海样例公司')
    expect(parseCompanyCharter(legacyDoc)?.bodyMarkdown).toContain('# 公司身份（部署配置——出厂样例）')

    // 非布尔样例散文行与纯代码块/注释文档必须返回 null（防误判）；占位符值清空
    expect(parseCompanyCharter('公司名: <placeholder>\n产品名: ""\n样例: 否\n')).toEqual({
      company: '',
      productName: '',
      productType: '',
      timeZone: '',
      isSample: false,
    })
    expect(parseCompanyCharter('# 普通说明\n样例：见下文说明\n')).toBeNull()
    expect(parseCompanyCharter('```md\n公司名: 代码块内\n```\n> 公司名: 注释内\n')).toBeNull()
    expect(parseCompanyCharter('---\nignored line\nunknownKey: x\n---\n')).toBeNull()

    // 负例留证 2026-12-23：L1 盲审 Blocker 4 —— 嵌套键/block scalar 不覆写顶层，未闭合 frontmatter 拒收。
    expect(parseCompanyCharter('---\ncompany: "Real Corp"\nmetadata:\n  company: "Spoofed"\nnotes: |\n  company: Fake\n---\n')).toEqual({
      company: 'Real Corp',
      productName: '',
      productType: '',
      timeZone: '',
      isSample: false,
    })
    expect(parseCompanyCharter('---\ncompany: Broken Corp\nbody\n')).toBeNull()
    expect(parseCompanyCharter('公司名: "unclosed\n')).toBeNull()
    expect(summarizeCrossWorkspacePending(
      [{ kind: 'approval', sessionId: 'cyc-a' }],
      { 'cyc-a': { parentId: 'cyc-b' }, 'cyc-b': { parentId: 'cyc-a' } },
      '/ws/alpha',
    )).toEqual({ otherWorkspaces: 0, pendingCount: 0 })
  })

  it('classifyPolicyLine / detectComplexPolicyLabels / formatCharterBodyForDisplay：零注释协作分类、复杂多行条款识别与运维注释剥离', () => {
    expect(classifyPolicyLine({
      label: '毛利底线',
      detail: '项目毛利 < 34% → CFO 不签字；需 CFO + CEO 双签（走 request_signoff）。',
    })).toEqual({
      gate: 'signoff',
      roles: ['cfo', 'ceo'],
      primaryRole: 'cfo',
    })
    expect(classifyPolicyLine({
      label: '固定支出会签线',
      detail: '新增固定支出 ≥ $650/月 → CFO 会签 + CEO 签（文件层会签，不发起 request_signoff）。',
    })).toEqual({
      gate: 'cosign',
      roles: ['cfo', 'ceo'],
      primaryRole: 'cfo',
    })
    expect(classifyPolicyLine({
      label: 'Fixed-spend co-sign line',
      detail: 'new fixed spend >= $650/month -> CFO co-sign + CEO sign (file-layer co-sign, no request_signoff).',
    })).toEqual({
      gate: 'cosign',
      roles: ['cfo', 'ceo'],
      primaryRole: 'cfo',
    })
    expect(classifyPolicyLine({
      label: '基础设施预算',
      detail: '云 $3,200/月（SRE 管控）。',
    })).toEqual({
      gate: 'guardrail',
      roles: ['vp-eng'],
      primaryRole: 'vp-eng',
    })
    expect(classifyPolicyLine({
      label: '并行交付上限',
      detail: '6 个并行项目（PMO 3 人）；超出即 COO 接不住。',
    })).toEqual({
      gate: 'guardrail',
      roles: ['coo'],
      primaryRole: 'coo',
    })
    expect(classifyPolicyLine({
      label: '通用承诺线',
      detail: '所有对外书面承诺均须留档。',
    })).toEqual({
      gate: 'guardrail',
      roles: [],
      primaryRole: 'ceo',
    })

    const multiLineDoc = [
      '- **Parallel cap**: 6 active projects.',
      '- **Service bonus**: quarterly review with SoD.',
      '  - Operations submits delivery sheet.',
      '  - Finance verifies margin.',
    ].join('\n')
    const complex = detectComplexPolicyLabels(multiLineDoc)
    expect(complex.has('Service bonus')).toBe(true)
    expect(complex.has('Parallel cap')).toBe(false)

    const sampleOnlyNotes = '# 公司身份（部署配置——出厂样例）\n\n> 这是部署配置，不是产品源码（哈希判定）。'
    expect(formatCharterBodyForDisplay(sampleOnlyNotes)).toBe('')
    const customBody = '> 部署说明应隐藏\n\n我们是面向制造业的工业软件团队。'
    expect(formatCharterBodyForDisplay(customBody)).toBe('我们是面向制造业的工业软件团队。')

    // 样例退场后同一份只有骨架标题的正文也不能露出部署注释头（C8）。
    expect(formatCharterBodyForDisplay('# 公司身份（部署配置——出厂样例）')).toBe('')
    const rawDetail = '项目毛利 < **tier-A** → CFO + CEO 双签（走 `request_signoff`）。'
    const rawPolicyLine = `- **毛利底线**：${rawDetail}`
    expect(parsePolicyLinesWithMeta(rawPolicyLine).items[0]?.detail).toBe(
      '项目毛利 < tier-A → CFO + CEO 双签（走 `request_signoff`）。',
    )
    expect(extractPolicyDetailRaw(rawPolicyLine)).toBe(rawDetail)
  })
})
