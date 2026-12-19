/**
 * lease defaultProcStartToken 的 /proc 读取分支（Linux 启动指纹）在 keyless 单测里的可移植覆盖：
 * 通过 mock node:fs 的 readFileSync 模拟 /proc/<pid>/stat、/proc/1/stat 与 boot_id 的正常/异常内容。
 */
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

const PROC = vi.hoisted(() => ({
  statMode: 'ok' as 'ok' | 'garbage' | 'throw',
  bootMode: 'ok' as 'ok' | 'throw',
  bootId: 'boot-1\n',
  pid1Stat: 'ok' as 'ok' | 'garbage' | 'throw',
  ticks: '985600',
  pid1Ticks: '42',
}))

vi.mock('node:fs', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:fs')>()
  const readFileSync = ((path: unknown, ...rest: unknown[]) => {
    if (typeof path === 'string' && path.startsWith('/proc/')) {
      if (path === '/proc/sys/kernel/random/boot_id') {
        if (PROC.bootMode === 'throw') throw Object.assign(new Error('EACCES'), { code: 'EACCES' })
        return PROC.bootId
      }
      if (path === '/proc/1/stat') {
        if (PROC.pid1Stat === 'throw') throw Object.assign(new Error('EACCES'), { code: 'EACCES' })
        return statLine(PROC.pid1Stat === 'garbage' ? 'garbage' : PROC.pid1Ticks)
      }
      if (/^\/proc\/\d+\/stat$/u.test(path)) {
        if (PROC.statMode === 'throw') throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
        return statLine(PROC.statMode === 'garbage' ? 'garbage' : PROC.ticks)
      }
      throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' })
    }
    return (actual.readFileSync as (path: unknown, ...rest: unknown[]) => unknown)(path, ...rest)
  }) as typeof actual.readFileSync
  return { ...actual, readFileSync }
})

import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { acquireCompanyLease, leasePath, parseLinuxProcStartTicks } from '../../../packages/company-pack/src/host/run-bundle/lease.ts'

function statLine(ticks: string): string {
  const fields = Array.from({ length: 22 }, (_, index) => (index === 19 ? ticks : '1'))
  return `1234 (node (worker)) ${fields.join(' ')}`
}

const homes: string[] = []
afterEach(() => {
  while (homes.length > 0) rmSync(homes.pop()!, { recursive: true, force: true })
  PROC.statMode = 'ok'
  PROC.bootMode = 'ok'
  PROC.bootId = 'boot-1\n'
  PROC.pid1Stat = 'ok'
  PROC.ticks = '985600'
  PROC.pid1Ticks = '42'
})

function home(): string {
  const dir = mkdtempSync(join(tmpdir(), 'lease-proc-'))
  homes.push(dir)
  return dir
}

function storedProcToken(dir: string): unknown {
  const raw = JSON.parse(readFileSync(leasePath(dir), 'utf8')) as { readonly procStartToken?: unknown }
  return raw.procStartToken
}

describe('lease proc start token fallbacks', () => {
  it('reads boot_id, pid1 stat and self stat to build the fingerprint', () => {
    const dir = home()
    const held = acquireCompanyLease(dir)
    expect(held.acquired).toBe(true)
    expect(storedProcToken(dir)).toBe(`boot-1:${hostname()}:42:985600`)
    if (held.acquired) held.release()
  })

  it('falls back to noboot / 0 when boot_id or pid1 stat cannot be read, and empty boot_id', () => {
    const dir = home()
    PROC.bootMode = 'throw'
    PROC.pid1Stat = 'throw'
    const held = acquireCompanyLease(dir)
    expect(held.acquired).toBe(true)
    expect(storedProcToken(dir)).toBe(`noboot:${hostname()}:0:985600`)
    if (held.acquired) held.release()

    const dir2 = home()
    PROC.bootId = '\n'
    PROC.pid1Stat = 'garbage'
    const held2 = acquireCompanyLease(dir2)
    expect(held2.acquired).toBe(true)
    expect(storedProcToken(dir2)).toBe(`noboot:${hostname()}:0:985600`)
    if (held2.acquired) held2.release()
  })

  it('omits the fingerprint when /proc/<pid>/stat is unreadable or malformed', () => {
    const dir = home()
    PROC.statMode = 'garbage'
    const garbage = acquireCompanyLease(dir)
    expect(garbage.acquired).toBe(true)
    expect(storedProcToken(dir)).toBeUndefined()
    if (garbage.acquired) garbage.release()

    const dir2 = home()
    PROC.statMode = 'throw'
    const thrown = acquireCompanyLease(dir2)
    expect(thrown.acquired).toBe(true)
    expect(storedProcToken(dir2)).toBeUndefined()
    if (thrown.acquired) thrown.release()
  })

  it('parseLinuxProcStartTicks rejects non-numeric tick fields', () => {
    expect(parseLinuxProcStartTicks(statLine('not-a-number'))).toBeUndefined()
    expect(parseLinuxProcStartTicks(statLine('7'))).toBe('7')
  })
})
