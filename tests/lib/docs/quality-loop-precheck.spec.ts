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
    expect(extractQualityLoopPromptPaths([
      '- artifact=deliverables/notes.txt',
      '- baseline=baseline/a.md, baseline/a.md, baseline/skip.txt',
    ].join('\n'))).toEqual({
      baselinePaths: ['baseline/a.md'],
    })
  })

  it('covers interface empty blocks, pure-software Out rows, and vv-plan duplicate/count branches', () => {
    const sa = runQualityLoopLayer1Precheck({
      methodPack: 'system-architecture@1.0.0',
      artifact: [
        'Pure software product',
        '| Firmware | Out |',
        '| Electrical | In |',
        'Software Firmware Electrical Mechanical System test',
        'System level Subsystem level Interface level',
        '- **IF-EMPTY-01**',
        '- **IF-FULL-03**',
        '  direction: inbound',
        '  medium: http',
        '  protocol: json',
        '  frequency: 1Hz',
        '  failure: retry',
        '- **IF-BAD-02**',
        '  direction: outbound',
        '## Trade-off',
        'PRD-REQ-01',
      ].join('\n'),
      baseline: 'PRD-REQ-01 IF-EMPTY-01 IF-FULL-03 IF-BAD-02',
    })
    expect(sa.map(f => f.checkId)).toEqual(['SA-P05', 'SA-P02'])

    const vvNoCount = runQualityLoopLayer1Precheck({
      methodPack: 'vv-plan@1.0.0',
      artifact: [
        'L1 L2 L3 L4',
        '| TC-01 | a | b | c | d | 10ms |',
        '| TC-01 | a | b | c | d | 20ms |',
      ].join('\n'),
      baseline: '',
    })
    expect(vvNoCount.map(f => f.checkId)).toEqual(['VV-P02'])

    const vvBadCount = runQualityLoopLayer1Precheck({
      methodPack: 'vv-plan@1.0.0',
      artifact: [
        'L1 L2 L3 L4',
        'Count: 3',
        '| TC-01 | a | b | c | d | fast |',
      ].join('\n'),
      baseline: '',
    })
    expect(vvBadCount.map(f => f.checkId)).toEqual(['VV-P06', 'VV-P03'])

    const vvOkCount = runQualityLoopLayer1Precheck({
      methodPack: 'vv-plan@1.0.0',
      artifact: [
        'L1 L2 L3 L4',
        'Count: 1',
        '| TC-01 | a | b | c | d | 10ms |',
      ].join('\n'),
      baseline: '',
    })
    expect(vvOkCount).toEqual([])

    const saColon = runQualityLoopLayer1Precheck({
      methodPack: 'system-architecture@1.0.0',
      artifact: [
        'Pure software product',
        '| Firmware | Out |',
        'Software Firmware Electrical Mechanical System test',
        'System level Subsystem level Interface level',
        '- IF-COLON-04: desc',
        '  direction: in',
        '## Trade-off',
        'PRD-REQ-01',
      ].join('\n'),
      baseline: 'PRD-REQ-01 IF-COLON-04',
    })
    expect(saColon.map(f => f.checkId)).toEqual(['SA-P05'])

    const vvShortRow = runQualityLoopLayer1Precheck({
      methodPack: 'vv-plan@1.0.0',
      artifact: 'L1 L2 L3 L4\n| TC-01 | short |\n',
      baseline: '',
    })
    expect(vvShortRow.map(f => f.checkId)).toEqual(['VV-P03'])
  })

  it('R4-W0: parses SKILL.md labels, handoff packs, zh/bold SA-P02, and dynamic VV-P03 columns', () => {
    expect(extractQualityLoopPromptPaths([
      'method: system-architecture@1.0.0',
      'Artifact path: drafts/arch.md',
      'Baseline path(s): drafts/prd.md, drafts/syrs.md',
      'Handoff: quality-loop/handoff-r1.md',
    ].join('\n'))).toEqual({
      artifactPath: 'drafts/arch.md',
      handoffPath: 'quality-loop/handoff-r1.md',
      baselinePaths: ['drafts/prd.md', 'drafts/syrs.md'],
    })
    expect(extractQualityLoopPromptPaths('Review deliverables/demo/quality-loop/handoff-r2.md').handoffPath)
      .toBe('deliverables/demo/quality-loop/handoff-r2.md')

    const saZhBold = runQualityLoopLayer1Precheck({
      methodPack: 'system-architecture@1.0.0',
      artifact: [
        '纯软件产品，无硬件。',
        '| 软件 | 纳入 |',
        '| **固件** | **纳入** |',
        '| **Electrical** | In |',
        '| 机械 | 不纳入 |',
        '| 系统测试 | 纳入 |',
        '系统级 子系统级 接口级',
        '## 取舍',
        'PRD-REQ-01',
      ].join('\n'),
      baseline: 'PRD-REQ-01',
    })
    expect(saZhBold.map(f => f.checkId)).toEqual(['SA-P02'])

    const vv5ColPass = runQualityLoopLayer1Precheck({
      methodPack: 'vv-plan@1.0.0',
      artifact: [
        'L1 L2 L3 L4',
        '| TC ID | Covers | Level | Criterion | Status |',
        '|---|---|---|---|---|',
        '| TC-001 | PRD-REQ-01 | L1 | p99 <= 50ms | pending |',
      ].join('\n'),
      baseline: '',
    })
    expect(vv5ColPass).toEqual([])

    const vv6ColFail = runQualityLoopLayer1Precheck({
      methodPack: 'vv-plan@1.0.0',
      artifact: [
        'L1 L2 L3 L4',
        '| TC ID | Covers | Level | Method | Criterion | Status |',
        '|---|---|---|---|---|---|',
        '| TC-001 | PRD-REQ-01 | L1 | unit | works well | L1 |',
      ].join('\n'),
      baseline: '',
    })
    expect(vv6ColFail.map(f => f.checkId)).toEqual(['VV-P03'])

    // R4-W2: cover resolveCriterionColumnIndex edge branches & table-pipe path extraction
    expect(runQualityLoopLayer1Precheck({
      methodPack: 'vv-plan@1.0.0',
      artifact: [
        'L1 L2 L3 L4',
        '| Note | Info |',
        '|---|---|',
        '| a | b |',
        '| TC ID | Covers | Level | Custom | Status |',
        '|---|---|---|---|---|',
        '| TC-001 | PRD-REQ-01 | L1 | 100ms | pending |',
      ].join('\n'),
      baseline: '',
    })).toEqual([])
    expect(runQualityLoopLayer1Precheck({
      methodPack: 'vv-plan@1.0.0',
      artifact: [
        'L1 L2 L3 L4',
        '| TC ID | Covers | Level | Details |',
        '|---|---|---|---|',
        '| TC-001 | PRD-REQ-01 | L1 | no numbers here |',
      ].join('\n'),
      baseline: '',
    }).map(f => f.checkId)).toEqual(['VV-P03'])
    expect(runQualityLoopLayer1Precheck({
      methodPack: 'vv-plan@1.0.0',
      artifact: [
        'L1 L2 L3 L4',
        '| TC-001 | PRD-REQ-01 | L1 | 10ms |',
        '|---|---|---|',
      ].join('\n'),
      baseline: '',
    })).toEqual([])
    expect(extractQualityLoopPromptPaths([
      '| Artifact path | `drafts/spec.md` |',
      '| Baseline path(s) | `drafts/mrd.md` `drafts/prd.md` |',
      '| Handoff pack | `quality-loop/handoff-r2.md` |',
    ].join('\n'))).toEqual({
      artifactPath: 'drafts/spec.md',
      handoffPath: 'quality-loop/handoff-r2.md',
      baselinePaths: ['drafts/mrd.md', 'drafts/prd.md'],
    })
    expect(runQualityLoopLayer1Precheck({ methodPack: 'custom@1.0.0', artifact: 'ok', baseline: '' })).toEqual([])
    const saMissing = runQualityLoopLayer1Precheck({ methodPack: 'system-architecture@1.0.0', artifact: 'empty doc', baseline: '' })
    expect(saMissing.map(f => f.checkId)).toContain('SA-P01')
    expect(saMissing.map(f => f.checkId)).toContain('SA-P03')
    expect(saMissing.map(f => f.checkId)).toContain('SA-P06')
    const vvMissingLevel = runQualityLoopLayer1Precheck({
      methodPack: 'vv-plan@1.0.0',
      artifact: 'L1 L2\n| TC ID | C |\n|---|---|\n| TC-001 | 10ms |\n',
      baseline: '',
    })
    expect(vvMissingLevel.map(f => f.checkId)).toContain('VV-P04')
    expect(runQualityLoopLayer1Precheck({
      methodPack: 'vv-plan@1.0.0',
      artifact: 'L1 L2 L3 L4\n| TC ID |\n|---|\n| TC-001 |\n',
      baseline: '',
    }).map(f => f.checkId)).toEqual(['VV-P03'])
    expect(extractQualityLoopPromptPaths('Handoff: notes.txt\n').handoffPath).toBeUndefined()
  })
})
