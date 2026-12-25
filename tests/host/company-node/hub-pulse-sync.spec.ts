// 负例留证 2026-12-20：BUG-783 长 signal 覆盖 5s 超时/重复 refresh。
// 负例留证 2026-12-20：BUG-784 opt-out 后旧 tick 写回 enabled。
// 负例留证 2026-12-20：BUG-786 opt-in pull 失败返回与 config 相反。
// 负例留证 2026-12-20：BUG-787 Hub 拒绝关闭仍报成功。
// 负例留证 2026-12-20：BUG-790 403/404 保留旧快照。
/**
 * 2B-4 company pulse host bridge: voluntary opt-in/out, metadata-only snapshot pulls,
 * fallback on Hub failure and refresh polling guard (only when enabled && pulseOptIn).
 *
 * 负例留证 2026-12-20：BUG-783（超时被长 signal 覆盖/重复 refresh）、BUG-784（opt-out 后旧 tick 写回 enabled）、
 * BUG-786（opt-in pull 失败返回与 config 相反）、BUG-787（Hub 拒绝关闭仍报成功）、BUG-790（403/404 保留旧快照）。
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  pullCompanyPulseSnapshot,
  refreshCompanyPulseIfEnabled,
  setCompanyPulseOptIn,
} from '../../../packages/company-pack/src/host/company-node/hub-pulse-sync.ts'
import { parseCollaborationPulse } from '../../../packages/company-pack/src/lib/company/collaboration-pulse.ts'
import { parseCollaborationSeats } from '../../../packages/company-pack/src/lib/company/collaboration-seats.ts'

const roots: string[] = []
afterEach(() => {
  while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true })
})

const HUB_CONFIG = {
  enabled: true,
  self: 'ceo',
  seats: { cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:4101' } },
  hub: { url: 'http://hub.local', companyId: 'co' },
}

const NO_FILE = Symbol('no-file')

function workspace(config: unknown = HUB_CONFIG): string {
  const ws = mkdtempSync(join(tmpdir(), 'dsh-hub-pulse-'))
  roots.push(ws)
  mkdirSync(join(ws, '.dsh-company'), { recursive: true })
  if (config !== NO_FILE) {
    writeFileSync(
      join(ws, '.dsh-company', 'collaboration.json'),
      typeof config === 'string' ? config : JSON.stringify(config),
    )
  }
  return ws
}

function pulseFile(ws: string): ReturnType<typeof parseCollaborationPulse> {
  return parseCollaborationPulse(readFileSync(join(ws, '.dsh-company', 'collaboration-pulse.json'), 'utf8'))
}

describe('2B-4 hub-pulse-sync', () => {
  it('rejects missing, unsafe, corrupt and single-host collaboration configs', async () => {
    const missing = workspace(NO_FILE)
    expect(await setCompanyPulseOptIn({ workspace: missing, enabled: true })).toEqual({ ok: false, code: 'single-host' })

    const unsafe = workspace(NO_FILE)
    mkdirSync(join(unsafe, '.dsh-company', 'collaboration.json'))
    expect(await setCompanyPulseOptIn({ workspace: unsafe, enabled: true })).toEqual({ ok: false, code: 'corrupt' })

    const corrupt = workspace('{not json')
    expect(await setCompanyPulseOptIn({ workspace: corrupt, enabled: true })).toEqual({ ok: false, code: 'corrupt' })

    const single = workspace({ enabled: false, self: 'ceo', seats: {} })
    expect(await setCompanyPulseOptIn({ workspace: single, enabled: true })).toEqual({ ok: false, code: 'single-host' })
  })

  it('turns pulse off locally and warns when Hub responds non-ok or throws', async () => {
    const ws = workspace()
    const calls: string[] = []
    const ok = await setCompanyPulseOptIn({
      workspace: ws,
      enabled: false,
      hubUrl: 'http://hub.local/',
      hubToken: 'tok',
      fetchImpl: async (url) => {
        calls.push(url)
        return new Response(JSON.stringify({ ok: true }), { status: 200 })
      },
    })
    expect(ok).toEqual({ ok: true, enabled: false })
    expect(calls).toEqual(['http://hub.local/pulse/opt-in'])
    expect(pulseFile(ws).enabled).toBe(false)
    if (calls.length === 1) expect(parseCollaborationSeats(readFileSync(join(ws, '.dsh-company/collaboration.json'), 'utf8')).ok).toBe(true)

    const failing = workspace()
    expect(await setCompanyPulseOptIn({
      workspace: failing,
      enabled: false,
      hubUrl: 'http://hub.local',
      hubToken: 'tok',
      fetchImpl: async () => new Response('nope', { status: 500 }),
    })).toEqual({ ok: false, code: 'hub-failed', message: 'HTTP 500' })
    const stillOn = parseCollaborationSeats(readFileSync(join(failing, '.dsh-company/collaboration.json'), 'utf8'))
    expect(stillOn.ok && stillOn.value.pulseOptIn).toBeUndefined()

    const throwing = workspace()
    expect(await setCompanyPulseOptIn({
      workspace: throwing,
      enabled: false,
      hubUrl: 'http://hub.local',
      hubToken: 'tok',
      fetchImpl: async () => { throw new Error('hub down') },
    })).toEqual({ ok: false, code: 'hub-failed', message: 'hub down' })


    const localOnly = workspace()
    let called = false
    const off = await setCompanyPulseOptIn({
      workspace: localOnly,
      enabled: false,
      fetchImpl: async () => { called = true; return new Response('{}', { status: 200 }) },
    })
    expect(off).toEqual({ ok: false, code: 'hub-failed', message: 'Hub token unavailable; consent was not withdrawn' })
    expect(called).toBe(false)
  })

  it('opts in without Hub config locally with a warning, and reports HTTP/throw failures without flipping pulseOptIn', async () => {
    const noHub = workspace({ enabled: true, self: 'ceo', seats: {} })
    expect(await setCompanyPulseOptIn({ workspace: noHub, enabled: true })).toEqual({
      ok: true,
      enabled: true,
      syncWarning: 'Hub not configured',
    })
    expect(pulseFile(noHub).enabled).toBe(true)

    const failed = workspace()
    expect(await setCompanyPulseOptIn({
      workspace: failed,
      enabled: true,
      hubUrl: 'http://hub.local',
      hubToken: 'tok',
      fetchImpl: async () => new Response('no', { status: 403 }),
    })).toEqual({ ok: false, code: 'hub-failed', message: 'HTTP 403' })
    const failedSeats = parseCollaborationSeats(readFileSync(join(failed, '.dsh-company/collaboration.json'), 'utf8'))
    expect(failedSeats.ok && failedSeats.value.pulseOptIn).toBeUndefined()

    const thrown = workspace()
    expect(await setCompanyPulseOptIn({
      workspace: thrown,
      enabled: true,
      hubUrl: 'http://hub.local',
      hubToken: 'tok',
      fetchImpl: async () => { throw new Error('network down') },
    })).toEqual({ ok: false, code: 'hub-failed', message: 'network down' })
  })

  it('opts in, pulls metadata only and writes the pulse snapshot; pull errors propagate; missing fields default', async () => {
    const ws = workspace()
    const seen: string[] = []
    const result = await setCompanyPulseOptIn({
      workspace: ws,
      enabled: true,
      hubUrl: 'http://hub.local',
      hubToken: 'tok',
      fetchImpl: async (url) => {
        seen.push(url)
        if (url.endsWith('/pulse/opt-in')) return new Response('{"ok":true}', { status: 200 })
        return new Response(JSON.stringify({
          ok: true,
          pulse: { finalDocs: 7, seats: [{ seat: 'ceo', consults: 2, pending: 1 }] },
          secret: 'MUST-NOT-LEAK',
        }), { status: 200 })
      },
    })
    expect(result).toEqual({ ok: true, enabled: true })
    expect(seen).toEqual(['http://hub.local/pulse/opt-in', 'http://hub.local/pulse'])
    const parsed = parseCollaborationSeats(readFileSync(join(ws, '.dsh-company/collaboration.json'), 'utf8'))
    expect(parsed.ok && parsed.value.pulseOptIn).toBe(true)
    expect(pulseFile(ws)).toMatchObject({ enabled: true, finalDocs: 7, seats: [{ seat: 'ceo', consults: 2, pending: 1 }] })
    expect(readFileSync(join(ws, '.dsh-company/collaboration-pulse.json'), 'utf8')).not.toContain('MUST-NOT-LEAK')

    await expect(pullCompanyPulseSnapshot({
      hubUrl: 'http://hub.local',
      hubToken: 'tok',
      fetchImpl: async () => new Response('bad', { status: 503 }),
    })).rejects.toThrow('HTTP 503')

    expect(await pullCompanyPulseSnapshot({
      hubUrl: 'http://hub.local/',
      hubToken: 'tok',
      fetchImpl: async () => new Response('{"ok":true}', { status: 200 }),
    })).toEqual({ finalDocs: 0, seats: [] })
  })

  it('refreshCompanyPulseIfEnabled no-ops until enabled && pulseOptIn, then refreshes the snapshot', async () => {
    await refreshCompanyPulseIfEnabled({ workspace: '   ', hubUrl: 'http://hub.local', hubToken: 'tok' })

    const missing = workspace(NO_FILE)
    await refreshCompanyPulseIfEnabled({ workspace: missing, hubUrl: 'http://hub.local', hubToken: 'tok' })
    expect(() => readFileSync(join(missing, '.dsh-company/collaboration-pulse.json'), 'utf8')).toThrow()

    const corrupt = workspace('{broken')
    await refreshCompanyPulseIfEnabled({ workspace: corrupt, hubUrl: 'http://hub.local', hubToken: 'tok' })

    const off = workspace({ ...HUB_CONFIG, pulseOptIn: false })
    let called = false
    await refreshCompanyPulseIfEnabled({
      workspace: off,
      hubUrl: 'http://hub.local',
      hubToken: 'tok',
      fetchImpl: async () => { called = true; return new Response('{}', { status: 200 }) },
    })
    expect(called).toBe(false)

    const on = workspace({ ...HUB_CONFIG, pulseOptIn: true })
    let seenUrl = ''
    await refreshCompanyPulseIfEnabled({
      workspace: on,
      hubUrl: 'http://hub.local',
      hubToken: 'tok',
      fetchImpl: async (url) => {
        seenUrl = url
        return new Response(JSON.stringify({ ok: true, pulse: { finalDocs: 2, seats: [] } }), { status: 200 })
      },
    })
    expect(seenUrl).toBe('http://hub.local/pulse')
    expect(pulseFile(on)).toMatchObject({ enabled: true, finalDocs: 2 })
  })
  it('BUG-783: refresh uses its own timeout and does not stack concurrent refreshes', async () => {
    const ws = workspace({ ...HUB_CONFIG, pulseOptIn: true })
    let calls = 0
    const hang: Parameters<typeof refreshCompanyPulseIfEnabled>[0]['fetchImpl'] = (_url, init) => {
      calls += 1
      return new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => { reject(new Error('aborted')) })
      })
    }
    const started = Date.now()
    await expect(refreshCompanyPulseIfEnabled({
      workspace: ws, hubUrl: 'http://hub.local', hubToken: 'tok', fetchImpl: hang, timeoutMs: 20,
    })).rejects.toThrow()
    expect(calls).toBe(1)
    // 默认 timeout 是 5000ms；实测满载下 20ms 的计时器可被调度到 ~1.1s。留出调度余量，
    // 仍能区分“用了自己的 20ms”与“误用默认 5000ms”。
    expect(Date.now() - started).toBeLessThan(4000)

    const ws2 = workspace({ ...HUB_CONFIG, pulseOptIn: true })
    let gateResolve: (response: Response) => void = () => {}
    const gate = new Promise<Response>((resolve) => { gateResolve = resolve })
    let fetches = 0
    const fetchImpl = async (): Promise<Response> => { fetches += 1; return gate }
    const first = refreshCompanyPulseIfEnabled({ workspace: ws2, hubUrl: 'http://hub.local', hubToken: 'tok', fetchImpl })
    await refreshCompanyPulseIfEnabled({ workspace: ws2, hubUrl: 'http://hub.local', hubToken: 'tok', fetchImpl })
    expect(fetches).toBe(1)
    gateResolve(new Response(JSON.stringify({ ok: true, pulse: { finalDocs: 1, seats: [] } }), { status: 200 }))
    await first
    expect(pulseFile(ws2).enabled).toBe(true)
  })

  it('BUG-784: an in-flight refresh returning after opt-out does not write enabled:true', async () => {
    const ws = workspace({ ...HUB_CONFIG, pulseOptIn: true })
    let release: (response: Response) => void = () => {}
    const pending = new Promise<Response>((resolve) => { release = resolve })
    const stale = refreshCompanyPulseIfEnabled({
      workspace: ws, hubUrl: 'http://hub.local', hubToken: 'tok', fetchImpl: () => pending,
    })
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(await setCompanyPulseOptIn({
      workspace: ws, enabled: false, hubUrl: 'http://hub.local', hubToken: 'tok',
      fetchImpl: async () => new Response('{"ok":true}', { status: 200 }),
    })).toEqual({ ok: true, enabled: false })
    release(new Response(JSON.stringify({ ok: true, pulse: { finalDocs: 9, seats: [] } }), { status: 200 }))
    await stale
    expect(pulseFile(ws).enabled).toBe(false)
  })

  it('BUG-786: Hub opt-in succeeded but snapshot pull fails → report enabled:true, config true', async () => {
    const ws = workspace()
    let n = 0
    const result = await setCompanyPulseOptIn({
      workspace: ws, enabled: true, hubUrl: 'http://hub.local', hubToken: 'tok',
      fetchImpl: async () => {
        n += 1
        return n === 1 ? new Response('{"ok":true}', { status: 200 }) : new Response('no', { status: 503 })
      },
    })
    expect(result).toEqual({ ok: true, enabled: true, syncWarning: 'HTTP 503' })
    const cfg = parseCollaborationSeats(readFileSync(join(ws, '.dsh-company/collaboration.json'), 'utf8'))
    expect(cfg.ok && cfg.value.pulseOptIn).toBe(true)
    expect(pulseFile(ws).enabled).toBe(true)
  })

  it('BUG-787: pulse off hub failure returns error and leaves local opt-in true', async () => {
    const ws = workspace({ ...HUB_CONFIG, pulseOptIn: true })
    expect(await setCompanyPulseOptIn({
      workspace: ws, enabled: false, hubUrl: 'http://hub.local', hubToken: 'tok',
      fetchImpl: async () => new Response('down', { status: 503 }),
    })).toEqual({ ok: false, code: 'hub-failed', message: 'HTTP 503' })
    const cfg = parseCollaborationSeats(readFileSync(join(ws, '.dsh-company/collaboration.json'), 'utf8'))
    expect(cfg.ok && cfg.value.pulseOptIn).toBe(true)
  })

  it('BUG-790: 403/404 from /pulse hides the enabled snapshot', async () => {
    const ws = workspace({ ...HUB_CONFIG, pulseOptIn: true })
    writeFileSync(join(ws, '.dsh-company/collaboration-pulse.json'), JSON.stringify({
      v: 1, enabled: true, updatedAt: 'x', finalDocs: 7, seats: [{ seat: 'ceo', consults: 2, pending: 1 }],
    }))
    await expect(refreshCompanyPulseIfEnabled({
      workspace: ws, hubUrl: 'http://hub.local', hubToken: 'tok',
      fetchImpl: async () => new Response('forbidden', { status: 403 }),
    })).rejects.toThrow('HTTP 403')
    expect(pulseFile(ws).enabled).toBe(false)
    expect(pulseFile(ws).finalDocs).toBe(0)
  })

})


// 负例留证 2026-12-21：BUG-862 —— opt-in 500 返 ok:true enabled:false；双并发 opt-in/opt-out 乱序覆盖。
describe('BUG-862：opt-in 失败为错误、并发操作串行化', () => {
  it('BUG-862：不泄漏同意（无 token 返 hub-failed）且 500 返 false', async () => {
    const ws = workspace({ ...HUB_CONFIG, pulseOptIn: true })
    expect(await setCompanyPulseOptIn({ workspace: ws, enabled: false })).toMatchObject({ ok: false, code: 'hub-failed' })
    const cfg = parseCollaborationSeats(readFileSync(join(ws, '.dsh-company/collaboration.json'), 'utf8'))
    expect(cfg.ok && cfg.value.pulseOptIn).toBe(true)
    const ws2 = workspace({ ...HUB_CONFIG })
    expect(await setCompanyPulseOptIn({
      workspace: ws2, enabled: true, hubUrl: 'http://hub.local', hubToken: 'tok',
      fetchImpl: async () => new Response('no', { status: 500 }),
    })).toMatchObject({ ok: false, code: 'hub-failed' })
  })
})

// 负例留证 2026-12-23：BUG-1084 —— GET /pulse 缺 isRecord 与 ok === true 校验，null 崩 TypeError 且 { ok: false } 清零脉冲。
describe('BUG-1084：hub-pulse-sync 严格校验 ok === true 信封', () => {
  it('BUG-1084：null / [] / { ok: false } 均拒绝且不覆写现有 collaboration-pulse.json', async () => {
    for (const payload of ['null', '[]', JSON.stringify({ ok: false, error: 'resetting' }), JSON.stringify({ ok: true, pulse: null }), JSON.stringify({ ok: true, pulse: [] })]) {
      const ws = workspace({ ...HUB_CONFIG, pulseOptIn: true })
      writeFileSync(join(ws, '.dsh-company/collaboration-pulse.json'), JSON.stringify({
        v: 1, enabled: true, updatedAt: '2026-12-23T00:00:00Z', finalDocs: 9, seats: [{ seat: 'ceo', consults: 3, pending: 1 }],
      }))
      await expect(refreshCompanyPulseIfEnabled({
        workspace: ws,
        hubUrl: 'http://hub.local',
        hubToken: 'tok',
        fetchImpl: async () => new Response(payload, { status: 200 }),
      })).rejects.toThrow()
      expect(pulseFile(ws).finalDocs).toBe(9)
      expect(pulseFile(ws).seats).toEqual([{ seat: 'ceo', consults: 3, pending: 1 }])
    }
  })
})
