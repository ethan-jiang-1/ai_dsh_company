import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  DEFAULT_DEPLOY_SIM_TARGET,
  SIM_TARGETS,
  SIM_TOPICS,
  findSimTarget,
  formatSimCatalogText,
  isSimTargetId,
  parseSimReadmeMatrixRows,
  parseSimTarget,
  resolveDeploySimTargetExecution,
} from '../../tools/lib/sim/registry.ts'

describe('sim registry (single source for topics & targets)', () => {
  it('defines unique, non-empty topic and target catalogs including default target', () => {
    expect(SIM_TOPICS).toHaveLength(6)
    expect(SIM_TARGETS).toHaveLength(6)
    expect(new Set(SIM_TOPICS.map(t => t.id)).size).toBe(SIM_TOPICS.length)
    expect(new Set(SIM_TARGETS.map(t => t.id)).size).toBe(SIM_TARGETS.length)
    expect(SIM_TARGETS.some(t => t.id === DEFAULT_DEPLOY_SIM_TARGET)).toBe(true)
    for (const topic of SIM_TOPICS) {
      expect(topic.entry.trim()).not.toBe('')
      expect(topic.summary.trim()).not.toBe('')
      expect(topic.unblockCondition.trim()).not.toBe('')
      expect(topic.docRef.trim()).not.toBe('')
    }
    for (const target of SIM_TARGETS) {
      expect(target.runner.trim()).not.toBe('')
      expect(target.summary.trim()).not.toBe('')
      expect(target.unblockCondition.trim()).not.toBe('')
      expect(target.docRef.trim()).not.toBe('')
    }
  })

  it('validates target IDs and fails fast on unknown targets', () => {
    expect(isSimTargetId('local-docker')).toBe(true)
    expect(isSimTargetId('github-actions')).toBe(true)
    expect(isSimTargetId('k8s')).toBe(true)
    expect(isSimTargetId('unknown')).toBe(false)
    expect(parseSimTarget('  cloud-ssh  ')).toBe('cloud-ssh')
    expect(() => parseSimTarget('bogus')).toThrow(/unknown --target.*local-docker.*k8s/u)
    expect(findSimTarget('local-vm').status).toBe('unsupported')
  })

  it('resolves runnable vs placeholder targets cleanly and fails closed outside GitHub Actions', () => {
    expect(resolveDeploySimTargetExecution('local-docker')).toEqual({
      runnable: true,
      target: 'local-docker',
    })
    expect(resolveDeploySimTargetExecution('github-actions', { GITHUB_ACTIONS: 'true' })).toEqual({
      runnable: true,
      target: 'github-actions',
    })
    const localGha = resolveDeploySimTargetExecution('github-actions', {})
    expect(localGha.runnable).toBe(false)
    if (!localGha.runnable) {
      expect(localGha.status).toBe('supported')
      expect(localGha.reason).toContain('gh workflow run sim-deploy.yml')
      expect(localGha.reason).toContain('--target local-docker')
    }
    for (const placeholder of ['local-vm', 'cloud-ssh', 'codespace', 'k8s'] as const) {
      const spec = findSimTarget(placeholder)
      const resolved = resolveDeploySimTargetExecution(placeholder, { GITHUB_ACTIONS: 'true' })
      expect(resolved.runnable, placeholder).toBe(false)
      if (!resolved.runnable) {
        expect(resolved.status).toBe(spec.status)
        expect(resolved.reason).toContain(spec.unblockCondition)
        expect(resolved.reason).toContain(spec.docRef)
      }
    }
  })

  it('formats full catalog text containing every topic, target, and status', () => {
    const out = formatSimCatalogText()
    for (const topic of SIM_TOPICS) {
      expect(out).toContain(topic.id)
      expect(out).toContain(topic.status)
    }
    for (const target of SIM_TARGETS) {
      expect(out).toContain(target.id)
      expect(out).toContain(target.status)
    }
  })

  it('throws clear errors when README matrix heading or table rows are missing or malformed', () => {
    expect(() => parseSimReadmeMatrixRows('# Empty\n', '模拟主题（测什么）')).toThrow(/missing ###/u)
    expect(() => parseSimReadmeMatrixRows('### T\n\nNo table here.\n', 'T')).toThrow(/missing GFM table rows/u)
    expect(() => parseSimReadmeMatrixRows('### T\n\n| A | B |\n|---|---|\n| plain | `ok` |\n', 'T')).toThrow(/invalid matrix row/u)
  })
})

describe('tools/sim/README.md doc-as-test matrix lock', () => {
  it('matches SIM_TOPICS and SIM_TARGETS ids and statuses bidirectionally', () => {
    const readme = readFileSync(join(ROOT, 'tools/sim/README.md'), 'utf8')
    expect(parseSimReadmeMatrixRows(readme, '模拟主题（测什么）')).toEqual(
      SIM_TOPICS.map(topic => ({ id: topic.id, status: topic.status })),
    )
    expect(parseSimReadmeMatrixRows(readme, '运行载体（跑在哪）')).toEqual(
      SIM_TARGETS.map(target => ({ id: target.id, status: target.status })),
    )
  })
})

describe('.github/workflows/sim-deploy.yml L2 contract and security invariants', () => {
  interface SimWorkflowStep {
    readonly name?: string
    readonly if?: string
    readonly uses?: string
    readonly env?: Record<string, string>
    readonly with?: Record<string, unknown>
    readonly run?: string
  }
  interface SimWorkflowJob {
    readonly if?: string
    readonly needs?: string | readonly string[]
    readonly 'runs-on'?: string
    readonly 'timeout-minutes'?: number
    readonly outputs?: Record<string, string>
    readonly permissions?: { readonly contents?: string; readonly packages?: string }
    readonly strategy?: {
      readonly matrix?: string | {
        readonly include?: readonly {
          readonly arch?: string
          readonly platform?: string
          readonly runner?: string
        }[]
      }
    }
    readonly steps?: readonly SimWorkflowStep[]
  }
  interface SimWorkflow {
    readonly on?: {
      readonly workflow_dispatch?: Record<string, unknown>
      readonly schedule?: readonly { readonly cron?: string }[]
      readonly push?: { readonly paths?: readonly string[] }
      readonly pull_request?: { readonly paths?: readonly string[] }
      readonly pull_request_target?: unknown
    }
    readonly permissions?: { readonly contents?: string }
    readonly concurrency?: { readonly group?: string; readonly 'cancel-in-progress'?: boolean }
    readonly jobs?: Record<string, SimWorkflowJob>
  }

  it('locks read-only top permissions, narrow paths, native ARM64, GHCR rolling cache, and sanitized cleanup', () => {
    const raw = readFileSync(join(ROOT, '.github/workflows/sim-deploy.yml'), 'utf8')
    const uncommented = raw
      .split('\n')
      .filter(line => !line.trimStart().startsWith('#'))
      .join('\n')
    const doc = parse(raw) as SimWorkflow

    expect(doc.permissions?.contents).toBe('read')
    expect(doc.on?.pull_request_target).toBeUndefined()
    expect(uncommented).not.toContain('pull_request_target')
    expect(doc.on?.workflow_dispatch).toBeDefined()
    expect(doc.on?.schedule).toBeUndefined()
    expect(doc.on?.pull_request).toBeUndefined()
    expect(doc.concurrency?.['cancel-in-progress']).toBe(true)

    const pushPaths = doc.on?.push?.paths ?? []
    expect(pushPaths.length).toBeGreaterThan(0)
    for (const required of [
      'tools/sim/deploy/**',
      'tools/deploy/**',
      'tools/lib/sim/**',
      'vendor/dsh',
      '.github/workflows/sim-deploy.yml',
    ]) {
      expect(pushPaths).toContain(required)
    }

    const jobs = Object.entries(doc.jobs ?? {})
    expect(jobs.length).toBeGreaterThan(0)
    for (const [jobId, jobCfg] of jobs) {
      expect(jobCfg.if ?? '', `matrix context forbidden in jobs.${jobId}.if`).not.toMatch(/\bmatrix\./u)
      for (const step of jobCfg.steps ?? []) {
        const runText = step.run ?? ''
        expect(runText, `unsafe inputs interpolation in ${jobId}/${step.name ?? ''}`).not.toContain('${{ inputs.')
        expect(runText, `unsafe matrix interpolation in ${jobId}/${step.name ?? ''}`).not.toContain('${{ matrix.')
        expect(runText, `unsafe head_commit interpolation in ${jobId}/${step.name ?? ''}`).not.toContain('${{ github.event.head_commit.')
      }
    }

    const planJob = doc.jobs?.plan
    expect(planJob?.['runs-on']).toBe('ubuntu-latest')
    expect(planJob?.['timeout-minutes']).toBeLessThanOrEqual(5)
    expect(planJob?.if).toContain("github.event_name == 'workflow_dispatch'")
    expect(planJob?.if).toContain('[sim-deploy]')
    expect(planJob?.if).toContain('[sim-arm64]')
    expect(planJob?.outputs?.matrix).toBe('${{ steps.select.outputs.matrix }}')
    const selectStep = (planJob?.steps ?? []).find(step => typeof step.run === 'string' && step.run.includes('matrix='))
    const matrixPayloads: unknown[] = []
    for (const match of (selectStep?.run ?? '').matchAll(/echo 'matrix=(\{[^\n']+\})'/gu)) {
      const parsed: unknown = JSON.parse(match[1] ?? '{}')
      matrixPayloads.push(parsed)
    }
    expect(matrixPayloads).toEqual([
      {
        include: [
          { arch: 'amd64', platform: 'linux/amd64', runner: 'ubuntu-latest' },
          { arch: 'arm64', platform: 'linux/arm64', runner: 'ubuntu-24.04-arm' },
        ],
      },
      {
        include: [
          { arch: 'amd64', platform: 'linux/amd64', runner: 'ubuntu-latest' },
        ],
      },
    ])

    const job = doc.jobs?.['sim-deploy']
    expect(job?.needs).toBe('plan')
    expect(job?.if).toBeUndefined()
    expect(job?.['timeout-minutes']).toBeLessThanOrEqual(60)
    expect(job?.permissions).toEqual({ contents: 'read', packages: 'write' })
    const matrixExpr = typeof job?.strategy?.matrix === 'string' ? job.strategy.matrix : ''
    expect(matrixExpr).toContain('fromJSON(needs.plan.outputs.matrix)')
    expect(uncommented).not.toContain('setup-qemu-action')
    expect(uncommented).not.toContain('type=gha')
    expect(uncommented).not.toContain('--live-llm')
    expect(uncommented).not.toMatch(/\bpnpm\s+(?:run\s+)?test\b/u)

    const steps = job?.steps ?? []
    const buildStep = steps.find(step => typeof step.uses === 'string' && step.uses.startsWith('docker/build-push-action@'))
    expect(buildStep?.with?.load).toBe(true)
    expect(buildStep?.with?.push).toBe(false)
    const cacheFrom = typeof buildStep?.with?.['cache-from'] === 'string' ? buildStep.with['cache-from'] : ''
    expect(cacheFrom).toContain('type=registry')
    const cacheTo = typeof buildStep?.with?.['cache-to'] === 'string' ? buildStep.with['cache-to'] : ''
    expect(cacheTo).toContain('type=registry')
    expect(cacheTo).toContain("github.event_name != 'pull_request'")

    const allRuns = steps.map(step => step.run ?? '').join('\n')
    expect(allRuns).toContain('--target github-actions')
    expect(allRuns).toContain('tools/sim/deploy/inspect.ts')
    expect(allRuns).toContain('GITHUB_STEP_SUMMARY')
    expect(allRuns).toContain('sed -E')
    expect(allRuns).toContain('token=<redacted>')
    expect(allRuns).toContain('sim_status=0')
    expect(allRuns).toContain('inspect_status=0')

    const cleanupStep = steps.find(step => step.if === 'always()')
    expect(cleanupStep?.run).toContain('--cleanup')
    expect(cleanupStep?.run).toContain('rm -f runtime/deploy/s4-local.env')

    const uploadStep = steps.find(step => typeof step.uses === 'string' && step.uses.startsWith('actions/upload-artifact@v7'))
    expect(uploadStep?.if).toBe('failure()')
    expect(uploadStep?.with?.['if-no-files-found']).toBe('ignore')
    expect(uploadStep?.with?.['retention-days']).toBe(7)
    expect(uploadStep?.with?.path).toBe('runtime/reports/sim-deploy')
  })
})
