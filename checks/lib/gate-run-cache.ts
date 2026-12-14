/**
 * 单次 `run-gates` 执行期内的共享只读快照缓存（AsyncLocalStorage；纯 Node，zero child_process）。
 *
 * 为什么：58 道门禁同轮运行期间，worktree/index 文件清单、`vendor/dsh` tracked 集合、
 * `isExactGitTopLevel` 等 git 只读查询被 13+ 门禁重复调用。使用按当次运行隔离的 ALS 存储，
 * 不同测试夹具（不同 `root`）与不同调用互不串味，退出作用域即释放内存，且单门/单测直调时不留状态。
 */
import { AsyncLocalStorage } from 'node:async_hooks'

type CacheEntry = { readonly value: unknown }
type CacheStore = Map<string, CacheEntry>

const gateCacheStorage = new AsyncLocalStorage<CacheStore>()

/** 在独立的当轮门禁缓存作用域内运行同步或异步任务。 */
export function runWithGateCache<T>(fn: () => T): T {
  return gateCacheStorage.run(new Map<string, CacheEntry>(), fn)
}

/** 返回当前是否处于 `runWithGateCache` 作用域内（供调试/测试验证）。 */
export function getGateRunCache(): CacheStore | undefined {
  return gateCacheStorage.getStore()
}

/**
 * 若当前处于 `runWithGateCache` 作用域，按 `root + '\0' + key` 复用同轮计算结果；
 * 若不在作用域（单门/单测直接调用），直接执行 `compute()` 不缓存，保证零跨用例污染。
 */
export function memoizeInGateRun<T>(root: string, key: string, compute: () => T): T {
  const store = gateCacheStorage.getStore()
  if (store === undefined) return compute()
  const fullKey = `${root}\0${key}`
  const hit = store.get(fullKey)
  if (hit !== undefined) return hit.value as T
  const value = compute()
  store.set(fullKey, { value })
  return value
}
