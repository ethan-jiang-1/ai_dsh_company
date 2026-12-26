/**
 * `.dsh-company/collaboration.json` 同进程跨写者串行写队列。
 *
 * 为什么需要共享队列：`hub-seat-sync.ts`（写 `seats`）与 `hub-pulse-sync.ts`（写 `pulseOptIn`）
 * 都会先读再写同一个 `collaboration.json`；若各自维护独立队列或跨 `await fetch` 复用旧文本，
 * 并发启动或切换开关时会静默互相覆盖。统一按 `canonicalOf(workspace)` 键控串行化：
 * `hub-seat-sync` 在拉取完成后持锁重读-合并-原子写（不持锁跨慢查询），`hub-pulse-sync` 在开关切换时持锁以串行化并发切换。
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
