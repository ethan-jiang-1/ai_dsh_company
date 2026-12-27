// 负例留证 2026-12-13：Issue 1 —— 若 CI cache `path:` 恢复 `**`（会触发 @actions/glob ENAMETOOLONG 静默 0% 命中）或 key 退回无 lockfile/node24 版本，本测试直接标红。
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import {
  collectVendorBuildArtifactTargets,
  findUncoveredVendorCacheTargets,
} from '../../../tools/lib/release/vendor-artifacts.ts'

const requireFromVendor = createRequire(join(ROOT, 'vendor/dsh/package.json'))
const yaml = requireFromVendor('js-yaml') as { load: (text: string) => unknown }

interface WorkflowStep {
  readonly id?: string
  readonly name?: string
  readonly uses?: string
  readonly with?: {
    readonly key?: string
    readonly path?: string
    readonly 'restore-keys'?: string
    readonly 'if-no-files-found'?: string
    readonly 'retention-days'?: number
  }
  readonly if?: string
  readonly run?: string
}

interface WorkflowDoc {
  readonly jobs?: Record<string, { readonly 'runs-on'?: string; readonly steps?: readonly WorkflowStep[] }>
}

function loadWorkflow(file: string): WorkflowDoc {
  return yaml.load(readFileSync(join(ROOT, '.github/workflows', file), 'utf8')) as WorkflowDoc
}

function collectCacheSteps(doc: WorkflowDoc): Array<{ job: string; step: WorkflowStep }> {
  const out: Array<{ job: string; step: WorkflowStep }> = []
  for (const [job, def] of Object.entries(doc.jobs ?? {})) {
    for (const step of def.steps ?? []) {
      if (typeof step.uses === 'string' && step.uses.startsWith('actions/cache@')) {
        out.push({ job, step })
      }
    }
  }
  return out
}

describe('CI vendor cache 卫生与双源 docs-only 契约（Issue 1）', () => {
  it('所有 workflow 的 actions/cache path 禁止含 `**` 递归 glob（防 ENAMETOOLONG 静默零命中）', () => {
    for (const file of ['ci.yml', 'fresh-clone.yml', 'drift-eval.yml']) {
      const caches = collectCacheSteps(loadWorkflow(file))
      expect(caches.length, `${file} 至少应有一个 cache step`).toBeGreaterThan(0)
      for (const { job, step } of caches) {
        const key = step.with?.key ?? ''
        const pathText = step.with?.path ?? ''
        expect(pathText, `${file}:${job}:${step.id ?? ''} 含 "**" 会触发 ENAMETOOLONG`).not.toContain('**')
        expect(pathText, `${file}:${job}:${step.id ?? ''} path 不应为空`).toContain('vendor/dsh/packages/*/*/lib')
        expect(key, `${file}:${job} key 须用 v3 与 node24/vendor-pin/setup/lockfile`).toContain('-v3-')
        expect(key).toContain('node24')
        expect(key).toContain('steps.vendor-pin.outputs.sha')
        expect(key).toContain("hashFiles('tools/dev/setup.ts', 'vendor/dsh/pnpm-lock.yaml')")
        expect(step.with?.['restore-keys'], `${file}:${job} 不应使用模糊 restore-keys`).toBeUndefined()
      }
    }
  })

  it('fresh-clone.yml setup-linux 保持无缓存纯冷基准；install-channel 用 vendor-types-v3', () => {
    const fresh = loadWorkflow('fresh-clone.yml')
    const setupLinuxSteps = fresh.jobs?.['setup-linux']?.steps ?? []
    expect(setupLinuxSteps.some(s => s.uses?.startsWith('actions/cache@'))).toBe(false)

    const channelCaches = (fresh.jobs?.['install-channel']?.steps ?? []).filter(s => s.uses?.startsWith('actions/cache@'))
    expect(channelCaches).toHaveLength(1)
    expect(channelCaches[0]?.with?.key).toContain('vendor-types-v3-')
  })

  it('ci.yml 与 drift-eval.yml 复用 vendor-full-v3 + setup --check 非静默预检回退', () => {
    for (const file of ['ci.yml', 'drift-eval.yml']) {
      const text = readFileSync(join(ROOT, '.github/workflows', file), 'utf8')
      expect(text, `${file} 缺 vendor-full-v3`).toContain('vendor-full-v3-')
      expect(text, `${file} 缺 cache precheck setup.ts --check`).toContain('tools/dev/setup.ts --check')
      expect(text, `${file} 回退缺 ::warning:: 告警`).toContain('::warning::')
      expect(text, `${file} 回退缺 GITHUB_STEP_SUMMARY`).toContain('GITHUB_STEP_SUMMARY')
    }
    const freshText = readFileSync(join(ROOT, '.github/workflows/fresh-clone.yml'), 'utf8')
    expect(freshText).toContain('::warning::')
    expect(freshText).toContain('GITHUB_STEP_SUMMARY')
  })

  it('workflow cache 定深路径闭环覆盖 linux-x64 与 darwin-arm64 构建目标（负控：删二级 IM 目录即红）', () => {
    const linuxTargets = collectVendorBuildArtifactTargets(join(ROOT, 'vendor/dsh'), {
      platform: 'linux',
      arch: 'x64',
    })
    const darwinTargets = collectVendorBuildArtifactTargets(join(ROOT, 'vendor/dsh'), {
      platform: 'darwin',
      arch: 'arm64',
    })
    expect(linuxTargets.length, 'vendor/dsh linux-x64 构建目标集合不应为空（防空集假绿）').toBeGreaterThan(1000)
    expect(darwinTargets.length, 'vendor/dsh darwin-arm64 构建目标集合不应为空（防空集假绿）').toBeGreaterThan(1000)

    for (const file of ['ci.yml', 'drift-eval.yml']) {
      const caches = collectCacheSteps(loadWorkflow(file))
      const fullCache = caches.find(entry => entry.step.with?.key?.includes('vendor-full-v3-'))
      expect(fullCache, `${file} 缺 vendor-full-v3 cache`).toBeDefined()
      const lines = (fullCache?.step.with?.path ?? '').split('\n').map(line => line.trim()).filter(Boolean)
      expect(lines, `${file} 缺 native/bin 定深路径`).toContain('vendor/dsh/packages/*/*/native/bin')
      expect(findUncoveredVendorCacheTargets(linuxTargets, lines), `${file} linux-x64 缓存路径漏网`).toEqual([])
      expect(findUncoveredVendorCacheTargets(darwinTargets, lines), `${file} darwin-arm64 缓存路径漏网`).toEqual([])

      // 负控：去掉二级 IM 路径后必须立即检出缺失（如 vendor/im/core/lib/index.js）
      const brokenLines = lines.filter(line => line !== 'vendor/dsh/vendor/*/*/lib')
      expect(findUncoveredVendorCacheTargets(linuxTargets, brokenLines)).toContain('vendor/im/core/lib/index.js')
    }

    const dtsTargets = linuxTargets.filter(target => target.endsWith('.d.ts'))
    expect(dtsTargets.length, '应存在 .d.ts 声明目标').toBeGreaterThan(200)
    const freshCaches = collectCacheSteps(loadWorkflow('fresh-clone.yml'))
    const typesCache = freshCaches.find(entry => entry.step.with?.key?.includes('vendor-types-v3-'))
    expect(typesCache, 'fresh-clone.yml 缺 vendor-types-v3 cache').toBeDefined()
    const typeLines = (typesCache?.step.with?.path ?? '').split('\n').map(line => line.trim()).filter(Boolean)
    expect(findUncoveredVendorCacheTargets(dtsTargets, typeLines), 'vendor-types-v3 缓存漏网 .d.ts').toEqual([])
  })

  it('全部 5 条 workflow 均运行在 Linux runner（禁回退 macos-*，本地开发留 macOS）', () => {
    for (const file of ['ci.yml', 'fresh-clone.yml', 'drift-eval.yml', 'docker-smoke.yml', 'sim-deploy.yml']) {
      const doc = loadWorkflow(file)
      const jobs = Object.entries(doc.jobs ?? {})
      expect(jobs.length, `${file} 至少应有一个 job`).toBeGreaterThan(0)
      for (const [jobName, def] of jobs) {
        const runsOn = def['runs-on'] ?? ''
        expect(runsOn, `${file}:${jobName} 不得使用 macOS runner`).not.toMatch(/^macos/iu)
      }
    }
  })

  it('全部 4 条 workflow 均配 if: failure() 的 upload-artifact@v7 现场留档', () => {
    for (const file of ['ci.yml', 'fresh-clone.yml', 'drift-eval.yml', 'docker-smoke.yml']) {
      const doc = loadWorkflow(file)
      const jobs = Object.entries(doc.jobs ?? {})
      expect(jobs.length, `${file} 至少应有一个 job`).toBeGreaterThan(0)
      for (const [jobName, def] of jobs) {
        if (file === 'fresh-clone.yml' && jobName === 'install-verify') continue
        const upload = (def.steps ?? []).find(
          step => typeof step.uses === 'string' && step.uses.startsWith('actions/upload-artifact@v7'),
        )
        expect(upload, `${file}:${jobName} 缺 actions/upload-artifact@v7 失败现场上传`).toBeDefined()
        expect(upload?.if, `${file}:${jobName} 必须为 if: failure()`).toBe('failure()')
        expect(upload?.with?.['if-no-files-found']).toBe('ignore')
        expect(upload?.with?.['retention-days']).toBe(7)
      }
    }
  })

  it('所有 workflow 均使用原生 Node.js 24 主版本 Action（禁回退至 node20 旧主版本）', () => {
    const minNode24Major: Readonly<Record<string, number>> = {
      'actions/checkout': 5,
      'actions/setup-node': 5,
      'actions/cache': 5,
      'actions/upload-artifact': 6,
      'docker/setup-buildx-action': 4,
      'docker/login-action': 4,
      'docker/build-push-action': 7,
    }
    const files = ['ci.yml', 'fresh-clone.yml', 'drift-eval.yml', 'docker-smoke.yml', 'sim-deploy.yml']
    let checkedCount = 0
    for (const file of files) {
      const doc = loadWorkflow(file)
      for (const [jobName, def] of Object.entries(doc.jobs ?? {})) {
        for (const step of def.steps ?? []) {
          if (typeof step.uses !== 'string') continue
          const match = /^([^@]+)@v(\d+)(?:\.\d+)*$/u.exec(step.uses)
          if (!match) continue
          const actionName = match[1] ?? ''
          const major = Number(match[2])
          const minMajor = minNode24Major[actionName]
          if (minMajor === undefined) continue
          checkedCount += 1
          expect(major, `${file}:${jobName} uses ${step.uses} (require >= v${String(minMajor)} for native node24)`).toBeGreaterThanOrEqual(minMajor)
        }
      }
    }
    expect(checkedCount).toBe(30)
  })

  it('ci.yml 使用 CI_DOCS_ONLY_PATTERNS 且 Fast docs-only lane 跑 budget 门禁', () => {
    const ciText = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8')
    expect(ciText).toContain('CI_DOCS_ONLY_PATTERNS')
    expect(ciText).toContain('tests/repo/budget/bug-coverage.spec.ts')
    expect(ciText).toContain('tests/repo/budget/test-census.spec.ts')

    const releaseText = readFileSync(join(ROOT, 'tools/release/release.ts'), 'utf8')
    expect(releaseText).not.toContain('CI_DOCS_ONLY_PATTERNS')
  })

  it('ci.yml 的按面 run_mount 车道覆盖第四底线：_dist tarball 装入干净 profile', () => {
    const ciText = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8')
    expect(ciText).toContain('pnpm exec tsx tools/release/export-dist.ts')
    expect(ciText).toContain('pnpm exec tsx checks/lanes/company-entry.entry.ts')
    const exportAt = ciText.indexOf('pnpm exec tsx tools/release/export-dist.ts')
    const checkoutAt = ciText.indexOf('git checkout -- _dist/安装手册.md')
    const entryAt = ciText.indexOf('pnpm exec tsx checks/lanes/company-entry.entry.ts')
    expect(exportAt).toBeGreaterThan(0)
    expect(checkoutAt).toBeGreaterThan(exportAt)
    expect(entryAt).toBeGreaterThan(checkoutAt)
    const step = ciText.slice(ciText.indexOf('      - name: Export tarball and verify a clean-profile install'))
    expect(step).toContain("if: steps.surface.outputs.docs_only != 'true' && steps.surface.outputs.run_mount == 'true'")
    expect(step).toContain('run: |')
    expect(step).toContain('set -o pipefail')
    expect(step).toContain('source tools/dev/env.sh')
  })

  it('drift-eval.yml 保持 opt-in 休眠并通过 env 透传 --baseline 参数', () => {
    const driftText = readFileSync(join(ROOT, '.github/workflows/drift-eval.yml'), 'utf8')
    expect(driftText).toContain("vars.COMPANY_DRIFT_EVAL_ENABLED == 'true'")
    expect(driftText).toContain('baseline:')
    expect(driftText).toContain('DRIFT_BASELINE:')
    expect(driftText).toContain('--baseline "$DRIFT_BASELINE"')
    expect(driftText).not.toContain('--repeat "${{ inputs.repeat')
    expect(driftText).not.toContain('--baseline "${{ inputs.baseline')
  })

  it('所有运行 Node/pnpm 的 CI job 在首个 corepack/setup-node/pnpm 前注入 NODE_COMPILE_CACHE（纯 shell job 除外）', () => {
    const workflowFiles = ['ci.yml', 'fresh-clone.yml', 'drift-eval.yml', 'docker-smoke.yml', 'sim-deploy.yml']
    const isRedirectStep = (step: WorkflowStep): boolean =>
      typeof step.run === 'string'
      && step.run.includes('NODE_COMPILE_CACHE=${{ runner.temp }}/node-compile-cache')
      && step.run.includes('"$GITHUB_ENV"')
    const isNodeStep = (step: WorkflowStep): boolean =>
      !isRedirectStep(step)
      && (
        (typeof step.uses === 'string' && step.uses.startsWith('actions/setup-node@'))
        || (typeof step.run === 'string' && /\b(?:corepack|pnpm|node)\b/.test(step.run))
      )

    const nodeJobs: string[] = []
    for (const file of workflowFiles) {
      const doc = loadWorkflow(file)
      for (const [jobName, def] of Object.entries(doc.jobs ?? {})) {
        const steps = def.steps ?? []
        const key = `${file}:${jobName}`
        const firstNodeIdx = steps.findIndex(isNodeStep)
        const redirectIdx = steps.findIndex(isRedirectStep)

        if (key === 'sim-deploy.yml:plan') {
          expect(firstNodeIdx, `${key} 应保持纯 shell job（不跑 Node/pnpm）`).toBe(-1)
          expect(redirectIdx, `${key} 纯 shell job 不应注入 NODE_COMPILE_CACHE`).toBe(-1)
          continue
        }

        if (firstNodeIdx > -1) {
          nodeJobs.push(key)
          expect(redirectIdx, `${key} 必须在 GITHUB_ENV 注入 NODE_COMPILE_CACHE=\${{ runner.temp }}/node-compile-cache`).toBeGreaterThan(-1)
          expect(redirectIdx, `${key} 必须在首个 corepack/setup-node/pnpm 步骤之前注入 NODE_COMPILE_CACHE`).toBeLessThan(firstNodeIdx)
        }
      }

      for (const { job, step } of collectCacheSteps(doc)) {
        const pathText = step.with?.path ?? ''
        expect(pathText, `${file}:${job} 不得用 actions/cache 持久化 node-compile-cache`).not.toContain('node-compile-cache')
        expect(pathText, `${file}:${job} 不得用 actions/cache 持久化 runner.temp`).not.toContain('runner.temp')
      }
    }

    expect(nodeJobs.sort()).toEqual([
      'ci.yml:ci-linux',
      'docker-smoke.yml:docker-smoke',
      'drift-eval.yml:drift-eval',
      'drift-eval.yml:verifier-calibration',
      'fresh-clone.yml:install-channel',
      'fresh-clone.yml:install-verify',
      'fresh-clone.yml:setup-linux',
      'sim-deploy.yml:sim-deploy',
    ])
  })
})

describe('CI judge and golden execution contracts (R8-F3)', () => {
  // 负例留证 2026-12-24：ci.yml 用 `flake-audit ... || true` 吞掉判词、ci/fresh-clone 不跑 `--expected` → BUG-1179 / BUG-1138 修复前红，修复后绿。
  it('BUG-1179：ci.yml 的 flake-audit 不得带 || true 且非零退出必须阻断步骤', () => {
    const ci = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8')
    const lines = ci.split('\n')
    const flakeLines = lines.filter(line => line.includes('flake-audit.ts'))
    expect(flakeLines.length).toBeGreaterThanOrEqual(2)
    for (const line of flakeLines) {
      expect(line, `flake-audit 不得用 || true 吞判词：${line}`).not.toContain('|| true')
      expect(line).toContain('flake_status=$?')
    }
    expect(ci).toMatch(/if\s+\[?\s*"\$flake_status"\s+-ne\s+0\s*\]?\s*;/)
  })

  it('BUG-1138：CI 与 fresh-clone 必须分别跑隔离 --expected 金样与 --audit-layout --slash-check，且不得混用互斥参数', () => {
    for (const rel of ['.github/workflows/ci.yml', '.github/workflows/fresh-clone.yml']) {
      const text = readFileSync(join(ROOT, rel), 'utf8')
      const segments = text
        .split(/&&|\r?\n/u)
        .map(seg => seg.trim())
        .filter(seg => seg.includes('ui-scene.entry.ts --isolated'))
      const goldenRuns = segments.filter(seg =>
        seg.includes('--expected')
        && !seg.includes('--audit-layout')
        && !seg.includes('--slash-check')
        && !seg.includes('--evidence-shots')
        && !seg.includes('--seeded')
        && !seg.includes('--lang en'))
      const layoutRuns = segments.filter(seg =>
        seg.includes('--audit-layout')
        && seg.includes('--slash-check')
        && !seg.includes('--expected')
        && !seg.includes('--refresh-expected'))
      const conflictingRuns = segments.filter(seg =>
        (seg.includes('--expected') || seg.includes('--refresh-expected'))
        && (seg.includes('--audit-layout') || seg.includes('--slash-check') || seg.includes('--evidence-shots') || seg.includes('--seeded')))
      expect(goldenRuns.length, `${rel} 应独立运行 ui-scene.entry.ts --isolated --expected`).toBeGreaterThanOrEqual(1)
      expect(layoutRuns.length, `${rel} 应独立运行 ui-scene.entry.ts --isolated --audit-layout --slash-check`).toBeGreaterThanOrEqual(1)
      expect(conflictingRuns, `${rel} 不得混用金样与预灌/审计参数：${conflictingRuns.join(' | ')}`).toEqual([])
    }
  })
})
