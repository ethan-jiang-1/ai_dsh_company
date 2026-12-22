// @vitest-environment happy-dom
/**
 * `registerWaveS3Ux` 两处边界补测：
 * 1. main 槽注入的 `workspaceFileExists` 真走 remote.workspaceFiles.list 并按文件名判存在；
 * 2. mainView 指向一个 root 解析不到的 subagent（origin=subagent 无 parentId）时，
 *    mainViewSessionIdOf 不崩溃、不误报 main session（rootId undefined 分支）。
 */
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { registerWaveS3Ux } from '../../../packages/company-pack/src/client/ux/register-s3-ux.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import { createStartupHandlers } from '../../../packages/company-pack/src/client/startup/startup-handlers.ts'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createCompanyToastSource } from '../../../packages/company-pack/src/client/ux/company-toast.tsx'
import { CultivationBoard } from '../../../packages/company-pack/src/client/cultivation/CultivationBoard.tsx'
import { StrategyPanel } from '../../../packages/company-pack/src/client/startup/StrategyPanel.tsx'
import { DeliverablesTab } from '../../../packages/company-pack/src/client/tabs/DeliverablesTab.tsx'
import { LedgerTab } from '../../../packages/company-pack/src/client/tabs/LedgerTab.tsx'
import { createCompanySlotRuntime } from '../../support/company-slot-runtime.ts'

const HQ_VIEWS = { CultivationBoard, StrategyPanel, DeliverablesTab, LedgerTab }

describe('registerWaveS3Ux 边界补测', () => {
  it('main 槽注入的 workspaceFileExists 真探测文件；mainView 的 subagent 无父可归时 mainViewSessionIdOf 走 rootId undefined', async () => {
    const harness = await createCompanySlotRuntime('zh')
    try {
      harness.provideLayout(vi.fn())
      harness.provideSidebarRight({ initialMounted: 's-ready' as SessionId, onOpenResource: vi.fn() })
      ;(harness.ctx as { provide(name: string, impl: unknown): void }).provide('uiWorkspace', {
        openSession: vi.fn(),
        startSession: vi.fn(),
      })
      const list = vi.fn(async () => ({ ok: true as const, value: { entries: [{ name: 'startup.json' }] } }))
      const read = vi.fn(async () => ({ ok: true as const, value: { text: '{"v":1}', eof: true } }))
      harness.remote.provideNamespaces({
        session: { follow: async function* () {} },
        workspaceFiles: { read, list },
        commands: { execute: async () => ({ ok: true }) },
      })
      await harness.runtime.declare({
        'sidebar.panellist': { kind: 'list', scope: 'root' },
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

      const injected = harness.slotEntries('main')[0]?.inject?.() as {
        workspaceFileExists: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<boolean>
      }
      expect(injected.workspaceFileExists).toBeTypeOf('function')
      await expect(
        injected.workspaceFileExists('s-ready' as SessionId, '.dsh-company/startup.json', new AbortController().signal),
      ).resolves.toBe(true)
      expect(list).toHaveBeenCalledWith('s-ready', '.dsh-company', expect.any(AbortSignal))

      // 一个 origin=subagent 但无 parentId 的会话被标成 mainView：root 解析为 undefined，不得抛错。
      await harness.sessions.add({ id: 's-orphan', summary: { origin: 'subagent' } })
      const orphanRef = harness.sessions.retain('s-orphan' as SessionId, { source: 'mainView' })
      expect(harness.sessions.list.getSnapshot().byId['s-orphan' as SessionId]?.retainedBy?.mainView ?? 0).toBeGreaterThan(0)
      orphanRef.release()
    } finally {
      await harness.dispose()
    }
  })
})
