/** Repository paths and discovery shared by maintenance entrypoints and their tests. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, isAbsolute, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * @typedef {{ name: string; kind: string; path: string }} SnapshotScene
 * @typedef {{ entries: string[]; triggers: string[]; missingTriggers: string[]; missingStatus: string[]; invalidStatus: string[]; fixedPorts: string[] }} ScriptInspection
 */

/**
 * 向上找 workspace 根（纯函数，可测）：lib 分组/搬家不得改变仓库根解析面。
 * 找不到即报错——不静默退回一个错误深度（返回错根会让所有路径判据静默错）。
 * @param {string} startDir
 * @returns {string}
 */
export function findRepositoryRoot(startDir) {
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
export const ENTRY_AREAS = ['checks', 'probes', 'tools']

/**
 * Discover executable maintenance scripts, including archived instruments, without following symlinks.
 * @param {string} root
 * @returns {string[]}
 */
export function scriptEntries(root) {
  /** @type {string[]} */
  const entries = []
  /** @param {string} dir @param {string} [prefix] */
  const walk = (dir, prefix = '') => {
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
 * @param {string} root
 * @returns {ScriptInspection}
 */
export function inspectScripts(root) {
  const entries = scriptEntries(root)
  const triggers = entries.filter(name => /-(smoke|probe|audit|check|eval)\.(?:mjs|ts)$/.test(name))
  /** @type {string[]} */
  const missingTriggers = []
  /** @type {string[]} */
  const missingStatus = []
  /** @type {string[]} */
  const invalidStatus = []
  /** @type {string[]} */
  const fixedPorts = []
  for (const name of entries) {
    const text = readFileSync(join(root, name), 'utf8')
    const head = text.split('\n').slice(0, 8)
    if (triggers.includes(name) && !head.some(line => line.startsWith('// 何时跑：'))) missingTriggers.push(name)
    const status = head.find(line => line.startsWith('// 状态：'))
    if (!status) missingStatus.push(name)
    else if (!/^\/\/ 状态：(常驻|已耗（\d{4}-\d{2}-\d{2})/.test(status)) invalidStatus.push(`${name}: ${status.slice(3)}`)
    const port = /arg\(\s*'port'\s*,\s*'([^']*)'\s*\)/.exec(text)
    if (port && port[1] !== '0') fixedPorts.push(`${name} → '${port[1]}'`)
  }
  return { entries, triggers, missingTriggers, missingStatus, invalidStatus, fixedPorts }
}

/** Stable evidence types; a scene's sessions, sidecars and workspaces remain together. @type {string[]} */
export const SNAPSHOT_KINDS = ['replay', 'visual', 'probes', 'archive', 'corpora', 'receipts']

/**
 * Discover canonical scenes under the five typed roots.
 *
 * A scene is kept as one unit: sessions, replay inputs, sidecars and workspace
 * trees are never discovered independently. Unknown top-level directories are
 * treated as legacy only while a caller is doing a migration; normal consumers
 * should reject them with `canonicalSnapshotScenes`.
 * @param {string} root
 * @param {{ includeLegacy?: boolean }} [options]
 * @returns {SnapshotScene[]}
 */
export function snapshotScenes(root, { includeLegacy = false } = {}) {
  const base = join(root, 'snapshots')
  if (!existsSync(base)) return []
  /** @type {SnapshotScene[]} */
  const scenes = []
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
export function canonicalSnapshotScenes(root) {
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
  /** @type {Map<string, SnapshotScene>} */
  const seen = new Map()
  for (const scene of scenes) {
    const previous = seen.get(scene.name)
    if (previous !== undefined) throw new Error(`Duplicate snapshot scene ${scene.name}: ${previous.kind}/${scene.name} and ${scene.kind}/${scene.name}`)
    seen.set(scene.name, scene)
  }
  return scenes
}

/**
 * Resolve a bare scene name or kind/name; reject missing, ambiguous or escaping selections.
 * @param {string} root
 * @param {string} selection
 * @returns {string}
 */
export function snapshotScene(root, selection) {
  if (typeof selection !== 'string' || isAbsolute(selection) || selection.split(/[\\/]/).some(part => part === '..' || part === '.')) throw new Error(`Invalid snapshot scene: ${selection}`)
  const scenes = snapshotScenes(root)
  const matches = scenes.filter(scene => scene.name === selection || `${scene.kind}/${scene.name}` === selection)
  if (matches.length !== 1) throw new Error(`Snapshot scene ${selection}: ${matches.length ? 'ambiguous; use kind/name' : 'not found'}`)
  return matches[0].path
}

/**
 * Default output destination for newly captured evidence.
 * @param {string} root
 * @param {string} kind
 * @param {string} name
 * @returns {string}
 */
export function snapshotOutput(root, kind, name) {
  if (!SNAPSHOT_KINDS.includes(kind) || !name || name.includes('/') || name.includes('\\') || name === '.' || name === '..') throw new Error(`Invalid snapshot destination: ${kind}/${name}`)
  return resolve(root, 'snapshots', kind, name)
}

/**
 * Resolve an explicit output path; isolated fixtures outside snapshots remain supported.
 * @param {string} root
 * @param {string} selection
 * @returns {string}
 */
export function snapshotOutputPath(root, selection) {
  if (typeof selection !== 'string' || !selection) throw new Error('Snapshot output is required')
  const output = resolve(root, selection)
  const inSnapshots = relative(resolve(root, 'snapshots'), output)
  if (inSnapshots === '..' || inSnapshots.startsWith('../') || isAbsolute(inSnapshots)) return output
  const parts = inSnapshots.split(/[\\/]/)
  if (parts.length === 2 && SNAPSHOT_KINDS.includes(parts[0]) && parts[1]) return snapshotOutput(root, parts[0], parts[1])
  if (parts.length === 1 && !SNAPSHOT_KINDS.includes(parts[0])) {
    // Existing historical names have a known destination; new scenes must name their type.
    return snapshotScene(root, parts[0])
  }
  throw new Error(`Snapshot output needs snapshots/<kind>/<scene>: ${selection}`)
}

/**
 * Translate a frozen repository-relative evidence reference without following symlinks.
 * @param {string} root
 * @param {string} reference
 * @returns {string}
 */
export function snapshotReference(root, reference) {
  if (typeof reference !== 'string' || isAbsolute(reference)) throw new Error(`Invalid snapshot reference: ${reference}`)
  const parts = reference.split(/[\\/]/)
  if (parts.some(part => part === '..' || part === '.' || part === '')) throw new Error(`Invalid snapshot reference: ${reference}`)
  if (parts[0] === 'snapshots') parts.shift()
  const typed = SNAPSHOT_KINDS.includes(parts[0])
  const selection = typed ? `${parts.shift()}/${parts.shift() ?? ''}` : parts.shift()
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
    owner: 'tools/dev/rehearsal-init.mjs',
    retention: 'controlled reference workspace; resettable via rehearsal-init',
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
    owner: 'tsconfig.test-*.json & checks/audit/coverage-ratchet.mjs',
    retention: 'regenerable build/coverage cache; pruned with --include-cache',
  }),
  'web-logs': Object.freeze({
    kind: 'output',
    owner: 'tools/dev/company.mjs',
    retention: 'redacted startup logs; TTL 7d',
  }),
  reports: Object.freeze({
    kind: 'output',
    owner: 'checks/lanes/behavior-eval & checks/audit/verifier-calibration & tools/repo/feedback-trace-export',
    retention: 'eval reports & sanitized feedback drafts; TTL 7d + ref guard',
  }),
})

/** Allowed top-level directory names under `runtime/`. @type {readonly string[]} */
export const RUNTIME_TOP_DIRS = Object.freeze(Object.keys(RUNTIME_SLOTS))

/**
 * Resolve a repository path inside a registered `runtime/` slot, failing closed on unknown slots.
 * @param {string} root
 * @param {keyof typeof RUNTIME_SLOTS} slot
 * @param {...string} segments
 * @returns {string}
 */
export function runtimePath(root, slot, ...segments) {
  if (!Object.hasOwn(RUNTIME_SLOTS, slot)) {
    throw new Error(`未登记的 runtime 槽位：${String(slot)}（合法槽位 = ${RUNTIME_TOP_DIRS.join(', ')}）`)
  }
  return join(root, 'runtime', slot, ...segments)
}
