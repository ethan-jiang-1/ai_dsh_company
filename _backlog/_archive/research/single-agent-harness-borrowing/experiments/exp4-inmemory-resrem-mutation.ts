import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../../..')
const CONFIG = '_backlog/research/single-agent-harness-borrowing/experiments/vitest.exp4-mut.config.ts'

interface MutantCase {
  readonly id: string
  readonly description: string
  readonly targetSpecs: readonly string[]
}

const CASES: readonly MutantCase[] = [
  {
    id: 'BASELINE',
    description: 'Unmutated baseline across all targeted specs',
    targetSpecs: [
      'tests/host/delegation/compliance-guards.spec.ts',
      'tests/host/contract/authority-write-pipeline.spec.ts',
      'tests/host/fs/workspace-fence.spec.ts',
      'tests/host/commands/prd-gate.spec.ts',
      'tests/host/delegation/subagent-retry.spec.ts',
      'tests/client/cultivation/cultivation-data.spec.ts',
      'tests/client/ux/register-s1-ux.spec.ts',
    ],
  },
  {
    id: 'M1',
    description: 'tool-diet.ts: skip tools.restrict({ deny }) (RES-REM)',
    targetSpecs: ['tests/host/delegation/compliance-guards.spec.ts'],
  },
  {
    id: 'M2',
    description: 'workspace-fence.ts: disable verdict.kind === deny enforcement',
    targetSpecs: ['tests/host/fs/workspace-fence.spec.ts'],
  },
  {
    id: 'M3',
    description: 'prd-gate.ts: restore BUG-702 skip when reqDocs.length === 0',
    targetSpecs: ['tests/host/commands/prd-gate.spec.ts'],
  },
  {
    id: 'M4',
    description: 'compliance-guards.ts: restore BUG-700 drop subagent_research from GENERIC_SPAWN_TOOLS',
    targetSpecs: ['tests/host/delegation/compliance-guards.spec.ts'],
  },
  {
    id: 'M5',
    description: 'compliance-guards.ts: restore BUG-688 single-key path shadowing file_path',
    targetSpecs: [
      'tests/host/delegation/compliance-guards.spec.ts',
      'tests/host/contract/authority-write-pipeline.spec.ts',
    ],
  },
  {
    id: 'M6',
    description: 'retry-policy.ts: ignore !idempotent guard on subagent retry (RES-REM)',
    targetSpecs: ['tests/host/delegation/subagent-retry.spec.ts'],
  },
  {
    id: 'M7',
    description: 'cultivation-data.ts: restore BUG-711 drop records-archive/ client merge',
    targetSpecs: ['tests/client/cultivation/cultivation-data.spec.ts'],
  },
  {
    id: 'M8',
    description: 'prd-gate.ts: restore BUG-714 drop redactHostPaths in denyShape',
    targetSpecs: ['tests/host/commands/prd-gate.spec.ts'],
  },
  {
    id: 'M9',
    description: 'register-s1-ux.ts: restore BUG-691 vs register-s1-ux.spec.ts only',
    targetSpecs: ['tests/client/ux/register-s1-ux.spec.ts'],
  },
  {
    id: 'M9b',
    description: 'register-s1-ux.ts: restore BUG-691 vs inline-coaching-overlay.spec.ts + register-s1-ux.spec.ts',
    targetSpecs: [
      'tests/client/ux/register-s1-ux.spec.ts',
      'tests/client/ux/inline-coaching-overlay.spec.ts',
    ],
  },
]

function runCase(c: MutantCase): {
  readonly id: string
  readonly status: 'PASS' | 'KILLED' | 'SURVIVED' | 'ERROR'
  readonly applied: boolean
  readonly ms: number
  readonly failedTestCount: number
} {
  const t0 = performance.now()
  const env = { ...process.env }
  if (c.id === 'BASELINE') delete env.EXP4_MUTANT_ID
  else env.EXP4_MUTANT_ID = c.id

  const res = spawnSync(
    'pnpm',
    ['exec', 'vitest', 'run', '--reporter=dot', '--config', CONFIG, ...c.targetSpecs],
    { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  )
  const ms = Math.round(performance.now() - t0)
  const combined = `${res.stdout ?? ''}\n${res.stderr ?? ''}`
  const applied = c.id === 'BASELINE' || combined.includes(`[EXP4-MUTANT-APPLIED:${c.id}]`)
  const targetNotFound = combined.includes(`[EXP4-MUTANT-TARGET-NOT-FOUND:${c.id}]`)
  const failMatch = /(\d+)\s+failed/.exec(combined)
  const failedTestCount = failMatch?.[1] === undefined ? 0 : Number(failMatch[1])

  if (c.id === 'BASELINE') {
    return { id: c.id, status: res.status === 0 ? 'PASS' : 'ERROR', applied: true, ms, failedTestCount }
  }
  if (!applied || targetNotFound) {
    console.error(combined.slice(-800))
    return { id: c.id, status: 'ERROR', applied: false, ms, failedTestCount }
  }
  return {
    id: c.id,
    status: res.status !== 0 ? 'KILLED' : 'SURVIVED',
    applied: true,
    ms,
    failedTestCount,
  }
}

console.log('=== EXP-4: Zero-Disk-Write In-Memory RES-REM Mutation Experiment ===')
const results = CASES.map((c) => {
  const r = runCase(c)
  console.log(
    `${r.id.padEnd(8)} | ${r.status.padEnd(8)} | applied=${String(r.applied).padEnd(5)} | `
    + `failedTests=${String(r.failedTestCount).padEnd(3)} | ${String(r.ms)}ms | ${c.description}`,
  )
  return r
})
const mutantsOnly = results.filter(r => r.id !== 'BASELINE')
const killed = mutantsOnly.filter(r => r.status === 'KILLED').length
const totalMs = results.reduce((acc, r) => acc + r.ms, 0)
console.log(`Summary: baseline=${results[0]?.status ?? 'ERROR'}, killed=${String(killed)}/${String(mutantsOnly.length)}, totalMs=${String(totalMs)}ms`)
