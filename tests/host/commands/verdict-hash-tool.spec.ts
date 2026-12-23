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
  execute(args: unknown, exec: unknown): Promise<{ ok: boolean; note: string; actual?: string; expected?: string }>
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
    expect(outside.expected).toBeUndefined()
    expect(outside.note).toMatch(/Forbidden|只能访问/u)

    const huge = await tool.execute({ action: 'check', path: '.dsh-company/deliverables/m1/quality-loop/big.md' }, exec)
    expect(huge.ok).toBe(false)
    expect(huge.expected).toBeUndefined()
    expect(huge.note).toMatch(/2 MiB/u)
  })
})
