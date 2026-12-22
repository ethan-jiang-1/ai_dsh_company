import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { checkShippedPackage, checkSourceShape, scrubDevPaths } from '../../../tools/lib/release/shipped-shape.ts'

// 覆盖率补测 2026-12-22：注释扫描的 JS 注释 token / 未闭合 CSS 注释、devDependencies 非对象、README 相对链接两侧。
describe('shipped-shape 补测：注释扫描与 manifest/README 边界', () => {
  it('scrubDevPaths 允许真实 JS 注释里的 dev 路径并替换成占位', () => {
    const single = scrubDevPaths('// tests/x.spec.ts\nconst a = 1\n')
    expect(single).toContain('仓库内路径（不随包）')
    expect(single).not.toContain('tests/x.spec.ts')
    const block = scrubDevPaths('const a = 1 /* tests/y.spec.ts */\nconst b = 2\n')
    expect(block).toContain('仓库内路径（不随包）')
    expect(block).not.toContain('tests/y.spec.ts')
  })

  it('模板字符串里未闭合的 /* 不算 CSS 注释，仍拒绝自动改写', () => {
    expect(() => scrubDevPaths('const css = `/* tests/x.spec.ts`')).toThrow(/拒绝自动改写/)
    expect(() => scrubDevPaths('const css = `/* tests/x.spec.ts`; const tail = "*/"')).toThrow(/拒绝自动改写/)
  })

  it('devDependencies 不是对象时仍报 manifest 问题但不写条数后缀', () => {
    const problems = checkShippedPackage({ pkg: { devDependencies: ['x'] }, entries: [], read: () => '' })
    expect(problems).toContain('manifest: 仍带 devDependencies')
  })

  it('source README 相对链接：在包内的不报、缺失/出包的报', () => {
    const packDir = join(ROOT, 'packages/company-pack')
    const baseRead = (rel: string) => readFileSync(join(packDir, rel), 'utf8')
    const readme = '# x\n\n[license](LICENSE)\n[gone](MISSING.md)\n[up](../outside.md)\nEnable now\n'
    const problems = checkSourceShape({
      packDir,
      readFile: rel => (rel === 'README.shipped.md' ? readme : baseRead(rel)),
    })
    const linkProblems = problems.filter(problem => problem.includes('相对链接'))
    expect(linkProblems.some(problem => problem.includes('LICENSE'))).toBe(false)
    expect(linkProblems.some(problem => problem.includes('MISSING.md'))).toBe(true)
    expect(linkProblems.some(problem => problem.includes('../outside.md'))).toBe(true)
  })
})
