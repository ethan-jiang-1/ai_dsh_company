import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  diffWorkspaceSnapshots,
  charTextDiff,
  declaredChildrenCount,
  firstTextDiff,
  headerOfSessionLog,
  judgeReplaySessions,
  listRunnableReplayScenes,
  modelFromSessionLog,
  normalizeReplayPromptPaths,
  normalizeReplayTempPaths,
  normalizeReplayTimeContext,
  parseJsonlRecords,
  parseReplayFixtureName,
  runSessionCtx,
  splitDeliveryPlumbing,
  tasksFromSessionLog,
  tokenizeDeliveryBarrier,
  verifyReplayFixtureVersion,
  webUrlFromPrompt,
} from '../../checks/lib/replay-logic.ts'

describe('replay fixture normalization and judgements', () => {
  it('replay raw snapshot 不留作者绝对路径', () => {
    const raw = readFileSync(join(ROOT, 'snapshots/replay/foundation-workspace/replay/raw/lead.jsonl'), 'utf8')
    expect(raw).not.toMatch(/\/(?:Users|home)\/[A-Za-z0-9._-]+\//)
    expect(raw).toContain('/tmp/dsh-replay-fixture/foundation-workspace/workspace')
  })

  it('replay sidecar 渲染走 vendor suite formatter，而非照源码手抄', () => {
    const source = readFileSync(join(ROOT, 'checks/lanes/replay.e2e.ts'), 'utf8')
    expect(source).toContain("from '@deepseek-ai/dsh-session-snapshot/src/suite.ts'")
    expect(source).toContain('formatSystemPromptSnapshot(prompts[0]')
    expect(source).toContain('formatToolSchemasSnapshot(tools[0]')
    expect(source).not.toContain('<!-- system/message change ${String(index)}')
  })

  it('stabilizes volatile time and posture values while retaining posture source', () => {
    const raw = [
      '{"type":"assistant/message","data":{"text":"sampled 2026-10-14T09:08:07.123+08:00[Asia/Shanghai]; Elapsed since the preceding model-visible message: 12s"}}',
      '{"type":"permission/preset","data":{"source":"agent","preset":"ceo","mode":"workspace-write"}}',
      '{"type":"session-log-deepseek/delivery-accepted","seq":39,"data":{"sessionId":"session-abc","sessionFormatVersion":4,"throughSeq":37}}',
      '{"type":"user/message","data":{"content":[{"type":"text","text":"permission/preset is ordinary user text"}]}}',
      // 与真实 fixture 同形：整行是序列化结果，内层引号必须转义（否则不是合法 JSONL）。
      JSON.stringify({ type: 'user/message', data: { content: [{ type: 'text', text: 'Current runtime context. Current DeepSeek Harness implementation checkout: "/Users/someone/vendor/dsh/". Current DeepSeek Harness Web GUI URL: "http://127.0.0.1:52770".' }], source: { sections: [
        { name: 'harness:source', text: 'Current DeepSeek Harness implementation checkout: "/Users/someone/vendor/dsh/".' },
        { name: 'app:web-surface', text: 'Current DeepSeek Harness Web GUI URL: "http://127.0.0.1:52770".' },
      ] } } }),
    ].join('\n')
    const expected = [
      '{"type":"assistant/message","data":{"text":"sampled <time-context-sample>; Elapsed since the preceding model-visible message: <time-context-elapsed>"}}',
      '{"type":"permission/preset","data":{"source":"agent","preset":"{{posture}}","mode":"{{posture}}"}}',
      '{"type":"session-log-deepseek/delivery-accepted","seq":39,"data":{"sessionId":"session-abc","sessionFormatVersion":4,"throughSeq":37}}',
      '{"type":"user/message","data":{"content":[{"type":"text","text":"permission/preset is ordinary user text"}]}}',
      JSON.stringify({ type: 'user/message', data: { content: [{ type: 'text', text: 'Current runtime context. Current DeepSeek Harness implementation checkout: "<harness-source>". Current DeepSeek Harness Web GUI URL: "<web-surface>".' }], source: { sections: [
        { name: 'harness:source', text: '<harness-source>' },
        { name: 'app:web-surface', text: '<web-surface>' },
      ] } } }),
    ].join('\n')

    expect(normalizeReplayTimeContext(raw)).toBe(expected)

  })

  it('reports the first differing record per session in the full replay judge', () => {
    const actual = [
      [
        { type: 'session', data: { id: 'lead-session' } },
        { type: 'team/member', data: { id: 'member-1', role: 'engineer' } },
        { type: 'assistant/message', data: { text: 'Current instructions' } },
      ],
      [{ type: 'user/message', data: { text: 'same task' } }],
    ]
    const expected = [
      [
        { type: 'session', data: { id: 'lead-session' } },
        { type: 'team/member', data: { id: 'member-1', role: 'engineer' } },
        { type: 'assistant/message', data: { text: 'Recorded instructions' } },
      ],
      [{ type: 'user/message', data: { text: 'same task' } }],
    ]

    expect(judgeReplaySessions(actual, expected, 'full')).toEqual([{
      sessionIndex: 0,
      rowIndex: 2,
      expected: { type: 'assistant/message', data: { text: 'Recorded instructions' } },
      actual: { type: 'assistant/message', data: { text: 'Current instructions' } },
    }])
  })

  it('compares sorted member/task rows only in the presence replay judge', () => {
    const actual = [
      [
        { type: 'session', data: { id: 'lead-session' } },
        { type: 'team/task', data: { id: 'task-1', subject: 'Prepare report' } },
        { type: 'team/member', data: { id: 'member-1', role: 'engineer' } },
        { type: 'team/message/queued', data: { id: 'replay-message' } },
        { type: 'assistant/message', data: { text: 'New wording' } },
      ],
      [{ type: 'team/task', data: { id: 'task-1', subject: 'Prepare report' } }],
    ]
    const expected = [
      [
        { type: 'session', data: { id: 'lead-session' } },
        { type: 'team/member', data: { id: 'member-1', role: 'engineer' } },
        { type: 'team/task', data: { id: 'task-1', subject: 'Prepare report' } },
        { type: 'team/message/queued', data: { id: 'recorded-message' } },
        { type: 'assistant/message', data: { text: 'Old wording' } },
      ],
      [
        { type: 'team/member', data: { id: 'member-1', role: 'engineer' } },
        { type: 'team/task', data: { id: 'task-1', subject: 'Prepare report' } },
      ],
    ]

    expect(judgeReplaySessions(actual, expected, 'presence')).toEqual([{
      sessionIndex: 1,
      differingIndex: 0,
      expectedRows: [
        '{"type":"team/member","data":{"id":"member-1","role":"engineer"}}',
        '{"type":"team/task","data":{"id":"task-1","subject":"Prepare report"}}',
      ],
      actualRows: ['{"type":"team/task","data":{"id":"task-1","subject":"Prepare report"}}'],
    }])
  })

  it('treats a missing expected session as an empty fixture in both judges', () => {
    const present = { type: 'user/message', data: { text: 'same task' } }
    const member = { type: 'team/member', data: { id: 'member-2', role: 'analyst' } }
    const actual = [[present], [member]]
    const expected = [[present]]

    expect(judgeReplaySessions(actual, expected, 'full')).toEqual([{
      sessionIndex: 1,
      rowIndex: 0,
      expected: undefined,
      actual: member,
    }])
    expect(judgeReplaySessions(actual, expected, 'presence')).toEqual([{
      sessionIndex: 1,
      differingIndex: 0,
      expectedRows: [],
      actualRows: ['{"type":"team/member","data":{"id":"member-2","role":"analyst"}}'],
    }])
  })
})

// 2026-10-23：r3 第七次重录后 replay 全红——模型把「工作目录已切换到 <临时重放目录>」复述进了回复正文，
// 而重放目录每次运行都是新的（dsh-replay-<场景>-<随机>）。这是环境噪音，不是场景语义，两侧对称 token 化。
describe('replay temp workspace path normalization', () => {
  it('把回复正文里的 dsh-replay-<场景>-<随机> 换成稳定 token', () => {
    const raw = '收到（VP-Eng 已就位，工作目录已切换到 /private/var/folders/x/T/dsh-replay-r3-delegation-avsDnB）。'
    const out = normalizeReplayTempPaths(raw)
    expect(out).toContain('{{replay-root}}')
    expect(out).not.toContain('avsDnB')
  })
})

describe('replay temp path normalization · 不碰 cwd 字段', () => {
  it('JSON 引号结尾的 cwd 留给 vendor 的 {{cwd}} 归一化', () => {
    const header = '{"cwd":"/private/var/folders/x/T/dsh-replay-r3-delegation-avsDn"}'
    expect(normalizeReplayTempPaths(header)).toContain('avsDn')
    expect(normalizeReplayTempPaths(header)).not.toContain('{{replay-root}}')
  })

  it('normalizeReplayPromptPaths 将仓库根与临时重放目录替换为稳定占位符', () => {
    const prompt = 'Company content (read-only): /repo/checkout/packages/company-pack/content/\nWork: /private/var/folders/ab/cd/T/dsh-replay-company-handbook-smoke-XyZ123/sub'
    expect(normalizeReplayPromptPaths(prompt, '/repo/checkout')).toBe(
      'Company content (read-only): {{repoRoot}}/packages/company-pack/content/\nWork: {{replay-root}}/sub',
    )
    expect(normalizeReplayPromptPaths('plain', '')).toBe('plain')
  })

  it('listRunnableReplayScenes 只列出声明 replayEligible: runnable 的场景', () => {
    const root = mkdtempSync(join(tmpdir(), 'replay-scenes-'))
    try {
      expect(listRunnableReplayScenes(root)).toEqual([])
      mkdirSync(join(root, 'snapshots/replay/a-run'), { recursive: true })
      mkdirSync(join(root, 'snapshots/replay/b-arch'), { recursive: true })
      mkdirSync(join(root, 'snapshots/replay/c-missing'), { recursive: true })
      writeFileSync(join(root, 'snapshots/replay/a-run/snapshot.yml'), 'replayEligible: runnable\n')
      writeFileSync(join(root, 'snapshots/replay/b-arch/snapshot.yml'), 'replayEligible: archived\n')
      expect(listRunnableReplayScenes(root)).toEqual(['a-run'])
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('parseReplayFixtureName / verifyReplayFixtureVersion 拦截世代号与首行 version 错配', () => {
    expect(parseReplayFixtureName('session.v4.jsonl')).toEqual({ index: 0, version: 4, name: 'session.v4.jsonl' })
    expect(parseReplayFixtureName('session.2.v4.jsonl')).toEqual({ index: 2, version: 4, name: 'session.2.v4.jsonl' })
    expect(parseReplayFixtureName('notes.md')).toBeUndefined()

    expect(verifyReplayFixtureVersion('session.v4.jsonl', '{"type":"session","version":4}\n')).toEqual({ ok: true, index: 0, version: 4 })
    const mismatch = verifyReplayFixtureVersion('session.v3.jsonl', '{"type":"session","version":4}\n')
    expect(mismatch.ok).toBe(false)
    if (!mismatch.ok) expect(mismatch.reason).toContain('世代名与内容错配')
    expect(verifyReplayFixtureVersion('session.v4.jsonl', '').ok).toBe(false)
    expect(verifyReplayFixtureVersion('session.v4.jsonl', '{bad').ok).toBe(false)
  })

  it('拆出的日志解析、投递簿记剥离与首差定位工具保持等价', () => {
    const sample = [
      '{"type":"session","version":4,"id":"s1","cwd":"/ws"}',
      '{"type":"request/header","data":{"header":{"config":{"provider":"p1","model":"m1"}}}}',
      '{"type":"user/message","data":{"source":{"kind":"user"},"content":[{"type":"text","text":"Do task"}]}}',
      '{"type":"session-log-deepseek/delivery-accepted","data":{"throughSeq":12}}',
      '{"type":"agent/inbox/spliced","data":{"inserted":[{"id":"x"}]}}',
    ].join('\n')
    expect(parseJsonlRecords(sample)).toHaveLength(5)
    expect(headerOfSessionLog(sample)).toMatchObject({ id: 's1', cwd: '/ws' })
    expect(runSessionCtx([sample])).toEqual({ sessionIds: ['s1'], cwd: '/ws' })
    expect(modelFromSessionLog(sample)).toEqual({ provider: 'p1', model: 'm1' })
    expect(tasksFromSessionLog(sample)).toEqual(['Do task'])
    expect(declaredChildrenCount({ session: { children: ['a', 'b'] } })).toBe(2)
    expect(webUrlFromPrompt('DeepSeek Harness Web GUI at http://127.0.0.1:4321 ok')).toBe('http://127.0.0.1:4321')
    const tokenized = tokenizeDeliveryBarrier(sample)
    expect(tokenized).toContain('"<delivery-barrier>"')
    const stream = splitDeliveryPlumbing(tokenized)
    expect(stream.sequence).toHaveLength(3)
    expect(stream.deliveries).toEqual(['[{"id":"x"}]'])
    expect(firstTextDiff('a\nb', 'a\nc')).toContain('第 2 行')
    expect(charTextDiff('abcXdef', 'abcYdef')).toContain('首差@字符3')

    const gateRow = '{"type":"plugin:company/present-gate","data":{"outcome":"deny","slug":"m1","reason":"validation-failed","errorsCount":2,"durationMs":97},"ignorable":true}'
    const normGate = JSON.parse(normalizeReplayTimeContext(gateRow)) as { readonly data: unknown }
    expect(normGate.data).toEqual({ outcome: 'deny', slug: 'm1', reason: 'validation-failed', errorsCount: 2, durationMs: 0 })

    expect(verifyReplayFixtureVersion('notes.md', '').ok).toBe(false)
    expect(verifyReplayFixtureVersion('session.v4.jsonl', '{"type":"turn/start"}\n').ok).toBe(false)
    expect(verifyReplayFixtureVersion('session.v4.jsonl', '{"type":"session","version":-1}\n').ok).toBe(false)
    expect(verifyReplayFixtureVersion('session.jsonl', '{"type":"session"}\n').ok).toBe(true)
    expect(verifyReplayFixtureVersion('session.v4.jsonl', '{"type":"session","version":4}\n\n').ok).toBe(true)
    expect(verifyReplayFixtureVersion('session.v4.jsonl', '[]').ok).toBe(false)
    expect(verifyReplayFixtureVersion('session.v4.jsonl', 'null').ok).toBe(false)
    expect(verifyReplayFixtureVersion('session.99999999999999999999.jsonl', '{"type":"session"}').ok).toBe(false)
    expect(headerOfSessionLog('')).toEqual({})
    expect(declaredChildrenCount(undefined)).toBe(0)
    expect(declaredChildrenCount({ session: { children: 'one' } })).toBe(1)
    expect(runSessionCtx([])).toEqual({ sessionIds: [], cwd: '' })
    expect(() => modelFromSessionLog('{"type":"session","version":4}\n{"type":"request/header","data":{}}')).toThrow()
    expect(() => tasksFromSessionLog('{"type":"user/message","data":{"source":{"kind":"system"},"content":[]}}\n{"type":"user/message","data":{}}')).toThrow()
    expect(webUrlFromPrompt('no web url')).toBe('')
    expect(splitDeliveryPlumbing('\n{"type":"agent/inbox/spliced","data":{"inserted":[]}}')).toEqual({ sequence: [], deliveries: [] })
    expect(normalizeReplayTimeContext('{bad "plugin:company/x"')).toBe('{bad "plugin:company/x"')
    expect(normalizeReplayTimeContext('{"type":"plugin:company/x","data":{}}')).toBe('{"type":"plugin:company/x","data":{}}')
    expect(firstTextDiff('a\nb', 'a\nb')).toContain('行尾差异')
    expect(firstTextDiff('a', 'a\nb')).toContain('"(缺)"')
    expect(firstTextDiff('a\nb', 'a')).toContain('"(缺)"')
    expect(charTextDiff('same', 'same')).toContain('首差@字符4')
  })

  it('diffWorkspaceSnapshots 判据：未变化为空、三类差异各报、前缀豁免生效', () => {
    const tree = (entries: Record<string, string>) => new Map(Object.entries(entries).map(([name, text]) => [name, Buffer.from(text)]))
    const before = tree({ 'readme.md': 'a', 'deliverables/m1/drafts/prd.md': 'x', '.dsh-company/bundle.json': 'u1' })

    // 未变化 = 空（含被豁免的宿主公司态变化）
    expect(diffWorkspaceSnapshots(before, tree({ 'readme.md': 'a', 'deliverables/m1/drafts/prd.md': 'x', '.dsh-company/bundle.json': 'u2' }), ['.dsh-company/'])).toEqual([])

    // 三类差异各自报出，且豁免前缀不参与
    expect(diffWorkspaceSnapshots(before, tree({ 'readme.md': 'b', 'deliverables/m1/extra.md': 'y' }), ['.dsh-company/']))
      .toEqual(['missing: deliverables/m1/drafts/prd.md', 'extra: deliverables/m1/extra.md', 'content: readme.md'])

    // 不传豁免时宿主公司态也被计入（默认严格）
    expect(diffWorkspaceSnapshots(before, tree({ 'readme.md': 'a', 'deliverables/m1/drafts/prd.md': 'x', '.dsh-company/bundle.json': 'u2' })))
      .toEqual(['content: .dsh-company/bundle.json'])
  })
})


// 负例留证 2026-12-21：BUG-867 —— 空会话数组/缺失实际会话曾被 judgeReplaySessions 放行。
describe('BUG-867：replay 空/缺会话 fail-closed', () => {
  it('BUG-867：双空、缺实际会话都报 difference', () => {
    expect(judgeReplaySessions([], [[{ type: 'turn/end' }]], 'full').length).toBeGreaterThan(0)
    expect(judgeReplaySessions([[{ type: 'turn/end' }]], [], 'presence').length).toBeGreaterThan(0)
    expect(judgeReplaySessions([], [], 'full').length).toBeGreaterThan(0)
  })
})
