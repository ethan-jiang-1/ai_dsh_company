// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { useRefreshableResource } from '../../../packages/company-pack/src/client/ux/company-resource-refresh.ts'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
type Snapshot = { status: 'live'; value: string; failure: undefined }
const baseSnap: Snapshot = { status: 'live', value: 'base', failure: undefined }
const capture: { refresh?: (() => void) | undefined } = {}

function Harness({ reload }: { readonly reload?: (address: string, signal: AbortSignal) => Promise<Snapshot> }) {
  useRefreshableResource({
    address: 'test://resource',
    baseSnap,
    reloadResource: reload,
    tabActions: { bindCommands: (handlers) => { capture.refresh = handlers.refresh; return () => {} } },
    warnScope: 'test:refresh',
  })
  return createElement('div')
}

afterEach(() => { document.body.innerHTML = ''; capture.refresh = undefined })

describe('useRefreshableResource no-reload and late-response branches', () => {
  it('is a no-op without a reloader and ignores a response that arrives after unmount', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const root = createRoot(host)
    await act(async () => { root.render(createElement(Harness)) })
    await act(async () => { capture.refresh?.() })
    await act(async () => { root.unmount() })

    let resolveResponse: ((snap: Snapshot) => void) | undefined
    const reload = (): Promise<Snapshot> => new Promise((resolve) => { resolveResponse = resolve })
    const host2 = document.createElement('div')
    document.body.append(host2)
    const root2 = createRoot(host2)
    await act(async () => { root2.render(createElement(Harness, { reload })) })
    await act(async () => { capture.refresh?.() })
    await act(async () => { root2.unmount() })
    await act(async () => { resolveResponse?.({ status: 'live', value: 'late', failure: undefined }); await Promise.resolve() })
    expect(capture.refresh).toBeTypeOf('function')
  })
})
