import type { ChildProcess, SpawnOptions } from 'node:child_process'

export interface ReleaseProcessJobOptions extends SpawnOptions {
  readonly timeoutMs?: number
  readonly killGraceMs?: number
}

export interface ReleaseProcessOutcome {
  readonly error?: Error
  readonly code?: number | null
  readonly signal?: NodeJS.Signals | null
}

export interface ReleaseProcessJob {
  readonly child: ChildProcess
  readonly done: Promise<ReleaseProcessOutcome>
  readonly terminate: () => void
  readonly output: string
  readonly waitFor: (pattern: RegExp, waitMs: number) => Promise<RegExpExecArray>
  readonly result: () => Promise<string>
  readonly stop: () => Promise<void>
}

export interface ReleaseProcessSupervisor {
  readonly start: (command: string, args: readonly string[], options?: ReleaseProcessJobOptions) => ReleaseProcessJob
  readonly run: (command: string, args: readonly string[], options?: ReleaseProcessJobOptions) => Promise<string>
  readonly close: () => Promise<void>
}

export function plainNodeEnv(env?: NodeJS.ProcessEnv): Record<string, string>
export function releaseProcesses(options: { readonly cwd: string; readonly env?: Record<string, string> }): ReleaseProcessSupervisor
