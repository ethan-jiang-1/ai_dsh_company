/**
 * company-node consult HTTP handler (S1):
 * 证明：Bearer（含缺 token/长度差异）先于 body 校验；非 POST 405；schema/版本/角色非法 400；
 *       成功/失败回复原样映射并调用值班 manager；未捕获异常 500。
 * 不证明：真实 webServer 绑定与网络监听（双节点车道另证）。
 */
import { describe, expect, it } from 'vitest'
import {
  handleCompanyNodeConsultRequest,
  type ConsultHttpDeps,
} from '../../../packages/company-pack/src/host/company-node/consult-http.ts'

const input = {
  consultId: 'consult-1',
  from: 'ceo',
  to: 'cfo',
  threadKey: 'session-1',
  prompt: 'Should we approve?',
}

function request(body: unknown, overrides: Partial<{ method: string; authorization: string }> = {}) {
  return {
    method: overrides.method ?? 'POST',
    authorization: overrides.authorization ?? 'Bearer shared-token',
    body: body === undefined ? '' : JSON.stringify(body),
  }
}

function makeDeps(overrides: Partial<ConsultHttpDeps> = {}): ConsultHttpDeps {
  return {
    token: 'shared-token',
    consult: async () => ({ ok: true, text: 'ANSWER', generation: 1, sessionId: 'duty-x' }),
    ...overrides,
  }
}

describe('Scenario: company-node consult HTTP handler', () => {
  it('Given 无/错/长度不同的 Bearer，When POST，Then 403 且不调用值班', async () => {
    let calls = 0
    const deps = makeDeps({ consult: async () => { calls += 1; return { ok: true, text: 'X' } } })
    for (const authorization of [undefined, 'Bearer wrong', 'Bearer short', 'Basic shared-token', 'Bearer ']) {
      const response = await handleCompanyNodeConsultRequest({
        method: 'POST',
        ...(authorization === undefined ? {} : { authorization }),
        body: JSON.stringify({ version: 1, ...input }),
      }, deps)
      expect(response.status, String(authorization)).toBe(403)
    }
    expect(calls).toBe(0)
  })

  it('Given 节点未配置 token，When POST，Then 403（不暴露匿名路由）', async () => {
    const deps = makeDeps({ token: undefined })
    const response = await handleCompanyNodeConsultRequest(request({ version: 1, ...input }), deps)
    expect(response.status).toBe(403)
  })

  it('Given 有效 Bearer，When 非 POST，Then 405；合法体调用 manager 并返回文本', async () => {
    let seen: unknown
    const deps = makeDeps({ consult: async (value) => { seen = value; return { ok: true, text: 'ANSWER', generation: 1 } } })
    expect((await handleCompanyNodeConsultRequest(request({ version: 1, ...input }, { method: 'GET' }), deps)).status).toBe(405)
    const response = await handleCompanyNodeConsultRequest(request({ version: 1, ...input }), deps)
    expect(response.status).toBe(200)
    expect(JSON.parse(response.body)).toMatchObject({ ok: true, text: 'ANSWER', generation: 1 })
    expect(seen).toEqual(input)
  })

  it('Given 坏 JSON / 版本 / 角色 / 空 prompt，Then 400 且 manager 不调用', async () => {
    let calls = 0
    const deps = makeDeps({ consult: async () => { calls += 1; return { ok: true, text: 'X' } } })
    for (const body of ['{', { version: 2, ...input }, { version: 1, ...input, from: 'nope' }, { version: 1, ...input, prompt: '' }]) {
      const response = await handleCompanyNodeConsultRequest({
        method: 'POST',
        authorization: 'Bearer shared-token',
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }, deps)
      expect(response.status, JSON.stringify(body)).toBe(400)
    }
    expect(calls).toBe(0)
  })

  it('Given manager 返回 blocked/failed，Then 200 携带 failure 与 generation；抛错则 500', async () => {
    const deps = makeDeps({ consult: async () => ({ ok: false, failure: 'blocked', diagnostic: 'blocked', generation: 2 }) })
    const response = await handleCompanyNodeConsultRequest(request({ version: 1, ...input }), deps)
    expect(response.status).toBe(200)
    expect(JSON.parse(response.body)).toMatchObject({ ok: false, failure: 'blocked', generation: 2 })
    const thrown = makeDeps({ consult: async () => { throw new Error('boom') } })
    expect((await handleCompanyNodeConsultRequest(request({ version: 1, ...input }), thrown)).status).toBe(500)
  })
})
