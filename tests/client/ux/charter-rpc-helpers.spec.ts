import { describe, expect, it, vi } from 'vitest'
import {
  formatCharterRpcError,
  parseCharterBundleResult,
  readClientConnection,
} from '../../../packages/company-pack/src/client/ux/register-s3-ux.ts'

const t = (key: string, params?: Record<string, string>): string =>
  params?.message === undefined ? key : `${key}:${params.message}`

describe('company-charter RPC client helpers', () => {
  it('localizes every typed error code and keeps a meaningful generic fallback', () => {
    const cases: Array<[string, string]> = [
      ['company/forbidden', 'hq.charter.err.forbidden'],
      ['company/workspace-not-allowed', 'hq.charter.err.workspaceNotAllowed'],
      ['company/write-blocked', 'hq.charter.err.writeBlocked'],
      ['company/stale-cas', 'hq.charter.err.staleCas'],
      ['company/complex-clause', 'hq.charter.err.complexClause'],
      ['company/unanchored', 'hq.charter.err.unanchored'],
      ['company/ambiguous', 'hq.charter.err.ambiguous'],
      ['company/unreadable', 'hq.charter.err.unreadable'],
      ['company/write-failed', 'hq.charter.err.writeFailed'],
      ['company/invalid-input', 'hq.charter.err.invalidInput'],
      ['company/bad-request', 'hq.charter.err.invalidInput'],
      ['company/roundtrip-failed', 'hq.charter.err.invalidInput'],
    ]
    for (const [code, key] of cases) expect(formatCharterRpcError(t, { code })).toBe(key)
    expect(formatCharterRpcError(t, { code: 'company/other', message: 'retry later' }))
      .toBe('hq.charter.err.generic:retry later')
    expect(formatCharterRpcError(t, { code: 'company/other', message: '   ' }))
      .toBe('hq.charter.err.generic:company/other')
    expect(formatCharterRpcError(t, {})).toBe('hq.charter.err.generic:unknown')
  })

  it('accepts only a live connection with a callable rpc.call and forwards it bound to rpc', () => {
    expect(readClientConnection(null)).toBeUndefined()
    expect(readClientConnection({})).toBeUndefined()
    expect(readClientConnection({ get: () => null })).toBeUndefined()
    expect(readClientConnection({ get: () => ({ rpc: null }) })).toBeUndefined()
    expect(readClientConnection({ get: () => ({ rpc: { call: 42 } }) })).toBeUndefined()
    const call = vi.fn(function (this: unknown, ...args: unknown[]) { return { args, self: this } })
    const rpc = { call }
    const live = readClientConnection({ get: (name: string) => name === 'connection' ? { rpc } : undefined })
    expect(live).toBeDefined()
    expect(live?.rpc?.call('/company-charter', 'read', { workspacePath: '/ws' }, new AbortController().signal))
      .toEqual({ args: ['/company-charter', 'read', { workspacePath: '/ws' }, expect.any(AbortSignal)], self: rpc })
  })

  it('normalizes partial or malformed charter bundle results fail-closed to null/false', () => {
    expect(parseCharterBundleResult(null)).toBeNull()
    expect(parseCharterBundleResult('str')).toBeNull()
    const text = parseCharterBundleResult({
      companyRawText: 'company',
      policyRawText: 'policy',
      companyTruncated: true,
      policyTruncated: true,
    })
    expect(text).toEqual({
      companyRawText: 'company',
      policyRawText: 'policy',
      companyTruncated: true,
      policyTruncated: true,
    })
    expect(parseCharterBundleResult({ companyRawText: 42, policyRawText: null })).toEqual({
      companyRawText: null,
      policyRawText: null,
      companyTruncated: false,
      policyTruncated: false,
    })
  })
})
