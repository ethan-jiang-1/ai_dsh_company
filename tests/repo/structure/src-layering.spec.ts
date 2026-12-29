import { describe, expect, it } from 'vitest'
import {
  ALLOWED_EDGES,
  CLIENT_ASSEMBLY_FILES,
  CLIENT_CONTRACT_DIRS,
  clientDomainEdge,
  clientDomainOf,
  edgeProblem,
  evaluateClientDomainGraph,
  evaluateSubdomainCoupling,
  findClientImportCycles,
  findLayerImportCycles,
  findSingleDomainContractFiles,
  importProblem,
  importSpecifiers,
  isNodeBuiltinSpecifier,
  layerOf,
  resolveLayerTarget,
  stripComments,
} from '../../../checks/lib/src-layering.ts'

// 2026-10-27 R3-01：分层判据的纯逻辑（门禁消费它；真树的反向红证见 checks/gates/src-layering.ts 头注）。
describe('pack 源码面分层判据', () => {
  it('相对路径 → 层（root 只有 src 顶层文件）', () => {
    expect(layerOf('index.ts')).toBe('root')
    expect(layerOf('host/catalog.ts')).toBe('host')
    expect(layerOf('lib/board.ts')).toBe('lib')
    expect(layerOf('client/Brand.tsx')).toBe('client')
    expect(layerOf('')).toBeNull()
  })

  it('允许方向与禁止方向（client/host 互不相见，lib 是叶）', () => {
    expect(ALLOWED_EDGES.client).toEqual(['client', 'lib'])
    expect(edgeProblem('client', 'lib')).toBeNull()
    expect(edgeProblem('client', 'host')).toContain('client → host')
    expect(edgeProblem('host', 'client')).toContain('host → client')
    expect(edgeProblem('lib', 'host')).toContain('lib → host')
    expect(edgeProblem('root', 'host')).toBeNull()
    expect(edgeProblem('root', 'client')).toContain('root → client')
    expect(edgeProblem('client', null)).toBeNull()
    expect(edgeProblem('unknown', 'lib')).toContain('未知层')
  })

  it('取引用：from / 动态 import / 裸 import，行号可用', () => {
    const text = [
      "import type { Context } from '@deepseek-ai/cordis'",
      "import { a } from './a.ts'",
      "const b = await import('./b.ts')",
      "import './side-effect.css'",
      "export * from './c.ts'",
    ].join('\n')
    const found = importSpecifiers(text)
    expect(found.map(item => item.specifier)).toEqual(['@deepseek-ai/cordis', './a.ts', './b.ts', './side-effect.css', './c.ts'])
    expect(found.map(item => item.line)).toEqual([1, 2, 3, 4, 5])
  })

  it('注释里的 import 不算；require 算（注释剥离保持行号）', () => {
    const text = [
      "// import { x } from 'host/x.ts'",
      "/* const y = require('../host/y.ts') */",
      "const z = require('../host/z.ts')",
      "import w = require('node:fs')",
    ].join('\n')
    const found = importSpecifiers(text)
    expect(found.map(item => ({ kind: item.kind, specifier: item.specifier, line: item.line }))).toEqual([
      { kind: 'require', specifier: '../host/z.ts', line: 3 },
      { kind: 'require', specifier: 'node:fs', line: 4 },
    ])
    expect(stripComments('a/*x\n y*/b').split('\n')).toHaveLength(2)
  })

  it('node: 内建在 lib/client 判红，在 host/root 放行', () => {
    expect(isNodeBuiltinSpecifier('node:fs')).toBe(true)
    expect(importProblem({ fromLayer: 'lib', relativePath: 'lib/x.ts', specifier: 'node:fs' })).toContain('node:fs')
    expect(importProblem({ fromLayer: 'client', relativePath: 'client/x.ts', specifier: 'node:path' })).toContain('node:path')
    expect(importProblem({ fromLayer: 'host', relativePath: 'host/x.ts', specifier: 'node:fs' })).toBeNull()
    expect(importProblem({ fromLayer: 'lib', relativePath: 'lib/x.ts', specifier: '@deepseek-ai/cordis' })).toBeNull()
  })

  it('相对引用按 from 的目录解析；越出 src/ 判红', () => {
    expect(importProblem({ fromLayer: 'client', relativePath: 'client/Brand.tsx', specifier: './tab-icons.tsx' })).toBeNull()
    expect(importProblem({ fromLayer: 'client', relativePath: 'client/Brand.tsx', specifier: '../lib/text.ts' })).toBeNull()
    expect(importProblem({ fromLayer: 'client', relativePath: 'client/Brand.tsx', specifier: '../host/catalog.ts' })).toContain('client → host')
    expect(importProblem({ fromLayer: 'client', relativePath: 'client/x.ts', specifier: '../../outside.ts' })).toContain('越出 src/')
  })

  it('client 域内三层判据：仅装配入口与 contract/ 放行，顶层/新增跨域/陈旧基线均判红', () => {
    expect(CLIENT_CONTRACT_DIRS.has('contract')).toBe(true)
    expect(CLIENT_ASSEMBLY_FILES.has('index.ts')).toBe(true)
    expect(clientDomainOf('locales.ts')).toBe('')
    expect(clientDomainOf('ux/hq.tsx')).toBe('ux')

    expect(clientDomainEdge({ clientRel: 'index.ts', specifier: './ux/hq.tsx' })).toBeNull()
    expect(clientDomainEdge({ clientRel: 'ux/hq.tsx', specifier: '@deepseek-ai/cordis' })).toBeNull()
    expect(clientDomainEdge({ clientRel: 'ux/hq.tsx', specifier: './other.ts' })).toBeNull()
    expect(clientDomainEdge({ clientRel: 'ux/hq.tsx', specifier: '../contract/slots.ts' })).toBeNull()
    expect(clientDomainEdge({ clientRel: 'ux/hq.tsx', specifier: '../locales.ts' })).toBeNull()
    expect(clientDomainEdge({ clientRel: 'ux/hq.tsx', specifier: '../../lib/text.ts' })).toBeNull()
    expect(clientDomainEdge({ clientRel: 'index.ts', specifier: './ui/global.css?inline' })).toBeNull()
    expect(importProblem({ fromLayer: 'client', relativePath: 'client/index.ts', specifier: './ui/global.css?inline' })).toBeNull()

    const topEdge = clientDomainEdge({ clientRel: 'locales.ts', specifier: './ux/hq.tsx', line: 3 })
    expect(topEdge?.kind).toBe('top-level-to-domain')
    const crossEdge = clientDomainEdge({ clientRel: 'ux/hq.tsx', specifier: '../data/store.ts', line: 9 })
    expect(crossEdge).toEqual({
      kind: 'cross-domain',
      from: 'ux/hq.tsx',
      target: 'data/store.ts',
      fromDomain: 'ux',
      toDomain: 'data',
      line: 9,
      key: 'ux/hq.tsx -> data/store.ts',
    })

    const clean = evaluateClientDomainGraph([crossEdge!], { 'ux/hq.tsx -> data/store.ts': 1 })
    expect(clean.problems).toEqual([])
    expect(clean.crossEdgeCount).toBe(1)

    const violations = evaluateClientDomainGraph(
      [topEdge!, crossEdge!],
      { 'ux/hq.tsx -> data/store.ts': 0, 'tabs/old.tsx -> data/gone.ts': 1 },
    )
    expect(violations.problems.some(p => p.includes('顶层非装配文件引入域'))).toBe(true)
    expect(violations.problems.some(p => p.includes('超出冻结基线 0'))).toBe(true)
    expect(violations.problems.some(p => p.includes('陈旧跨域边基线 tabs/old.tsx -> data/gone.ts'))).toBe(true)
  })

  it('findClientImportCycles：无环 DAG 返回空；2 节点/3 节点/自环均报错', () => {
    expect(findClientImportCycles(
      ['a.ts', 'b.ts', 'c.ts'],
      [{ from: 'a.ts', to: 'b.ts' }, { from: 'b.ts', to: 'c.ts' }],
    )).toEqual([])

    const twoCycle = findClientImportCycles(
      ['tabs/a.ts', 'tabs/b.ts'],
      [{ from: 'tabs/a.ts', to: 'tabs/b.ts' }, { from: 'tabs/b.ts', to: 'tabs/a.ts' }],
    )
    expect(twoCycle).toEqual(['client 循环依赖：tabs/a.ts ↔ tabs/b.ts'])

    const threeCycle = findClientImportCycles(
      ['ux/a.ts', 'ux/b.ts', 'ux/c.ts', 'ux/leaf.ts'],
      [
        { from: 'ux/a.ts', to: 'ux/b.ts' },
        { from: 'ux/b.ts', to: 'ux/c.ts' },
        { from: 'ux/c.ts', to: 'ux/a.ts' },
        { from: 'ux/c.ts', to: 'ux/leaf.ts' },
      ],
    )
    expect(threeCycle).toEqual(['client 循环依赖：ux/a.ts ↔ ux/b.ts ↔ ux/c.ts'])

    const selfLoop = findClientImportCycles(['ux/a.ts'], [{ from: 'ux/a.ts', to: 'ux/a.ts' }])
    expect(selfLoop).toEqual(['client 自环依赖：ux/a.ts ↔ ux/a.ts'])
  })
})


// 负例留证 2026-12-21：BUG-867 —— 裸 fs、带 ./x/.. 的越界路径与 .js 后缀循环曾漏判。
describe('BUG-867：src-layering 严格判定', () => {
  it('BUG-867：裸 node 内建、posix 越界与 .js 后缀循环均判红', () => {
    expect(importProblem({ fromLayer: 'client', relativePath: 'client/a.ts', specifier: 'fs' })).not.toBeNull()
    expect(importProblem({ fromLayer: 'host', relativePath: 'host/a.ts', specifier: './x/../../../../lib/outside.ts' })).not.toBeNull()
    expect(findClientImportCycles(['a/x.ts', 'a/y.ts'], [
      { from: 'a/x.ts', to: 'a/y.js' },
      { from: 'a/y.ts', to: 'a/x.js' },
    ]).length).toBeGreaterThan(0)
  })
})

// 负例留证 2026-12-23：BUG-1054 —— ../../client/<sibling> 绕过跨域与成环、正则字面量 /* 吞掉后续 import、反引号动态 import/require 漏扫。
describe('BUG-1054：src-layering 防 ../../client/ 重入、正则 /* 与反引号动态导入', () => {
  it('BUG-1054：../../client/other 仍判为跨域边；正则内 /* 不吞后续 import；反引号导入被提取', () => {
    const reentry = clientDomainEdge({ clientRel: 'foo/bar.ts', specifier: '../../client/other/secret.ts', line: 2 })
    expect(reentry).not.toBeNull()
    expect(reentry?.kind).toBe('cross-domain')
    expect(reentry?.target).toBe('other/secret.ts')

    const regexSample = [
      'const re = /foo\\/*bar/;',
      "import { x } from '../host/secret.ts';",
      '/* end */',
    ].join('\n')
    expect(importSpecifiers(regexSample).map(s => s.specifier)).toEqual(['../host/secret.ts'])

    const tplSample = 'await import(`../host/secret.ts`); require(`../host/other.ts`);'
    expect(importSpecifiers(tplSample).map(s => s.specifier)).toEqual(['../host/secret.ts', '../host/other.ts'])

    // 盲审补测：JSX 闭合 </tag> 与 postfix ++ 后的同日注释不得被当成正则字面量。
    const jsxLine = "const el = <span>{x}</span> // import('../host/secret.ts')"
    const jsxBlock = "const el = <span>{x}</span> /* import('../host/secret.ts') */"
    const incDiv = "const x = a++ / b; import { s } from '../host/secret.ts' /* c */"
    const decDiv = "const y = a-- / b; return /a[\\/b]/; import { t } from '../host/other.ts'\nconst u = /unterminated\nimport { z } from '../host/z.ts'"
    expect(importSpecifiers(jsxLine)).toEqual([])
    expect(importSpecifiers(jsxBlock)).toEqual([])
    expect(importSpecifiers(incDiv).map(s => s.specifier)).toEqual(['../host/secret.ts'])
    expect(importSpecifiers(decDiv).map(s => s.specifier)).toEqual(['../host/other.ts', '../host/z.ts'])
    expect(findClientImportCycles(['a/x.mts', 'a/y.mts'], [
      { from: 'a/x.mts', to: 'a/y.mjs' },
      { from: 'a/y.mts', to: 'a/x.mjs' },
    ]).length).toBeGreaterThan(0)
  })

  it('R4-W2: resolveLayerTarget, findLayerImportCycles, evaluateSubdomainCoupling, and findSingleDomainContractFiles', () => {
    expect(resolveLayerTarget('host', 'commands/a.ts', '../shared/b.ts')).toBe('shared/b.ts')
    expect(resolveLayerTarget('host', 'commands/a.ts', '../../lib/x.ts')).toBeNull()
    expect(resolveLayerTarget('lib', 'commands/a.ts', 'zod')).toBeNull()
    expect(resolveLayerTarget('host', 'commands/a.ts', '../../host')).toBeNull()

    expect(findLayerImportCycles('host', ['a/x.ts', 'a/y.tsx', 'b/z.ts'], [
      { from: 'a/x.ts', to: 'a/y.js' },
      { from: 'a/y.tsx', to: 'a/x.js' },
      { from: 'b/z.ts', to: 'external.ts' },
    ])).toEqual(['host 循环依赖：a/x.ts ↔ a/y.tsx'])

    const okCoupling = evaluateSubdomainCoupling('lib', [
      { from: 'a/one.ts', to: 'a/two.ts' },
      { from: 'top.ts', to: 'a/two.ts' },
      { from: 'a/one.ts', to: 'b/two.ts' },
    ], { maxCrossEdges: 1, maxBiPairs: 0 })
    expect(okCoupling).toEqual({ crossEdges: 1, biPairs: [], problems: [] })

    const badCoupling = evaluateSubdomainCoupling('host', [
      { from: 'a/one.ts', to: 'b/two.ts' },
      { from: 'b/two.ts', to: 'a/one.ts' },
    ], { maxCrossEdges: 1, maxBiPairs: 0 })
    expect(badCoupling.crossEdges).toBe(2)
    expect(badCoupling.biPairs).toEqual(['a<->b'])
    expect(badCoupling.problems).toHaveLength(2)

    expect(findSingleDomainContractFiles(
      ['contract/shared.ts', 'contract/internal.ts', 'contract/single.ts', 'ux/a.tsx', 'tabs/b.tsx', 'apply.ts'],
      [
        { from: 'ux/a.tsx', to: 'contract/shared.js' },
        { from: 'tabs/b.tsx', to: 'contract/shared.ts' },
        { from: 'contract/shared.ts', to: 'contract/internal.ts' },
        { from: 'ux/a.tsx', to: 'contract/single.ts' },
        { from: 'apply.ts', to: 'contract/missing.ts' },
        { from: 'apply.ts', to: 'contract/shared.ts' },
        { from: 'ux/a.tsx', to: 'tabs/b.tsx' },
      ],
    )).toEqual(['contract/single.ts'])
  })
})
