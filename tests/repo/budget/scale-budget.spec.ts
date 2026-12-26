/**
 * Synthetic scale-budget baseline for Failure Class #11 (time-growth / scale-sensitive paths).
 *
 * Why: Paths whose input grows linearly with company or home lifetime (motion ledger, deliverables
 * catalog, cultivation records, session JSONL evidence, notes audit, and probe session scanning)
 * previously had zero performance/scale tests, allowing O(N^2) regressions and unbounded full-home
 * decompression OOMs (`c911b715`, BUG-430) to escape unit tests.
 *
 * Proves (keyless, deterministic, sub-second on an idle machine; budget 判的是数量级，不是某个毫秒值):
 * 1. Explicit budget constants (`SCALE_BUDGETS`) are self-tested (positive, finite, sensible caps).
 * 2. 1,000-row motion ledger parsing + stats stays within budget with 0 bad rows.
 * 3. 1,000-entry deliverables catalog parsing + all 5 filter passes stay within budget with 0 skipped.
 * 4. 1,000 cultivation records round-trip (`recordText` → `parseRecord`) stays within budget.
 * 5. 1,000-event session log (500 tool call/result pairs) evidence & summary extraction stays within budget.
 * 6. 300-note cross-linked `auditNotes` graph traversal stays within budget.
 * 7. `probes/analyze/explore-evidence-probe.ts` maintains an explicit bounded `RECENT_CANDIDATES` cap
 *    (preventing unbounded full-home zstd decompression OOM regressions).
 *
 * Does NOT prove: real Chromium layout/render FPS or real SQLite disk I/O throughput on multi-GB homes.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { ledgerStats, parseMotionLedger } from '../../../packages/company-pack/src/lib/accounting/ledger.ts'
import { filterCatalog, parseCatalog } from '../../../packages/company-pack/src/client/contract/deliverables-index.ts'
import { parseRecord, recordText } from '../../../packages/company-pack/src/lib/cultivation/cultivation-record.ts'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'
import {
  buildSessionEvidence,
  parseSessionRecords,
  sessionRunSummary,
} from '../../../tools/lib/session/session-evidence.ts'
import { auditNotes } from '../../../tools/lib/session/notes-audit.ts'

/**
 * Explicit scale budget constants (tested below per `tests/failure-classes.md` #11).
 * Generous enough to avoid noisy CI flake, tight enough to catch O(N^2) blowups or unbounded scans.
 */
export const SCALE_BUDGETS = {
  recordCount: 1_000,
  notesCount: 300,
  ledger1000Ms: 1_500,
  catalog1000Ms: 1_500,
  cultivation1000Ms: 1_500,
  session1000Ms: 1_500,
  notesAudit300Ms: 2_500,
  maxRecentSessionCandidates: 100,
} as const

/**
 * 墙钟采样取「N 次最小值」。预算判的是**复杂度增长**（O(N) vs O(N²)、有无无界扫描），不是本机瞬时负载：
 * 单次采样会被邻居进程/GC/CI 共享核污染（2026-12-08 实测 `auditNotes(300)` 单次 3,642ms > 2,500ms 预算，
 * 隔离复跑远低于预算）。最小值是最干净的样本，且真变慢时 N 次都慢、照样红。
 *
 * **检测下限（不谎报灵敏度）**：现有常量（1,000 行 ~1.5s）相对最小值实测有 2–3 个数量级余量，
 * 因此本 spec 抓的是「O(N²) / 无界扫描」这类**数量级**回归，抓不住 2–5 倍的小幅退化；
 * 小幅退化归 `coverage:ratchet` 与真入口车道的墙钟预算。
 */
interface TimingSample {
  readonly min: number
  readonly median: number
  readonly max: number
  readonly spread: number
  readonly runs: number
}

function sampleMs(run: () => void, runs = 3): TimingSample {
  const samples: number[] = []
  for (let i = 0; i < runs; i += 1) {
    const startedAt = performance.now()
    run()
    samples.push(performance.now() - startedAt)
  }
  const sorted = [...samples].sort((a, b) => a - b)
  const min = sorted[0] ?? 0
  const max = sorted[sorted.length - 1] ?? 0
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0
  return { min, median, max, spread: max - min, runs }
}

function formatTiming(label: string, sample: TimingSample, budgetMs: number): string {
  const headroomPct = ((budgetMs - sample.min) / budgetMs * 100).toFixed(1)
  return `${label} min=${sample.min.toFixed(1)}ms median=${sample.median.toFixed(1)}ms `
    + `max=${sample.max.toFixed(1)}ms spread=${sample.spread.toFixed(1)}ms `
    + `(budget=${String(budgetMs)}ms, headroom=${headroomPct}%)`
}

describe('Failure Class #11: synthetic scale-budget baseline', () => {
  it('budget constants themselves are positive, finite, and bounded (no vacuous Infinity caps)', () => {
    for (const [key, value] of Object.entries(SCALE_BUDGETS)) {
      expect(Number.isInteger(value), `${key} must be an integer`).toBe(true)
      expect(value, `${key} must be positive`).toBeGreaterThan(0)
      expect(value, `${key} must be bounded <= 10000`).toBeLessThanOrEqual(10_000)
    }
    expect(SCALE_BUDGETS.recordCount).toBeGreaterThanOrEqual(1_000)
    expect(SCALE_BUDGETS.maxRecentSessionCandidates).toBeLessThanOrEqual(100)
  })

  it('motion ledger: parses & summarizes 1,000 rows within budget', () => {
    const header = [
      '# Motion Ledger',
      '',
      '| slug | date | type | participants | wallClock | deliverable | summary |',
      '|---|---|---|---|---|---|---|',
    ]
    const rows = Array.from({ length: SCALE_BUDGETS.recordCount }, (_, i) => {
      const slug = `motion-${String(i).padStart(4, '0')}`
      return `| ${slug} | 2026-12-01 | decision | CEO, VP-Eng | 3m | ✅ | Synthetic motion conclusion #${String(i)} |`
    })
    const md = [...header, ...rows, ''].join('\n')

    const parsed = parseMotionLedger(md)
    const stats = ledgerStats(parsed.rows)
    const sample = sampleMs(() => { ledgerStats(parseMotionLedger(md).rows) })

    expect(parsed.headerOk).toBe(true)
    expect(parsed.badRows).toEqual([])
    expect(parsed.rows).toHaveLength(SCALE_BUDGETS.recordCount)
    expect(stats.total).toBe(SCALE_BUDGETS.recordCount)
    expect(sample.spread).toBeGreaterThanOrEqual(0)
    expect(sample.min, formatTiming('parseMotionLedger(1000)', sample, SCALE_BUDGETS.ledger1000Ms)).toBeLessThanOrEqual(SCALE_BUDGETS.ledger1000Ms)
  })

  it('deliverables catalog: parses & runs all 5 filters on 1,000 entries within budget', () => {
    const entries = Array.from({ length: SCALE_BUDGETS.recordCount }, (_, i) => {
      const slug = `deliv-${String(i).padStart(4, '0')}`
      const isArchive = i % 3 === 0
      const root = isArchive ? RUN_BUNDLE_PATHS.archive : RUN_BUNDLE_PATHS.deliverables
      return {
        dir: `${root}/${slug}`,
        path: `${root}/${slug}/final.md`,
        root,
        slug,
        kickoff: '2026-12-01',
        type: 'decision',
        result: 'go',
        summary: `Deliverable summary #${String(i)}`,
        ledgered: i % 5 !== 0,
        presented: i % 4 === 0 ? false : true,
        metaProblem: null,
      }
    })
    const rawJson = JSON.stringify({ schema: 1, generatedAt: '2026-12-01T10:00:00Z', entries })

    const catalog = parseCatalog(rawJson)
    expect(catalog).not.toBeNull()
    const all = filterCatalog(catalog!.entries, 'all')
    const active = filterCatalog(catalog!.entries, 'active')
    const archive = filterCatalog(catalog!.entries, 'archive')
    const unledgered = filterCatalog(catalog!.entries, 'unledgered')
    const unpresented = filterCatalog(catalog!.entries, 'unpresented')
    const sample = sampleMs(() => {
      const c = parseCatalog(rawJson)
      if (c === null) return
      for (const kind of ['all', 'active', 'archive', 'unledgered', 'unpresented'] as const) {
        filterCatalog(c.entries, kind)
      }
    })

    expect(catalog!.skipped).toBe(0)
    expect(all).toHaveLength(SCALE_BUDGETS.recordCount)
    expect(active.length + archive.length).toBe(SCALE_BUDGETS.recordCount)
    expect(unledgered.length).toBeGreaterThan(0)
    expect(unpresented.length).toBeGreaterThan(0)
    expect(sample.min, formatTiming('parseCatalog+filter(1000)', sample, SCALE_BUDGETS.catalog1000Ms)).toBeLessThanOrEqual(SCALE_BUDGETS.catalog1000Ms)
  })

  it('cultivation records: parses 1,000 synthetic records within budget', () => {
    const fixtures = Array.from({ length: SCALE_BUDGETS.recordCount }, (_, i) => ({
      id: `2026-12-01-rec-${String(i).padStart(4, '0')}`,
      text: recordText({
        kind: i % 2 === 0 ? 'correction' : 'suggestion',
        targetRole: 'vp-eng',
        proposerRole: 'ceo',
        proposerKind: 'human',
        source: `deliverables/m-${String(i)}/final.md`,
        work: `Work item #${String(i)}`,
        expectation: `Expected behavior #${String(i)}`,
        body: `Detailed rationale paragraph for record #${String(i)}.`,
      }),
    }))

    let validCount = 0
    for (const item of fixtures) {
      const parsed = parseRecord(item.id, item.text)
      if (parsed !== null) validCount += 1
    }
    const sample = sampleMs(() => {
      for (const item of fixtures) parseRecord(item.id, item.text)
    })

    expect(validCount).toBe(SCALE_BUDGETS.recordCount)
    expect(sample.min, formatTiming('parseRecord(1000)', sample, SCALE_BUDGETS.cultivation1000Ms)).toBeLessThanOrEqual(SCALE_BUDGETS.cultivation1000Ms)
  })

  it('session evidence & summary: parses 1,000 events (500 tool calls) within budget', () => {
    const lines: string[] = [
      JSON.stringify({ type: 'session', version: 4, id: 'sess-scale-1000', createdAt: 1700000000000, cwd: '/tmp/ws', delegationDepth: 0, agentPreset: 'ceo' }),
      JSON.stringify({ type: 'request/header', seq: 1, data: { header: { tools: [{ name: 'read' }, { name: 'glob' }, { name: 'grep' }] } } }),
    ]
    const pairs = SCALE_BUDGETS.recordCount / 2
    for (let i = 0; i < pairs; i += 1) {
      const callId = `call_${String(i)}`
      lines.push(JSON.stringify({
        type: 'tool/call',
        seq: i * 2 + 2,
        data: { turn: 1, step: i + 1, callId, name: 'read', arguments: JSON.stringify({ file_path: `/tmp/ws/file-${String(i)}.md` }) },
      }))
      lines.push(JSON.stringify({
        type: 'tool/result',
        seq: i * 2 + 3,
        data: { turn: 1, step: i + 1, message: { role: 'tool', toolCallId: callId, isError: false, content: [{ type: 'text', text: `ok ${String(i)}` }] } },
      }))
    }
    lines.push(JSON.stringify({ type: 'turn/end', seq: pairs * 2 + 4, data: { turn: 1, reason: { kind: 'completed' } } }))
    const jsonl = `${lines.join('\n')}\n`

    const records = parseSessionRecords(jsonl)
    const evidence = buildSessionEvidence(records, { id: 'sess-scale-1000' })
    const summary = sessionRunSummary(records)
    const sample = sampleMs(() => {
      const r = parseSessionRecords(jsonl)
      buildSessionEvidence(r, { id: 'sess-scale-1000' })
      sessionRunSummary(r)
    })

    expect(evidence.calls).toHaveLength(pairs)
    expect(summary.tools).toHaveLength(pairs)
    expect(summary.turnEnded).toBe(true)
    expect(sample.min, formatTiming('sessionEvidence(1000 events)', sample, SCALE_BUDGETS.session1000Ms)).toBeLessThanOrEqual(SCALE_BUDGETS.session1000Ms)
  })

  it('notes audit: audits 300 cross-linked notes within budget', () => {
    const notes = Array.from({ length: SCALE_BUDGETS.notesCount }, (_, i) => {
      const id = String(i).padStart(3, '0')
      const prev = i > 0 ? `../testing/2026-12-01-note-${String(i - 1).padStart(3, '0')}.md` : ''
      return {
        file: `notes/implemented/testing/2026-12-01-note-${id}.md`,
        text: [
          `# Agent Note: Synthetic decision ${id}`,
          '',
          'Status: implemented',
          '',
          `> Owns: tests/repo/budget/scale-budget.spec.ts#note-${id}`,
          '> Pin: tests/repo/budget/scale-budget.spec.ts',
          '> Supersedes: 无',
          '',
          '## 问题',
          prev === '' ? 'Root note.' : `Links to [prev](${prev}).`,
          '',
          '## 决定',
          'Keep linear complexity.',
          '',
          '## 备选方案',
          'Quadratic scan rejected.',
          '',
          '## 后果',
          'Fast audit.',
        ].join('\n'),
      }
    })

    const report = auditNotes(notes, { exists: () => true })
    const sample = sampleMs(() => { auditNotes(notes, { exists: () => true }) })

    expect(report.rows).toHaveLength(SCALE_BUDGETS.notesCount)
    expect(sample.min, formatTiming('auditNotes(300)', sample, SCALE_BUDGETS.notesAudit300Ms)).toBeLessThanOrEqual(SCALE_BUDGETS.notesAudit300Ms)
  })

  it('explore-evidence-probe enforces a bounded recent-session scan cap (prevents full-home OOM)', () => {
    const probeText = readFileSync(join(ROOT, 'probes/analyze/explore-evidence-probe.ts'), 'utf8')
    const m = /const\s+RECENT_CANDIDATES\s*=\s*(\d+)/.exec(probeText)
    expect(m, 'explore-evidence-probe.ts must declare bounded RECENT_CANDIDATES').not.toBeNull()
    const cap = Number(m![1])
    expect(cap).toBeGreaterThan(0)
    expect(cap).toBeLessThanOrEqual(SCALE_BUDGETS.maxRecentSessionCandidates)
  })
})
