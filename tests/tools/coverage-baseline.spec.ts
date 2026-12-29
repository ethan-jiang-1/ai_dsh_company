import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  NEW_FILE_FLOOR,
  SECURITY_PINNED_FILES,
  aggregateDomainCoverage,
  canReuseCoverageCache,
  checkIncrementalCoverage,
  compareCoverage,
  compareCoverageV2,
  domainOf,
  extractUncoveredLocations,
  indexCoverage,
  indexCoverageWithCounts,
  isInstrumentedSource,
  nextBaseline,
  nextBaselineV2,
  resolveCoverageWorkers,
  validateExemptionRecord,
} from '../../checks/lib/coverage-baseline.ts'

/**
 * 覆盖率棘轮的判据（研究 C 件）。五条规则各有负例——没有负例的阈值等于装饰：
 * 回归 / 新文件下限 / 已知空洞 / 过期豁免 / 基线键消失（改名或删除必须显式）。
 */
const baseline = {
  files: { 'src/a.ts': { statements: 90, branches: 80 } },
  exemptions: [{
    path: 'src/hole.ts',
    reason: '历史遗留空洞',
    removeWhen: '下一次碰它时补测',
    expiresAt: '2027-06-30',
    approver: 'maintainer',
  }],
}

describe('覆盖率基线判据（棘轮）', () => {
  it('回归：低于基线即红（statements 与 branches 都判）', () => {
    const clean = { files: baseline.files, exemptions: [] }
    const { violations } = compareCoverage({ 'src/a.ts': { statements: 89, branches: 80 } }, clean)
    expect(violations).toHaveLength(1)
    expect(violations[0]).toMatchObject({ kind: 'regressed', path: 'src/a.ts' })
    expect(violations[0]?.detail).toContain('89')
    const branch = compareCoverage({ 'src/a.ts': { statements: 90, branches: 79 } }, clean)
    expect(branch.violations[0]?.kind).toBe('regressed')
  })

  it('新文件：不在基线里的文件按下限判，exemptions 可豁免', () => {
    const clean = { files: {}, exemptions: [] }
    const low = compareCoverage({ 'src/new.ts': { statements: 40, branches: 20 } }, clean)
    expect(low.violations.map(v => v.kind)).toContain('new-below-floor')
    const exempt = {
      files: {},
      exemptions: [{
        path: 'src/new.ts',
        reason: '临时新文件豁免',
        removeWhen: '下一批补测',
        expiresAt: '2027-06-30',
        approver: 'maintainer',
      }],
    }
    expect(compareCoverage({ 'src/new.ts': { statements: 40, branches: 20 } }, exempt).violations).toEqual([])
    expect(NEW_FILE_FLOOR).toEqual({ statements: 80, branches: 70 })
  })

  it('已知空洞：<50% 且没豁免 → 红；豁免了就放行', () => {
    const hole = compareCoverage({ 'src/a.ts': { statements: 90, branches: 80 }, 'src/zero.ts': { statements: 0, branches: 0 } }, baseline)
    expect(hole.violations.map(v => v.kind)).toContain('hole')
    expect(compareCoverage({ 'src/a.ts': { statements: 90, branches: 80 }, 'src/hole.ts': { statements: 12, branches: 0 } }, baseline).violations).toEqual([])
    expect(compareCoverage({})).toEqual({ violations: [], notes: [] })
  })

  it('过期豁免：文件不存在 / 已到 50% / 缺字段 → 红（逼人删配对）', () => {
    const missing = compareCoverage({}, baseline)
    expect(missing.violations.map(v => v.kind)).toContain('stale-exemption')
    const healed = compareCoverage({ 'src/a.ts': { statements: 90, branches: 80 }, 'src/hole.ts': { statements: 75, branches: 60 } }, baseline)
    expect(healed.violations[0]?.detail).toContain('删掉这条豁免')
    const incomplete = compareCoverage({ 'src/hole.ts': { statements: 10, branches: 0 } }, { files: {}, exemptions: [{ path: 'src/hole.ts', reason: '', removeWhen: '' }] })
    expect(incomplete.violations.some(v => v.detail.includes('reason') || v.detail.includes('removeWhen'))).toBe(true)
  })

  it('nextBaseline 只升不降、保留有效豁免、移除过期豁免', () => {
    const current = {
      'src/a.ts': { statements: 85, branches: 95 },
      'src/hole.ts': { statements: 12, branches: 0 },
    }
    const next = nextBaseline(current, baseline, '2026-11-13')
    expect(next.generatedAt).toBe('2026-11-13')
    expect(next.files['src/a.ts']).toEqual({ statements: 90, branches: 95 }) // statements 不降，branches 升
    expect(next.exemptions.map(entry => entry.path)).toEqual(['src/hole.ts'])
    expect(nextBaseline({}, undefined, '2026-11-13')).toEqual({ generatedAt: '2026-11-13', files: {}, exemptions: [] })
  })

  it('indexCoverage 去掉根前缀并跳过 total', () => {
    const summary = {
      '/repo/total': { statements: { pct: 1 } },
      '/repo/src/a.ts': { statements: { pct: 91 }, branches: { pct: 81 } },
    }
    expect(indexCoverage(summary, '/repo')).toEqual({ 'src/a.ts': { statements: 91, branches: 81 } })
  })
})

// 负例留证 2026-11-17：基线键消失不判红 / 改名重置地板在本 spec 下红（BUG-203）；修复后绿。
describe('改名 / 删除：地板必须显式迁移或删除（BUG-203）', () => {
  const moved = { files: { 'pkg/old-home/moved.ts': { statements: 100, branches: 100 } }, exemptions: [] }
  const renames = [{ from: 'pkg/old-home/moved.ts', to: 'pkg/new-home/moved.ts' }]

  it('基线键消失且没有映射 → 红，不再只发 note', () => {
    const { violations, notes } = compareCoverage({ 'pkg/new-home/moved.ts': { statements: 85, branches: 75 } }, moved)
    expect(violations.map(v => v.kind)).toContain('missing-baseline')
    expect(violations.some(v => v.kind === 'new-below-floor')).toBe(false)
    expect(notes).toEqual([])
  })

  it('显式 rename 把旧地板迁到新键：低于旧地板红，等于/高于绿', () => {
    const low = compareCoverage({ 'pkg/new-home/moved.ts': { statements: 85, branches: 75 } }, moved, { renames })
    expect(low.violations.filter(v => v.kind === 'regressed')).toHaveLength(2)
    expect(low.violations[0]?.detail).toContain('pkg/old-home/moved.ts')
    const clean = compareCoverage({ 'pkg/new-home/moved.ts': { statements: 100, branches: 100 } }, moved, { renames })
    expect(clean.violations).toEqual([])
    expect(clean.notes.some(note => note.includes('pkg/old-home/moved.ts') && note.includes('pkg/new-home/moved.ts'))).toBe(true)
  })

  it('rename 后 nextBaseline 继承旧地板、移除旧键；不丢 100/100', () => {
    const next = nextBaseline({ 'pkg/new-home/moved.ts': { statements: 100, branches: 100 } }, moved, '2026-11-17', { renames })
    expect(next.files['pkg/new-home/moved.ts']).toEqual({ statements: 100, branches: 100 })
    expect(next.files['pkg/old-home/moved.ts']).toBeUndefined()
  })

  it('真新增文件 85/75 仍走新文件下限（不误红）', () => {
    expect(compareCoverage({ 'pkg/new-home/moved.ts': { statements: 85, branches: 75 } }, { files: {}, exemptions: [] }).violations).toEqual([])
  })

  it('显式 drop 才允许删除；没有 drop 的旧键在 nextBaseline 里保留地板', () => {
    const dropped = compareCoverage({}, moved, { drops: ['pkg/old-home/moved.ts'] })
    expect(dropped.violations).toEqual([])
    expect(dropped.notes.some(note => note.includes('已显式删除'))).toBe(true)
    expect(nextBaseline({}, moved, '2026-11-17', { drops: ['pkg/old-home/moved.ts'] }).files).toEqual({})
    expect(nextBaseline({}, moved, '2026-11-17').files['pkg/old-home/moved.ts']).toEqual({ statements: 100, branches: 100 })
    // 删除一个基线里没有的键 = 不自洽的删除，不是「无操作」。
    expect(compareCoverage({}, moved, { drops: ['pkg/ghost.ts'] }).violations.map(v => v.kind)).toContain('invalid-drop')
    // 盲审 S1：同名新键在场时 --drop 等于「换个路径重新起算」，必须逼用 --rename。
    const bypass = compareCoverage({ 'pkg/new-home/moved.ts': { statements: 85, branches: 75 } }, moved, { drops: ['pkg/old-home/moved.ts'] })
    expect(bypass.violations.map(v => v.kind)).toContain('invalid-drop')
    expect(bypass.violations.some(v => v.detail.includes('--rename'))).toBe(true)
    // 无关的存量同名文件（已在 baseFiles 中）不得误阻合法 --drop。
    const withUnrelatedSameName = {
      files: {
        'pkg/old-home/moved.ts': { statements: 100, branches: 100 },
        'pkg/other/moved.ts': { statements: 95, branches: 90 },
      },
      exemptions: [],
    }
    const legitDrop = compareCoverage({ 'pkg/other/moved.ts': { statements: 95, branches: 90 } }, withUnrelatedSameName, { drops: ['pkg/old-home/moved.ts'] })
    expect(legitDrop.violations).toEqual([])
    expect(legitDrop.notes.some(note => note.includes('已显式删除'))).toBe(true)
  })

  it('变好只发 note（不判红），nextBaseline 保留有效豁免', () => {
    const improved = compareCoverage(
      { 'pkg/old-home/moved.ts': { statements: 100, branches: 100 } },
      { files: { 'pkg/old-home/moved.ts': { statements: 90, branches: 80 } }, exemptions: [] },
    )
    expect(improved.violations).toEqual([])
    expect(improved.notes.some(note => note.includes('变好'))).toBe(true)
    const next = nextBaseline(
      { 'src/hole.ts': { statements: 10, branches: 0 } },
      { files: {}, exemptions: [{ path: 'src/hole.ts', reason: 'x', removeWhen: 'y' }] },
      '2026-11-17',
    )
    expect(next.exemptions.map(entry => entry.path)).toEqual(['src/hole.ts'])
  })

  it('映射/删除本身不自洽 → invalid-rename / invalid-drop', () => {
    const ghost = compareCoverage({ 'pkg/new-home/moved.ts': { statements: 100, branches: 100 } }, moved, { renames: [{ from: 'pkg/missing.ts', to: 'pkg/new-home/moved.ts' }] })
    expect(ghost.violations.map(v => v.kind)).toContain('invalid-rename')
    const live = compareCoverage({ 'pkg/old-home/moved.ts': { statements: 100, branches: 100 } }, moved, { drops: ['pkg/old-home/moved.ts'] })
    expect(live.violations.map(v => v.kind)).toContain('invalid-drop')
    const duplicateFrom = compareCoverage(
      { 'pkg/new-home/moved.ts': { statements: 100, branches: 100 } },
      moved,
      { renames: [{ from: 'pkg/old-home/moved.ts', to: 'pkg/new-home/moved.ts' }, { from: 'pkg/old-home/moved.ts', to: 'pkg/other.ts' }] },
    )
    expect(duplicateFrom.violations.map(v => v.kind)).toContain('invalid-rename')
    const duplicateTo = compareCoverage(
      { 'pkg/new-home/moved.ts': { statements: 100, branches: 100 } },
      { files: { ...moved.files, 'pkg/other.ts': { statements: 100, branches: 100 } }, exemptions: [] },
      { renames: [{ from: 'pkg/old-home/moved.ts', to: 'pkg/new-home/moved.ts' }, { from: 'pkg/other.ts', to: 'pkg/new-home/moved.ts' }] },
    )
    expect(duplicateTo.violations.map(v => v.kind)).toContain('invalid-rename')
    // 目标没有出现在本次统计 / 旧键仍活着：两种映射都不可信。
    const noTarget = compareCoverage({}, moved, { renames: [{ from: 'pkg/old-home/moved.ts', to: 'pkg/ghost.ts' }] })
    expect(noTarget.violations.map(v => v.kind)).toContain('invalid-rename')
    const oldStillLive = compareCoverage(
      { 'pkg/old-home/moved.ts': { statements: 100, branches: 100 }, 'pkg/new-home/moved.ts': { statements: 100, branches: 100 } },
      moved,
      { renames: [{ from: 'pkg/old-home/moved.ts', to: 'pkg/new-home/moved.ts' }] },
    )
    expect(oldStillLive.violations.map(v => v.kind)).toContain('invalid-rename')
  })
})

// 负例留证 2026-11-27：去掉 resolveCoverageWorkers 上限或去掉 canReuseCoverageCache 的 dirty 拒绝 ⇒ 并发打满与脏树误复用用例红（BUG-406）；修复后绿。
describe('并发上限与同 HEAD 缓存复用判据', () => {
  it('resolveCoverageWorkers 默认将并发收敛到 [1, 4]，支持负载反压，显式正整数优先，非法值回退默认', () => {
    expect(resolveCoverageWorkers(10)).toBe(4)
    expect(resolveCoverageWorkers(16)).toBe(4)
    expect(resolveCoverageWorkers(6)).toBe(3)
    expect(resolveCoverageWorkers(4)).toBe(2)
    expect(resolveCoverageWorkers(2)).toBe(1)
    expect(resolveCoverageWorkers(0)).toBe(1)
    expect(resolveCoverageWorkers(10, undefined, {}, 20)).toBe(2)
    expect(resolveCoverageWorkers(10, 2)).toBe(2)
    expect(resolveCoverageWorkers(10, '3')).toBe(3)
    expect(resolveCoverageWorkers(10, '0')).toBe(4)
    expect(resolveCoverageWorkers(10, 'abc')).toBe(4)
  })

  it('canReuseCoverageCache 仅在干净树 + 同 HEAD + 摘要 sha256 一致 + 未 force 时允许复用', () => {
    const meta = { headSha: 'abc1234', dirty: false, summarySha256: 'deadbeef' }
    expect(canReuseCoverageCache({ meta, headSha: 'abc1234', dirty: false, summaryExists: true, summarySha256: 'deadbeef' })).toBe(true)
    expect(canReuseCoverageCache({ meta, headSha: 'abc1234', dirty: false, summaryExists: true, summarySha256: 'tampered' })).toBe(false)
    expect(canReuseCoverageCache({ meta: { headSha: 'abc1234', dirty: false }, headSha: 'abc1234', dirty: false, summaryExists: true, summarySha256: 'deadbeef' })).toBe(false)
    expect(canReuseCoverageCache({ meta, headSha: 'abc1234', dirty: true, summaryExists: true, summarySha256: 'deadbeef' })).toBe(false)
    expect(canReuseCoverageCache({ meta, headSha: 'def5678', dirty: false, summaryExists: true, summarySha256: 'deadbeef' })).toBe(false)
    expect(canReuseCoverageCache({ meta, headSha: 'abc1234', dirty: false, summaryExists: false, summarySha256: 'deadbeef' })).toBe(false)
    expect(canReuseCoverageCache({ meta, headSha: 'abc1234', dirty: false, summaryExists: true, summarySha256: 'deadbeef', force: true })).toBe(false)
    expect(canReuseCoverageCache({ meta: { headSha: 'abc1234', dirty: true, summarySha256: 'deadbeef' }, headSha: 'abc1234', dirty: false, summaryExists: true, summarySha256: 'deadbeef' })).toBe(false)
    expect(canReuseCoverageCache({ meta: null, headSha: '', dirty: false, summaryExists: true, summarySha256: 'deadbeef' })).toBe(false)
  })

  it('盘上 checks/lib/coverage-baseline.json 可解析且结构与豁免字段完备（v2 域加权 + 安全关键文件单钉）', () => {
    const raw = JSON.parse(readFileSync(join(ROOT, 'checks/lib/coverage-baseline.json'), 'utf8')) as {
      version?: number
      domains?: Record<string, { statements?: number; branches?: number }>
      pinnedFiles?: Record<string, { statements?: number; branches?: number }>
      exemptions?: Array<{ path?: string; reason?: string; removeWhen?: string; expiresAt?: string; approver?: string; reviewBy?: string }>
    }
    expect(raw.version).toBe(2)
    expect(raw.domains && Object.keys(raw.domains).length).toBeGreaterThanOrEqual(30)
    expect(raw.pinnedFiles && Object.keys(raw.pinnedFiles).length).toBeGreaterThanOrEqual(12)
    expect(Array.isArray(raw.exemptions)).toBe(true)
    for (const ex of raw.exemptions ?? []) {
      expect(Boolean(ex.path && ex.reason && ex.removeWhen)).toBe(true)
      expect(validateExemptionRecord(ex.path ?? 'unknown', ex)).toEqual([])
    }

    // 负例留证 2026-12-24：即使调用方不传 today（如 coverage-ratchet.ts），缺 expiresAt/approver 也必须 fail-closed 判红。
    const missingMetaNoToday = compareCoverage(
      { 'src/hole.ts': { statements: 10, branches: 0 } },
      { files: {}, exemptions: [{ path: 'src/hole.ts', reason: 'no metadata', removeWhen: 'someday' }] },
      { renames: [], drops: [] },
    )
    expect(missingMetaNoToday.violations.some(v => v.kind === 'invalid-exemption-meta' && v.detail.includes('approver'))).toBe(true)
    expect(missingMetaNoToday.violations.some(v => v.kind === 'invalid-exemption-meta' && v.detail.includes('expiresAt'))).toBe(true)

    // 负例留证 2026-12-24：豁免过期、permanent 缺 reviewBy 或缺 approver 均 fail-closed 判红。
    const expired = compareCoverage(
      { 'src/hole.ts': { statements: 10, branches: 0 } },
      {
        files: {},
        exemptions: [{
          path: 'src/hole.ts',
          reason: 'temporary hole',
          removeWhen: 'add spec',
          expiresAt: '2026-01-01',
          approver: 'maintainer',
        }],
      },
      { today: '2026-12-24' },
    )
    expect(expired.violations.some(v => v.kind === 'invalid-exemption-meta' && v.detail.includes('已过期'))).toBe(true)

    const badPermanent = validateExemptionRecord('x', { reason: 'perm rule', expiresAt: 'permanent', approver: 'maintainer' }, '2026-12-24')
    expect(badPermanent.some(m => m.includes('reviewBy'))).toBe(true)

    const overduePermanent = validateExemptionRecord(
      'x',
      { reason: 'perm rule', expiresAt: 'permanent', reviewBy: '2026-12-01', approver: 'maintainer' },
      '2026-12-24',
    )
    expect(overduePermanent.some(m => m.includes('已过复审日'))).toBe(true)
  })
})

describe('v2 域加权覆盖率 + 安全关键文件单钉（R3 Wave 1 / I2）', () => {
  it('domainOf 映射子域与根文件；域内带测合并/抽取零假红、去测真红、安全单钉防辛普森悖论', () => {
    expect(domainOf('packages/company-pack/src/client/index.ts')).toBe('packages/company-pack/src/client')
    expect(domainOf('packages/company-pack/src/client/wiring/error-text.ts')).toBe('packages/company-pack/src/client/wiring')
    expect(domainOf('packages/company-pack/src/index.ts')).toBe('packages/company-pack/src')
    expect(domainOf('tools/lib/eval/verifier-layer1.ts')).toBe('tools/lib/eval')
    expect(domainOf('checks/lib/coverage-baseline.ts')).toBe('checks/lib')
    expect(domainOf('probes/lib/session-drive.ts')).toBe('probes/lib')
    expect(domainOf('standalone.ts')).toBe('root')
    expect(domainOf('scripts/helper.ts')).toBe('scripts')
    expect(SECURITY_PINNED_FILES.length).toBeGreaterThanOrEqual(12)

    const pinnedPath = 'packages/company-pack/src/host/commands/init-motion-tool.ts'
    const siblingPath = 'packages/company-pack/src/host/commands/other.ts'
    const summaryBefore = {
      [`/r/${pinnedPath}`]: { statements: { total: 100, covered: 95, pct: 95 }, branches: { total: 50, covered: 45, pct: 90 } },
      [`/r/${siblingPath}`]: { statements: { total: 100, covered: 85, pct: 85 }, branches: { total: 50, covered: 35, pct: 70 } },
    }
    const before = indexCoverageWithCounts(summaryBefore, '/r')
    const base = nextBaselineV2(before.files, before.counts, {}, '2026-12-29')
    expect(base.version).toBe(2)
    expect(aggregateDomainCoverage(before.counts)['packages/company-pack/src/host/commands']).toEqual({ statements: 90, branches: 80 })

    // 域内重构把代码挪到同域新文件且测试保留 → 零违规
    const refactored = indexCoverageWithCounts({
      [`/r/${pinnedPath}`]: { statements: { total: 100, covered: 95, pct: 95 }, branches: { total: 50, covered: 45, pct: 90 } },
      [`/r/${siblingPath}`]: { statements: { total: 60, covered: 51, pct: 85 }, branches: { total: 30, covered: 21, pct: 70 } },
      '/r/packages/company-pack/src/host/commands/helper.ts': { statements: { total: 40, covered: 34, pct: 85 }, branches: { total: 20, covered: 14, pct: 70 } },
    }, '/r')
    expect(compareCoverageV2(refactored.files, refactored.counts, base).violations).toEqual([])

    // 域内丢测试 → domain-regressed 红
    const droppedTests = indexCoverageWithCounts({
      [`/r/${pinnedPath}`]: { statements: { total: 100, covered: 95, pct: 95 }, branches: { total: 50, covered: 45, pct: 90 } },
      [`/r/${siblingPath}`]: { statements: { total: 100, covered: 75, pct: 75 }, branches: { total: 50, covered: 35, pct: 70 } },
    }, '/r')
    expect(compareCoverageV2(droppedTests.files, droppedTests.counts, base).violations.map(v => v.kind)).toContain('domain-regressed')

    // 辛普森悖论：sibling 涨到 100% 把域拉高，但安全关键单钉回退 → 依然 regressed 红
    const simpson = indexCoverageWithCounts({
      [`/r/${pinnedPath}`]: { statements: { total: 100, covered: 90, pct: 90 }, branches: { total: 50, covered: 45, pct: 90 } },
      [`/r/${siblingPath}`]: { statements: { total: 100, covered: 100, pct: 100 }, branches: { total: 50, covered: 50, pct: 100 } },
    }, '/r')
    const simpsonViolations = compareCoverageV2(simpson.files, simpson.counts, base).violations
    expect(simpsonViolations.some(v => v.kind === 'regressed' && v.path === pinnedPath)).toBe(true)

    // v2 增量覆盖：域内未单钉文件只需守 min(NEW_FILE_FLOOR, domain)，安全单钉文件守单钉地板
    const inc = checkIncrementalCoverage(
      { [pinnedPath]: { statements: 94, branches: 90 }, [siblingPath]: { statements: 82, branches: 72 } },
      base,
      [pinnedPath, siblingPath],
    )
    expect(inc.violations.map(v => v.path)).toEqual([pinnedPath])
    const incBranches = checkIncrementalCoverage(
      {
        [pinnedPath]: { statements: 95, branches: 85 },
        [siblingPath]: { statements: 70, branches: 60 },
        'tools/lib/brand-new/b.ts': { statements: 70, branches: 60 },
      },
      base,
      [pinnedPath, siblingPath, 'tools/lib/brand-new/b.ts'],
    )
    expect(incBranches.violations.map(v => v.kind)).toEqual(['regressed', 'below-domain-floor', 'new-below-floor'])
    // zero-total counts yield 100% cleanly
    const zeroCounts = indexCoverageWithCounts({
      '/r/tools/lib/zero/z.ts': { statements: { total: 0, covered: 0, pct: 100 }, branches: { total: 0, covered: 0, pct: 100 } },
    }, '/r')
    expect(aggregateDomainCoverage(zeroCounts.counts)['tools/lib/zero']).toEqual({ statements: 100, branches: 100 })
    // v2 pinned branch regression and domain branch regression
    const branchReg = indexCoverageWithCounts({
      [`/r/${pinnedPath}`]: { statements: { total: 100, covered: 95, pct: 95 }, branches: { total: 50, covered: 40, pct: 80 } },
      [`/r/${siblingPath}`]: { statements: { total: 100, covered: 85, pct: 85 }, branches: { total: 50, covered: 30, pct: 60 } },
    }, '/r')
    const branchViolations = compareCoverageV2(branchReg.files, branchReg.counts, base).violations
    expect(branchViolations.some(v => v.kind === 'domain-regressed' && v.detail.includes('branches'))).toBe(true)
    expect(branchViolations.some(v => v.kind === 'regressed' && v.path === pinnedPath && v.detail.includes('branches'))).toBe(true)

    const missingApprover = validateExemptionRecord(
      'x',
      { reason: 'short term', expiresAt: '2027-06-30', approver: '' },
      '2026-12-24',
    )
    expect(missingApprover.some(m => m.includes('approver'))).toBe(true)

    expect(validateExemptionRecord('x', null, '2026-12-24')[0]).toContain('缺豁免元数据')
    expect(validateExemptionRecord('x', {}, '2026-12-24')).toHaveLength(3)
    expect(validateExemptionRecord('x', { reason: 'ab', expiresAt: '2026-02-30' }, '2026-12-24')).toHaveLength(3)

    // v2 缺域 / 缺安全单钉 / --drop / 变好 note / 新域低于下限 / 已知空洞 / 过期豁免
    const missingDom = compareCoverageV2({}, {}, base)
    expect(missingDom.violations.some(v => v.kind === 'missing-domain')).toBe(true)
    expect(missingDom.violations.some(v => v.kind === 'missing-pinned' && v.path === pinnedPath)).toBe(true)
    const droppedAll = compareCoverageV2({}, {}, base, {
      drops: ['packages/company-pack/src/host/commands', pinnedPath],
    })
    expect(droppedAll.violations).toEqual([])

    const improvedAndNew = indexCoverageWithCounts({
      [`/r/${pinnedPath}`]: { statements: { total: 100, covered: 99, pct: 99 }, branches: { total: 50, covered: 49, pct: 98 } },
      [`/r/${siblingPath}`]: { statements: { total: 100, covered: 90, pct: 90 }, branches: { total: 50, covered: 40, pct: 80 } },
      '/r/tools/lib/brand-new/x.ts': { statements: { total: 100, covered: 40, pct: 40 }, branches: { total: 50, covered: 20, pct: 40 } },
    }, '/r')
    const baseWithEx = {
      ...base,
      exemptions: [{
        path: 'packages/company-pack/src/host/commands/gone.ts',
        reason: 'old hole',
        removeWhen: 'later',
        expiresAt: '2026-01-01',
        approver: 'maintainer',
      }],
    }
    const v2Res = compareCoverageV2(improvedAndNew.files, improvedAndNew.counts, baseWithEx, { today: '2026-12-29' })
    expect(v2Res.notes.some(n => n.includes('域 ') && n.includes('变好'))).toBe(true)
    expect(v2Res.notes.some(n => n.includes('安全单钉') && n.includes('变好'))).toBe(true)
    expect(v2Res.violations.some(v => v.kind === 'new-below-floor' && v.path === 'tools/lib/brand-new/x.ts')).toBe(true)
    expect(v2Res.violations.some(v => v.kind === 'hole' && v.path === 'tools/lib/brand-new/x.ts')).toBe(true)
    expect(v2Res.violations.some(v => v.kind === 'stale-exemption')).toBe(true)

    const nextV2 = nextBaselineV2({}, {}, baseWithEx, '2026-12-29')
    expect(nextV2.domains['packages/company-pack/src/host/commands']).toBeDefined()
    expect(nextV2.pinnedFiles[pinnedPath]).toBeDefined()
    expect(nextV2.exemptions).toEqual([])
    const droppedV2 = nextBaselineV2({}, {}, baseWithEx, '2026-12-29', {
      drops: ['packages/company-pack/src/host/commands', pinnedPath],
    })
    expect(droppedV2.domains['packages/company-pack/src/host/commands']).toBeUndefined()
    expect(droppedV2.pinnedFiles[pinnedPath]).toBeUndefined()
  })
})

describe('pre-push 增量覆盖率判据（isInstrumentedSource + checkIncrementalCoverage）', () => {
  it('isInstrumentedSource 严格对齐 vitest coverage.include 四组 glob 并排除 .d.ts 与非源码', () => {
    expect(isInstrumentedSource('packages/company-pack/src/index.ts')).toBe(true)
    expect(isInstrumentedSource('packages/company-pack/src/client/ui/Brand.tsx')).toBe(true)
    expect(isInstrumentedSource('tools/lib/core/asset-lanes.ts')).toBe(true)
    expect(isInstrumentedSource('checks/lib/coverage-baseline.ts')).toBe(true)
    expect(isInstrumentedSource('probes/lib/session-drive.ts')).toBe(true)

    expect(isInstrumentedSource('packages/company-pack/src/types.d.ts')).toBe(false)
    expect(isInstrumentedSource('checks/lib/nested/deep.ts')).toBe(false)
    expect(isInstrumentedSource('probes/analyze/orient-probe.ts')).toBe(false)
    expect(isInstrumentedSource('docs/testing.md')).toBe(false)
    expect(isInstrumentedSource('')).toBe(false)
    expect(isInstrumentedSource(null)).toBe(false)
  })

  it('checkIncrementalCoverage：新增裸奔 0% 红、达标新文件绿、既有回退红、豁免放行、非源码忽略', () => {
    const base = {
      files: { 'tools/lib/core/a.ts': { statements: 90, branches: 80 } },
      exemptions: [{ path: 'probes/lib/session-drive.ts', reason: 'live', removeWhen: 'mocked' }],
    }
    // 1) 新文件完全没进统计（0/0）→ fail-closed 红
    const missingNew = checkIncrementalCoverage({}, base, ['tools/lib/core/brand-new.ts'])
    expect(missingNew.checked).toEqual(['tools/lib/core/brand-new.ts'])
    expect(missingNew.violations.map(v => v.kind)).toEqual(['new-below-floor'])

    // 2) 新文件 statements 或 branches 低于 80/70 → 红；达标 → 绿
    const lowNew = checkIncrementalCoverage(
      { 'tools/lib/core/brand-new.ts': { statements: 85, branches: 65 } },
      base,
      ['tools/lib/core/brand-new.ts'],
    )
    expect(lowNew.violations.map(v => v.kind)).toEqual(['new-below-floor'])
    const okNew = checkIncrementalCoverage(
      { 'tools/lib/core/brand-new.ts': { statements: 80, branches: 70 } },
      base,
      ['tools/lib/core/brand-new.ts'],
    )
    expect(okNew.violations).toEqual([])

    // 3) 既有文件 statements 或 branches 回退 → 红；保持/提升 → 绿
    const regStmt = checkIncrementalCoverage(
      { 'tools/lib/core/a.ts': { statements: 89.9, branches: 80 } },
      base,
      ['tools/lib/core/a.ts'],
    )
    expect(regStmt.violations.map(v => v.kind)).toEqual(['regressed'])
    const regBranch = checkIncrementalCoverage(
      { 'tools/lib/core/a.ts': { statements: 90, branches: 79 } },
      base,
      ['tools/lib/core/a.ts'],
    )
    expect(regBranch.violations.map(v => v.kind)).toEqual(['regressed'])
    const okExisting = checkIncrementalCoverage(
      { 'tools/lib/core/a.ts': { statements: 92, branches: 82 } },
      base,
      ['tools/lib/core/a.ts'],
    )
    expect(okExisting.violations).toEqual([])

    // 4) 显式豁免文件与非插桩文档不计入 checked / violations；空默认值安全
    const skipped = checkIncrementalCoverage({}, base, ['probes/lib/session-drive.ts', 'docs/testing.md'])
    expect(skipped).toEqual({ checked: [], violations: [] })
    expect(checkIncrementalCoverage({})).toEqual({ checked: [], violations: [] })
  })
})

describe('extractUncoveredLocations（零依赖 Istanbul coverage-final.json 可点击定位）', () => {
  it('按目标文件抽取未覆盖 statement / branch / function 坐标并去重、截断与忽略已覆盖项', () => {
    const sample = {
      '/repo/packages/company-pack/src/a.ts': {
        s: { '0': 2, '1': 0, '2': 0 },
        statementMap: {
          '0': { start: { line: 5, column: 2 } },
          '1': { start: { line: 12, column: 4 } },
          '2': { start: { line: 9, column: 0 } },
        },
        b: { '0': [1, 0], '1': [0, 0] },
        branchMap: {
          '0': { locations: [{ start: { line: 12, column: 2 } }, { start: { line: 14, column: 6 } }] },
          '1': { loc: { start: { line: 20, column: 2 } } },
        },
        f: { '0': 1, '1': 0, '2': 0 },
        fnMap: {
          '0': { decl: { start: { line: 1, column: 0 } } },
          '1': { decl: { start: { line: 12, column: 4 } } },
          '2': { loc: { start: { line: 3, column: 0 } } },
        },
      },
      '/repo/packages/company-pack/src/ignored.ts': {
        s: { '0': 0 },
        statementMap: { '0': { start: { line: 1, column: 0 } } },
      },
      invalidEntry: null,
    }
    const res = extractUncoveredLocations(
      sample,
      '/repo/',
      ['packages/company-pack/src/a.ts'],
      { maxPerFile: 4 },
    )
    expect(Object.keys(res.byFile)).toEqual(['packages/company-pack/src/a.ts'])
    const a = res.byFile['packages/company-pack/src/a.ts']!
    expect(a.locations).toEqual([
      { path: 'packages/company-pack/src/a.ts', line: 3, column: 0, kind: 'function' },
      { path: 'packages/company-pack/src/a.ts', line: 9, column: 0, kind: 'statement' },
      { path: 'packages/company-pack/src/a.ts', line: 12, column: 4, kind: 'function' },
      { path: 'packages/company-pack/src/a.ts', line: 12, column: 4, kind: 'statement' },
    ])
    expect(a.omitted).toBe(2)

    expect(extractUncoveredLocations(null, '/repo', ['a.ts'])).toEqual({ byFile: {} })
    expect(extractUncoveredLocations(sample, '/repo', [])).toEqual({ byFile: {} })
    const invalidCoords = extractUncoveredLocations({
      'rel.ts': { s: { '0': 0, '1': 0 }, statementMap: { '0': { start: { line: 0, column: -1 } }, '1': { start: { line: 4 } } }, b: { '0': 'bad' }, f: { '0': 0 }, fnMap: { '0': { loc: { start: { line: 4 } } } } },
      'empty.ts': {},
    }, '/repo', ['rel.ts', 'empty.ts'], { maxPerFile: 0 })
    expect(invalidCoords.byFile['rel.ts']?.locations).toEqual([
      { path: 'rel.ts', line: 4, column: 0, kind: 'function' },
      { path: 'rel.ts', line: 4, column: 0, kind: 'statement' },
    ])
    expect(invalidCoords.byFile['empty.ts']).toEqual({ locations: [], omitted: 0 })
  })
})
