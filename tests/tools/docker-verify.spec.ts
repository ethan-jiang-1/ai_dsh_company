import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  DEFAULT_CADDY_IMAGE,
  DEFAULT_DOCKER_IMAGE_TAG,
  DEFAULT_FULL_TIMEOUT_SEC,
  DEFAULT_QUICK_TIMEOUT_SEC,
  buildDockerSubprocessEnv,
  caddyValidateEnvPairs,
  classifyDockerImpact,
  dummyComposeEnvText,
  parseDockerVerifyArgs,
  parseWebTokenPath,
  CONTAINER_ARTIFACT_CHECK_SCRIPT,
} from '../../tools/lib/dev/docker-verify.ts'

describe('classifyDockerImpact', () => {
  it('returns none for host/client/docs changes that do not need Docker', () => {
    expect(classifyDockerImpact([
      'packages/company-pack/src/host/hub/hub-store.ts',
      'packages/company-pack/src/client/ux/company-hq.tsx',
      'docs/testing.md',
      'tests/tools/deploy-assets.spec.ts',
    ])).toEqual({
      tier: 'none',
      matched: [],
      recommendedCommand: undefined,
    })
  })

  it('returns quick for compose and Caddyfile changes', () => {
    const impact = classifyDockerImpact(['tools/deploy/cloud/Caddyfile', 'tools/deploy/compose.yaml'])
    expect(impact.tier).toBe('quick')
    expect(impact.matched).toEqual(['tools/deploy/cloud/Caddyfile', 'tools/deploy/compose.yaml'])
    expect(impact.recommendedCommand).toBe('pnpm exec tsx tools/deploy/verify-docker.ts --quick')
  })

  it('escalates to full when Dockerfile, .dockerignore, setup, lockfile, or vendor pin change', () => {
    for (const file of [
      'tools/deploy/Dockerfile',
      '.dockerignore',
      'tools/deploy/hub-entry.ts',
      'tools/deploy/node-launch.sh',
      'tools/deploy/verify-sandbox.ts',
      'tools/dev/hooks-install.mjs',
      'tools/dev/setup.ts',
      'tools/lib/core/client-bundle.ts',
      'tools/lib/core/pin.ts',
      'tools/lib/dev/docker-verify.ts',
      'tools/lib/dev/materialize-deploy-runtime.ts',
      'tools/lib/release/vendor-artifacts.ts',
      'packages/company-pack/package.json',
      'tsconfig.scripts.json',
      'pnpm-lock.yaml',
      'vendor/dsh',
    ]) {
      const impact = classifyDockerImpact([file, 'tools/deploy/cloud/Caddyfile'])
      expect(impact.tier, file).toBe('full')
      expect(impact.matched, file).toEqual([file])
      expect(impact.recommendedCommand, file).toBe('pnpm exec tsx tools/deploy/verify-docker.ts')
    }
  })
})

describe('parseDockerVerifyArgs', () => {
  it('uses safe defaults and parses quick/full/cache/timeout overrides', () => {
    expect(parseDockerVerifyArgs([])).toEqual({
      mode: 'full',
      noCache: false,
      keepImage: false,
      tag: DEFAULT_DOCKER_IMAGE_TAG,
      caddyImage: DEFAULT_CADDY_IMAGE,
      timeoutSec: DEFAULT_FULL_TIMEOUT_SEC,
      help: false,
    })
    expect(parseDockerVerifyArgs(['--quick'])).toMatchObject({
      mode: 'quick',
      timeoutSec: DEFAULT_QUICK_TIMEOUT_SEC,
      noCache: false,
    })
    expect(parseDockerVerifyArgs([
      '--full', '--no-cache', '--keep-image', '--tag', 'custom:1', '--caddy-image', 'caddy:2', '--timeout-sec', '120',
    ])).toEqual({
      mode: 'full',
      noCache: true,
      keepImage: true,
      tag: 'custom:1',
      caddyImage: 'caddy:2',
      timeoutSec: 120,
      help: false,
    })
    expect(parseDockerVerifyArgs(['--help']).help).toBe(true)
  })

  it('rejects conflicting flags, unknown args, empty values, and out-of-range timeouts', () => {
    expect(() => parseDockerVerifyArgs(['--quick', '--no-cache'])).toThrow(/cannot be combined/)
    expect(() => parseDockerVerifyArgs(['--quick', '--full'])).toThrow(/mutually exclusive/)
    expect(() => parseDockerVerifyArgs(['--bogus'])).toThrow(/unknown argument/)
    expect(() => parseDockerVerifyArgs(['--tag', '--quick'])).toThrow(/requires a non-empty value/)
    expect(() => parseDockerVerifyArgs(['--timeout-sec', '5'])).toThrow(/\[10, 1800\]/)
    expect(() => parseDockerVerifyArgs(['--timeout-sec', '9999'])).toThrow(/\[10, 1800\]/)
  })
})

describe('docker-verify helpers', () => {
  it('emits non-secret placeholder env covering hub, admin, all 6 seats, and Caddy domains', () => {
    const envText = dummyComposeEnvText()
    const keys = envText.trim().split('\n').map(line => line.split('=')[0])
    expect(keys).toContain('DSH_HUB_COMPANY_ID')
    expect(keys).toContain('DSH_HUB_ADMIN_TOKEN')
    for (const role of ['CEO', 'CFO', 'CMO', 'VP_ENG', 'VP_SALES', 'COO']) {
      expect(keys).toContain(`DSH_HUB_TOKEN_${role}`)
      expect(keys).toContain(`DSH_NODE_TOKEN_${role}`)
      expect(keys).toContain(`DSH_${role}_DOMAIN`)
    }
    expect(caddyValidateEnvPairs()).toHaveLength(7)
  })

  it('extracts web token path from node-entry startup logs and preserves undefined when absent', () => {
    expect(parseWebTokenPath('dsh web: http://127.0.0.1:3000/?token=abc123\n')).toBe('/?token=abc123')
    expect(parseWebTokenPath('s4-local: role=ceo starting')).toBeUndefined()
  })

  it('applies fallback DOCKER_CONFIG and darwin desktop socket only when unset', () => {
    const env = buildDockerSubprocessEnv(
      { HOME: '/home/tester' },
      '/tmp/empty-docker-cfg',
      { platform: 'darwin', hasSocket: socket => socket.endsWith('.docker/run/docker.sock') },
    )
    expect(env.DOCKER_CONFIG).toBe('/tmp/empty-docker-cfg')
    expect(env.DOCKER_HOST).toBe('unix:///home/tester/.docker/run/docker.sock')

    const explicit = buildDockerSubprocessEnv(
      { HOME: '/home/tester', DOCKER_CONFIG: '/custom', DOCKER_HOST: 'tcp://127.0.0.1:2375' },
      '/tmp/empty-docker-cfg',
      { platform: 'darwin', hasSocket: () => true },
    )
    expect(explicit.DOCKER_CONFIG).toBe('/custom')
    expect(explicit.DOCKER_HOST).toBe('tcp://127.0.0.1:2375')
  })
})

describe('docker-smoke.yml CI workflow contract', () => {
  interface DockerWorkflow {
    readonly on?: {
      readonly schedule?: readonly { readonly cron?: string }[]
      readonly push?: { readonly paths?: readonly string[] }
      readonly pull_request?: { readonly paths?: readonly string[] }
    }
    readonly permissions?: { readonly contents?: string }
    readonly jobs?: {
      readonly 'docker-smoke'?: {
        readonly 'runs-on'?: string
        readonly steps?: readonly { readonly run?: string }[]
      }
    }
  }

  it('pins ubuntu-latest strictly to container paths + weekly schedule without duplicating host pnpm test', () => {
    const raw = readFileSync(join(ROOT, '.github/workflows/docker-smoke.yml'), 'utf8')
    const doc = parse(raw) as DockerWorkflow
    expect(doc.permissions?.contents).toBe('read')
    expect(doc.jobs?.['docker-smoke']?.['runs-on']).toBe('ubuntu-latest')
    const pushPaths = doc.on?.push?.paths ?? []
    const prPaths = doc.on?.pull_request?.paths ?? []
    expect(pushPaths.length).toBeGreaterThan(0)
    expect(prPaths).toEqual(pushPaths)
    for (const required of [
      'tools/deploy/**',
      '.dockerignore',
      'tsconfig*.json',
      'packages/company-pack/package.json',
      'tools/dev/hooks-install.mjs',
      'tools/dev/setup.ts',
      'tools/lib/core/client-bundle.ts',
      'tools/lib/core/pin.ts',
      'tools/lib/dev/docker-verify.ts',
      'tools/lib/dev/materialize-deploy-runtime.ts',
      'tools/lib/release/vendor-artifacts.ts',
      'pnpm-lock.yaml',
      'vendor/dsh',
    ]) {
      expect(pushPaths).toContain(required)
    }
    expect((doc.on?.schedule ?? []).length).toBeGreaterThan(0)
    const allRuns = (doc.jobs?.['docker-smoke']?.steps ?? []).map(step => step.run ?? '').join('\n')
    expect(allRuns).toContain('tools/deploy/verify-docker.ts')
    expect(allRuns).toContain('--no-cache')
    expect(allRuns).not.toMatch(/\bpnpm\s+(?:run\s+)?test\b/u)
  })
})

// 负例留证 2026-12-21：BUG-880 —— artifactCheck 里未分组的 `|| command -v bwrap` 会短路前面所有 test -s（0 字节产物也 PASS）。
describe('BUG-880：artifactCheck 的 || 必须分组', () => {
  it('BUG-880：容器产物断言脚本的 || 只在 ( ... ) 分组内，顶层不存在 ||', () => {
    const script = CONTAINER_ARTIFACT_CHECK_SCRIPT
    const parts = script.split('&&').map(part => part.trim())
    expect(parts.some(part => part.includes('||'))).toBe(true)
    expect(parts.filter(part => part.includes('||') && !(part.startsWith('(') && part.endsWith(')')))).toEqual([])
    expect(script).toContain('test -s /app/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js')
    expect(script).toContain('dsh-web-frontend/dist/index.html')
    expect(script).toContain('test ! -e /app/node_modules/tsx')
    expect(script).toContain('test ! -e /app/node_modules/esbuild')
    expect(script).toContain('node tools/deploy/verify-sandbox.ts')
    expect(script).not.toContain('tsx/esm')
  })
})

// 负例留证 2026-12-21：BUG-911 —— classifyDockerImpact 的 full globs 漏容器入口的直接依赖。
describe('BUG-911：容器入口直接依赖', () => {
  it('BUG-911：team.ts / repository-layout.ts 改动触发 full docker 验证', () => {
    for (const file of ['tools/lib/dev/team.ts', 'tools/lib/core/repository-layout.ts']) {
      expect(classifyDockerImpact([file]).tier, file).toBe('full')
    }
  })
})
