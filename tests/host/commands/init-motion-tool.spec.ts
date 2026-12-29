import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import { registerInitMotionTool } from '../../../packages/company-pack/src/host/commands/init-motion-tool.ts'
import { restrictedToolsForPreset } from '../../../packages/company-pack/src/host/delegation/tool-diet.ts'
import { provideTypedService } from '../../support/typed-host-fixtures.ts'

interface ToolDef {
  readonly name: string
  readonly output?: { render?(args: Record<string, unknown>, value: { ok: boolean; errorCode?: string; dir?: string }): unknown }
  execute(args: unknown, exec: unknown): Promise<{ ok: boolean; errorCode?: string; dir?: string }>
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
    // non-object / non-string args hit shouldCheckWrite defensive guards before defineTool schema validation rejects
    await expect(tool.execute(null, exec)).rejects.toThrow()
    await expect(tool.execute({ slug: 123, type: 'production', productType: 'business-software' }, exec)).rejects.toThrow()
    // type 的非法值先被 tool schema 拒（ToolArgsError），走不到 execute 内的 INVALID_TYPE 防御分支。
    await expect(tool.execute({ slug: 'x1', type: 'nope', productType: 'business-software' }, exec)).rejects.toThrow()
    await expect(tool.execute({ slug: 'x1', type: 123, productType: 'business-software' }, exec)).rejects.toThrow()
    await expect(tool.execute({ slug: 'x1', type: 'production', productType: 123 }, exec)).rejects.toThrow()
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
    const created = await tool.execute({ slug: 'no-kickoff', type: 'production', productType: 'business-software', layers: ['MRD', 'PRD'] }, {})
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

  it('R3/R4 Wave 0 防线：只读沙箱 / 损坏 bundle / 非法 layers / 危险根 / tool-diet / 精确 slug 重名', async () => {
    // tool-diet 单源分档：init_motion 为 ceo-only，validate_deliverable 为 all-company-roles（support 仍全禁）
    expect(restrictedToolsForPreset('quality-loop-verifier')).toContain('init_motion')
    expect(restrictedToolsForPreset('quality-loop-verifier')).toContain('validate_deliverable')
    expect(restrictedToolsForPreset('worker-researcher')).toContain('init_motion')
    expect(restrictedToolsForPreset('worker-researcher')).toContain('validate_deliverable')
    expect(restrictedToolsForPreset('cfo')).toContain('init_motion')
    expect(restrictedToolsForPreset('cfo')).not.toContain('validate_deliverable')
    expect(restrictedToolsForPreset('cmo')).not.toContain('validate_deliverable')
    expect(restrictedToolsForPreset('vp-eng')).toContain('init_motion')
    expect(restrictedToolsForPreset('vp-eng')).not.toContain('validate_deliverable')
    expect(restrictedToolsForPreset('ceo')).toEqual([])

    // R4-W0: 既有 2026-12-29-foo-bar 不阻断新建 slug 'bar'，而 deliverables-archive/2026-12-29-baz 阻断 'baz'
    const slugWs = mkdtempSync(join(tmpdir(), 'init-motion-slug-'))
    dirs.push(slugWs)
    mkdirSync(join(slugWs, '.dsh-company/deliverables/2026-12-29-foo-bar'), { recursive: true })
    mkdirSync(join(slugWs, '.dsh-company/deliverables-archive/2026-12-29-baz'), { recursive: true })
    const slugTool = setup()
    const slugExec = { agent: { session: { id: 'ceo-1', header: { cwd: slugWs } } } }
    expect((await slugTool.execute({ slug: 'bar', type: 'production', productType: 'business-software', kickoff: '2026-12-29' }, slugExec)).ok).toBe(true)
    expect((await slugTool.execute({ slug: 'baz', type: 'production', productType: 'business-software', kickoff: '2026-12-29' }, slugExec)).errorCode).toBe('DUPLICATE_SLUG')

    // read-only 沙箱拒写
    const roWs = mkdtempSync(join(tmpdir(), 'init-motion-ro-'))
    dirs.push(roWs)
    let roTool: ToolDef | undefined
    const roCtx = new Context()
    provideTypedService(roCtx, 'sandboxPolicy', { resolve: () => ({ mode: 'read-only' }) })
    Object.assign(roCtx, {
      tools: { register(def: ToolDef) { if (def.name === 'init_motion') roTool = def; return () => {} } },
    })
    registerInitMotionTool(roCtx, { contentDir })
    const roRes = await roTool!.execute(
      { slug: 'ro-attempt', type: 'production', productType: 'business-software' },
      { agent: { session: { id: 'ceo-1', header: { cwd: roWs } } } },
    )
    expect(roRes.ok).toBe(false)
    expect(roRes.errorCode).toBe('READ_ONLY_SANDBOX')
    expect(existsSync(join(roWs, '.dsh-company/deliverables'))).toBe(false)

    // 损坏 bundle.json 拒写（WRITE_PAUSED）
    const corruptWs = mkdtempSync(join(tmpdir(), 'init-motion-corrupt-'))
    dirs.push(corruptWs)
    mkdirSync(join(corruptWs, '.dsh-company'), { recursive: true })
    writeFileSync(join(corruptWs, '.dsh-company/bundle.json'), '{not-json')
    const tool = setup()
    const corruptRes = await tool.execute(
      { slug: 'corrupt-attempt', type: 'production', productType: 'business-software' },
      { agent: { session: { id: 'ceo-1', header: { cwd: corruptWs } } } },
    )
    expect(corruptRes.ok).toBe(false)
    expect(corruptRes.errorCode).toBe('WRITE_PAUSED')
    expect(existsSync(join(corruptWs, '.dsh-company/deliverables'))).toBe(false)

    // 非法 layers（business-software 不支持 SyRS）→ INVALID_LAYERS 且零半成品目录
    const layerWs = mkdtempSync(join(tmpdir(), 'init-motion-layer-'))
    dirs.push(layerWs)
    const layerRes = await tool.execute(
      { slug: 'bad-layers', type: 'production', productType: 'business-software', layers: ['SyRS'] },
      { agent: { session: { id: 'ceo-1', header: { cwd: layerWs } } } },
    )
    expect(layerRes.ok).toBe(false)
    expect(layerRes.errorCode).toBe('INVALID_LAYERS')
    expect(existsSync(join(layerWs, '.dsh-company/deliverables'))).toBe(false)

    // 危险根 `/` 拒写
    const rootRes = await tool.execute(
      { slug: 'root-attempt', type: 'production', productType: 'business-software' },
      { agent: { session: { id: 'ceo-1', header: { cwd: '/' } } } },
    )
    expect(rootRes.ok).toBe(false)
    expect(rootRes.errorCode).toBe('WORKSPACE_UNRESOLVED')

    // 可选 brief 原子写入 drafts/ceo.md
    const okRes = await tool.execute(
      {
        slug: 'with-brief',
        type: 'production',
        productType: 'business-software',
        layers: ['MRD', 'PRD'],
        kickoff: '2026-12-29',
        brief: '# CEO brief\n\n## Goal\nShip diagnostic addon.',
      },
      { agent: { session: { id: 'ceo-1', header: { cwd: layerWs } } } },
    )
    expect(okRes.ok).toBe(true)
    const briefPath = join(layerWs, '.dsh-company/deliverables/2026-12-29-with-brief/drafts/ceo.md')
    expect(readFileSync(briefPath, 'utf8')).toContain('Ship diagnostic addon.')
    expect(tool.output?.render?.({}, okRes)).toEqual([{ type: 'text', text: JSON.stringify(okRes) }])

    // 缺失 requirements-model.md 的 productType 配 layers → resolveProductTypeFromTexts 返回 error（INVALID_LAYERS）
    const emptyContent = mkdtempSync(join(tmpdir(), 'init-motion-content-'))
    dirs.push(emptyContent)
    mkdirSync(join(emptyContent, 'product-types/stub'), { recursive: true })
    let stubTool: ToolDef | undefined
    const stubCtx = new Context()
    Object.assign(stubCtx, { tools: { register(def: ToolDef) { if (def.name === 'init_motion') stubTool = def; return () => {} } } })
    registerInitMotionTool(stubCtx, { contentDir: emptyContent })
    const stubRes = await stubTool!.execute(
      { slug: 'stub-err', type: 'production', productType: 'stub', layers: ['MRD'] },
      { agent: { session: { id: 'ceo-1', header: { cwd: layerWs } } } },
    )
    expect(stubRes.errorCode).toBe('INVALID_LAYERS')
  })
})
