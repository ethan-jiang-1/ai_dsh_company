import { describe, expect, it } from 'vitest'
import { evaluateMotionTrajectory } from '../../tools/lib/session/motion-trajectory-oracle.ts'

// 覆盖率补测 2026-12-22：非 summarize 输出的最小树、缺省 totals/firstAttempt、descriptor 不匹配与未知 milestone。
describe('motion-trajectory-oracle 补测：最小树与 descriptor 失败分支', () => {
  it('缺 timeline 的树 TypeError；最小树走缺省 totals/firstAttempt 并报 finalSuccess=false', () => {
    expect(() => evaluateMotionTrajectory({ nodes: [] })).toThrow(TypeError)

    const verdict = evaluateMotionTrajectory({
      nodes: [null],
      timeline: [{ kind: 'file-read' }],
    })
    expect(verdict.emptyTrajectory).toBe(false)
    expect(verdict.pass).toBe(false)
    expect(verdict.score).toBe(0)
    expect(verdict.firstAttempt).toMatchObject({
      finalSuccess: false,
      llmAttempts: 0,
      llmRetries: 0,
      toolErrors: 0,
      retriesTotal: 0,
      turns: 0,
      steps: 0,
    })
    expect(verdict.summary).toContain('finalSuccess=false')
  })

  it('descriptor 的 preset/tool/skillName/outcome/teammateName/pathPattern 不匹配都判不命中', () => {
    const tree = {
      nodes: [{ id: 'root' }],
      timeline: [{
        kind: 'file-write',
        role: 'ceo',
        preset: 'ceo',
        tool: 'write',
        skillName: 'x',
        outcome: 'ok',
        teammateName: 'cmo',
        path: 'a.md',
        ok: true,
        index: 0,
        nodeId: 'lead',
      }],
      totals: { finalSuccess: true, turns: 1 },
    }
    const verdict = evaluateMotionTrajectory(tree, {
      milestones: [
        { id: 'preset-miss', match: { preset: 'cmo' } },
        { id: 'tool-miss', match: { tool: 'read' } },
        { id: 'skill-miss', match: { skillName: 'y' } },
        { id: 'outcome-miss', match: { outcome: 'deny' } },
        { id: 'teammate-miss', match: { teammateName: 'cfo' } },
        { id: 'path-pattern-miss', match: { pathPattern: /nomatch/ } },
      ],
    })
    expect(verdict.milestonePass).toBe(false)
    expect(verdict.milestones).toHaveLength(6)
    expect(verdict.milestones.every(milestone => !milestone.ok)).toBe(true)
  })

  it('空 milestone id 不登记，未知 after 引用如实报未知 milestone', () => {
    const verdict = evaluateMotionTrajectory({
      nodes: [{ id: 'root' }],
      timeline: [{ kind: 'file-read', ok: true }],
      totals: { finalSuccess: true, turns: 1 },
    }, {
      milestones: [
        { id: '', match: { kind: 'file-read' } },
        { id: 'needs-ghost', after: ['ghost'], match: { kind: 'file-read' } },
      ],
    })
    expect(verdict.milestonePass).toBe(false)
    expect(verdict.milestones.map(milestone => milestone.reason))
      .toContain('未知 milestone 引用')
  })
})
