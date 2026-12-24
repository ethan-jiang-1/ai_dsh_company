// 状态：常驻
// 何时跑：weekly lane；手动 `tsx checks/lanes/generative.e2e.ts`（默认跑热区 in-memory RES-REM 全集；临时跳过设 `MUTATION_FULL=0`）。
// 成本：keyless，1000 个 seeded 文档 × mdast 独立真值差分 + 4 消费者契约差分 + 多门禁分支级 mutation，约 20–30s（含默认热点变异）；不进 pre-push。
// 证明什么：markdown-shape 与四消费者的结构不变量在 1000 个随机组合文档上与 mdast 对齐，各核心门禁的拒绝分支无死规则；默认杀死全量热区历史回归变异体；
// 不证明业务语义、真进程或真浏览器。
import { spawnSync } from 'node:child_process'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HOTSPOT_MUTANTS, shouldRunHotspotMutants } from '../lib/hotspot-mutants.ts'
import { lowerProcessPriority } from '../../tools/lib/core/cpu-budget.ts'

lowerProcessPriority()

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const vitest = join(root, 'node_modules/vitest/vitest.mjs')

const cleanEnv = { ...process.env }
delete cleanEnv.HOTSPOT_MUTANT_ID

const propResult = spawnSync(
  process.execPath,
  [
    vitest,
    'run',
    'tests/lib/docs/markdown-shape.property.spec.ts',
    'tests/host/contract/structure-agreement.spec.ts',
    'tests/host/contract/host-world-matrix.spec.ts',
    '--reporter=dot',
  ],
  {
    cwd: root,
    env: { ...cleanEnv, MARKDOWN_SHAPE_CASES: '1000', MARKDOWN_BUNDLE_CASES: '90' },
    stdio: 'inherit',
  },
)
if (propResult.status !== 0) process.exit(propResult.status ?? 1)

const mutResult = spawnSync(
  process.execPath,
  [
    vitest,
    'run',
    '--config',
    'vitest.checks.config.ts',
    'tests/checks/gate-mutation.test.ts',
    'tests/checks/src-lib-mutation.test.ts',
    '--reporter=dot',
  ],
  {
    cwd: root,
    env: cleanEnv,
    stdio: 'inherit',
  },
)
if (mutResult.status !== 0) process.exit(mutResult.status ?? 1)

// BUG-1177：默认执行热点变异体（此前要求 MUTATION_FULL=1 而任何脚本/CI 都未设置，导致 9 个变异体永不运行）。
if (shouldRunHotspotMutants(process.env)) {
  const baselineSpecs = [...new Set(HOTSPOT_MUTANTS.flatMap(m => m.targetSpecs))]
  const baselineEnv = { ...process.env }
  delete baselineEnv.HOTSPOT_MUTANT_ID
  const baseRun = spawnSync(
    process.execPath,
    [vitest, 'run', '--reporter=dot', ...baselineSpecs],
    { cwd: root, env: baselineEnv, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 },
  )
  if (baseRun.status !== 0) {
    console.error(`FAIL MUTATION_FULL baseline:\n${baseRun.stdout}\n${baseRun.stderr}`)
    process.exit(baseRun.status ?? 1)
  }
  console.log(`hotspot-mutation BASELINE PASS (${String(baselineSpecs.length)} spec files)`)

  for (const mutant of HOTSPOT_MUTANTS) {
    const run = spawnSync(
      process.execPath,
      [vitest, 'run', '--reporter=dot', ...mutant.targetSpecs],
      {
        cwd: root,
        env: { ...process.env, HOTSPOT_MUTANT_ID: mutant.id },
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
      },
    )
    const combined = `${run.stdout}\n${run.stderr}`
    const applied = combined.includes(`[HOTSPOT-MUTANT-APPLIED:${mutant.id}]`)
    const notFound = combined.includes(`[HOTSPOT-MUTANT-TARGET-NOT-FOUND:${mutant.id}]`)
    if (!applied || notFound) {
      console.error(`ERROR ${mutant.id} (${mutant.description}) anchor not applied:\n${combined.slice(-800)}`)
      process.exit(1)
    }
    if (run.status === 0) {
      console.error(`SURVIVED ${mutant.id} (${mutant.description})`)
      process.exit(1)
    }
    console.log(`KILLED ${mutant.id}: ${mutant.description}`)
  }
  console.log(`hotspot-mutation: ALL KILLED (${String(HOTSPOT_MUTANTS.length)}/${String(HOTSPOT_MUTANTS.length)})`)
}
