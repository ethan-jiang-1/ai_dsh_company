// 负例留证 2026-12-19：镜像拷入宿主 darwin system.node 且跳过 Linux 原生构建致 6 席缺 system.node（BUG-761）；
//   .dockerignore 排除预编译 bin 且 Dockerfile 调 build.ts --host-addon-only 后绿。
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

interface ComposeService {
  readonly container_name?: string
  readonly command?: readonly string[]
  readonly environment?: Record<string, unknown>
  readonly ports?: readonly unknown[]
  readonly volumes?: readonly string[]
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
