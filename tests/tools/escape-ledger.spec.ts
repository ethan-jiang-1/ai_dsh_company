import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  CANONICAL_FAILURE_CLASSES,
  classifyBugFailureClass,
  computeEscapeRateLedger,
  computeInclusiveSinceDate,
  extractBugModules,
  extractPriorBugRefs,
  formatEscapeRateLedger,
  loadBugRecords,
  loadTypeEscapeInventory,
  recurrenceBaselineProblems,
  trackForClassId,
  validateRecurrenceBaseline,
} from '../../tools/lib/repo/escape-ledger.ts'

describe('Eval Wave 4 Slice 4C: escape-rate ledger & failure-class attribution', () => {
  it('computes exact numerator/denominator and 13-class attribution while rejecting zero/missing commit denominators', () => {
    expect(() => computeEscapeRateLedger({ bugs: [], totalCommits: 0 })).toThrow(RangeError)
    expect(() => computeEscapeRateLedger({ bugs: [], totalCommits: -5 })).toThrow(RangeError)

    const ledger = computeEscapeRateLedger({
      bugs: [
        { bugId: 'BUG-421', pool: 'fixed', date: '2026-11-28', classId: 13, classLabel: 'Agent 行为决策与 Judge 校准' },
        { bugId: 'BUG-419', pool: 'fixed', date: '2026-11-28', classId: 9, classLabel: 'Client UI / 浏览器 / 布局' },
        { bugId: 'BUG-100', pool: 'fixed', date: '2026-09-01', classId: 1, classLabel: '纯逻辑 / 数据变换' },
        { bugId: 'BUG-999', pool: 'open', date: null, classId: 6, classLabel: '会话 / 持久化 / 迁移' },
      ],
      totalCommits: 80,
      windowDays: 30,
      sinceDate: '2026-11-01',
    })

    expect(ledger.inWindowBugs).toBe(3)
    expect(ledger.fixedInWindow).toBe(2)
    expect(ledger.openInWindow).toBe(1)
    expect(ledger.undatedBugs).toBe(1)
    expect(ledger.totalPoolBugs).toBe(4)
    expect(ledger.escapeRatePer100Commits).toBe(3.75)
    expect(formatEscapeRateLedger(ledger)).toContain('numerator=3 (fixed=2, open=1) denominator=80 commits => 3.75 bugs/100 commits')
  })

  it('loads and classifies real fixed bugs from _backlog/_archive/fixed_bugs/', () => {
    const bugs = loadBugRecords({
      fixedDir: join(ROOT, '_backlog', '_archive', 'fixed_bugs'),
      openDir: join(ROOT, '_backlog', 'bugs'),
    })
    expect(bugs.length).toBeGreaterThanOrEqual(200)
    expect(CANONICAL_FAILURE_CLASSES).toHaveLength(13)
    // 2026-12-23 双轨纠偏：prd-gate 属确定性解析（类 1），不再误桶入类 13
    expect(classifyBugFailureClass('BUG-421-prd-gate.md', '# BUG-421 prd-gate\n\ndrafts/raci.md packages/company-pack').classId).toBe(1)
    expect(classifyBugFailureClass('BUG-421-behavior-eval-minefield.md', '# BUG-421 behavior-eval minefield').classId).toBe(13)
    expect(classifyBugFailureClass('BUG-1089-prd-gate-findindex.md', '# BUG-1089 prd-gate findIndex').classId).toBe(1)
    expect(trackForClassId(1)).toBe('deterministic')
    expect(trackForClassId(4)).toBe('deterministic')
    expect(trackForClassId(5)).toBe('probabilistic')
    expect(trackForClassId(13)).toBe('probabilistic')
    expect(classifyBugFailureClass('BUG-424-pnpm-v11.md', '# BUG-424 pnpm-v11\n\nchecks/lanes/release.entry.mjs').classId).toBe(6)
    expect(classifyBugFailureClass('BUG-888-misc.md', '# BUG-888\n\n> summary\n\nsubagent timeout occurred in worker').classId).toBe(8)
    expect(classifyBugFailureClass('BUG-999-unknown-thing.md', 'miscellaneous glitch').classId).toBe(1)
    // R4-W1: UI bug citing README and _backlog/bugs in prose must NOT be hijacked into Class 12
    expect(classifyBugFailureClass(
      'BUG-1201-panel-focus.md',
      '---\nopened: 2026-12-29\n---\n# Modal focus trap\n> 立卡：2026-12-29 ｜ 来源：_backlog/bugs/README.md\n\nSee README for layout details; panel overflow breaks focus.',
    ).classId).toBe(9)

    const tmp = mkdtempSync(join(tmpdir(), 'escape-ledger-'))
    try {
      mkdirSync(join(tmp, 'fixed'), { recursive: true })
      writeFileSync(join(tmp, 'fixed', 'BUG-101-panel.md'), '---\nopened: 2026-11-20\n---\n# panel fix\n')
      writeFileSync(join(tmp, 'fixed', 'BUG-102-2026-11-21-misc.md'), '---\nopened: 123\n---\n# body no date\n')
      writeFileSync(join(tmp, 'fixed', 'BUG-103-undated.md'), '# undated bug\n')
      const loaded = loadBugRecords({ fixedDir: join(tmp, 'fixed'), openDir: join(tmp, 'missing-open') })
      expect(loaded.map(r => [r.bugId, r.date])).toEqual([
        ['BUG-103', null],
        ['BUG-102', '2026-11-21'],
        ['BUG-101', '2026-11-20'],
      ])
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  it('reports multi-wave recurrence hotspot chains (>=3 bugs/module) and src/tests type-escape inventory snapshot (Wave 3 Slice 3C)', () => {
    expect(extractBugModules('BUG-523-preset-switch.md', 'Touched packages/company-pack/src/host/run-bundle/for-each-agent.ts and checks/lib/company-static-audit.mjs')).toEqual([
      'checks/lib/company-static-audit.ts',
      'packages/company-pack/src/host/run-bundle/for-each-agent.ts',
    ])
    expect(extractBugModules('BUG-777-alpha-beta-glitch.md', 'no explicit path here')).toEqual(['theme:alpha-beta'])

    const inventory = loadTypeEscapeInventory(join(ROOT, 'checks', 'lib', 'static-audit-baselines.json'))
    expect(inventory).not.toBeNull()
    expect(inventory!.totalTestEscapes).toBe(inventory!.testAsNever + inventory!.testAsUnknownAs)
    expect(inventory!.hostDirectFsFiles).toBeGreaterThan(0)
    expect(loadTypeEscapeInventory(join(ROOT, 'checks', 'lib', 'nonexistent.json'))).toBeNull()

    const ledger = computeEscapeRateLedger({
      bugs: [
        { bugId: 'BUG-501', pool: 'fixed', date: '2026-12-04', classId: 9, classLabel: 'Client UI / 浏览器 / 布局', modules: ['packages/company-pack/src/client/ux/company-hq.tsx'] },
        { bugId: 'BUG-502', pool: 'fixed', date: '2026-12-04', classId: 9, classLabel: 'Client UI / 浏览器 / 布局', modules: ['packages/company-pack/src/client/ux/company-hq.tsx', 'packages/company-pack/src/client/ui/styles.ts'] },
        { bugId: 'BUG-503', pool: 'open', date: '2026-12-05', classId: 9, classLabel: 'Client UI / 浏览器 / 布局', modules: ['packages/company-pack/src/client/ux/company-hq.tsx'] },
        { bugId: 'BUG-504', pool: 'fixed', date: '2026-12-05', classId: 9, classLabel: 'Client UI / 浏览器 / 布局', modules: ['packages/company-pack/src/client/ui/styles.ts'] },
      ],
      totalCommits: 40,
      windowDays: 14,
      sinceDate: '2026-11-22',
      recurrenceThreshold: 3,
      typeEscapeInventory: inventory,
    })

    // Only `company-hq.tsx` hit >= 3 bugs; `styles.ts` (2 bugs) is below threshold
    expect(ledger.recurrenceHotspots).toEqual([
      {
        key: 'packages/company-pack/src/client/ux/company-hq.tsx',
        count: 3,
        bugIds: ['BUG-501', 'BUG-502', 'BUG-503'],
      },
    ])
    const report = formatEscapeRateLedger(ledger)
    expect(report).toContain('recurrence-hotspots (>=3 bugs/module in 14d; target=0): 1')
    expect(report).toContain('packages/company-pack/src/client/ux/company-hq.tsx')
    expect(report).toContain('type-escape-inventory')
    expect(report).toContain(`tests.total=${String(inventory!.totalTestEscapes)}`)
  })

  // Synthetic fixtures modeled on real fix-evidence formatting (module extraction only, not bug-guard attribution).
  it('extractBugModules prefers 修复证据 `- 改动面：` and captures .css / .github/workflows without test script pollution', () => {
    const bug630 = [
      '# BUG-630',
      '',
      '## 修复证据',
      '',
      '- 改动面：`tools/drivers/seed-session.ts`',
      '- 红：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --help`',
      '- 绿：`pnpm exec tsx checks/lanes/ui-scene.entry.ts --help`',
    ].join('\n')
    expect(extractBugModules('BUG-630-seed.md', bug630)).toEqual(['tools/drivers/seed-session.ts'])

    const bug632 = [
      '# BUG-632',
      '',
      '## 修复证据',
      '',
      '- 改动面：`packages/company-pack/src/client/contract/primitives.module.css`、`tests/client/ui/client-css.spec.ts`',
      '- 红：`npx vitest run tests/client/ui/client-css.spec.ts`',
    ].join('\n')
    expect(extractBugModules('BUG-632-css.md', bug632)).toEqual([
      'packages/company-pack/src/client/contract/primitives.module.css',
    ])

    const bug646 = [
      '# BUG-646',
      '',
      '## 修复证据',
      '',
      '- 改动面：`.github/workflows/ci.yml`、`.github/workflows/fresh-clone.yml`、`tests/repo/ci-en-lane-coverage.spec.ts`',
    ].join('\n')
    expect(extractBugModules('BUG-646-ci.md', bug646)).toEqual([
      '.github/workflows/ci.yml',
      '.github/workflows/fresh-clone.yml',
    ])

    // Fallback: no `## 修复证据` falls back to body paths, then `theme:<slug>`
    expect(extractBugModules('BUG-700-sample-topic.md', 'Touches `checks/lib/company-static-audit.ts` only.')).toEqual([
      'checks/lib/company-static-audit.ts',
    ])
    expect(extractBugModules('BUG-701-prompt-drift-issue.md', 'No explicit file paths here.')).toEqual([
      'theme:prompt-drift',
    ])
  })

  it('computeInclusiveSinceDate computes exact inclusive day boundaries and clamps <= 0 windows to 1 day', () => {
    const now = Date.parse('2026-12-14T15:00:00Z')
    expect(computeInclusiveSinceDate(now, 7)).toBe('2026-12-08')
    expect(computeInclusiveSinceDate(now, 1)).toBe('2026-12-14')
    expect(computeInclusiveSinceDate(now, 0)).toBe('2026-12-14')
    expect(computeInclusiveSinceDate(now, -3)).toBe('2026-12-14')
  })

  it('4 位编号与 3 位编号按数值排序与热点聚合', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'escape-4digit-'))
    try {
      const fixedDir = join(tmp, 'fixed')
      mkdirSync(fixedDir, { recursive: true })
      const body = (title: string): string => [
        '---', 'status: 已修', 'severity: P2', 'opened: 2026-12-20', '---', '',
        `# ${title}`, '',
        '## 修复证据', '',
        '- 改动面：`packages/company-pack/src/host/demo.ts`',
      ].join('\n')
      writeFileSync(join(fixedDir, 'BUG-200-a.md'), body('BUG-200：a'))
      writeFileSync(join(fixedDir, 'BUG-999-b.md'), body('BUG-999：b'))
      writeFileSync(join(fixedDir, 'BUG-1000-c.md'), body('BUG-1000：c'))

      const loaded = loadBugRecords({ fixedDir, openDir: join(tmp, 'missing-open'), includeLedger: false })
      expect(loaded.map(r => r.bugId)).toEqual(['BUG-1000', 'BUG-999', 'BUG-200'])

      const ledger = computeEscapeRateLedger({
        bugs: loaded,
        totalCommits: 10,
        sinceDate: '2026-12-01',
      })
      expect(ledger.recurrenceHotspots[0]?.bugIds).toEqual(['BUG-200', 'BUG-999', 'BUG-1000'])
      // 同日批量卡（1 个 distinctDate）不充当跨日多波次结构债
      expect(ledger.multiWaveHotspotCount).toBe(0)
      expect(ledger.structuralDebtTop).toEqual([])
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  it('normalizes legacy mjs module aliases for cold aggregate records', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'escape-cold-mjs-'))
    try {
      const archive = join(tmp, '_backlog', '_archive')
      const fixedDir = join(archive, 'fixed_bugs')
      mkdirSync(fixedDir, { recursive: true })
      writeFileSync(join(archive, 'escape-stats.json'), JSON.stringify({
        version: 1,
        updatedAt: '2026-12-30T00:00:00.000Z',
        windowDays: 30,
        asOf: '2026-12-30',
        olderFixedCount: 0,
        daily: [{
          date: '2026-12-20',
          fixedCount: 2,
          classCounts: { 1: 2 },
          moduleCounts: { 'tools/dev/window.mjs': 2 },
        }],
      }))
      const records = loadBugRecords({ fixedDir, openDir: join(tmp, '_backlog', 'bugs') })
      const cold = records.filter(record => record.fromLedger === true)
      expect(cold).toHaveLength(2)
      expect(cold.every(record => record.modules.includes('tools/dev/window.ts'))).toBe(true)
      expect(cold.every(record => !record.modules.includes('tools/dev/window.mjs'))).toBe(true)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  it('maps retired module paths to the unique current file with the same basename', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'escape-moved-module-'))
    try {
      const archive = join(tmp, '_backlog', '_archive')
      const fixedDir = join(archive, 'fixed_bugs')
      const currentDir = join(tmp, 'packages', 'company-pack', 'src', 'client', 'contract')
      mkdirSync(fixedDir, { recursive: true })
      mkdirSync(currentDir, { recursive: true })
      writeFileSync(join(currentDir, 'retired-module.ts'), '')
      writeFileSync(join(archive, 'escape-stats.json'), JSON.stringify({
        version: 1,
        updatedAt: '2026-12-30T00:00:00.000Z',
        windowDays: 30,
        asOf: '2026-12-30',
        olderFixedCount: 0,
        daily: [{
          date: '2026-12-20',
          fixedCount: 1,
          classCounts: { 1: 1 },
          moduleCounts: { 'packages/company-pack/src/client/data/retired-module.ts': 1 },
        }],
      }))
      const records = loadBugRecords({ fixedDir, openDir: join(tmp, '_backlog', 'bugs') })
      expect(records[0]?.modules).toEqual(['packages/company-pack/src/client/contract/retired-module.ts'])
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  it('structuralDebtTop 过滤单日批量噪音，按跨日波次数优先排序并受 structuralDebtLimit 封顶', () => {
    const ledger = computeEscapeRateLedger({
      bugs: [
        // same-day batch: 5 bugs on 1 day -> raw hotspot, NOT multi-wave debt
        { bugId: 'BUG-1', pool: 'fixed', date: '2026-12-10', classId: 9, classLabel: 'UI', modules: ['single-day.ts'] },
        { bugId: 'BUG-2', pool: 'fixed', date: '2026-12-10', classId: 9, classLabel: 'UI', modules: ['single-day.ts'] },
        { bugId: 'BUG-3', pool: 'fixed', date: '2026-12-10', classId: 9, classLabel: 'UI', modules: ['single-day.ts'] },
        { bugId: 'BUG-4', pool: 'fixed', date: '2026-12-10', classId: 9, classLabel: 'UI', modules: ['single-day.ts'] },
        { bugId: 'BUG-5', pool: 'fixed', date: '2026-12-10', classId: 9, classLabel: 'UI', modules: ['single-day.ts'] },
        // 3 distinct dates, 3 bugs -> #1 multi-wave debt
        { bugId: 'BUG-6', pool: 'fixed', date: '2026-12-01', classId: 1, classLabel: 'Logic', modules: ['wave3.ts'] },
        { bugId: 'BUG-7', pool: 'fixed', date: '2026-12-05', classId: 1, classLabel: 'Logic', modules: ['wave3.ts'] },
        { bugId: 'BUG-8', pool: 'fixed', date: '2026-12-12', classId: 1, classLabel: 'Logic', modules: ['wave3.ts'] },
        // 2 distinct dates, 4 bugs -> #2 multi-wave debt
        { bugId: 'BUG-9', pool: 'fixed', date: '2026-12-02', classId: 1, classLabel: 'Logic', modules: ['wave2.ts'] },
        { bugId: 'BUG-10', pool: 'fixed', date: '2026-12-02', classId: 1, classLabel: 'Logic', modules: ['wave2.ts'] },
        { bugId: 'BUG-11', pool: 'fixed', date: '2026-12-09', classId: 1, classLabel: 'Logic', modules: ['wave2.ts'] },
        { bugId: 'BUG-12', pool: 'fixed', date: '2026-12-09', classId: 1, classLabel: 'Logic', modules: ['wave2.ts'] },
      ],
      totalCommits: 50,
      sinceDate: '2026-12-01',
      structuralDebtLimit: 1,
    })

    expect(ledger.recurrenceHotspots.map(h => h.key)).toEqual(['single-day.ts', 'wave2.ts', 'wave3.ts'])
    expect(ledger.multiWaveHotspotCount).toBe(2)
    expect(ledger.structuralDebtTop).toEqual([
      { key: 'wave3.ts', count: 3, distinctDates: 3, latestDate: '2026-12-12', bugIds: ['BUG-6', 'BUG-7', 'BUG-8'] },
    ])
    const formatted = formatEscapeRateLedger(ledger)
    expect(formatted).toContain('structural-debt-top (multi-wave >=2 distinct dates & >=3 bugs in 30d): showing 1/2 (of 3 raw hotspots)')
    expect(formatted).toContain('| wave3.ts | 3 | 3 | 2026-12-12 |')

    // NaN limit falls back to default (10) and duplicate bugId rows do not inflate distinctDates
    const nanLedger = computeEscapeRateLedger({
      bugs: [
        { bugId: 'BUG-1', pool: 'fixed', date: '2026-12-01', classId: 1, classLabel: 'Logic', modules: ['dup.ts'] },
        { bugId: 'BUG-1', pool: 'fixed', date: '2026-12-05', classId: 1, classLabel: 'Logic', modules: ['dup.ts'] },
        { bugId: 'BUG-2', pool: 'fixed', date: '2026-12-01', classId: 1, classLabel: 'Logic', modules: ['dup.ts'] },
        { bugId: 'BUG-3', pool: 'fixed', date: '2026-12-01', classId: 1, classLabel: 'Logic', modules: ['dup.ts'] },
      ],
      totalCommits: 10,
      sinceDate: '2026-12-01',
      structuralDebtLimit: Number.NaN,
    })
    expect(nanLedger.multiWaveHotspotCount).toBe(0)
    expect(nanLedger.structuralDebtTop).toEqual([])
  })

  it('trackBreakdown 与 CIRCUIT_BREAKER 精确区分确定性/概率性轨道并识别跨日或回咬熔断', () => {
    expect(extractPriorBugRefs('BUG-1000', '回咬自 BUG-899 与 BUG-905，不影响 BUG-1000 或 BUG-1001')).toEqual(['BUG-899', 'BUG-905'])

    const ledger = computeEscapeRateLedger({
      bugs: [
        // 同日无回咬批次 -> 不熔断
        { bugId: 'BUG-10', pool: 'fixed', date: '2026-12-20', classId: 1, classLabel: 'Logic', modules: ['batch.ts'] },
        { bugId: 'BUG-11', pool: 'fixed', date: '2026-12-20', classId: 1, classLabel: 'Logic', modules: ['batch.ts'] },
        // 同日但含回咬引用 -> 触发熔断
        { bugId: 'BUG-20', pool: 'fixed', date: '2026-12-21', classId: 4, classLabel: 'Tool', modules: ['bite.ts'] },
        { bugId: 'BUG-21', pool: 'fixed', date: '2026-12-21', classId: 4, classLabel: 'Tool', modules: ['bite.ts'], priorBugRefs: ['BUG-20'] },
        // 跨 2 日各 1 张 -> 触发熔断
        { bugId: 'BUG-30', pool: 'fixed', date: '2026-12-19', classId: 13, classLabel: 'Eval', modules: ['wave.ts'] },
        { bugId: 'BUG-31', pool: 'fixed', date: '2026-12-22', classId: 1, classLabel: 'Logic', modules: ['wave.ts'] },
      ],
      totalCommits: 30,
      sinceDate: '2026-12-01',
    })

    expect(ledger.trackBreakdown).toEqual({ deterministic: 5, probabilistic: 1 })
    expect(ledger.trackBreakdown.deterministic + ledger.trackBreakdown.probabilistic).toBe(ledger.inWindowBugs)
    expect(ledger.circuitBreakers.map(cb => cb.key)).toEqual(['wave.ts', 'bite.ts'])
    const text = formatEscapeRateLedger(ledger)
    expect(text).toContain('track-split: deterministic=5 (83.3%) probabilistic=1 (16.7%)')
    expect(text).toContain('CIRCUIT_BREAKER')
  })
})

describe('per-module recurrence baseline', () => {
  const baseline = {
    version: 1 as const,
    asOf: '2026-12-31',
    windowDays: 30,
    recurrenceThreshold: 3,
    modules: { 'hot.ts': 4 },
  }

  it('rejects new hotspots and per-module growth while accepting decay', () => {
    expect(validateRecurrenceBaseline(baseline)).toEqual([])
    expect(recurrenceBaselineProblems([{ key: 'hot.ts', count: 5, bugIds: [] }], baseline))
      .toContainEqual(expect.stringContaining('baseline is 4'))
    expect(recurrenceBaselineProblems([{ key: 'new.ts', count: 3, bugIds: [] }], baseline))
      .toContainEqual(expect.stringContaining('new hotspot new.ts'))
    expect(recurrenceBaselineProblems([{ key: 'hot.ts', count: 3, bugIds: [] }], baseline)).toEqual([])
  })

  it('fails closed on malformed baseline shapes', () => {
    expect(validateRecurrenceBaseline(null).length).toBeGreaterThan(0)
    expect(validateRecurrenceBaseline([]).length).toBeGreaterThan(0)
    expect(validateRecurrenceBaseline({ ...baseline, modules: { 'bad.ts': 2 } })).toContainEqual(expect.stringContaining('bad.ts'))
    expect(validateRecurrenceBaseline({ ...baseline, version: 2 })).toContainEqual(expect.stringContaining('version must be 1'))
    expect(validateRecurrenceBaseline({ ...baseline, asOf: 20261231 })).toContainEqual(expect.stringContaining('asOf must be'))
    expect(validateRecurrenceBaseline({ ...baseline, asOf: 'not-a-date' })).toContainEqual(expect.stringContaining('asOf must be'))
    expect(validateRecurrenceBaseline({ ...baseline, windowDays: '30' })).toContainEqual(expect.stringContaining('windowDays must be'))
    expect(validateRecurrenceBaseline({ ...baseline, windowDays: 0 })).toContainEqual(expect.stringContaining('windowDays must be'))
    expect(validateRecurrenceBaseline({ ...baseline, recurrenceThreshold: 4 })).toContainEqual(expect.stringContaining('recurrenceThreshold must be 3'))
    expect(validateRecurrenceBaseline({ ...baseline, modules: null })).toContainEqual(expect.stringContaining('modules must be an object'))
    expect(validateRecurrenceBaseline({ ...baseline, modules: [] })).toContainEqual(expect.stringContaining('modules must be an object'))
    expect(validateRecurrenceBaseline({ ...baseline, modules: { '': 4 } })).toContainEqual(expect.stringContaining('module key must not be empty'))
    expect(validateRecurrenceBaseline({ ...baseline, modules: { 'bad.ts': '4' } })).toContainEqual(expect.stringContaining('bad.ts'))
  })
})

describe('as-of upper bound', () => {
  it('excludes bugs dated after the as-of day', () => {
    const ledger = computeEscapeRateLedger({
      bugs: [
        { bugId: 'BUG-1', pool: 'fixed', date: '2026-12-01', classId: 1, classLabel: 'Logic' },
        { bugId: 'BUG-2', pool: 'fixed', date: '2027-01-15', classId: 1, classLabel: 'Logic' },
      ],
      totalCommits: 2, sinceDate: '2026-12-01', untilDate: '2026-12-31',
    })
    expect(ledger.inWindowBugs).toBe(1)
  })
})
