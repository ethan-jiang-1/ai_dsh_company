#!/usr/bin/env node
// 状态：常驻
// Keyless CLI integration check for snapshot-motion. Kept outside vitest because it starts child processes.
// 何时跑：snapshot-motion CLI 或 workspace capture 接线改动时（keyless CLI 集成，需子进程）
// Usage: tsx checks/lanes/snapshot-motion.e2e.ts
import assert from 'node:assert/strict'
import { spawnSync, type SpawnSyncOptions, type SpawnSyncReturns } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { zstdCompressSync } from 'node:zlib'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { sessionStoreKey } from '../../tools/lib/session/session-store-key.ts'

interface JsYaml {
  load: (input: string) => { workspace?: unknown }
}

const yaml = createRequire(join(ROOT, 'vendor/dsh/package.json'))('js-yaml') as JsYaml
mkdirSync(join(ROOT, 'runtime/tmp'), { recursive: true })
const temp = mkdtempSync(join(ROOT, 'runtime/tmp/snapshot-motion-smoke-'))

function run(command: string, args: string[], options: SpawnSyncOptions = {}): SpawnSyncReturns<string> {
  const result = spawnSync(command, args, { ...options, encoding: 'utf8' })
  if (result.error) throw result.error
  if (result.status !== 0) {
    throw new Error(`${command} exited ${String(result.status)}\n${result.stderr || result.stdout}`)
  }
  return result
}

function writeTreeFile(root: string, relativePath: string, text: string): void {
  const path = join(root, relativePath)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

try {
  const cwd = join(temp, 'live')
  const out = join(temp, 'scenario')
  const home = join(temp, 'home')
  const sessionId = 'session-fixture'
  writeTreeFile(cwd, 'nested/file.txt', 'live')
  writeTreeFile(out, 'workspace.expected/nested/file.txt', 'independent')

  const slug = sessionStoreKey(cwd)
  const sessionDir = join(home, 'sessions', slug, sessionId)
  mkdirSync(sessionDir, { recursive: true })
  const compressed = zstdCompressSync(Buffer.from('{"type":"session","version":3,"agentPreset":"ceo"}\n', 'utf8'))
  writeFileSync(join(sessionDir, 'session.v3.jsonl.zstd'), compressed)

  const cli = join(ROOT, 'tools/repo/snapshot-motion.ts')
  const cliArgs = ['--session', sessionId, '--cwd', cwd, '--out', out]
  const env = { ...process.env, DSH_HOME: home }
  run(process.execPath, ['--import', 'tsx/esm', cli, ...cliArgs], { cwd: ROOT, env })

  assert.equal(readFileSync(join(out, 'workspace.actual/nested/file.txt'), 'utf8'), 'live')
  assert.deepEqual(yaml.load(readFileSync(join(out, 'snapshot.yml'), 'utf8')).workspace, {
    final: false,
    actual: 'workspace.actual/',
  })

  run(process.execPath, ['--import', 'tsx/esm', cli, ...cliArgs, '--no-workspace'], { cwd: ROOT, env })
  assert.equal(readFileSync(join(out, 'workspace.expected/nested/file.txt'), 'utf8'), 'independent')
  console.log('snapshot-motion-smoke: PASS (actual captured; independent expected preserved on rerun)')
} finally {
  rmSync(temp, { recursive: true, force: true })
}
