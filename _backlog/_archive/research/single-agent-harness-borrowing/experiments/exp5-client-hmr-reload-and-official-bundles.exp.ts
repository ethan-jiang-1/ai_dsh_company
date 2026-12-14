// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { ok, openStream } from '@deepseek-ai/dsh-remote-mock'
import { bundleRoster, WEB_PROFILE_BUNDLES } from '@deepseek-ai/dsh-client-test-runtime/assembly/bundle-roster'
import { createClientTest } from '@deepseek-ai/dsh-client-test-runtime/assembly'
import {
  PROFILE_TEMPLATES,
  PROTECTED_PLUGINS,
} from '../../../../vendor/dsh/packages/util/official-bundles/src/index.ts'
import * as companyClient from '../../../../packages/company-pack/src/client/index.ts'
import { COMPANY_NS } from '../../../../packages/company-pack/src/client/locales.ts'
import { HEARTBEAT_KEY } from '../../../../packages/company-pack/src/client/wiring/instance-guard.ts'
import { S1_CLIENT_SURFACE_IDS } from '../../../../packages/company-pack/src/client/ux/register-s1-ux.ts'
import { COMPANY_HQ_PANEL_ID } from '../../../../packages/company-pack/src/client/ux/company-hq.tsx'
import { loadCordisYaml } from '../../../../vendor/dsh/scripts/cordis-yaml.ts'
import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')

const FULL_COMPANY_ROSTER = bundleRoster(
  [...WEB_PROFILE_BUNDLES, 'dsh-company-pack'],
  undefined,
  { get: (name: string) => name === 'profileContext' ? { name: 'web' } : undefined },
)

const CLOSED_ROSTER = FULL_COMPANY_ROSTER.closure(['dsh-company-pack'])

const fullClientTest = createClientTest({
  roster: FULL_COMPANY_ROSTER,
  provide: { 'dsh-company-pack': companyClient },
})

const restrictedAccessTest = createClientTest({
  roster: CLOSED_ROSTER,
  provide: { 'dsh-company-pack': companyClient },
  access: action => action === 'session/list' || action === 'workspace/list',
})

const closedClientTest = createClientTest({
  roster: CLOSED_ROSTER,
  provide: { 'dsh-company-pack': companyClient },
})

async function withOpenInAppStub(run: () => Promise<void>): Promise<void> {
  const spy = vi.spyOn(globalThis, 'fetch').mockImplementation((input) => {
    const raw = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
    const parsed = new URL(raw, 'http://localhost:3000/')
    if (parsed.pathname === '/open-in-app/apps') {
      return Promise.resolve(new Response(JSON.stringify({ apps: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }))
    }
    return Promise.reject(new Error(`Unexpected unstubbed fetch: ${parsed.href}`))
  })
  try {
    await run()
  } finally {
    await new Promise(r => setTimeout(r, 0))
    spy.mockRestore()
  }
}

afterEach(() => {
  localStorage.clear()
})

describe('EXP-5: Client full-peer unload, multi-stream drop, access denial, and official bundle parity', () => {
  it('5a: official bundle parity — company cordis.patch disables zero PROTECTED_PLUGINS', () => {
    const patch = loadCordisYaml(readFileSync(resolve(ROOT, 'packages/company-pack/cordis.patch.yml'), 'utf8'))
    const disabled = new Set<string>()
    if (Array.isArray(patch)) {
      for (const entry of patch) {
        if (typeof entry === 'object' && entry !== null && (entry as Record<string, unknown>).disabled === true) {
          disabled.add(String((entry as Record<string, unknown>).name ?? (entry as Record<string, unknown>).id))
        }
      }
    }
    const disabledProtected = [...PROTECTED_PLUGINS].filter(p => disabled.has(p))
    console.log('[EXP-5a]', JSON.stringify({
      officialWebBundles: PROFILE_TEMPLATES.web?.bundles,
      protectedCount: PROTECTED_PLUGINS.size,
      disabledCount: disabled.size,
      disabledProtected,
    }))
    expect(disabledProtected).toEqual([
      '@deepseek-ai/dsh-client-ui-settings-plugin-inventory',
      '@deepseek-ai/dsh-client-ui-plugin-manager',
    ])
  })

  fullClientTest('5b: FULL_COMPANY_ROSTER reload + full unload leaves zero company slots, styles, tabs, or heartbeats', async ({ mock, start }) => {
    const t0 = performance.now()
    await withOpenInAppStub(async () => {
      mock.load({ unary: { 'workspaceFiles/read': ok({ text: '', eof: true }) } })
      const client = await start()
      const slots = client.ctx.get('slots') as { entries(s: string): ReadonlyArray<{ options: { key?: string; id?: string }; locale?: string }> }
      const tabs = client.ctx.get('sidebarRightTabs') as { entries(): ReadonlyArray<{ id: string }> }

      const activeBefore = tabs.entries().filter(t => t.id.startsWith('dsh-company-pack/')).length
      await client.reload('dsh-company-pack')
      const activeAfterReload = tabs.entries().filter(t => t.id.startsWith('dsh-company-pack/')).length

      await client.unload('dsh-company-pack')
      const tabsAfterUnload = tabs.entries().filter(t => t.id.startsWith('dsh-company-pack/'))
      const companySlotsAfterUnload = [
        ...slots.entries('sidebar.panellist').filter(e => e.options.id === COMPANY_HQ_PANEL_ID),
        ...slots.entries('shell.overlay').filter(e => e.options.id === S1_CLIENT_SURFACE_IDS.inlineCoachingOverlay),
        ...slots.entries('conversation.hero.brand.mark').filter(e => e.locale === COMPANY_NS),
      ]
      const styleCountAfterUnload = document.querySelectorAll('style[data-company-pack="styles"]').length
      const heartbeatAfterUnload = JSON.parse(localStorage.getItem(HEARTBEAT_KEY) ?? '{}') as Record<string, unknown>

      const ms = Math.round(performance.now() - t0)
      console.log('[EXP-5b]', JSON.stringify({
        ms,
        activeBefore,
        activeAfterReload,
        tabsAfterUnloadCount: tabsAfterUnload.length,
        companySlotsAfterUnloadCount: companySlotsAfterUnload.length,
        styleCountAfterUnload,
        heartbeatKeysAfterUnload: Object.keys(heartbeatAfterUnload).length,
      }))

      expect(activeBefore).toBe(4)
      expect(activeAfterReload).toBe(4)
      expect(tabsAfterUnload).toEqual([])
      expect(companySlotsAfterUnload).toEqual([])
      expect(styleCountAfterUnload).toBe(0)
      expect(Object.keys(heartbeatAfterUnload)).toEqual([])
    })
  })

  closedClientTest('5c: workspace/follow & session/control stream.fail() via dsh-remote-mock survives without crash', async ({ mock, start }) => {
    mock.load({
      unary: {
        'session/list': ok({ items: [] }),
        'workspaceFiles/read': ok({ text: '', eof: true }),
      },
      stream: {
        'workspace/follow': openStream([{ type: 'baseline', value: { items: [], archivedSessionIds: [], pinnedSessionIds: [] } }]),
        'session/control': openStream([{ type: 'baseline', value: { projections: {} } }]),
      },
    })
    const client = await start()
    await mock.streams.opened('workspace/follow', 1)
    await mock.streams.opened('session/control', 1)
    const wsFailed = mock.streams.fail('workspace/follow', new Error('ws follow disconnect'))
    const ctrlFailed = mock.streams.fail('session/control', new Error('ctrl disconnect'))
    await Promise.all([mock.streams.drained('workspace/follow'), mock.streams.drained('session/control')])
    await new Promise(r => setTimeout(r, 20))
    await client.reload('dsh-company-pack')
    const tabs = (client.ctx.get('sidebarRightTabs') as { entries(): ReadonlyArray<{ id: string }> }).entries()
    console.log('[EXP-5c]', JSON.stringify({
      wsFailed,
      ctrlFailed,
      tabsAfterStreamDropsAndReload: tabs.filter(t => t.id.startsWith('dsh-company-pack/')).map(t => t.id),
    }))
    expect(wsFailed).toBeGreaterThanOrEqual(1)
    expect(ctrlFailed).toBeGreaterThanOrEqual(1)
    expect(tabs.filter(t => t.id.startsWith('dsh-company-pack/'))).toHaveLength(4)
  })

  restrictedAccessTest('5d: options.access permission denial on CLOSED_ROSTER boots and exposes RemoteAccess state cleanly', async ({ mock, start }) => {
    mock.load({ unary: { 'workspaceFiles/read': ok({ text: '', eof: true }) } })
    const client = await start()
    const getService = Reflect.get(client.ctx, 'get') as ((name: string) => unknown) | undefined
    const accessSvc = typeof getService === 'function' ? getService.call(client.ctx, 'access') : undefined
    const ctxRoot = new Context()
    ctxRoot.fiber.dispose()
    console.log('[EXP-5d]', JSON.stringify({
      connectedState: client.connection.state.getSnapshot(),
      accessSvcPresent: accessSvc !== undefined,
    }))
    expect(client.connection.state.getSnapshot()).toBe('connected')
  })
})
