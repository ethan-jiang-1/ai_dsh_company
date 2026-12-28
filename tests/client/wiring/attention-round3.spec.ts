// 负例留证 2026-12-27：共享 attention 源订阅当刻 ready:true → HQ 跳过扫描用空 boundary 下结论，BUG-1213 用例红；settled 前 ready=false 后绿。BUG-1213
// 负例留证 2026-12-27：presentLabel 只读顶层 title/slug/path → vendor files[].path 形状 present 永远回退 Deliverable，BUG-1216 用例红。BUG-1216
import { describe, expect, it, vi } from 'vitest'
import { createAttentionRegistry } from '../../../packages/company-pack/src/client/contract/attention-registry.ts'
import { createMergedAttentionObservable } from '../../../packages/company-pack/src/client/contract/attention-source.ts'
import {
  streamAttentionBounded,
  type AttentionEventLike,
} from '../../../packages/company-pack/src/lib/presence/attention.ts'
import type { SessionPageFace } from '../../../packages/company-pack/src/client/contract/attention-history.ts'
import { makeSessionHistoryRecord, makeSessionPageOk } from '../../support/dsh-client-contract-fixtures.ts'

describe('B1-a · 共享 attention 源首轮扫描落地前不得 ready（BUG-1213）', () => {
  it('BUG-1213：订阅当刻 ready=false；扫描未 resolve 仍 false；resolve 后才 true', async () => {
    const attention = createAttentionRegistry()
    const sessionsList = {
      getSnapshot: () => ({
        byId: {
          'ceo-a': { id: 'ceo-a', cwd: '/ws/a', updatedAt: 20, retainedBy: { mainView: 1 } },
        },
        projectionsBySession: {},
      }),
      subscribe: () => () => {},
    }
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const pageHistory = vi.fn<SessionPageFace>(async () => {
      await gate
      return makeSessionPageOk([
        makeSessionHistoryRecord({
          type: 'approval/asked',
          seq: 1,
          time: 1000,
          data: { id: 'apr-after-settle', toolName: 'bash', reason: 'after scan settled' },
        }),
      ])
    })
    const handle = createMergedAttentionObservable({ attention, sessionsList, pageHistory, refreshMs: 0 })
    try {
      expect(handle.historyObservable.getSnapshot().ready).toBe(false)
      const off = handle.historyObservable.subscribe(() => {})
      expect(handle.historyObservable.getSnapshot().ready).toBe(false)
      expect(handle.historyObservable.getSnapshot().items).toEqual([])
      expect(pageHistory).toHaveBeenCalled()
      expect(handle.historyObservable.getSnapshot().ready).toBe(false)

      release()
      await vi.waitFor(() => {
        expect(handle.historyObservable.getSnapshot().ready).toBe(true)
        expect(handle.historyObservable.getSnapshot().items.map(item => item.id)).toEqual(['apr-after-settle'])
      }, { timeout: 5000 })
      off()
    } finally {
      handle.dispose()
    }
  })
})

describe('B1-b · presentLabel 读 vendor files[].path（BUG-1216）', () => {
  it('BUG-1216：vendor 形状的 present 参数 → completion label 是文件名基名，what 带真实文件名', () => {
    const event: AttentionEventLike = {
      type: 'tool/call',
      time: 1,
      seq: 1,
      data: {
        callId: 'c1',
        name: 'present',
        arguments: JSON.stringify({ files: [{ path: '/ws/.dsh-company/deliverables/x/final.md' }] }),
      },
    }
    const items = streamAttentionBounded([event], 'lead-1', 'CEO').items
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({
      kind: 'completion',
      whatToken: { kind: 'completion', label: 'final.md' },
    })
    expect(items[0]?.what).toContain('final.md')
    expect(items[0]?.what).not.toBe('Deliverable')
  })

  it('BUG-1216：旧顶层 title 形状仍兼容；files 没 path 时用 description 兜底', () => {
    const legacy: AttentionEventLike = {
      type: 'tool/call',
      time: 1,
      seq: 1,
      data: { name: 'present', arguments: JSON.stringify({ title: 'Audit Brief' }) },
    }
    expect(streamAttentionBounded([legacy], 'lead-1', 'CEO').items[0]?.whatToken).toEqual({ kind: 'completion', label: 'Audit Brief' })
    const described: AttentionEventLike = {
      type: 'tool/call',
      time: 2,
      seq: 2,
      data: { name: 'present', arguments: JSON.stringify({ files: [{ description: 'Founder note' }] }) },
    }
    expect(streamAttentionBounded([described], 'lead-1', 'CEO').items[0]?.whatToken).toEqual({ kind: 'completion', label: 'Founder note' })
  })
})
