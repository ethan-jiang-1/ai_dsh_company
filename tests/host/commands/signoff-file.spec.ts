import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { registerSignoffTool } from '../../../packages/company-pack/src/host/commands/signoff-tool.ts'

const roots: string[] = []
afterEach(() => {
  while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true })
})

interface CapturedSignoff {
  readonly name: string
  execute(args: unknown, exec: unknown): Promise<{ decision: string; note: string }>
}

function isCapturedSignoff(value: unknown): value is CapturedSignoff {
  return typeof value === 'object' && value !== null
    && (value as { readonly name?: unknown }).name === 'request_signoff'
    && typeof (value as { readonly execute?: unknown }).execute === 'function'
}

function harness() {
  const root = mkdtempSync(join(tmpdir(), 'dsh-signoff-file-'))
  roots.push(root)
  const workspace = join(root, 'company-workspace')
  mkdirSync(join(workspace, '.dsh-company'), { recursive: true })
  const registered: unknown[] = []
  const ctx = new Context()
  Object.assign(ctx, {
    tools: { register: (definition: unknown) => { registered.push(definition); return () => {} } },
    approval: { request: async () => 'allowed-once' },
  })
  registerSignoffTool(ctx, { workspace })
  const signoff = registered.find(isCapturedSignoff)
  if (signoff === undefined) throw new Error('request_signoff not registered')
  return { workspace, signoff }
}

function agentCtx(preset: string): unknown {
  return {
    get: (name: string) => name === 'agentPresets' ? { composedPreset: () => preset } : undefined,
  }
}

describe('request_signoff → signoffs/<role>.md', () => {
  it('Given CFO 根会话签批 allowed-once，Then 写 signoffs/cfo.md 且含决定与摘要', async () => {
    const { workspace, signoff } = harness()
    const result = await signoff.execute(
      { line: '毛利线双签', summary: '报价低于底线' },
      {
        agent: { ctx: agentCtx('cfo') },
        cwd: workspace,
        signal: new AbortController().signal,
        callId: 'call-1',
      },
    )
    expect(result.decision).toBe('allowed-once')
    const file = join(workspace, '.dsh-company', 'signoffs', 'cfo.md')
    expect(existsSync(file)).toBe(true)
    const text = readFileSync(file, 'utf8')
    expect(text).toContain('# Signoff record · cfo')
    expect(text).toContain('- decision: allowed-once')
    expect(text).toContain('- line: 毛利线双签')
    expect(text).toContain('- summary: 报价低于底线')
  })

  it('Given 非公司角色会话，Then 不写 signoffs 文件', async () => {
    const { workspace, signoff } = harness()
    await signoff.execute(
      { line: 'X', summary: 'Y' },
      {
        agent: { ctx: agentCtx('worker') },
        cwd: workspace,
        signal: new AbortController().signal,
      },
    )
    expect(existsSync(join(workspace, '.dsh-company', 'signoffs', 'worker.md'))).toBe(false)
  })
})
