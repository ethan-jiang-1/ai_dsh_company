import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import { registerValidateDeliverableTool } from '../../../packages/company-pack/src/host/commands/validate-deliverable-tool.ts'

interface ToolDef {
  readonly name: string
  readonly output?: {
    render(args: unknown, value: { ok: boolean; reason?: string }): readonly { readonly type: string; readonly text: string }[]
  }
  execute(args: { path: string }, exec: unknown): Promise<{ ok: boolean; reason?: string }>
}

const dirs: string[] = []
afterEach(() => { while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true }) })

function setup(): ToolDef {
  let captured: ToolDef | undefined
  const ctx = new Context()
  Object.assign(ctx, {
    tools: {
      register(def: ToolDef) {
        if (def.name === 'validate_deliverable') captured = def
        return () => {}
      },
    },
  })
  registerValidateDeliverableTool(ctx, { contentDir: join(process.cwd(), 'packages/company-pack/content') })
  if (captured === undefined) throw new Error('validate_deliverable not registered')
  return captured
}

describe('validate_deliverable tool', () => {
  it('缺 meta 的交付路径返回 deny reason；非交付路径放行', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'validate-deliverable-'))
    dirs.push(ws)
    mkdirSync(join(ws, '.dsh-company/deliverables/demo/drafts'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company/deliverables/demo/final.md'), '# final\n')
    writeFileSync(join(ws, '.dsh-company/deliverables/demo/drafts/mrd.md'), '# mrd\n')
    writeFileSync(join(ws, '.dsh-company/deliverables/demo/drafts/prd.md'), '# prd\n')
    const tool = setup()
    const exec = { agent: { session: { id: 'ceo-1', header: { cwd: ws } } } }
    const missing = await tool.execute({ path: join(ws, '.dsh-company/deliverables/demo/final.md') }, exec)
    expect(missing.ok).toBe(false)
    expect(missing.reason).toMatch(/meta\.md/u)
    const unrelated = await tool.execute({ path: 'notes/x.md' }, exec)
    expect(unrelated.ok).toBe(true)
  })

  it('缺层（meta numbering 声明但无 drafts）返回 deny reason', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'validate-deliverable-'))
    dirs.push(ws)
    mkdirSync(join(ws, '.dsh-company/deliverables/demo'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company/deliverables/demo/final.md'), '# final\n')
    writeFileSync(join(ws, '.dsh-company/deliverables/demo/meta.md'), 'slug: demo\nnumbering: identity\n')
    const tool = setup()
    const exec = { agent: { session: { id: 'ceo-1', header: { cwd: ws } } } }
    const denied = await tool.execute({ path: '.dsh-company/deliverables/demo/final.md' }, exec)
    expect(denied.ok).toBe(false)
    expect(denied.reason).toMatch(/交付前校验未过|缺/u)

    expect(await tool.execute({ path: 'a.md' }, {})).toEqual({
      ok: false,
      reason: 'validate_deliverable needs an agent session context.',
    })
    expect(tool.output?.render({ path: 'a.md' }, { ok: true })).toEqual([{ type: 'text', text: '{"ok":true}' }])

    let enTool: ToolDef | undefined
    const enCtx = new Context()
    Object.assign(enCtx, {
      tools: { register(def: ToolDef) { if (def.name === 'validate_deliverable') enTool = def; return () => {} } },
    })
    registerValidateDeliverableTool(enCtx, { language: { text: (_zh, en) => en, subscribe: () => () => {} } })
    const enDenied = await enTool!.execute({ path: '.dsh-company/deliverables/demo/final.md' }, exec)
    expect(enDenied.ok).toBe(false)
    expect(enDenied.reason).toBeTruthy()
  })
})
