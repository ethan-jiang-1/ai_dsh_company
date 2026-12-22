import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { bugGuards } from '../../../tools/lib/repo/bug-coverage.ts'

const roots: string[] = []
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

// 覆盖率补测 2026-12-22：未配平 `.each(` 的括号配平失败路径（不崩、不把坏文件里的 BUG 当守卫）。
describe('bugGuards：.each 链括号未配平', () => {
  it('未配平 .each( 跳过该调用，兄弟文件仍照常解析', () => {
    const root = mkdtempSync(join(tmpdir(), 'bug-guards-'))
    roots.push(root)
    mkdirSync(join(root, 'tests'), { recursive: true })
    writeFileSync(join(root, 'tests/unbalanced.spec.ts'), 'it.each([1, 2],\n')
    writeFileSync(join(root, 'tests/plain.spec.ts'), "it('BUG-777 不配平后的兄弟文件仍可解析', () => {})\n")
    const guards = bugGuards(root)
    expect(guards.get('777')).toEqual(['tests/plain.spec.ts'])
    expect(guards.get('123')).toBeUndefined()
  })
})
