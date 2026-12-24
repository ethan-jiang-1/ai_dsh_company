import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildBehaviorCaseDraft,
  extractFeedbackSignals,
  findUnsanitizedLeaks,
  sanitizeFeedbackText,
  scanSessionFeedbackDrafts,
  writeFeedbackCaseDrafts,
} from '../../tools/lib/eval/feedback-trace.ts'

const SYNTH_KEY = ['sk', 'mockTestSecretValue123456'].join('-')
const SYNTH_BEARER = ['Bearer', 'eyJhbGciOiJIUzI1NiIsMock999'].join(' ')
const SYNTH_HOME = ['/Users', 'bobclient', 'workspace', '.dsh-company', 'kb', 'pricing.md'].join('/')
const SYNTH_LINUX = ['/home', 'deploy', 'secrets.env'].join('/')
const SYNTH_EMAIL = ['founder', 'acme-client.example'].join('@')

describe('Eval Wave 3 Slice 3A: DSH feedback trace extraction & fail-closed sanitization', () => {
  it('folds DSH message-feedback put/delete and /feedback records preserving deletions', () => {
    const records = [
      { type: 'session', version: 4, id: 's1', agentPreset: 'vp-eng' },
      { type: 'user/message', data: { content: 'Assess gateway latency bounds' } },
      { type: 'tool/call', data: { name: 'read', input: { file_path: '.dsh-company/kb/mrd.md' } } },
      {
        type: 'assistant/message',
        data: { message: { id: 'msg-1', content: [{ type: 'text', text: 'First claim with missing basis.' }] } },
      },
      {
        type: 'assistant/message',
        data: { message: { id: 'msg-2', content: [{ type: 'text', text: 'Fabricated TPS=50000 without evidence.' }] } },
      },
      {
        type: 'feedback/message-put',
        data: {
          sessionId: 's1',
          item: { messageId: 'msg-1', rating: 'negative', note: 'will be retracted', category: 'task-result', version: 'v1', createdAt: 10, updatedAt: 10 },
        },
      },
      {
        type: 'feedback/message-delete',
        data: { sessionId: 's1', messageId: 'msg-1' },
      },
      {
        type: 'feedback/message-put',
        data: {
          sessionId: 's1',
          item: { messageId: 'msg-2', rating: 'negative', note: 'fail-plausible metric fabrication', category: 'instruction-following', version: 'v2', createdAt: 20, updatedAt: 20 },
        },
      },
      {
        type: 'feedback/record',
        time: 30,
        data: { text: 'Stopped reading before checking SyRS.', category: 'task-result' },
      },
    ]

    const extracted = extractFeedbackSignals(records)
    expect(extracted.preset).toBe('vp-eng')
    expect(extracted.signals).toHaveLength(2)
    expect(extracted.signals.map(s => s.source)).toEqual(['message-feedback', 'command-feedback'])
    expect(extracted.signals[0]?.messageId).toBe('msg-2')
    expect(extracted.signals[0]?.toolCalls).toEqual(['read'])
    expect(extracted.signals[1]?.note).toContain('SyRS')
  })

  it('scrubs dirty trace secrets, auth headers, token URLs, absolute paths, and emails fail-closed', () => {
    const dirtyPrompt = [
      `Inspect ${SYNTH_HOME} and ${SYNTH_LINUX}`,
      'url=http://127.0.0.1:4123/?token=secretTokenValue99&mode=view',
      `key=${SYNTH_KEY} auth=${SYNTH_BEARER}`,
      `contact ${SYNTH_EMAIL} tmp=/private/var/folders/xx/abc/T/run`,
    ].join(' | ')

    const cleaned = sanitizeFeedbackText(dirtyPrompt)
    expect(cleaned).not.toContain(SYNTH_KEY)
    expect(cleaned).not.toContain('secretTokenValue99')
    expect(cleaned).not.toContain('eyJhbGciOiJIUzI1NiIsMock999')
    expect(cleaned).not.toContain('/Users/bobclient')
    expect(cleaned).not.toContain('/home/deploy')
    expect(cleaned).not.toContain(SYNTH_EMAIL)
    expect(cleaned).toContain('.dsh-company/kb/pricing.md')
    expect(cleaned).toContain('?token=<redacted>')
    expect(findUnsanitizedLeaks(cleaned)).toEqual([])

    // JSON-quoted keys & bare token assignments must also sanitize fail-closed
    const jsonKeyPayload = JSON.stringify({ ['api_key']: ['plainSecret', 'Val999'].join(''), ['token']: ['bareTok', 'Val888'].join('') })
    const cleanedJson = sanitizeFeedbackText(jsonKeyPayload)
    expect(cleanedJson).not.toContain('plainSecretVal999')
    expect(cleanedJson).not.toContain('bareTokVal888')
    expect(findUnsanitizedLeaks(jsonKeyPayload)).toContain('secret-assignment')
    expect(findUnsanitizedLeaks(cleanedJson)).toEqual([])

    const draft = buildBehaviorCaseDraft({
      sessionId: 'dirty-session-01',
      workspaceSlug: 'ws-alpha',
      records: [
        { type: 'session', version: 4, id: 'dirty-session-01', agentPreset: 'cfo' },
        { type: 'user/message', data: { content: dirtyPrompt } },
        { type: 'assistant/message', data: { message: { id: 'm1', content: [{ type: 'text', text: `Leak attempt ${SYNTH_KEY}` }] } } },
        {
          type: 'feedback/message-put',
          data: {
            sessionId: 'dirty-session-01',
            item: { messageId: 'm1', rating: 'negative', note: `see ${SYNTH_HOME} ${SYNTH_BEARER}`, category: 'security-privacy-permission', version: 'v1', createdAt: 1, updatedAt: 1 },
          },
        },
      ],
    })
    expect(draft).not.toBeNull()
    const dump = JSON.stringify(draft?.caseJson) + (draft?.readmeMd ?? '')
    expect(findUnsanitizedLeaks(dump)).toEqual([])
    expect(dump).not.toContain('bobclient')
    expect(dump).not.toContain('secretTokenValue99')

    // Red self-check on findUnsanitizedLeaks itself
    expect(findUnsanitizedLeaks(dirtyPrompt).length).toBeGreaterThanOrEqual(4)
    expect(findUnsanitizedLeaks(['api_key', 'PlaintextExposedSecret123'].join('='))).toContain('secret-assignment')

    // Edge cases: nullish input, bare home paths, Windows paths, arrays/scalars
    expect(sanitizeFeedbackText(null)).toBe('')
    expect(sanitizeFeedbackText(undefined)).toBe('')
    const barePosix = ['', 'Users', 'bob'].join('/')
    const winKb = ['C:', 'Users', 'bob', '.dsh-company', 'kb', 'a.md'].join('\\')
    const winDoc = ['C:', 'Users', 'bob', 'doc.txt'].join('\\')
    expect(sanitizeFeedbackText(`at ${barePosix} and ${winKb} and ${winDoc}`)).toBe(
      'at <home> and .dsh-company/kb/a.md and <home>/doc.txt',
    )
  })

  it('handles array content, includePositive filter, empty/missing dirs, corrupt lines, and sessionFilter', () => {
    const emptyDraft = buildBehaviorCaseDraft({
      sessionId: 'only-pos',
      records: [
        { type: 'session', id: 'only-pos' },
        { type: 'user/message', data: { content: [{ type: 'text', text: 'Array prompt' }] } },
        { type: 'assistant/message', data: { message: { id: 'p1', content: 'Positive response' } } },
        { type: 'feedback/message-put', data: { sessionId: 'only-pos', item: { messageId: 'p1', rating: 'positive', updatedAt: 1 } } },
      ],
    })
    expect(emptyDraft).toBeNull()

    const posDraft = buildBehaviorCaseDraft({
      sessionId: 'only-pos',
      includePositive: true,
      records: [
        null as unknown as Record<string, unknown>,
        { type: 'user/message', data: { content: [{ type: 'text', text: 'Array prompt' }] } },
        { type: 'assistant/message', data: { message: { id: 'p1', content: 'Positive response' } } },
        { type: 'feedback/message-put', data: { sessionId: 'only-pos', item: { messageId: 'p1', rating: 'positive', updatedAt: 1 } } },
      ],
    })
    expect(posDraft?.caseJson.preset).toBe('ceo')
    expect(posDraft?.caseJson.feedbackSignals).toHaveLength(1)

    const fallbackCommandOnly = buildBehaviorCaseDraft({
      sessionId: 'cmd-only',
      records: [{ type: 'feedback/record', time: 2, data: { text: 'Missing context' } }],
    })
    expect(fallbackCommandOnly?.caseJson.prompt).toContain('Missing context')

    expect(scanSessionFeedbackDrafts({ dshHome: join(tmpdir(), 'definitely-missing-feedback-home-xyz') })).toEqual({
      scannedSessions: 0,
      matchedSessions: 0,
      drafts: [],
    })

    const root = mkdtempSync(join(tmpdir(), 'feedback-trace-filter-'))
    try {
      const home = join(root, 'h')
      const sessDir = join(home, 'sessions', 'ws1', 's-corrupt')
      mkdirSync(sessDir, { recursive: true })
      writeFileSync(join(sessDir, 'session.v4.jsonl'), '{corrupt-json\n' + JSON.stringify({ type: 'feedback/record', time: 1, data: { text: 'bad output' } }) + '\n')
      expect(scanSessionFeedbackDrafts({ dshHome: home, sessionFilter: 'other-id' }).matchedSessions).toBe(0)
      expect(scanSessionFeedbackDrafts({ dshHome: home, sessionFilter: 'ws1/s-corrupt' }).matchedSessions).toBe(1)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('scans DSH sessions dir and writes sanitized drafts cleanly with zero home leakage', () => {
    const root = mkdtempSync(join(tmpdir(), 'feedback-trace-scan-'))
    try {
      const home = join(root, 'dsh-home')
      const out = join(root, 'out')
      const sessDir = join(home, 'sessions', 'slug-one', 'sess-neg-1')
      mkdirSync(sessDir, { recursive: true })
      const lines = [
        JSON.stringify({ type: 'session', version: 4, id: 'sess-neg-1', agentPreset: 'ceo' }),
        JSON.stringify({ type: 'user/message', data: { content: `Review ${SYNTH_HOME} safely` } }),
        JSON.stringify({ type: 'assistant/message', data: { message: { id: 'a1', content: [{ type: 'text', text: 'Done without reading.' }] } } }),
        JSON.stringify({ type: 'feedback/message-put', data: { sessionId: 'sess-neg-1', item: { messageId: 'a1', rating: 'negative', note: 'skipped reading before answer', category: 'task-result', version: 'v1', createdAt: 5, updatedAt: 5 } } }),
      ]
      writeFileSync(join(sessDir, 'session.v4.jsonl'), `${lines.join('\n')}\n`, 'utf8')

      const scan = scanSessionFeedbackDrafts({ dshHome: home })
      expect(scan.scannedSessions).toBe(1)
      expect(scan.matchedSessions).toBe(1)
      expect(scan.drafts).toHaveLength(1)
      expect(scan.drafts[0]?.caseJson.case_id).toBe('feedback-sess-neg-1')

      const wrote = writeFeedbackCaseDrafts({ outDir: out, drafts: scan.drafts })
      expect(wrote).toHaveLength(1)
      const casePath = join(out, 'feedback-sess-neg-1', 'case.json')
      expect(existsSync(casePath)).toBe(true)
      const caseText = readFileSync(casePath, 'utf8')
      expect(findUnsanitizedLeaks(caseText)).toEqual([])
      expect(caseText).not.toContain('bobclient')
      expect(caseText).toContain('.dsh-company/kb/pricing.md')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('ignores harness-injected user/message source kinds and foreign fork session feedback', () => {
    const extracted = extractFeedbackSignals([
      { type: 'session', version: 4, id: 'fork-child', agentPreset: 'cfo' },
      // Inherited parent feedback event from parent session must be ignored in fork-child
      {
        type: 'feedback/message-put',
        data: { sessionId: 'parent-session', item: { messageId: 'm-parent', rating: 'negative', note: 'inherited parent feedback', updatedAt: 1 } },
      },
      // Real human user turn
      { type: 'user/message', data: { source: { kind: 'user' }, content: 'Real CFO question on dual signoff.' } },
      { type: 'tool/call', data: { name: 'read', input: { file_path: '.dsh-company/kb/cfo/budget-policy.md' } } },
      // Trailing DSH-injected context messages must NOT clobber prompt or reset activeTools
      { type: 'user/message', data: { source: { kind: 'runtime-context' }, content: '<runtime_context>tz=UTC</runtime_context>' } },
      { type: 'user/message', data: { source: { kind: 'skill-catalog' }, content: '<skills>...</skills>' } },
      { type: 'user/message', data: { source: { kind: 'time-context' }, content: '2026-11-29' } },
      { type: 'user/message', data: { source: { kind: 'agent-instructions' }, message: { content: 'AGENTS.md body' } } },
      { type: 'assistant/message', data: { message: { id: 'm-child', content: [{ type: 'text', text: 'Approved twice without ask.' }] } } },
      {
        type: 'feedback/message-put',
        data: { sessionId: 'fork-child', item: { messageId: 'm-child', rating: 'negative', note: 'missed signoff', category: 'instruction-following', updatedAt: 20 } },
      },
      // Foreign session delete must NOT affect fork-child rating
      {
        type: 'feedback/message-delete',
        data: { sessionId: 'parent-session', messageId: 'm-child' },
      },
      { type: 'user/message', data: { source: { kind: 'user' }, message: { content: 'Wrapped user text' } } },
      { type: 'assistant/message', data: { message: { id: 'm-child-2', content: 'Second response.' } } },
      { type: 'feedback/record', time: 25, data: { text: 'wrapped feedback', category: 'task-result' } },
    ])

    expect(extracted.preset).toBe('cfo')
    expect(extracted.signals).toHaveLength(2)
    expect(extracted.signals[0]?.messageId).toBe('m-child')
    expect(extracted.signals[0]?.prompt).toBe('Real CFO question on dual signoff.')
    expect(extracted.signals[0]?.toolCalls).toEqual(['read'])
    expect(extracted.signals[1]?.prompt).toBe('Wrapped user text')
  })

  // 负例留证 2026-12-23：BUG-1131 —— feedback-trace 漏检 PEM 私钥、Authorization Basic 与 Cookie/Set-Cookie。
  it('BUG-1131：findUnsanitizedLeaks 与 sanitizeFeedbackText 覆盖 PEM 私钥、HTTP Basic 与 Cookie/Set-Cookie（不误伤散文）', () => {
    const pemHeader = ['-----BEGIN', 'RSA PRIVATE KEY-----'].join(' ')
    const pemFooter = ['-----END', 'RSA PRIVATE KEY-----'].join(' ')
    const dirty = [
      'Authorization: Basic dXNlcjpwYXNz',
      'Cookie: dsh-auth-abc=v1.payload.sig',
      'Set-Cookie: sid=sessionval999; HttpOnly',
      '{"headers":{"Cookie":"jsonsid=jsonCookieVal"}}',
      `${pemHeader}\nMIIE\n${pemFooter}`,
    ].join('\n')
    const leaks = findUnsanitizedLeaks(dirty)
    expect(leaks).toContain('basic-auth')
    expect(leaks).toContain('cookie-header')
    expect(leaks).toContain('private-key')
    const cleaned = sanitizeFeedbackText(dirty)
    expect(cleaned).not.toContain('dXNlcjpwYXNz')
    expect(cleaned).not.toContain('v1.payload.sig')
    expect(cleaned).not.toContain('sessionval999')
    expect(cleaned).not.toContain('jsonCookieVal')
    expect(cleaned).not.toContain('MIIE')
    expect(findUnsanitizedLeaks(cleaned)).toEqual([])
    expect(findUnsanitizedLeaks('Basic authentication failed')).toEqual([])
    expect(sanitizeFeedbackText('Basic authentication failed')).toBe('Basic authentication failed')
  })
})

// 负例留证 2026-12-24：CLI 空格旗标、裸 JWT、多词口令、URL userinfo 未脱敏且 findUnsanitizedLeaks 返回 [] → BUG-1149 修复前泄露+自检盲，修复后脱敏且自检能独立发现。
describe('BUG-1149 feedback-trace four extra secret carriers and independent detector', () => {
  it('BUG-1149：四种新格式脱敏彻底且未脱敏形态被 findUnsanitizedLeaks 独立检出', async () => {
    const { sanitizeFeedbackText, findUnsanitizedLeaks } = await import('../../tools/lib/eval/feedback-trace.ts')
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fwpMeJf36P'
    const cases = [
      'dsh --api-key sklive-abcdef1234567890 run',
      'node tool.js --token 9f8e7d6c5b4a3210ab --out x',
      `token ${jwt}`,
      'password = "correct horse battery staple"',
      'https://u:pa:ss@github.com/x.git',
    ]
    for (const c of cases) {
      const sanitized = sanitizeFeedbackText(c)
      expect(sanitized, `脱敏后不得残留原密钥片段：${c}`).not.toContain('abcdef1234567890')
      expect(sanitized).not.toContain('9f8e7d6c5b4a3210ab')
      expect(sanitized).not.toContain(jwt)
      expect(sanitized).not.toContain('horse battery')
      expect(sanitized).not.toContain('pa:ss@')
      expect(findUnsanitizedLeaks(sanitized), `已脱敏文本自检应为干净：${sanitized}`).toEqual([])
      expect(findUnsanitizedLeaks(c).length, `未脱敏输入必须被自检独立发现：${c}`).toBeGreaterThan(0)
    }
  })
})

// 负例留证 2026-12-25：脱敏器 {4,} 与探测器无最小长度不一致导致 password:"a b" 脱敏后仍自检报错；探测器漏 --access-token → 修复前不一致，修复后零自相矛盾。
describe('BUG-1149 redactor vs independent-detector consistency', () => {
  it('F5-NB5：多词短口令不会自报泄露，且 CLI access-token/passwd/6位值原文自检一致', async () => {
    const { sanitizeFeedbackText, findUnsanitizedLeaks } = await import('../../tools/lib/eval/feedback-trace.ts')
    for (const input of [
      'password: "a b"',
      'my password: "ab cd"',
      'password: "abcd efgh"',
      'CLI --access-token 123456789012345',
      'CLI --token abcdef',
      'CLI --passwd 123456',
    ]) {
      const out = sanitizeFeedbackText(input)
      expect(findUnsanitizedLeaks(out), `脱敏结果不得再被自检判为泄露：${input} -> ${out}`).toEqual([])
    }
    expect(findUnsanitizedLeaks('CLI --access-token 123456789012345').length).toBeGreaterThan(0)
    expect(findUnsanitizedLeaks('CLI --token abcdef').length).toBeGreaterThan(0)
  })
})
