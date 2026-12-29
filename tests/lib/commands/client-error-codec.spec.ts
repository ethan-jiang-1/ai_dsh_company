import { describe, expect, it } from 'vitest'
import {
  CLIENT_ERROR_COMMAND_PREFIX,
  CLIENT_ERROR_PAYLOAD_MAX_CHARS,
  decodeClientErrorPayload,
  encodeClientErrorPayload,
  type ClientErrorPayload,
} from '../../../packages/company-pack/src/lib/commands/client-error-codec.ts'

describe('client-error command codec（W4 单源 Command Codec 续）', () => {
  it('encode → decode 往返保真（含 stack/at/href 与特殊字符）', () => {
    const payload: ClientErrorPayload = {
      kind: 'rejection',
      message: 'Unhandled: 超时 & "引号" / 100% — \\n not newline',
      stack: 'Error: boom\n    at foo (http://x/y.js:1:1)',
      at: 1_700_000_000_000,
      href: 'http://127.0.0.1:3080/?token=abc#frag',
    }
    const encoded = encodeClientErrorPayload(payload)
    expect(encoded.startsWith(CLIENT_ERROR_COMMAND_PREFIX)).toBe(true)
    expect(decodeClientErrorPayload(encoded)).toEqual({ ok: true, payload })
  })

  it('空载荷 / 超长 / 非法编码 / 非对象 / 缺 message → 结构化错误码', () => {
    expect(decodeClientErrorPayload('client-error   ')).toEqual({ ok: false, code: 'empty' })
    expect(decodeClientErrorPayload(`client-error ${'a'.repeat(CLIENT_ERROR_PAYLOAD_MAX_CHARS + 1)}`)).toEqual({ ok: false, code: 'too-long' })
    expect(decodeClientErrorPayload('client-error not%ZZjson')).toEqual({ ok: false, code: 'malformed' })
    expect(decodeClientErrorPayload(`client-error ${encodeURIComponent('[1,2]')}`)).toEqual({ ok: false, code: 'not-object' })
    expect(decodeClientErrorPayload(`client-error ${encodeURIComponent('{"message":"  "}')}`)).toEqual({ ok: false, code: 'missing-message' })
    expect(decodeClientErrorPayload('status')).toEqual({ ok: false, code: 'malformed' })
  })

  it('未知 kind 回落 error；缺省 stack/href/at 不发明字段', () => {
    const decoded = decodeClientErrorPayload(`client-error ${encodeURIComponent(JSON.stringify({ kind: 'weird', message: 'm' }))}`)
    expect(decoded).toEqual({ ok: true, payload: { kind: 'error', message: 'm' } })
  })
})
