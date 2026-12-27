// 负例留证 2026-12-27：subagentHistoryTargets 只限深度、没有总 cap → 25 个子代理全部成为 pageHistory 目标，BUG-1249 用例红；bounded 截到 20 并回传 capped=5 后绿。BUG-1249
/** Round 3 · B1-b 子代理历史扫描目标总上限（BUG-1249）。 */
import { describe, expect, it } from 'vitest'
import {
  subagentHistoryTargets,
  subagentHistoryTargetsBounded,
} from '../../../packages/company-pack/src/client/contract/attention-history.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

describe('B1-b · subagentHistoryTargets 总上限与 capped（BUG-1249）', () => {
  it('BUG-1249：25 个 catalog 子代理在 cap=20 下只回 20 个目标，capped=5，total=25', () => {
    const catalog = Array.from({ length: 25 }, (_, i) => ({
      id: `child-${String(i)}`,
      mode: 'continuable',
      label: `子代理 ${String(i)}`,
    }))
    const byId = {
      root: { id: 'root' as SessionId, cwd: '/ws', updatedAt: 1, projectionValues: { subagentCatalog: catalog } },
    }
    const bounded = subagentHistoryTargetsBounded(byId, {}, ['root'], undefined, 20)
    expect(bounded.targets).toHaveLength(20)
    expect(bounded.capped).toBe(5)
    expect(bounded.total).toBe(25)
    // 既有无 cap 入口保持兼容：别让旧调用方悄悄少目标。
    expect(subagentHistoryTargets(byId, {}, ['root'], undefined)).toHaveLength(25)
  })

  it('BUG-1249：未超上限时 capped=0；总上限不是按层截的', () => {
    const catalog = Array.from({ length: 3 }, (_, i) => ({ id: `child-${String(i)}`, mode: 'one-shot' }))
    const byId = {
      root: { id: 'root' as SessionId, cwd: '/ws', updatedAt: 1, projectionValues: { subagentCatalog: catalog } },
    }
    const bounded = subagentHistoryTargetsBounded(byId, {}, ['root'], undefined, 20)
    expect(bounded.targets).toHaveLength(3)
    expect(bounded.capped).toBe(0)
  })
})
