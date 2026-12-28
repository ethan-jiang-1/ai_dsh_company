/** MRD/PRD 结构校验（keyless 纯逻辑；`/prd check` 的头注说明边界）。 */
// 负例留证 2026-11-14：拆掉 normalizeDocument → CRLF/BOM 用例红（BUG-152）
// 负例留证 2026-11-14：拆掉 fence 状态 → 围栏三条用例红（BUG-153）
// 负例留证 2026-11-14：拆掉 AC/slice 的 seen 集合 → 重号两条用例红（BUG-157）
// 负例留证 2026-11-14：去掉 scanDocument 的 HTML 注释状态 → 注释用例红（BUG-162）
// 负例留证 2026-11-14：去掉 slice 的 reqOwner 映射 → 跨 slice 用例红（BUG-164）
// 负例留证 2026-11-14：还原 splitTableRow 为 split('|') → 转义竖线用例红（BUG-165）
// 负例留证 2026-11-14：去掉 changeLog 的日期/作者校验 → 假日期用例红（BUG-166）
// 负例留证 2026-11-14：去掉 code span 状态 → 行内注释用例红（BUG-168）
// 负例留证 2026-11-14：还原转义顺序 → 双反斜杠用例红（BUG-172）
// 负例留证 2026-11-14：去掉注释掩码 → 注释 JSON 用例红（BUG-173）
// 负例留证 2026-11-14：还原整篇 json 正则 → 示例围栏被当账本例红（BUG-176）
// 负例留证 2026-11-14：去掉跨行 code span 状态 → 跨行标题用例红（BUG-181）
// 负例留证 2026-12-04：BUG-495/506 —— parsePrdSlices 改回 `/^-+$/`、readRequirementFields 遇空行 break、
// 或 parsePrdDocument 漏传 tr ⇒ 对齐分隔行/空行 AC/英文双语用例红；修复后绿。
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { extractJsonBlock, parsePrdDocument, parsePrdSlices, validateProductDocs } from '../../../packages/company-pack/src/lib/docs/prd-check.ts'
import { splitTableRow } from '../../../packages/company-pack/src/lib/docs/markdown-shape.ts'

const mrd = (overrides = {}) => JSON.stringify({
  mrd: {
    version: '0.1',
    status: 'draft',
    productType: 'project-services',
    opportunities: [{
      id: 'MR-001', title: '对账自动化', segment: '制造企业财务', buyer: 'CFO',
      pain: '人工对账', evidence: [{ kind: 'fact', source: '客户访谈 2026-10' }],
      alternatives: ['Excel'], competitors: ['大 SI'], value: '快且可维护',
      success: ['对账工时下降 50%'], confidence: 'medium', recommendation: 'go',
    }],
    openQuestions: [],
    ...overrides,
  },
}, null, 2)

const requirementSection = (overrides: {
  id?: string
  title?: string
  userStory?: string | null
  acceptance?: string
  source?: string
  traces?: string
  slice?: string
  type?: string
  priority?: string
  status?: string
  verification?: string
  dependsOn?: string
  changeLog?: string
} = {}): string => {
  const {
    id = 'REQ-001', title = '导入银行流水', userStory = '作为财务，我要导入流水，以便自动对账',
    acceptance = '  - AC-001-1\n    - given: 有流水文件\n    - when: 导入\n    - then: 生成对账草稿',
    source = '[MR-001]', traces = '[REQ-001]', slice = 'S1', type = 'functional', priority = 'P0',
    status = 'draft', verification = 'test', dependsOn = '[]', changeLog = '[]',
  } = overrides
  return [
    `### ${id} ${title}`,
    '',
    ...(userStory === null ? [] : [`- userStory: ${userStory}`]),
    '- acceptance:',
    acceptance,
    `- source: ${source}`,
    `- traces: ${traces}`,
    `- slice: ${slice}`,
    `- type: ${type}`,
    `- priority: ${priority}`,
    `- status: ${status}`,
    `- verification: ${verification}`,
    `- dependsOn: ${dependsOn}`,
    '- openQuestions: []',
    `- changeLog: ${changeLog}`,
    '',
  ].join('\n')
}

const prd = ({ slices = '| S1 | 最小端到端 | REQ-001 | 导出草稿 |', sections = requirementSection(), header = '---\nlayer: PRD\ndefinition: headings\n---\n', includeSlices = true } = {}): string => `${header}
# PRD
${includeSlices ? `
## Slices

| slice | Goal | Requirements (explicit ids) | Exit condition |
|---|---|---|---|
${slices}
` : ''}
## Requirements (definition point)

${sections}`

/** 旧形状（json-ledger）只读兼容样例。 */
const legacyPrd = (overrides = {}) => JSON.stringify({
  prd: {
    version: '0.1',
    status: 'draft',
    slices: [{ id: 'S1', goal: '最小端到端', requirements: ['REQ-001'] }],
    requirements: [{
      id: 'REQ-001', title: '导入银行流水', type: 'functional', priority: 'P0', status: 'draft',
      source: ['MR-001'], slice: 'S1', userStory: '作为财务，我要导入流水，以便自动对账',
      acceptance: [{ id: 'AC-001-1', given: '有流水文件', when: '导入', then: '生成对账草稿' }],
      dependsOn: [], verification: 'test', openQuestions: [], changeLog: [],
    }],
    ...overrides,
  },
}, null, 2)

const legacyDoc = (json: string) => `---\nlayer: PRD\ndefinition: json-ledger\n---\n\n\`\`\`json\n${json}\n\`\`\`\n`
const mrdDoc = (json: string) => `# MRD\n\n\`\`\`json\n${json}\n\`\`\`\n`

describe('extractJsonBlock', () => {
  it('取第一个 json 代码块；缺失/坏 JSON → 明确错误', () => {
    expect(extractJsonBlock(mrdDoc(mrd()))).toMatchObject({ ok: true })
    expect(extractJsonBlock('# 无块')).toMatchObject({ ok: false })
    const bad = extractJsonBlock('```json\n{nope}\n```')
    expect(bad).toMatchObject({ ok: false })
    if (!bad.ok) expect(bad.error).toContain('不可解析')
  })
})

describe('validateProductDocs（headings PRD）', () => {
  it('合法一对 → ok，计数正确', () => {
    const result = validateProductDocs(mrdDoc(mrd()), prd())
    expect(result.errors).toEqual([])
    expect(result).toMatchObject({ ok: true, mrdCount: 1, reqCount: 1, acCount: 1 })
  })

  it('硬件工程枚举直接可写：nonFunctional / demonstration / analysis / inspection 不判红', () => {
    expect(validateProductDocs(mrdDoc(mrd()), prd({ sections: requirementSection({ type: 'nonFunctional', verification: 'demonstration' }) })).errors).toEqual([])
    expect(validateProductDocs(mrdDoc(mrd()), prd({ sections: requirementSection({ verification: 'analysis' }) })).errors).toEqual([])
    expect(validateProductDocs(mrdDoc(mrd()), prd({ sections: requirementSection({ verification: 'inspection' }) })).errors).toEqual([])
  })

  it('REQ 定义小节：缺 userStory / 非法 type / 缺 AC 的 then / AC 号不跟父 REQ → 红', () => {
    expect(validateProductDocs(mrdDoc(mrd()), prd({ sections: requirementSection({ userStory: null }) })).errors.join())
      .toContain('userStory 缺失')
    expect(validateProductDocs(mrdDoc(mrd()), prd({ sections: requirementSection({ type: 'banana' }) })).errors.join())
      .toContain('type 必须是')
    expect(validateProductDocs(mrdDoc(mrd()), prd({ sections: requirementSection({ acceptance: '  - AC-001-1\n    - given: 有流水\n    - when: 导入' }) })).errors.join())
      .toContain('then 缺失')
    expect(validateProductDocs(mrdDoc(mrd()), prd({ sections: requirementSection({ acceptance: '  - AC-002-1\n    - given: g\n    - when: w\n    - then: t' }) })).errors.join())
      .toContain('与父 REQ 编号不一致')
  })

  it('REQ 重号 / 状态离开 draft 无 changeLog / changeLog 条目形状坏 → 红', () => {
    const duplicate = prd({ sections: `${requirementSection()}\n${requirementSection({ title: '重复' })}` })
    expect(validateProductDocs(mrdDoc(mrd()), duplicate).errors.join()).toContain('重号')
    expect(validateProductDocs(mrdDoc(mrd()), prd({ sections: requirementSection({ status: 'ready' }) })).errors.join())
      .toContain('changeLog')
    const badLog = prd({ sections: requirementSection({ changeLog: '\n  - 不是日期作者变更' }) })
    expect(validateProductDocs(mrdDoc(mrd()), badLog).errors.join()).toContain('changeLog 条目必须是')
  })

  it('changeLog 合法条目（日期 · 作者 · 变更）→ 通过', () => {
    const text = prd({ sections: requirementSection({ status: 'ready', changeLog: '\n  - 2026-11-13 · vp-eng · 修订验收口径' }) })
    expect(validateProductDocs(mrdDoc(mrd()), text).errors).toEqual([])
  })

  it('来源 MR 不存在 / slice 未列 REQ / slice 区间 / 依赖环 → 红', () => {
    expect(validateProductDocs(mrdDoc(mrd()), prd({ sections: requirementSection({ source: '[MR-999]' }) })).errors.join())
      .toContain('不存在的 MR')
    expect(validateProductDocs(mrdDoc(mrd()), prd({ sections: requirementSection({ slice: 'S2' }) })).errors.join())
      .toContain('不存在的 slice')
    expect(validateProductDocs(mrdDoc(mrd()), prd({ slices: '| S1 | 端到端 | REQ-001…REQ-003 | ok |' })).errors.join())
      .toContain('显式 REQ id')
    const cycleSections = `${requirementSection({ dependsOn: '[REQ-002]' })}\n${requirementSection({ id: 'REQ-002', title: '第二条', acceptance: '  - AC-002-1\n    - given: g\n    - when: w\n    - then: t', dependsOn: '[REQ-001]' })}`
    const cycleSlices = '| S1 | 端到端 | REQ-001, REQ-002 | ok |'
    expect(validateProductDocs(mrdDoc(mrd()), prd({ slices: cycleSlices, sections: cycleSections })).errors.join())
      .toContain('依赖环')
  })

  it('缺 Slices 表 / 缺 definition 头 / 缺定义小节 → 红', () => {
    expect(validateProductDocs(mrdDoc(mrd()), prd({ includeSlices: false })).errors.join()).toContain('## Slices')
    expect(validateProductDocs(mrdDoc(mrd()), prd({ header: '' })).errors.join()).toContain('definition')
    expect(validateProductDocs(mrdDoc(mrd()), prd({ sections: '' })).errors.join()).toContain('没有 `### REQ-###` 定义小节')
  })

  it('MRD 机会缺证据 / 非法 confidence → 红', () => {
    interface MrdShape { mrd: { opportunities: Array<{ evidence: unknown[]; confidence: string }> } }
    const m = JSON.parse(mrd()) as MrdShape
    m.mrd.opportunities[0]!.evidence = []
    expect(validateProductDocs(mrdDoc(JSON.stringify(m)), prd()).errors.join()).toContain('evidence')
    const c = JSON.parse(mrd()) as MrdShape
    c.mrd.opportunities[0]!.confidence = 'medium-low'
    expect(validateProductDocs(mrdDoc(JSON.stringify(c)), prd()).errors.join()).toContain('confidence')
  })
})

describe('旧形状兼容（json-ledger，只读）', () => {
  it('旧 PRD 仍按旧 schema 校验通过', () => {
    const result = validateProductDocs(mrdDoc(mrd()), legacyDoc(legacyPrd()))
    expect(result.errors).toEqual([])
    expect(result).toMatchObject({ ok: true, reqCount: 1, acCount: 1 })
  })

  it('旧 PRD 的错误照旧报（枚举/断链不因迁移静默）', () => {
    interface LegacyPrdShape { prd: { requirements: Array<{ verification: string; source: string[] }> } }
    const bad = JSON.parse(legacyPrd()) as LegacyPrdShape
    bad.prd.requirements[0]!.verification = 'demonstration'
    expect(validateProductDocs(mrdDoc(mrd()), legacyDoc(JSON.stringify(bad))).errors.join()).toContain('verification 必须是 test|demo|review')
    const dangling = JSON.parse(legacyPrd()) as LegacyPrdShape
    dangling.prd.requirements[0]!.source = ['MR-999']
    expect(validateProductDocs(mrdDoc(mrd()), legacyDoc(JSON.stringify(dangling))).errors.join()).toContain('不存在的 MR')
  })
})

describe('随包模板与校验器同源', () => {
  it('content/templates/{mrd,prd}.md 的示例可直接通过 validateProductDocs', () => {
    const template = (name: string) => readFileSync(join(ROOT, 'packages/company-pack/content/templates', name), 'utf8')
    const result = validateProductDocs(template('mrd.md'), template('prd.md'))
    expect(result.errors).toEqual([])
    expect(result).toMatchObject({ ok: true, mrdCount: 1, reqCount: 1, acCount: 1 })
  })

  it('PRD 模板不再带 JSON 账本；定义点是小节标题', () => {
    const text = readFileSync(join(ROOT, 'packages/company-pack/content/templates/prd.md'), 'utf8')
    expect(text).not.toContain('```json')
    expect(text).toContain('definition: headings')
    expect(text).toMatch(/^### REQ-\d{3} /m)
  })
})

describe('来源 MR 的判词边界', () => {
  it('no-go 不得进 PRD；defer 不得进 P0；defer 进 P2 可过', () => {
    const parsedMrd = JSON.parse(mrd()) as { mrd: { opportunities: Array<Record<string, unknown>> } }
    const base = parsedMrd.mrd.opportunities[0]!
    const noGo = mrd({ opportunities: [{ ...base, recommendation: 'no-go' }] })
    expect(validateProductDocs(mrdDoc(noGo), prd()).errors.join()).toContain('no-go')
    const defer = mrd({ opportunities: [{ ...base, recommendation: 'defer' }] })
    expect(validateProductDocs(mrdDoc(defer), prd()).errors.join()).toContain('defer')
    expect(validateProductDocs(mrdDoc(defer), prd({ sections: requirementSection({ priority: 'P2' }) })).errors).toEqual([])
  })
})

describe('数组字段不得内联成标量', () => {
  it('source 空 / dependsOn 指向不存在 → 红', () => {
    expect(validateProductDocs(mrdDoc(mrd()), prd({ sections: requirementSection({ source: '[]' }) })).errors.join())
      .toContain('source 不能为空')
    expect(validateProductDocs(mrdDoc(mrd()), prd({ sections: requirementSection({ dependsOn: 'REQ-999' }) })).errors.join())
      .toContain('不存在的 REQ')
  })
})

describe('平台文本形状（BUG-152：BOM / CRLF）', () => {
  it('LF / CRLF / BOM+CRLF 三种编码 → 同判 ok、同计数，错误文本不指向内容缺失', () => {
    const base = validateProductDocs(mrdDoc(mrd()), prd())
    expect(base).toMatchObject({ ok: true, reqCount: 1, acCount: 1 })
    for (const text of [prd().replace(/\n/g, '\r\n'), `\uFEFF${prd()}`, `\uFEFF${prd().replace(/\n/g, '\r\n')}`]) {
      const result = validateProductDocs(mrdDoc(mrd()), text)
      expect(result.errors, result.errors.join()).toEqual([])
      expect(result).toMatchObject({ ok: true, reqCount: 1, acCount: 1 })
    }
  })
})

describe('围栏代码块不是定义（BUG-153）', () => {
  const fenced = (fence: string, body: string) => `${fence}markdown\n${body}\n${fence}`

  it('围栏里的 ### REQ-999 不被当成需求定义', () => {
    const sections = `${requirementSection()}\n${fenced('```', '### REQ-999 示例\n- userStory: 示例')}\n`
    const result = validateProductDocs(mrdDoc(mrd()), prd({ sections }))
    expect(result.errors, result.errors.join()).toEqual([])
    expect(result).toMatchObject({ ok: true, reqCount: 1 })
  })

  it('围栏里的 ## Slices 表不顶掉真实表（``` 与 ~~~ 两族都认）', () => {
    const table = '| S9 | 示例 | REQ-999 | ok |\n## Slices\n### REQ-999 示例'
    for (const fence of ['```', '~~~']) {
      const slices = `| S1 | 最小端到端 | REQ-001 | 导出草稿 |\n\n${fenced(fence, table)}`
      const result = validateProductDocs(mrdDoc(mrd()), prd({ slices }))
      expect(result.errors, `${fence}：${result.errors.join()}`).toEqual([])
      expect(result).toMatchObject({ ok: true, reqCount: 1 })
    }
  })

  it('围栏外仍正常解析（示例与真实定义并存）', () => {
    const sections = `${requirementSection()}\n${fenced('```', '### REQ-999 示例')}\n${requirementSection({ id: 'REQ-002', title: '第二条', acceptance: '  - AC-002-1\n    - given: g\n    - when: w\n    - then: t' })}\n`
    const result = validateProductDocs(mrdDoc(mrd()), prd({ slices: '| S1 | 最小端到端 | REQ-001, REQ-002 | 导出草稿 |', sections }))
    expect(result.errors, result.errors.join()).toEqual([])
    expect(result).toMatchObject({ ok: true, reqCount: 2 })
  })
})

describe('身份唯一性（BUG-157）', () => {
  it('同一 REQ 下 AC 重号 → 红；合法多 AC → 绿', () => {
    const dup = '  - AC-001-1\n    - given: g\n    - when: w\n    - then: t\n  - AC-001-1\n    - given: g2\n    - when: w2\n    - then: t2'
    expect(validateProductDocs(mrdDoc(mrd()), prd({ sections: requirementSection({ acceptance: dup }) })).errors.join())
      .toContain('AC-001-1 重号')
    const legal = '  - AC-001-1\n    - given: g\n    - when: w\n    - then: t\n  - AC-001-2\n    - given: g2\n    - when: w2\n    - then: t2'
    const result = validateProductDocs(mrdDoc(mrd()), prd({ sections: requirementSection({ acceptance: legal }) }))
    expect(result.errors, result.errors.join()).toEqual([])
    expect(result).toMatchObject({ ok: true, acCount: 2 })
  })

  it('slice id 重号 → 红（一个 REQ 不能同时属于两个同名 slice）', () => {
    const slices = '| S1 | 最小端到端 | REQ-001 | ok |\n| S1 | 重复 | REQ-001 | ok |'
    expect(validateProductDocs(mrdDoc(mrd()), prd({ slices })).errors.join()).toContain('slice S1 重号')
  })
})

describe('HTML 注释不是定义（BUG-162）', () => {
  it('多行注释里的 REQ/Slices 不算定义；注释外正常解析', () => {
    const comment = '<!--\n## Slices\n| S9 | 示例 | REQ-999 | ok |\n### REQ-999 示例\n- userStory: 示例\n-->\n'
    const result = validateProductDocs(mrdDoc(mrd()), prd({ sections: `${requirementSection()}\n${comment}` }))
    expect(result.errors, result.errors.join()).toEqual([])
    expect(result).toMatchObject({ ok: true, reqCount: 1 })
  })

  it('行内注释片段从行文本移除，同行剩余内容仍解析', () => {
    const sections = requirementSection().replace(
      '- userStory: 作为财务，我要导入流水，以便自动对账',
      '- userStory: 作为财务，我要导入流水 <!-- 旧版示例 -->，以便自动对账',
    )
    const result = validateProductDocs(mrdDoc(mrd()), prd({ sections }))
    expect(result.errors, result.errors.join()).toEqual([])
  })
})

describe('一个 REQ 只能属于一个 slice（BUG-164）', () => {
  it('同一 REQ 列进两个 slice → 红并点名两处', () => {
    const slices = '| S1 | 最小端到端 | REQ-001 | ok |\n| S2 | 另一个 | REQ-001 | ok |'
    const result = validateProductDocs(mrdDoc(mrd()), prd({ slices }))
    expect(result.errors.join()).toContain('REQ-001 同时列在 slice S1 与 S2')
  })

  it('同一 slice 行里重复列同一 REQ → 红', () => {
    const result = validateProductDocs(mrdDoc(mrd()), prd({ slices: '| S1 | 最小端到端 | REQ-001, REQ-001 | ok |' }))
    expect(result.errors.join()).toContain('重复列出 REQ-001')
  })

  it('单归属（合法形状）→ 绿', () => {
    const result = validateProductDocs(mrdDoc(mrd()), prd())
    expect(result.errors, result.errors.join()).toEqual([])
  })
})

describe('Slices 表按未转义竖线切列（BUG-165）', () => {
  it('Goal 里的 \\| 不拆列；cell 保留字面竖线', () => {
    const text = prd({ slices: '| S1 | A \\| B | REQ-001 | ok |' })
    const errors: string[] = []
    expect(parsePrdSlices(text, errors)).toEqual([{ id: 'S1', goal: 'A | B', requirements: ['REQ-001'] }])
    expect(errors).toEqual([])
    expect(validateProductDocs(mrdDoc(mrd()), text).errors).toEqual([])
  })
})

describe('changeLog 日期/作者形状（BUG-166）', () => {
  const withLog = (log: string) => prd({ sections: requirementSection({ status: 'ready', changeLog: `\n  - ${log}` }) })

  it('真实日历日期 + 非空作者/变更 → 绿', () => {
    expect(validateProductDocs(mrdDoc(mrd()), withLog('2026-11-14 · alice · 修订验收口径')).errors).toEqual([])
  })

  it('假日期 / 非闰年 2 月 29 / 空作者 → 红', () => {
    expect(validateProductDocs(mrdDoc(mrd()), withLog('2026-13-99 · nobody · bad')).errors.join()).toContain('真实日历日期')
    expect(validateProductDocs(mrdDoc(mrd()), withLog('2026-02-29 · nobody · bad')).errors.join()).toContain('真实日历日期')
    expect(validateProductDocs(mrdDoc(mrd()), withLog('2026-11-14 · · bad')).errors.join()).toContain('作者不能为空')
  })
})

describe('行内代码与注释容器（BUG-168/169）', () => {
  it('行内代码里的注释记号不起注释作用', () => {
    const sections = requirementSection().replace(
      '- userStory: 作为财务，我要导入流水，以便自动对账',
      '- userStory: 支持 `<!--` 注释语法，以便自动对账',
    )
    const result = validateProductDocs(mrdDoc(mrd()), prd({ sections }))
    expect(result.errors, result.errors.join()).toEqual([])
  })

  it('未闭合 HTML 注释 → 报根因，不报「没有需求」', () => {
    const sections = `${requirementSection()}\n<!-- 未闭合\n`
    const result = validateProductDocs(mrdDoc(mrd()), prd({ sections }))
    expect(result.errors.join()).toContain('HTML 注释未闭合')
    expect(result.errors.join()).not.toContain('没有 `### REQ-###` 定义小节')
  })
})

describe('双反斜杠的表格转义（BUG-172）', () => {
  it('`\\\\` 是字面反斜杠，后面的竖线仍分列；`\\|` 仍是字面竖线', () => {
    expect(splitTableRow('| S1 | C:\\\\ | REQ-001 | ok |')).toEqual(['S1', 'C:\\', 'REQ-001', 'ok'])
    expect(splitTableRow('| S1 | A \\| B | REQ-001 | ok |')).toEqual(['S1', 'A | B', 'REQ-001', 'ok'])
  })
})

describe('注释里的 legacy JSON（BUG-173）', () => {
  it('HTML 注释里的 json 账本不生效（不再被当成定义）', () => {
    const commented = `---\nlayer: PRD\ndefinition: json-ledger\n---\n\n<!--\n\`\`\`json\n${legacyPrd()}\n\`\`\`\n-->\n`
    const result = validateProductDocs(mrdDoc(mrd()), commented)
    expect(result.ok).toBe(false)
    expect(result.errors.join()).toContain('缺 ```json 需求块')
  })
})

describe('围栏示例与跨行行内代码（BUG-176/181）', () => {
  it('示例围栏里的 json 块不被当账本，取真实块；只有示例 → 缺块', () => {
    // 外层用 4 个反引号：同长度的嵌套围栏才是合法的 Markdown 示例。
    const body = `\`\`\`\`markdown\n\`\`\`json\n{"prd":{"requirements":[]}}\n\`\`\`\n\`\`\`\`\n\n\`\`\`json\n${legacyPrd()}\n\`\`\`\n`
    const extracted = extractJsonBlock(body)
    expect(extracted.ok).toBe(true)
    if (extracted.ok) {
      const parsed = extracted.value as { prd: { requirements: unknown[] } }
      expect(parsed.prd.requirements).toHaveLength(1)
    }
    expect(extractJsonBlock('````markdown\n```json\n{}\n```\n````\n').ok).toBe(false)
  })

  it('跨行 span 闭合行上的残余标题也不当定义（保守非结构）', () => {
    // 闭合行本身也属于 span（CommonMark 代码 span 的闭合行是边界）；闭合反引号之后的残余
    // 文本保守按非结构处理，避免把正文残片当定义。这是策略钉，不是 bug 复现。
    const sections = requirementSection().replace(
      '- userStory: 作为财务，我要导入流水，以便自动对账',
      '- userStory: `start\n### REQ-999 示例\n` 闭合行残余 ### REQ-998\n- 说明: 这行仍在 REQ-001 里',
    )
    const result = validateProductDocs(mrdDoc(mrd()), prd({ sections }))
    expect(result.errors, result.errors.join()).toEqual([])
    expect(result).toMatchObject({ ok: true, reqCount: 1 })
  })

  it('跨行行内代码里的标题不算定义，REQ 字段不被截断', () => {
    const sections = requirementSection().replace(
      '- userStory: 作为财务，我要导入流水，以便自动对账',
      '- userStory: `start\n### REQ-999 示例\n`\n- 说明: 这行仍在 REQ-001 里',
    )
    const result = validateProductDocs(mrdDoc(mrd()), prd({ sections }))
    expect(result.errors, result.errors.join()).toEqual([])
    expect(result).toMatchObject({ ok: true, reqCount: 1 })
  })
})

// 负例留证 2026-11-24：不给 validateProductDocs 传 text（错误明细回中文）⇒ 本用例红。BUG-338
describe('错误明细语言（BUG-338）', () => {
  it('en：坏 MRD/PRD 的诊断零汉字', () => {
    const result = validateProductDocs('no json block', 'no slices', { text: (_zh: string, en: string) => en })
    expect(result.ok).toBe(false)
    expect(result.errors.length).toBeGreaterThan(0)
    for (const error of result.errors) expect(error).not.toMatch(/[\u3400-\u9fff]/u)
  })
})

// 负例留证 2026-11-28：prd-check 退回 .split(',') 或把 defer 写回 priority === 'P0' ⇒ 中文顿号/逗号误报或 defer P1+draft 漏放（BUG-420）；修复后绿。BUG-420
describe('中文分隔符兼容与 defer 规则对齐（BUG-420）', () => {
  it('Slices 与 source/dependsOn 支持中文顿号 、 与全角逗号 ，且保持区间禁令红灯', () => {
    const mrdMulti = mrd({
      opportunities: [
        { id: 'MR-001', title: '机会1', segment: 'S', pain: 'P', evidence: [{ kind: 'fact', source: '访谈' }], recommendation: 'go' },
        { id: 'MR-002', title: '机会2', segment: 'S', pain: 'P', evidence: [{ kind: 'fact', source: '访谈' }], recommendation: 'go' },
      ],
    })
    const twoReqs = [
      requirementSection({ id: 'REQ-001', source: '[MR-001、MR-002]', dependsOn: '[]' }),
      requirementSection({
        id: 'REQ-002',
        acceptance: '  - AC-002-1\n    - given: 有流水文件\n    - when: 导入\n    - then: 生成对账草稿',
        source: '[MR-001，MR-002]',
        dependsOn: '[REQ-001]',
      }),
    ].join('\n')
    const okRes = validateProductDocs(mrdDoc(mrdMulti), prd({
      slices: '| S1 | 端到端 | REQ-001、REQ-002 | ok |',
      sections: twoReqs,
    }))
    expect(okRes.ok, okRes.errors.join('\n')).toBe(true)

    const rangeRes = validateProductDocs(mrdDoc(mrdMulti), prd({
      slices: '| S1 | 端到端 | REQ-001…REQ-002 | ok |',
      sections: twoReqs,
    }))
    expect(rangeRes.ok).toBe(false)
  })

  it('defer 需求仅接受 P2 或 status=deferred；P0+draft 与 P1+draft 均判红，中英双语一致', () => {
    const deferMrd = mrdDoc(mrd({
      opportunities: [{ id: 'MR-001', title: '缓做', segment: 'S', pain: 'P', evidence: [{ kind: 'fact', source: '访谈' }], recommendation: 'defer' }],
    }))
    const p1Draft = validateProductDocs(deferMrd, prd({ sections: requirementSection({ priority: 'P1', status: 'draft' }) }))
    expect(p1Draft.ok).toBe(false)
    expect(p1Draft.errors.join()).toContain('priority: P2')
    expect(p1Draft.errors.join()).toContain('status: deferred')

    const p1DraftEn = validateProductDocs(deferMrd, prd({ sections: requirementSection({ priority: 'P1', status: 'draft' }) }), { text: (_zh: string, en: string) => en })
    expect(p1DraftEn.ok).toBe(false)
    expect(p1DraftEn.errors.join()).toContain('priority: P2')
    expect(p1DraftEn.errors.join()).not.toMatch(/[\u3400-\u9fff]/u)

    const deferLog = '\n  - 2026-11-28 · vp-eng · 标记为 deferred'
    expect(validateProductDocs(deferMrd, prd({ sections: requirementSection({ priority: 'P0', status: 'deferred', changeLog: deferLog }) })).ok).toBe(true)
    expect(validateProductDocs(deferMrd, prd({ sections: requirementSection({ priority: 'P1', status: 'deferred', changeLog: deferLog }) })).ok).toBe(true)
    expect(validateProductDocs(deferMrd, prd({ sections: requirementSection({ priority: 'P2', status: 'draft' }) })).ok).toBe(true)
  })

  it('coerceMrd 缺顶层 mrd 或 json-ledger prd.status 非法时返回明确错误', () => {
    const missingMrd = validateProductDocs('---\nlayer: MRD\ndefinition: json-ledger\n---\n\n```json\n{}\n```\n', prd())
    expect(missingMrd.ok).toBe(false)
    expect(missingMrd.errors.join()).toContain('mrd')

    const badLegacy = validateProductDocs(
      mrdDoc(mrd()),
      '---\nlayer: PRD\ndefinition: json-ledger\n---\n\n```json\n{"prd":{"version":"0.1","status":"bogus","slices":[],"requirements":[]}}\n```\n',
    )
    expect(badLegacy.ok).toBe(false)
    expect(badLegacy.errors.join()).toContain('prd.status')
  })

  it('Slices 表接受标准 GFM 对齐冒号分隔行（BUG-495）', () => {
    const errors: string[] = []
    const parsed = parsePrdSlices('## Slices\n| Slice | Goal | Requirements |\n|:---|:---:|---:|\n| S1 | Go | REQ-001 |\n', errors)
    expect(errors).toEqual([])
    expect(parsed).toEqual([{ id: 'S1', goal: 'Go', requirements: ['REQ-001'] }])
  })

  // 负例留证 2026-12-04：移除 coerceMrd/coerceLegacyPrd 的 tr 透传或恢复 acceptance 空行 break，en 报错出现中文且 acceptance 仅剩 1 条红（BUG-506）
  it('en 模式下 parsePrdDocument / coerceMrd / coerceLegacyPrd 零中文报错且 acceptance 容忍空行（BUG-506）', () => {
    const en = (_zh: string, enStr: string) => enStr
    const unclosed = parsePrdDocument('<!-- unclosed', en)
    const badDef = parsePrdDocument('---\nlayer: PRD\ndefinition: bogus\n---\n', en)
    const badJson = parsePrdDocument('---\nlayer: PRD\ndefinition: json-ledger\n---\nno block\n', en)
    const badOpp = validateProductDocs('---\nlayer: MRD\ndefinition: json-ledger\n---\n```json\n{"mrd":{"opportunities":["bad"]}}\n```\n', prd(), { text: en })
    const badTitle = validateProductDocs(mrdDoc(mrd()), '---\nlayer: PRD\ndefinition: json-ledger\n---\n```json\n{"prd":{"slices":[{"id":"S1","goal":"g","requirements":["REQ-001"]}],"requirements":[{"id":"REQ-001","userStory":"u","slice":"S1","type":"functional","priority":"P0","status":"draft","verification":"test","source":["MR-001"],"dependsOn":[],"acceptance":[{"id":"AC-001-1","given":"g","when":"w","then":"t"}],"changeLog":[],"openQuestions":[]}]}}\n```\n', { text: en })
    for (const errs of [unclosed.errors, badDef.errors, badJson.errors, badOpp.errors, badTitle.errors]) {
      expect(errs.length).toBeGreaterThan(0)
      for (const e of errs) expect(e, e).not.toMatch(/[\u3400-\u9fff]/u)
    }

    const withBlankLines = prd({
      sections: requirementSection({
        acceptance: '\n  - AC-001-1\n    - given: 有流水\n    - when: 导入\n    - then: 生成草稿\n\n  - AC-001-2\n    - given: 空流水\n    - when: 导入\n    - then: 报错\n',
      }),
    })
    const res = parsePrdDocument(withBlankLines, en)
    expect(res.errors, res.errors.join('\n')).toEqual([])
    expect(res.doc?.requirements[0]?.acceptance).toHaveLength(2)
  })
})

// 负例留证 2026-12-21：BUG-901 —— source 引号 flow 列表：/req check 过、/prd check 判红（splitListItems 不去引号）。
// 负例留证 2026-12-21：BUG-902 —— headings PRD 接受旧 json-ledger 的 verification: demo/review 枚举。
describe('BUG-901/902：PRD headings 判据与 requirements-check 同口径', () => {
  const mrdText = readFileSync(join(ROOT, 'packages/company-pack/content/templates/mrd.md'), 'utf8')
  const prdText = readFileSync(join(ROOT, 'packages/company-pack/content/templates/prd.md'), 'utf8')
  it('BUG-901：带引号的 source flow 列表被接受', () => {
    const quoted = prdText.replace(/(-\s*source:\s*)\[([^\]]+)\]/, (_m, p: string, inner: string) =>
      `${p}[${inner.split(',').map(s => `"${s.trim()}"`).join(', ')}]`)
    expect(validateProductDocs(mrdText, quoted).ok).toBe(true)
  })
  it('BUG-902：headings PRD 的 verification 只认 4 个 ISO 值', () => {
    const demo = prdText.replace(/(-\s*verification:\s*)(test|demonstration|analysis|inspection)/, '$1demo')
    expect(validateProductDocs(mrdText, demo).ok).toBe(false)
  })

  // 负例留证 2026-12-23：BUG-1042 —— prd-check 仅认 ### REQ-001 且 frontmatterEndOffset 遇空行截断。
  it('BUG-1042：#### REQ-001 与含空行 frontmatter 在两检查器下保持一致', () => {
    const h4Prd = prdText.replace(/^(###\s+REQ-\d{3})/m, '#$1')
    expect(validateProductDocs(mrdText, h4Prd).ok).toBe(true)
    const blankFm = prdText.replace(/^---\n/, '---\n\n')
    expect(validateProductDocs(mrdText, blankFm).ok).toBe(true)
  })

  // 负例留证 2026-12-23：BUG-1066 —— prdRequirementBlocks 块终止正则仍为 #{1,3}，#### REQ-001 吞入同级 #### Notes。
  it('BUG-1066：#### REQ-001 后的同级 #### Notes 正确终止当前块而不被吞入', async () => {
    const { prdRequirementBlocks } = await import('../../../packages/company-pack/src/lib/docs/prd-check.ts')
    const sample = '#### REQ-001 Title\n- type: functional\n- priority: P1\n- status: draft\n\n#### Notes\n- priority: P2\n- status: accepted'
    const blocks = prdRequirementBlocks(sample)
    expect(blocks).toHaveLength(1)
    expect(blocks[0]?.body.join('\n')).not.toContain('#### Notes')
    expect(blocks[0]?.body.join('\n')).not.toContain('priority: P2')
  })
})

describe('coerceLegacyJsonLedgerPrd（隔离旧版 json-ledger PRD 适配）', () => {
  it('覆盖合法文档、缺根、坏状态、slice/req/ac/changeLog 全部校验路径', async () => {
    const { coerceLegacyJsonLedgerPrd } = await import('../../../packages/company-pack/src/lib/docs/prd-legacy-json-adapter.ts')
    const messages = {
      missingRoot: 'missing root',
      invalidStatus: (s: string) => `bad status:${s}`,
      sliceNotObject: (i: number) => `slice !obj:${String(i)}`,
      sliceMissingId: (i: number) => `slice !id:${String(i)}`,
      sliceDuplicateId: (i: number, id: string) => `slice dup:${String(i)}:${id}`,
      sliceMissingGoal: (i: number) => `slice !goal:${String(i)}`,
      sliceEmptyRequirements: (i: number) => `slice empty:${String(i)}`,
      missingSlice: 'missing slice',
      reqNotObject: (i: number) => `req !obj:${String(i)}`,
      reqInvalidId: (w: string) => `req !id:${w}`,
      reqDuplicateId: (w: string, id: string) => `req dup:${w}:${id}`,
      reqMissingTitle: (w: string) => `req !title:${w}`,
      reqMissingUserStory: (w: string) => `req !story:${w}`,
      reqMissingSlice: (w: string) => `req !slice:${w}`,
      reqInvalidType: (w: string) => `req !type:${w}`,
      reqInvalidPriority: (w: string) => `req !prio:${w}`,
      reqInvalidStatus: (w: string) => `req !status:${w}`,
      reqInvalidVerification: (w: string) => `req !ver:${w}`,
      reqEmptySource: (w: string) => `req !src:${w}`,
      reqInvalidSourceId: (w: string, s: string) => `req badsrc:${w}:${s}`,
      reqInvalidDependsOn: (w: string, d: string) => `req baddep:${w}:${d}`,
      reqSelfDependsOn: (w: string) => `req selfdep:${w}`,
      acNotObject: (w: string, i: number) => `ac !obj:${w}:${String(i)}`,
      acInvalidId: (w: string) => `ac !id:${w}`,
      acDuplicateId: (w: string, id: string) => `ac dup:${w}:${id}`,
      acMissingGiven: (w: string) => `ac !given:${w}`,
      acMissingWhen: (w: string) => `ac !when:${w}`,
      acMissingThen: (w: string) => `ac !then:${w}`,
      acParentMismatch: (w: string, acId: string, rId: string) => `ac mismatch:${w}:${acId}:${rId}`,
      reqEmptyAcceptance: (w: string) => `req !ac:${w}`,
      reqEmptyChangeLog: (w: string) => `req !log:${w}`,
      missingRequirements: 'missing req',
      requireArray: (v: unknown, w: string, n: string, errs: string[]) => {
        if (!Array.isArray(v)) errs.push(`!array:${w}.${n}`)
      },
    }

    expect(coerceLegacyJsonLedgerPrd(null, messages).errors).toEqual(['missing root'])
    const bad = coerceLegacyJsonLedgerPrd({
      prd: {
        status: 'invalid',
        slices: [
          'not-obj',
          { id: 'S1', goal: 'g', requirements: ['REQ-001'] },
          { id: 'S1', goal: '', requirements: [] },
          { id: '', goal: 'g', requirements: [] },
        ],
        requirements: [
          'not-obj',
          {
            id: 'REQ-001',
            title: 'T',
            userStory: 'U',
            slice: 'S1',
            type: 'bad',
            priority: 'P9',
            status: 'ready',
            verification: 'bad',
            source: ['BAD'],
            dependsOn: ['BAD', 'REQ-001'],
            acceptance: [
              'not-obj',
              { id: 'AC-001-1', given: 'g', when: 'w', then: 't' },
              { id: 'AC-001-1', given: '', when: '', then: '' },
              { id: 'AC-999-1', given: 'g', when: 'w', then: 't' },
            ],
            changeLog: ['not-obj'],
            openQuestions: ['q1'],
          },
          { id: 'REQ-001', source: [], dependsOn: [], acceptance: [], changeLog: [], openQuestions: [] },
          { id: 'BAD', source: [], dependsOn: [], acceptance: [], changeLog: [], openQuestions: [] },
        ],
      },
    }, messages)
    expect(bad.errors).toContain('bad status:invalid')
    expect(bad.errors).toContain('slice dup:2:S1')
    expect(bad.errors).toContain('req selfdep:requirements[1]')
    expect(bad.errors).toContain('ac mismatch:requirements[1].acceptance[3]:AC-999-1:REQ-001')
    expect(bad.errors).toContain('req !log:requirements[1]')

    const ok = coerceLegacyJsonLedgerPrd({
      prd: {
        version: '1.0',
        status: 'ready',
        slices: [{ id: 'S1', goal: 'MVP', requirements: ['REQ-001'] }],
        requirements: [{
          id: 'REQ-001',
          title: 'Login',
          type: 'functional',
          priority: 'P0',
          status: 'ready',
          source: ['MR-001'],
          slice: 'S1',
          userStory: 'As user...',
          acceptance: [{ id: 'AC-001-1', given: 'g', when: 'w', then: 't' }],
          dependsOn: [],
          verification: 'test',
          changeLog: [{ at: '2026-12-23', by: 'pm', change: 'init' }],
          openQuestions: [],
        }],
      },
    }, messages)
    expect(ok.errors).toEqual([])
    expect(ok.doc?.requirements).toHaveLength(1)
  })
})

// 负例留证 2026-12-24：frontmatter 两检测器结论相反、json 围栏被当账本；layer:PRD 无空格被拒
//   → BUG-1152 / BUG-1155 修复前红，修复后绿。
describe('BUG-1152 / BUG-1155 frontmatter detector agreement and header shape', () => {
  it('BUG-1152：splitFrontmatter 与 scanDocumentDetailed 的 frontmatter 存在性判据一致', async () => {
    const { splitFrontmatter, scanDocumentDetailed } = await import('../../../packages/company-pack/src/lib/docs/markdown-shape-core.ts')
    const shapes = [
      '---\nkey: value\n---\nbody\n',
      '---\nnote: x\n```json\n{"a":1}\n```\n---\nbody\n',
      '---\n散文而非字段\n---\nbody\n',
      '---\n---\nbody\n',
      '---\n# 只有注释\n---\nbody\n',
      '---\n---\n---\nbody\n',
      '---\ncompany: |\n  line one\n  line two\n---\nbody\n',
    ]
    for (const text of shapes) {
      const split = splitFrontmatter(text)
      const scan = scanDocumentDetailed(text)
      const scanHasFm = scan.frontmatterEndOffset !== undefined
      expect(split.present, `frontmatter 存在性不一致：${JSON.stringify(text)} split=${split.present} scan=${scanHasFm}`).toBe(scanHasFm)
    }
    // 合法 YAML 块标量里的缩进 json 围栏绝不当正文权威账本
    const indentedBlockScalar = '---\nnote: |\n  ```json\n  {"ledger":"fake"}\n  ```\n---\nbody\n'
    expect(extractJsonBlock(indentedBlockScalar).ok).toBe(false)
  })

  it('BUG-1155：parseHeader / parsePrdHeader 接受历史盘 layer:PRD（无空格）与缩进键', async () => {
    const { parsePrdHeader } = await import('../../../packages/company-pack/src/lib/docs/prd-check.ts')
    const { parseHeader } = await import('../../../packages/company-pack/src/lib/docs/requirements-check.ts')
    for (const text of [
      '---\nlayer:PRD\ndefinition:headings\n---\n',
      '---\n  layer: PRD\n  definition: headings\n---\n',
    ]) {
      expect(parsePrdHeader(text)).toMatchObject({ layer: 'PRD', definition: 'headings' })
      expect(parseHeader(text)).toMatchObject({ layer: 'PRD', definition: 'headings' })
    }
    // 嵌套元数据键不得冒充顶层 layer
    const nested = parseHeader('---\nmeta:\n  layer: MRD\nlayer: PRD\n---\n')
    expect(nested?.layer).toBe('PRD')
  })
})

describe('F4 blind-review blockers hardening', () => {
  // 负例留证 2026-12-25：普通 Markdown 带 foo:bar 无空格冒号被 loose 信封当需求头误报缺 layer；Tab 缩进击穿嵌套保护 → 修复前红，修复后绿。
  it('F4-B3：普通 Markdown（foo:bar / 前导空行 / 散文 ---）parseHeader 与 parsePrdHeader 返回 null 不误报', async () => {
    const { parseHeader } = await import('../../../packages/company-pack/src/lib/docs/requirements-check.ts')
    const { parsePrdHeader } = await import('../../../packages/company-pack/src/lib/docs/prd-check.ts')
    const { checkRequirements } = await import('../../../packages/company-pack/src/lib/docs/requirements-check.ts')
    for (const text of [
      '---\nfoo:bar\n---\n# Ordinary doc\n',
      '---\nnote:hello\n---\n# Ordinary doc\n',
      '\n---\nnote: hello\n---\n# Ordinary doc\n',
      '---\n散文\n---\n# Ordinary doc\n',
    ]) {
      expect(parseHeader(text), text).toBeNull()
      expect(parsePrdHeader(text), text).toBeNull()
    }
    const res = checkRequirements(
      { docs: [{ rel: 'motions/m-1/notes.md', text: '---\nfoo:bar\n---\n# Ordinary doc\n' }] },
      { layers: [] },
    )
    expect(res.errors).toEqual([])
  })

  it('F4-B2：Tab 缩进不得绕过嵌套与块标量保护冒充顶层键', async () => {
    const { parseFrontmatterScalars } = await import('../../../packages/company-pack/src/lib/docs/markdown-shape-core.ts')
    const { parseHeader } = await import('../../../packages/company-pack/src/lib/docs/requirements-check.ts')
    const t1 = parseFrontmatterScalars('---\n  meta:\n\tcompany: Evil\n  company: Real\n---\n', { allowLooseKeys: true, strictScalar: true })
    expect(t1.fields.get('company')).toBe('Real')
    expect(parseHeader('---\n  meta:\n\tlayer: MRD\n  layer: PRD\n---\n')?.layer).toBe('PRD')
    // 孤 \r 切行与 scanDocumentDetailed 对齐
    const { splitFrontmatter, scanDocumentDetailed } = await import('../../../packages/company-pack/src/lib/docs/markdown-shape-core.ts')
    const crMix = '---\nkey: a\rprose line\n---\n'
    expect(splitFrontmatter(crMix).present).toBe(scanDocumentDetailed(crMix).frontmatterEndOffset !== undefined)
  })
})

describe('prd-check：coverage 补测（MRD 错误路径）', () => {
  it('opportunities 为空 → 明确报错', () => {
    const res = validateProductDocs('```json\n{"mrd":{"opportunities":[]}}\n```', '')
    expect(res.ok).toBe(false)
    expect(res.errors.join('\n')).toContain('MRD opportunities 不能为空')
  })

  it('opportunity 字段缺失/非法 + evidence 非数组 → 逐条报错不崩', () => {
    const mrd = '```json\n' + JSON.stringify({ mrd: { opportunities: [{ id: 'MR-1', evidence: 'not-array' }, 42, { id: 'MR-002', title: 't', segment: 's', pain: 'p', recommendation: 'go', evidence: [42] }] } }) + '\n```'
    const res = validateProductDocs(mrd, '')
    expect(res.ok).toBe(false)
    const joined = res.errors.join('\n')
    expect(joined).toContain('.id 必须是 MR-###')
    expect(joined).toContain('.title 缺失')
    expect(joined).toContain('.evidence 必须是数组')
    expect(joined).toContain('不是对象')
  })
})
