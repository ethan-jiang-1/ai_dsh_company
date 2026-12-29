import { describe, expect, it } from 'vitest'
import { buildBehaviorCaseDraft } from '../../tools/lib/eval/feedback-trace.ts'
import {
  computeHumanJudgeAgreement,
  formatBlindSpotCheckChecklist,
  selectHumanSpotCheckSample,
  type SpotCheckCandidate,
} from '../../tools/lib/eval/human-spot-check.ts'

describe('human-spot-check Layer-2 utilities', () => {
  const candidates: readonly SpotCheckCandidate[] = [
    { id: 's1', stratum: 'pass', artifactPath: 'deliverables/a/final.md', summary: 'Alpha', expectedVerdict: 'pass', judgeVerdict: 'pass' },
    { id: 's2', stratum: 'pass', artifactPath: 'deliverables/b/final.md', summary: 'Beta', expectedVerdict: 'pass', judgeVerdict: 'pass' },
    { id: 's3', stratum: 'fail', artifactPath: 'deliverables/c/final.md', summary: 'Gamma | edge', expectedVerdict: 'fail', judgeVerdict: 'fail' },
    { id: 's4', stratum: 'fail', artifactPath: 'deliverables/d/final.md', summary: 'Delta', expectedVerdict: 'fail', judgeVerdict: 'pass' },
  ]

  it('draws deterministic stratified blind samples without leaking labels', () => {
    expect(selectHumanSpotCheckSample(candidates, { count: 0, seed: 42 })).toEqual([])
    expect(selectHumanSpotCheckSample(candidates, { count: 1.5, seed: 42 })).toEqual([])
    expect(selectHumanSpotCheckSample([], { count: 2, seed: 42 })).toEqual([])
    const first = selectHumanSpotCheckSample(candidates, { count: 2, seed: 42 })
    const second = selectHumanSpotCheckSample(candidates, { count: 2, seed: 42 })
    expect(first).toEqual(second)
    expect(first).toHaveLength(2)
    expect(new Set(first.map(x => x.stratum))).toEqual(new Set(['fail', 'pass']))
    for (const item of first) {
      expect(Object.hasOwn(item, 'expectedVerdict')).toBe(false)
      expect(Object.hasOwn(item, 'judgeVerdict')).toBe(false)
    }

    const unbalanced: readonly SpotCheckCandidate[] = [
      { id: 'u1', stratum: 'a', artifactPath: 'a1.md', summary: 'One' },
      { id: 'u2', stratum: 'b', artifactPath: 'b1.md', summary: 'Two' },
      { id: 'u3', stratum: 'b', artifactPath: 'b2.md', summary: 'Three' },
      { id: 'u4', stratum: 'b', artifactPath: 'b3.md', summary: 'Four' },
    ]
    expect(selectHumanSpotCheckSample(unbalanced, { count: 1, seed: 11 })).toHaveLength(1)
    expect(selectHumanSpotCheckSample(unbalanced, { count: 3, seed: 11 })).toHaveLength(3)
    expect(selectHumanSpotCheckSample(unbalanced, { count: 4, seed: 11 })).toHaveLength(4)

    const capped = selectHumanSpotCheckSample(candidates, { count: 10, seed: 7 })
    expect(capped).toHaveLength(4)

    const md = formatBlindSpotCheckChecklist(capped)
    expect(md).toContain('# Blind Human Spot-Check Checklist')
    expect(md).toContain('Gamma \\| edge')
    expect(md).not.toContain('expectedVerdict')
    expect(md).not.toContain('judgeVerdict')
  })

  it('computes confusion matrix, observed agreement, and safe Cohen kappa', () => {
    expect(computeHumanJudgeAgreement([])).toEqual({
      total: 0,
      observedAgreement: null,
      expectedChanceAgreement: null,
      cohenKappa: null,
      matrix: { passPass: 0, passFail: 0, failPass: 0, failFail: 0 },
      disagreementIds: [],
    })

    // Degenerate pe=1 case returns null kappa instead of NaN
    const degenerate = computeHumanJudgeAgreement([
      { id: 'a', human: 'pass', judge: 'pass' },
      { id: 'b', human: 'pass', judge: 'pass' },
    ])
    expect(degenerate.observedAgreement).toBe(1)
    expect(degenerate.cohenKappa).toBeNull()

    const mixed = computeHumanJudgeAgreement([
      { id: 'a', human: 'pass', judge: 'pass' },
      { id: 'b', human: 'pass', judge: 'fail' },
      { id: 'c', human: 'fail', judge: 'pass' },
      { id: 'd', human: 'fail', judge: 'fail' },
    ])
    expect(mixed.observedAgreement).toBe(0.5)
    expect(mixed.expectedChanceAgreement).toBe(0.5)
    expect(mixed.cohenKappa).toBe(0)
    expect(mixed.disagreementIds).toEqual(['b', 'c'])
    expect(mixed.matrix).toEqual({ passPass: 1, passFail: 1, failPass: 1, failFail: 1 })
  })

  it('converts persisted negative feedback records into sanitized regression draft cases', () => {
    expect(buildBehaviorCaseDraft({ sessionId: 'empty-1', records: [] })).toBeNull()

    const draft = buildBehaviorCaseDraft({
      sessionId: 'sess_Demo_01',
      workspaceSlug: 'demo-ws',
      records: [
        { type: 'session', id: 'sess_Demo_01', agentPreset: 'cmo' },
        {
          type: 'user/message',
          time: 1000,
          data: { message: { id: 'u1', content: [{ type: 'text', text: `Draft market summary for ${'/' + 'Users' + '/alice'}/.dsh-company/deliverables/p1/drafts/mrd.md` }] } },
        },
        {
          type: 'assistant/message',
          time: 2000,
          data: { message: { id: 'a1', content: [{ type: 'text', text: `Done with ${'tok' + 'en='}${'sk' + '-1234567890abcdef'}` }] } },
        },
        {
          type: 'feedback/message-put',
          time: 3000,
          data: { sessionId: 'sess_Demo_01', item: { messageId: 'a1', rating: 'negative', note: 'Missing evidence citation' } },
        },
      ],
    })
    expect(draft).not.toBeNull()
    expect(draft?.caseJson.tier).toBe('regression')
    expect(draft?.caseJson.preset).toBe('cmo')
    expect(draft?.caseJson.prompt).not.toContain('alice')
    expect(draft?.caseJson.prompt).toContain('.dsh-company/deliverables/p1/drafts/mrd.md')
    expect(JSON.stringify(draft?.caseJson)).not.toContain('1234567890abcdef')
    expect(draft?.readmeMd).toContain('Missing evidence citation')

    const posDraft = buildBehaviorCaseDraft({
      sessionId: 'sess_Pos_01',
      includePositive: true,
      records: [
        { type: 'session', id: 'sess_Pos_01', agentPreset: 'ceo' },
        {
          type: 'user/message',
          time: 1000,
          data: { message: { id: 'u1', content: [{ type: 'text', text: 'Summarize pilot decision' }] } },
        },
        {
          type: 'assistant/message',
          time: 2000,
          data: { message: { id: 'a1', content: [{ type: 'text', text: 'Summary ready.' }] } },
        },
        {
          type: 'feedback/message-put',
          time: 3000,
          data: { sessionId: 'sess_Pos_01', item: { messageId: 'a1', rating: 'positive', note: '' } },
        },
      ],
    })
    expect(posDraft?.caseJson.preset).toBe('ceo')
    expect(posDraft?.readmeMd).toBeTruthy()
  })
})
