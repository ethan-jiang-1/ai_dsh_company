// 负例留证 2026-11-14：把 markdown-shape-core.js 长围栏闭合判据 `>= fence.length` 改为 `>= 3` ⇒ seed=3 与 BUG-176 当场红；
// 关掉 splitTableRow `\\` 转义 ⇒ seed=0 line=32 与 BUG-165 / BUG-172 红；关掉 scanDocumentDetailed `\` 转义 ⇒ seed=1 ATX 标题差分红；
// 去掉归一化/注释/跨行闭合判据 ⇒ BUG-152 / BUG-168 / BUG-181 红；还原即绿。
import { describe, expect, it } from 'vitest'
import {
  normalizeDocument,
  scanDocumentDetailed,
  sectionRange,
  sectionStructuralText,
  splitTableRow,
} from '../../../packages/company-pack/src/lib/docs/markdown-shape'
import { parseGfmAst } from '../../../tools/lib/core/repo-markdown.ts'
import { makeDocDetailed } from '../../support/doc-grammar'

// 日常 keyless 回归轻量抽样（60 例覆盖全语法轴与历史回归 seed=0/1/3）；全量 1000 例由 weekly generative.e2e.mjs 跑（BUG-406）。
const CASES = Number(process.env.MARKDOWN_SHAPE_CASES ?? 60)

interface MdastNode {
  readonly type: string
  readonly depth?: number
  readonly lang?: string | null
  readonly value?: string
  readonly children?: readonly MdastNode[]
  readonly position?: {
    readonly start: { readonly line: number }
    readonly end: { readonly line: number }
  }
}

function renderTableCell(cell: MdastNode): string {
  return (cell.children ?? [])
    .map(node => (node.type === 'inlineCode' ? `\`${node.value ?? ''}\`` : (node.value ?? '')))
    .join('')
}

function collectAstProjection(root: MdastNode, normalizedLines: readonly string[]): {
  readonly headingLines: readonly number[]
  readonly topFences: readonly { readonly startLine: number; readonly lang: string; readonly content: string }[]
  readonly indentedCodeRanges: readonly { readonly startLine: number; readonly endLine: number }[]
  readonly tableDataRows: readonly { readonly line: number; readonly cells: readonly string[] }[]
} {
  const headingLines: number[] = []
  const topFences: { startLine: number; lang: string; content: string }[] = []
  const indentedCodeRanges: { startLine: number; endLine: number }[] = []
  const tableDataRows: { line: number; cells: readonly string[] }[] = []

  for (const child of root.children ?? []) {
    const startLine = child.position?.start.line ?? 0
    const endLine = child.position?.end.line ?? 0
    if (child.type === 'heading' && startLine > 0 && startLine === endLine) {
      headingLines.push(startLine)
    } else if (child.type === 'code' && startLine > 0) {
      const openingRaw = normalizedLines[startLine - 1] ?? ''
      if (/^[ ]{0,3}(?:`{3,}|~{3,})/.test(openingRaw)) {
        topFences.push({
          startLine,
          lang: child.lang ?? '',
          content: child.value ?? '',
        })
      } else {
        indentedCodeRanges.push({ startLine, endLine: Math.max(startLine, endLine) })
      }
    } else if (child.type === 'table') {
      const rows = child.children ?? []
      // rows[0] = 表头行，rows[1..] = 数据行（分隔线不在 AST children 中）
      for (const row of rows.slice(1)) {
        const line = row.position?.start.line ?? 0
        if (line > 0) {
          tableDataRows.push({ line, cells: (row.children ?? []).map(renderTableCell) })
        }
      }
    }
  }
  return { headingLines, topFences, indentedCodeRanges, tableDataRows }
}

describe(`markdown-shape × mdast 独立真值差分（seeded，${String(CASES)} 例）`, () => {
  it('归一化幂等：scan(normalize(x)) 与 scan(x) 完全同形', () => {
    for (let seed = 0; seed < CASES; seed += 1) {
      const { text } = makeDocDetailed(seed)
      const once = scanDocumentDetailed(text)
      const twice = scanDocumentDetailed(normalizeDocument(text))
      expect(twice, `seed=${String(seed)}`).toEqual(once)
      expect(normalizeDocument(normalizeDocument(text)), `seed=${String(seed)} 归一化不幂等`).toBe(normalizeDocument(text))
    }
  })

  it('结构标题行、缩进代码块、闭合顶层围栏载荷、GFM 表格逐格转义结果与 mdast 一致（已声明 BUG-181 跨行反引号策略除外）', () => {
    for (let seed = 0; seed < CASES; seed += 1) {
      const generated = makeDocDetailed(seed)
      const normalizedLines = normalizeDocument(generated.text).split('\n')
      const scan = scanDocumentDetailed(generated.text)
      const ast = parseGfmAst(generated.text) as MdastNode
      const expected = collectAstProjection(ast, normalizedLines)
      const policySpanSet = new Set(generated.multilineSpanLines)

      // 1) 已声明的 BUG-181 跨行反引号内部行在 pack 原语中必须是非结构行
      for (const lineNumber of policySpanSet) {
        expect(
          scan.lines[lineNumber - 1]?.structural,
          `seed=${String(seed)} line=${String(lineNumber)} 跨行反引号策略行未标非结构`,
        ).toBe(false)
      }

      // 1b) CommonMark §4.4 顶层 4+ 空格缩进代码块内的非空行在 pack 原语中必须是非结构行
      for (const range of expected.indentedCodeRanges) {
        for (let lineNumber = range.startLine; lineNumber <= range.endLine; lineNumber += 1) {
          if ((normalizedLines[lineNumber - 1] ?? '').trim() === '') continue
          expect(
            scan.lines[lineNumber - 1]?.structural,
            `seed=${String(seed)} line=${String(lineNumber)} 4+ 空格缩进代码块行被误判为结构行`,
          ).toBe(false)
        }
      }

      // 2) 除已声明 BUG-181 跨行反引号行外，ATX 标题行集合与 mdast 完全一致
      const ourHeadingLines: number[] = []
      for (const [index, entry] of scan.lines.entries()) {
        const lineNumber = index + 1
        if (policySpanSet.has(lineNumber)) continue
        if (entry.structural && /^[ ]{0,3}#{1,6}(?:\s|$)/.test(entry.text)) {
          ourHeadingLines.push(lineNumber)
        }
      }
      const expectedHeadingsOutsideSpan = expected.headingLines.filter(line => !policySpanSet.has(line))
      expect(ourHeadingLines, `seed=${String(seed)} ATX 结构标题行与 mdast 分叉`).toEqual(expectedHeadingsOutsideSpan)

      // 3) 闭合顶层围栏块（排除尾部故意未闭合围栏）：起点行号、语言前缀、代码内容与 mdast 一致
      const expectedClosedFences = generated.hasUnclosedFence
        ? expected.topFences.slice(0, -1)
        : expected.topFences
      expect(
        scan.fences.map(fence => ({
          startLine: fence.startLine,
          lang: fence.info.split(/\s+/)[0] ?? '',
          content: fence.content,
        })),
        `seed=${String(seed)} 顶层围栏块载荷与 mdast 分叉`,
      ).toEqual(expectedClosedFences)

      // 4) 未闭合块级 HTML 注释诊断与生成器真值一致
      expect(scan.unclosedCommentLine !== undefined, `seed=${String(seed)} 未闭合注释诊断不一致`).toBe(
        generated.hasUnclosedBlockComment,
      )

      // 5) GFM 表格数据行：splitTableRow 切出的单元格字符串数组（转义还原后）与 mdast tableCell 完全一致
      for (const row of expected.tableDataRows) {
        const rawLine = normalizedLines[row.line - 1] ?? ''
        expect(scan.lines[row.line - 1]?.structural, `seed=${String(seed)} line=${String(row.line)} 真表格行被误吞`).toBe(true)
        expect(splitTableRow(rawLine), `seed=${String(seed)} line=${String(row.line)} 表格单元格转义切分与 mdast 不一致`).toEqual(row.cells)
      }
    }
  })

  it('历史真实解析缺陷定点重放（BUG-152 / 165 / 168 / 172 / 176 / 181）', () => {
    // BUG-152：UTF-8 BOM + CRLF + 孤立 CR 归一化后节切分不漂移
    const bomCr = '\uFEFF---\r\nstatus: 已修\r\n---\r## 修复证据\r- 改动面：`a.ts`\r\n'
    expect(sectionStructuralText(bomCr, '修复证据')).toContain('- 改动面：`a.ts`')

    // BUG-165 / BUG-172：表格转义竖线、双反斜杠后真分隔竖线、行尾奇数反斜杠
    expect(splitTableRow('| S1 | A \\| B | C:\\\\ | 末列\\|')).toEqual(['S1', 'A | B', 'C:\\', '末列|'])

    // BUG-168：行内代码里的 `<!--` 不吞后文；单行注释吞同行尾部假标题
    const inlineLiteral = ['支持 `<!--` 语法。', '', '<!-- 注释 --> ## 修复证据', '', '## 修复证据', '- 改动面：`real.ts`'].join('\n')
    expect(sectionRange(inlineLiteral, '修复证据')?.start).toBe(4)

    // BUG-176：4 反引号示例围栏内嵌 3 反引号 json 块不进顶层 fences
    const nestedFence = ['````markdown', '```json', '{"fake":true}', '```', '````', '', '```json', '{"real":true}', '```'].join('\n')
    expect(scanDocumentDetailed(nestedFence).fences).toEqual([
      { info: 'markdown', content: '```json\n{"fake":true}\n```', startLine: 1 },
      { info: 'json', content: '{"real":true}', startLine: 7 },
    ])

    // BUG-181：段落内跨行反引号中的假标题与闭合行尾部都不成结构标题
    const multilineSpan = ['- userStory: `示例开始', '## 修复证据', '### REQ-999` ## 修复证据', '', '## 修复证据', '- 改动面：`ok.ts`'].join('\n')
    expect(sectionRange(multilineSpan, '修复证据')?.start).toBe(4)
  })
})

// 负例留证 2026-12-04：BUG-503 —— inlineCommentUntil 闭合行直接丢弃整行时，`-->` 后的结构内容失踪转红；保留缩进并送回行内扫描后绿。
describe('跨行内联 HTML 注释闭合行尾部结构保留（BUG-503）', () => {
  it('保留跨行内联注释闭合 `-->` 后的结构内容、剥离同行后续注释且保持 mdast 标题一致性', () => {
    const doc = 'foo <!-- multi\nline --> ## Slices <!-- tail -->\nbar <!-- a\nb --> - status: ready\n'
    const lines = scanDocumentDetailed(doc).lines
    expect(lines[0]).toEqual({ text: 'foo ', structural: true })
    expect(lines[1]?.structural).toBe(true)
    expect(lines[1]?.text.trim()).toBe('## Slices')
    expect(lines[2]).toEqual({ text: 'bar ', structural: true })
    expect(lines[3]?.structural).toBe(true)
    expect(lines[3]?.text.trim()).toBe('- status: ready')
    // CommonMark/mdast 契约：段落内跨行内联注释闭合行后的 `##` 不是 ATX 标题
    expect(sectionRange(doc, 'Slices')).toBeUndefined()
  })
})

// 负例留证 2026-11-24：sectionRange 写死 `##` ⇒ 三级/一级 needle 永远找不到（BUG-380）。加 level 透传即绿。
describe('sectionStructuralText 的标题层级（BUG-380）', () => {
  it('按 needle 的层级定位（# / ## / ### 各自生效）', () => {
    for (const [level, marker] of [[1, '#'], [2, '##'], [3, '###']] as const) {
      const text = `${marker} Foo\nbody-${String(level)}\n`
      expect(sectionStructuralText(text, 'Foo', level)).toContain(`body-${String(level)}`)
      // 其它层级不串味
      expect(sectionStructuralText(text, 'Foo', level === 1 ? 2 : 1)).toBeUndefined()
    }
  })
})

// 负例留证 2026-12-23：BUG-1073 —— frontmatterEndOffset 放宽后将 --- 之间任意散文判为 frontmatter。
describe('BUG-1073：frontmatterEndOffset 拒绝非 YAML 散文', () => {
  it('BUG-1073：--- 之间混入多段散文返回 frontmatterEndOffset=undefined，合法带空行 frontmatter 仍识别', () => {
    const prose = '---\nNote: intro\nThis is a whole paragraph of prose that is NOT YAML at all.\n\nSecond paragraph.\n---\n# Body'
    expect(scanDocumentDetailed(prose).frontmatterEndOffset).toBeUndefined()
    expect(scanDocumentDetailed('---\nhttps://example.com\n---\n# Body').frontmatterEndOffset).toBeUndefined()
    expect(scanDocumentDetailed('---\nNote: intro\n- bullet 1\n- bullet 2\n---\n# Body').frontmatterEndOffset).toBeUndefined()
    const valid = '---\ntitle: Demo\n\n# comment\nstatus: ok\ntags:\n- a\n- b\n---\n# Body'
    expect(scanDocumentDetailed(valid).frontmatterEndOffset).toBe(8)
  })

  it('覆盖 splitFrontmatter BOM/CRLF/无换行未闭合、parseFrontmatterScalars 严格模式与顶层列表/注释边界', async () => {
    const { parseFrontmatterScalars, splitFrontmatter } = await import('../../../packages/company-pack/src/lib/docs/markdown-shape-core.ts')
    // BOM + CRLF closing fence + no trailing newline after closing fence
    expect(splitFrontmatter('\uFEFF---\r\na: 1\r\n---')).toMatchObject({ present: true, unclosed: false, block: 'a: 1', afterClosingFence: '', body: '' })
    expect(splitFrontmatter('---\na: 1\r\n---\r\nbody')).toMatchObject({ present: true, block: 'a: 1', afterClosingFence: '\r\n', body: 'body' })
    expect(splitFrontmatter('---')).toEqual({ present: false, unclosed: true, block: '', afterClosingFence: '', body: '---' })
    expect(splitFrontmatter('---\na: 1')).toEqual({ present: false, unclosed: true, block: '', afterClosingFence: '', body: '---\na: 1' })
    // parseFrontmatterScalars: strict invalid scalar, non-strict skip, block scalar indicator skip
    const badFm = '---\nblock: |2-\nbad: "unclosed\n---\nbody'
    expect(parseFrontmatterScalars(badFm, { strictScalar: true })).toMatchObject({ present: true, invalid: true })
    expect(parseFrontmatterScalars(badFm).fields.size).toBe(0)
    // Inline comment stopped by ATX heading / EOF; list item empty & tab/5-space indent; escaped backslash at end of table row
    const doc = [
      '- ',
      '-\titem',
      '-     indented',
      '---',
      'text <!-- open comment',
      '# heading stops comment',
      '| a | b \\\\|',
    ].join('\n')
    const scanned = scanDocumentDetailed(doc)
    expect(scanned.lines.at(-2)?.structural).toBe(true)
    expect(splitTableRow('| a | b \\\\|')).toEqual(['a', 'b \\'])
  })
})
