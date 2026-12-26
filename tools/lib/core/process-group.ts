/**
 * Pure POSIX process-group signaling & teardown state machine (keyless `tools/lib/` seam).
 *
 * Drivers (`tools/drivers/process-group.ts`) bind `node:child_process.spawn` on top of
 * `detachedSpawnOptions()` while unit tests exercise `signalProcessGroup` and
 * `terminateProcessGroup` directly without importing driver modules.
 */

export type ProcessKillFn = (pid: number, signal?: NodeJS.Signals | number) => void

export interface ManagedChildLike {
  readonly pid?: number | undefined
  readonly exitCode: number | null
  readonly signalCode: NodeJS.Signals | null
  kill(signal?: NodeJS.Signals | number): boolean
}

export interface TerminateProcessGroupOptions {
  /** Grace period between `SIGTERM` and `SIGKILL` escalation in milliseconds (default: 1500). */
  readonly graceMs?: number
  /** Maximum wait after `SIGKILL` before returning in milliseconds (default: 1000). */
  readonly postKillWaitMs?: number
  /** Polling interval for group quiescence checks in milliseconds (default: 25). */
  readonly pollMs?: number
  /** Injectable `process.kill` for deterministic `EPERM`/`ESRCH` unit tests. */
  readonly killFn?: ProcessKillFn
}

function errnoCode(error: unknown): string | undefined {
  return error !== null && typeof error === 'object' && typeof (error as { code?: unknown }).code === 'string'
    ? (error as { code: string }).code
    : undefined
}

const defaultKill: ProcessKillFn = (pid, signal) => {
  process.kill(pid, signal)
}

/**
 * Return spawn option fragment enabling a dedicated POSIX process group (`detached: true` on non-Windows)
 * so the entire descendant tree can be signaled and reaped cleanly on teardown.
 */
export function detachedSpawnOptions(platform: NodeJS.Platform = process.platform): { readonly detached?: true } {
  return platform === 'win32' ? {} : { detached: true }
}

/**
 * Send a signal to a detached child's entire POSIX process group (`-pid`), degrading
 * safely on `ESRCH` (already exited) and `EPERM` (sandboxed process-group denial → direct `child.kill`).
 */
export function signalProcessGroup(
  child: Pick<ManagedChildLike, 'pid' | 'kill'> | undefined,
  signal: NodeJS.Signals,
  killFn: ProcessKillFn = defaultKill,
): void {
  if (child === undefined) return
  if (process.platform === 'win32' || child.pid === undefined || child.pid <= 0) {
    try { child.kill(signal) } catch { /* intentional-fallback: child already exited */ }
    return
  }
  try {
    killFn(-child.pid, signal)
  } catch (error: unknown) {
    const code = errnoCode(error)
    if (code === 'ESRCH') return
    if (code === 'EPERM') {
      try { child.kill(signal) } catch { /* intentional-fallback: child already exited */ }
      return
    }
    throw error
  }
}

function isMainExited(child: Pick<ManagedChildLike, 'exitCode' | 'signalCode'>): boolean {
  return child.exitCode !== null || child.signalCode !== null
}

function isGroupAlive(
  child: Pick<ManagedChildLike, 'pid' | 'exitCode' | 'signalCode'>,
  killFn: ProcessKillFn,
): boolean {
  if (child.pid === undefined || child.pid <= 0 || process.platform === 'win32') return !isMainExited(child)
  try {
    killFn(-child.pid, 0)
    return true
  } catch (error: unknown) {
    const code = errnoCode(error)
    if (code === 'ESRCH') return false
    if (code === 'EPERM') return !isMainExited(child)
    return !isMainExited(child)
  }
}

const wait = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))

/**
 * Terminate a child process and its entire POSIX process group cleanly:
 * sends `SIGTERM`, waits up to `graceMs` for both the main process and process group to exit,
 * escalates to `SIGKILL` if still alive, and waits briefly for quiescence before returning.
 */
export async function terminateProcessGroup(
  child: ManagedChildLike | undefined,
  options: TerminateProcessGroupOptions = {},
): Promise<void> {
  if (child === undefined) return
  const graceMs = options.graceMs ?? 1_500
  const postKillWaitMs = options.postKillWaitMs ?? 1_000
  const pollMs = Math.max(5, options.pollMs ?? 25)
  const killFn = options.killFn ?? defaultKill

  if (isMainExited(child) && !isGroupAlive(child, killFn)) return

  signalProcessGroup(child, 'SIGTERM', killFn)
  const termDeadline = Date.now() + graceMs
  while (Date.now() < termDeadline) {
    if (isMainExited(child) && !isGroupAlive(child, killFn)) return
    await wait(pollMs)
  }

  if (isMainExited(child) && !isGroupAlive(child, killFn)) return
  signalProcessGroup(child, 'SIGKILL', killFn)
  const killDeadline = Date.now() + postKillWaitMs
  while (Date.now() < killDeadline) {
    if (isMainExited(child) && !isGroupAlive(child, killFn)) return
    await wait(pollMs)
  }
}
