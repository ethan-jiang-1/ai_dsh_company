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

  // 负例留证 2026-12-20：BUG-824 —— `consult-http.ts` 超大请求先调 `req.destroy()` 导致客户端收不到 413（红）。
  it('BUG-824：超大请求返回完整 HTTP 413 JSON 且非 ECONNRESET', async () => {
    const server = await startRouteServer({})
    try {
      const res = await fetch(server.url, {
        method: 'POST',
        headers: { authorization: 'Bearer shared-token', 'content-type': 'application/json' },
        body: JSON.stringify({ ...VALID, prompt: 'x'.repeat(MAX_CONSULT_REQUEST_BYTES + 1024) }),
      })
      expect(res.status).toBe(413)
      expect(await res.text()).toContain('too large')
    } finally {
      await server.close()
    }
  })

  it('BUG-824：客户端传输中途断开不挂死服务，后续请求仍返回 200', async () => {
    const { createConnection } = await import('node:net')
    const server = await startRouteServer({})
    try {
      const port = Number(new URL(server.url).port)
      await new Promise<void>((resolve) => {
        const socket = createConnection({ host: '127.0.0.1', port })
        socket.on('connect', () => {
          socket.write([
            'POST /company-node/consult HTTP/1.1',
            'Host: 127.0.0.1',
            'Authorization: Bearer shared-token',
            'Content-Type: application/json',
            'Content-Length: 200',
            '',
            '{"partial":',
          ].join('\r\n'))
          setTimeout(() => { socket.destroy(); resolve() }, 20)
        })
      })
      const ok = await fetch(server.url, {
        method: 'POST',
        headers: { authorization: 'Bearer shared-token', 'content-type': 'application/json' },
        body: JSON.stringify(VALID),
      })
      expect(ok.status).toBe(200)
    } finally {
      await server.close()
    }
  })
})

// 负例留证 2026-12-23：BUG-1081 —— consult-http 未传递断开 AbortSignal，客户端断连后并发槽被占满。
describe('BUG-1081：consult-http 断开信号传播', () => {
  it('BUG-1081：客户端发送完请求体后断开 socket，deps.consult 收到 signal.aborted = true', async () => {
    const { createConnection } = await import('node:net')
    let aborted = false
    let started = (): void => {}
    const onStarted = new Promise<void>((resolve) => { started = resolve })
    const routes: Array<Parameters<ConsultWebServer['register']>[0]> = []
    registerCompanyNodeConsultRoute({
      register: (route) => {
        routes.push(route)
        return () => {}
      },
    }, {
      token: 'shared-token',
      consult: async (_input, signal) => {
        started()
        return await new Promise<DutyConsultReply>((resolve) => {
          if (signal?.aborted === true) {
            aborted = true
            resolve({ ok: false, failure: 'aborted' })
            return
          }
          const timer = setTimeout(() => { resolve({ ok: true, text: 'LATE' }) }, 400)
          signal?.addEventListener('abort', () => {
            clearTimeout(timer)
            aborted = true
            resolve({ ok: false, failure: 'aborted' })
          }, { once: true })
        })
      },
    })
    const route = routes[0]!
    const srv: Server = createServer((req, res) => { void route.handler(req, res) })
    await new Promise<void>((resolve) => { srv.listen(0, '127.0.0.1', () => { resolve() }) })
    try {
      const port = (srv.address() as AddressInfo).port
      const body = JSON.stringify(VALID)
      const socket = createConnection({ host: '127.0.0.1', port })
      socket.on('connect', () => {
        socket.write([
          'POST /company-node/consult HTTP/1.1',
          'Host: 127.0.0.1',
          'Authorization: Bearer shared-token',
          'Content-Type: application/json',
          `Content-Length: ${String(Buffer.byteLength(body))}`,
          '',
          body,
        ].join('\r\n'))
      })
      await onStarted
      socket.destroy()
      await new Promise(resolve => setTimeout(resolve, 120))
      expect(aborted).toBe(true)
    } finally {
      await new Promise<void>((done) => { srv.close(() => { done() }); srv.closeAllConnections() })
    }
  })
})
