/**
 * 2B-4 company pulse host bridge: voluntary opt-in/out, metadata-only snapshot pulls,
 * fallback on Hub failure and refresh polling guard (only when enabled && pulseOptIn).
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
    })).toEqual({ ok: true, enabled: false, syncWarning: 'HTTP 500' })

    const throwing = workspace()
    expect(await setCompanyPulseOptIn({
      workspace: throwing,
      enabled: false,
      hubUrl: 'http://hub.local',
      hubToken: 'tok',
      fetchImpl: async () => { throw new Error('hub down') },
    })).toEqual({ ok: true, enabled: false, syncWarning: 'hub down' })


    const localOnly = workspace()
    let called = false
    const off = await setCompanyPulseOptIn({
      workspace: localOnly,
      enabled: false,
      fetchImpl: async () => { called = true; return new Response('{}', { status: 200 }) },
    })
    expect(off).toEqual({ ok: true, enabled: false })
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
    })).toEqual({ ok: true, enabled: false, syncWarning: 'HTTP 403' })
    const failedSeats = parseCollaborationSeats(readFileSync(join(failed, '.dsh-company/collaboration.json'), 'utf8'))
    expect(failedSeats.ok && failedSeats.value.pulseOptIn).toBeUndefined()

    const thrown = workspace()
    expect(await setCompanyPulseOptIn({
      workspace: thrown,
      enabled: true,
      hubUrl: 'http://hub.local',
      hubToken: 'tok',
      fetchImpl: async () => { throw new Error('network down') },
    })).toEqual({ ok: true, enabled: false, syncWarning: 'network down' })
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
      fetchImpl: async () => new Response('{}', { status: 200 }),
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
        return new Response(JSON.stringify({ pulse: { finalDocs: 2, seats: [] } }), { status: 200 })
      },
    })
    expect(seenUrl).toBe('http://hub.local/pulse')
    expect(pulseFile(on)).toMatchObject({ enabled: true, finalDocs: 2 })
  })
})
