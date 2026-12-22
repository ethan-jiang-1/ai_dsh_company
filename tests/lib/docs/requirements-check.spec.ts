/**
 * 需求编号校验器（A5）的 keyless 判据：层/定义形态解析、重复/悬空/退役/孤儿/覆盖/计数，
 * 以及 V4 负例（重复定义、悬空、退役词、孤儿）与 V11 教训（摘要表是引用、字段锚定行首）。
 *
 * 病根：编号一旦只承载身份，「每个号都要解到一行」就是承重规则——重复、悬空、退役词、孤儿
 * 必须由代码判红；定义形态（json-ledger / headings / table-rows）不按头声明解析就会把摘要表
 * 当定义（V11：同一份 IR 的摘要表与正文标题并存）。字段必须锚定行首（V11：散文里的「可追溯性」
 * 曾把 IFR-008 误判成有追溯）。
 *
 * 红配方：把任意一条断言里的 fixture 改回旧形状（重复定义/悬空/退役/孤儿/摘要表当定义）→ 转红。
 * 负例留证 2026-11-07：实现前本 spec 首跑 11 failed（模块不存在）；实现后全绿（见卡 `## 交付证据`）。
 */
// 负例留证 2026-11-14：parseHeader 改回原始文本 → BOM 缺头用例红（BUG-160）
// 负例留证 2026-11-14：headingDefinitions 改回 split('\n') → 围栏/注释幽灵 REQ 用例红（BUG-162）
// 负例留证 2026-11-14：去掉未闭合注释检测 → 注释未闭合用例红（BUG-169）
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import {
  checkRequirements,
  numberingMarker,
  parseHeader,
  type Layer,
  type MotionDoc,
} from '../../../packages/company-pack/src/lib/docs/requirements-check.ts'
import { validateProductDocs } from '../../../packages/company-pack/src/lib/docs/prd-check.ts'

const yaml = (layer: string, definition: string, body: string): string =>
  `---\nlayer: ${layer}\ndefinition: ${definition}\n---\n\n${body}\n`

const MRD = yaml('MRD', 'json-ledger', `# MRD

\`\`\`json
{
  "mrd": {
    "version": "0.1",
    "status": "draft",
    "opportunities": [
      { "id": "MR-001", "title": "对账自动化", "recommendation": "go" }
    ]
  }
}
\`\`\`
`)

const STRS = yaml('StRS', 'headings', `# StRS

### REQ-001 对账要可追溯

- status: 草案
- owner: cmo
- verifier: 客户财务负责人
- traces: [MR-001]
`)

const PRD = yaml('PRD', 'headings', `# PRD

## Slices

| slice | Goal | Requirements (explicit ids) | Exit condition |
|---|---|---|---|
| S1 | 最小端到端 | REQ-002 | ok |

### REQ-002 导入流水

- status: draft
- source: [MR-001]
- traces: [REQ-001]
- acceptance:
  - AC-002-1
    - given: 有流水
    - when: 导入
    - then: 生成草稿
`)

/** 旧形状（json-ledger）只读兼容样例；迁移期仍须可校验。 */
const LEGACY_PRD = yaml('PRD', 'json-ledger', `# PRD

\`\`\`json
{
  "prd": {
    "version": "0.1",
    "status": "draft",
    "slices": [{ "id": "S1", "goal": "最小端到端", "requirements": ["REQ-002"] }],
    "requirements": [
      {
        "id": "REQ-002",
        "title": "导入流水",
        "type": "functional",
        "priority": "P0",
        "status": "draft",
        "source": ["MR-001"],
        "traces": ["REQ-001"],
        "slice": "S1",
        "userStory": "作为财务，我要导入流水",
        "acceptance": [{ "id": "AC-002-1", "given": "有流水", "when": "导入", "then": "生成草稿" }],
        "dependsOn": [],
        "verification": "test",
        "openQuestions": [],
        "changeLog": []
      }
    ]
  }
}
\`\`\`
`)

const SYRS = yaml('SyRS', 'headings', `### REQ-003 系统应能对账

- status: 草案
- owner: vp-eng
- traces: [REQ-002]
`)

const IRS = yaml('IRS', 'headings', `### IF-001 流水接入接口

- status: 草案
- owners: [firmware, electronics]
- traces: [REQ-003]
`)

const VV = yaml('V&V', 'table-rows', `| TC | 层级 | covers | 方法 | 判据 |
|---|---|---|---|---|
| TC-001 | L3 系统 | REQ-003, IF-001 | 测试 | 可复算 |
| TC-002 | L4 验收 | REQ-001, REQ-002 | 演示 | 客户点头 |
`)

const ALL_LAYERS: readonly Layer[] = ['MRD', 'StRS', 'PRD', 'SyRS', 'IRS', 'V&V']

const docs = (...entries: readonly (readonly [string, string])[]): MotionDoc[] =>
  entries.map(([rel, text]) => ({ rel: `drafts/${rel}`, text }))

const clean = () => docs(['mrd.md', MRD], ['strs.md', STRS], ['prd.md', PRD], ['syrs.md', SYRS], ['irs.md', IRS], ['vv-plan.md', VV])

const meta = (lines: readonly string[]) => ({ rel: 'meta.md', text: lines.join('\n') })

describe('解析层与定义形态', () => {
  it('parseHeader 取 layer/definition；无头返回 null', () => {
    expect(parseHeader(STRS)).toEqual({ layer: 'StRS', definition: 'headings' })
    expect(parseHeader('# 无头\n')).toBeNull()
  })

  // 覆盖补口 2026-12-14：头里夹带其他 YAML 字段、或 layer/definition 写空值，都不算声明。
  it('parseHeader 跳过头里非 layer/definition 的行与空值行', () => {
    expect(parseHeader('---\ntitle: 对账\nowner: cfo\nlayer: StRS\ndefinition: headings\n---\n'))
      .toEqual({ layer: 'StRS', definition: 'headings' })
    expect(parseHeader('---\nlayer:\ndefinition: headings\n---\n')).toEqual({ definition: 'headings' })
  })

  it('clean 五层链 + V&V → ok，计数与索引派生', () => {
    const result = checkRequirements({ docs: clean() }, { layers: ALL_LAYERS })
    expect(result.errors).toEqual([])
    expect(result.ok).toBe(true)
    expect(result.index.counts).toEqual({ MR: 1, REQ: 3, IF: 1, TC: 2, AC: 1 })
    expect(result.index.matrix['MR-001']).toEqual(['REQ-001', 'REQ-002'])
    expect(result.index.matrix['REQ-002']).toEqual(['REQ-003', 'TC-002'])
    expect(result.index.definitions).toHaveLength(8)
  })

  it('缺 layer/definition 头、层与定义形态不匹配 → 红', () => {
    const noHead = checkRequirements({ docs: [{ rel: 'drafts/mrd.md', text: '# 裸文档\n' }] })
    expect(noHead.errors.join()).toContain('缺 layer/definition 头')
    const wrongForm = checkRequirements({ docs: docs(['strs.md', yaml('StRS', 'json-ledger', '```json\n{}\n```')]) })
    expect(wrongForm.errors.join()).toContain('definition 与层不匹配')
    const badLayer = checkRequirements({ docs: docs(['mrd.md', yaml('MRX', 'json-ledger', '```json\n{}\n```')]) })
    expect(badLayer.errors.join()).toContain('layer 非法')
  })

  it('PRD 新形状 headings 通过；旧 json-ledger 只读兼容；其他形态仍红', () => {
    const fresh = checkRequirements({ docs: docs(['mrd.md', MRD], ['strs.md', STRS], ['prd.md', PRD]) })
    expect(fresh.errors, fresh.errors.join('\n')).toEqual([])
    expect(fresh.index.counts.AC).toBe(1)
    const legacy = checkRequirements({ docs: docs(['mrd.md', MRD], ['strs.md', STRS], ['prd.md', LEGACY_PRD]) })
    expect(legacy.errors, legacy.errors.join('\n')).toEqual([])
    const wrong = checkRequirements({ docs: docs(['mrd.md', MRD], ['strs.md', STRS], ['prd.md', yaml('PRD', 'table-rows', '| REQ-002 | x |\n')]) })
    expect(wrong.errors.join()).toContain('definition 与层不匹配')
    expect(wrong.errors.join()).toContain('旧动议兼容 json-ledger')
  })
})

describe('V4 负例：四类判红', () => {
  it('重复定义 → 红并点名两处', () => {
    const dup = docs(['mrd.md', MRD], ['strs.md', STRS], ['strs2.md', STRS])
    const result = checkRequirements({ docs: dup })
    const line = result.errors.find(error => error.startsWith('重复定义 REQ-001'))
    expect(line, result.errors.join('\n')).toBeDefined()
    expect(line).toContain('strs.md')
    expect(line).toContain('strs2.md')
  })

  it('悬空追溯 → 红', () => {
    const dangling = docs(['mrd.md', MRD], ['strs.md', STRS.replace('[MR-001]', '[MR-999]')])
    const result = checkRequirements({ docs: dangling })
    expect(result.errors.join()).toContain('悬空 traces REQ-001 → MR-999')
  })

  it('退役词 → 红', () => {
    const retired = docs(['mrd.md', MRD], ['strs.md', STRS.replace('- owner: cmo', '- owner: cmo\n- 旧号 STR-001')])
    const result = checkRequirements({ docs: retired })
    expect(result.errors.join()).toContain('退役词 STR-001')
  })

  it('孤儿（无上游边）→ 红', () => {
    const orphan = docs(['mrd.md', MRD], ['strs.md', STRS.replace('- traces: [MR-001]\n', '')])
    const result = checkRequirements({ docs: orphan })
    expect(result.errors.join()).toContain('孤儿 REQ-001')
  })

  it('散文里的「可追溯性」不算字段（锚定行首）', () => {
    const prose = docs(['mrd.md', MRD], ['strs.md', STRS.replace('- traces: [MR-001]', '- 说明：可追溯性由评审保证')])
    const result = checkRequirements({ docs: prose })
    expect(result.errors.join()).toContain('孤儿 REQ-001')
    expect(result.index.edges.filter(edge => edge.from === 'REQ-001')).toHaveLength(0)
  })
})

describe('定义形态按头声明解析', () => {
  it('headings 文档里的摘要表是引用，不产生重复定义', () => {
    const withSummary = IRS.replace('### IF-001', '| 接口 | 说明 |\n|---|---|\n| IF-001 | 摘要引用 |\n\n### IF-001')
    const result = checkRequirements({ docs: docs(['mrd.md', MRD], ['strs.md', STRS], ['prd.md', PRD], ['syrs.md', SYRS], ['irs.md', withSummary]) })
    expect(result.errors.join()).not.toContain('重复定义 IF-001')
    expect(result.index.counts.IF).toBe(1)
  })

  it('table-rows 的 V&V 从表头取 covers 列；缺 covers = 孤儿', () => {
    const noCovers = yaml('V&V', 'table-rows', '| TC | 层级 | 结果 |\n|---|---|---|\n| TC-001 | L3 | 未跑 |\n')
    const result = checkRequirements({ docs: docs(['mrd.md', MRD], ['strs.md', STRS], ['prd.md', PRD], ['syrs.md', SYRS], ['vv-plan.md', noCovers]) })
    expect(result.errors.join()).toContain('孤儿 TC-001')
  })
})

describe('覆盖与计数', () => {
  it('V&V 在范围内时每条末端或未传递覆盖的 REQ/IF 必须被 TC 覆盖，否则未覆盖红（BUG-491）', () => {
    const partial = yaml('V&V', 'table-rows', '| TC | covers |\n|---|---|\n| TC-001 | REQ-003 |\n')
    const result = checkRequirements({ docs: docs(['mrd.md', MRD], ['strs.md', STRS], ['prd.md', PRD], ['syrs.md', SYRS], ['irs.md', IRS], ['vv-plan.md', partial]) }, { layers: ALL_LAYERS })
    expect(result.errors.join()).not.toContain('未覆盖 REQ-001')
    expect(result.errors.join()).toContain('未覆盖 IF-001')
  })

  it('MR 没被 StRS 追溯 = 未覆盖', () => {
    const result = checkRequirements({ docs: docs(['mrd.md', MRD]) })
    expect(result.errors.join()).toContain('未覆盖 MR-001')
  })

  // 覆盖补口 2026-12-14：headings 定义块的 `covers:` 与 source/traces 同源派生 covers 边。
  it('headings 定义块的 covers 字段派生成 covers 边', () => {
    const syrs = yaml('SyRS', 'headings', '### REQ-003 系统应能对账\n\n- status: 草案\n- covers: [REQ-002]\n')
    const result = checkRequirements({
      meta: meta(['slug: covers-headings', 'layers: [MRD, StRS, PRD, SyRS]', 'numbering: identity']),
      docs: docs(['mrd.md', MRD], ['strs.md', STRS], ['prd.md', PRD], ['syrs.md', syrs]),
    })
    expect(result.errors, result.errors.join('\n')).toEqual([])
    expect(result.index.edges).toContainEqual(expect.objectContaining({ from: 'REQ-003', to: 'REQ-002', type: 'covers' }))
    expect(result.index.matrix['REQ-002']).toContain('REQ-003')
  })

  it('区间计数断言（R8）→ 红', () => {
    const range = docs(['mrd.md', MRD], ['strs.md', STRS.replace('- owner: cmo', '- owner: cmo\n- 覆盖 IF-001~IF-021 共 21 条')])
    const result = checkRequirements({ docs: range })
    expect(result.errors.join()).toContain('区间计数断言')
  })
})

describe('范围与豁免（meta 标记）', () => {
  it('无 `numbering:` 标记 → skipped（旧动议只读豁免）', () => {
    const result = checkRequirements({ meta: meta(['slug: old-motion', 'kickoff: 2026-01-01']), docs: clean() })
    expect(result.skipped).toBe(true)
    expect(result.reason).toContain('只读豁免')
    expect(result.errors).toEqual([])
  })

  it('旧中文 编号体系/需求层 不再解析（canonical = numbering/layers）', () => {
    const result = checkRequirements({ meta: meta(['slug: old-motion', '编号体系: identity', '需求层: MRD']), docs: clean() })
    expect(result.skipped).toBe(true)
    expect(result.errors).toEqual([])
  })

  it('`numbering: identity` + `layers:` → 缺层判红', () => {
    const result = checkRequirements({
      meta: meta(['slug: new-motion', 'numbering: identity', 'layers: MRD, StRS, PRD, SyRS']),
      docs: docs(['mrd.md', MRD], ['strs.md', STRS], ['prd.md', PRD]),
    })
    expect(result.errors.join()).toContain('缺层 SyRS')
  })

  it('模板占位符是「已声明但非法」，不豁免闸门（盲审 2026-11-24）', () => {
    const result = checkRequirements({ meta: meta(['numbering: <identity (write it here)>']), docs: clean() })
    expect(result.skipped).toBe(false)
    expect(result.errors.join()).toContain('不在词表')
  })

  it('未知编号体系值 → 红（不静默跳过）', () => {
    const result = checkRequirements({ meta: meta(['numbering: legacy']), docs: clean() })
    expect(result.errors.join()).toContain('不在词表')
  })

  it('空值 `numbering:` 也是坏声明（declared 但不合法）——present 闸门同读这一个判据', () => {
    expect(numberingMarker(undefined)).toEqual({ declared: false, value: '', valid: false })
    expect(numberingMarker('slug: demo\n')).toEqual({ declared: false, value: '', valid: false })
    expect(numberingMarker('numbering:\n')).toEqual({ declared: true, value: '', valid: false })
    expect(numberingMarker('numbering: legacy\n')).toEqual({ declared: true, value: 'legacy', valid: false })
    expect(numberingMarker('numbering: identity\n')).toEqual({ declared: true, value: 'identity', valid: true })
    const result = checkRequirements({ meta: meta(['numbering:']), docs: clean() })
    expect(result.skipped).toBe(false)
    expect(result.errors.join()).toContain('不在词表')
  })
})

describe('产品类型包覆盖（2026-11-09）', () => {
  it('defaultLayers 覆盖缺省范围：不写需求层时不再要求 StRS', () => {
    const result = checkRequirements(
      { meta: meta(['numbering: identity']), docs: docs(['mrd.md', MRD], ['prd.md', PRD]) },
      { defaultLayers: ['MRD', 'PRD'] },
    )
    expect(result.layers).toEqual(['MRD', 'PRD'])
    expect(result.errors.join(), '不得再要求 StRS').not.toContain('缺层 StRS')
  })

  it('retiredPrefixes 为空：VR-001 不再判退役词', () => {
    const prd = `${PRD}\n- 验证：VR-001\n`
    const result = checkRequirements(
      { meta: meta(['numbering: identity', 'layers: MRD, PRD']), docs: docs(['mrd.md', MRD], ['prd.md', prd]) },
      { retiredPrefixes: [] },
    )
    expect(result.errors.join(), 'VR-001 不应判退役词').not.toContain('退役词')
  })

  it('未覆盖前缀仍按默认判红（回归：空数组不是关闭整个词表）', () => {
    const prd = `${PRD}\n- 验证：VR-001\n`
    const result = checkRequirements({ meta: meta(['numbering: identity', 'layers: MRD, PRD']), docs: docs(['mrd.md', MRD], ['prd.md', prd]) })
    expect(result.errors.join()).toContain('退役词 VR-001')
  })
})

describe('文档文本形状层与 /prd check 同源（BUG-160/162）', () => {
  const check = (prdText: string) => checkRequirements(
    { meta: meta(['numbering: identity', 'layers: MRD, PRD']), docs: docs(['mrd.md', MRD], ['prd.md', prdText]) },
    { layers: ['MRD', 'PRD'] },
  )

  it('BOM 不再让合法文档缺头/缺层：结论与 LF 版一致', () => {
    const lf = check(PRD)
    const bom = check(`\uFEFF${PRD}`)
    expect(bom.errors, bom.errors.join()).toEqual(lf.errors)
    expect(lf.errors.join()).not.toContain('缺 layer/definition 头')
    expect(validateProductDocs(MRD, `\uFEFF${PRD}`).ok).toBe(validateProductDocs(MRD, PRD).ok)
  })

  it('围栏里的示例 REQ 不进索引（两个校验器都不多出 REQ-999）', () => {
    const lf = check(PRD)
    const fenced = `${PRD}\n\`\`\`markdown\n### REQ-999 示例\n- status: 草案\n\`\`\`\n`
    const fencedResult = check(fenced)
    expect(fencedResult.errors, fencedResult.errors.join()).toEqual(lf.errors)
    expect(fencedResult.errors.join()).not.toContain('REQ-999')
    expect(validateProductDocs(MRD, fenced).errors.join()).not.toContain('REQ-999')
  })

  it('HTML 注释里的示例 REQ 同样不进索引', () => {
    const lf = check(PRD)
    const commented = `${PRD}\n<!--\n### REQ-999 示例\n- status: 草案\n-->\n`
    const result = check(commented)
    expect(result.errors, result.errors.join()).toEqual(lf.errors)
    expect(result.errors.join()).not.toContain('REQ-999')
  })
})

describe('未闭合注释的根因报错（BUG-169）', () => {
  it('/req check 报注释未闭合，不级联成缺层', () => {
    const broken = `${PRD}\n<!-- 未闭合\n`
    const result = checkRequirements(
      { meta: meta(['numbering: identity', 'layers: MRD, PRD']), docs: docs(['mrd.md', MRD], ['prd.md', broken]) },
      { layers: ['MRD', 'PRD'] },
    )
    expect(result.errors.join()).toContain('HTML 注释未闭合')
    expect(result.errors.join()).not.toContain('缺层 PRD')
  })
})

// 负例留证 2026-11-24：不给 checkRequirements 传 text（错误明细回中文）⇒ 本用例红。BUG-338
describe('错误明细语言（BUG-338）', () => {
  it('en：坏文档的诊断零汉字', () => {
    const result = checkRequirements({
      docs: [
        { rel: 'drafts/prd.md', text: '---\nlayer: PRD\ndefinition: headings\n---\n\n## Slices\n| slice | Goal | Requirements | Exit |\n|---|---|---|---|\n| S1 | x | REQ-001 | y |\n' },
      ],
    }, { text: (_zh: string, en: string) => en })
    expect(result.ok).toBe(false)
    expect(result.errors.length).toBeGreaterThan(0)
    for (const error of result.errors) expect(error).not.toMatch(/[\u3400-\u9fff]/u)
  })
})

// 覆盖 BUG-338 新增的语言/诊断分支（默认 zh 与 en 两路）。
describe('诊断分支覆盖（BUG-338）', () => {
  it('numbering 词表外 / meta 层未知 / json-ledger 缺块都出诊断', () => {
    const badNumbering = checkRequirements({
      meta: { rel: 'meta.md', text: 'numbering: bogus\n' },
      docs: [],
    })
    expect(badNumbering.ok).toBe(false)
    expect(badNumbering.errors.join('\n')).toContain('不在词表')

    const unknownLayer = checkRequirements({
      meta: { rel: 'meta.md', text: 'numbering: identity\nlayers: MRD,Nope\n' },
      docs: [],
    })
    expect(unknownLayer.errors.join('\n')).toContain('未知层')

    const missingLedger = checkRequirements({
      docs: [{ rel: 'drafts/mrd.md', text: yaml('MRD', 'json-ledger', 'no block') }],
    })
    expect(missingLedger.errors.join('\n')).toContain('没有 json 账本代码块')
  })
})

// 负例留证 2026-11-24：让 numberingMarker 退回裸正则（不认引号/注释/冒号前空格/占位符）⇒ 本组红。BUG-370
describe('numberingMarker 与 meta 标量同口径（BUG-370）', () => {
  const cases: Array<[string, { declared: boolean; valid: boolean }]> = [
    ['numbering: identity', { declared: true, valid: true }],
    ['numbering: "identity"', { declared: true, valid: true }],
    ["numbering: 'identity'", { declared: true, valid: true }],
    ['numbering: identity # 旧动议', { declared: true, valid: true }],
    ['numbering : identity', { declared: true, valid: true }],
    ['numbering: <identity (write it here)>', { declared: true, valid: false }],
    ['numbering: ghost', { declared: true, valid: false }],
    ['numbering:', { declared: true, valid: false }],
  ]
  for (const [line, expected] of cases) {
    it(`${JSON.stringify(line)} → declared=${String(expected.declared)} valid=${String(expected.valid)}`, () => {
      expect(numberingMarker(`slug: demo\n${line}\n`)).toMatchObject(expected)
    })
  }
})

// 负例留证 2026-11-24：退役词/区间断言改回裸全文扫描 ⇒ 围栏/行内代码引用被判红（BUG-382）。结构行过滤即绿。
describe('退役词/区间断言的结构敏感（BUG-382）', () => {
  const scope = meta(['numbering: identity', 'layers: MRD, PRD'])
  it('围栏与行内代码里的引用不算声明；正文仍判红', () => {
    const base = clean()
    const fenced = base.map(doc => doc.rel === 'drafts/prd.md'
      ? { ...doc, text: `${doc.text}\n\`\`\`\nSTR-12 已退役\n\`\`\`\n` }
      : doc)
    expect(checkRequirements({ meta: scope, docs: fenced }).errors).toEqual([])
    const inline = base.map(doc => doc.rel === 'drafts/prd.md'
      ? { ...doc, text: `${doc.text}\n不要把旧编号写成 \`REQ-001 ~ REQ-004\`。\n` }
      : doc)
    expect(checkRequirements({ meta: scope, docs: inline }).errors).toEqual([])
    const body = base.map(doc => doc.rel === 'drafts/prd.md'
      ? { ...doc, text: `${doc.text}\nSTR-12 已退役，覆盖 REQ-001 ~ REQ-004。\n` }
      : doc)
    expect(checkRequirements({ meta: scope, docs: body }).errors.length).toBeGreaterThan(0)
  })
})

// 负例留证 2026-11-28：去掉 requirements-check.ts 对 recommendation === 'no-go' 的覆盖豁免 ⇒ 本用例红；豁免并记录 exemptedNoGo 后绿。BUG-420
// 负例留证 2026-12-04：BUG-491/492/504/505 —— 回退 tcScope 直接成员判定、去掉非需求标题截断、恢复全行扫 ID_PATTERN 或 metaListField 吞错回落 ⇒ 新增四组用例红；修复后绿。
describe('no-go MR 覆盖豁免（BUG-420）', () => {
  it('MRD 含 no-go 机会且未进下游 StRS/PRD 时同时过检并在 exemptedNoGo 记录', () => {
    const scope = meta(['numbering: identity', 'layers: MRD, StRS, PRD'])
    const mrdWithNoGo = yaml('MRD', 'json-ledger', `\`\`\`json\n${JSON.stringify({
      mrd: {
        version: '0.1',
        status: 'draft',
        opportunities: [
          { id: 'MR-001', title: '主流 SaaS', segment: 'S', pain: 'P', evidence: [{ kind: 'fact', source: '访谈' }], recommendation: 'go' },
          { id: 'MR-002', title: '不具经济性直投', segment: 'S2', pain: 'P2', evidence: [{ kind: 'fact', source: '复盘' }], recommendation: 'no-go' },
        ],
      },
    })}\n\`\`\``)
    const docs = [
      { rel: 'drafts/mrd.md', text: mrdWithNoGo },
      { rel: 'drafts/strs.md', text: yaml('StRS', 'headings', '### REQ-001 利益相关方诉求\n- traces: [MR-001]\n') },
      { rel: 'drafts/prd.md', text: yaml('PRD', 'headings', '### REQ-002 产品需求\n- source: [MR-001]\n- traces: [REQ-001]\n') },
    ]
    const res = checkRequirements({ meta: scope, docs })
    expect(res.ok, res.errors.join('\n')).toBe(true)
    expect(res.index.uncovered).toEqual([])
    expect(res.index.exemptedNoGo).toEqual(['MR-002'])
  })
})

describe('多层传递覆盖与切片/表解析边界（BUG-491/492/504/505）', () => {
  it('五层链中 TC 覆盖末端 SyRS IF-001 时传递覆盖 StRS/PRD REQ，且 TC 直指 PRD 跳过 SyRS 仍判未覆盖（BUG-491）', () => {
    const mrdOk = yaml('MRD', 'json-ledger', `\`\`\`json\n${JSON.stringify({
      version: '1.0',
      status: 'accepted',
      mrd: {
        opportunities: [{ id: 'MR-001', title: 'o1', segment: 's', pain: 'p', evidence: [{ kind: 'fact', source: 'x' }], recommendation: 'go' }],
      },
    })}\n\`\`\``)
    const syrsIf = yaml('SyRS', 'headings', '### IF-001\n- status: draft\n- traces: [REQ-002]\n')
    const vvIf = yaml('V&V', 'table-rows', '| id | covers | title |\n|---|---|---|\n| TC-001 | IF-001 | verify |\n')
    const transitive = checkRequirements({
      meta: meta(['slug: m1a', 'layers: [MRD, StRS, PRD, SyRS, V&V]', 'numbering: identity']),
      docs: docs(['mrd.md', mrdOk], ['strs.md', STRS], ['prd.md', PRD], ['syrs.md', syrsIf], ['vv-plan.md', vvIf]),
    })
    expect(transitive.ok, transitive.errors.join('\n')).toBe(true)
    expect(transitive.index.uncovered).toEqual([])

    const skippedSyrs = checkRequirements({
      meta: meta(['slug: m1b', 'layers: [MRD, StRS, PRD, SyRS, V&V]', 'numbering: identity']),
      docs: [
        ...docs(['mrd.md', mrdOk], ['strs.md', STRS], ['prd.md', PRD]),
        { rel: 'drafts/syrs.md', text: yaml('SyRS', 'headings', '### REQ-003\n- status: draft\n- traces: [REQ-001]\n') },
        { rel: 'drafts/vv-plan.md', text: yaml('V&V', 'table-rows', '| id | covers |\n|---|---|\n| TC-001 | REQ-002, REQ-003 |\n') },
      ],
    })
    expect(skippedSyrs.ok).toBe(false)
    expect(skippedSyrs.index.uncovered).toContain('REQ-002')
  })

  // 负例留证 2026-12-04：移除 headingDefinitions 遇同/高阶非编号标题的截断后，## Open items 的 status/traces 覆盖 REQ-001 导致断言红（BUG-492）
  it('末尾非需求小节（如 ## Open items）不覆盖最后一条 REQ 的字段（BUG-492）', () => {
    const trailing = `${STRS}\n## Open items\n- status: blocked\n- traces: [MR-999]\n`
    const res = checkRequirements({
      meta: meta(['slug: m2', 'layers: [MRD, StRS]', 'numbering: identity']),
      docs: docs(['mrd.md', MRD], ['strs.md', trailing]),
    })
    expect(res.ok, res.errors.join('\n')).toBe(true)
    const req1 = res.index.definitions.find(d => d.id === 'REQ-001')
    expect(req1?.status).toBe('草案')
    expect(req1?.traces).toEqual(['MR-001'])
  })

  // 负例留证 2026-12-04：让 tableRowDefinitions 对 V&V 表采信非首列上游 REQ-002 后，触发「重复定义 REQ-002」红（BUG-504）
  it('V&V 追溯矩阵表首列上游 REQ 不注册为重复定义（BUG-504）', () => {
    const vvWithMatrix = yaml('V&V', 'table-rows', [
      '| req | cases | covers |',
      '|---|---|---|',
      '| REQ-002 | 1 | TC-001 |',
      '',
      '| id | covers | title |',
      '|---|---|---|',
      '| TC-001 | REQ-002 | ok |',
    ].join('\n'))
    const res = checkRequirements({
      meta: meta(['slug: m3', 'layers: [MRD, StRS, PRD, V&V]', 'numbering: identity']),
      docs: docs(['mrd.md', MRD], ['strs.md', STRS], ['prd.md', PRD], ['vv-plan.md', vvWithMatrix]),
    })
    expect(res.errors.join('\n')).not.toContain('重复定义 REQ-002')
    expect(res.ok, res.errors.join('\n')).toBe(true)
  })

  // 负例留证 2026-12-04：让 metaLayers 对格式错误或空列表 layers: 回退 DEFAULT_LAYERS 后，res.layers 非空且缺失预期错误导致本条红（BUG-505）
  it('坏语法或空 layers: 显式报错且不回退 DEFAULT_LAYERS（BUG-505）', () => {
    const badQuote = checkRequirements({
      meta: meta(['slug: m4', 'layers: "PRD, SyRS', 'numbering: identity']),
      docs: [],
    })
    expect(badQuote.ok).toBe(false)
    expect(badQuote.layers).toEqual([])
    expect(badQuote.errors.some(e => e.includes('layers'))).toBe(true)
    expect(badQuote.errors.join('\n')).not.toContain('缺层 MRD')

    const emptyList = checkRequirements({
      meta: meta(['slug: m5', 'layers: []', 'numbering: identity']),
      docs: [],
    })
    expect(emptyList.ok).toBe(false)
    expect(emptyList.layers).toEqual([])
    expect(emptyList.errors.some(e => e.includes('layers'))).toBe(true)
  })

  // 负例留证 2026-12-05：BUG-543 —— jsonLedgerDefinitions 对 json-ledger `null` / `[null]` 直接读取 parsed.mrd / item.id 抛 TypeError ⇒ 本用例红；
  // 补齐 isRecord 守卫后绿。BUG-543
  it('BUG-543：json-ledger 顶层 null / 非对象或含 null 数组项返回结构化错误而不抛 TypeError', () => {
    const nullRoot = checkRequirements({
      meta: meta(['slug: m-null', 'layers: [MRD]', 'numbering: identity']),
      docs: docs(['mrd.md', '---\nlayer: MRD\ndefinition: json-ledger\n---\n\n```json\nnull\n```\n']),
    })
    expect(nullRoot.ok).toBe(false)
    expect(nullRoot.errors.length).toBeGreaterThan(0)

    const nullElem = checkRequirements({
      meta: meta(['slug: m-null-arr', 'layers: [MRD, PRD]', 'numbering: identity']),
      docs: docs(
        ['mrd.md', '---\nlayer: MRD\ndefinition: json-ledger\n---\n\n```json\n{"mrd":{"opportunities":[null]}}\n```\n'],
        ['prd.md', '---\nlayer: PRD\ndefinition: json-ledger\n---\n\n```json\n{"prd":{"requirements":[null]}}\n```\n'],
      ),
    })
    expect(nullElem.ok).toBe(false)
    expect(nullElem.errors.length).toBeGreaterThan(0)
  })
})

// 负例留证 2026-12-21：BUG-900 —— layers 的空白/分号写法被 validateProductTypeLayers 接受、却被 checkRequirements 判未知层。
describe('BUG-900：layers 的空白/分号分词', () => {
  it('BUG-900：layers: MRD StRS PRD（空白/分号）不再被判未知层', () => {
    const mrd = readFileSync(join(ROOT, 'packages/company-pack/content/templates/mrd.md'), 'utf8')
    const strs = readFileSync(join(ROOT, 'packages/company-pack/content/templates/strs.md'), 'utf8')
    const prd = readFileSync(join(ROOT, 'packages/company-pack/content/templates/prd.md'), 'utf8')
    const meta = '---\nproductType: business-software\nnumbering: identity\nlayers: MRD StRS PRD\n---\n'
    const r = checkRequirements({ meta: { rel: 'meta.md', text: meta }, docs: [
      { rel: 'drafts/mrd.md', text: mrd }, { rel: 'drafts/strs.md', text: strs }, { rel: 'drafts/prd.md', text: prd },
    ] })
    expect(r.ok).toBe(true)
  })
})

// 负例留证 2026-12-22：BUG-939 —— AC 编号父号与所在 REQ 小节不一致（AC-001-1 写在 ### REQ-002 下）旧 checkRequirements 仍 ok；补小节一致性后红。
describe('BUG-939：AC 编号与所在 REQ 小节一致', () => {
  it('BUG-939：AC-001-1 写在 REQ-002 小节下被 checkRequirements 判红', () => {
    const bad = clean().map(doc => doc.rel === 'drafts/prd.md' ? { ...doc, text: doc.text.replace('AC-002-1', 'AC-001-1') } : doc)
    const result = checkRequirements({ docs: bad })
    expect(result.ok).toBe(false)
    expect(result.errors.join()).toContain('REQ 小节')
    expect(result.errors.join()).toContain('AC-001-1')
  })
})

// 负例留证 2026-12-22：BUG-942 —— parseHeader 的闭合 --- 不锚行尾，---junk 被当合法头 → /req check 假绿。
describe('BUG-942：parseHeader 闭合分隔符要锚行尾', () => {
  it('BUG-942：---junk 闭合行不再被 parseHeader 接受', () => {
    expect(parseHeader('---\nlayer: PRD\ndefinition: headings\n---junk\n# x\n')).toBeNull()
    expect(parseHeader('---\nlayer: PRD\ndefinition: headings\n---\n# x\n')).toEqual({ layer: 'PRD', definition: 'headings' })
  })
})
