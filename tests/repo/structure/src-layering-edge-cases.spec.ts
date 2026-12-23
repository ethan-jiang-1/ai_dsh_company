import { describe, expect, it } from 'vitest'
import {
  clientDomainEdge,
  evaluateClientDomainGraph,
  findClientImportCycles,
  importSpecifiers,
  stripComments,
} from '../../../checks/lib/src-layering.ts'

// 覆盖率补测：分层判据的边界输入（转义字符串/未闭合块注释、无法解析的引用端点、
// 跨 SCC 的已出栈边、多 SCC 排序、缺省基线回退）。只钉行为，不摸行。
describe('src-layering · 边界输入仍保持判据语义', () => {
  it('stripComments 不把转义引号当字符串结尾，未闭合块注释保留行数并整体抹白', () => {
    const withEscapes = [
      'const a = "say \\"hi\\"" // trailing comment',
      'const b = "back\\\\" // after escaped backslash',
      'const url = "http://example.test/x" // kept string is not a comment',
    ].join('\n')
    const stripped = stripComments(withEscapes)
    expect(stripped.split('\n')).toHaveLength(3)
    expect(stripped).not.toContain('trailing comment')
    expect(stripped).not.toContain('after escaped backslash')
    expect(stripped).toContain('say \\"hi\\"')
    expect(stripped).toContain('back\\\\')
    expect(stripped).toContain('"http://example.test/x"')
    // 转义引号不能让字符串提前闭合，后面的 // 仍被抹掉（等长空格）
    expect(stripped.split('\n')[0]).not.toContain('//')
    expect(stripped.split('\n')[0]?.length).toBe(withEscapes.split('\n')[0]?.length)
    // 未闭合块注释：到 EOF 都被抹成空格，换行原样保留
    const unterminated = stripComments('const x = 1 /* never closed\nconst y = 2')
    expect(unterminated.split('\n')).toHaveLength(2)
    expect(unterminated).not.toContain('never closed')
    expect(unterminated).not.toContain('const y')
    expect(unterminated.length).toBe('const x = 1 /* never closed\nconst y = 2'.length)
    // 块注释之后的真实引用仍能被取到
    expect(importSpecifiers(`${withEscapes}\nimport { x } from './x.ts'`).map(item => item.specifier)).toEqual(['./x.ts'])
  })

  it('findClientImportCycles 忽略解析不到节点的引用，并处理已出栈的横跨边与多 SCC 排序', () => {
    expect(findClientImportCycles(['a.ts'], [
      { from: 'a.ts', to: './missing.ts' },
      { from: 'ghost.ts', to: 'a.ts' },
    ])).toEqual([])

    // a→b→c 与 a→c：c 在访问 a 的邻边时已出栈（Tarjan 的 else-if 需为假）
    expect(findClientImportCycles(['a.ts', 'b.ts', 'c.ts'], [
      { from: 'a.ts', to: 'b.ts' },
      { from: 'b.ts', to: 'c.ts' },
      { from: 'a.ts', to: 'c.ts' },
    ])).toEqual([])

    // 两个互不相连的环：排序比较器被调用，输出仍按 SCC 首节点稳定排序
    const twoSccs = findClientImportCycles(['c.ts', 'd.ts', 'a.ts', 'b.ts'], [
      { from: 'a.ts', to: 'b.ts' },
      { from: 'b.ts', to: 'a.ts' },
      { from: 'c.ts', to: 'd.ts' },
      { from: 'd.ts', to: 'c.ts' },
    ])
    expect(twoSccs).toEqual([
      'client 循环依赖：a.ts ↔ b.ts',
      'client 循环依赖：c.ts ↔ d.ts',
    ])
  })

  it('evaluateClientDomainGraph 在缺省基线下把任意跨域边判为超出基线 0', () => {
    const edge = clientDomainEdge({ clientRel: 'ux/hq.tsx', specifier: '../data/store.ts', line: 7 })
    expect(edge).not.toBeNull()
    const verdict = evaluateClientDomainGraph([edge!])
    expect(verdict.crossEdgeCount).toBe(1)
    expect(verdict.problems).toHaveLength(1)
    expect(verdict.problems[0]).toContain('超出冻结基线 0')
    expect(verdict.problems[0]).toContain('ux/hq.tsx')
    expect(verdict.problems[0]).toContain('data')
  })

  it('覆盖正则字面量（含字符类与关键字后）、除号（a++ / b）、反引号动态 import 与自环 SCC', () => {
    const code = [
      'const r1 = /foo\\/*bar[/]baz/ // trailing',
      'function f(a: number, b: number) { return /x\\/*y/.test("x"); }',
      'const div1 = a++ / b; const div2 = a-- / b; // keep',
      'const bad = `tpl ${1}` /* blk */',
      'const d = import(`./dyn.ts`)',
      'const q = require(`./req.ts`)',
    ].join('\n')
    const stripped = stripComments(code)
    expect(stripped).not.toContain('trailing')
    expect(stripped).not.toContain('keep')
    expect(stripped).not.toContain('blk')
    expect(stripped).toContain('/foo\\/*bar[/]baz/')
    expect(importSpecifiers(code).map(s => s.specifier)).toEqual(['./dyn.ts', './req.ts'])
    // ../../client/<sibling> re-entry & self-loop SCC
    expect(clientDomainEdge({ clientRel: 'ux/a.ts', specifier: '../../client/tabs/b.ts' })?.kind).toBe('cross-domain')
    expect(findClientImportCycles(['a.ts'], [{ from: 'a.ts', to: './a.js' }])).toEqual(['client 自环依赖：a.ts ↔ a.ts'])
  })
})
