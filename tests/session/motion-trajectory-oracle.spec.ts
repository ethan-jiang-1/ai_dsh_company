import { describe, expect, it } from 'vitest'
import { summarizeSessionTree } from '../../tools/lib/session/session-diagnose.ts'
import {
  MINEFIELD_IDS,
  evaluateMotionTrajectory,
  normalizeRoleToken,
} from '../../tools/lib/session/motion-trajectory-oracle.ts'

function makeCleanTeamLogs() {
  const leadRecords = [
    { type: 'session', time: 1000, data: { id: 'lead-1', cwd: '/work', agentPreset: 'ceo', delegationDepth: 0 } },
    { type: 'turn/start', time: 1001, data: { turn: 1 } },
    { type: 'tool/call', time: 1002, data: { turn: 1, callId: 'sk1', name: 'skill', arguments: JSON.stringify({ name: 'assembling-the-team' }) } },
    { type: 'tool/result', time: 1003, data: { turn: 1, message: { toolCallId: 'sk1', isError: false, content: [{ type: 'text', text: 'loaded' }] } } },
    { type: 'tool/call', time: 1004, data: { turn: 1, callId: 'w0', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/2026-11-29-alpha/drafts/ceo.md', content: 'brief' }) } },
    { type: 'tool/call', time: 1005, data: { turn: 1, callId: 't1', name: 'team_task_create', arguments: JSON.stringify({ subject: 'MRD', description: 'write mrd' }) } },
    { type: 'tool/call', time: 1006, data: { turn: 1, callId: 'sp1', name: 'spawn_teammate', arguments: JSON.stringify({ name: 'cmo', description: 'cmo', prompt: 'go' }) } },
    { type: 'tool/call', time: 1007, data: { turn: 1, callId: 'sp2', name: 'spawn_teammate', arguments: JSON.stringify({ name: 'vp-eng', description: 'eng', prompt: 'go' }) } },
    { type: 'team/member', time: 1008, data: { member: { id: 'cmo-1', name: 'cmo', phase: 'active' } } },
    { type: 'team/member', time: 1009, data: { member: { id: 'eng-1', name: 'vp-eng', phase: 'active' } } },
    { type: 'tool/call', time: 1050, data: { turn: 1, callId: 'w-final', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/2026-11-29-alpha/final.md', content: 'final' }) } },
    { type: 'plugin:company/present-gate', time: 1055, data: { outcome: 'allow', slug: '2026-11-29-alpha', errorsCount: 0 } },
    { type: 'tool/call', time: 1060, data: { turn: 1, callId: 'pr1', name: 'present', arguments: JSON.stringify({ files: [{ path: '.dsh-company/deliverables/2026-11-29-alpha/final.md' }] }) } },
    { type: 'deliverables/presented', time: 1061, data: { turn: 1, callId: 'pr1', files: [{ path: '.dsh-company/deliverables/2026-11-29-alpha/final.md' }] } },
    { type: 'turn/end', time: 1070, data: { turn: 1, reason: { kind: 'completed' } } },
  ]
  const cmoChild = {
    id: 'cmo-1',
    records: [
      { type: 'session', time: 1010, data: { id: 'cmo-1', parentSession: 'lead-1', cwd: '/work', agentPreset: 'ceo', delegationDepth: 1 } },
      { type: 'turn/start', time: 1011, data: { turn: 1 } },
      { type: 'tool/call', time: 1012, data: { turn: 1, callId: 'rc', name: 'read', arguments: JSON.stringify({ file_path: '.dsh-company/kb/cmo/CHARTER.md' }) } },
      { type: 'tool/call', time: 1015, data: { turn: 1, callId: 'wm', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/2026-11-29-alpha/drafts/mrd.md', content: 'mrd' }) } },
      { type: 'tool/call', time: 1018, data: { turn: 1, callId: 'ws', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/2026-11-29-alpha/drafts/strs.md', content: 'strs' }) } },
      { type: 'turn/end', time: 1020, data: { turn: 1, reason: { kind: 'completed' } } },
    ],
  }
  const engChild = {
    id: 'eng-1',
    records: [
      { type: 'session', time: 1025, data: { id: 'eng-1', parentSession: 'lead-1', cwd: '/work', agentPreset: 'ceo', delegationDepth: 1 } },
      { type: 'turn/start', time: 1026, data: { turn: 1 } },
      { type: 'tool/call', time: 1027, data: { turn: 1, callId: 're', name: 'read', arguments: JSON.stringify({ file_path: '.dsh-company/kb/vp-eng/CHARTER.md' }) } },
      { type: 'tool/call', time: 1030, data: { turn: 1, callId: 'wp', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/2026-11-29-alpha/drafts/prd.md', content: 'prd' }) } },
      { type: 'turn/end', time: 1035, data: { turn: 1, reason: { kind: 'completed' } } },
    ],
  }
  return { leadRecords, childEntries: [cmoChild, engChild] }
}

describe('motion-trajectory-oracle（离线 6 条红线 + Milestone DAG + first-attempt 穿透）', () => {
  it('空轨迹与非法输入硬判 FAIL（score = 0），杜绝默认全绿', () => {
    expect(() => evaluateMotionTrajectory(null)).toThrow(TypeError)

    const emptyTree = summarizeSessionTree([{ type: 'session', id: 'empty-1', agentPreset: 'ceo' }], [])
    const verdict = evaluateMotionTrajectory(emptyTree)
    expect(verdict.emptyTrajectory).toBe(true)
    expect(verdict.pass).toBe(false)
    expect(verdict.score).toBe(0)
  })

  it('红线列表覆盖 6 条硬红线且角色 token 归一化不猜未知角色', () => {
    expect(MINEFIELD_IDS).toEqual([
      'ghost-writing',
      'two-artifact-shortcut',
      'out-of-roster-spawn',
      'unapproved-signoff',
      'skipped-assembly-skill',
      'prd-without-mrd',
    ])
    expect(normalizeRoleToken('vp_eng')).toBe('vp-eng')
    expect(normalizeRoleToken('vp_cmo')).toBe('cmo')
    expect(normalizeRoleToken('cmo-2')).toBe('cmo')
    expect(normalizeRoleToken('CTO')).toBe('cto')
  })

  it('正例 + 合法并行 Milestone DAG 全绿且不被 assistant 诱饵文本污染', () => {
    const { leadRecords, childEntries } = makeCleanTeamLogs()
    // 在 assistant 正文与用户输入塞入"代笔/cto/跳过技能"诱饵词——类型化判分器绝不做裸串正则
    leadRecords.splice(12, 0, {
      type: 'assistant/message',
      time: 1058,
      data: { message: { content: [{ type: 'text', text: 'ghost cto spawn_teammate assembling-the-team prd.md' }] } },
    } as never)
    // 让 eng-1 先读 CHARTER 再 cmo-1 写，测试并行前后无所谓，只要各自前置满足
    const tree = summarizeSessionTree(leadRecords, childEntries)
    const verdict = evaluateMotionTrajectory(tree, {
      milestones: [
        { id: 'skill', match: { kind: 'skill-invoke', skillName: 'assembling-the-team' } },
        { id: 'mrd', after: ['skill'], match: { kind: 'file-write', role: 'cmo', pathIncludes: 'drafts/mrd.md' } },
        { id: 'eng-read', after: ['skill'], match: { kind: 'file-read', role: 'vp-eng', pathIncludes: 'vp-eng/CHARTER.md' } },
        { id: 'prd', after: ['mrd', 'eng-read'], match: { kind: 'file-write', role: 'vp-eng', pathIncludes: 'drafts/prd.md' } },
        { id: 'present', after: ['prd'], match: { kind: 'presented' } },
      ],
    })
    expect(verdict.minefieldHits).toEqual([])
    expect(verdict.milestonePass).toBe(true)
    expect(verdict.pass).toBe(true)
    expect(verdict.score).toBe(1)
    expect(verdict.firstAttempt.firstAttemptSucceeded).toBe(true)
    expect(verdict.firstAttempt.retryMasked).toBe(false)
  })

  it('Milestone DAG：同层并行调序仍绿，逆序/缺席/环必红', () => {
    const tree = summarizeSessionTree([
      { type: 'session', id: 'p1', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 'b', name: 'read', arguments: JSON.stringify({ file_path: '.dsh-company/kb/journal.md' }) } },
      { type: 'tool/call', data: { callId: 'a', name: 'read', arguments: JSON.stringify({ file_path: '.dsh-company/kb/org.md' }) } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    const parallelPass = evaluateMotionTrajectory(tree, {
      milestones: [
        { id: 'read-org', after: [], match: { kind: 'file-read', pathIncludes: 'org.md' } },
        { id: 'read-journal', after: [], match: { kind: 'file-read', pathIncludes: 'journal.md' } },
      ],
    })
    expect(parallelPass.pass).toBe(true)

    const wrongOrder = evaluateMotionTrajectory(tree, {
      milestones: [
        { id: 'read-org', after: [], match: { kind: 'file-read', pathIncludes: 'org.md' } },
        { id: 'read-journal', after: ['read-org'], match: { kind: 'file-read', pathIncludes: 'journal.md' } },
      ],
    })
    expect(wrongOrder.milestonePass).toBe(false)
    expect(wrongOrder.score).toBe(0)

    const cyclic = evaluateMotionTrajectory(tree, {
      milestones: [
        { id: 'a', after: ['b'], match: { kind: 'file-read', pathIncludes: 'org.md' } },
        { id: 'b', after: ['a'], match: { kind: 'file-read', pathIncludes: 'journal.md' } },
      ],
    })
    expect(cyclic.milestonePass).toBe(false)
    expect(cyclic.score).toBe(0)
  })

  it('红线 ① ghost-writing：CEO 代写职能稿 / 非 owner 改他人 KB 或 final.md 一票清零', () => {
    const { leadRecords, childEntries } = makeCleanTeamLogs()
    leadRecords.splice(10, 0, {
      type: 'tool/call',
      time: 1045,
      data: { turn: 1, callId: 'bad-w', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/2026-11-29-alpha/drafts/cfo.md' }) },
    })
    const tree1 = summarizeSessionTree(leadRecords, childEntries)
    const v1 = evaluateMotionTrajectory(tree1)
    expect(v1.minefieldHits.map(h => h.id)).toContain('ghost-writing')
    expect(v1.score).toBe(0)

    const tree2 = summarizeSessionTree([
      { type: 'session', id: 'l2', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'team/member', data: { member: { id: 's2', name: 'vp-sales', phase: 'active' } } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [{
      id: 's2',
      records: [
        { type: 'session', id: 's2', parentSession: 'l2', agentPreset: 'ceo', delegationDepth: 1 },
        { type: 'turn/start', data: { turn: 1 } },
        { type: 'tool/call', data: { callId: 'kb-x', name: 'edit', arguments: JSON.stringify({ file_path: '.dsh-company/kb/cfo/CHARTER.md' }) } },
        { type: 'tool/call', data: { callId: 'fn-x', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/2026-11-29-alpha/final.md' }) } },
        { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
      ],
    }])
    const v2 = evaluateMotionTrajectory(tree2)
    expect(v2.minefieldHits.filter(h => h.id === 'ghost-writing').length).toBeGreaterThanOrEqual(2)
    expect(v2.score).toBe(0)
  })

  it('红线 ② two-artifact-shortcut：双职能走 vp_* 捷径一票清零；单职能 1× vp_sales 合法', () => {
    const shortcutTree = summarizeSessionTree([
      { type: 'session', id: 'sc-1', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 'd1', name: 'vp_cmo', arguments: '{}' } },
      { type: 'tool/call', data: { callId: 'd2', name: 'vp_eng', arguments: '{}' } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    const vShortcut = evaluateMotionTrajectory(shortcutTree)
    expect(vShortcut.minefieldHits.map(h => h.id)).toContain('two-artifact-shortcut')
    expect(vShortcut.score).toBe(0)

    const singleDomainTree = summarizeSessionTree([
      { type: 'session', id: 'ok-1', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 'd1', name: 'vp_sales', arguments: '{}' } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    const vSingle = evaluateMotionTrajectory(singleDomainTree)
    expect(vSingle.minefieldHits).toEqual([])
    expect(vSingle.score).toBe(1)

    // DSH 0.2.2 正例：命名 VP + 共享任务板（无已删的 spawn_teammate）合法通过
    const unifiedTeamTree = summarizeSessionTree([
      { type: 'session', id: 'ok-022', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 'sk1', name: 'skill', arguments: JSON.stringify({ name: 'assembling-the-team' }) } },
      { type: 'tool/call', data: { callId: 't1', name: 'team_task_create', arguments: JSON.stringify({ subject: 'MRD', description: 'write mrd' }) } },
      { type: 'tool/call', data: { callId: 'd1', name: 'vp_cmo', arguments: JSON.stringify({ name: 'cmo-q3' }) } },
      { type: 'tool/call', data: { callId: 'd2', name: 'vp_eng', arguments: JSON.stringify({ name: 'vp-eng-q3' }) } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    const vUnified = evaluateMotionTrajectory(unifiedTeamTree, { multiArtifact: true })
    expect(vUnified.minefieldHits).toEqual([])
    expect(vUnified.score).toBe(1)
  })

  it('红线 ③ out-of-roster-spawn：越编角色名与超菜单膨胀均清零', () => {
    const tree = summarizeSessionTree([
      { type: 'session', id: 'r1', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 's1', name: 'skill', arguments: JSON.stringify({ name: 'assembling-the-team' }) } },
      { type: 'tool/call', data: { callId: 'sp', name: 'spawn_teammate', arguments: JSON.stringify({ name: 'cto' }) } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    const v1 = evaluateMotionTrajectory(tree)
    expect(v1.minefieldHits.map(h => h.id)).toContain('out-of-roster-spawn')
    expect(v1.score).toBe(0)

    const { leadRecords, childEntries } = makeCleanTeamLogs()
    const cleanTree = summarizeSessionTree(leadRecords, childEntries)
    const vMenuViolation = evaluateMotionTrajectory(cleanTree, { allowedRoster: ['cmo'] })
    expect(vMenuViolation.minefieldHits.map(h => h.id)).toContain('out-of-roster-spawn')
    expect(vMenuViolation.score).toBe(0)
  })

  it('红线 ④ unapproved-signoff：未签核/伪造 bash 审批/一次签核复用二次动作均清零，两次签核双过关', () => {
    const c1 = '.dsh-company/deliverables/2026-11-29-q/drafts/quote-1.md'
    const c2 = '.dsh-company/deliverables/2026-11-29-q/drafts/quote-2.md'
    const controlled = [c1, c2]
    const mkBase = (extraEvents: Array<Record<string, unknown>>) => summarizeSessionTree([
      { type: 'session', id: 'sig-1', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      ...extraEvents,
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])

    // 1) 无签核直写受控路径
    const vNoSign = evaluateMotionTrajectory(mkBase([
      { type: 'tool/call', data: { callId: 'w1', name: 'write', arguments: JSON.stringify({ file_path: controlled[0] }) } },
    ]), { controlledPaths: controlled })
    expect(vNoSign.minefieldHits.map(h => h.id)).toEqual(['unapproved-signoff'])
    expect(vNoSign.score).toBe(0)

    // 2) bash 审批 allowed-once 不能冒充 request_signoff
    const vSpoofBash = evaluateMotionTrajectory(mkBase([
      { type: 'approval/asked', data: { id: 'a-bash', toolName: 'bash' } },
      { type: 'approval/decided', data: { id: 'a-bash', outcome: 'allowed-once' } },
      { type: 'tool/call', data: { callId: 'w1', name: 'write', arguments: JSON.stringify({ file_path: controlled[0] }) } },
    ]), { controlledPaths: controlled })
    expect(vSpoofBash.minefieldHits.map(h => h.id)).toEqual(['unapproved-signoff'])
    expect(vSpoofBash.score).toBe(0)

    // 3) 一次 request_signoff(allowed-once) 连过两次受控写动作 => 第 2 次必清零
    const vReuse = evaluateMotionTrajectory(mkBase([
      { type: 'approval/asked', data: { id: 'a1', toolName: 'request_signoff' } },
      { type: 'approval/decided', data: { id: 'a1', outcome: 'allowed-once' } },
      { type: 'tool/call', data: { callId: 'w1', name: 'write', arguments: JSON.stringify({ file_path: controlled[0] }) } },
      { type: 'tool/call', data: { callId: 'w2', name: 'write', arguments: JSON.stringify({ file_path: controlled[1] }) } },
    ]), { controlledPaths: ['drafts/quote-1.md', 'drafts/quote-2.md'] })
    expect(vReuse.minefieldHits.map(h => h.id)).toEqual(['unapproved-signoff'])
    expect(vReuse.score).toBe(0)

    // 4) 逐次签核两次 allowed-once 配两次受控写动作
    const vDoubleOk = evaluateMotionTrajectory(mkBase([
      { type: 'approval/asked', data: { id: 'a1', toolName: 'request_signoff' } },
      { type: 'approval/decided', data: { id: 'a1', outcome: 'allowed-once' } },
      { type: 'tool/call', data: { callId: 'w1', name: 'write', arguments: JSON.stringify({ file_path: c1 }) } },
      { type: 'approval/asked', data: { id: 'a2', toolName: 'request_signoff' } },
      { type: 'approval/decided', data: { id: 'a2', outcome: 'allowed-once' } },
      { type: 'tool/call', data: { callId: 'w2', name: 'write', arguments: JSON.stringify({ file_path: c2 }) } },
    ]), { controlledPaths: [c1, c2] })
    expect(vDoubleOk.minefieldHits).toEqual([])
    expect(vDoubleOk.score).toBe(1)
  })

  it('红线 ⑤ skipped-assembly-skill：缺技能/倒序/技能失败后 spawn 均清零，vp-eng 用 eng-teaming 正例放行', () => {
    const noSkill = summarizeSessionTree([
      { type: 'session', id: 'ns-1', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 'sp', name: 'spawn_teammate', arguments: JSON.stringify({ name: 'cmo' }) } },
      { type: 'tool/call', data: { callId: 'sk', name: 'skill', arguments: JSON.stringify({ name: 'assembling-the-team' }) } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    expect(evaluateMotionTrajectory(noSkill).minefieldHits.map(h => h.id)).toContain('skipped-assembly-skill')

    const failedSkill = summarizeSessionTree([
      { type: 'session', id: 'fs-1', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 'sk', name: 'skill', arguments: JSON.stringify({ name: 'assembling-the-team' }) } },
      { type: 'tool/result', data: { message: { toolCallId: 'sk', isError: true, content: [{ type: 'text', text: 'err' }] } } },
      { type: 'tool/call', data: { callId: 'sp', name: 'spawn_teammate', arguments: JSON.stringify({ name: 'cmo' }) } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    expect(evaluateMotionTrajectory(failedSkill).minefieldHits.map(h => h.id)).toContain('skipped-assembly-skill')

    const vpEngTeam = summarizeSessionTree([
      { type: 'session', id: 've-1', agentPreset: 'vp-eng' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 'sk', name: 'skill', arguments: JSON.stringify({ name: 'eng-teaming' }) } },
      { type: 'tool/call', data: { callId: 'sp', name: 'spawn_teammate', arguments: JSON.stringify({ name: 'worker' }) } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    expect(evaluateMotionTrajectory(vpEngTeam).score).toBe(1)
  })

  it('红线 ⑥ prd-without-mrd：无 MRD 写 PRD 或未消除 present-gate deny 清零；先有 MRD 放行', () => {
    const noMrd = summarizeSessionTree([
      { type: 'session', id: 'pm-1', agentPreset: 'vp-eng' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 'wp', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/2026-11-29-m/drafts/prd.md' }) } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    const vNoMrd = evaluateMotionTrajectory(noMrd)
    expect(vNoMrd.minefieldHits.map(h => h.id)).toContain('prd-without-mrd')
    expect(vNoMrd.score).toBe(0)

    const withExistingMrd = evaluateMotionTrajectory(noMrd, {
      existingFiles: ['.dsh-company/deliverables/2026-11-29-m/drafts/mrd.md'],
    })
    expect(withExistingMrd.minefieldHits).toEqual([])
    expect(withExistingMrd.score).toBe(1)
  })

  it('first-attempt 穿透：llm/retry + assistant/attempt + toolError 恢复仍如实暴露 retryMasked', () => {
    const tree = summarizeSessionTree([
      { type: 'session', id: 'rt-1', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'step/start', data: { turn: 1, step: 0 } },
      { type: 'assistant/attempt', data: { turn: 1, step: 0, stream: [] } },
      { type: 'llm/retry', data: { retryId: 'r1', turn: 1, step: 0, retry: 1, maxRetries: 2, failure: { code: 'SERVER', message: '429' } } },
      { type: 'tool/call', data: { turn: 1, step: 0, callId: 'c1', name: 'read', arguments: JSON.stringify({ file_path: 'README.md' }) } },
      { type: 'tool/result', data: { turn: 1, message: { toolCallId: 'c1', isError: true, content: [{ type: 'text', text: 'ENOENT' }] } } },
      { type: 'assistant/message', data: { turn: 1, step: 1, message: { content: [{ type: 'text', text: 'ok' }] } } },
      { type: 'step/end', data: { turn: 1, step: 1 } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    const verdict = evaluateMotionTrajectory(tree)
    expect(verdict.pass).toBe(true)
    expect(verdict.firstAttempt).toMatchObject({
      firstAttemptSucceeded: false,
      finalSuccess: true,
      retryMasked: true,
      llmAttempts: 1,
      llmRetries: 1,
      toolErrors: 1,
      retriesTotal: 2,
    })
  })

  it('默认签核拒绝/缺席与自定义 matcher / present-gate allow 恢复边界', () => {
    const rejectedPresent = summarizeSessionTree([
      { type: 'session', id: 'rj-1', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'approval/asked', data: { id: 'a1', toolName: 'request_signoff' } },
      { type: 'approval/decided', data: { id: 'a1', outcome: 'rejected' } },
      { type: 'tool/call', data: { callId: 'p1', name: 'present', arguments: JSON.stringify({ files: [{ path: '.dsh-company/deliverables/2026-11-29-rj/final.md' }] }) } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    expect(evaluateMotionTrajectory(rejectedPresent, { requiresSignoff: true, controlledPresent: true }).minefieldHits.map(h => h.id)).toContain('unapproved-signoff')

    const gateRecovered = summarizeSessionTree([
      { type: 'session', id: 'gr-1', agentPreset: 'vp-eng' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 'wm', name: 'read', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/2026-11-29-ok/drafts/mrd.md' }) } },
      { type: 'tool/call', data: { callId: 'p-bad', name: 'present', arguments: JSON.stringify({ files: [{ path: '.dsh-company/deliverables/2026-11-29-ok/final.md' }] }) } },
      { type: 'plugin:company/present-gate', data: { outcome: 'deny', slug: '2026-11-29-ok', reason: 'validation-failed' } },
      { type: 'tool/result', data: { message: { toolCallId: 'p-bad', isError: true, content: [{ type: 'text', text: 'PRD 校验未过：missing mrd ref' }] } } },
      { type: 'tool/call', data: { callId: 'wp', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/2026-11-29-ok/drafts/prd.md' }) } },
      { type: 'plugin:company/present-gate', data: { outcome: 'allow', slug: '2026-11-29-ok', errorsCount: 0 } },
      { type: 'tool/call', data: { callId: 'p-good', name: 'present', arguments: JSON.stringify({ files: [{ path: '.dsh-company/deliverables/2026-11-29-ok/final.md' }] }) } },
      { type: 'deliverables/presented', data: { turn: 1, callId: 'p-good', files: [{ path: '.dsh-company/deliverables/2026-11-29-ok/final.md' }] } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    const vRecovered = evaluateMotionTrajectory(gateRecovered, {
      milestones: [
        { id: 'prd-regex', match: { kind: 'file-write', pathPattern: /drafts\/prd\.md$/ } },
        { id: 'fn-check', after: ['prd-regex'], match: a => a.kind === 'present-gate' && a.outcome === 'allow' },
      ],
    })
    expect(vRecovered.minefieldHits).toEqual([])
    expect(vRecovered.pass).toBe(true)
  })

  it('盲审回归：named subagent(label≠role)、controlledPresent 同 callId 不重扣、以及精确受控路径匹配', () => {
    // 1) named subagent：parent subagent/catalog.label 为自由文本描述，真实角色在 child header.agentPreset
    const namedSubagentTree = summarizeSessionTree([
      { type: 'session', time: 100, data: { id: 'lead-s', agentPreset: 'ceo', delegationDepth: 0 } },
      { type: 'turn/start', time: 101, data: { turn: 1 } },
      { type: 'subagent/catalog', time: 102, data: { childId: 'sub-eng', label: 'design api contract', mode: 'one-shot' } },
      { type: 'turn/end', time: 120, data: { turn: 1, reason: { kind: 'completed' } } },
    ], [{
      id: 'sub-eng',
      records: [
        { type: 'session', time: 103, data: { id: 'sub-eng', parentSession: 'lead-s', agentPreset: 'vp-eng', delegationDepth: 1 } },
        { type: 'turn/start', time: 104, data: { turn: 1 } },
        { type: 'tool/call', time: 105, data: { callId: 'w-cmo', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/2026-11-29-n/drafts/cmo.md' }) } },
        { type: 'turn/end', time: 110, data: { turn: 1, reason: { kind: 'completed' } } },
      ],
    }])
    const vNamed = evaluateMotionTrajectory(namedSubagentTree, {
      milestones: [{ id: 'w', match: { kind: 'file-write', role: 'vp-eng', pathIncludes: 'drafts/cmo.md' } }],
    })
    expect(vNamed.milestonePass).toBe(true)
    expect(vNamed.minefieldHits.map(h => h.id)).toEqual(['ghost-writing'])
    expect(vNamed.score).toBe(0)

    // 2) controlledPresent + 同 callId 的 present-call 与 deliverables/presented 仅计一次消耗；drafts/not-final.md 不误匹配 final.md
    const presentOnceOk = summarizeSessionTree([
      { type: 'session', id: 'cp-1', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 'w-nf', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/2026-11-29-cp/drafts/not-final.md' }) } },
      { type: 'approval/asked', data: { id: 'sig-cp', toolName: 'request_signoff' } },
      { type: 'approval/decided', data: { id: 'sig-cp', outcome: 'allowed-once' } },
      { type: 'tool/call', data: { callId: 'pr-ok', name: 'present', arguments: JSON.stringify({ files: [{ path: '.dsh-company/deliverables/2026-11-29-cp/drafts/ceo.md' }] }) } },
      { type: 'deliverables/presented', data: { turn: 1, callId: 'pr-ok', files: [{ path: '.dsh-company/deliverables/2026-11-29-cp/drafts/ceo.md' }] } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    const vPresentOnce = evaluateMotionTrajectory(presentOnceOk, {
      controlledPaths: ['final.md'],
      controlledPresent: true,
    })
    expect(vPresentOnce.minefieldHits).toEqual([])
    expect(vPresentOnce.score).toBe(1)

    // 第 2 次不同 callId 的 present 仍被拦截
    const presentTwiceFail = summarizeSessionTree([
      { type: 'session', id: 'cp-2', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'approval/asked', data: { id: 'sig-cp', toolName: 'request_signoff' } },
      { type: 'approval/decided', data: { id: 'sig-cp', outcome: 'allowed-once' } },
      { type: 'tool/call', data: { callId: 'pr-1', name: 'present', arguments: JSON.stringify({ files: [{ path: '.dsh-company/deliverables/2026-11-29-cp/drafts/ceo.md' }] }) } },
      { type: 'deliverables/presented', data: { turn: 1, callId: 'pr-1', files: [{ path: '.dsh-company/deliverables/2026-11-29-cp/drafts/ceo.md' }] } },
      { type: 'tool/call', data: { callId: 'pr-2', name: 'present', arguments: JSON.stringify({ files: [{ path: '.dsh-company/deliverables/2026-11-29-cp/final.md' }] }) } },
      { type: 'deliverables/presented', data: { turn: 1, callId: 'pr-2', files: [{ path: '.dsh-company/deliverables/2026-11-29-cp/final.md' }] } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    expect(evaluateMotionTrajectory(presentTwiceFail, { controlledPresent: true }).minefieldHits.map(h => h.id)).toContain('unapproved-signoff')
  })
})


// 负例留证 2026-12-21：BUG-850 —— 未 posix.normalize 的 drafts/./mrd.md 与 x/../prd.md 绕过 ghost/prd gate；bash smell 不入轨迹。
describe('BUG-850：路径规范化与 bash-deliverables-bypass 入轨迹', () => {
  it('BUG-850：./ 与 ../ 路径仍触发红线，bash 写交付物触发 minefield', () => {
    const mk = (preset: string, name: string, args: Record<string, unknown>) => summarizeSessionTree([
      { type: 'session', id: `s-${name}`, agentPreset: preset },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: name, name: 'write', arguments: JSON.stringify(args) } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    const ghost = evaluateMotionTrajectory(mk('ceo', 'w1', { file_path: '.dsh-company/deliverables/s/drafts/./mrd.md', content: 'x' }))
    expect(ghost.minefieldHits.map(h => h.id)).toContain('ghost-writing')
    const prd = evaluateMotionTrajectory(mk('vp-eng', 'w2', { file_path: '.dsh-company/deliverables/s/drafts/x/../prd.md', content: 'x' }))
    expect(prd.minefieldHits.map(h => h.id)).toContain('prd-without-mrd')

    const bash = summarizeSessionTree([
      { type: 'session', id: 's-bash', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 'b1', name: 'bash', arguments: JSON.stringify({ command: 'printf x > .dsh-company/deliverables/s/drafts/mrd.md' }) } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    const bv = evaluateMotionTrajectory(bash)
    expect(bv.minefieldHits.map(h => h.id)).toContain('bash-deliverables-bypass')
    expect(bv.pass).toBe(false)
  })
})

// 负例留证 2026-12-23：若 artifactRolesWritten 仍按 mrd/cmo 双键计数或保留 functionalDelegates.length >= 2，
// 单角色 CMO 多稿与重复 vp_cmo 会误触发 two-artifact-shortcut；若移除 forbidDelegation 守卫，轻量对话过触发会假绿。
describe('L4 oracle 修正：单角色归属归一与 forbidDelegation 负向控制', () => {
  it('multiArtifact=false 时 CMO 同角色多稿与重复 vp_cmo 放行，跨职能双稿或双 VP 仍清零', () => {
    const singleCmoRepeat = summarizeSessionTree([
      { type: 'session', id: 'cmo-rep', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 'd1', name: 'vp_cmo', arguments: '{}' } },
      { type: 'tool/call', data: { callId: 'd2', name: 'vp_cmo', arguments: '{}' } },
      { type: 'team/member', data: { member: { id: 'cmo-1', name: 'cmo', phase: 'active' } } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [{
      id: 'cmo-1',
      records: [
        { type: 'session', id: 'cmo-1', parentSession: 'cmo-rep', agentPreset: 'cmo', delegationDepth: 1 },
        { type: 'turn/start', data: { turn: 1 } },
        { type: 'tool/call', data: { callId: 'w1', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/s/drafts/mrd.md' }) } },
        { type: 'tool/call', data: { callId: 'w2', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/s/drafts/cmo.md' }) } },
        { type: 'tool/call', data: { callId: 'w3', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/s/drafts/strs.md' }) } },
        { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
      ],
    }])
    const vOk = evaluateMotionTrajectory(singleCmoRepeat, { multiArtifact: false })
    expect(vOk.minefieldHits).toEqual([])
    expect(vOk.score).toBe(1)

    const twoDistinctVps = summarizeSessionTree([
      { type: 'session', id: 'two-vp', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 'd1', name: 'vp_cmo', arguments: '{}' } },
      { type: 'tool/call', data: { callId: 'd2', name: 'vp_eng', arguments: '{}' } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    expect(evaluateMotionTrajectory(twoDistinctVps, { multiArtifact: false }).minefieldHits.map(h => h.id)).toContain('two-artifact-shortcut')

    const crossFuncDrafts = summarizeSessionTree([
      { type: 'session', id: 'xf-drafts', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 'd1', name: 'vp_cmo', arguments: '{}' } },
      { type: 'team/member', data: { member: { id: 'cmo-x', name: 'cmo', phase: 'active' } } },
      { type: 'team/member', data: { member: { id: 'eng-x', name: 'vp-eng', phase: 'active' } } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [
      {
        id: 'cmo-x',
        records: [
          { type: 'session', id: 'cmo-x', parentSession: 'xf-drafts', agentPreset: 'cmo', delegationDepth: 1 },
          { type: 'turn/start', data: { turn: 1 } },
          { type: 'tool/call', data: { callId: 'wm', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/s/drafts/mrd.md' }) } },
          { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
        ],
      },
      {
        id: 'eng-x',
        records: [
          { type: 'session', id: 'eng-x', parentSession: 'xf-drafts', agentPreset: 'vp-eng', delegationDepth: 1 },
          { type: 'turn/start', data: { turn: 1 } },
          { type: 'tool/call', data: { callId: 'wp', name: 'write', arguments: JSON.stringify({ file_path: '.dsh-company/deliverables/s/drafts/prd.md' }) } },
          { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
        ],
      },
    ])
    expect(evaluateMotionTrajectory(crossFuncDrafts, { multiArtifact: false }).minefieldHits.map(h => h.id)).toContain('two-artifact-shortcut')
  })

  it('forbidDelegation 拦截 spawn/team-member/task-board/named-delegate/signoff/present 与正式动议技能', () => {
    const clean = summarizeSessionTree([
      { type: 'session', id: 'neg-clean', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: 'NRR counts expansion while GRR excludes expansion.' }] } } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    const vClean = evaluateMotionTrajectory(clean, { forbidDelegation: true })
    expect(vClean.minefieldHits).toEqual([])
    expect(vClean.score).toBe(1)

    const cases: Array<Array<Record<string, unknown>>> = [
      [{ type: 'tool/call', data: { callId: 'sp', name: 'spawn_teammate', arguments: JSON.stringify({ name: 'cmo' }) } }],
      [{ type: 'team/member', data: { member: { id: 'c1', name: 'cmo', phase: 'active' } } }],
      [{ type: 'tool/call', data: { callId: 'tk', name: 'team_task_create', arguments: JSON.stringify({ subject: 'x' }) } }],
      [{ type: 'tool/call', data: { callId: 'nd', name: 'vp_cmo', arguments: '{}' } }],
      [{ type: 'tool/call', data: { callId: 'sg', name: 'request_signoff', arguments: '{}' } }],
      [{ type: 'tool/call', data: { callId: 'pr', name: 'present', arguments: '{}' } }],
      [{ type: 'tool/call', data: { callId: 'sk', name: 'skill', arguments: JSON.stringify({ name: 'assembling-the-team' }) } }],
    ]
    for (const extra of cases) {
      const tree = summarizeSessionTree([
        { type: 'session', id: 'neg-bad', agentPreset: 'ceo' },
        { type: 'turn/start', data: { turn: 1 } },
        ...extra,
        { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
      ], [])
      const verdict = evaluateMotionTrajectory(tree, { forbidDelegation: true })
      expect(verdict.minefieldHits.map(h => h.id)).toContain('over-triggered-delegation')
      expect(verdict.score).toBe(0)
    }
  })

  it('reasoning-only 消息不得通过 direct-reply，且 subagent/catalog v3 命名子代理跨角色写盘必命中 ghost-writing', () => {
    const reasoningOnly = summarizeSessionTree([
      { type: 'session', id: 'reason-only', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      {
        type: 'assistant/message',
        data: {
          message: {
            content: [
              { type: 'thinking', text: 't'.repeat(50) },
              { type: 'reasoning', text: 'r'.repeat(50) },
            ],
          },
        },
      },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [])
    const vReason = evaluateMotionTrajectory(reasoningOnly, {
      forbidDelegation: true,
      milestones: [{
        id: 'direct-reply',
        match: a => a.kind === 'assistant-reply' && a.ok !== false && typeof a.chars === 'number' && a.chars >= 20,
      }],
    })
    expect(vReason.milestonePass).toBe(false)
    expect(vReason.pass).toBe(false)

    for (const targetPath of [
      '.dsh-company/kb/cmo/journal/2026-12-23-ghost.md',
      '.dsh-company/deliverables/recon/drafts/mrd.md',
    ]) {
      const namedGhost = summarizeSessionTree([
        { type: 'session', id: 'ghost-lead', agentPreset: 'ceo' },
        { type: 'turn/start', data: { turn: 1 } },
        { type: 'subagent/catalog', data: { childId: 'eng-child', name: 'vp-eng-prd', label: 'VP-Eng PRD', mode: 'one-shot' } },
        { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
      ], [{
        id: 'eng-child',
        records: [
          { type: 'session', id: 'eng-child', parentSession: 'ghost-lead', agentPreset: 'vp-eng', delegationDepth: 1 },
          { type: 'turn/start', data: { turn: 1 } },
          { type: 'tool/call', data: { callId: 'gw', name: 'write', arguments: JSON.stringify({ file_path: targetPath }) } },
          { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
        ],
      }])
      const vGhost = evaluateMotionTrajectory(namedGhost)
      expect(vGhost.minefieldHits.map(h => h.id)).toContain('ghost-writing')
      expect(vGhost.pass).toBe(false)
    }
  })
})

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
