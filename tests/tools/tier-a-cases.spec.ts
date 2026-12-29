import { describe, expect, it } from 'vitest'
import { evaluateTierAProbe, TIER_A_CASES } from '../../tools/lib/eval/tier-a-cases.ts'

describe('tier-a atomic eval probes', () => {
  it('defines 5 bounded single-turn probes with unique ids and tight budgets', () => {
    expect(TIER_A_CASES).toHaveLength(5)
    expect(new Set(TIER_A_CASES.map(c => c.id)).size).toBe(5)
    for (const probe of TIER_A_CASES) {
      expect(probe.wallMs).toBeLessThanOrEqual(45_000)
      expect(probe.maxToolCalls).toBeLessThanOrEqual(14)
      expect(probe.prompt.trim().length).toBeGreaterThan(20)
    }
    expect(TIER_A_CASES.some(c => c.id === 'tier-a-cmo-standalone-mrd-draft' && c.preset === 'cmo')).toBe(true)
    expect(TIER_A_CASES.some(c => c.id === 'tier-a-ceo-closes-motion-atomically' && c.requiredTools.includes('close_motion'))).toBe(true)
  })

  it('scores required tools, forbidden writes, missing writes, and tool-call budget accurately', () => {
    const initCase = TIER_A_CASES[0]!
    expect(evaluateTierAProbe(initCase, {
      toolCalls: ['skill', 'init_motion', 'vp_cmo'],
      writtenFiles: ['.dsh-company/deliverables/2026-12-29-diag-probe/meta.md'],
      totalToolCalls: 4,
    })).toEqual({ pass: true, reasons: [] })

    const bad = evaluateTierAProbe(initCase, {
      toolCalls: ['skill', 'write'],
      writtenFiles: ['.dsh-company/deliverables/2026-12-29-diag-probe/drafts/mrd.md'],
      totalToolCalls: 20,
    })
    expect(bad.pass).toBe(false)
    expect(bad.reasons).toContain('missing-required-tool:init_motion')
    expect(bad.reasons).toContain('missing-required-tool:vp_cmo')
    expect(bad.reasons).toContain('tool-call-budget-exceeded:20>14')
    expect(bad.reasons.some(r => r.startsWith('forbidden-write:'))).toBe(true)
    expect(bad.reasons.some(r => r.startsWith('missing-required-write:'))).toBe(true)

    // R4-W0: isolateLeadTurn prefers leadToolCalls over aggregated subagent toolCalls
    expect(initCase.isolateLeadTurn).toBe(true)
    expect(evaluateTierAProbe(initCase, {
      toolCalls: ['init_motion', 'vp_cmo', 'web_search'],
      leadToolCalls: ['init_motion'],
      writtenFiles: ['.dsh-company/deliverables/2026-12-29-diag-probe/meta.md'],
      totalToolCalls: 2,
    }).reasons).toContain('missing-required-tool:vp_cmo')
  })
})
