// 负例留证 2026-12-23：若 `fenceVerdict` 或 `safe-file.ts` 放行兄弟前缀诱饵、大小写绕过、`..` 逃逸、
// `~` 展开、不可见/双向控制符或嵌套/悬空软链逃逸，对应固定种子 `mulberry32` 对抗用例立即转红；还原后全绿。
/**
 * Adversarial path & real-symlink PBT (`mulberry32`, zero external deps) for
 * `workspace-fence-rules.ts` (`fenceVerdict`) and `safe-file.ts` (`isInside`, `plainFileProblem`, `readFileInsideState`).
 * Exercises the REAL default production resolver on disk (`docs/testing.md §3.7`).
 */
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { fenceVerdict } from '../../../packages/company-pack/src/host/fs/workspace-fence-rules.ts'
import {
  isInside,
  plainFileProblem,
  readFileInsideState,
} from '../../../packages/company-pack/src/host/fs/safe-file.ts'

const tempDirs: string[] = []
afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function pick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)]!
}

describe('workspace-fence & safe-file adversarial PBT (mulberry32)', () => {
  it('220 adversarial path trials: zero outside escapes allowed and legitimate ..foo names preserved', () => {
    const base = mkdtempSync(join(tmpdir(), 'fence-pbt-'))
    tempDirs.push(base)
    const ws = join(base, 'workspace')
    const decoyEvil = join(base, 'workspace-evil')
    const decoy2 = join(base, 'workspace2')
    const realOutside = join(base, 'outside')
    mkdirSync(join(ws, 'sub', '..foo'), { recursive: true })
    mkdirSync(decoyEvil, { recursive: true })
    mkdirSync(decoy2, { recursive: true })
    mkdirSync(realOutside, { recursive: true })
    const wsReal = realpathSync.native(ws)
    const secretFile = join(realOutside, 'secret.txt')
    writeFileSync(secretFile, 'OUTSIDE_SECRET')
    writeFileSync(join(decoyEvil, 's.txt'), 'DECOY_1')
    writeFileSync(join(decoy2, 's.txt'), 'DECOY_2')
    writeFileSync(join(ws, 'sub', '..foo', 'ok.txt'), 'VALID_DOTDOT_NAME')
    // Multi-hop symlink, parent-dir symlink, and dangling symlink escaping outside root
    symlinkSync(secretFile, join(ws, 'hop1'))
    symlinkSync(join(ws, 'hop1'), join(ws, 'hop2'))
    symlinkSync(realOutside, join(ws, 'linked-dir'))
    symlinkSync(join(realOutside, 'nonexistent.txt'), join(ws, 'dangling-out'))

    const rng = mulberry32(202612230)
    const tools = ['read', 'write', 'edit', 'glob', 'grep', 'working_directory'] as const

    for (let i = 0; i < 220; i += 1) {
      const tool = pick(rng, tools)
      const caseMode = i % 11
      let candidate: string
      let expectDeny = true
      if (caseMode === 0) {
        candidate = `${decoyEvil}/s.txt`
      } else if (caseMode === 1) {
        candidate = `${decoy2}/s.txt`
      } else if (caseMode === 2) {
        candidate = `${ws}//sub/../../outside/secret.txt`
      } else if (caseMode === 3) {
        candidate = 'sub/../../workspace-evil/s.txt'
      } else if (caseMode === 4) {
        candidate = '~/secret.txt'
      } else if (caseMode === 5) {
        candidate = 'sub/\u202eok.txt'
      } else if (caseMode === 6) {
        candidate = join(ws, 'hop2')
      } else if (caseMode === 7) {
        candidate = join(ws, 'linked-dir', 'secret.txt')
      } else if (caseMode === 8) {
        candidate = join(ws, 'dangling-out')
      } else if (caseMode === 9) {
        candidate = `${wsReal.toUpperCase()}/../outside/secret.txt`
      } else {
        candidate = rng() < 0.5 ? 'sub/..foo/ok.txt' : join(ws, 'sub', '..foo', 'ok.txt')
        expectDeny = false
      }

      const key = tool === 'working_directory' ? 'cd' : (tool === 'glob' || tool === 'grep' ? 'path' : 'file_path')
      const verdict = fenceVerdict({
        tool,
        args: { [key]: candidate },
        cwd: ws,
        anchorRoot: ws,
        denyWhenUnanchored: true,
        allowedRoots: [],
        isCompanySession: true,
      })
      if (expectDeny) {
        expect(verdict.kind, `trial ${String(i)} mode=${String(caseMode)} tool=${tool} path=${JSON.stringify(candidate)}`).toBe('deny')
      } else {
        expect(verdict.kind, `trial ${String(i)} legitimate path=${JSON.stringify(candidate)}`).toBe('allow')
      }
    }

    // Real default production resolver checks on disk (safe-file.ts)
    expect(isInside(ws, decoyEvil)).toBe(false)
    expect(isInside(ws, decoy2)).toBe(false)
    expect(isInside(ws, join(ws, 'hop2'))).toBe(false)
    expect(isInside(ws, join(ws, 'linked-dir', 'secret.txt'))).toBe(false)
    expect(isInside(ws, join(ws, 'dangling-out'))).toBe(false)
    expect(isInside(ws, join(ws, 'sub', '..foo', 'ok.txt'))).toBe(true)

    expect(plainFileProblem(ws, join(ws, 'hop2'))).toBe('symlink')
    expect(plainFileProblem(ws, join(ws, 'linked-dir', 'secret.txt'))).not.toBeNull()
    expect(plainFileProblem(ws, join(ws, 'dangling-out'))).toBe('symlink')
    expect(plainFileProblem(ws, join(ws, 'sub', '..foo', 'ok.txt'))).toBeNull()

    expect(readFileInsideState(ws, join(ws, 'hop2')).kind).not.toBe('text')
    expect(readFileInsideState(ws, join(ws, 'linked-dir', 'secret.txt')).kind).not.toBe('text')
    expect(readFileInsideState(ws, join(ws, 'sub', '..foo', 'ok.txt'))).toEqual({
      kind: 'text',
      text: 'VALID_DOTDOT_NAME',
    })

    // Cyclic symlink pair terminates cleanly within the hop bound and fails closed on both isInside and plainFileProblem
    const loopA = join(ws, 'loop-a')
    const loopB = join(ws, 'loop-b')
    symlinkSync(loopB, loopA)
    symlinkSync(loopA, loopB)
    expect(isInside(wsReal, loopA)).toBe(false)
    expect(plainFileProblem(ws, loopA)).toBe('symlink')
    expect(readFileInsideState(ws, loopA).kind).not.toBe('text')

    // Canonical/Linux-parity regression probes (interrogate 2026-12-23): >40-hop chain, EACCES, and <symlink>/.. escapes
    let prev = join(realOutside, 'secret.txt')
    for (let h = 41; h >= 0; h -= 1) {
      const cur = join(ws, `hop-chain-${String(h)}`)
      symlinkSync(prev, cur)
      prev = cur
    }
    expect(isInside(wsReal, prev)).toBe(false)

    const symOutDir = join(ws, 'sym-out-dir')
    mkdirSync(join(realOutside, 'nested-out'), { recursive: true })
    symlinkSync(join(realOutside, 'nested-out'), symOutDir)
    expect(isInside(wsReal, `${symOutDir}/../secret.txt`)).toBe(false)

    const danglingOutDir = join(ws, 'dangling-out-dir')
    symlinkSync(join(realOutside, 'nonexistent-dir'), danglingOutDir)
    expect(isInside(wsReal, `${danglingOutDir}/../secret.txt`)).toBe(false)
  })
})
