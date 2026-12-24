// 负例留证 2026-12-13：Issue 1 —— 若 CI cache `path:` 恢复 `**`（会触发 @actions/glob ENAMETOOLONG 静默 0% 命中）或 key 退回无 lockfile/node24 版本，本测试直接标红。
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'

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
  }
  readonly run?: string
}

interface WorkflowDoc {
  readonly jobs?: Record<string, { readonly steps?: readonly WorkflowStep[] }>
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
        expect(key, `${file}:${job} key 须用 v2 与 node24/vendor-pin/setup/lockfile`).toContain('-v2-')
        expect(key).toContain('node24')
        expect(key).toContain('steps.vendor-pin.outputs.sha')
        expect(key).toContain("hashFiles('tools/dev/setup.ts', 'vendor/dsh/pnpm-lock.yaml')")
        expect(step.with?.['restore-keys'], `${file}:${job} 不应使用模糊 restore-keys`).toBeUndefined()
      }
    }
  })

  it('fresh-clone.yml setup-macos 保持无缓存纯冷基准；install-channel 用 vendor-types-v2', () => {
    const fresh = loadWorkflow('fresh-clone.yml')
    const setupMacosSteps = fresh.jobs?.['setup-macos']?.steps ?? []
    expect(setupMacosSteps.some(s => s.uses?.startsWith('actions/cache@'))).toBe(false)

    const channelCaches = (fresh.jobs?.['install-channel']?.steps ?? []).filter(s => s.uses?.startsWith('actions/cache@'))
    expect(channelCaches).toHaveLength(1)
    expect(channelCaches[0]?.with?.key).toContain('vendor-types-v2-')
  })

  it('ci.yml 与 drift-eval.yml 复用 vendor-full-v2 + setup --check 预检回退', () => {
    for (const file of ['ci.yml', 'drift-eval.yml']) {
      const text = readFileSync(join(ROOT, '.github/workflows', file), 'utf8')
      expect(text, `${file} 缺 vendor-full-v2`).toContain('vendor-full-v2-')
      expect(text, `${file} 缺 cache precheck setup.ts --check`).toContain('tools/dev/setup.ts --check')
    }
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
})
