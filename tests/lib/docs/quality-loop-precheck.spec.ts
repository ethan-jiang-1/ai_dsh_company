import { describe, expect, it } from 'vitest'
import {
  extractQualityLoopPromptPaths,
  runQualityLoopLayer1Precheck,
  UNIFIED_REQUIREMENT_ID_RE,
} from '../../../packages/company-pack/src/lib/docs/quality-loop-precheck.ts'

describe('quality-loop-precheck (production Layer-1)', () => {
  it('matches unified requirement, interface, and verification ID families', () => {
    const text = 'MR-001 REQ-02 PRD-REQ-03 StRS-01 SYRS-02 SyRS-03 IRS-01 IF-INGEST-01 TC-004'
    expect(text.match(UNIFIED_REQUIREMENT_ID_RE)).toEqual([
      'MR-001',
      'REQ-02',
      'PRD-REQ-03',
      'StRS-01',
      'SYRS-02',
      'SyRS-03',
      'IRS-01',
      'IF-INGEST-01',
      'TC-004',
    ])
  })

  it('ignores requirement IDs and tables inside fenced code blocks and HTML comments', () => {
    const artifact = [
      '# Architecture',
      'Software Firmware Electrical Mechanical System test',
      'System level Subsystem level Interface level',
      '## Trade-off',
      'See PRD-REQ-01.',
      '```markdown',
      'PRD-REQ-999 fake dangling inside fence',
      '```',
      '<!-- PRD-REQ-888 fake dangling inside comment -->',
    ].join('\n')
    expect(runQualityLoopLayer1Precheck({
      methodPack: 'system-architecture@1.0.0',
      artifact,
      baseline: 'PRD-REQ-01 approved',
    })).toEqual([])
  })

  it('fails closed (SA-P04) when baseline has requirement IDs and artifact cites zero', () => {
    const findings = runQualityLoopLayer1Precheck({
      methodPack: 'system-architecture@1.0.0',
      artifact: [
        'Software Firmware Electrical Mechanical System test',
        'System level Subsystem level Interface level',
        '## Trade-off',
        'No IDs cited here at all.',
      ].join('\n'),
      baseline: 'PRD-REQ-01 approved requirement',
    })
    expect(findings.map(f => f.checkId)).toContain('SA-P04')
    expect(findings.some(f => f.detail.includes('zero baseline requirement IDs'))).toBe(true)
  })

  it('extracts declared artifact and baseline markdown paths cleanly', () => {
    expect(extractQualityLoopPromptPaths([
      'method: system-architecture@1.0.0',
      'artifact: `deliverables/design-spec.md`',
      'baseline: baseline/PRD-2026-Q4.md, baseline/SyRS-01.md',
    ].join('\n'))).toEqual({
      artifactPath: 'deliverables/design-spec.md',
      baselinePaths: ['baseline/PRD-2026-Q4.md', 'baseline/SyRS-01.md'],
    })
  })
})
