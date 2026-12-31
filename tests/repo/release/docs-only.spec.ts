import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import {
  CI_DOCS_ONLY_PATTERNS,
  docsOnlyChangeProblem,
  docsOnlyOutputProblem,
  parseNameStatusZ,
} from '../../../tools/lib/release/docs-only.ts'
// 负例留证 2026-11-19：`git diff --name-only` 对 rename 只给新路径，code→docs 改名被判 docs-only（BUG-281）。
// 负例留证 2026-11-19：`_dist/安装手册.md` 在 docs-only 集合里，生成的发布字节被当文档（BUG-280）。
// 负例留证 2026-11-19：`--stamp` 不比 dirty/checks，`--check` 比——同一棵树两入口结论不同（BUG-282）。

import { renderInstallManual } from '../../../tools/lib/release/install-manual.ts'
import { artifactAlignmentProblems, manualProductProblem, readinessProblems, sameTreeShas } from '../../../tools/lib/release/readiness.ts'

/**
 * release docs-only 边界与就绪判据（2026-11-19，BUG-280/281/282）。
 */

describe('name-status -z 解析（BUG-281）', () => {
  it('M/A/D 单路径与 R/C 双路径都解析', () => {
    expect(parseNameStatusZ('M\0a.md\0A\0b.md\0D\0c.md\0')).toEqual([
      { status: 'M', paths: ['a.md'] },
      { status: 'A', paths: ['b.md'] },
      { status: 'D', paths: ['c.md'] },
    ])
    expect(parseNameStatusZ('R100\0src/a.ts\0docs/a.md\0')).toEqual([{ status: 'R100', paths: ['src/a.ts', 'docs/a.md'] }])
    expect(parseNameStatusZ('C075\0src/a.ts\0docs/copy.ts\0')).toEqual([{ status: 'C075', paths: ['src/a.ts', 'docs/copy.ts'] }])
    expect(parseNameStatusZ('')).toEqual([])
    expect(parseNameStatusZ('garbage')).toEqual([])
  })
})

describe('docs-only 判据（BUG-280）', () => {
  it('docs/notes/_backlog 与根五件是 docs-only；空 diff 不是', () => {
    expect(docsOnlyOutputProblem('M\0docs/a.md\0M\0notes/b.md\0M\0_backlog/bugs/x.md\0M\0README.md\0M\0CODING_STANDARDS.md\0M\0GLOSSARY.md\0')).toBeUndefined()
    expect(docsOnlyOutputProblem('M\0CODING_STANDARDS.md\0M\0GLOSSARY.md\0', { patterns: CI_DOCS_ONLY_PATTERNS })).toBeUndefined()
    expect(docsOnlyOutputProblem('')).toMatch(/没有文件变化/)
  })

  it('生成物不在 docs 集合内（手册必须重打/校验）', () => {
    expect(docsOnlyChangeProblem([{ status: 'M', paths: ['_dist/安装手册.md'] }])).toContain('非 docs')
    expect(docsOnlyChangeProblem([{ status: 'M', paths: ['src/host/x.ts'] }])).toContain('非 docs')
  })

  it('CI_DOCS_ONLY_PATTERNS 放行生成索引/技能/CHANGELOG 而不放宽 release --stamp（Issue 1）', () => {
    for (const ciSafe of [
      'tests/BUG-COVERAGE.generated.md',
      'tests/CENSUS.generated.md',
      'checks/INDEX.generated.md',
      '.agents/skills/close-out-definition/SKILL.md',
      'CHANGELOG.md',
      'checks/README.md',
      'tests/failure-classes.md',
    ]) {
      expect(docsOnlyChangeProblem([{ status: 'M', paths: [ciSafe] }], { patterns: CI_DOCS_ONLY_PATTERNS })).toBeUndefined()
      // release --stamp 默认规则仍严格拒绝上述非 docs/notes/_backlog 路径
      expect(docsOnlyChangeProblem([{ status: 'M', paths: [ciSafe] }])).toContain('非 docs')
    }
    for (const mustRebuild of [
      '_dist/安装手册.md',
      'packages/company-pack/README.md',
      'tools/lib/release/docs-only.ts',
      '.github/workflows/ci.yml',
    ]) {
      expect(docsOnlyChangeProblem([{ status: 'M', paths: [mustRebuild] }], { patterns: CI_DOCS_ONLY_PATTERNS })).toContain('非 docs')
    }
  })

  it('rename 两侧都判：code→docs 红，docs→notes 绿（BUG-281）', () => {
    expect(docsOnlyChangeProblem([{ status: 'R100', paths: ['src/a.ts', 'docs/a.md'] }])).toContain('src/a.ts')
    expect(docsOnlyChangeProblem([{ status: 'R100', paths: ['docs/a.md', 'notes/a.md'] }])).toBeUndefined()
  })

  it('git 实测输出形状：--name-only 只有新路径，--name-status 两侧都在（BUG-281）', () => {
    // 夹具 provenance = 2026-11-19 在临时仓库实测抓的两条输出（`git mv src/a.ts docs/a.md` + commit）：
    //   `git diff --name-only -z HEAD~1..HEAD`        → `docs/a.md\0`                    ← 旧路径缺席
    //   `git diff --name-status -z -M HEAD~1..HEAD`   → `R100\0src/a.ts\0docs/a.md\0`     ← 两侧都在
    // tests/ 不许起子进程（layering 门禁），所以这里钉**实测输出**；命令级复现写进 BUG-281 卡。
    // `--name-only` 的输出（只有路径、没有状态）连 rename 都表达不出来：判据收不到任何变更对
    expect(parseNameStatusZ('docs/a.md\0')).toEqual([])
    expect(docsOnlyOutputProblem('R100\0src/a.ts\0docs/a.md\0')).toContain('src/a.ts')
  })
})

describe('就绪判据（BUG-282）', () => {
  const manifest = {
    version: '0.0.0',
    sourceFingerprint: 's',
    pipelineFingerprint: 'p',
    artifact: { sha256: 'a' },
    dirty: false,
    checks: {
      verify: 'pass', typecheck: 'pass', lint: 'pass', dup: 'pass', 'test:checks': 'pass', test: 'pass',
      'release-smoke': 'pass', 'preset-smoke': 'pass', 'company-entry-smoke': 'pass',
      'client-load-smoke': 'pass', 'replay-smoke': 'pass', 'present-catalog-smoke': 'pass',
    },
  }
  const expected = { version: '0.0.0', sourceFingerprint: 's', pipelineFingerprint: 'p', artifactSha256: 'a' }

  it('全对齐零问题；任一维不一致都红', () => {
    expect(readinessProblems({ manifest, ...expected })).toEqual([])
    expect(readinessProblems({ manifest: { ...manifest, dirty: true }, ...expected }).join()).toContain('脏树')
    expect(
      readinessProblems({ manifest: { ...manifest, checks: { verify: 'fail', test: 'pass' } }, ...expected }).join(),
    ).toContain('缺发布前检查通过')
    expect(readinessProblems({ manifest: { ...manifest, sourceFingerprint: 'x' }, ...expected }).join()).toContain('源码面')
    expect(readinessProblems({ manifest: { ...manifest, pipelineFingerprint: 'x' }, ...expected }).join()).toContain('发布管线')
    expect(readinessProblems({ manifest: { ...manifest, artifact: { sha256: 'x' } }, ...expected }).join()).toContain('sha256')
    expect(readinessProblems({ manifest: null, ...expected }).join()).toContain('缺 release-manifest.json')
    expect(readinessProblems({ manifest: { ...manifest, checks: { verify: 'pass', test: 'pass' } }, ...expected }).join()).toContain('缺发布 smoke')
    expect(readinessProblems({ manifest: { ...manifest, checks: { ...manifest.checks, extra: 'fail' } }, ...expected }).join()).toContain('extra=fail')
    expect(readinessProblems({ manifest: { ...manifest, checks: undefined }, ...expected }).join()).toContain('缺发布前检查通过')
    expect(manualProductProblem({ manual: 123, version: '0.0.0', expectedTag: 'dsh-v0.3.0-rc.4' })).toContain('表头缺版本')
    expect(manualProductProblem({ manual: '| 版本 | 9.9.9 |\n| 安装包 | `x.tgz` |\n', version: '0.0.0', expectedTag: 'dsh-v0.3.0-rc.4' })).toContain('9.9.9')
  })

  it('stamp/check/verify 共用一份判据（BUG-282）', () => {
    // 行为面：三入口的判据都来自同一个纯函数（verify 用前半段 alignment，stamp/check 用全量）。
    const expected = { version: '0.0.0', sourceFingerprint: 's', pipelineFingerprint: 'p', artifactSha256: 'a' }
    const mismatch = {
      manifest: { version: '9', sourceFingerprint: 's', pipelineFingerprint: 'p', artifact: { sha256: 'a' } },
      ...expected,
    }
    const aligned = {
      manifest: {
        version: '0.0.0',
        sourceFingerprint: 's',
        pipelineFingerprint: 'p',
        artifact: { sha256: 'a' },
        dirty: false,
        checks: {
          verify: 'pass', typecheck: 'pass', lint: 'pass', dup: 'pass', 'test:checks': 'pass', test: 'pass',
          'release-smoke': 'pass', 'preset-smoke': 'pass', 'company-entry-smoke': 'pass',
          'client-load-smoke': 'pass', 'replay-smoke': 'pass', 'present-catalog-smoke': 'pass',
        },
      },
      ...expected,
    }
    expect(artifactAlignmentProblems(mismatch)).toHaveLength(1)
    expect(readinessProblems(aligned)).toEqual([])
    // 结构面：入口不再自带第二份比较（注释行不算）。去注释后统计调用点。
    const code = readFileSync(join(ROOT, 'tools/release/release.ts'), 'utf8')
      .split('\n').filter(line => !line.trim().startsWith('//')).join('\n')
    expect(code.match(/sharedReadinessProblems\(/g)?.length).toBe(3)   // 定义 + stamp + check
    expect(code.match(/artifactAlignmentProblems\(/g)?.length).toBe(1) // verify 的入口前置
    expect(code).not.toContain('manifest.dirty !== false')
    expect(code).not.toContain('checks.verify !== ')
    // 同树 commit（squash / amend message）不作废 READY：定义 + 三入口接线（stamp/check/verify）都要在。
    expect(code.match(/sameTreeSince\(/g)?.length ?? 0).toBeGreaterThan(1)
    expect(code.match(/commitDeltaProblem\(/g)?.length ?? 0).toBeGreaterThan(1)
    // 门禁清单唯一源：release.ts 必须消费 REQUIRED_RELEASE_* 做命令表对账（防 readiness/verify 漂移）。
    expect(code).toContain('REQUIRED_RELEASE_CHECKS')
    expect(code).toContain('REQUIRED_RELEASE_SMOKES')
  })

  it('同树判据：tree 相等才放行（squash / amend message 不改内容）', () => {
    expect(sameTreeShas('abc', 'abc')).toBe(true)
    expect(sameTreeShas('abc', 'def')).toBe(false)
    expect(sameTreeShas('', '')).toBe(false)
  })

  it('READY 还要求 CI 无条件硬门禁在 checks 里（缺任一项即红）', () => {
    for (const key of ['typecheck', 'lint', 'dup', 'test:checks']) {
      const broken = { ...manifest, checks: { ...manifest.checks, [key]: 'missing' } }
      expect(readinessProblems({ manifest: broken, ...expected }).join()).toContain(`缺发布前检查通过：${key}`)
      const removed = Object.fromEntries(Object.entries(manifest.checks).filter(([k]) => k !== key))
      expect(readinessProblems({ manifest: { ...manifest, checks: removed }, ...expected }).join())
        .toContain(`缺发布前检查通过：${key}`)
    }
  })
})

describe('手册同源判据（BUG-280）', () => {
  const cells = { version: '0.0.0', tarballName: 'dsh-company-pack-0.0.0.tgz', digest: 'a'.repeat(64), date: '2026-11-19' }
  const manual = renderInstallManual({ ...cells, expectedTag: 'dsh-v0.2.1-rc.5', entries: 0 })

  it('模板产物零问题；手改散文/表头版本都红', () => {
    expect(manualProductProblem({ manual, version: cells.version, expectedTag: 'dsh-v0.2.1-rc.5' })).toBeUndefined()
    const editedManual = manual.replace('一个安装 = 一个公司', '一个安装 = 多个公司')
    expect(manualProductProblem({ manual: editedManual, version: cells.version, expectedTag: 'dsh-v0.2.1-rc.5' }))
      .toContain('不是当前模板的产物')
    expect(manualProductProblem({ manual, version: '9.9.9', expectedTag: 'dsh-v0.2.1-rc.5' })).toContain('手册版本')
    expect(manualProductProblem({ manual: '# 手写手册\n', version: cells.version, expectedTag: 'dsh-v0.2.1-rc.5' })).toContain('表头')
  })
})

describe('bump/prepare 自动联动契约', () => {
  it('release.ts 的 bump/build 接线了 staged index、gen-catalog 与 client 指纹', () => {
    const code = readFileSync(join(ROOT, 'tools/release/release.ts'), 'utf8')
      .split('\n').filter(line => !line.trim().startsWith('//')).join('\n')
    expect(code).toContain('updateStagedMarketIndex(')
    expect(code).toContain("gen-catalog.ts', '--write'")
    expect(code).toContain('writeClientBuildFingerprint(ROOT)')
  })
})


// 负例留证 2026-12-21：BUG-866 —— readiness 不要求 6 项发布 smoke 全 pass。
describe('BUG-866：readiness 要求发布 smoke 键', () => {
  it('BUG-866：缺任一 smoke 即拒绝', () => {
    const manifest = { version: '0.0.0', sourceFingerprint: 's', pipelineFingerprint: 'p', artifact: { sha256: 'a' }, dirty: false, checks: { verify: 'pass', test: 'pass' } }
    const problems = readinessProblems({ manifest, version: '0.0.0', sourceFingerprint: 's', pipelineFingerprint: 'p', artifactSha256: 'a' }).join()
    expect(problems).toContain('release-smoke')
    expect(problems).toContain('present-catalog-smoke')
  })
})

// 负例留证 2026-12-25：release --stamp 无条件写 dirty=false、全脚本无 exitOnUnknownFlags → 脏树可 READY / 拼错 flag 静默跑 check。BUG-1144 修复前红，修复后绿。
describe('R8-F10 BUG-1144 release stamp dirty and unknown flags', () => {
  it('BUG-1144：未知 flag 一律 exit 2；stamp 用 worktreeDirtyForManifest 写真实 dirty', () => {
    const code = readFileSync(join(ROOT, 'tools/release/release.ts'), 'utf8')
    expect(code).toContain('exitOnUnknownFlags(')
    expect(code).toMatch(/manifest\.dirty = worktreeDirtyForManifest\(\) !== ''/)
    expect(code).not.toMatch(/manifest\.dirty = false/)
  })
})
