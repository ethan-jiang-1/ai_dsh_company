import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  auditDeclaredVsObservedTools,
  auditDshLoopGuards,
  collectToolUsageByPreset,
  formatToolUsageMarkdown,
  loadReplayDeclaredToolsByPreset,
} from '../../tools/lib/session/tool-usage-audit.ts'

describe('Eval Wave 4 Slice 4A: session tool-usage frequency audit & DSH loop guards', () => {
  it('aggregates invocation frequencies per preset and preserves dependency-protected zero-call tools', () => {
    const usage = collectToolUsageByPreset({
      sessionRecordSets: [
        [
          { type: 'session', version: 4, id: 's1', agentPreset: 'cfo' },
          { type: 'tool/call', data: { name: 'read' } },
          { type: 'tool/call', data: { name: 'read' } },
          { type: 'tool/call', data: { name: 'request_signoff' } },
        ],
        [
          { type: 'session', version: 4, id: 's2', agentPreset: 'cfo' },
          { type: 'tool/call', data: { name: 'edit' } },
        ],
        [
          { type: 'session', version: 4, id: 's3', agentPreset: 'worker-researcher' },
          { type: 'tool/call', data: { name: 'web_search' } },
        ],
      ],
    })

    expect(usage.parsedSessions).toBe(3)
    expect(usage.byPreset.cfo?.sessions).toBe(2)
    expect(usage.byPreset.cfo?.tools).toEqual({ read: 2, edit: 1, request_signoff: 1 })

    const report = auditDeclaredVsObservedTools({
      declaredByPreset: {
        cfo: {
          schemaBytes: 42000,
          toolNames: ['read', 'edit', 'write', 'request_signoff', 'cordis_inspect_list', 'session_event_trace', 'create_goal'],
        },
        'worker-researcher': {
          schemaBytes: 18000,
          toolNames: ['web_search', 'read', 'cultivation_propose', 'present'],
        },
      },
      usageByPreset: usage.byPreset,
    })

    // Zero-call non-protected zombie plumbing tools are flagged as safe prune candidates
    expect(report.cfo?.safePruneCandidates).toEqual(['cordis_inspect_list', 'create_goal', 'session_event_trace'])
    // Dependency-protected core tool (`write`) stays out of safePruneCandidates even when zero calls in sample
    expect(report.cfo?.zeroCallTools).toContain('write')
    expect(report.cfo?.safePruneCandidates).not.toContain('write')

    // Support researcher flags inherited role tool `cultivation_propose`, protects `read` & `present`
    expect(report['worker-researcher']?.safePruneCandidates).toEqual(['cultivation_propose'])
    expect(formatToolUsageMarkdown(report)).toContain('| `cfo` | 2 | 7 | 3 | 4 | cordis_inspect_list, create_goal, session_event_trace | 42000 |')
  })

  it('verifies DSH base bundle repeat-tool-reminder and timeout-policy wiring across all presets', () => {
    const guards = auditDshLoopGuards(ROOT)
    expect(guards.issues).toEqual([])
    expect(guards.ok).toBe(true)
    expect(guards.baseGuards.timeoutPolicyPresent).toBe(true)
    expect(guards.baseGuards.repeatToolReminderThresholds).toEqual([3, 5, 8])
    expect(guards.presetsChecked.length).toBeGreaterThanOrEqual(6)

    const replayDeclared = loadReplayDeclaredToolsByPreset(ROOT)
    expect(Object.keys(replayDeclared)).toContain('ceo')
    expect(Object.keys(replayDeclared)).toContain('cfo')
    expect(Object.keys(replayDeclared)).toContain('vp-eng')
    expect(Object.keys(replayDeclared)).toContain('worker-researcher')
  })

  it('traverses on-disk jsonl/zstd sessions, handles missing dirs, and flags broken loop guards cleanly', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'tool-usage-audit-'))
    try {
      const sessRoot = join(tmp, 'sessions', 'proj-a')
      mkdirSync(join(sessRoot, 's1'), { recursive: true })
      mkdirSync(join(sessRoot, 's2'), { recursive: true })
      writeFileSync(join(sessRoot, 's1', 'lead.jsonl'), [
        JSON.stringify({ type: 'session', version: 4, id: 's1', agentPreset: 'cmo' }),
        JSON.stringify({ type: 'tool/call', data: { name: 'web_search' } }),
        '{not-valid-json',
      ].join('\n'))
      writeFileSync(join(sessRoot, 's2', 'session.v4.jsonl.zstd'), 'fake-zstd-bytes')
      writeFileSync(join(sessRoot, 'ignored.txt'), 'noise')

      // Without readZstd, .zstd file is counted in scannedFiles but skipped safely
      const noZstd = collectToolUsageByPreset({
        sessionDirs: [join(tmp, 'missing-dir'), sessRoot],
      })
      expect(noZstd.scannedFiles).toBe(2)
      expect(noZstd.parsedSessions).toBe(1)

      // With readZstd reader (and an unreadable throw case), both jsonl and zstd decode
      const withZstd = collectToolUsageByPreset({
        sessionDirs: [sessRoot],
        readZstd: () => JSON.stringify({ type: 'session', version: 4, id: 's2', agentPreset: 'coo' })
          + '\n'
          + JSON.stringify({ type: 'tool/call', data: { name: 'read' } }),
      })
      expect(withZstd.parsedSessions).toBe(2)
      expect(withZstd.byPreset.cmo?.tools).toEqual({ web_search: 1 })
      expect(withZstd.byPreset.coo?.tools).toEqual({ read: 1 })

      const throwZstd = collectToolUsageByPreset({
        sessionDirs: [sessRoot],
        readZstd: () => { throw new Error('zstd read boom') },
      })
      expect(throwZstd.parsedSessions).toBe(1)

      expect(loadReplayDeclaredToolsByPreset(join(tmp, 'no-such-root'))).toEqual({})

      // Sabotage loop guards on a synthetic repo root -> flags base, company-pack & preset issues
      const missingBase = auditDshLoopGuards(join(tmp, 'empty-root'))
      expect(missingBase.ok).toBe(false)
      expect(missingBase.issues[0]).toContain('Missing base cordis.patch.yml')

      const badRoot = join(tmp, 'bad-root')
      mkdirSync(join(badRoot, 'vendor/dsh/packages/bundle/base'), { recursive: true })
      mkdirSync(join(badRoot, 'packages/company-pack/presets/vp-sales'), { recursive: true })
      writeFileSync(join(badRoot, 'vendor/dsh/packages/bundle/base/cordis.patch.yml'), [
        '- insert:',
        '  - id: repeat',
        '    name: "@deepseek-ai/dsh-repeat-tool-reminder"',
        '    config:',
        '      thresholds: [1]',
      ].join('\n'))
      writeFileSync(join(badRoot, 'packages/company-pack/cordis.patch.yml'), [
        '- insert:',
        '  - id: bad-timeout',
        '    name: "@deepseek-ai/dsh-tool-call-timeout-policy"',
        '    disabled: true',
      ].join('\n'))
      writeFileSync(join(badRoot, 'packages/company-pack/presets/vp-sales/agent.cordis.yml'), [
        '- insert:',
        '  - id: p',
        '    name: "@deepseek-ai/dsh-agent-preset"',
        '    config:',
        '      id: vp-sales',
        '      plugins:',
        '        - id: g',
        '          name: cordis:group',
        '          config:',
        '            - id: dis',
        '              name: "@deepseek-ai/dsh-repeat-tool-reminder"',
        '              disabled: true',
        '            - id: web',
        '              name: "@deepseek-ai/dsh-tool-web"',
        '              config:',
        '                searchTimeoutMs: 0',
      ].join('\n'))

      const badGuards = auditDshLoopGuards(badRoot)
      expect(badGuards.ok).toBe(false)
      expect(badGuards.issues.some(i => i.includes('missing enabled @deepseek-ai/dsh-tool-call-timeout-policy'))).toBe(true)
      expect(badGuards.issues.some(i => i.includes('Invalid repeat-tool-reminder thresholds'))).toBe(true)
      expect(badGuards.issues.some(i => i.includes('must not disable'))).toBe(true)
      expect(badGuards.issues.some(i => i.includes('disables loop guard'))).toBe(true)
      expect(badGuards.issues.some(i => i.includes('unbounded/invalid tool-web'))).toBe(true)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-23：BUG-1061 —— tool-usage-audit 双计同目录 v3+v4 日志且漏审 group:true（非 cordis:group）组。
  it('BUG-1061：多代会话目录仅计最新一代且审计 group:true 组', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'tool-usage-audit-1061-'))
    try {
      const sDir = join(tmp, 'sessions', 's-multi')
      mkdirSync(sDir, { recursive: true })
      writeFileSync(join(sDir, 'session.v3.jsonl'), [
        JSON.stringify({ type: 'session', version: 3, id: 's-multi', agentPreset: 'cfo' }),
        JSON.stringify({ type: 'tool/call', data: { name: 'old_tool' } }),
      ].join('\n'))
      writeFileSync(join(sDir, 'session.v4.jsonl'), [
        JSON.stringify({ type: 'session', version: 4, id: 's-multi', agentPreset: 'cfo' }),
        JSON.stringify({ type: 'tool/call', data: { name: 'new_tool' } }),
      ].join('\n'))
      const usage = collectToolUsageByPreset({ sessionDirs: [join(tmp, 'sessions')] })
      expect(usage.scannedFiles).toBe(1)
      expect(usage.parsedSessions).toBe(1)
      expect(usage.byPreset.cfo?.tools).toEqual({ new_tool: 1 })

      const badRoot = join(tmp, 'repo')
      mkdirSync(join(badRoot, 'vendor/dsh/packages/bundle/base'), { recursive: true })
      mkdirSync(join(badRoot, 'packages/company-pack/presets/ceo'), { recursive: true })
      writeFileSync(join(badRoot, 'vendor/dsh/packages/bundle/base/cordis.patch.yml'), [
        '- insert:',
        '  - id: g',
        '    group: true',
        '    config:',
        '      - id: repeat',
        '        name: "@deepseek-ai/dsh-repeat-tool-reminder"',
        '        config:',
        '          thresholds: [3, 5]',
        '      - id: timeout',
        '        name: "@deepseek-ai/dsh-tool-call-timeout-policy"',
      ].join('\n'))
      writeFileSync(join(badRoot, 'packages/company-pack/presets/ceo/agent.cordis.yml'), [
        '- insert:',
        '  - id: g',
        '    group: true',
        '    config:',
        '      - id: dis',
        '        name: "@deepseek-ai/dsh-repeat-tool-reminder"',
        '        disabled: true',
      ].join('\n'))
      const res = auditDshLoopGuards(badRoot)
      expect(res.baseGuards.timeoutPolicyPresent).toBe(true)
      expect(res.baseGuards.repeatToolReminderThresholds).toEqual([3, 5])
      expect(res.issues.some(i => i.includes('Preset ceo disables loop guard'))).toBe(true)

      // 顶层替换行（非 insert 包裹）禁用 repeat-tool-reminder 也必须被拦住
      mkdirSync(join(badRoot, 'packages/company-pack'), { recursive: true })
      writeFileSync(join(badRoot, 'packages/company-pack/cordis.patch.yml'), [
        '- id: repeat-override',
        '  name: "@deepseek-ai/dsh-repeat-tool-reminder"',
        '  disabled: true',
      ].join('\n'))
      const resTop = auditDshLoopGuards(badRoot)
      expect(resTop.ok).toBe(false)
      expect(resTop.issues.some(i => i.includes('must not disable @deepseek-ai/dsh-repeat-tool-reminder'))).toBe(true)

      // 软链 session.v4.jsonl 必须被忽略
      const symDir = join(tmp, 'sessions', 's-sym')
      mkdirSync(symDir, { recursive: true })
      symlinkSync(join(sDir, 'session.v4.jsonl'), join(symDir, 'session.v4.jsonl'))
      const usageWithSym = collectToolUsageByPreset({ sessionDirs: [join(tmp, 'sessions')] })
      expect(usageWithSym.scannedFiles).toBe(1)

      // loadReplayDeclaredToolsByPreset 跳过坏 YAML 与无 initial 的 schema
      const badReplayRoot = join(tmp, 'bad-replay')
      mkdirSync(join(badReplayRoot, 'snapshots/replay/broken/replay'), { recursive: true })
      writeFileSync(join(badReplayRoot, 'snapshots/replay/broken/snapshot.yml'), 'agentPreset: ""\n')
      writeFileSync(join(badReplayRoot, 'snapshots/replay/broken/replay/tool-schemas.expected.json'), '{}')
      mkdirSync(join(badReplayRoot, 'snapshots/replay/badjson/replay'), { recursive: true })
      writeFileSync(join(badReplayRoot, 'snapshots/replay/badjson/snapshot.yml'), 'agentPreset: ceo\n')
      writeFileSync(join(badReplayRoot, 'snapshots/replay/badjson/replay/tool-schemas.expected.json'), '{not-json')
      expect(loadReplayDeclaredToolsByPreset(badReplayRoot)).toEqual({})

      // auditDshLoopGuards 报告无界 tool-web searchTimeoutMs 与缺失 guard
      const noGuardRoot = join(tmp, 'no-guard')
      mkdirSync(join(noGuardRoot, 'vendor/dsh/packages/bundle/base'), { recursive: true })
      mkdirSync(join(noGuardRoot, 'packages/company-pack/presets/ceo'), { recursive: true })
      writeFileSync(join(noGuardRoot, 'vendor/dsh/packages/bundle/base/cordis.patch.yml'), '- insert: []\n')
      writeFileSync(join(noGuardRoot, 'packages/company-pack/presets/ceo/agent.cordis.yml'), [
        '- insert:',
        '  - id: web',
        '    name: "@deepseek-ai/dsh-tool-web"',
        '    config:',
        '      searchTimeoutMs: 999999',
      ].join('\n'))
      const ngRes = auditDshLoopGuards(noGuardRoot)
      expect(ngRes.ok).toBe(false)
      expect(ngRes.issues.some(i => i.includes('missing enabled'))).toBe(true)
      expect(ngRes.issues.some(i => i.includes('searchTimeoutMs'))).toBe(true)
    } finally {
      rmSync(tmp, { recursive: true, force: true })
    }
  })
})
