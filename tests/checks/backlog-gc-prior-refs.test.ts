import { describe, expect, it } from 'vitest'
import { planBacklogGc } from '../../tools/repo/backlog-gc.ts'
import { buildPrunedColdBugsForStats } from '../../tools/lib/repo/backlog-ledger.ts'
import { computeEscapeRateLedger } from '../../tools/lib/repo/escape-ledger.ts'

describe('backlog-gc priorBugRefsByBug', () => {
  it('planBacklogGc 把 L0 卡的 priorBugRefs 写入 escape-stats，冷记录与 FixBites 可复算', () => {
    const plan = planBacklogGc(process.cwd(), { now: new Date('2026-12-28T12:00:00Z'), fixedBugsHot: 0 })
    expect(plan.nextEscapeStats).not.toBeNull()
    const stats = plan.nextEscapeStats
    if (stats === null) return
    let entries = 0
    for (const bucket of stats.daily) entries += Object.keys(bucket.priorBugRefsByBug ?? {}).length
    expect(entries).toBe(614)
    const cold = buildPrunedColdBugsForStats(stats, id => `Class-${String(id)}`)
    expect(cold.filter(c => (c.priorBugRefs?.length ?? 0) > 0).length).toBe(614)
    const ledger = computeEscapeRateLedger({ bugs: cold, totalCommits: 10, sinceDate: '2026-11-01' })
    expect(ledger.circuitBreakers.some(cb => cb.fixBiteCount > 0)).toBe(true)
    expect(plan.prunedBugs.filter(b => b.status === '已修').length).toBeGreaterThanOrEqual(40)
  })
})
