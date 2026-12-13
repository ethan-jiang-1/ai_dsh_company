// 负例留证 2026-12-13：Issue 2 —— 验证 `gate-run-cache` 在同一 `runWithGateCache` 内按 root+key 命中、
//   不同 root/作用域隔离不串用，且作用域外默认透传不保留状态。
import { describe, expect, it } from 'vitest'
import { getGateRunCache, memoizeInGateRun, runWithGateCache } from '../../checks/lib/gate-run-cache.ts'

describe('gate-run-cache 单轮请求级快照缓存（Issue 2）', () => {
  it('作用域外直通计算，不滞留进程级状态', () => {
    expect(getGateRunCache()).toBeUndefined()
    let calls = 0
    const compute = () => {
      calls += 1
      return `v${String(calls)}`
    }
    expect(memoizeInGateRun('/repo-a', 'k', compute)).toBe('v1')
    expect(memoizeInGateRun('/repo-a', 'k', compute)).toBe('v2')
    expect(calls).toBe(2)
  })

  it('同作用域按 root + key 命中（含 undefined/null 假值），不同 root 与嵌套作用域严格隔离', async () => {
    let callsA = 0
    let callsNull = 0
    const out = await runWithGateCache(async () => {
      expect(getGateRunCache()).toBeInstanceOf(Map)
      const first = memoizeInGateRun('/repo-a', 'files', () => {
        callsA += 1
        return ['a.ts']
      })
      const second = memoizeInGateRun('/repo-a', 'files', () => {
        callsA += 1
        return ['b.ts']
      })
      const otherRoot = memoizeInGateRun('/repo-b', 'files', () => ['other.ts'])
      const null1 = memoizeInGateRun('/repo-a', 'nullable', () => {
        callsNull += 1
        return null
      })
      const null2 = memoizeInGateRun('/repo-a', 'nullable', () => {
        callsNull += 1
        return 'not-null'
      })

      // 嵌套新作用域与外层隔离，互不覆盖
      const inner = await runWithGateCache(async () => {
        await Promise.resolve()
        return memoizeInGateRun('/repo-a', 'files', () => ['inner.ts'])
      })

      return { first, second, otherRoot, null1, null2, inner }
    })

    expect(callsA).toBe(1)
    expect(callsNull).toBe(1)
    expect(out.first).toEqual(['a.ts'])
    expect(out.second).toEqual(['a.ts'])
    expect(out.otherRoot).toEqual(['other.ts'])
    expect(out.null1).toBeNull()
    expect(out.null2).toBeNull()
    expect(out.inner).toEqual(['inner.ts'])
    expect(getGateRunCache()).toBeUndefined()
  })
})
