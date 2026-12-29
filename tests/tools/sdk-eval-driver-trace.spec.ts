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
    const fakeApiKey = ['sk', '1234567890abcdef'].join('-')
    const authScheme = ['Bea', 'rer'].join('')
    const fakeBearer = ['eyJhbGci', 'OiJIUzI1NiJ9'].join('')
    const leadRecords = [
      { type: 'session', id: 'lead-1', agentPreset: 'ceo' },
      {
        type: 'tool/call',
        seq: 1,
        data: {
          name: 'init_motion',
          arguments: { slug: 'diag-addon', productType: 'business-software', apiKey: fakeApiKey },
        },
      },
      {
        type: 'tool/result',
        seq: 2,
        data: {
          message: {
            isError: true,
            content: `failed calling https://example.invalid/x?token=SECRET999 with ${authScheme} ${fakeBearer}`,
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

  it('handles unserializable objects, JSON string args, turn/end, closeError, and ok results', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sdk-trace-edge-'))
    dirs.push(dir)
    const cyclic: Record<string, unknown> = {}
    cyclic.self = cyclic
    const events = extractFailureTraceEvents(
      [
        { type: 123 },
        { type: 'unrelated/event' },
        { type: 'tool/call', arguments: { slug: 'direct-rec' } },
        { type: 'tool/call', data: { name: 'glob', arguments: JSON.stringify({ pattern: '**/*.md' }) } },
        { type: 'tool/call', data: { name: 'raw', arguments: '{not-json' } },
        { type: 'tool/call', data: { name: 'empty', arguments: {} } },
        { type: 'tool/call', data: { name: 'arr', arguments: [1, 2] } },
        { type: 'tool/call', data: { name: 'noargs' } },
        { type: 'tool/result', data: { message: { isError: false, content: 'ok' } } },
        { type: 'tool/result', isError: true, content: cyclic },
        { type: 'turn/end', data: { stopReason: { kind: 'timeout' } } },
        { type: 'error', data: {} },
      ],
      [{ records: [{ type: 'subagent/spawn', data: { name: 'kid' } }] }],
    )
    expect(events.find(e => e.toolName === 'glob')?.argSummary).toContain('pattern=**/*.md')
    expect(events.find(e => e.toolName === 'raw')?.argSummary).toBe('{not-json')
    expect(events.find(e => e.toolName === 'empty')?.argSummary).toBe('')
    expect(events.find(e => e.toolName === 'arr')?.argSummary).toBe('[1,2]')
    expect(events.find(e => e.toolName === 'noargs')?.argSummary).toBeUndefined()
    expect(events.find(e => e.type === 'tool/result' && e.ok === true)).toBeDefined()
    expect(events.find(e => e.type === 'tool/result' && e.ok === false)?.errorSnippet).toBe('<unserializable>')
    expect(events.find(e => e.type === 'turn/end')?.errorSnippet).toContain('timeout')
    expect(events.find(e => e.type === 'error')?.errorSnippet).toBeUndefined()
    expect(events.find(e => e.sessionId === 'child')?.type).toBe('subagent/spawn')

    const outPath = writeFailureTraceArtifact({
      traceDir: dir,
      caseId: 'edge case/1',
      preset: 'ceo',
      trialIndex: 2,
      model: 'm',
      provider: 'p',
      wallMs: 1000,
      error: 'timeout',
      closeError: 'close failed',
      sessionTree: summarizeSessionTree([], []),
      afterFiles: ['b.md', 'a.md'],
      finalText: '',
      leadRecords: [],
      childEntries: [],
    })
    const parsed = JSON.parse(readFileSync(outPath, 'utf8')) as FailureTracePayload
    expect(parsed.closeError).toBe('close failed')
    expect(parsed.afterFiles).toEqual(['a.md', 'b.md'])
  })

  it('redacts POSIX and Windows home paths cleanly via feedback-trace sanitizeTraceValue', async () => {
    const { sanitizeTraceValue, scanSessionFeedbackDrafts } = await import('../../tools/lib/eval/feedback-trace.ts')
    const posixHome = `/${['Users', 'alice'].join('/')}/`
    const winHome = ['C:', 'Users', 'alice'].join('\\') + '\\'
    expect(sanitizeTraceValue(posixHome)).toBe('<home>')
    expect(sanitizeTraceValue(`${posixHome}work/.dsh-company/a.md`)).toBe('.dsh-company/a.md')
    expect(sanitizeTraceValue(winHome)).toBe('<home>')
    expect(sanitizeTraceValue(`${winHome}docs\\x.md`)).toContain('<home>/')
    expect(scanSessionFeedbackDrafts({ dshHome: join(tmpdir(), 'missing-dsh-home-trace-test') })).toEqual({
      scannedSessions: 0,
      matchedSessions: 0,
      drafts: [],
    })
  })

  it('R4-W0: builds valid Cordis YAML patch disabling tool-web and pinning single-quoted baseUrl without touching vendor/dsh', async () => {
    const { createRequire } = await import('node:module')
    const { buildDisableWebToolsPatch } = await import('../../tools/lib/eval/eval-isolation.ts')
    const requireVendor = createRequire(join(process.cwd(), 'vendor/dsh/package.json'))
    const yaml = requireVendor('js-yaml') as {
      load(src: string, opts?: { schema?: unknown }): unknown
      DEFAULT_SCHEMA: { extend(types: unknown[]): unknown }
      Type: new (tag: string, opts: { kind: string; construct: (data: unknown) => string }) => unknown
    }
    const schema = yaml.DEFAULT_SCHEMA.extend([
      new yaml.Type('tag:yaml.org,2002:js', { kind: 'scalar', construct: (data: unknown) => String(data) }),
    ])
    const profilePkg = join(tmpdir(), "mock-profile's", 'package.json')
    const patch = buildDisableWebToolsPatch(process.cwd(), 'ceo', profilePkg)
    expect(patch).toBeDefined()
    expect(patch).not.toMatch(/^- insert:/m)
    expect(patch).not.toMatch(/new URL\([^)]*,\s*baseUrl\)/)
    const parsed = yaml.load(patch!, { schema }) as Array<{
      id: string
      config: { plugins: Array<{ id: string; disabled?: boolean }> }
    }>
    expect(parsed).toHaveLength(1)
    expect(parsed[0]?.id).toBe('preset-ceo')
    const toolWeb = parsed[0]?.config.plugins.find(p => p.id === 'tool-web')
    expect(toolWeb?.disabled).toBe(true)
    expect(buildDisableWebToolsPatch(process.cwd(), 'nonexistent-preset', profilePkg)).toBeUndefined()

    const tmpRoot = mkdtempSync(join(tmpdir(), 'eval-iso-'))
    dirs.push(tmpRoot)
    const { mkdirSync, writeFileSync } = await import('node:fs')
    const noWebDir = join(tmpRoot, 'packages/company-pack/presets/no-web')
    mkdirSync(noWebDir, { recursive: true })
    writeFileSync(join(noWebDir, 'agent.cordis.yml'), '- insert:\n    - id: preset-no-web\n      config:\n        plugins: []\n')
    expect(buildDisableWebToolsPatch(tmpRoot, 'no-web', profilePkg)).toBeUndefined()

    const noInsertDir = join(tmpRoot, 'packages/company-pack/presets/no-insert')
    mkdirSync(noInsertDir, { recursive: true })
    writeFileSync(join(noInsertDir, 'agent.cordis.yml'), '- id: tool-web\n')
    expect(buildDisableWebToolsPatch(tmpRoot, 'no-insert', profilePkg)).toBeUndefined()

    const withDisabledDir = join(tmpRoot, 'packages/company-pack/presets/with-disabled')
    mkdirSync(withDisabledDir, { recursive: true })
    writeFileSync(
      join(withDisabledDir, 'agent.cordis.yml'),
      [
        '- insert:',
        '    - id: preset-with-disabled',
        '      config:',
        '        plugins:',
        '          - id: tool-web',
        '            # existing toggle overridden',
        '            disabled: false',
        '            config:',
        '              fetch: true',
        '          # comment before dedent',
        '          - id: next-plugin',
        '        extraKey: true',
        '',
      ].join('\n'),
    )
    const patched = buildDisableWebToolsPatch(tmpRoot, 'with-disabled', profilePkg) ?? ''
    expect(patched).toContain('disabled: true')
    expect(patched).not.toContain('disabled: false')
    expect(patched).toContain('- id: next-plugin')

    const dedentOnlyDir = join(tmpRoot, 'packages/company-pack/presets/dedent-only')
    mkdirSync(dedentOnlyDir, { recursive: true })
    writeFileSync(
      join(dedentOnlyDir, 'agent.cordis.yml'),
      [
        '- insert:',
        '    - id: preset-dedent-only',
        '      config:',
        '        plugins:',
        '          - id: tool-web',
        '            config:',
        '              fetch: true',
        '',
        '        extraKey: true',
        '',
      ].join('\n'),
    )
    const dedented = buildDisableWebToolsPatch(tmpRoot, 'dedent-only', profilePkg) ?? ''
    expect(dedented).toContain('disabled: true')
    expect(dedented).toContain('extraKey: true')
  })
})
