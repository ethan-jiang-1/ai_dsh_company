/**
 * `createStartupHandlers.loadStartup` 的收尾中止守卫：
 * 读取阶段之后的存在性探针（`workspaceFiles.list`）返回前 signal 被中止 ⇒ 不得把结果写进共享 startupStore。
 * 行为断言（不是只摸到行）：原先 store 里没有该会话的加载结果，调用后仍保持未加载。
 */
import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { createStartupHandlers } from '../../../packages/company-pack/src/client/startup/startup-handlers.ts'
import { createStartupStore } from '../../../packages/company-pack/src/client/contract/startup-store.ts'
import type { StartupHandlersRemote } from '../../../packages/company-pack/src/client/contract/startup-types.ts'

describe('createStartupHandlers · abort during missing-file probe', () => {
  it('signal aborted while probing file presence leaves the startup store untouched', async () => {
    const store = createStartupStore()
    const controller = new AbortController()
    const list = vi.fn(async () => {
      controller.abort()
      return { ok: true as const, value: { entries: [{ type: 'file', name: 'startup.json' }] } }
    })
    const remote: StartupHandlersRemote = {
      commands: { execute: vi.fn(async () => ({ ok: true as const })) },
      workspaceFiles: {
        list,
        read: async () => ({ ok: false as const }),
      },
    }
    const handlers = createStartupHandlers({
      remote,
      leadOf: id => id,
      // 两份读取都失败，才会走到 startupFaceFromReads 的存在性探针。
      readWorkspaceText: () => async () => ({ ok: false as const, reason: 'ENOENT' }),
      startupStore: store,
    })

    await handlers.loadStartup('s-abort-probe' as SessionId, controller.signal)

    expect(list).toHaveBeenCalledTimes(1)
    expect(store.getSnapshot('s-abort-probe' as SessionId).loaded).toBe(false)
  })
})
