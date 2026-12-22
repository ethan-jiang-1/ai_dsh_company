import { describe, expect, it } from 'vitest'
import { parseMarkdownAst } from '../../tools/lib/core/markdown-links.ts'
import {
  flattenCordisRows,
  headingSections,
  isCordisJsExpr,
  loadCordisYaml,
  loadCordisYamlPreservingJs,
  normalizeMarkdown,
  noteStatusBlock,
  noteStatusLines,
  parseFrontmatter,
  parseGfmAst,
  sectionBody,
  splitGfmTableCells,
  structuralLines,
} from '../../tools/lib/core/repo-markdown.ts'

describe('tools/lib/repo-markdown 单原语契约', () => {
  it('normalizeMarkdown 剥离 UTF-8 BOM 并把 CRLF 与孤立 CR 归一为 LF', () => {
    expect(normalizeMarkdown('\uFEFFa\r\nb\rc\n')).toBe('a\nb\nc\n')
    expect(normalizeMarkdown('')).toBe('')
  })

  it('parseFrontmatter 解析合法 YAML、拒绝非映射与坏 YAML、且不把双分隔线当头', () => {
    const ok = parseFrontmatter('\uFEFF---\r\nstatus: 待落地\r\nopened: 2026-11-14\r\n---\r\n# 标题\r\n')
    expect(ok).toEqual({
      present: true,
      data: { status: '待落地', opened: '2026-11-14' },
      body: '# 标题\n',
      bodyStartLine: 5,
    })

    const badYaml = parseFrontmatter('---\nstatus: [unclosed\n---\n正文\n')
    expect(badYaml.present).toBe(true)
    expect(badYaml.data).toBeNull()
    expect(badYaml.error).toContain('frontmatter YAML 不可解析')

    const arrayYaml = parseFrontmatter('---\n- item1\n- item2\n---\n正文\n')
    expect(arrayYaml.present).toBe(true)
    expect(arrayYaml.error).toBe('frontmatter 须为字段映射')

    const hrDoc = parseFrontmatter('---\n\n正文段落\n\n---\n## 真节\n')
    expect(hrDoc.present).toBe(false)
    expect(hrDoc.bodyStartLine).toBe(1)
  })

  it('parseGfmAst 与 headingSections 保持原文 1-based 行号并排除围栏/块注释内假标题', () => {
    const doc = [
      '---',
      'status: 已修',
      'opened: 2026-11-14',
      '---',
      '',
      '# 卡片标题',
      '',
      '```md',
      '## 修复证据',
      '- 改动面：`fake.ts`',
      '```',
      '',
      '<!--',
      '## 修复证据',
      '-->',
      '',
      '## 修复证据',
      '```md',
      '- 改动面：`in-fence.ts`',
      '```',
      '- 改动面：`real.ts`',
      '### 子节保留在同节内',
      '- 备注：保留',
      '## 证据',
      '- 尾部',
      '',
      '伪 Setext 标题',
      '---',
    ].join('\n')

    const ast = parseGfmAst(doc)
    const h1 = ast.children.find((node: { type: string; depth?: number }) => node.type === 'heading' && node.depth === 1)
    expect(h1?.position?.start?.line).toBe(6)

    const h2s = headingSections(doc, { depth: 2 })
    expect(h2s.map((sec: { rawTitle: string; startLine: number }) => [sec.rawTitle, sec.startLine])).toEqual([
      ['修复证据', 17],
      ['证据', 24],
    ])

    const structural = sectionBody(doc, '修复证据') ?? ''
    expect(structural).toContain('- 改动面：`real.ts`')
    expect(structural).toContain('### 子节保留在同节内')
    expect(structural).not.toContain('in-fence.ts')
    expect(sectionBody(doc, '修复证据', { structuralOnly: false })).toContain('in-fence.ts')
    expect(sectionBody(doc, ['修复'])).toContain('real.ts')
    expect(sectionBody(doc, (sec: { rawTitle: string }) => sec.rawTitle === '证据')).toContain('- 尾部')
    expect(sectionBody(doc, '不存在')).toBeUndefined()
  })

  it('structuralLines 擦除行内 HTML 注释但不误伤反引号里的 `<!--`', () => {
    const text = [
      '保留 `<!--` 字面与 `-->` 字面',
      '前缀 <!-- 隐藏 --> 后缀',
    ].join('\n')
    const lines = structuralLines(text)
    expect(lines[0]?.text).toBe('保留 `<!--` 字面与 `-->` 字面')
    expect(lines[1]?.text.replace(/\s+/g, ' ').trim()).toBe('前缀 后缀')
  })

  it('noteStatusLines 与 noteStatusBlock 忽略围栏内的示例 `状态：` 并拼接逻辑续行', () => {
    const note = [
      '# 标题',
      '',
      '状态：proposed（批准：2026-11-14）',
      '  续行：部分交付',
      '',
      '```md',
      '状态：implemented',
      '```',
    ].join('\n')
    const statuses = noteStatusLines(note)
    expect(statuses).toHaveLength(1)
    expect(statuses[0]?.lineNumber).toBe(3)
    expect(noteStatusBlock(note)).toBe('状态：proposed（批准：2026-11-14）\n  续行：部分交付')
    expect(noteStatusBlock('# 无状态\n')).toBe('')
  })

  it('loadCordisYaml 把 !!js Loader 表达式收成标量字符串（CORE_SCHEMA 会抛错）', () => {
    const text = [
      '- insert:',
      '    - id: probe-row',
      "      name: '@scope/pkg'",
      '      config:',
      '        path: !!js "process.getBuiltinModule(\'node:url\').fileURLToPath(new URL(\'../../x\', baseUrl))"',
      '        disabled: !!js "process.env.X === \'off\'"',
    ].join('\n')
    const document = loadCordisYaml(text) as Array<Record<string, unknown>>
    const operation = document.at(0)
    expect(operation).toBeDefined()
    const inserted = operation?.insert as Array<Record<string, unknown>>
    const row = inserted.at(0)
    expect(row).toBeDefined()
    const config = row?.config as Record<string, unknown>
    expect(config.path).toContain('baseUrl')
    expect(config.disabled).toContain("process.env.X === 'off'")
    // 同一份 !!js 文本在文档 frontmatter 面（CORE_SCHEMA）不可解析——证明 !!js 是组合方言而非普通 YAML。
    const asFrontmatter = parseFrontmatter('---\ndisabled: !!js "process.env.X === \'off\'"\n---\n')
    expect(asFrontmatter.data).toBeNull()
    expect(asFrontmatter.error ?? '').toContain('不可解析')
  })

  it('loadCordisYamlPreservingJs 保留 !!js 节点供位置/语法门禁辨识', () => {
    const parsed = loadCordisYamlPreservingJs(
      [
        '- insert:',
        '    - id: expr-row',
        '      disabled: !!js "process.env.OFF === \'1\'"',
        '      config:',
        '        count: 3',
        '        items: [a, b]',
      ].join('\n'),
    ) as Array<{ insert: Array<Record<string, unknown>> }>
    const row = parsed[0]?.insert[0]
    expect(row?.id).toBe('expr-row')
    expect(isCordisJsExpr(row?.disabled)).toBe(true)
    if (isCordisJsExpr(row?.disabled)) {
      expect(row.disabled.__jsExpr).toBe("process.env.OFF === '1'")
    }
    expect(isCordisJsExpr(row?.id)).toBe(false)
    expect(isCordisJsExpr(null)).toBe(false)
    expect(isCordisJsExpr(['x'])).toBe(false)
    expect(isCordisJsExpr({ __jsExpr: 42 })).toBe(false)
    expect(() => loadCordisYamlPreservingJs('- id: x\n  disabled: !!js\n')).toThrow()
  })

  it('flattenCordisRows 展平 insert 行 / group 嵌套 config / preset 的 config.plugins', () => {
    const operations = [
      { insert: [{ id: 'plain' }, { id: 'grouped', group: true, config: [{ id: 'inner' }] }] },
      { id: 'replace-row', name: '@scope/replaced' },
      { config: { plugins: [{ id: 'plugin-child' }] } },
    ]
    expect(flattenCordisRows(operations).map(row => row.id)).toEqual(['plain', 'grouped', 'inner', 'plugin-child'])
    expect(flattenCordisRows(undefined)).toEqual([])
    expect(flattenCordisRows([{ id: 'no-insert' }])).toEqual([])
    // group 的 config 不是数组 → 不下钻；config.plugins 不是数组 → 不下钻（两条守卫的负侧）。
    expect(flattenCordisRows([{ insert: [{ id: 'g', group: true, config: {} }, { id: 'p', config: { plugins: 'x' } }] }])
      .map(row => row.id)).toEqual(['g', 'p'])
    // name: 'cordis:group'（即使未标 group: true）同样下钻展平（BUG-1061）。
    expect(flattenCordisRows([{ insert: [{ id: 'cg', name: 'cordis:group', config: [{ id: 'cg-child' }] }] }])
      .map(row => row.id)).toEqual(['cg', 'cg-child'])
  })

  it('splitGfmTableCells 正确处理转义竖线、双反斜杠与行尾转义', () => {
    expect(splitGfmTableCells('| a | b\\|c |')).toEqual(['a', 'b|c'])
    expect(splitGfmTableCells('| a | b\\\\| c |')).toEqual(['a', 'b\\', 'c'])
    expect(splitGfmTableCells('| a | b\\|')).toEqual(['a', 'b|'])
  })

  it('parseMarkdownAst 同文复用缓存、maxEntries<=0 绕过且不落缓存、超限时清零重填', () => {
    const first = parseMarkdownAst('# cache-hit-doc\n')
    const second = parseMarkdownAst('# cache-hit-doc\n')
    expect(second).toBe(first)
    const bypassed = parseMarkdownAst('# cache-hit-doc\n', 0)
    expect(bypassed).not.toBe(first)
    expect(bypassed.type).toBe('root')
    const uncachedBypass = parseMarkdownAst('# cache-never-stored\n', 0)
    expect(parseMarkdownAst('# cache-never-stored\n')).not.toBe(uncachedBypass)
    const afterEvict = parseMarkdownAst('# cache-evict-doc\n', 1)
    expect(afterEvict.type).toBe('root')
    expect(parseMarkdownAst('# cache-hit-doc\n')).not.toBe(first)
  })

  it('structuralLines/headingSections 缓存命中、超 128KB 绕过且超容量按 FIFO 淘汰', () => {
    const big = `# big\n${'a'.repeat(130_000)}`
    expect(structuralLines(big)[0]?.text).toBe('# big')
    for (let i = 0; i < 520; i += 1) {
      expect(structuralLines(`# sv-${String(i)}\n`)[0]?.text).toBe(`# sv-${String(i)}`)
    }
    expect(headingSections('# sv-519\n\nbody\n')[0]?.rawTitle).toBe('sv-519')
  })
})
