// 负例留证 2026-12-23：BUG-1097 —— quality_loop_verdict_hash action=check 漏 VERDICT_REL_RE 范围校验且无大小上限同步读盘（红）。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import { registerVerdictHashTool } from '../../../packages/company-pack/src/host/commands/verdict-hash-tool.ts'

const dirs: string[] = []
afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true })
})

interface ToolDef {
  readonly name: string
  execute(args: unknown, exec: unknown): Promise<{
    ok: boolean
    note: string
    errorCode?: string
    hash?: string
    actual?: string
    expected?: string
    artifactHash?: string
    actualArtifact?: string
    expectedArtifact?: string
  }>
}

function setup(ws: string): ToolDef {
  let captured: ToolDef | undefined
  const ctx = new Context()
  Object.assign(ctx, {
    tools: {
      register(def: ToolDef) {
        if (def.name === 'quality_loop_verdict_hash') captured = def
        return () => {}
      },
    },
  })
  registerVerdictHashTool(ctx, { workspace: ws })
  if (captured === undefined) throw new Error('quality_loop_verdict_hash not registered')
  return captured
}

describe('BUG-1097：verdict-hash-tool check 范围与文件大小守卫', () => {
  it('BUG-1097：action=check 拒绝 quality-loop 之外的文件并拒绝超限大文件', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'bug1097-'))
    dirs.push(ws)
    mkdirSync(join(ws, '.dsh-company/deliverables/m1/quality-loop'), { recursive: true })
    const validHeader = '<!-- quality-loop: pass body-sha256=0000000000000000000000000000000000000000000000000000000000000000 -->\n'
    writeFileSync(join(ws, '.dsh-company/collaboration.json'), `${validHeader}{"secret":"x"}\n`)
    writeFileSync(join(ws, '.dsh-company/deliverables/m1/quality-loop/big.md'), `${validHeader}${'a'.repeat(3 * 1024 * 1024)}`)
    const tool = setup(ws)
    const exec = { agent: { session: { id: 'ceo-1', header: { cwd: ws } } } }

    const outside = await tool.execute({ action: 'check', path: '.dsh-company/collaboration.json' }, exec)
    expect(outside.ok).toBe(false)
    expect(outside.errorCode).toBe('PATH_FORBIDDEN')
    expect(outside.expected).toBeUndefined()
    expect(outside.note).toMatch(/Forbidden|只能访问/u)

    const huge = await tool.execute({ action: 'check', path: '.dsh-company/deliverables/m1/quality-loop/big.md' }, exec)
    expect(huge.ok).toBe(false)
    expect(huge.errorCode).toBe('FILE_TOO_LARGE')
    expect(huge.expected).toBeUndefined()
    expect(huge.note).toMatch(/2 MiB/u)
  })

  it('W3-S1：返回稳定机读 errorCode，并在 verdict 声明 artifact-sha256 时自动绑定与检出产物漂移', async () => {
    const parent = mkdtempSync(join(tmpdir(), 'w3s1-verdict-'))
    dirs.push(parent)
    const ws = join(parent, 'ws')
    const qlDir = join(ws, '.dsh-company/deliverables/m2/quality-loop')
    mkdirSync(qlDir, { recursive: true })
    writeFileSync(join(parent, 'escape.md'), '# outside\n', 'utf8')
    writeFileSync(join(ws, '.dsh-company/deliverables/m2/final.md'), '# Artifact v1\n', 'utf8')
    const verdictRel = '.dsh-company/deliverables/m2/quality-loop/verdict-r1.md'
    writeFileSync(
      join(ws, verdictRel),
      '<!-- quality-loop: round=1 session=s1 preset=quality-loop-verifier depth=2 producer=p1 method=requirements-trace@1.0.0 body-sha256=to-fill artifact-sha256=to-fill -->\n## Verdict: pass\n',
      'utf8',
    )
    const tool = setup(ws)
    const exec = { agent: { session: { id: 'ceo-1', header: { cwd: ws } } } }

    expect(await tool.execute({ action: 'check' }, exec)).toMatchObject({ ok: false, errorCode: 'PATH_REQUIRED' })
    expect(await tool.execute({ action: 'check', path: '../escape.md' }, exec)).toMatchObject({ ok: false, errorCode: 'PATH_FORBIDDEN' })
    expect(await tool.execute({ action: 'check', path: '.dsh-company/deliverables/m2/quality-loop/missing.md' }, exec)).toMatchObject({ ok: false, errorCode: 'PATH_INVALID' })

    const fixed = await tool.execute({ action: 'fix', path: verdictRel }, exec)
    expect(fixed.ok).toBe(true)
    expect(fixed.artifactHash).toMatch(/^[0-9a-f]{64}$/u)

    const checkedOk = await tool.execute({ action: 'check', path: verdictRel }, exec)
    expect(checkedOk.ok).toBe(true)
    expect(checkedOk.actualArtifact).toBe(fixed.artifactHash)

    // 篡改 final.md 后 check 返回 ARTIFACT_MISMATCH
    writeFileSync(join(ws, '.dsh-company/deliverables/m2/final.md'), '# Artifact v2 tampered\n', 'utf8')
    const checkedDrift = await tool.execute({ action: 'check', path: verdictRel }, exec)
    expect(checkedDrift.ok).toBe(false)
    expect(checkedDrift.errorCode).toBe('ARTIFACT_MISMATCH')

    // 声明 artifact-sha256 但被评产物缺失 → fix 与 check 均 fail-closed
    rmSync(join(ws, '.dsh-company/deliverables/m2/final.md'))
    const missingFix = await tool.execute({ action: 'fix', path: verdictRel }, exec)
    expect(missingFix).toMatchObject({ ok: false, errorCode: 'PATH_INVALID' })
    const missingCheck = await tool.execute({ action: 'check', path: verdictRel }, exec)
    expect(missingCheck).toMatchObject({ ok: false, errorCode: 'ARTIFACT_MISMATCH' })

    // 英文 brief.md `| Artifact path | drafts/prd.md |` 正确命中 drafts/prd.md
    mkdirSync(join(ws, '.dsh-company/deliverables/m2/drafts'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company/deliverables/m2/drafts/prd.md'), '# English Brief Target\n', 'utf8')
    writeFileSync(join(qlDir, 'brief.md'), '| Artifact path | drafts/prd.md |\n', 'utf8')
    const briefFixed = await tool.execute({ action: 'fix', path: verdictRel }, exec)
    expect(briefFixed.ok).toBe(true)
    expect(briefFixed.artifactHash).toMatch(/^[0-9a-f]{64}$/u)

    // 即使 final.md 存在，显式 brief/header 目标缺失或越界逃逸也绝不静默回退到 final.md
    writeFileSync(join(ws, '.dsh-company/deliverables/m2/final.md'), '# Unrelated Final\n', 'utf8')
    rmSync(join(ws, '.dsh-company/deliverables/m2/drafts/prd.md'))
    expect(await tool.execute({ action: 'fix', path: verdictRel }, exec)).toMatchObject({ ok: false, errorCode: 'PATH_INVALID' })
    expect(await tool.execute({ action: 'check', path: verdictRel }, exec)).toMatchObject({ ok: false, errorCode: 'ARTIFACT_MISMATCH' })

    mkdirSync(join(ws, '.dsh-company/kb'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company/kb/org.md'), '# Org\n', 'utf8')
    writeFileSync(
      join(ws, verdictRel),
      '<!-- quality-loop: round=1 session=s1 preset=quality-loop-verifier depth=2 producer=p1 method=requirements-trace@1.0.0 artifact=../../kb/org.md body-sha256=to-fill artifact-sha256=to-fill -->\n## Verdict: pass\n',
      'utf8',
    )
    expect(await tool.execute({ action: 'fix', path: verdictRel }, exec)).toMatchObject({ ok: false, errorCode: 'PATH_INVALID' })
  })
})
