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

describe('init_motion tool — 分支补全', () => {
  const contentDir = join(process.cwd(), 'packages/company-pack/content')

  it('invalid slug / type / deliveryMode / kickoff → 对应 errorCode 且不落盘', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'init-motion-'))
    dirs.push(ws)
    const tool = setup()
    const exec = { agent: { session: { id: 'ceo-1', header: { cwd: ws } } } }
    expect((await tool.execute({ slug: 'Bad Slug', type: 'production', productType: 'business-software' }, exec)).errorCode).toBe('INVALID_SLUG')
    // type 的非法值先被 tool schema 拒（ToolArgsError），走不到 execute 内的 INVALID_TYPE 防御分支。
    await expect(tool.execute({ slug: 'x1', type: 'nope', productType: 'business-software' }, exec)).rejects.toThrow()
    expect((await tool.execute({ slug: 'x1', type: 'production', productType: 'business-software', deliveryMode: 'weird' }, exec)).errorCode).toBe('UNKNOWN_DELIVERY_MODE')
    expect((await tool.execute({ slug: 'x1', type: 'production', productType: 'business-software', kickoff: 'not-a-date' }, exec)).errorCode).toBe('INVALID_KICKOFF')
    expect(existsSync(join(ws, '.dsh-company/deliverables'))).toBe(false)
  })

  it('无 agent：options.workspace 兜底；都缺 → WORKSPACE_UNRESOLVED；缺省 kickoff + layers 写入', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'init-motion-'))
    dirs.push(ws)
    let captured: ToolDef | undefined
    const ctx = new Context()
    Object.assign(ctx, { tools: { register(def: ToolDef) { if (def.name === 'init_motion') captured = def; return () => {} } } })
    let capturedBare: ToolDef | undefined
    const bareCtx = new Context()
    Object.assign(bareCtx, { tools: { register(def: ToolDef) { if (def.name === 'init_motion') capturedBare = def; return () => {} } } })
    registerInitMotionTool(bareCtx, { contentDir })
    expect((await capturedBare!.execute({ slug: 'x1', type: 'production', productType: 'business-software' }, {})).errorCode).toBe('WORKSPACE_UNRESOLVED')
    registerInitMotionTool(ctx, { contentDir, workspace: ws })
    const tool = captured!
    const created = await tool.execute({ slug: 'no-kickoff', type: 'production', productType: 'business-software', layers: ['L1', 'L2'] }, {})
    expect(created.ok).toBe(true)
    const dirs2 = readdirSync(join(ws, '.dsh-company/deliverables'))
    expect(dirs2).toHaveLength(1)
    expect(dirs2[0]).toMatch(/^\d{4}-\d{2}-\d{2}-no-kickoff$/)
  })

  it('默认 contentDir（不传 options）也可创建；agent 存在但 cwd 缺失时回落 options.workspace', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'init-motion-'))
    dirs.push(ws)
    let captured: ToolDef | undefined
    const ctx = new Context()
    Object.assign(ctx, { tools: { register(def: ToolDef) { if (def.name === 'init_motion') captured = def; return () => {} } } })
    registerInitMotionTool(ctx, { workspace: ws })
    const tool = captured!
    const created = await tool.execute({ slug: 'default-content', type: 'production', productType: 'business-software', kickoff: '2026-12-28' }, { agent: { session: { id: 'ceo-1', header: {} } } })
    expect(created.ok).toBe(true)
  })
})
