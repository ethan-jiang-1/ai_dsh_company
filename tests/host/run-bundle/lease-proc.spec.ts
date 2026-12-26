/**
 * lease readProcStartToken 的 /proc 读取分支（Linux 启动指纹）在 keyless 单测里的可移植覆盖：
 * 直接注入 `readProcText`（零 `vi.mock('node:fs')`），验证 `/proc/<pid>/stat`、`/proc/1/stat` 与 `boot_id` 的正常与异常降级。
 */
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { hostname, tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  acquireCompanyLease,
  leasePath,
  parseLinuxProcStartTicks,
  readProcStartToken,
} from '../../../packages/company-pack/src/host/run-bundle/lease.ts'

interface ProcFakeState {
  statMode: 'ok' | 'garbage' | 'throw'
  bootMode: 'ok' | 'throw'
  bootId: string
  pid1Stat: 'ok' | 'garbage' | 'throw'
  ticks: string
  pid1Ticks: string
}

function statLine(ticks: string): string {
  const fields = Array.from({ length: 22 }, (_, index) => (index === 19 ? ticks : '1'))
  return `1234 (node (worker)) ${fields.join(' ')}`
}

function makeProcReader(state: ProcFakeState): (path: string) => string {
  return (path: string) => {
    if (path === '/proc/sys/kernel/random/boot_id') {
      if (state.bootMode === 'throw') throw Object.assign(new Error('EACCES'), { code: 'EACCES' })
      return state.bootId
    }
    if (path === '/proc/1/stat') {
      if (state.pid1Stat === 'throw') throw Object.assign(new Error('EACCES'), { code: 'EACCES' })
      return statLine(state.pid1Stat === 'garbage' ? 'garbage' : state.pid1Ticks)
    }
    if (/^\/proc\/\d+\/stat$/u.test(path)) {
      if (state.statMode === 'throw') throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' })
      return statLine(state.statMode === 'garbage' ? 'garbage' : state.ticks)
    }
    throw Object.assign(new Error(`ENOENT: ${path}`), { code: 'ENOENT' })
  }
}

const homes: string[] = []
afterEach(() => {
  while (homes.length > 0) rmSync(homes.pop()!, { recursive: true, force: true })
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

function baseState(over: Partial<ProcFakeState> = {}): ProcFakeState {
  return {
    statMode: 'ok',
    bootMode: 'ok',
    bootId: 'boot-1\n',
    pid1Stat: 'ok',
    ticks: '985600',
    pid1Ticks: '42',
    ...over,
  }
}

describe('lease proc start token fallbacks', () => {
  it('reads boot_id, pid1 stat and self stat to build the fingerprint', () => {
    const dir = home()
    const reader = makeProcReader(baseState())
    const held = acquireCompanyLease(dir, new Date(), process.pid, undefined, pid => readProcStartToken(pid, reader))
    expect(held.acquired).toBe(true)
    expect(storedProcToken(dir)).toBe(`boot-1:${hostname()}:42:985600`)
    if (held.acquired) held.release()
  })

  it('falls back to noboot / 0 when boot_id or pid1 stat cannot be read, and empty boot_id', () => {
    const dir = home()
    const reader1 = makeProcReader(baseState({ bootMode: 'throw', pid1Stat: 'throw' }))
    const held = acquireCompanyLease(dir, new Date(), process.pid, undefined, pid => readProcStartToken(pid, reader1))
    expect(held.acquired).toBe(true)
    expect(storedProcToken(dir)).toBe(`noboot:${hostname()}:0:985600`)
    if (held.acquired) held.release()

    const dir2 = home()
    const reader2 = makeProcReader(baseState({ bootId: '\n', pid1Stat: 'garbage' }))
    const held2 = acquireCompanyLease(dir2, new Date(), process.pid, undefined, pid => readProcStartToken(pid, reader2))
    expect(held2.acquired).toBe(true)
    expect(storedProcToken(dir2)).toBe(`noboot:${hostname()}:0:985600`)
    if (held2.acquired) held2.release()
  })

  it('omits the fingerprint when /proc/<pid>/stat is unreadable or malformed', () => {
    const dir = home()
    const reader1 = makeProcReader(baseState({ statMode: 'garbage' }))
    const garbage = acquireCompanyLease(dir, new Date(), process.pid, undefined, pid => readProcStartToken(pid, reader1))
    expect(garbage.acquired).toBe(true)
    expect(storedProcToken(dir)).toBeUndefined()
    if (garbage.acquired) garbage.release()

    const dir2 = home()
    const reader2 = makeProcReader(baseState({ statMode: 'throw' }))
    const thrown = acquireCompanyLease(dir2, new Date(), process.pid, undefined, pid => readProcStartToken(pid, reader2))
    expect(thrown.acquired).toBe(true)
    expect(storedProcToken(dir2)).toBeUndefined()
    if (thrown.acquired) thrown.release()
  })

  it('parseLinuxProcStartTicks rejects non-numeric tick fields', () => {
    expect(parseLinuxProcStartTicks(statLine('not-a-number'))).toBeUndefined()
    expect(parseLinuxProcStartTicks(statLine('7'))).toBe('7')
  })
})
