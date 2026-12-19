/**
 * Shared child-process & session-log helpers for multi-node probe/lane scripts.
 */
import type { ChildProcess } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { zstdDecompressSync } from 'node:zlib'

export function readEnvValueFromHome(home: string, key: string): string {
  const text = readFileSync(join(home, '.env'), 'utf8')
  const match = new RegExp(`^${key}=(.*)$`, 'm').exec(text)
  if (match === null || match[1] === undefined || match[1].trim() === '') {
    throw new Error(`missing ${key} in node env: ${home}`)
  }
  return match[1].trim()
}

export async function stopProcessGracefully(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return
  await new Promise<void>((resolve) => {
    const timer = setTimeout(() => {
      if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
      resolve()
    }, 12_000)
    child.once('exit', () => { clearTimeout(timer); resolve() })
    child.kill('SIGTERM')
  })
}

export function readZstdSessionEvents<T extends object>(home: string, id: string): T[] {
  const root = join(home, 'sessions')
  if (!existsSync(root)) return []
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const path = join(root, entry.name, id, 'session.v4.jsonl.zstd')
    if (!existsSync(path)) continue
    const text = zstdDecompressSync(readFileSync(path)).toString('utf8')
    const events: T[] = []
    for (const line of text.split('\n')) {
      if (line.trim() === '') continue
      const value: unknown = JSON.parse(line)
      if (typeof value === 'object' && value !== null) events.push(value as T)
    }
    return events
  }
  return []
}
