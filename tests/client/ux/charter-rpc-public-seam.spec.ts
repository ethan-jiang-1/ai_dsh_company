// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import { COMPANY_HQ_ARCHIVE_PANEL_ID, COMPANY_HQ_PANEL_ID } from '../../../packages/company-pack/src/client/ux/company-hq.tsx'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { createStartupHandlers } from '../../../packages/company-pack/src/client/startup/startup-handlers.ts'
import { createCompanyToastSource } from '../../../packages/company-pack/src/client/ux/company-toast.tsx'
import { registerWaveS3Ux } from '../../../packages/company-pack/src/client/ux/register-s3-ux.ts'
import { createCompanySlotRuntime, declareTestSlots } from '../../support/company-slot-runtime.ts'
import { HQ_VIEWS } from './company-hq-harness.ts'

type RpcError = {
  readonly code?: unknown
  readonly message?: unknown
}
type RpcResult =
  | {
    readonly ok: true
    readonly value: unknown
  }
  | {
    readonly ok: false
    readonly error: RpcError
  }
type MainRpcProps = {
  readonly readCharterByWorkspace?: (workspacePath: string, signal: AbortSignal) => Promise<unknown>
  readonly saveCompanyIdentity?: (workspacePath: string, patch: { company?: string }) => Promise<{ ok: boolean; message?: string }>
  readonly savePolicyLine?: (workspacePath: string, input: {
    label: string
    expectedRawLine: string
    nextDetail: string
  }) => Promise<{ ok: boolean; message?: string }>
  readonly selectCompanyScope?: (cwd: string | null) => void
}

describe('company-charter RPC through the public HQ slot seam', () => {
  it('covers read/save success, typed failures and transport failures through inject()', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      const signal = new AbortController().signal
      let next: RpcResult = { ok: true, value: { companyRawText: 'company', companyTruncated: false, policyRawText: 'policy', policyTruncated: true } }
      const call = vi.fn(async () => next)
      const connection: { rpc?: { call?: typeof call } | undefined } = { rpc: { call } }
      Reflect.apply(Reflect.get(harness.ctx, 'provide'), harness.ctx, ['connection', connection])
      harness.provideLayout(() => {})
      harness.provideSidebarRight()
      Reflect.apply(Reflect.get(harness.ctx, 'provide'), harness.ctx, ['uiWorkspace', { openSession: vi.fn(), startSession: vi.fn() }])
      harness.remote.provideNamespaces({
        session: { follow: async function* () {} },
        workspaceFiles: { read: async () => ({ ok: true, value: { text: '', eof: true } }) },
        commands: { execute: async () => ({ ok: true }) },
      })
      await declareTestSlots(harness.runtime, {
        'sidebar.panellist': { kind: 'list', scope: 'root' },
        'sidebar.panellist.trailing': { kind: 'list', scope: 'root' },
        'sidebar.footer.action': { kind: 'list', scope: 'root' },
        main: { kind: 'keyed', scope: 'root' },
        'shell.overlay': { kind: 'list', scope: 'root' },
      })
      await harness.mountPlugin((ctx) => {
        registerWaveS3Ux(ctx, {
          attention: createAttentionRegistry(),
          startupStore: createStartupStore(),
          createStartupHandlers,
          hqViews: HQ_VIEWS,
          toastSource: createCompanyToastSource(),
        })
      })
      const main = harness.slotEntries('main').find(entry => entry.options.key === COMPANY_HQ_PANEL_ID)
      expect(main).toBeDefined()
      const props = main?.inject?.() as MainRpcProps
      expect(props.readCharterByWorkspace).toBeDefined()
      expect(props.saveCompanyIdentity).toBeDefined()
      expect(props.savePolicyLine).toBeDefined()

      await expect(props.readCharterByWorkspace?.('/ws', signal)).resolves.toEqual({
        companyRawText: 'company', companyTruncated: false, policyRawText: 'policy', policyTruncated: true,
      })
      next = { ok: false, error: { code: 'company/forbidden' } }
      await expect(props.readCharterByWorkspace?.('/ws', signal)).resolves.toBeNull()
      next = { ok: true, value: null }
      await expect(props.readCharterByWorkspace?.('/ws', signal)).resolves.toBeNull()
      next = { ok: true, value: {} }
      await expect(props.readCharterByWorkspace?.('/ws', signal)).resolves.toEqual({
        companyRawText: null, companyTruncated: false, policyRawText: null, policyTruncated: false,
      })
      for (const code of [
        'company/forbidden', 'company/workspace-not-allowed', 'company/write-blocked', 'company/stale-cas',
        'company/complex-clause', 'company/unanchored', 'company/ambiguous', 'company/unreadable',
        'company/write-failed', 'company/invalid-input', 'company/bad-request', 'company/roundtrip-failed',
      ]) {
        next = { ok: false, error: { code } }
        const out = await props.saveCompanyIdentity?.('/ws', { company: 'Acme' })
        expect(out?.ok, code).toBe(false)
        expect(out?.message, code).toBe(harness.t()(
          code === 'company/forbidden' ? 'hq.charter.err.forbidden'
            : code === 'company/workspace-not-allowed' ? 'hq.charter.err.workspaceNotAllowed'
              : code === 'company/write-blocked' ? 'hq.charter.err.writeBlocked'
                : code === 'company/stale-cas' ? 'hq.charter.err.staleCas'
                  : code === 'company/complex-clause' ? 'hq.charter.err.complexClause'
                    : code === 'company/unanchored' ? 'hq.charter.err.unanchored'
                      : code === 'company/ambiguous' ? 'hq.charter.err.ambiguous'
                        : code === 'company/unreadable' ? 'hq.charter.err.unreadable'
                          : code === 'company/write-failed' ? 'hq.charter.err.writeFailed' : 'hq.charter.err.invalidInput',
        ))
      }
      next = { ok: true, value: null }
      await expect(props.saveCompanyIdentity?.('/ws', { company: 'Acme' })).resolves.toEqual({ ok: true })
      await expect(props.savePolicyLine?.('/ws', {
        label: 'Cap', expectedRawLine: '- **Cap**: 2.', nextDetail: '3.',
      })).resolves.toEqual({ ok: true })
      next = { ok: false, error: { code: 'company/forbidden' } }
      await expect(props.savePolicyLine?.('/ws', {
        label: 'Cap', expectedRawLine: '- **Cap**: 2.', nextDetail: '3.',
      })).resolves.toMatchObject({ ok: false, message: harness.t()('hq.charter.err.forbidden') })
      next = { ok: false, error: { code: 'company/other', message: 'retry later' } }
      await expect(props.saveCompanyIdentity?.('/ws', { company: 'Acme' }))
        .resolves.toMatchObject({ ok: false, message: harness.t()('hq.charter.err.generic', { message: 'retry later' }) })
      next = { ok: false, error: { code: 'company/other' } }
      await expect(props.saveCompanyIdentity?.('/ws', { company: 'Acme' }))
        .resolves.toMatchObject({ ok: false, message: harness.t()('hq.charter.err.generic', { message: 'company/other' }) })
      next = { ok: false, error: { message: '   ' } }
      await expect(props.saveCompanyIdentity?.('/ws', { company: 'Acme' }))
        .resolves.toMatchObject({ ok: false, message: harness.t()('hq.charter.err.generic', { message: 'unknown' }) })
      next = { ok: false, error: { code: 42 } }
      await expect(props.savePolicyLine?.('/ws', {
        label: 'Cap', expectedRawLine: '- **Cap**: 2.', nextDetail: '3.',
      })).resolves.toMatchObject({ ok: false, message: harness.t()('hq.charter.err.generic', { message: 'unknown' }) })

      // Extra main/footer/trailing inject closures and the unavailable-RPC fallback.
      props.selectCompanyScope?.('/ws/scope')
      props.selectCompanyScope?.('/ws/scope')
      const footer = harness.slotEntries('sidebar.footer.action').find(entry => entry.options.id === COMPANY_HQ_ARCHIVE_PANEL_ID)
      expect(footer?.options.label?.()).toBe(harness.t()('hq.panel.archive'))
      const footerInjected = footer?.inject?.() as { readonly selectArchive?: () => void }
      footerInjected.selectArchive?.()
      const trailing = harness.slotEntries('sidebar.panellist.trailing')[0]
      const trailingInjected = trailing?.inject?.() as {
        readonly hooks?: { readonly hqPendingCount?: { readonly getSnapshot?: () => number; readonly subscribe?: () => () => void } }
      }
      expect(trailingInjected.hooks?.hqPendingCount?.getSnapshot?.()).toBe(0)
      trailingInjected.hooks?.hqPendingCount?.subscribe?.()
      connection.rpc = undefined
      await expect(props.readCharterByWorkspace?.('/ws', signal)).resolves.toBeNull()
      await expect(props.saveCompanyIdentity?.('/ws', { company: 'Acme' }))
        .resolves.toEqual({ ok: false, message: harness.t()('hq.charter.err.unavailable') })
      await expect(props.savePolicyLine?.('/ws', {
        label: 'Cap', expectedRawLine: '- **Cap**: 2.', nextDetail: '3.',
      })).resolves.toEqual({ ok: false, message: harness.t()('hq.charter.err.unavailable') })

      call.mockImplementation(async () => { throw new Error('transport down') })
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      try {
        await expect(props.readCharterByWorkspace?.('/ws', signal)).resolves.toBeNull()
        await expect(props.saveCompanyIdentity?.('/ws', { company: 'Acme' }))
          .resolves.toEqual({ ok: false, message: harness.t()('hq.charter.err.unavailable') })
        await expect(props.savePolicyLine?.('/ws', {
          label: 'Cap', expectedRawLine: '- **Cap**: 2.', nextDetail: '3.',
        })).resolves.toEqual({ ok: false, message: harness.t()('hq.charter.err.unavailable') })
      } finally {
        warn.mockRestore()
      }
    } finally {
      await harness.dispose()
    }
  })

  it('omits the RPC props when the connection service is malformed', async () => {
    for (const connectionValue of [null, {}, { rpc: null }, { rpc: { call: 42 } }]) {
      const harness = await createCompanySlotRuntime('zh')
      try {
        Reflect.apply(Reflect.get(harness.ctx, 'provide'), harness.ctx, ['connection', connectionValue])
        harness.provideLayout(() => {})
        harness.provideSidebarRight()
        Reflect.apply(Reflect.get(harness.ctx, 'provide'), harness.ctx, ['uiWorkspace', { openSession: vi.fn(), startSession: vi.fn() }])
        harness.remote.provideNamespaces({
          session: { follow: async function* () {} },
          workspaceFiles: { read: async () => ({ ok: true, value: { text: '', eof: true } }) },
          commands: { execute: async () => ({ ok: true }) },
        })
        await declareTestSlots(harness.runtime, {
          'sidebar.panellist': { kind: 'list', scope: 'root' },
          'sidebar.footer.action': { kind: 'list', scope: 'root' },
          main: { kind: 'keyed', scope: 'root' },
        })
        await harness.mountPlugin((ctx) => {
          registerWaveS3Ux(ctx, {
            attention: createAttentionRegistry(),
            startupStore: createStartupStore(),
            createStartupHandlers,
            hqViews: HQ_VIEWS,
            toastSource: createCompanyToastSource(),
          })
        })
        const main = harness.slotEntries('main').find(entry => entry.options.key === COMPANY_HQ_PANEL_ID)
        const props = main?.inject?.() as MainRpcProps
        expect(props.readCharterByWorkspace).toBeUndefined()
        expect(props.saveCompanyIdentity).toBeUndefined()
        expect(props.savePolicyLine).toBeUndefined()
      } finally {
        await harness.dispose()
      }
    }
  })
})
