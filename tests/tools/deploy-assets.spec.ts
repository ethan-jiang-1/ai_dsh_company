// 负例留证 2026-12-19：镜像拷入宿主 darwin system.node 且跳过 Linux 原生构建致 6 席缺 system.node（BUG-761）；
//   .dockerignore 排除预编译 bin 且 Dockerfile 调 build.ts --host-addon-only 后绿。
// 负例留证 2026-12-19：node-entry 覆写 collaboration.json（BUG-762）、compose 缺 hub healthcheck（BUG-763）、
//   hub-entry 硬编码 seatEpoch:1 覆写已轮换席位（BUG-764）；改纯幂等种子与 service_healthy 后绿。
// 负例留证 2026-12-20：BUG-785 —— seed merge 白名单漏 pulseOptIn，节点重启丢失脉搏自愿开关。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { missingHubBootstrapRoles, seedOrMergeNodeCollaboration } from '../../tools/lib/dev/team.ts'

interface ComposeService {
  readonly container_name?: string
  readonly command?: readonly string[]
  readonly environment?: Record<string, unknown>
  readonly ports?: readonly unknown[]
  readonly volumes?: readonly string[]
  readonly healthcheck?: { readonly test?: readonly string[] | string }
  readonly depends_on?: Record<string, { readonly condition?: string }> | readonly string[]
}

interface ComposeFile {
  readonly services: Record<string, ComposeService>
  readonly volumes: Record<string, { readonly name?: string }>
  readonly networks: Record<string, { readonly name?: string }>
}

const ROLES = ['ceo', 'cfo', 'cmo', 'vp-eng', 'vp-sales', 'coo'] as const
const parseCompose = (rel: string): ComposeFile =>
  parse(readFileSync(join(ROOT, rel), 'utf8'), { logLevel: 'error', merge: true }) as ComposeFile

describe('S4-local Docker compose', () => {
  const compose = parseCompose('tools/deploy/compose.yaml')

  it('is one hub + six independent seat containers, all explicitly named', () => {
    expect(Object.keys(compose.services).sort()).toEqual(['hub', ...ROLES].sort())
    expect(compose.services.hub?.container_name).toBe('company-s4-hub')
    for (const role of ROLES) {
      expect(compose.services[role]?.container_name).toBe(`company-s4-${role}`)
      expect(compose.services[role]?.command).toContain('tools/deploy/node-entry.ts')
    }
    expect(compose.services.hub?.command).toContain('tools/deploy/hub-entry.ts')
    expect(compose.networks.company?.name).toBe('company-s4-net')
  })

  it('seats all six roles, each with its own owner/duty home and workspace volumes', () => {
    const env = compose.services.ceo?.environment ?? {}
    const seats = JSON.parse(String(env.DSH_NODE_SEATS)) as Record<string, { url?: string }>
    expect(Object.keys(seats).sort()).toEqual([...ROLES].sort())
    const hubEnv = compose.services.hub?.environment ?? {}
    expect(String(hubEnv.DSH_HUB_SEAT_ROLES).split(',').sort()).toEqual([...ROLES].sort())

    const seen = new Set<string>()
    for (const role of ROLES) {
      const service = compose.services[role]
      expect(service?.environment?.DSH_NODE_ROLE).toBe(role)
      expect(service?.environment?.DSH_NODE_TOKEN).toContain(`DSH_NODE_TOKEN_${role.toUpperCase().replace(/-/gu, '_')}`)
      expect(service?.environment?.DSH_NODE_HUB_TOKEN).toContain(`DSH_HUB_TOKEN_${role.toUpperCase().replace(/-/gu, '_')}`)
      expect(hubEnv[`DSH_HUB_TOKEN_${role.toUpperCase().replace(/-/gu, '_')}`]).toBeTruthy()
      for (const volume of service?.volumes ?? []) {
        expect(volume).toMatch(new RegExp(`^${role}-(?:home|workspace):/data/(?:home|workspace)$`, 'u'))
        expect(seen.has(volume)).toBe(false)
        seen.add(volume)
      }
      expect(service?.volumes).toHaveLength(2)
    }
    expect(compose.services.cfo?.environment?.DSH_NODE_TIER1_SCOPE).toBe('draft')
  })

  it('publishes only loopback ports and keeps TLS out of the local compose', () => {
    for (const service of Object.values(compose.services)) {
      for (const port of service.ports ?? []) {
        expect(String(port)).toMatch(/^127\.0\.0\.1:/u)
      }
      expect(JSON.stringify(service)).not.toMatch(/caddy|https:\/\//iu)
    }
  })
})

describe('S4-cloud TLS template', () => {
  const compose = parseCompose('tools/deploy/cloud/compose.tls.yaml')
  const caddy = readFileSync(join(ROOT, 'tools/deploy/cloud/Caddyfile'), 'utf8')

  it('removes every node/hub host port and leaves only Caddy on 80/443', () => {
    for (const name of ['hub', ...ROLES]) expect(compose.services[name]?.ports).toEqual([])
    expect(compose.services.caddy?.ports).toEqual(['80:80', '443:443'])
    expect(compose.services.caddy?.container_name).toBe('company-s4-caddy')
  })

  it('routes each of the six subdomains to its own seat and disables response buffering', () => {
    for (const role of ROLES) {
      const domainVar = `DSH_${role.toUpperCase().replace(/-/gu, '_')}_DOMAIN`
      expect(compose.services[role]?.environment?.DSH_NODE_PUBLIC_URL).toBe(`https://\${${domainVar}:?set ${domainVar}}`)
      expect(compose.services[role]?.environment?.DSH_NODE_TRUSTED_HOSTS).toBe(`\${${domainVar}:?set ${domainVar}}`)
    }
    expect(caddy).toContain('flush_interval -1')
    expect(caddy).toContain('header_up Host {host}')
    expect(caddy).toContain('import dsh_node ceo:3000')
    expect(caddy).toContain('import dsh_node coo:3000')
  })
})

describe('BUG-761：S4-local 镜像原生 system.node 构建', () => {
  it('BUG-761：.dockerignore 排除宿主预编译 system.node 且 Dockerfile 构建目标平台原生 addon', () => {
    const dockerignore = readFileSync(join(ROOT, '.dockerignore'), 'utf8')
    const dockerfile = readFileSync(join(ROOT, 'tools/deploy/Dockerfile'), 'utf8')
    expect(dockerignore).toContain('vendor/dsh/native/system/packages/*/bin/')
    const buildIdx = dockerfile.indexOf('vendor/dsh/native/system/scripts/build.ts --host-addon-only')
    const cmdIdx = dockerfile.indexOf('\nCMD ')
    expect(buildIdx).toBeGreaterThan(-1)
    expect(cmdIdx).toBeGreaterThan(buildIdx)
  })
})

describe('BUG-762 / BUG-763 / BUG-764：S4-local 部署入口幂等性与健康检查', () => {
  it('BUG-762：seedOrMergeNodeCollaboration 空卷写种子、重启保留已同步 seats 快照且 node-entry 走该入口', () => {
    const seed = {
      enabled: true as const,
      self: 'ceo',
      seats: { cfo: { mode: 'remote' as const, node: 'cfo', url: 'http://cfo:3000' } },
      hub: { url: 'http://hub:3000', companyId: 'co' },
      tier1Scope: 'consult-only' as const,
    }
    expect(JSON.parse(seedOrMergeNodeCollaboration(undefined, seed))).toEqual(seed)
    expect(JSON.parse(seedOrMergeNodeCollaboration('not-json', seed))).toEqual(seed)
    const synced = {
      enabled: true,
      self: 'ceo',
      seats: {
        cfo: { mode: 'remote', node: 'cfo-new', url: 'http://cfo-v2:3000' },
        cmo: { mode: 'remote', node: 'cmo', url: 'http://cmo:3000' },
      },
      hub: { url: 'http://old-hub:3000', companyId: 'co' },
    }
    const merged = JSON.parse(seedOrMergeNodeCollaboration(JSON.stringify(synced), seed)) as {
      readonly seats: unknown
      readonly hub: unknown
      readonly tier1Scope: unknown
    }
    expect(merged.seats).toEqual(synced.seats)
    expect(merged.hub).toEqual(seed.hub)
    expect(merged.tier1Scope).toBe('consult-only')
    // enabled:false, cross-company companyId, and non-http(s) URL must fall back to clean seed (BUG-762)
    expect(JSON.parse(seedOrMergeNodeCollaboration(JSON.stringify({ enabled: false, self: 'ceo', seats: {} }), seed))).toEqual(seed)
    const otherCompany = { ...synced, hub: { url: 'http://old-hub:3000', companyId: 'other-co' } }
    expect(JSON.parse(seedOrMergeNodeCollaboration(JSON.stringify(otherCompany), seed))).toEqual(seed)
    const badUrl = { ...synced, seats: { cfo: { mode: 'remote', node: 'cfo', url: 'ftp://bad' } } }
    expect(JSON.parse(seedOrMergeNodeCollaboration(JSON.stringify(badUrl), seed))).toEqual(seed)
    const nodeEntry = readFileSync(join(ROOT, 'tools/deploy/node-entry.ts'), 'utf8')
    expect(nodeEntry).toContain('seedOrMergeNodeCollaboration')
  })

  it('BUG-785: seedOrMergeNodeCollaboration 保留 pulseOptIn 自愿开关', () => {
    const seed = {
      enabled: true as const,
      self: 'cfo',
      seats: {},
      hub: { url: 'http://hub:3000', companyId: 'co' },
    }
    const existing = JSON.stringify({ ...seed, pulseOptIn: true })
    const merged = JSON.parse(seedOrMergeNodeCollaboration(existing, seed)) as { readonly pulseOptIn?: unknown }
    expect(merged.pulseOptIn).toBe(true)
    const offJson = seedOrMergeNodeCollaboration(JSON.stringify({ ...seed, pulseOptIn: false }), seed)
    const off = JSON.parse(offJson) as { readonly pulseOptIn?: unknown }
    expect(off.pulseOptIn).toBe(false)
  })

  it('BUG-764：missingHubBootstrapRoles 跳过已入库席位避免重启回退轮换 token 且 hub-entry 走该入口', () => {
    expect(missingHubBootstrapRoles([{ seat: 'ceo' }], ['ceo', 'cfo'])).toEqual(['cfo'])
    const hubEntry = readFileSync(join(ROOT, 'tools/deploy/hub-entry.ts'), 'utf8')
    expect(hubEntry).toContain('missingHubBootstrapRoles')
  })

  it('BUG-763：compose 为 hub 配置 /health healthcheck 且六席均等待 service_healthy', () => {
    const compose = parseCompose('tools/deploy/compose.yaml')
    const hcTest = JSON.stringify(compose.services.hub?.healthcheck?.test ?? '')
    expect(hcTest).toContain('http://127.0.0.1:3000/health')
    for (const role of ROLES) {
      expect(compose.services[role]?.depends_on).toEqual({ hub: { condition: 'service_healthy' } })
    }
  })
})
