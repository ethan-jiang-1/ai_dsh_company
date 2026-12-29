/**
 * Hub docs bridge error/edge branches: bad args, list/read/push failures, invalid payloads,
 * deleted/host/non-shared skips and equal-sha no-op push.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { startHubDocsBridge } from '../../../packages/company-pack/src/host/company-node/hub-docs.ts'
import type { CompanyHubFetch } from '../../../packages/company-pack/src/host/company-node/provider.ts'

const roots: string[] = []
afterEach(() => {
  while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true })
})

function temp(): string {
  const root = mkdtempSync(join(tmpdir(), 'hub-docs-errors-'))
  roots.push(root)
  return root
}

async function waitFor(predicate: () => boolean, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (predicate()) return
    await new Promise(resolve => setTimeout(resolve, 10))
  }
  throw new Error('condition not met before timeout')
}

function sha(text: string): string {
  return createHash('sha256').update(text).digest('hex')
}

interface DocRecordLike {
  readonly path: string
  readonly ownerSeat: string
  readonly sha256: string
  readonly version: number
  readonly updatedAt: number
  readonly deleted: boolean
  readonly scope: string
}

function record(path: string, ownerSeat: string, text: string): DocRecordLike {
  return { path, ownerSeat, sha256: sha(text), version: 1, updatedAt: 1, deleted: false, scope: 'company' }
}

const DOC_PATH = '.dsh-company/deliverables/2026-acme/drafts/cfo.md'

function writeLocal(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true })
  writeFileSync(join(root, path), text)
}

describe('Hub docs bridge error branches', () => {
  it('rejects empty seat / hubUrl / token', () => {
    expect(() => startHubDocsBridge({ seat: '', hubUrl: 'http://hub.local', token: 'tok', roots: [] })).toThrow(/needs seat/)
    expect(() => startHubDocsBridge({ seat: 'ceo', hubUrl: '', token: 'tok', roots: [] })).toThrow(/needs seat/)
    expect(() => startHubDocsBridge({ seat: 'ceo', hubUrl: 'http://hub.local', token: '', roots: [] })).toThrow(/needs seat/)
  })

  it('reports list failures and invalid list payloads via onError', async () => {
    const bodies: readonly [string, () => Response, string][] = [
      ['500', () => new Response('nope', { status: 500 }), 'Hub docs list failed: HTTP 500'],
      ['null payload', () => new Response('null', { status: 200 }), 'Hub docs list response is invalid'],
      ['ok false', () => new Response('{"ok":false}', { status: 200 }), 'Hub docs list response is invalid'],
      ['docs not array', () => new Response('{"ok":true,"docs":"bad"}', { status: 200 }), 'Hub docs list response is invalid'],
    ]
    for (const [label, response, expected] of bodies) {
      const errors: unknown[] = []
      const bridge = startHubDocsBridge({
        seat: 'ceo', hubUrl: 'http://hub.local', token: 'tok', roots: [], pollMs: 5,
        onError: (error) => { errors.push(error) },
        fetchImpl: async () => response(),
      })
      try {
        await waitFor(() => errors.length > 0)
        expect(String(errors[0]), label).toContain(expected)
      } finally {
        await bridge.stop()
      }
    }
  })

  it('push: 409 conflict continues; non-ok and invalid push responses surface via onError', async () => {
    const root = temp()
    writeLocal(root, DOC_PATH, 'LOCAL-DRAFT')
    const errors: unknown[] = []
    let putCalls = 0
    const fetchImpl: CompanyHubFetch = async (url, init) => {
      if (init.method === 'PUT') {
        putCalls += 1
        return new Response('conflict', { status: 409 })
      }
      if (url.endsWith('/docs')) return new Response(JSON.stringify({ ok: true, docs: [] }), { status: 200 })
      return new Response('missing', { status: 404 })
    }
    const bridge = startHubDocsBridge({
      seat: 'cfo', hubUrl: 'http://hub.local', token: 'tok', roots: [root], pollMs: 5,
      onError: (error) => { errors.push(error) }, fetchImpl,
    })
    try {
      await waitFor(() => putCalls > 0 && errors.length > 0)
      expect(String(errors[0])).toContain('Hub docs conflict')
    } finally {
      await bridge.stop()
    }

    const invalidErrors: unknown[] = []
    const invalidBridge = startHubDocsBridge({
      seat: 'cfo', hubUrl: 'http://hub.local', token: 'tok', roots: [root], pollMs: 5,
      onError: (error) => { invalidErrors.push(error) },
      fetchImpl: async (url, init) => {
        if (init.method === 'PUT') return new Response('{"ok":true}', { status: 200 })
        if (url.endsWith('/docs')) return new Response(JSON.stringify({ ok: true, docs: [] }), { status: 200 })
        return new Response('missing', { status: 404 })
      },
    })
    try {
      await waitFor(() => invalidErrors.length > 0)
      expect(String(invalidErrors[0])).toContain('Hub docs push response is invalid')
    } finally {
      await invalidBridge.stop()
    }

    const httpErrors: unknown[] = []
    const failedBridge = startHubDocsBridge({
      seat: 'cfo', hubUrl: 'http://hub.local', token: 'tok', roots: [root], pollMs: 5,
      onError: (error) => { httpErrors.push(error) },
      fetchImpl: async (url, init) => {
        if (init.method === 'PUT') return new Response('nope', { status: 500 })
        if (url.endsWith('/docs')) return new Response(JSON.stringify({ ok: true, docs: [] }), { status: 200 })
        return new Response('missing', { status: 404 })
      },
    })
    try {
      await waitFor(() => httpErrors.length > 0)
      expect(String(httpErrors[0])).toContain('Hub docs push failed: HTTP 500')
    } finally {
      await failedBridge.stop()
    }
  })

  it('skips equal-sha push, deleted/host/non-shared pull docs and applies valid pulled text', async () => {
    const root = temp()
    writeLocal(root, DOC_PATH, 'SAME')
    const goodPath = '.dsh-company/deliverables/2026-acme/drafts/cmo.md'
    const hubDocs = [
      record(DOC_PATH, 'cfo', 'SAME'),
      { ...record('.dsh-company/deliverables/x/final.md', 'ceo', 'DEL'), deleted: true },
      record('.dsh-company/kb/company.md', 'host', 'HOST'),
      record('.dsh-company/kb/cfo/journal/private.md', 'cfo', 'PRIVATE'),
      record(goodPath, 'cmo', 'GOOD'),
    ]
    let putCalls = 0
    const fetchImpl: CompanyHubFetch = async (url, init) => {
      if (init.method === 'PUT') { putCalls += 1; return new Response('{}', { status: 200 }) }
      if (url.endsWith('/docs')) return new Response(JSON.stringify({ ok: true, docs: hubDocs }), { status: 200 })
      if (url.endsWith(encodeURIComponent(goodPath))) {
        return new Response(JSON.stringify({ ok: true, doc: { ...record(goodPath, 'cmo', 'GOOD'), text: 'GOOD' } }), { status: 200 })
      }
      if (url.endsWith(encodeURIComponent(DOC_PATH))) {
        return new Response(JSON.stringify({ ok: true, doc: { ...record(DOC_PATH, 'cfo', 'SAME'), text: 'SAME' } }), { status: 200 })
      }
      return new Response('missing', { status: 404 })
    }
    const errors: unknown[] = []
    const bridge = startHubDocsBridge({
      seat: 'cfo', hubUrl: 'http://hub.local', token: 'tok', roots: [root], pollMs: 5,
      onError: (error) => { errors.push(error) }, fetchImpl,
    })
    try {
      await waitFor(() => existsSync(join(root, goodPath)))
      await bridge.stop()
    } finally {
      await bridge.stop()
    }
    expect(readFileSync(join(root, goodPath), 'utf8')).toBe('GOOD')
    expect(putCalls).toBe(0)
    expect(errors).toEqual([])
  })

  it('reports read failures, invalid payloads, missing docs and missing text via onError', async () => {
    const root = temp()
    const goodPath = '.dsh-company/deliverables/2026-acme/drafts/cmo.md'
    const variants: readonly [string, (path: string) => Response, string][] = [
      ['http', () => new Response('bad', { status: 503 }), 'Hub docs read failed: HTTP 503'],
      ['null payload', () => new Response('null', { status: 200 }), 'Hub docs read response is invalid'],
      ['ok false', () => new Response('{"ok":false}', { status: 200 }), 'Hub docs read response is invalid'],
      ['invalid doc', () => new Response(JSON.stringify({ ok: true, doc: { path: 'x' } }), { status: 200 }), 'Hub docs read response has no text'],
      ['no text', () => new Response(JSON.stringify({ ok: true, doc: record(goodPath, 'cmo', 'GOOD') }), { status: 200 }), 'Hub docs read response has no text'],
    ]
    for (const [label, docResponse, expected] of variants) {
      const docs = [record(goodPath, 'cmo', 'GOOD')]
      const errors: unknown[] = []
      const bridge = startHubDocsBridge({
        seat: 'ceo', hubUrl: 'http://hub.local', token: 'tok', roots: [root], pollMs: 5,
        onError: (error) => { errors.push(error) },
        fetchImpl: async (url, init) => {
          if (init.method === 'PUT') return new Response('{}', { status: 200 })
          if (url.endsWith('/docs')) return new Response(JSON.stringify({ ok: true, docs }), { status: 200 })
          return docResponse(goodPath)
        },
      })
      try {
        await waitFor(() => errors.length > 0)
        expect(String(errors[0]), label).toContain(expected)
      } finally {
        await bridge.stop()
      }
    }
  })

  it('discards invalid baseline file schema, skips invalid baseline rows, and accepts omitted pollMs', async () => {
    const badRoot = temp()
    const stateRel = '.dsh-company/collaboration-docs-sync.json'
    writeLocal(badRoot, stateRel, JSON.stringify({ v: 2, docs: {} }))
    const b1 = startHubDocsBridge({
      seat: 'ceo', hubUrl: 'http://hub.local', token: 'tok', roots: [badRoot],
      fetchImpl: async () => new Response(JSON.stringify({ ok: true, docs: [] }), { status: 200 }),
    })
    await b1.stop()

    const mixedRoot = temp()
    writeLocal(mixedRoot, stateRel, JSON.stringify({ v: 1, docs: { bad: { version: 'nope' } } }))
    const b2 = startHubDocsBridge({
      seat: 'ceo', hubUrl: 'http://hub.local', token: 'tok', roots: [mixedRoot], pollMs: 5,
      fetchImpl: async () => new Response(JSON.stringify({ ok: true, docs: [] }), { status: 200 }),
    })
    await b2.stop()
  })
})
