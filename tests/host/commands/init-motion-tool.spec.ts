import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import { registerInitMotionTool } from '../../../packages/company-pack/src/host/commands/init-motion-tool.ts'

interface ToolDef {
  readonly name: string
  execute(args: Record<string, unknown>, exec: unknown): Promise<{ ok: boolean; errorCode?: string; dir?: string }>
}

const dirs: string[] = []
afterEach(() => { while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true }) })

function setup(): ToolDef {
  let captured: ToolDef | undefined
  const ctx = new Context()
  Object.assign(ctx, { tools: { register(def: ToolDef) { if (def.name === 'init_motion') captured = def; return () => {} } } })
  registerInitMotionTool(ctx, { contentDir: join(process.cwd(), 'packages/company-pack/content') })
  if (captured === undefined) throw new Error('init_motion not registered')
  return captured
}

describe('init_motion tool', () => {
  it('valid input creates meta.md and drafts/ceo.md; invalid productType leaves no half-written dir', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'init-motion-'))
    dirs.push(ws)
    const tool = setup()
    const exec = { agent: { session: { id: 'ceo-1', header: { cwd: ws } } } }
    const created = await tool.execute({ slug: 'demo-motion', type: 'production', productType: 'business-software', kickoff: '2026-12-28' }, exec)
    expect(created.ok).toBe(true)
    expect(existsSync(join(ws, '.dsh-company/deliverables/2026-12-28-demo-motion/meta.md'))).toBe(true)
    expect(existsSync(join(ws, '.dsh-company/deliverables/2026-12-28-demo-motion/drafts/ceo.md'))).toBe(true)
    const dup = await tool.execute({ slug: 'demo-motion', type: 'production', productType: 'business-software', kickoff: '2026-12-28' }, exec)
    expect(dup.ok).toBe(false)
    expect(dup.errorCode).toBe('DUPLICATE_SLUG')
    const badType = await tool.execute({ slug: 'x1', type: 'production', productType: 'nope', kickoff: '2026-12-28' }, exec)
    expect(badType.errorCode).toBe('UNKNOWN_PRODUCT_TYPE')
    expect(readdirSync(join(ws, '.dsh-company/deliverables'))).not.toContain('2026-12-28-x1')
  })
})
