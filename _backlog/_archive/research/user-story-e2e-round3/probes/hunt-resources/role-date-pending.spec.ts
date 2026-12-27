// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { COMPANY_ROLE_PROTOCOL, companyRoleAddress, registerCompanyResources } from '../../../../../packages/company-pack/src/client/ux/company-resources.tsx'
import { createCompanySlotRuntime } from '../../../tests/support/company-slot-runtime.ts'

describe('hunt: role recentMotions date-pending ordering', () => {
  it('date-pending row sorts before real dates and can displace a recent motion', async () => {
    const ledgerMd = [
      '| slug | date | type | participants | wallClock | deliverable | summary |',
      '|---|---|---|---|---|---|---|',
      '| a-01 | 2026-10-01 | decision | CFO | 1m | ✅ | one |',
      '| a-02 | 2026-10-02 | decision | CFO | 1m | ✅ | two |',
      '| a-03 | 2026-10-03 | decision | CFO | 1m | ✅ | three |',
      '| a-04 | 2026-10-04 | decision | CFO | 1m | ✅ | four |',
      '| a-05 | 2026-10-05 | decision | CFO | 1m | ✅ | five |',
      '| a-06 | 2026-10-06 | decision | CFO | 1m | ✅ | six |',
      '| a-07 | 2026-10-07 | decision | CFO | 1m | ✅ | seven |',
      '| a-08 | 2026-10-08 | decision | CFO | 1m | ✅ | eight |',
      '| a-09 | 2026-12-01 | decision | CFO | 1m | ✅ | nine |',
      '| a-pending | date-pending | decision | CFO | 1m | ✅ | pending |',
    ].join('\n')
    const harness = await createCompanySlotRuntime('zh')
    await harness.runtime.declare({ 'sidebar.right.pane.tab': { kind: 'keyed', scope: 'root' }, 'sidebar.right.pane.tab.title': { kind: 'keyed', scope: 'root' } } as never)
    const providers = new Map<string, { open: (addr: string, opts: { signal: AbortSignal }) => AsyncIterable<unknown> }>()
    harness.provideSidebarRight({ initialMounted: 's-1' as SessionId, onOpenResource: vi.fn() })
    harness.ctx.provide('resources', { register: (def: { protocol: string; open: any }) => { providers.set(def.protocol, def); return () => { providers.delete(def.protocol) } } } as never)
    harness.ctx.provide('sidebarRightTabs', { register: () => () => {} } as never)
    await harness.mountPlugin((ctx) => {
      registerCompanyResources(ctx, {
        readCatalog: async () => ({ ok: true, eof: true, text: JSON.stringify({ schema: 1, entries: [] }) }),
        readLedger: async () => ({ ok: true, eof: true, text: ledgerMd }),
        readFilePreview: async () => null,
        listDrafts: async () => [],
        currentSessionId: () => 's-1' as SessionId,
        openFinal: vi.fn(), openCultivation: vi.fn(), startRoleSession: vi.fn(),
      })
    })
    try {
      const frames: unknown[] = []
      for await (const frame of providers.get(COMPANY_ROLE_PROTOCOL)!.open(companyRoleAddress('cfo'), { signal: new AbortController().signal })) frames.push(frame)
      const rows = (frames[0] as { value: { recentMotions: Array<{ slug: string; date: string }> } }).value.recentMotions
      console.log('recent:', rows.map(r => `${r.slug}@${r.date}`).join(', '))
      expect(rows[0]?.slug).toBe('a-pending')
      expect(rows.some(r => r.slug === 'a-02')).toBe(false) // oldest real motion dropped instead of pending row
expect(rows.map(r => r.slug)).toEqual(['a-pending','a-09','a-08','a-07','a-06','a-05','a-04','a-03'])
    } finally { await harness.dispose() }
  })
})
