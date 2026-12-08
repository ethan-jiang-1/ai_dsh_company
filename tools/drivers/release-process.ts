import { spawn, type ChildProcess, type SpawnOptions } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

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

function errnoCode(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string') {
    return error.code
  }
  return undefined
}

/** Drop inherited source loaders; children run the declared Node artifact, not tsx. */
export function plainNodeEnv(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const entries: [string, string][] = []
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) continue
    if (!['NODE_OPTIONS', 'NODE_PATH'].includes(key) && !key.startsWith('TSX_')) {
      entries.push([key, value])
    }
  }
  return Object.fromEntries(entries)
}

/** Bounded POSIX child groups, including descendants; close before removing their files. */
export function releaseProcesses({
  cwd,
  env = plainNodeEnv(),
}: {
  readonly cwd: string
  readonly env?: Record<string, string>
}): ReleaseProcessSupervisor {
  if (process.platform === 'win32') throw new Error('release scripts require POSIX process-group cleanup')
  const active = new Set<ReleaseProcessJob>()
  let interrupted: Error | undefined
  const onSignal = (signal: NodeJS.Signals): void => {
    interrupted = new Error(`interrupted by ${signal}`)
    for (const job of active) job.terminate()
  }
  const onInt = (): void => { onSignal('SIGINT') }
  const onTerm = (): void => { onSignal('SIGTERM') }
  process.on('SIGINT', onInt)
  process.on('SIGTERM', onTerm)

  function start(
    command: string,
    args: readonly string[],
    { timeoutMs = 120_000, killGraceMs = 1000, ...options }: ReleaseProcessJobOptions = {},
  ): ReleaseProcessJob {
    if (interrupted !== undefined) throw interrupted
    const child = spawn(command, args, { cwd, env, ...options, detached: true, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    let stdout = ''
    let outcome: ReleaseProcessOutcome | undefined
    let timedOut = false
    let killTimer: ReturnType<typeof setTimeout> | undefined
    // EPERM = 组号被别的会话/进程占用（本沙箱实测）；主进程已退出时不能把它当成我们的子组，
    // 否则每次 release-smoke 都会留下 lock/profile，下一次误报“并发运行”。
    const mainGone = (): boolean => outcome !== undefined || child.exitCode !== null || child.signalCode !== null
    const signalGroup = (signal: NodeJS.Signals): void => {
      if (child.pid === undefined) return
      try {
        process.kill(-child.pid, signal)
      } catch (error: unknown) {
        const code = errnoCode(error)
        if (code === 'ESRCH') return
        if (code === 'EPERM') {
          // 组信号被沙箱/权限面拒绝时退回只杀直接子进程；主进程仍是我们的。
          try { child.kill(signal) } catch { /* child already exited */ }
          return
        }
        throw error
      }
    }
    const groupAlive = (): boolean => {
      if (child.pid === undefined) return false
      try {
        process.kill(-child.pid, 0)
        return true
      } catch (error: unknown) {
        const code = errnoCode(error)
        if (code === 'ESRCH') return false
        if (code === 'EPERM') return !mainGone()
        throw new Error(
          `${command}: cannot confirm process group ${String(child.pid)} exit (${code ?? 'unknown'}); leave runtime files intact`,
          { cause: error },
        )
      }
    }
    const terminate = (): void => {
      signalGroup('SIGTERM')
      killTimer ??= setTimeout(() => { signalGroup('SIGKILL') }, killGraceMs)
    }
    const append = (chunk: unknown): void => { output = (output + String(chunk)).slice(-64_000) }
    child.stdout.on('data', (chunk: unknown) => { stdout = (stdout + String(chunk)).slice(-64_000); append(chunk) })
    child.stderr.on('data', append)
    const done = new Promise<ReleaseProcessOutcome>((resolveDone) => {
      child.once('error', (error: Error) => { outcome = { error }; resolveDone(outcome) })
      child.once('exit', (code, signal) => { outcome = { code, signal } })
      child.once('close', (code, signal) => { outcome ??= { code, signal }; resolveDone(outcome) })
    })
    const timer = setTimeout(() => { timedOut = true; terminate() }, timeoutMs)
    const job: ReleaseProcessJob = {
      child,
      done,
      terminate,
      get output(): string { return output },
      async waitFor(pattern: RegExp, waitMs: number): Promise<RegExpExecArray> {
        const deadline = Date.now() + waitMs
        while (Date.now() < deadline) {
          if (interrupted !== undefined) throw interrupted
          if (timedOut) throw new Error(`${command}: timeout after ${String(timeoutMs)}ms\n${output.slice(-1500)}`)
          if (outcome !== undefined) {
            const detail = outcome.code ?? outcome.error?.message ?? outcome.signal ?? 'unknown'
            throw new Error(`${command}: exited before ready (${String(detail)})\n${output.slice(-1500)}`)
          }
          const match = pattern.exec(output)
          if (match !== null) return match
          await delay(50)
        }
        throw new Error(`${command}: readiness timeout after ${String(waitMs)}ms\n${output.slice(-1500)}`)
      },
      async result(): Promise<string> {
        let waitTimer: ReturnType<typeof setTimeout> | undefined
        try {
          const result = await Promise.race([done, new Promise<never>((_, reject) => {
            waitTimer = setTimeout(
              () => { reject(new Error(`${command}: did not exit after timeout and kill`)) },
              timeoutMs + killGraceMs + 2500,
            )
          })])
          if (interrupted !== undefined) throw interrupted
          if (timedOut || result.code !== 0 || result.error !== undefined) {
            const errMsg = result.error === undefined ? '' : ` ${result.error.message}`
            throw new Error(
              `${command} ${args.join(' ')}: code=${String(result.code ?? 'none')}`
              + ` signal=${result.signal ?? 'none'} timeout=${String(timedOut)}${errMsg}\n${output.slice(-3000)}`,
            )
          }
          return stdout
        } finally {
          clearTimeout(waitTimer)
        }
      },
      async stop(): Promise<void> {
        clearTimeout(timer)
        terminate()
        const deadline = Date.now() + killGraceMs + 2500
        while (groupAlive() && Date.now() < deadline) await delay(40)
        clearTimeout(killTimer)
        if (groupAlive()) {
          throw new Error(`${command}: child group ${String(child.pid)} did not stop; leave runtime files intact`)
        }
        let closeTimer: ReturnType<typeof setTimeout> | undefined
        try {
          await Promise.race([done, new Promise<never>((_, reject) => {
            closeTimer = setTimeout(() => { reject(new Error(`${command}: child stdio did not close`)) }, 1000)
          })])
        } finally {
          clearTimeout(closeTimer)
        }
        active.delete(job)
      },
    }
    active.add(job)
    return job
  }

  return {
    start,
    async run(command: string, args: readonly string[], options?: ReleaseProcessJobOptions): Promise<string> {
      const job = start(command, args, options)
      try {
        return await job.result()
      } finally {
        await job.stop()
      }
    },
    async close(): Promise<void> {
      const results = await Promise.allSettled([...active].map(job => job.stop()))
      process.removeListener('SIGINT', onInt)
      process.removeListener('SIGTERM', onTerm)
      const errors: unknown[] = []
      for (const result of results) {
        if (result.status === 'rejected') {
          const reason: unknown = result.reason
          errors.push(reason)
        }
      }
      if (errors.length > 0) throw new AggregateError(errors, 'release child cleanup failed')
    },
  }
}
