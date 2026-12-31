/**
 * Host `/company-charter` RPC & `writeCharterIdentity`/`writePolicyLineCas` safety suite.
 * Proves: owner-only auth, workspace allowlist, write-gate refusal, symlink/root-escape safety
 * via `writeCompanyAtomic`, real round-trip read/patch/CAS conflict, and Cordis dispose cleanup.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import { provideTypedService } from '../../support/typed-host-fixtures.ts'
import {
  readCharterBundle,
  registerCharterRpc,
  writeCharterIdentity,
  writePolicyLineCas,
  type CharterHostContextLike,
} from '../../../packages/company-pack/src/host/run-bundle/charter-rpc.ts'
import { COMPANY_CHARTER_RPC_CHANNEL } from '../../../packages/company-pack/src/lib/company/charter-edit.ts'

const SAMPLE_COMPANY = [
  '---',
  'company: Sample Co',
  'productName: Dream Team',
  'productType: business-software',
  'sample: true',
  '---',
  '> Deployment comment preserved.',
].join('\n')

const SAMPLE_POLICY = [
  '# Policy lines',
  '- **Parallel delivery limit**: 8 concurrent projects.',
  '- **Service bonus**: quarterly review.',
  '  - Nested rule line.',
].join('\n')

type RpcHandler = (
  endpoint: string,
  payload: unknown,
  signal: AbortSignal,
  peer: { readonly principal: { readonly kind: string } },
) => Promise<{ readonly ok: boolean; readonly value?: unknown; readonly error?: { readonly code: string; readonly message: string } }>

const tempDirs: string[] = []
function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function seedWorkspace(ws: string): void {
  mkdirSync(join(ws, '.dsh-company/kb'), { recursive: true })
  writeFileSync(join(ws, '.dsh-company/kb/company.md'), SAMPLE_COMPANY)
  writeFileSync(join(ws, '.dsh-company/kb/policy-lines.md'), SAMPLE_POLICY)
}

function rpcHandlerFor(ws: string, entries: readonly { path?: unknown }[] = [{ path: ws }]): RpcHandler {
  let handler: RpcHandler | null = null
  const ctx: CharterHostContextLike = {
    inject: (_deps: readonly string[], cb: (scoped: unknown) => void) => {
      cb({
        get: (name: string) => name === 'connection'
          ? { rpc: { handle: (_channel: string, fn: RpcHandler) => { handler = fn; return async () => { handler = null } } } }
          : undefined,
        effect: () => {},
      })
    },
    get: (name: string) => name === 'workspaceRegistry' ? { list: () => entries } : undefined,
  }
  registerCharterRpc(ctx, { workspace: ws, dataBlocked: false })
  if (handler === null) throw new Error('charter rpc handler was not mounted')
  return handler
}

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

describe('host charter-rpc · 零会话按盘直读与极窄 CAS 写回安全矩阵', () => {
  it('typed RPC errors: bad requests, unknown endpoints, missing files and ambiguous CAS', async () => {
    const ws = makeTempDir('charter-rpc-edge-ws-')
    seedWorkspace(ws)
    const handler = rpcHandlerFor(ws)
    const signal = new AbortController().signal
    const owner = { principal: { kind: 'owner' } }
    const call = (endpoint: string, payload: unknown) => handler(endpoint, payload, signal, owner)

    expect(await call('read', {})).toMatchObject({ ok: false, error: { code: 'company/bad-request' } })
    expect(await call('patch-identity', { workspacePath: ws, company: '   ' }))
      .toMatchObject({ ok: false, error: { code: 'company/invalid-input' } })
    expect(await call('does-not-exist', { workspacePath: ws }))
      .toMatchObject({ ok: false, error: { code: 'company/not-found' } })
    expect(await call('patch-policy', {
      workspacePath: ws,
      label: 'Parallel delivery limit',
      expectedRawLine: '- **Parallel delivery limit**: 8 concurrent projects.',
      nextDetail: '',
    })).toMatchObject({ ok: false, error: { code: 'company/bad-request' } })

    rmSync(join(ws, '.dsh-company/kb/company.md'))
    expect(readCharterBundle(ws).companyRawText).toBeNull()
    expect(writeCharterIdentity(ws, { company: 'No File' })).toMatchObject({ ok: false, code: 'unreadable' })

    writeFileSync(join(ws, '.dsh-company/kb/policy-lines.md'), [
      '- **Duplicate cap**: 8 projects.',
      '- **Duplicate cap**: 8 projects.',
    ].join('\n'))
    expect(writePolicyLineCas(ws, {
      label: 'Duplicate cap',
      expectedRawLine: '- **Duplicate cap**: 8 projects.',
      nextDetail: '3 projects.',
    })).toMatchObject({ ok: false, code: 'ambiguous' })
    rmSync(join(ws, '.dsh-company/kb/policy-lines.md'))
    expect(readCharterBundle(ws)).toMatchObject({ policyRawText: null, policyTruncated: false })
    expect(writePolicyLineCas(ws, {
      label: 'Missing', expectedRawLine: '- **Missing**: 1.', nextDetail: '2.',
    })).toMatchObject({ ok: false, code: 'unreadable' })
  })

  it('registration is optional without connection/inject; malformed registry entries are ignored', async () => {
    expect(() => { registerCharterRpc({ get: () => undefined }, { workspace: '/tmp/no-ws', dataBlocked: false }) })
      .not.toThrow()
    const ws = makeTempDir('charter-rpc-reg-')
    seedWorkspace(ws)
    let injectedWithoutConnection = false
    registerCharterRpc({
      inject: (_deps: readonly string[], cb: (scoped: unknown) => void) => {
        injectedWithoutConnection = true
        cb({ get: () => undefined, effect: () => {} })
      },
      get: () => ({ list: () => [{ path: 42 }, { path: ws }] }),
    }, { workspace: '/not-the-primary', dataBlocked: false })
    expect(injectedWithoutConnection).toBe(true)
    const handler = rpcHandlerFor(ws, [{ path: 42 }, { path: ws }])
    const result = await handler('read', { workspacePath: ws }, new AbortController().signal, { principal: { kind: 'owner' } })
    expect(result.ok).toBe(true)
  })

  it('covers truncation, unanchored/invalid writes and malformed patch requests', async () => {
    const ws = makeTempDir('charter-rpc-branch-')
    seedWorkspace(ws)
    writeFileSync(join(ws, '.dsh-company/kb/company.md'), Array.from({ length: 201 }, (_, i) => `line ${String(i + 1)}`).join('\n'))
    expect(readCharterBundle(ws).companyTruncated).toBe(true)
    writeFileSync(join(ws, '.dsh-company/kb/company.md'), 'prose only')
    expect(writeCharterIdentity(ws, { company: 'Workspace Co' })).toMatchObject({ ok: false, code: 'unanchored' })
    writeFileSync(join(ws, '.dsh-company/kb/policy-lines.md'), '- **Cap**: 2 units.')
    expect(writePolicyLineCas(ws, { label: 'Cap', expectedRawLine: '- **Cap**: 2 units.', nextDetail: ' ' }))
      .toMatchObject({ ok: false, code: 'invalid-input' })

    const handler = rpcHandlerFor(ws)
    const signal = new AbortController().signal
    const owner = { principal: { kind: 'owner' } }
    expect(await handler('patch-identity', { company: 'No Path' }, signal, owner))
      .toMatchObject({ ok: false, error: { code: 'company/bad-request' } })
    expect(await handler('patch-policy', { workspacePath: ws, label: '' }, signal, owner))
      .toMatchObject({ ok: false, error: { code: 'company/bad-request' } })
    expect(await handler('patch-identity', { workspacePath: makeTempDir('charter-rpc-unregistered-'), company: 'X' }, signal, owner))
      .toMatchObject({ ok: false, error: { code: 'company/workspace-not-allowed' } })
  })

  it('writeCharterIdentity / writePolicyLineCas 拒绝 symlink 越界，保护外部字节不变', () => {
    const ws = makeTempDir('charter-sym-ws-')
    const outside = makeTempDir('charter-sym-out-')
    const outsideCompany = join(outside, 'company.md')
    const outsidePolicy = join(outside, 'policy-lines.md')
    writeFileSync(outsideCompany, SAMPLE_COMPANY)
    writeFileSync(outsidePolicy, SAMPLE_POLICY)
    mkdirSync(join(ws, '.dsh-company/kb'), { recursive: true })
    symlinkSync(outsideCompany, join(ws, '.dsh-company/kb/company.md'))
    symlinkSync(outsidePolicy, join(ws, '.dsh-company/kb/policy-lines.md'))

    expect(writeCharterIdentity(ws, { company: 'Evil Co' }).ok).toBe(false)
    expect(writePolicyLineCas(ws, {
      label: 'Parallel delivery limit',
      expectedRawLine: '- **Parallel delivery limit**: 8 concurrent projects.',
      nextDetail: '1 concurrent project.',
    }).ok).toBe(false)
    expect(readFileSync(outsideCompany, 'utf8')).toBe(SAMPLE_COMPANY)
    expect(readFileSync(outsidePolicy, 'utf8')).toBe(SAMPLE_POLICY)
  })

  it('registerCharterRpc：仅 owner + 已登记盘可读写；支持零会话 read、CAS 写回、并发拒覆写与 dispose 清理', async () => {
    const ws = makeTempDir('charter-rpc-ws-')
    const unregistered = makeTempDir('charter-rpc-other-')
    seedWorkspace(ws)
    seedWorkspace(unregistered)

    let registeredChannel: string | null = null
    let handler: RpcHandler | null = null
    let disposed = false
    const effects: Array<() => unknown> = []

    const mockCtx: CharterHostContextLike = {
      inject: (_deps: readonly string[], cb: (scoped: unknown) => void) => {
        cb({
          get: (name: string) => name === 'connection'
            ? {
              rpc: {
                handle: (channel: string, fn: RpcHandler) => {
                  registeredChannel = channel
                  handler = fn
                  return async () => {
                    disposed = true
                    handler = null
                  }
                },
              },
            }
            : undefined,
          effect: (fn: () => () => unknown) => {
            effects.push(fn())
          },
        })
      },
      get: (name: string) => name === 'workspaceRegistry'
        ? { list: () => [{ path: ws }] }
        : undefined,
    }

    registerCharterRpc(mockCtx, {
      workspace: ws,
      dataBlocked: false,
    })

    expect(registeredChannel).toBe(COMPANY_CHARTER_RPC_CHANNEL)
    expect(handler).not.toBeNull()
    const call = handler!
    const signal = new AbortController().signal

    // Non-owner refused.
    const forbidden = await call('read', { workspacePath: ws }, signal, { principal: { kind: 'guest' } })
    expect(forbidden.ok).toBe(false)
    expect(forbidden.error?.code).toBe('company/forbidden')

    // Unregistered workspace refused.
    const notAllowed = await call('read', { workspacePath: unregistered }, signal, { principal: { kind: 'owner' } })
    expect(notAllowed.ok).toBe(false)
    expect(notAllowed.error?.code).toBe('company/workspace-not-allowed')

    // Zero-session read succeeds for registered workspace.
    const readRes = await call('read', { workspacePath: ws }, signal, { principal: { kind: 'owner' } })
    expect(readRes.ok).toBe(true)
    expect(readCharterBundle(ws).companyRawText).toContain('Sample Co')

    // Identity patch succeeds and clears sample flag while keeping comment.
    const idRes = await call(
      'patch-identity',
      { workspacePath: ws, company: 'Nova Robotics', clearSample: true },
      signal,
      { principal: { kind: 'owner' } },
    )
    expect(idRes.ok).toBe(true)
    const afterCompany = readFileSync(join(ws, '.dsh-company/kb/company.md'), 'utf8')
    expect(afterCompany).toContain('company: Nova Robotics')
    expect(afterCompany).toContain('sample: false')
    expect(afterCompany).toContain('> Deployment comment preserved.')

    // Policy CAS patch succeeds, then stale CAS is refused.
    const rawLine = '- **Parallel delivery limit**: 8 concurrent projects.'
    const polRes = await call(
      'patch-policy',
      { workspacePath: ws, label: 'Parallel delivery limit', expectedRawLine: rawLine, nextDetail: '5 concurrent projects.' },
      signal,
      { principal: { kind: 'owner' } },
    )
    expect(polRes.ok).toBe(true)
    expect(readFileSync(join(ws, '.dsh-company/kb/policy-lines.md'), 'utf8')).toContain('5 concurrent projects.')

    const staleRes = await call(
      'patch-policy',
      { workspacePath: ws, label: 'Parallel delivery limit', expectedRawLine: rawLine, nextDetail: '3 concurrent projects.' },
      signal,
      { principal: { kind: 'owner' } },
    )
    expect(staleRes.ok).toBe(false)
    expect(staleRes.error?.code).toBe('company/stale-cas')

    // Complex multi-line clause refused.
    const complexRes = await call(
      'patch-policy',
      { workspacePath: ws, label: 'Service bonus', expectedRawLine: '- **Service bonus**: quarterly review.', nextDetail: 'Changed' },
      signal,
      { principal: { kind: 'owner' } },
    )
    expect(complexRes.ok).toBe(false)
    expect(complexRes.error?.code).toBe('company/complex-clause')

    // Dispose cleans up registered RPC channel.
    for (const cleanup of effects) await cleanup()
    expect(disposed).toBe(true)
    expect(handler).toBeNull()
  })

  it('真实 Cordis 组合：必须同时等待 connection 与 webServer 就绪才注册 /company-charter，且拦截阻断/损坏盘与无 CJK 泄漏', async () => {
    const ws = makeTempDir('charter-cordis-ws-')
    const nonCompanyWs = makeTempDir('charter-cordis-plain-')
    seedWorkspace(ws)

    const ctx = new Context()
    let registeredCount = 0
    let disposedCount = 0
    let activeHandler: RpcHandler | null = null
    let webServerMounted = false

    provideTypedService(ctx, 'workspaceRegistry', {
      list: () => [{ path: ws }, { path: nonCompanyWs }],
    })
    provideTypedService(ctx, 'connection', {
      rpc: {
        handle: (channel: string, fn: RpcHandler) => {
          if (!webServerMounted) throw new Error('connection: RPC channels require a WebServer')
          expect(channel).toBe(COMPANY_CHARTER_RPC_CHANNEL)
          registeredCount += 1
          activeHandler = fn
          return async () => {
            disposedCount += 1
            activeHandler = null
          }
        },
      },
    })

    registerCharterRpc(ctx, { workspace: ws, dataBlocked: false })
    await Promise.resolve()
    // Before webServer is provided, registerCharterRpc must wait without calling connection.rpc.handle.
    expect(registeredCount).toBe(0)
    expect(activeHandler).toBeNull()

    // Once webServer mounts afterwards, /company-charter registers cleanly.
    webServerMounted = true
    provideTypedService(ctx, 'webServer', {})
    await Promise.resolve()
    expect(registeredCount).toBe(1)
    expect(activeHandler).not.toBeNull()

    const signal = new AbortController().signal
    const call = activeHandler!
    // Registered non-company directory (no .dsh-company) must be refused.
    const plainRes = await call('read', { workspacePath: nonCompanyWs }, signal, { principal: { kind: 'owner' } })
    expect(plainRes.ok).toBe(false)
    expect(plainRes.error?.code).toBe('company/workspace-not-allowed')

    // Corrupt bundle.json triggers targetWorkspaceWriteBlockReason with English-only error (zero CJK).
    writeFileSync(join(ws, '.dsh-company/bundle.json'), '{not-valid-json')
    const corruptRes = await call(
      'patch-identity',
      { workspacePath: ws, company: 'Blocked Co' },
      signal,
      { principal: { kind: 'owner' } },
    )
    expect(corruptRes.ok).toBe(false)
    expect(corruptRes.error?.code).toBe('company/write-blocked')
    expect(corruptRes.error?.message).not.toMatch(/[\u3400-\u9fff]/u)

    await ctx.fiber.dispose()
    expect(disposedCount).toBe(1)

    // dataBlocked: true rejects writes with English-only message.
    const blockedCtx = new Context()
    let blockedHandler: RpcHandler | null = null
    provideTypedService(blockedCtx, 'connection', {
      rpc: {
        handle: (_channel: string, fn: RpcHandler) => {
          blockedHandler = fn
          return async () => { blockedHandler = null }
        },
      },
    })
    provideTypedService(blockedCtx, 'webServer', {})
    registerCharterRpc(blockedCtx, { workspace: ws, dataBlocked: true, blockedReasonEn: 'Lease lost.' })
    await Promise.resolve()
    const blockedRes = await blockedHandler!(
      'patch-identity',
      { workspacePath: ws, company: 'Blocked Co' },
      signal,
      { principal: { kind: 'owner' } },
    )
    expect(blockedRes.ok).toBe(false)
    expect(blockedRes.error?.code).toBe('company/write-blocked')
    expect(blockedRes.error?.message).not.toMatch(/[\u3400-\u9fff]/u)
    await blockedCtx.fiber.dispose()
  })
})
