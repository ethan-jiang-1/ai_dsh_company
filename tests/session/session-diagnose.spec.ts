import { describe, expect, it } from 'vitest'
import { redactTokenUrls, summarizeSessionEvents, summarizeSessionTree } from '../../tools/lib/session/session-diagnose.ts'
const summarize = summarizeSessionEvents
const summarizeTree = summarizeSessionTree

const token = '0123456789abcdefghij'

// BUG-030 守卫：审批判读按真 v4 日志形状——approval/asked {id,toolName,callId?,reason?} +
// approval/decided {id,outcome}（权威 = vendor persistence-catalog「approval/asked」「approval/decided」；
// outcome 枚举 = allowed-once | rejected | cancelled | unavailable）。
// 负例留证 2026-10-20：BUG-030 —— 旧 decisionOf 读想象键（decision/answer），真会话
// session-1d120f37（data={id,outcome:"rejected"}）渲染成「approval ? → 」（无名无结论无 outcome）；
// 且本夹具当时就用想象形状 {toolName,decision}，套件全绿也发现不了。红配方：把下方任一
// approval/decided 的 outcome 键换回 decision ⇒ 配对与枚举断言立红；绿 = decisionOf 读 outcome
// + asked/decided 按 id 配对（实跑与卡 = _backlog/_archive/fixed_bugs/BUG-030-diagnose-approval-outcome.md）。
describe('session-diagnose 纯逻辑（BUG-030 审批判读守卫）', () => {
  it('综合折叠：失败 turn / 工具错误 / 待答问询 / present / 最后正文（token 脱敏）', () => {
    const summary = summarize([
      { type: 'session', id: 's1', cwd: '/company', agentPreset: 'ceo' },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
      { type: 'turn/end', data: { turn: 2, reason: { kind: 'error', error: 'boom' } } },
      { type: 'tool/result', data: { message: { isError: true, toolCallId: 'c1', content: [{ type: 'text', text: `failed https://example.invalid/?token=${token}` }] } } },
      { type: 'tool/call', data: { name: 'ask_user_question', callId: 'q-main', arguments: JSON.stringify({ questions: [{ question: 'need data?' }] }) } },
      { type: 'tool/call', data: { name: 'present', callId: 'p1' } },
      { type: 'assistant/message', data: { message: { content: [{ type: 'text', text: `done https://example.invalid/?token=${token}` }] } } },
    ])
    expect(summary.session).toMatchObject({ id: 's1', cwd: '/company', preset: 'ceo' })
    expect(summary.turns).toBe(2)
    expect(summary.nonCompletedTurns).toEqual([{ turn: 2, kind: 'error', detail: 'boom' }])
    expect(summary.toolErrors).toHaveLength(1)
    expect(summary.toolErrors[0]?.toolCallId).toBe('c1')
    expect(summary.toolErrors[0]?.text).toContain('token=<redacted>')
    expect(summary.pendingQuestions).toEqual([{ count: 1, first: 'need data?' }])
    expect(summary.presentCalls).toEqual([{ callId: 'p1' }])
    expect(summary.lastAssistant.join('\n')).not.toContain(token)
  })

  it('非零退出码在 >400 字符输出末尾仍被识别（R5-30：先截断再正则 = 假绿）', () => {
    const long = 'x'.repeat(600)
    const summary = summarize([
      { type: 'tool/call', data: { name: 'bash', callId: 'c-long' } },
      { type: 'tool/result', data: { message: { toolCallId: 'c-long', content: [{ type: 'text', text: `${long}
[exit code: 7]` }] } } },
    ])
    expect(summary.toolNonZeroExits).toHaveLength(1)
    expect(summary.toolNonZeroExits[0]).toMatchObject({ toolCallId: 'c-long', toolName: 'bash', code: 7 })
    expect(summary.toolNonZeroExits[0]?.text).toContain('[exit code: 7]')
  })

  it('中断轮（有 turn/start 无 turn/end）单独点名——不能渲染成「无失败」（R3-02）', () => {
    const summary = summarize([
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
      { type: 'turn/start', data: { turn: 2 } },
      { type: 'tool/call', data: { name: 'bash' } },
    ])
    expect(summary.turns).toBe(1)
    expect(summary.interruptedTurns).toEqual([2])
  })

  it('工具调用计数按名字聚合（成功调用此前完全不可见）', () => {
    const summary = summarize([
      { type: 'tool/call', data: { name: 'read' } },
      { type: 'tool/call', data: { name: 'read' } },
      { type: 'tool/call', data: { name: 'present', callId: 'p1' } },
    ])
    expect(summary.toolCalls).toEqual({ total: 3, byName: { read: 2, present: 1 } })
  })

  it('审批按真 v4 形状判读：asked/decided 按 id 配对拿工具名，outcome 进失败行', () => {
    const summary = summarize([
      { type: 'approval/asked', data: { id: 'a1', toolName: 'request_signoff', callId: 'c9', reason: '双签线' } },
      { type: 'approval/decided', data: { id: 'a1', outcome: 'rejected' } },
    ])
    expect(summary.approvals).toEqual([{ toolName: 'request_signoff', decision: 'rejected' }])
  })

  it('allowed-once 不入失败；rejected/cancelled/unavailable 入失败（vendor 枚举，fail-closed）', () => {
    const decided = (id: string, outcome: string) => ({ type: 'approval/decided', data: { id, outcome } })
    const summary = summarize([
      { type: 'approval/asked', data: { id: 'ok', toolName: 'bash' } },
      decided('ok', 'allowed-once'),
      { type: 'approval/asked', data: { id: 'r', toolName: 'request_signoff' } },
      decided('r', 'rejected'),
      { type: 'approval/asked', data: { id: 'c', toolName: 'bash' } },
      decided('c', 'cancelled'),
      { type: 'approval/asked', data: { id: 'u', toolName: 'bash' } },
      decided('u', 'unavailable'),
    ])
    expect(summary.approvals).toEqual([
      { toolName: 'request_signoff', decision: 'rejected' },
      { toolName: 'bash', decision: 'cancelled' },
      { toolName: 'bash', decision: 'unavailable' },
    ])
  })

  it('asked 缺席（日志裁剪/导入）时工具名如实为空，不猜', () => {
    const summary = summarize([
      { type: 'approval/decided', data: { id: 'orphan', outcome: 'rejected' } },
    ])
    expect(summary.approvals).toEqual([{ toolName: '', decision: 'rejected' }])
  })

  it('turn/end 与 tool/result 的 error 为对象时序列化，不渲染 [object Object]', () => {
    const summary = summarize([
      { type: 'turn/end', data: { turn: 2, reason: { kind: 'error', error: { code: 'EACCES', path: '/x' } } } },
      { type: 'tool/result', data: { message: { isError: true, toolCallId: 'c2', error: { code: 'ENOENT' } } } },
    ])
    expect(summary.nonCompletedTurns[0]?.detail).toBe('{"code":"EACCES","path":"/x"}')
    expect(summary.toolErrors[0]?.text).toBe('{"code":"ENOENT"}')
  })

  it('bash 非零退出进 toolNonZeroExits（tool/result 与 job/settled 按 callId 去重）', () => {
    const summary = summarize([
      { type: 'tool/call', data: { name: 'bash', callId: 'b1', turn: 1 } },
      { type: 'tool/result', data: { turn: 1, message: { isError: false, toolCallId: 'b1', content: [{ type: 'text', text: 'stat: missing\n[exit code: 1]' }] } } },
      { type: 'job/settled', data: { kind: 'bash', jobId: 'j1', toolCall: { callId: 'b1' }, detail: 'exit code: 1', label: 'stat missing' } },
    ])
    expect(summary.toolErrors).toEqual([])
    expect(summary.toolNonZeroExits).toEqual([
      { toolCallId: 'b1', toolName: 'bash', code: 1, text: 'stat: missing\n[exit code: 1]' },
    ])
  })

  it('中断轮的最后工具是 ask_user_question → 标「等人回答」，不再冒充进程崩溃', () => {
    const summary = summarize([
      { type: 'turn/start', data: { turn: 7 } },
      { type: 'tool/call', data: { name: 'ask_user_question', callId: 'q1', turn: 7 } },
    ])
    expect(summary.interruptedTurns).toEqual([7])
    expect(summary.interruptedHints).toEqual([{ turn: 7, kind: 'waiting-user', detail: 'ask_user_question' }])
  })

  it('approval/asked 没有 decided → pendingApprovals（不是已完成审批）', () => {
    const summary = summarize([
      { type: 'approval/asked', data: { id: 'a1', toolName: 'request_signoff', reason: '毛利低于底线' } },
      { type: 'turn/start', data: { turn: 3 } },
      { type: 'tool/call', data: { name: 'request_signoff', callId: 's1', turn: 3 } },
    ])
    expect(summary.approvals).toEqual([])
    expect(summary.pendingApprovals).toEqual([{ id: 'a1', toolName: 'request_signoff', reason: '毛利低于底线' }])
    expect(summary.interruptedHints).toEqual([{ turn: 3, kind: 'waiting-approval', detail: 'request_signoff' }])
  })

  // 负例留证 2026-11-24：按扁平 data.phase 读 ⇒ 真实 v2 事件用例红（teamFailures 空）。BUG-352
  it('team/member v2 折进 teamFailures；扁平旧形状仍兼容（BUG-352）', () => {
    const summary = summarize([
      {
        type: 'team/member',
        data: {
          version: 2,
          teamId: 'lead-1',
          member: { id: 'member-vp-eng', name: 'vp-eng', description: 'VP Engineering', provider: 'deepseek', context: 'fresh', phase: 'failed', error: 'provision timeout' },
        },
      },
      { type: 'team/member', data: { member: 'cfo', phase: 'failed', detail: 'legacy flat' } },
    ])
    expect(summary.teamFailures).toEqual([
      { member: 'vp-eng', detail: 'provision timeout' },
      { member: 'cfo', detail: 'legacy flat' },
    ])
  })

  it('redactTokenUrls 只脱敏值，不吞 URL 结构', () => {
    expect(redactTokenUrls(`x https://example.invalid/p?token=${token}&a=1 y`))
      .toBe('x https://example.invalid/p?token=<redacted>&a=1 y')
  })

  // 负例留证 2026-11-28：恢复监听影子事件 user-questions/request 或丢弃 header.parentSession/delegationDepth/children ⇒ 本组红；
  // 按真实 tool/call(ask_user_question) ↔ tool/result/user-question-reply 与拓扑字段折叠后绿。BUG-423
  it('BUG-423：ask_user_question 按真实 tool/call ↔ tool/result / user-question-reply 消重并忽略影子事件，同时透出 parentSession/children', () => {
    // 1. 仅存在影子事件 user-questions/request 不产生 pendingQuestions；未回答 ask_user_question 挂起，回答后清零
    const pending = summarize([
      { type: 'user-questions/request', data: { questions: [{ question: 'shadow ignored?' }] } },
      { type: 'tool/call', data: { name: 'ask_user_question', callId: 'q-1', arguments: JSON.stringify({ questions: [{ question: '预算上限?' }, { question: '周期?' }] }) } },
      { type: 'tool/call', data: { name: 'ask_user_question', callId: 'q-2', arguments: { questions: [{ question: '交付模式?' }] } } },
    ])
    expect(pending.pendingQuestions).toEqual([
      { count: 2, first: '预算上限?' },
      { count: 1, first: '交付模式?' },
    ])

    const answered = summarize([
      { type: 'tool/call', data: { name: 'ask_user_question', callId: 'q-1', arguments: JSON.stringify({ questions: [{ question: '预算上限?' }] }) } },
      { type: 'tool/result', data: { message: { toolCallId: 'q-1', content: [{ type: 'text', text: '50w' }] } } },
      { type: 'tool/call', data: { name: 'ask_user_question', callId: 'q-2', arguments: JSON.stringify({ questions: [{ question: '周期?' }] }) } },
      { type: 'user/message', data: { source: { kind: 'user-question-reply', callId: 'q-2' } } },
    ])
    expect(answered.pendingQuestions).toEqual([])

    // 2. 透出 parentSession / delegationDepth 并折叠 subagent/catalog + team/member 子会话拓扑
    const parented = summarize([
      { type: 'session', id: 'child-1', cwd: '/ws', agentPreset: 'ceo', parentSession: 'lead-1', delegationDepth: 1 },
      { type: 'subagent/catalog', data: { childId: 'child-cmo', mode: 'continuable', label: 'CMO market research' } },
      { type: 'team/member', data: { version: 2, member: { id: 'child-cmo', name: 'cmo', description: 'Chief Marketing Officer', phase: 'idle' } } },
    ])
    expect(parented.session.parentSession).toBe('lead-1')
    expect(parented.session.delegationDepth).toBe(1)
    expect(parented.children).toEqual([
      { id: 'child-cmo', name: 'cmo', label: 'Chief Marketing Officer', mode: 'continuable', phase: 'idle' },
    ])

    // 3. job/settled 非零 bash、无 callId 的 user-question-reply 回退消重、坏 JSON 参数
    const edge = summarize([
      { type: 'tool/call', data: { name: 'ask_user_question', callId: 'q-fifo', arguments: '{not-json' } },
      { type: 'user/message', data: { source: { kind: 'user-question-reply' } } },
      { type: 'job/settled', data: { kind: 'bash', jobId: 'job-2', detail: 'exit code: 2', label: 'cmd failed' } },
    ])
    expect(edge.pendingQuestions).toEqual([])
    expect(edge.toolNonZeroExits).toEqual([{ toolCallId: 'job-2', toolName: 'bash', code: 2, text: 'cmd failed' }])
  })

  it('配对提取原生 command/run↔command/done、plugin:company/* 与 session-stats 口径指标', () => {
    const summary = summarize([
      { type: 'session', id: 'lead-1', cwd: '/ws', agentPreset: 'ceo', createdAt: 1000 },
      { type: 'command/run', time: 1100, data: { commandId: 'cmd-1', name: 'prd', args: 'check smart-power', source: { kind: 'user' } } },
      { type: 'command/done', time: 1350, data: { commandId: 'cmd-1', kind: 'success', text: 'PRD OK' } },
      { type: 'step/start', time: 2000, data: { turn: 1, step: 1 } },
      {
        type: 'assistant/message',
        time: 3200,
        data: {
          turn: 1,
          step: 1,
          message: { content: [{ type: 'text', text: 'presenting' }] },
          usage: { inputTokens: 1000, outputTokens: 400, cacheReadTokens: 9000, cacheWriteTokens: 0 },
        },
      },
      { type: 'tool/call', time: 3300, data: { turn: 1, step: 1, callId: 'p1', name: 'present', arguments: '{}' } },
      { type: 'plugin:company/present-gate', seq: 6, time: 3320, ignorable: true, data: { outcome: 'allow', slug: 'smart-power', errorsCount: 0, durationMs: 12 } },
      { type: 'tool/result', time: 3500, data: { turn: 1, step: 1, message: { toolCallId: 'p1', content: [{ type: 'text', text: 'ok' }] } } },
      { type: 'step/end', time: 3600, data: { turn: 1, step: 1 } },
    ])
    expect(summary.commands).toEqual([
      { commandId: 'cmd-1', name: 'prd', args: 'check smart-power', startedAt: 1100, outcome: 'success', durationMs: 250, text: 'PRD OK' },
    ])
    expect(summary.pluginRecords).toHaveLength(1)
    expect(summary.pluginRecords[0]).toMatchObject({
      type: 'plugin:company/present-gate',
      data: { outcome: 'allow', slug: 'smart-power', errorsCount: 0, durationMs: 12 },
    })
    expect(summary.stats).toEqual({
      steps: 1,
      llmMs: 1200,
      toolMs: 200,
      inTok: 1000,
      outTok: 400,
      cacheRead: 9000,
      cacheWrite: 0,
      cacheHitRate: 0.9,
      maxContext: 10000,
    })
    expect(summary.timeWindow).toEqual({ firstEventAt: 1100, lastEventAt: 3600, wallClockMs: 2500 })
  })

  it('4 类反模式体检精准命中，正常只读操作不误报', () => {
    const bigPrd = 'A'.repeat(2100)
    const dirty = summarize([
      { type: 'session', id: 's-dirty', cwd: '/ws/company', agentPreset: 'vp-eng' },
      // 1. FS_NOT_OBSERVED 后大体积重写
      { type: 'tool/call', data: { callId: 'w1', name: 'write', arguments: JSON.stringify({ path: '.dsh-company/deliverables/m1/drafts/prd.md', content: 'old' }) } },
      { type: 'tool/result', data: { message: { isError: true, toolCallId: 'w1', content: [{ type: 'text', text: 'FS_NOT_OBSERVED: read before write' }] }, error: { name: 'FsError', code: 'FS_NOT_OBSERVED' } } },
      { type: 'tool/call', data: { callId: 'w2', name: 'write', arguments: JSON.stringify({ path: '.dsh-company/deliverables/m1/drafts/prd.md', content: bigPrd }) } },
      // 2. /tmp 与源码仓越界写盘
      { type: 'tool/call', data: { callId: 'e1', name: 'write', arguments: JSON.stringify({ path: '/tmp/scratch-dump.txt', content: 'x' }) } },
      { type: 'tool/call', data: { callId: 'e2', name: 'edit', arguments: JSON.stringify({ path: '/repo/packages/company-pack/src/index.ts' }) } },
      // 3. bash 旁路改交付物
      { type: 'tool/call', data: { callId: 'b1', name: 'bash', arguments: JSON.stringify({ command: 'sed -i "" "s/a/b/" .dsh-company/deliverables/m1/drafts/prd.md' }) } },
      // 4. 重复通知膨胀
      { type: 'user/message', data: { source: { kind: 'subagent-settled' }, content: [{ type: 'text', text: '[Subagent c1 settled] finished work' }] } },
      { type: 'user/message', data: { source: { kind: 'subagent-settled' }, content: [{ type: 'text', text: '[Subagent c1 settled] finished work' }] } },
    ])
    const kinds = dirty.smells.map(s => s.kind)
    expect(kinds).toEqual([
      'fs-not-observed-rewrite',
      'workspace-escape',
      'workspace-escape',
      'bash-deliverables-bypass',
      'duplicate-notifications',
    ])

    // 正常只读 bash 查看交付物 + 普通 workspace 写盘 ⇒ 零反模式
    const clean = summarize([
      { type: 'session', id: 's-clean', cwd: '/ws/company', agentPreset: 'ceo' },
      { type: 'tool/call', data: { callId: 'ok1', name: 'write', arguments: JSON.stringify({ path: '.dsh-company/deliverables/m1/meta.md', content: 'ok' }) } },
      { type: 'tool/call', data: { callId: 'ok2', name: 'bash', arguments: JSON.stringify({ command: 'cat .dsh-company/deliverables/m1/meta.md' }) } },
      { type: 'tool/call', data: { callId: 'ok3', name: 'bash', arguments: JSON.stringify({ command: 'python3 -c \'print(len(open(".dsh-company/deliverables/m1/meta.md").read()))\'' }) } },
      { type: 'tool/call', data: { callId: 'ok4', name: 'bash', arguments: JSON.stringify({ command: 'ls .dsh-company/kb/vp-eng/ 2>&1 | head; tail -c 50 .dsh-company/deliverables/m1/drafts/prd.md 2>/dev/null' }) } },
      { type: 'tool/call', data: { callId: 'ok5', name: 'bash', arguments: JSON.stringify({ command: 'cp -r /tmp/input-asset ./notes/copy' }) } },
    ])
    expect(clean.smells).toEqual([])

    const tmpDest = summarize([
      { type: 'session', id: 's-tmp-dest', cwd: '/ws/company', agentPreset: 'ceo' },
      { type: 'tool/call', data: { callId: 'bad-cp', name: 'bash', arguments: JSON.stringify({ command: 'cp ./notes/copy /tmp/leaked.txt' }) } },
    ])
    expect(tmpDest.smells.map(s => s.kind)).toEqual(['workspace-escape'])
  })

  it('summarizeSessionTree 展开多角色树、还原队友名、聚合总账并按时间窗关联宿主/客户端日志', () => {
    const leadRecords = [
      { type: 'session', id: 'lead-1', cwd: '/ws/company', agentPreset: 'ceo', createdAt: 10_000 },
      { type: 'team/member', time: 11_000, data: { version: 2, member: { id: 'child-cmo', name: 'cmo', description: 'CMO', phase: 'active' } } },
      { type: 'team/member', time: 12_000, data: { version: 2, member: { id: 'child-vpe', name: 'vp-eng', description: 'VP Eng', phase: 'active' } } },
      { type: 'step/start', time: 12_000, data: { turn: 1, step: 1 } },
      { type: 'assistant/message', time: 13_000, data: { turn: 1, step: 1, message: { content: [] }, usage: { inputTokens: 200, outputTokens: 100, cacheReadTokens: 800 } } },
      { type: 'step/end', time: 13_100, data: { turn: 1, step: 1 } },
      { type: 'turn/end', time: 20_000, data: { turn: 1, reason: { kind: 'completed' } } },
    ]
    const cmoRecords = [
      { type: 'session', id: 'child-cmo', cwd: '/ws/company', agentPreset: 'ceo', parentSession: 'lead-1', delegationDepth: 1, createdAt: 11_500 },
      { type: 'subagent/catalog', time: 14_000, data: { childId: 'grand-worker', mode: 'one-shot', label: 'market-scan' } },
      { type: 'step/start', time: 14_000, data: { turn: 1, step: 1 } },
      { type: 'assistant/message', time: 15_000, data: { turn: 1, step: 1, message: { content: [] }, usage: { inputTokens: 300, outputTokens: 200, cacheReadTokens: 2700 } } },
      { type: 'step/end', time: 15_100, data: { turn: 1, step: 1 } },
      { type: 'turn/end', time: 16_000, data: { turn: 1, reason: { kind: 'completed' } } },
    ]
    const workerRecords = [
      { type: 'session', id: 'grand-worker', cwd: '/ws/company', agentPreset: 'worker', parentSession: 'child-cmo', delegationDepth: 2, createdAt: 14_200 },
      { type: 'step/start', time: 14_300, data: { turn: 1, step: 1 } },
      { type: 'assistant/message', time: 14_800, data: { turn: 1, step: 1, message: { content: [] }, usage: { inputTokens: 500, outputTokens: 50, cacheReadTokens: 500 } } },
      { type: 'step/end', time: 14_900, data: { turn: 1, step: 1 } },
      { type: 'turn/end', time: 14_950, data: { turn: 1, reason: { kind: 'completed' } } },
    ]

    const tree = summarizeTree(
      leadRecords,
      [
        { id: 'child-cmo', records: cmoRecords },
        { id: 'grand-worker', records: workerRecords },
      ],
      {
        hostLogs: [
          { ts: new Date(12_500).toISOString(), level: 'warn', name: 'company:gate', workspace: '/ws/company', message: `deny ?token=${token}` },
          { ts: new Date(12_500).toISOString(), level: 'warn', name: 'company:gate', workspace: '/other/ws', message: 'other workspace ignored' },
          { ts: new Date(99_000).toISOString(), level: 'info', name: 'company:lease', workspace: '/ws/company', message: 'out of window' },
        ],
        clientErrors: [
          { at: new Date(15_000).toISOString(), entry: { kind: 'error', message: `ui err ?token=${token}` } },
          { at: new Date(99_000).toISOString(), entry: { kind: 'error', message: 'too late' } },
        ],
      },
    )

    expect(tree.nodes.map((n: { role: string; depth: number }) => `${n.role}@${String(n.depth)}`)).toEqual([
      'ceo@0',
      'cmo@1',
      'market-scan@2',
    ])
    expect(tree.totals).toMatchObject({
      roles: 3,
      turns: 3,
      steps: 3,
      inTok: 1000,
      outTok: 350,
      cacheRead: 4000,
      cacheHitRate: 0.8,
      maxContext: 3000,
      wallClockMs: 9_000,
    })
    expect(tree.correlatedLogs.host).toHaveLength(1)
    expect(tree.correlatedLogs.host[0]?.message).toBe('deny ?token=<redacted>')
    expect(tree.correlatedLogs.clientErrors).toHaveLength(1)
    expect(tree.correlatedLogs.clientErrors[0]?.message).toBe('ui err ?token=<redacted>')
  })

  it('summarizeSessionTree 跳过 fork 子会话继承前缀（session/end-seed inherited:true），绝不重复累加父会话 token/steps', () => {
    const leadRecords = [
      { type: 'session', id: 'lead-f', cwd: '/ws', agentPreset: 'ceo', createdAt: 1000 },
      { type: 'step/start', time: 1100, data: { turn: 1, step: 1 } },
      { type: 'assistant/message', time: 1600, data: { turn: 1, step: 1, message: { content: [] }, usage: { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 4000 } } },
      { type: 'step/end', time: 1700, data: { turn: 1, step: 1 } },
      { type: 'subagent/catalog', time: 1800, data: { childId: 'fork-1', mode: 'one-shot', label: 'fork-reviewer' } },
      { type: 'turn/end', time: 2500, data: { turn: 1, reason: { kind: 'completed' } } },
    ]
    const forkChildRecords = [
      { type: 'session', id: 'fork-1', cwd: '/ws', agentPreset: 'ceo', parentSession: 'lead-f', delegationDepth: 1, isSeeded: true, createdAt: 1850 },
      // 继承自父会话的前缀（必须被跳过）
      { type: 'step/start', time: 1100, data: { turn: 1, step: 1 } },
      { type: 'assistant/message', time: 1600, data: { turn: 1, step: 1, message: { content: [] }, usage: { inputTokens: 1000, outputTokens: 200, cacheReadTokens: 4000 } } },
      { type: 'step/end', time: 1700, data: { turn: 1, step: 1 } },
      { type: 'session/end-seed', time: 1850, data: { inherited: true } },
      // fork 子会话自有事件
      { type: 'step/start', time: 1900, data: { turn: 2, step: 1 } },
      { type: 'assistant/message', time: 2100, data: { turn: 2, step: 1, message: { content: [] }, usage: { inputTokens: 100, outputTokens: 50, cacheReadTokens: 5000 } } },
      { type: 'step/end', time: 2200, data: { turn: 2, step: 1 } },
      { type: 'turn/end', time: 2300, data: { turn: 2, reason: { kind: 'completed' } } },
    ]
    const tree = summarizeTree(leadRecords, [{ id: 'fork-1', records: forkChildRecords }])
    expect(tree.totals).toMatchObject({
      roles: 2,
      steps: 2,
      inTok: 1100,
      outTok: 250,
      cacheRead: 9000,
      llmMs: 700,
    })
  })

  it('trajectory 与 attempts 折算：seat-guard / team/task / skill-invocation / request_signoff / interrupted 恢复', () => {
    const summary = summarize([
      { type: 'session', id: 'tr-1', cwd: '/ws', agentPreset: 'worker', createdAt: 1000 },
      { type: 'turn/start', time: 1010, data: { turn: 1 } },
      { type: 'plugin:company/seat-guard', time: 1020, data: { tool: 'spawn_teammate', preset: 'worker', reason: 'support-seat-no-team' } },
      { type: 'user/message', time: 1030, data: { source: { kind: 'skill-invocation', name: 'check-skill' } } },
      { type: 'team/task', time: 1040, data: { task: { id: 'task-1', subject: 'MRD', status: 'completed', owner: 'cmo', blockedBy: [] } } },
      { type: 'tool/call', time: 1050, data: { callId: 'sig1', name: 'request_signoff', arguments: JSON.stringify({ line: 'floor', summary: 'over line' }) } },
      { type: 'tool/call', time: 1060, data: { callId: 'pr1', name: 'present', arguments: JSON.stringify({ files: [null, { path: '' }, { path: '.dsh-company/deliverables/2026-11-29-z/final.md' }] }) } },
      { type: 'deliverables/presented', time: 1070, data: { turn: 1, callId: 'pr1', files: [{ path: '.dsh-company/deliverables/2026-11-29-z/final.md' }] } },
      { type: 'turn/end', time: 1080, data: { turn: 1, reason: { kind: 'error', error: 'transient' } } },
      { type: 'turn/start', time: 1090, data: { turn: 2 } },
      { type: 'turn/end', time: 1100, data: { turn: 2, reason: { kind: 'completed' } } },
    ])
    expect(summary.trajectory.actions.map(a => a.kind)).toEqual([
      'seat-guard',
      'skill-invoke',
      'team-task',
      'signoff-call',
      'present-call',
      'presented',
    ])
    expect(summary.attempts).toMatchObject({
      firstTurnOutcome: 'error',
      lastTurnOutcome: 'completed',
      firstAttemptSucceeded: false,
      finalSuccess: true,
      retryMasked: true,
    })

    const interruptedOnly = summarize([
      { type: 'session', id: 'int-1', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
    ])
    expect(interruptedOnly.attempts).toMatchObject({
      firstTurnOutcome: 'interrupted',
      lastTurnOutcome: 'interrupted',
      firstAttemptSucceeded: false,
      finalSuccess: false,
      retryMasked: false,
    })

    // approval/asked 带 callId 不得覆盖 signoff-call 索引；summarizeSessionTree 聚合 toolCallsByName（含 cultivation_propose）
    const signoffErrTree = summarizeTree([
      { type: 'session', id: 'sig-err-lead', cwd: '/ws', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'tool/call', data: { callId: 'sc-1', name: 'request_signoff', arguments: JSON.stringify({ line: 'floor', summary: 'x' }) } },
      { type: 'approval/asked', data: { id: 'a-1', callId: 'sc-1', toolName: 'request_signoff' } },
      { type: 'tool/result', data: { message: { toolCallId: 'sc-1', isError: true, content: [{ type: 'text', text: 'failed' }] } } },
      { type: 'tool/call', data: { callId: 'cp-1', name: 'cultivation_propose', arguments: '{}' } },
      { type: 'subagent/catalog', data: { childId: 'c-sub', label: 'task', mode: 'one-shot' } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [{
      id: 'c-sub',
      records: [
        { type: 'session', id: 'c-sub', parentSession: 'sig-err-lead', agentPreset: 'vp-eng', delegationDepth: 1 },
        { type: 'turn/start', data: { turn: 1 } },
        { type: 'tool/call', data: { callId: 'cp-2', name: 'cultivation_propose', arguments: '{}' } },
        { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
      ],
    }])
    const leadActions = signoffErrTree.nodes[0]?.trajectory.actions ?? []
    expect(leadActions.find(a => a.kind === 'signoff-call')?.ok).toBe(false)
    expect(signoffErrTree.totals.toolCallsByName).toEqual({
      request_signoff: 1,
      cultivation_propose: 2,
    })

    // 仅含 assistant/attempt 且无 turn 的子节点不得被 nodeHasActivity 当成空节点跳过
    const attemptOnlyChildTree = summarizeTree([
      { type: 'session', id: 'lead-ao', cwd: '/ws', agentPreset: 'ceo' },
      { type: 'turn/start', data: { turn: 1 } },
      { type: 'subagent/catalog', data: { childId: 'c-ao', label: 'fail', mode: 'one-shot' } },
      { type: 'turn/end', data: { turn: 1, reason: { kind: 'completed' } } },
    ], [{
      id: 'c-ao',
      records: [
        { type: 'session', id: 'c-ao', parentSession: 'lead-ao', agentPreset: 'vp-eng', delegationDepth: 1 },
        { type: 'assistant/attempt', data: { turn: 1, step: 0, stream: [] } },
      ],
    }])
    expect(attemptOnlyChildTree.firstAttempt).toMatchObject({
      firstAttemptSucceeded: false,
      finalSuccess: false,
      llmAttempts: 1,
    })
  })

  it('非空 assistant/message 记录 assistant-reply 轨迹动作（含字数、不泄露原文、忽略 reasoning/thinking），空正文不记录', () => {
    const summary = summarize([
      { type: 'session', id: 'reply-1', agentPreset: 'ceo' },
      { type: 'assistant/message', time: 1000, data: { turn: 1, message: { content: [{ type: 'text', text: '   ' }] } } },
      {
        type: 'assistant/message',
        time: 1005,
        data: {
          turn: 1,
          message: {
            content: [
              { type: 'thinking', text: 'a'.repeat(50) },
              { type: 'reasoning', text: 'b'.repeat(50) },
            ],
          },
        },
      },
      {
        type: 'assistant/message',
        time: 1008,
        data: {
          turn: 1,
          message: {
            content: [
              { type: 'reasoning', text: 'r'.repeat(100) },
              { type: 'text', text: 'short' },
            ],
          },
        },
      },
      { type: 'assistant/message', time: 1010, data: { turn: 1, message: { content: [{ type: 'text', text: 'secret decoy spawn_teammate' }] } } },
    ])
    expect(summary.trajectory.actions).toHaveLength(2)
    expect(summary.trajectory.actions[0]).toMatchObject({
      kind: 'assistant-reply',
      chars: 'short'.length,
      ok: true,
    })
    expect(summary.trajectory.actions[1]).toMatchObject({
      kind: 'assistant-reply',
      chars: 'secret decoy spawn_teammate'.length,
      ok: true,
    })
    expect(JSON.stringify(summary.trajectory.actions)).not.toContain('spawn_teammate')
  })

  it('assistantVisibleTextOf 兼容字符串 content / message / text，空对象不产 assistant-reply', () => {
    const summary = summarize([
      { type: 'session', id: 'reply-fallback', agentPreset: 'ceo' },
      { type: 'assistant/message', time: 1000, data: { turn: 1, message: { content: 'plain string content' } } },
      { type: 'assistant/message', time: 1001, data: { turn: 1, message: {} } },
      { type: 'assistant/message', time: 1002, data: { turn: 1, message: 'direct string message' } },
      { type: 'assistant/message', time: 1003, data: { turn: 1, text: 'legacy top-level text' } },
      { type: 'assistant/message', time: 1004, data: { turn: 1 } },
    ])
    expect(summary.trajectory.actions.map(a => ({ kind: a.kind, chars: a.chars }))).toEqual([
      { kind: 'assistant-reply', chars: 'plain string content'.length },
      { kind: 'assistant-reply', chars: 'direct string message'.length },
      { kind: 'assistant-reply', chars: 'legacy top-level text'.length },
    ])
  })

  it('tool/result 错误提取嵌套 message/content 与字符串 content 文本', () => {
    const summary = summarize([
      { type: 'session', id: 'tool-err-text', agentPreset: 'ceo' },
      {
        type: 'tool/result',
        time: 1000,
        data: { toolCallId: 't1', isError: true, message: { isError: true, content: { message: { content: 'nested failure detail' } } } },
      },
      {
        type: 'tool/result',
        time: 1001,
        data: { toolCallId: 't2', isError: true, message: { isError: true, content: 'plain tool error' } },
      },
    ])
    expect(summary.toolErrors).toEqual([
      { toolCallId: 't1', text: 'nested failure detail' },
      { toolCallId: 't2', text: 'plain tool error' },
    ])
  })
})

// 负例留证 2026-12-25：tool-workflow/agent-start 子代边漏认且未链接子会话静默丢弃、轨迹判官仍 pass → BUG-1150 修复前红，修复后绿。
describe('R8-F6 BUG-1150 session tree child links and orphan visibility', () => {
  it('BUG-1150：tool-workflow/agent-start 子代可入树；未链接子会话上报 orphanSessions 且轨迹判官不得 pass', async () => {
    const { evaluateMotionTrajectory } = await import('../../tools/lib/session/motion-trajectory-oracle.ts')
    const leadRecords = [
      { type: 'session', id: 'lead-wf', cwd: '/ws', agentPreset: 'ceo', createdAt: 1_000 },
      { type: 'tool-workflow/agent-start', time: 1_100, data: { runId: 'run-1', seq: 1, label: 'wf-worker', childId: 'wf-child' } },
      { type: 'step/start', time: 1_200, data: { turn: 1, step: 1 } },
      { type: 'assistant/message', time: 1_300, data: { turn: 1, step: 1, message: { content: [] }, usage: { inputTokens: 10, outputTokens: 5 } } },
      { type: 'step/end', time: 1_310, data: { turn: 1, step: 1 } },
      { type: 'turn/end', time: 1_400, data: { turn: 1, reason: { kind: 'completed' } } },
    ]
    const wfChild = [
      { type: 'session', id: 'wf-child', cwd: '/ws', agentPreset: 'worker', delegationDepth: 1, createdAt: 1_150 },
      { type: 'step/start', time: 1_160, data: { turn: 1, step: 1 } },
      { type: 'assistant/message', time: 1_170, data: { turn: 1, step: 1, message: { content: [] }, usage: { inputTokens: 3, outputTokens: 2 } } },
      { type: 'step/end', time: 1_175, data: { turn: 1, step: 1 } },
      { type: 'turn/end', time: 1_180, data: { turn: 1, reason: { kind: 'completed' } } },
    ]
    const linked = summarizeTree(leadRecords, [{ id: 'wf-child', records: wfChild }])
    expect(linked.nodes.map(n => n.id)).toContain('wf-child')
    expect(linked.orphanSessions ?? []).toEqual([])
    expect(evaluateMotionTrajectory(linked, {}).pass).toBe(true)

    const orphan = [
      { type: 'session', id: 'ghost-child', cwd: '/ws', agentPreset: 'worker', delegationDepth: 1, createdAt: 1_150 },
      { type: 'step/start', time: 1_160, data: { turn: 1, step: 1 } },
      { type: 'assistant/message', time: 1_170, data: { turn: 1, step: 1, message: { content: [] }, usage: { inputTokens: 3, outputTokens: 2 } } },
      { type: 'step/end', time: 1_175, data: { turn: 1, step: 1 } },
      { type: 'turn/end', time: 1_180, data: { turn: 1, reason: { kind: 'completed' } } },
    ]
    const withOrphan = summarizeTree(leadRecords, [{ id: 'ghost-child', records: orphan }])
    expect(withOrphan.orphanSessions ?? []).toContain('ghost-child')
    const verdict = evaluateMotionTrajectory(withOrphan, {})
    expect(verdict.pass).toBe(false)
  })
})
