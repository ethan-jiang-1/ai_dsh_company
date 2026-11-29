import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.mjs'
import {
  auditDeclaredVsObservedTools,
  auditDshLoopGuards,
  collectToolUsageByPreset,
  formatToolUsageMarkdown,
  loadReplayDeclaredToolsByPreset,
} from '../../tools/lib/session/tool-usage-audit.mjs'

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
})
