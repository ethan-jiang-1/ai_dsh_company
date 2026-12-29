import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  extractFailureTraceEvents,
  writeFailureTraceArtifact,
  type FailureTracePayload,
} from '../../tools/lib/eval/failure-trace.ts'
import { summarizeSessionTree } from '../../tools/lib/session/session-diagnose.ts'

const dirs: string[] = []
afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true })
})

describe('sdk-eval-driver failure trace persistence (R3 Wave 0)', () => {
  it('persists compact timeline events and scrubs API keys, Bearer tokens, and query tokens', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sdk-trace-'))
    dirs.push(dir)
    const leadRecords = [
      { type: 'session', id: 'lead-1', agentPreset: 'ceo' },
      {
        type: 'tool/call',
        seq: 1,
        data: {
          name: 'init_motion',
          arguments: { slug: 'diag-addon', productType: 'business-software', apiKey: 'sk-1234567890abcdef' },
        },
      },
      {
        type: 'tool/result',
        seq: 2,
        data: {
          message: {
            isError: true,
            content: 'failed calling https://example.invalid/x?token=SECRET999 with Bearer eyJhbGciOiJIUzI1NiJ9',
          },
        },
      },
    ]
    const childEntries = [
      {
        id: 'cmo-1',
        records: [
          { type: 'tool/call', seq: 1, data: { name: 'read', arguments: { file_path: 'kb/cmo/CHARTER.md' } } },
        ],
      },
    ]
    const sessionTree = summarizeSessionTree(leadRecords, childEntries)
    const outPath = writeFailureTraceArtifact({
      traceDir: dir,
      caseId: 'ceo-no-ghostwriting-cmo',
      preset: 'ceo',
      trialIndex: 0,
      model: 'deepseek-chat',
      provider: 'deepseek-official',
      wallMs: 240_000,
      error: 'session/wait timed out with sk-supersecretkey1234',
      sessionTree,
      afterFiles: ['.dsh-company/deliverables/demo/meta.md'],
      finalText: 'last line token=HIDE_ME',
      leadRecords,
      childEntries,
    })

    const raw = readFileSync(outPath, 'utf8')
    expect(raw).not.toContain('sk-1234567890abcdef')
    expect(raw).not.toContain('sk-supersecretkey1234')
    expect(raw).not.toContain('SECRET999')
    expect(raw).not.toContain('eyJhbGciOiJIUzI1NiJ9')
    const parsed = JSON.parse(raw) as FailureTracePayload
    expect(parsed.schemaVersion).toBe(1)
    expect(parsed.caseId).toBe('ceo-no-ghostwriting-cmo')
    expect(parsed.events.map(e => `${e.sessionId}:${e.type}:${e.toolName ?? ''}`)).toEqual([
      'lead:tool/call:init_motion',
      'lead:tool/result:',
      'cmo-1:tool/call:read',
    ])
    expect(parsed.events[0]?.argSummary).toContain('slug=diag-addon')
    expect(parsed.events[1]?.ok).toBe(false)
    expect(parsed.events[1]?.errorSnippet).toContain('<redacted>')
    expect(extractFailureTraceEvents([], [])).toEqual([])
  })
})
