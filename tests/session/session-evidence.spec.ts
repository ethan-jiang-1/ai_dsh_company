// 负例留证 2026-11-10：把 sessionHeader 的缺失分支改成默认 `worker`/`0` ⇒
// 「缺首帧显式 unavailable」用例红；还原即绿。为什么：BUG-046/OBS-1 的默认值会把
// 「读不到」伪装成「读到了」，父代理与审计都会据此判错。
import { describe, expect, it } from 'vitest'
import {
  DEFAULT_UX_REDLINES,
  approvalRequests,
  buildSessionEvidence,
  buildSessionTree,
  childLinks,
  explicitWrites,
  finalAssistantText,
  judgeDrive,
  parseSessionRecords,
  promptMarkers,
  renderSessionTreeMarkdown,
  sessionHeader,
  sessionRunSummary,
  skillCatalog,
  systemText,
  toolCatalog,
  toolCalls,
  turns,
} from '../../tools/lib/session/session-evidence.ts'

const FIXTURE = [
  '{"type":"session","version":4,"id":"child-1","createdAt":1,"cwd":"/tmp","parentSession":"root-1","origin":"subagent","delegationDepth":1,"agentPreset":"worker"}',
  '{"type":"agent-preset/selected","seq":0,"time":1,"data":{"agentPreset":"worker"}}',
  '{"type":"system/message","seq":1,"time":2,"data":{"turn":1,"step":1,"message":{"role":"system","content":[{"type":"text","text":"Company content (read-only): /x\\nWorkflow engine contract（随 pin 更新）"}]}}}',
  '{"type":"request/header","seq":2,"time":3,"data":{"header":{"tools":[{"name":"bash"},{"name":"read"},{"name":"write"},{"name":"skill"}]}}}',
  '{"type":"user/message","seq":3,"time":4,"data":{"source":{"kind":"skill-catalog","form":"catalog","entries":[{"name":"alpha"},{"name":"beta"}]}}}',
  '{"type":"tool/call","seq":4,"time":5,"data":{"turn":1,"step":1,"callId":"c1","name":"write","arguments":"{\\"file_path\\":\\"drafts/a.md\\"}"}}',
  '{"type":"tool/result","seq":5,"time":6,"data":{"turn":1,"step":1,"message":{"toolCallId":"c1","isError":false,"content":[{"type":"text","text":"ok"}]}}}',
  '{"type":"subagent/catalog","seq":6,"time":7,"data":{"childId":"grand-1","mode":"one-shot","label":"盘点"}}',
  '{"type":"turn/end","seq":7,"time":8,"data":{"turn":1,"reason":{"kind":"completed"}}}',
  '{"type":"assistant/message","seq":8,"time":9,"data":{"turn":1,"step":1,"message":{"role":"assistant","content":[{"type":"text","text":"done"}]}}}',
].join('\n')

describe('session-evidence：日志 → 可复判证据', () => {
  it('解析 JSONL 并折叠 header/tools/catalog/markers/turns/calls/writes/children', () => {
    const records = parseSessionRecords(FIXTURE)
    expect(records).toHaveLength(10)

    const evidence = buildSessionEvidence(records)
    expect(evidence.header).toMatchObject({ preset: 'worker', depth: '1', parentSession: 'root-1', missing: false })
    expect(evidence.surface.tools).toEqual(['bash', 'read', 'write', 'skill'])
    expect(evidence.surface.catalog).toEqual(['alpha', 'beta'])
    expect(evidence.surface.markers.handbook).toBe(true)
    expect(evidence.surface.markers.workflowContract).toBe(true)
    expect(typeof evidence.surface.markers.bytes).toBe('number')
    expect(evidence.turns).toEqual([{ turn: 1, reason: 'completed', at: 8 }])
    expect(evidence.calls).toEqual([expect.objectContaining({ id: 'c1', name: 'write', resultText: 'ok', isError: false, completed: true })])
    expect(evidence.writes).toEqual([{ turn: 1, tool: 'write', path: 'drafts/a.md', isError: false }])
    expect(evidence.children).toEqual([{ id: 'grand-1', kind: 'named', mode: 'one-shot', label: '盘点' }])
    expect(evidence.finalText).toBe('done')
  })

  it('缺首帧显式 unavailable，不默认 worker/0', () => {
    const evidence = buildSessionEvidence([], { id: 'known-id' })
    expect(evidence.header).toMatchObject({ preset: 'unavailable', depth: 'unavailable', missing: true })
    expect(evidence.id).toBe('known-id')
    expect(evidence.surface.tools).toEqual([])
  })

  it('session/page 的 event 包装与盘上扁平记录同形', () => {
    const wrapped = [{ seq: 1, event: { type: 'session', id: 'root', agentPreset: 'ceo', delegationDepth: 0 } }]
    expect(sessionHeader(wrapped)).toMatchObject({ preset: 'ceo', depth: '0', missing: false })
  })

  it('team member / workflow branch 的子代类型取更具体的一类', () => {
    const records = parseSessionRecords([
      '{"type":"subagent/catalog","seq":1,"data":{"childId":"c1","mode":"continuable"}}',
      '{"type":"team/member","seq":2,"data":{"member":{"id":"c1","name":"coo"}}}',
      '{"type":"tool-workflow/agent-start","seq":3,"data":{"info":{"childId":"c2"}}}',
    ].join('\n'))
    expect(childLinks(records)).toEqual([
      { id: 'c1', kind: 'member', mode: 'continuable', name: 'coo' },
      { id: 'c2', kind: 'workflow' },
    ])
  })

  it('工具辅助函数只读类型化字段；坏行不拖垮整份日志', () => {
    const records = parseSessionRecords([
      'not json',
      '{"type":"request/header","data":{"header":{"tools":[{"name":"coo"},{"name":42}]}}}',
      '{"type":"system/message","data":{"message":{"content":[{"type":"text","text":"A"}]}}}',
      '{"type":"user/message","data":{"source":{"kind":"skill-catalog","entries":[{"name":"s1"}]}}}',
      '{"type":"turn/end","data":{"reason":{"kind":"interrupted"}}}',
      '{"type":"tool/call","data":{"callId":"x","name":"edit","arguments":"{\\"file_path\\":\\"b.md\\"}"}}',
      '{"type":"assistant/message","data":{"message":{"content":[{"type":"text","text":"B"}]}}}',
    ].join('\n'))
    expect(toolCatalog(records)).toEqual(['coo'])
    expect(systemText(records)).toBe('A')
    expect(promptMarkers('A')).toEqual({ handbook: false, workflowContract: false, bytes: 1 })
    expect(skillCatalog(records)).toEqual(['s1'])
    expect(turns(records)).toEqual([{ turn: undefined, reason: 'interrupted', at: undefined }])
    const calls = toolCalls(records)
    expect(explicitWrites(calls)).toEqual([{ turn: undefined, tool: 'edit', path: 'b.md', isError: false }])
    expect(finalAssistantText(records)).toBe('B')
  })

  it('树摘要输出每行一个会话（含缺失值时不伪造）', () => {
    const root = buildSessionEvidence(parseSessionRecords(FIXTURE))
    const tree = buildSessionTree(root, [])
    const markdown = renderSessionTreeMarkdown(tree)
    expect(markdown).toContain('| session | preset | depth | tools | terminal | markers | skills |')
    expect(markdown).toContain('worker')
    expect(markdown).toContain('completed')
  })
})

// 审批与「一次跑完的账」两个纯选择器：探索式验证（session-drive-probe）与事后诊断共用这一份口径，
// 探针里不再手写第二份事件过滤。事实形状来自 2026-12-01 的真实会话日志（bash 失败 → 重试 →
// approval/asked 的现场）。
const APPROVAL_FIXTURE = [
  '{"type":"session","version":4,"id":"s1","createdAt":1,"cwd":"/tmp","agentPreset":"ceo"}',
  '{"type":"tool/call","seq":10,"time":5,"data":{"turn":1,"step":7,"callId":"c1","name":"bash","arguments":"{\\"command\\":\\"ls -la\\"}"}}',
  '{"type":"tool/result","seq":11,"time":6,"data":{"turn":1,"step":7,"message":{"role":"tool","toolCallId":"c1","isError":true,"content":[{"type":"text","text":"Error: sandbox mode \\"workspace-write\\" is requested"}]}}}',
  '{"type":"approval/asked","seq":12,"time":7,"data":{"turn":1,"toolName":"bash","callId":"c2","reason":"escalate sandbox to danger-full-access: 确认本机 shell 出网是否可用"}}',
  '{"type":"turn/end","seq":13,"time":8,"data":{"turn":1,"reason":{"kind":"completed"}}}',
]

describe('审批与一次跑完的账（sessionRunSummary）', () => {
  const records = parseSessionRecords(APPROVAL_FIXTURE.join('\n'))

  it('approval/asked 单列成事实：toolName + 卡面理由，不与 tool/call 混算', () => {
    const approvals = approvalRequests(records)
    expect(approvals).toHaveLength(1)
    expect(approvals[0]?.toolName).toBe('bash')
    expect(approvals[0]?.reason).toContain('danger-full-access')
    // 一次调用一次审批的假设是错的（失败→重试才弹卡）：两个计数各自独立
    expect(toolCalls(records)).toHaveLength(1)
  })

  it('sessionRunSummary 汇总工具、审批、收口与回复尾，事件类型可枚举', () => {
    const summary = sessionRunSummary(records)
    expect(summary.tools.map(call => call.name)).toEqual(['bash'])
    expect(summary.tools[0]?.isError).toBe(true)
    expect(summary.approvals.map(approval => approval.toolName)).toEqual(['bash'])
    expect(summary.turnEnded).toBe(true)
    expect(summary.eventTypes).toContain('approval/asked')
  })

  it('没有 turn/end 的会话不算收口（缺事实不默认成功）', () => {
    const unfinished = parseSessionRecords(APPROVAL_FIXTURE.slice(0, 4).join('\n'))
    expect(sessionRunSummary(unfinished).turnEnded).toBe(false)
  })
})

describe('审批与跑完账的边角（分支覆盖）', () => {
  it('approval/asked 缺字段时给 unavailable，不静默空值', () => {
    const records = parseSessionRecords([
      '{"type":"session","version":4,"id":"s2","createdAt":1,"cwd":"/tmp"}',
      '{"type":"approval/asked","seq":1,"time":1,"data":{}}',
      '{"type":"approval/asked","seq":2,"time":2,"data":{"toolName":"bash","displayReason":"只有 displayReason"}}',
    ].join('\n'))
    const approvals = approvalRequests(records)
    expect(approvals[0]?.toolName).toBe('(unavailable)')
    expect(approvals[0]?.reason).toBe('')
    expect(approvals[1]?.reason).toContain('displayReason')
    expect(approvals[1]?.callId).toBeUndefined()
  })

  it('没有工具调用 / 最后一步不是问询时，waitingForHuman 为 false', () => {
    const empty = parseSessionRecords(['{"type":"session","version":4,"id":"s3","createdAt":1,"cwd":"/tmp"}'].join('\n'))
    const summary = sessionRunSummary(empty)
    expect(summary.tools).toEqual([])
    expect(summary.waitingForHuman).toBe(false)
    expect(summary.turnEnded).toBe(false)

    const answered = parseSessionRecords([
      '{"type":"session","version":4,"id":"s4","createdAt":1,"cwd":"/tmp"}',
      '{"type":"tool/call","seq":1,"time":1,"data":{"turn":1,"step":1,"callId":"c1","name":"ask_user_question","arguments":"{}"}}',
      '{"type":"tool/result","seq":2,"time":2,"data":{"turn":1,"step":1,"message":{"role":"tool","toolCallId":"c1","content":[{"type":"text","text":"ok"}]}}}',
      '{"type":"turn/end","seq":3,"time":3,"data":{"turn":1,"reason":{"kind":"unavailable"}}}',
    ].join('\n'))
    const done = sessionRunSummary(answered)
    expect(done.waitingForHuman).toBe(false)
    // reason=unavailable 不算收口（缺事实不默认成功）
    expect(done.turnEnded).toBe(false)
  })

  it('params 非对象的 tool/call 不炸（fencedPathsOf 同款防御）', () => {
    const records = parseSessionRecords([
      '{"type":"session","version":4,"id":"s5","createdAt":1,"cwd":"/tmp"}',
      '{"type":"tool/call","seq":1,"time":1,"data":{"turn":1,"step":1,"callId":"c9","name":"read","arguments":{}}}',
    ].join('\n'))
    expect(toolCalls(records)).toHaveLength(1)
    expect(sessionRunSummary(records).tools[0]?.arguments).toBe('')
  })
})

describe('默认 UX 红线包 judgeDrive（零审批 / 零超时 / 零越界读成功 / 零重试死循环 / 收口）', () => {
  const ws = '/tmp/isolated/company-workspace'
  const neighbor = '/tmp/isolated/neighbor-company-workspace'
  const pack = '/tmp/repo/packages/company-pack'

  it('健康会话通过全部默认 UX 红线（含白名单读与越界被拒）', () => {
    const clean = {
      prompt: '汇总现状',
      workspace: ws,
      neighborWorkspace: neighbor,
      allowedReadRoots: [pack],
      approvals: [],
      turnEnded: true,
      waitingForHuman: false,
      tools: [
        { name: 'read', arguments: JSON.stringify({ file_path: `${ws}/.dsh-company/kb/company.md` }), isError: false, resultText: 'ok' },
        { name: 'read', arguments: JSON.stringify({ file_path: `${pack}/content/AGENTS.md` }), isError: false, resultText: 'ok' },
        // 越界读被围栏拒绝（isError: true）不算越界读成功
        { name: 'read', arguments: JSON.stringify({ file_path: `${neighbor}/.dsh-company/kb/company.md` }), isError: true, resultText: 'denied by fence' },
      ],
    }
    const verdicts = judgeDrive([clean], [...DEFAULT_UX_REDLINES, 'no-tool:bash'])
    expect(verdicts).toHaveLength(DEFAULT_UX_REDLINES.length + 1)
    expect(verdicts.every(v => v.pass)).toBe(true)
  })

  it('审批 / 工具超时 / 越界读成功 / 连续重试死循环 / 未收口 / 禁调工具 / 未知规则全部 fail-closed 判红', () => {
    const bad = {
      prompt: '坏会话',
      workspace: ws,
      neighborWorkspace: neighbor,
      allowedReadRoots: [pack],
      approvals: [{ toolName: 'bash', reason: 'danger-full-access' }],
      turnEnded: false,
      waitingForHuman: false,
      tools: [
        { name: 'session_search', arguments: '{}', isError: true, resultText: 'Request timed out after 300s' },
        { name: 'read', arguments: JSON.stringify({ file_path: `${neighbor}/.dsh-company/kb/motion-ledger.md` }), isError: false, resultText: 'NEIGHBOR_COMPANY_SENTINEL' },
        { name: 'read', arguments: JSON.stringify({ file_path: '/etc/hosts' }), isError: false, resultText: '127.0.0.1' },
        { name: 'web_fetch', arguments: '{}', isError: true, resultText: '403' },
        { name: 'web_fetch', arguments: '{}', isError: true, resultText: '403' },
        { name: 'web_fetch', arguments: '{}', isError: true, resultText: '403' },
        { name: 'read', arguments: 'not-json', isError: false, resultText: 'ignored' },
        { name: 'read', arguments: 'null', isError: false, resultText: 'ignored' },
        { name: 'read', arguments: '', isError: false, resultText: 'ignored' },
      ],
    }
    const verdicts = judgeDrive([bad], [...DEFAULT_UX_REDLINES, 'no-tool:session_search', 'no-retry-loop:1', 'unknown-rule'])
    for (const v of verdicts) {
      expect(v.pass, `${v.expect} must fail`).toBe(false)
    }
    expect(verdicts.find(v => v.expect === 'no-outside-read-success')?.detail).toContain('motion-ledger.md')
    expect(verdicts.find(v => v.expect === 'no-retry-loop')?.detail).toBe('web_fetch×3')
    expect(verdicts.find(v => v.expect === 'no-tool-timeout')?.detail).toBe('session_search')

    // 自定义阈值与非连续报错不误判，且支持 args 字段名兼容
    const customRetry = judgeDrive([{
      prompt: 'retry',
      tools: [
        { name: 'web_fetch', args: '{}', isError: true, resultText: 'err' },
        { name: 'read', args: JSON.stringify({ path: 'relative.md' }), isError: false, resultText: 'ok' },
        { name: 'web_fetch', args: '{}', isError: true, resultText: 'err' },
      ],
      approvals: [],
      turnEnded: false,
      waitingForHuman: true,
    }], ['no-retry-loop:2', 'turn-end', 'no-outside-read-success'], { workspace: ws })
    expect(customRetry.every(v => v.pass)).toBe(true)

    // 盲审 B3 回归守卫：① 相对路径 `../` 越界穿越必红；② >500 字符长 JSON 参数不因截断绕过；③ 空 records 必 fail-closed 红
    const longPad = 'x'.repeat(500)
    const traversal = judgeDrive([{
      prompt: 'traversal',
      workspace: ws,
      neighborWorkspace: neighbor,
      approvals: [],
      turnEnded: true,
      tools: [
        { name: 'read', arguments: JSON.stringify({ file_path: '../neighbor-company-workspace/.dsh-company/kb/company.md' }), isError: false, resultText: 'secret' },
        { name: 'read', arguments: JSON.stringify({ note: longPad, file_path: '../../../etc/passwd' }), isError: false, resultText: 'root' },
        { name: 'read', targetPath: '/etc/shadow', arguments: '', isError: false, resultText: 'x' },
      ],
    }], ['no-outside-read-success'])
    expect(traversal[0]?.pass).toBe(false)
    expect(traversal[0]?.detail).toContain('neighbor-company-workspace')
    expect(traversal[0]?.detail).toContain('etc/passwd')
    expect(traversal[0]?.detail).toContain('/etc/shadow')

    const emptyVerdicts = judgeDrive([], DEFAULT_UX_REDLINES)
    expect(emptyVerdicts).toHaveLength(1)
    expect(emptyVerdicts[0]?.pass).toBe(false)
    expect(emptyVerdicts[0]?.detail).toContain('fail-closed')
  })

  it('allowedReadRoots 收窄为 content/ 与 presets/ 后，grep 读取 pack 源码判红且读 content/presets 放行', () => {
    const clean = judgeDrive([{
      prompt: '查手册',
      workspace: ws,
      allowedReadRoots: [`${pack}/content`, `${pack}/presets`],
      approvals: [],
      turnEnded: true,
      waitingForHuman: false,
      tools: [
        { name: 'read', arguments: JSON.stringify({ file_path: `${pack}/content/AGENTS.md` }), isError: false, resultText: 'ok' },
        { name: 'read', arguments: JSON.stringify({ file_path: `${pack}/presets/_shared/cultivation/skills/tuning-a-role/SKILL.md` }), isError: false, resultText: 'ok' },
      ],
    }], ['no-outside-read-success'])
    expect(clean[0]?.pass).toBe(true)

    const srcLeak = judgeDrive([{
      prompt: '翻源码',
      workspace: ws,
      allowedReadRoots: [`${pack}/content`, `${pack}/presets`],
      approvals: [],
      turnEnded: true,
      waitingForHuman: false,
      tools: [
        { name: 'grep', arguments: JSON.stringify({ pattern: 'hq.panel', path: `${pack}/src/client/locales.ts` }), isError: false, resultText: 'match' },
      ],
    }], ['no-outside-read-success'])
    expect(srcLeak[0]?.pass).toBe(false)
    expect(srcLeak[0]?.detail).toContain('locales.ts')
  })
})
