/**
 * S1 company-node consult HTTP Node 适配层: registerCompanyNodeConsultRoute 用真实
 * node:http 服务器 + fetch 覆盖路由登记、鉴权、方法、请求体校验与响应写回。
 */
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { describe, expect, it } from 'vitest'
import {
  MAX_CONSULT_REQUEST_BYTES,
  parseCompanyNodeConsultBody,
  registerCompanyNodeConsultRoute,
  type ConsultWebServer,
} from '../../../packages/company-pack/src/host/company-node/consult-http.ts'
import type { DutyConsultInput, DutyConsultReply } from '../../../packages/company-pack/src/host/company-node/duty-shell.ts'

const VALID = {
  version: 1,
  consultId: 'consult-1',
  from: 'ceo',
  to: 'cfo',
  threadKey: 'session-1',
  prompt: 'Should we approve?',
}

interface RouteHandle {
  readonly url: string
  readonly close: () => Promise<void>
}

function startRouteServer(deps: {
  readonly token?: string
  readonly consult?: (input: DutyConsultInput) => Promise<DutyConsultReply>
}): Promise<RouteHandle> {
  const routes: Array<Parameters<ConsultWebServer['register']>[0]> = []
  registerCompanyNodeConsultRoute({
    register: (route) => {
      routes.push(route)
      return () => {}
    },
  }, {
    token: deps.token ?? 'shared-token',
    consult: deps.consult ?? (async () => ({ ok: true, text: 'ANSWER' })),
  })
  const route = routes[0]
  if (route === undefined) throw new Error('consult route was not registered')
  const server: Server = createServer((req, res) => { void route.handler(req, res) })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as AddressInfo
      resolve({
        url: `http://127.0.0.1:${String(address.port)}/company-node/consult`,
        close: () => new Promise<void>((done) => {
          server.close(() => { done() })
          server.closeAllConnections()
        }),
      })
    })
  })
}

describe('consult-http Node adapter (real HTTP server)', () => {
  it('answers a valid POST with 200 and forwards the parsed body', async () => {
    const seen: DutyConsultInput[] = []
    const server = await startRouteServer({
      consult: async (input) => {
        seen.push(input)
        return { ok: true, text: 'ANSWER' }
      },
    })
    try {
      const response = await fetch(server.url, {
        method: 'POST',
        headers: { authorization: 'Bearer shared-token', 'content-type': 'application/json' },
        body: JSON.stringify(VALID),
      })
      expect(response.status).toBe(200)
      expect(await response.text()).toContain('ANSWER')
      expect(seen[0]).toMatchObject({ consultId: 'consult-1', from: 'ceo' })
    } finally {
      await server.close()
    }
  })

  it('rejects non-POST, missing auth and invalid bodies', async () => {
    const server = await startRouteServer({})
    try {
      const auth = { authorization: 'Bearer shared-token' }
      expect((await fetch(server.url, { method: 'GET', headers: auth })).status).toBe(405)
      expect((await fetch(server.url, { method: 'POST', body: JSON.stringify(VALID) })).status).toBe(403)
      expect((await fetch(server.url, {
        method: 'POST', headers: auth, body: '{not json',
      })).status).toBe(400)
      expect((await fetch(server.url, {
        method: 'POST', headers: auth, body: JSON.stringify({ ...VALID, prompt: '' }),
      })).status).toBe(400)
    } finally {
      await server.close()
    }
  })

  it('parseCompanyNodeConsultBody rejects oversized/non-object/missing fields', () => {
    expect(parseCompanyNodeConsultBody('x'.repeat(MAX_CONSULT_REQUEST_BYTES + 1))).toEqual({
      ok: false, error: 'request body too large',
    })
    expect(parseCompanyNodeConsultBody('[]')).toEqual({ ok: false, error: 'request body must be an object' })
    expect(parseCompanyNodeConsultBody('null')).toEqual({ ok: false, error: 'request body must be an object' })
    expect(parseCompanyNodeConsultBody(JSON.stringify({ ...VALID, consultId: '  ' }))).toEqual({
      ok: false, error: 'consultId is required',
    })
    expect(parseCompanyNodeConsultBody(JSON.stringify({ ...VALID, to: 'ghost' }))).toEqual({
      ok: false, error: 'to must be a company role id',
    })
    expect(parseCompanyNodeConsultBody(JSON.stringify({ ...VALID, threadKey: '' }))).toEqual({
      ok: false, error: 'threadKey is required',
    })
  })
})
