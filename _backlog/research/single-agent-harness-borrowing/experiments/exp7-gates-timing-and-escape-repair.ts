import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { parseFrontmatter } from '../../../../tools/lib/core/repo-markdown.ts'
import { extractBugModules } from '../../../../tools/lib/repo/escape-ledger.ts'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')

interface GateRunMod {
  run(ctx: {
    readonly root: string
    readonly ok: (msg: string) => void
    readonly fail: (name: string, detail: string) => void
    readonly skip: (name: string, reason: string) => void
    readonly warn: (name: string, detail: string) => void
    readonly verbose: boolean
    readonly noCache: boolean
  }): void | Promise<void>
}

const RECLAIM_CLUSTERS: ReadonlyArray<{
  readonly name: string
  readonly gates: readonly string[]
  readonly targetName: string
  readonly savedSlots: number
}> = [
  { name: 'script-metadata-trio', gates: ['script-triggers', 'script-status', 'script-port'], targetName: 'script-hygiene', savedSlots: 2 },
  { name: 'git-boundary-quartet', gates: ['run-bundle-clean', 'no-tracked-ignored', 'gitignore-shape', 'tracked-file-size'], targetName: 'git-boundary', savedSlots: 3 },
  { name: 'notes-governance-quintet', gates: ['notes-tree', 'notes-format', 'notes-supersession', 'notes-archive-seal', 'proposals'], targetName: 'notes-governance', savedSlots: 4 },
  { name: 'worktree-secrets-pair', gates: ['tracked-token', 'tracked-secrets'], targetName: 'tracked-secrets', savedSlots: 1 },
  { name: 'nav-doc-claims-quartet', gates: ['nav-enumeration', 'nav-count-claims', 'charter-entry', 'retired-claims'], targetName: 'doc-taxonomy+retired-path', savedSlots: 4 },
  { name: 'vendor-pin-parity-trio', gates: ['pin-currency', 'package-manager-parity', 'vendor-pin'], targetName: 'vendor-pin', savedSlots: 2 },
  { name: 'snapshots-quartet', gates: ['replay-scene-liveness', 'replay-fixture-freshness', 'snapshot-index', 'snapshots-budget'], targetName: 'snapshots-integrity', savedSlots: 3 },
  { name: 'dev-only-ledger-gate', gates: ['ledger-participation'], targetName: 'move-to-checks/audit', savedSlots: 1 },
  { name: 'manual-command-pair', gates: ['readme-manual-commands', 'dist-manual'], targetName: 'dist-manual', savedSlots: 1 },
  { name: 'content-purity-quartet', gates: ['pack-content-paths', 'company-skeleton', 'base-clean', 'generic-clean'], targetName: 'content-hygiene', savedSlots: 3 },
]

async function timeAllGates(): Promise<void> {
  const runGatesText = readFileSync(resolve(ROOT, 'checks/run-gates.ts'), 'utf8')
  const gateIds: string[] = []
  for (const m of runGatesText.matchAll(/\[\s*'([a-z0-9-]+)'\s*,\s*[a-zA-Z0-9_]+\s*\]/g)) {
    if (m[1] !== undefined) gateIds.push(m[1])
  }

  const timings: Array<{ id: string; ms: number; status: 'PASS' | 'SKIP' | 'WARN' | 'FAIL' }> = []
  const tAll0 = performance.now()

  for (const id of gateIds) {
    const modUrl = pathToFileURL(resolve(ROOT, 'checks/gates', `${id}.ts`)).href
    const t0 = performance.now()
    const mod = (await import(modUrl)) as GateRunMod
    let status: 'PASS' | 'SKIP' | 'WARN' | 'FAIL' = 'PASS'
    await mod.run({
      root: ROOT,
      ok: () => {},
      fail: () => { status = 'FAIL' },
      skip: () => { if (status === 'PASS') status = 'SKIP' },
      warn: () => { if (status === 'PASS') status = 'WARN' },
      verbose: false,
      noCache: true,
    })
    const ms = Number((performance.now() - t0).toFixed(1))
    timings.push({ id, ms, status })
  }

  const totalMs = Number((performance.now() - tAll0).toFixed(1))
  const byMs = [...timings].sort((a, b) => b.ms - a.ms)
  const timeById = new Map(timings.map(t => [t.id, t.ms]))

  console.log(`\n=== EXP-7A: Timing All ${String(timings.length)} Gates Individually (total=${String(totalMs)}ms) ===`)
  console.log('Top 15 slowest gates:')
  for (const item of byMs.slice(0, 15)) {
    console.log(`  ${item.id.padEnd(28)} | ${String(item.ms).padStart(7)}ms | ${item.status}`)
  }

  let totalSavedSlots = 0
  let totalClusterMs = 0
  console.log('\n10 Gate Consolidation Clusters:')
  for (const cluster of RECLAIM_CLUSTERS) {
    const msSum = Number(cluster.gates.reduce((acc, g) => acc + (timeById.get(g) ?? 0), 0).toFixed(1))
    totalSavedSlots += cluster.savedSlots
    totalClusterMs += msSum
    console.log(
      `  ${cluster.name.padEnd(26)} | ${String(cluster.gates.length)}->${String(cluster.gates.length - cluster.savedSlots)} `
      + `(reclaim=${String(cluster.savedSlots)}) | currentMs=${String(msSum).padStart(7)}ms | ${cluster.gates.join(', ')}`,
    )
  }
  console.log(`Cluster totals: currentSlots=${String(timings.length)}, reclaimableSlots=${String(totalSavedSlots)} (leaves ${String(timings.length - totalSavedSlots)}/72 slots used), combinedClusterMs=${totalClusterMs.toFixed(1)}ms`)
}

function extractSurfaceOnlyModules(filename: string, text: string): { modules: string[]; matchedExplicitPath: boolean } {
  const pathRe = /\b((?:packages\/company-pack\/src|checks|probes|tools)\/[A-Za-z0-9_./-]+\.(?:tsx?|mjs|cjs|js))\b/g
  const lines = text.split('\n')
  const surfaceLines: string[] = []
  let inChangeField = false

  for (const line of lines) {
    if (/^(?:-\s*(?:\*\*)?改动面(?:\*\*)?[：:]|>\s*改动面[：:]|改动面[：:])/.test(line)) {
      surfaceLines.push(line)
      inChangeField = true
      continue
    }
    if (inChangeField && /^\s{2,}\S/.test(line) && !/^\s*-\s*(?:红|绿|提交|\*\*不改面\*\*)[：:]/.test(line)) {
      surfaceLines.push(line)
      continue
    }
    inChangeField = false
  }

  const hay = surfaceLines.join('\n')
  const found = new Set<string>()
  let m: RegExpExecArray | null
  while ((m = pathRe.exec(hay)) !== null) {
    if (m[1] !== undefined) found.add(m[1])
  }
  const matchedExplicitPath = found.size > 0
  if (!matchedExplicitPath) {
    const slug = filename.replace(/^BUG-\d+-/i, '').replace(/\.md$/i, '')
    const parts = slug.split('-').filter(Boolean)
    if (parts.length >= 2) found.add(`theme:${parts.slice(0, 2).join('-')}`)
    else if (parts.length === 1 && parts[0] !== undefined) found.add(`theme:${parts[0]}`)
  }
  return { modules: [...found].sort(), matchedExplicitPath }
}

function compareEscapeLedgerExtraction(): void {
  const dir = resolve(ROOT, '_backlog/_archive/fixed_bugs')
  const files = readdirSync(dir).filter(f => f.endsWith('.md')).sort()
  const rawCounts = new Map<string, number>()
  const fixedCounts = new Map<string, number>()
  let parsedFixed = 0
  let explicitSurfacePathCards = 0

  for (const file of files) {
    const text = readFileSync(join(dir, file), 'utf8')
    const fm = parseFrontmatter(text)
    if (fm.data?.status !== '已修') continue
    parsedFixed += 1
    for (const mod of extractBugModules(file, text)) {
      rawCounts.set(mod, (rawCounts.get(mod) ?? 0) + 1)
    }
    const { modules, matchedExplicitPath } = extractSurfaceOnlyModules(file, text)
    if (matchedExplicitPath) explicitSurfacePathCards += 1
    for (const mod of modules) {
      fixedCounts.set(mod, (fixedCounts.get(mod) ?? 0) + 1)
    }
  }

  const allModules = new Set([...rawCounts.keys(), ...fixedCounts.keys()])
  const topRaw = [...allModules]
    .filter(m => rawCounts.has(m))
    .sort((a, b) => (rawCounts.get(b) ?? 0) - (rawCounts.get(a) ?? 0))
    .slice(0, 14)
  const topSurface = [...fixedCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10)

  console.log(`\n=== EXP-7B: extractBugModules (Full-Text vs 改动面-Only) on ${String(parsedFixed)} L0 Fixed Bugs (explicitPathCards=${String(explicitSurfacePathCards)}) ===`)
  console.log('Top raw (noisy full-text) vs 改动面-only:')
  for (const mod of topRaw) {
    const rawCount = rawCounts.get(mod) ?? 0
    const cleanCount = fixedCounts.get(mod) ?? 0
    console.log(
      `  ${mod.padEnd(62)} | raw=${String(rawCount).padStart(2)} | surfaceOnly=${String(cleanCount).padStart(2)} | delta=${String(cleanCount - rawCount)}`,
    )
  }
  console.log('Top 改动面-only modules:')
  for (const [mod, count] of topSurface) {
    console.log(`  ${mod.padEnd(62)} | surfaceOnly=${String(count).padStart(2)} | raw=${String(rawCounts.get(mod) ?? 0).padStart(2)}`)
  }
}

await timeAllGates()
compareEscapeLedgerExtraction()
