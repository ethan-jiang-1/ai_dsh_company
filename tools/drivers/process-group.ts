/**
 * POSIX process-group spawn driver for entry lanes and browser drivers.
 * Pure signaling/teardown state machine lives in `tools/lib/core/process-group.ts` (keyless seam).
 */
import { spawn, type ChildProcess, type ChildProcessByStdio, type SpawnOptions } from 'node:child_process'
import type { Readable } from 'node:stream'
import {
  detachedSpawnOptions,
  signalProcessGroup,
  terminateProcessGroup,
  type ManagedChildLike,
  type ProcessKillFn,
  type TerminateProcessGroupOptions,
} from '../lib/core/process-group.ts'

export {
  detachedSpawnOptions,
  signalProcessGroup,
  terminateProcessGroup,
  type ManagedChildLike,
  type ProcessKillFn,
  type TerminateProcessGroupOptions,
}

/**
 * Spawn a child process in its own POSIX process group (`detached: true` on non-Windows)
 * so the entire process tree can be signaled and reaped cleanly on teardown.
 */
export function spawnDetached(
  command: string,
  args: readonly string[],
  options: SpawnOptions & { readonly stdio: ['ignore', 'pipe', 'pipe'] },
): ChildProcessByStdio<null, Readable, Readable>
export function spawnDetached(
  command: string,
  args: readonly string[],
  options?: SpawnOptions,
): ChildProcess
export function spawnDetached(
  command: string,
  args: readonly string[],
  options: SpawnOptions = {},
): ChildProcess {
  return spawn(command, args, {
    ...options,
    ...detachedSpawnOptions(),
  })
}
