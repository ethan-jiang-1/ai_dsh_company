/** Repository paths and discovery shared by maintenance entrypoints and their tests. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export interface SnapshotScene {
  name: string
  kind: string
  path: string
}

export interface ScriptInspection {
  entries: string[]
  triggers: string[]
  missingTriggers: string[]
  missingStatus: string[]
  invalidStatus: string[]
  fixedPorts: string[]
}

/**
 * 向上找 workspace 根（纯函数，可测）：lib 分组/搬家不得改变仓库根解析面。
 * 找不到即报错——不静默退回一个错误深度（返回错根会让所有路径判据静默错）。
 * @param {string} startDir
 * @returns {string}
 */
export function findRepositoryRoot(startDir: string): string {
  let dir = startDir
  for (let i = 0; i < 12; i += 1) {
    if (existsSync(join(dir, 'pnpm-workspace.yaml'))) return dir
    const up = dirname(dir)
    if (up === dir) break
    dir = up
  }
  throw new Error('仓库根解析失败：向上未找到 pnpm-workspace.yaml（移动 lib 分组后仍须可解析）')
}

/** The checkout root, independent of an entrypoint's directory depth. @type {string} */
export const repositoryRoot = findRepositoryRoot(fileURLToPath(new URL('.', import.meta.url)))

const IMPLEMENTATION_DIRS = new Set(['lib', 'drivers', 'node_modules'])

/** Maintenance entrypoint areas, one per driver purpose (checks = acceptance, probes = debugging, tools = ops). @type {string[]} */
export const ENTRY_AREAS: readonly string[] = ['checks', 'probes', 'tools']

/**
 * Discover executable maintenance scripts, including archived instruments, without following symlinks.
 */
export function scriptEntries(root: string): string[] {
  const entries: string[] = []
  const walk = (dir: string, prefix = ''): void => {
    if (!existsSync(dir)) return
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || IMPLEMENTATION_DIRS.has(entry.name)) continue
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name
      if (entry.isDirectory()) walk(join(dir, entry.name), rel)
      else if (entry.isFile() && /\.(?:mjs|ts)$/.test(entry.name) && !entry.name.endsWith('.d.ts') && !/\.(?:spec|test)\.ts$/.test(entry.name)) {
        entries.push(rel)
      }
    }
  }
  for (const area of ENTRY_AREAS) walk(join(root, area), area)
  return entries.sort()
}

/**
 * Check the same header and ephemeral-port requirements at any script depth.
 */
export function inspectScripts(root: string): ScriptInspection {
  const entries = scriptEntries(root)
  const triggers = entries.filter(name => /-(smoke|probe|audit|check|eval)\.(?:mjs|ts)$/.test(name))
  const missingTriggers: string[] = []
  const missingStatus: string[] = []
  const invalidStatus: string[] = []
  const fixedPorts: string[] = []
  for (const name of entries) {
    const text = readFileSync(join(root, name), 'utf8')
    const head = text.split('\n').slice(0, 8)
    if (triggers.includes(name) && !head.some(line => line.startsWith('// 何时跑：'))) missingTriggers.push(name)
    const status = head.find(line => line.startsWith('// 状态：'))
    if (status === undefined) missingStatus.push(name)
    else if (!/^\/\/ 状态：(常驻|已耗（\d{4}-\d{2}-\d{2})/.test(status)) invalidStatus.push(`${name}: ${status.slice(3)}`)
    const port = /arg\(\s*'port'\s*,\s*'([^']*)'\s*\)/.exec(text)
    if (port !== null && port[1] !== '0') fixedPorts.push(`${name} → '${String(port[1])}'`)
  }
  return { entries, triggers, missingTriggers, missingStatus, invalidStatus, fixedPorts }
}

/** Stable evidence types; a scene's sessions, sidecars and workspaces remain together. */
export const SNAPSHOT_KINDS: readonly string[] = ['replay', 'visual', 'probes', 'archive', 'corpora', 'receipts']

/**
 * Discover canonical scenes under the five typed roots.
 *
 * A scene is kept as one unit: sessions, replay inputs, sidecars and workspace
 * trees are never discovered independently. Unknown top-level directories are
 * treated as legacy only while a caller is doing a migration; normal consumers
 * should reject them with `canonicalSnapshotScenes`.
 */
export function snapshotScenes(root: string, { includeLegacy = false }: { includeLegacy?: boolean } = {}): SnapshotScene[] {
  const base = join(root, 'snapshots')
  if (!existsSync(base)) return []
  const scenes: SnapshotScene[] = []
  for (const entry of readdirSync(base, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith('.') || entry.isSymbolicLink()) continue
    if (SNAPSHOT_KINDS.includes(entry.name)) {
      for (const scene of readdirSync(join(base, entry.name), { withFileTypes: true })) {
        if (scene.isDirectory() && !scene.name.startsWith('.') && !scene.isSymbolicLink()) {
          scenes.push({ name: scene.name, kind: entry.name, path: join(base, entry.name, scene.name) })
        }
      }
    } else if (includeLegacy) {
      scenes.push({ name: entry.name, kind: 'legacy', path: join(base, entry.name) })
    }
  }
  return scenes.sort((a, b) => a.path.localeCompare(b.path))
}

/**
 * Canonical discovery fails closed on duplicate names or leftover flat scenes.
 * @param {string} root
 * @returns {SnapshotScene[]}
 */
export function canonicalSnapshotScenes(root: string): SnapshotScene[] {
  const base = join(root, 'snapshots')
  if (existsSync(base)) {
    for (const entry of readdirSync(base, { withFileTypes: true })) {
      if (entry.isSymbolicLink()) throw new Error(`Snapshot symlink is not a canonical scene: ${entry.name}`)
      if (entry.isDirectory() && SNAPSHOT_KINDS.includes(entry.name)) {
        for (const scene of readdirSync(join(base, entry.name), { withFileTypes: true })) {
          if (scene.isSymbolicLink()) throw new Error(`Snapshot symlink is not a canonical scene: ${entry.name}/${scene.name}`)
        }
      }
    }
  }
  const scenes = snapshotScenes(root)
  const legacy = snapshotScenes(root, { includeLegacy: true }).filter(scene => scene.kind === 'legacy')
  if (legacy.length > 0) throw new Error(`Legacy flat snapshot scenes remain: ${legacy.map(scene => scene.name).join(', ')}`)
  const seen = new Map<string, SnapshotScene>()
  for (const scene of scenes) {
    const previous = seen.get(scene.name)
    if (previous !== undefined) throw new Error(`Duplicate snapshot scene ${scene.name}: ${previous.kind}/${scene.name} and ${scene.kind}/${scene.name}`)
    seen.set(scene.name, scene)
  }
  return scenes
}

/**
 * Resolve a bare scene name or kind/name; reject missing, ambiguous or escaping selections.
 */
export function snapshotScene(root: string, selection: string): string {
  if (typeof selection !== 'string' || isAbsolute(selection) || selection.split(/[\\/]/).some(part => part === '..' || part === '.')) {
    throw new Error(`Invalid snapshot scene: ${selection}`)
  }
  const scenes = snapshotScenes(root)
  const matches = scenes.filter(scene => scene.name === selection || `${scene.kind}/${scene.name}` === selection)
  const first = matches[0]
  if (matches.length !== 1 || first === undefined) throw new Error(`Snapshot scene ${selection}: ${matches.length ? 'ambiguous; use kind/name' : 'not found'}`)
  return first.path
}

/**
 * Default output destination for newly captured evidence.
 */
export function snapshotOutput(root: string, kind: string, name: string): string {
  if (!SNAPSHOT_KINDS.includes(kind) || !name || name.includes('/') || name.includes('\\') || name === '.' || name === '..') throw new Error(`Invalid snapshot destination: ${kind}/${name}`)
  return resolve(root, 'snapshots', kind, name)
}

/**
 * Resolve an explicit output path; isolated fixtures outside snapshots remain supported.
 */
export function snapshotOutputPath(root: string, selection: string): string {
  if (typeof selection !== 'string' || !selection) throw new Error('Snapshot output is required')
  const output = resolve(root, selection)
  const inSnapshots = relative(resolve(root, 'snapshots'), output)
  if (inSnapshots === '..' || inSnapshots.startsWith('../') || isAbsolute(inSnapshots)) return output
  const parts = inSnapshots.split(/[\\/]/)
  if (parts.length === 2 && SNAPSHOT_KINDS.includes(String(parts[0])) && parts[1] !== '') {
    return snapshotOutput(root, String(parts[0]), String(parts[1]))
  }
  if (parts.length === 1 && !SNAPSHOT_KINDS.includes(String(parts[0]))) {
    // Existing historical names have a known destination; new scenes must name their type.
    return snapshotScene(root, String(parts[0]))
  }
  throw new Error(`Snapshot output needs snapshots/<kind>/<scene>: ${selection}`)
}

/**
 * Translate a frozen repository-relative evidence reference without following symlinks.
 */
export function snapshotReference(root: string, reference: string): string {
  if (typeof reference !== 'string' || isAbsolute(reference)) throw new Error(`Invalid snapshot reference: ${reference}`)
  const parts = reference.split(/[\\/]/)
  if (parts.some(part => part === '..' || part === '.' || part === '')) throw new Error(`Invalid snapshot reference: ${reference}`)
  if (parts[0] === 'snapshots') parts.shift()
  const typed = SNAPSHOT_KINDS.includes(String(parts[0]))
  const selection = typed ? `${String(parts.shift())}/${String(parts.shift())}` : String(parts.shift())
  const scene = snapshotScene(root, selection)
  return join(scene, ...parts)
}

/**
 * Closed top-level slot registry under `runtime/` (100% gitignored; zero tracked files).
 * Every runtime directory written by code, config, or CI must live under one of these slots.
 */
export const RUNTIME_SLOTS = Object.freeze({
  'harness-home': Object.freeze({
    kind: 'home',
    owner: 'tools/dev/env.sh',
    retention: 'core-persistent; sessions/outputs/tmp pruned internally',
  }),
  'rehearsal-workspace': Object.freeze({
    kind: 'workspace',
    owner: 'tools/dev/rehearsal-init.ts',
    retention: 'controlled reference workspace; resettable via rehearsal-init',
  }),
  e2e: Object.freeze({
    kind: 'e2e',
    owner: 'tools/lib/core/e2e-runtime.ts',
    retention: 'E2E-only home + workspace; kept for bug scenes; explicit wipe via pnpm e2e:clean --apply',
  }),
  'pw-browsers': Object.freeze({
    kind: 'browsers',
    owner: 'PLAYWRIGHT_BROWSERS_PATH (.github/workflows/ci.yml & fresh-clone.yml)',
    retention: 'tool binary cache; pruned only with --include-browsers',
  }),
  tmp: Object.freeze({
    kind: 'tmp',
    owner: 'checks/lanes/* & probes/* & tests/*',
    retention: 'ephemeral sandbox / smoke / exploration; TTL 1d',
  }),
  cache: Object.freeze({
    kind: 'cache',
    owner: 'tsconfig.test-*.json & checks/audit/coverage-ratchet.ts & checks/gates/ (archive-cache)',
    retention: 'regenerable build/coverage/verify cache; pruned with --include-cache',
  }),
  'web-logs': Object.freeze({
    kind: 'output',
    owner: 'tools/dev/company.ts',
    retention: 'redacted startup logs; TTL 7d',
  }),
  deploy: Object.freeze({
    kind: 'config',
    owner: 'tools/deploy/prepare-env.ts',
    retention: 'S4-local/cloud env (0600, gitignored); never auto-pruned; rotate via prepare-env',
  }),
  reports: Object.freeze({
    kind: 'output',
    owner: 'checks/lanes/behavior-eval & checks/audit/verifier-calibration & tools/repo/feedback-trace-export',
    retention: 'eval reports & sanitized feedback drafts; TTL 7d + ref guard',
  }),
})

/** Allowed top-level directory names under `runtime/`. @type {readonly string[]} */
export const RUNTIME_TOP_DIRS = Object.freeze(Object.keys(RUNTIME_SLOTS))

export type RuntimeSlot = keyof typeof RUNTIME_SLOTS

/**
 * Resolve a repository path inside a registered `runtime/` slot, failing closed on unknown slots.
 */
export function runtimePath(root: string, slot: RuntimeSlot, ...segments: string[]): string {
  if (!Object.hasOwn(RUNTIME_SLOTS, slot)) {
    throw new Error(`未登记的 runtime 槽位：${slot}（合法槽位 = ${RUNTIME_TOP_DIRS.join(', ')}）`)
  }
  return join(root, 'runtime', slot, ...segments)
}
