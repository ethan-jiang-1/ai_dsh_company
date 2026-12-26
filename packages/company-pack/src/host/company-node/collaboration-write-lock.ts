/**
 * `.dsh-company/collaboration.json` 同进程跨写者串行写队列。
 *
 * 为什么需要共享队列：`hub-seat-sync.ts`（写 `seats`）与 `hub-pulse-sync.ts`（写 `pulseOptIn`）
 * 都会先读再写同一个 `collaboration.json`；若各自维护独立队列或跨 `await fetch` 复用旧文本，
 * 并发启动或切换开关时会静默互相覆盖。统一按 `canonicalOf(workspace)` 键控串行化，且调用方只在
 * 网络请求完成后才持锁重读-合并-原子写，避免持锁跨慢网络 I/O。
 */
import { canonicalOf } from '../workspace/dangerous-roots.ts'

const collaborationWriteTails = new Map<string, Promise<void>>()

export function withCollaborationWriteLock<T>(
  workspace: string,
  task: () => Promise<T> | T,
): Promise<T> {
  const key = canonicalOf(workspace)
  const previous = collaborationWriteTails.get(key) ?? Promise.resolve()
  const run = previous.then(() => task())
  const tail = run.then(() => undefined, () => undefined)
  collaborationWriteTails.set(key, tail)
  void tail.finally(() => {
    if (collaborationWriteTails.get(key) === tail) collaborationWriteTails.delete(key)
  })
  return run
}
