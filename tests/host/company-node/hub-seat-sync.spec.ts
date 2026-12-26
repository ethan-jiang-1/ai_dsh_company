import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { createCompanySeatsService } from '../../../packages/company-pack/src/host/workspace/company-seats.ts'
import { syncHubSeatSnapshot } from '../../../packages/company-pack/src/host/company-node/hub-seat-sync.ts'
import { parseCollaborationSeats } from '../../../packages/company-pack/src/lib/company/collaboration-seats.ts'

const root = mkdtempSync(join(tmpdir(), 'dsh-seat-sync-'))
afterAll(() => { rmSync(root, { recursive: true, force: true }) })

function workspace(name: string, hub = true): string {
  const ws = join(root, name)
  mkdirSync(join(ws, '.dsh-company'), { recursive: true })
  writeFileSync(join(ws, '.dsh-company', 'collaboration.json'), JSON.stringify({
    enabled: true,
    self: 'ceo',
    seats: { cmo: { mode: 'remote', node: 'cmo', url: 'http://127.0.0.1:3193' } },
    ...(hub ? { hub: { url: 'http://127.0.0.1:3170', companyId: 'co-test' }, tier1Scope: 'draft' } : {}),
  }))
  return ws
}

describe('Hub seats 权威快照同步', () => {
  it('Given Hub /seats，Then 用权威列表替换本地 remote seats 并保留 hub/tier1Scope', async () => {
    const ws = workspace('sync')
    let authorization: string | undefined
    const result = await syncHubSeatSnapshot({
      workspace: ws,
      token: 'hub-token',
      fetchImpl: async (_url, init) => {
        authorization = init.headers.authorization
        return new Response(JSON.stringify({
          ok: true,
          seats: [
            { seat: 'ceo', nodeId: 'ceo', endpoint: 'http://127.0.0.1:3171' },
            { seat: 'cfo', nodeId: 'cfo', endpoint: 'http://127.0.0.1:3172' },
          ],
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      },
    })
    expect(result.changed).toBe(true)
    expect(authorization).toBe('Bearer hub-token')
    const text = readFileSync(join(ws, '.dsh-company', 'collaboration.json'), 'utf8')
    const parsed = parseCollaborationSeats(text)
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.seats).toEqual({
      cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:3172' },
    })
    expect(parsed.value.tier1Scope).toBe('draft')
    expect(createCompanySeatsService(ws).providerFor('cfo')).toBe('company-node')
  })

  it('Given Hub 不可达，Then 抛错且本地快照保持不变', async () => {
    const ws = workspace('offline')
    const file = join(ws, '.dsh-company', 'collaboration.json')
    const before = readFileSync(file, 'utf8')
    await expect(syncHubSeatSnapshot({
      workspace: ws,
      token: 'hub-token',
      fetchImpl: async () => { throw new Error('hub offline') },
    })).rejects.toThrow(/hub offline/)
    expect(readFileSync(file, 'utf8')).toBe(before)
  })

  it('Given 没有 hub 配置，Then 不 fetch 也不改文件', async () => {
    const ws = workspace('legacy', false)
    let called = false
    const result = await syncHubSeatSnapshot({
      workspace: ws,
      token: 'hub-token',
      fetchImpl: async () => { called = true; throw new Error('should not fetch') },
    })
    expect(result.changed).toBe(false)
    expect(called).toBe(false)
  })
})

describe('Hub seats 快照同步边界分支', () => {
  it('空 workspace/token、缺文件或损坏 JSON、禁用配置都安全返回或抛错', async () => {
    expect(await syncHubSeatSnapshot({ workspace: '', token: 't' })).toEqual({ changed: false })
    expect(await syncHubSeatSnapshot({ workspace: root, token: '' })).toEqual({ changed: false })

    const missing = join(root, 'seat-missing')
    mkdirSync(missing, { recursive: true })
    expect(await syncHubSeatSnapshot({ workspace: missing, token: 't' })).toEqual({ changed: false })

    const corrupt = join(root, 'seat-corrupt')
    mkdirSync(join(corrupt, '.dsh-company'), { recursive: true })
    writeFileSync(join(corrupt, '.dsh-company', 'collaboration.json'), '{bad')
    await expect(syncHubSeatSnapshot({ workspace: corrupt, token: 't' })).rejects.toThrow(/seat snapshot sync/)

    const disabled = join(root, 'seat-disabled')
    mkdirSync(join(disabled, '.dsh-company'), { recursive: true })
    writeFileSync(join(disabled, '.dsh-company', 'collaboration.json'), JSON.stringify({ enabled: false, self: 'ceo', seats: {} }))
    expect(await syncHubSeatSnapshot({ workspace: disabled, token: 't' })).toEqual({ changed: false })
  })

  it('HTTP 失败 / 非法载荷 / 非 http endpoint 抛错；跳过坏行；未变化返回 changed=false', async () => {
    const ws = workspace('sync-edges')
    await expect(syncHubSeatSnapshot({
      workspace: ws,
      token: 't',
      fetchImpl: async () => new Response('no', { status: 500 }),
    })).rejects.toThrow(/HTTP 500/)

    await expect(syncHubSeatSnapshot({
      workspace: ws,
      token: 't',
      fetchImpl: async () => new Response('null', { status: 200 }),
    })).rejects.toThrow(/ok is not true/)

    await expect(syncHubSeatSnapshot({
      workspace: ws,
      token: 't',
      fetchImpl: async () => new Response(JSON.stringify({ ok: true, seats: 'nope' }), { status: 200 }),
    })).rejects.toThrow(/no seats array/)

    await expect(syncHubSeatSnapshot({
      workspace: ws,
      token: 't',
      fetchImpl: async () => new Response(JSON.stringify({
        ok: true,
        seats: [null, 42, { seat: 1, nodeId: 'cfo', endpoint: 'http://x' }, { seat: 'cfo', nodeId: 'cfo', endpoint: 'http://127.0.0.1:3172' }],
      }), { status: 200 }),
    })).resolves.toEqual({ changed: true })

    const before = readFileSync(join(ws, '.dsh-company', 'collaboration.json'), 'utf8')
    await expect(syncHubSeatSnapshot({
      workspace: ws,
      token: 't',
      fetchImpl: async () => new Response(JSON.stringify({
        ok: true,
        seats: [{ seat: 'cfo', nodeId: 'cfo', endpoint: 'http://127.0.0.1:3172' }],
      }), { status: 200 }),
    })).resolves.toEqual({ changed: false })
    expect(readFileSync(join(ws, '.dsh-company', 'collaboration.json'), 'utf8')).toBe(before)

    await expect(syncHubSeatSnapshot({
      workspace: ws,
      token: 't',
      fetchImpl: async () => new Response(JSON.stringify({
        ok: true,
        seats: [{ seat: 'cfo', nodeId: 'cfo', endpoint: 'not-a-url' }],
      }), { status: 200 }),
    })).rejects.toThrow(/non-http endpoint/)
  })

  // 负例留证 2026-12-23：BUG-1085 —— syncHubSeatSnapshot 未校验 ok === true，{ ok: false, seats: [] } 清空远程席位；纯空白 token 未拒。
  it('BUG-1085：{ ok: false, seats: [] } 抛错并保留原 seats；纯空白 token 跳过同步', async () => {
    const ws = workspace('sync-1085')
    const file = join(ws, '.dsh-company', 'collaboration.json')
    const before = readFileSync(file, 'utf8')
    await expect(syncHubSeatSnapshot({
      workspace: ws,
      token: '   ',
      fetchImpl: async () => { throw new Error('must not fetch with blank token') },
    })).resolves.toEqual({ changed: false })
    await expect(syncHubSeatSnapshot({
      workspace: ws,
      token: 't',
      fetchImpl: async () => new Response(JSON.stringify({ ok: false, seats: [] }), { status: 200 }),
    })).rejects.toThrow(/ok/iu)
    expect(readFileSync(file, 'utf8')).toBe(before)
  })
})

describe('collaboration.json 并发写入隔离（W1-S2）', () => {
  it('syncHubSeatSnapshot 跨 await 期间并发 setCompanyPulseOptIn 后双方更新均保留', async () => {
    const { setCompanyPulseOptIn } = await import('../../../packages/company-pack/src/host/company-node/hub-pulse-sync.ts')
    const ws = workspace('concurrent-pulse-and-seats')
    let releaseSeatsFetch!: () => void
    const seatsGate = new Promise<void>((resolve) => { releaseSeatsFetch = resolve })
    let seatsFetchStarted!: () => void
    const started = new Promise<void>((resolve) => { seatsFetchStarted = resolve })

    const seatPromise = syncHubSeatSnapshot({
      workspace: ws,
      token: 'hub-token',
      fetchImpl: async () => {
        seatsFetchStarted()
        await seatsGate
        return new Response(JSON.stringify({
          ok: true,
          seats: [{ seat: 'cfo', nodeId: 'cfo', endpoint: 'http://127.0.0.1:3172' }],
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      },
    })

    await started
    const pulseResult = await setCompanyPulseOptIn({
      workspace: ws,
      enabled: true,
      hubUrl: 'http://127.0.0.1:3170',
      hubToken: 'hub-token',
      fetchImpl: async (url) => {
        if (url.endsWith('/pulse/opt-in')) {
          return new Response(JSON.stringify({ ok: true }), { status: 200 })
        }
        return new Response(JSON.stringify({ ok: true, finalDocs: 2, seats: [] }), { status: 200 })
      },
    })
    expect(pulseResult.ok).toBe(true)

    releaseSeatsFetch()
    const seatResult = await seatPromise
    expect(seatResult.changed).toBe(true)

    const parsed = parseCollaborationSeats(readFileSync(join(ws, '.dsh-company', 'collaboration.json'), 'utf8'))
    expect(parsed.ok).toBe(true)
    if (!parsed.ok) return
    expect(parsed.value.pulseOptIn).toBe(true)
    expect(parsed.value.seats.cfo?.mode).toBe('remote')
  })
})
