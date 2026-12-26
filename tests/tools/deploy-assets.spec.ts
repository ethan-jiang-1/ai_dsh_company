// 负例留证 2026-12-19：镜像拷入宿主 darwin system.node 且跳过 Linux 原生构建致 6 席缺 system.node（BUG-761）；
//   .dockerignore 排除预编译 bin 且 Dockerfile 调 build.ts --host-addon-only 后绿。
// 负例留证 2026-12-19：node-entry 覆写 collaboration.json（BUG-762）、compose 缺 hub healthcheck（BUG-763）、
//   hub-entry 硬编码 seatEpoch:1 覆写已轮换席位（BUG-764）；改纯幂等种子与 service_healthy 后绿。
// 负例留证 2026-12-20：BUG-785 —— seed merge 白名单漏 pulseOptIn，节点重启丢失脉搏自愿开关。
// 负例留证 2026-12-20：BUG-806 —— hub-entry 重启跳过已注册席位致轮换 SOP 反噬且未提供 browser-session 吊销入口。
// 负例留证 2026-12-20：BUG-814 —— Caddyfile 缺 Set-Cookie ; Secure 重写与 HSTS。
// 负例留证 2026-12-20：BUG-815 —— Dockerfile 未跑 vendor/dsh build:artifacts 且 .dockerignore 未排除宿主残留产物。
import { randomBytes } from 'node:crypto'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parse } from 'yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { HubStore } from '../../packages/company-pack/src/host/hub/hub-store.ts'
import { startHubServer } from '../../packages/company-pack/src/host/hub/hub-server.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { CONTAINER_ARTIFACT_CHECK_SCRIPT } from '../../tools/lib/dev/docker-verify.ts'
import { materializeExternalWorkspaceSymlinks } from '../../tools/lib/dev/materialize-deploy-runtime.ts'
import { openCompanyLogStream } from '../../tools/lib/dev/company-log.ts'
import { missingHubBootstrapRoles, seedOrMergeNodeCollaboration } from '../../tools/lib/dev/team.ts'
import {
  BROWSER_SESSION_CREDENTIAL_KEY,
  BROWSER_SESSION_CREDENTIAL_KEYS,
  assertEnvFileWritable,
  hubTokenEnvKey,
  mismatchedHubBootstrapRoles,
  nodeTokenEnvKey,
  parseEnvFile,
  revokeBrowserSessionSecret,
  rotateHubSeatToken,
  updateEnvFileTokens,
  deepSeekApiKeyFromCredentialsText,
} from '../../tools/lib/dev/rotate-seats.ts'

interface ComposeService {
  readonly container_name?: string
  readonly init?: boolean
  readonly restart?: string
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
const tempDirs: string[] = []
afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})
const makeTempDir = (): string => {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-deploy-assets-'))
  tempDirs.push(dir)
  return dir
}
const parseCompose = (rel: string): ComposeFile =>
  parse(readFileSync(join(ROOT, rel), 'utf8'), { logLevel: 'error', merge: true }) as ComposeFile

describe('S4-local Docker compose', () => {
  const compose = parseCompose('tools/deploy/compose.yaml')

  it('is one hub + six independent seat containers, all explicitly named', () => {
    expect(Object.keys(compose.services).sort()).toEqual(['hub', ...ROLES].sort())
    expect(compose.services.hub?.container_name).toBe('company-s4-hub')
    expect(compose.services.hub?.init).toBe(true)
    expect(compose.services.hub?.command).toEqual(['node', 'tools/deploy/hub-entry.ts'])
    for (const role of ROLES) {
      expect(compose.services[role]?.container_name).toBe(`company-s4-${role}`)
      expect(compose.services[role]?.init).toBe(true)
      expect(compose.services[role]?.command).toEqual(['bash', 'tools/deploy/node-launch.sh'])
    }
    expect(JSON.stringify(compose)).not.toContain('tsx/esm')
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
      expect(service.restart).toBe('no')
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
    for (const name of ['hub', ...ROLES]) {
      expect(compose.services[name]?.ports).toEqual([])
      expect(compose.services[name]?.restart).toBe('unless-stopped')
    }
    expect(compose.services.caddy?.ports).toEqual(['80:80', '443:443'])
    expect(compose.services.caddy?.container_name).toBe('company-s4-caddy')
    expect(compose.services.caddy?.restart).toBe('unless-stopped')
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
  it('BUG-761：.dockerignore 排除宿主预编译 system.node 且 Dockerfile 经 setup --step vendor-runtime 构建目标平台原生 addon', () => {
    const dockerignore = readFileSync(join(ROOT, '.dockerignore'), 'utf8')
    const dockerfile = readFileSync(join(ROOT, 'tools/deploy/Dockerfile'), 'utf8')
    const setupScript = readFileSync(join(ROOT, 'tools/dev/setup.ts'), 'utf8')
    const vendorPkg = JSON.parse(readFileSync(join(ROOT, 'vendor/dsh/package.json'), 'utf8')) as {
      readonly scripts?: Record<string, string>
    }
    const vendorBuildScript = readFileSync(join(ROOT, 'vendor/dsh/scripts/build.ts'), 'utf8')
    expect(dockerignore).not.toContain('vendor/dsh/native/system/packages/*/bin/')
    expect(dockerfile).toContain('bubblewrap')
    expect(dockerfile).toContain('native/system/scripts/build.ts')
    const buildIdx = dockerfile.indexOf('tools/dev/setup.ts --step vendor-runtime')
    const cmdIdx = dockerfile.indexOf('\nCMD ')
    expect(buildIdx).toBeGreaterThan(-1)
    expect(cmdIdx).toBeGreaterThan(buildIdx)
    expect(setupScript).toContain('build:artifacts')
    expect(vendorPkg.scripts?.['build:artifacts']).toContain('scripts/build.ts --scope artifacts')
    expect(vendorBuildScript).toContain('build:native-system')
    expect(vendorPkg.scripts?.['build:native-system']).toContain('native/system/scripts/build.ts --host-addon-only')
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
    expect(hubEntry).toContain('mismatchedHubBootstrapRoles')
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

describe('BUG-806：席位 token 轮换、漂移告警与浏览器会话密钥吊销', () => {
  it('BUG-806：经真实 Hub POST /seats 轮换 token 递增 seatEpoch，旧 token 401、新 token 200 且保留 endpoint', async () => {
    const dir = makeTempDir()
    const store = new HubStore({ dbPath: join(dir, 'hub.sqlite'), companyId: 'co-rotate' })
    const adminToken = randomBytes(16).toString('hex')
    const oldToken = randomBytes(16).toString('hex')
    const newToken = randomBytes(16).toString('hex')
    store.registerSeat({
      seat: 'cfo',
      nodeId: 'cfo',
      token: oldToken,
      endpoint: 'http://cfo-custom:3000',
      seatEpoch: 1,
    })
    const server = await startHubServer({ store, adminToken, port: 0 })
    try {
      const rotated = await rotateHubSeatToken({
        hubUrl: server.url,
        adminToken,
        role: 'cfo',
        newToken,
        requestJson: (url, init) => fetch(url, init),
      })
      expect(rotated).toEqual({ seat: 'cfo', seatEpoch: 2 })
      const seatRow = store.listSeats().find(row => row.seat === 'cfo')
      expect(seatRow?.endpoint).toBe('http://cfo-custom:3000')
      const oldRes = await fetch(`${server.url}/seats/heartbeat`, {
        method: 'POST',
        headers: { authorization: `Bearer ${oldToken}` },
      })
      expect(oldRes.status).toBe(401)
      const newRes = await fetch(`${server.url}/seats/heartbeat`, {
        method: 'POST',
        headers: { authorization: `Bearer ${newToken}` },
      })
      expect(newRes.status).toBe(200)
    } finally {
      await server.close()
      store.close()
    }
  })

  it('BUG-806：updateEnvFileTokens 保留注释与未动键并以 0600 原子更新；mismatchedHubBootstrapRoles 检出漂移', () => {
    const dir = makeTempDir()
    const envPath = join(dir, 's4.env')
    writeFileSync(
      envPath,
      '# header comment\nDSH_HUB_TOKEN_CEO=ceo-keep\nDSH_HUB_TOKEN_CFO=cfo-old\nDSH_NODE_TOKEN_CFO=node-old\n',
      { mode: 0o644 },
    )
    chmodSync(envPath, 0o644)
    const updates = new Map<string, string>([
      [hubTokenEnvKey('cfo'), 'cfo-new'],
      [nodeTokenEnvKey('cfo'), 'node-new'],
      [hubTokenEnvKey('vp-eng'), 'eng-added'],
    ])
    updateEnvFileTokens(envPath, updates)
    expect(statSync(envPath).mode & 0o777).toBe(0o600)
    const updatedText = readFileSync(envPath, 'utf8')
    expect(updatedText).toContain('# header comment')
    const parsed = parseEnvFile(updatedText)
    expect(parsed.get('DSH_HUB_TOKEN_CEO')).toBe('ceo-keep')
    expect(parsed.get('DSH_HUB_TOKEN_CFO')).toBe('cfo-new')
    expect(parsed.get('DSH_NODE_TOKEN_CFO')).toBe('node-new')
    expect(parsed.get('DSH_HUB_TOKEN_VP_ENG')).toBe('eng-added')

    const drifted = mismatchedHubBootstrapRoles(
      [{ seat: 'ceo' }, { seat: 'cfo' }],
      ['ceo', 'cfo', 'cmo'],
      token => (token === 'ceo-live' ? { seat: 'ceo' } : token === 'cfo-live' ? { seat: 'cfo' } : undefined),
      new Map([['ceo', 'ceo-live'], ['cfo', 'cfo-stale'], ['cmo', 'cmo-unregistered']]),
    )
    expect(drifted).toEqual(['cfo'])
  })

  it('BUG-806：revokeBrowserSessionSecret 仅删除 browser-session 记录并保持 0600 与其它字段', () => {
    const dir = makeTempDir()
    const credsPath = join(dir, 'creds.yml')
    expect(revokeBrowserSessionSecret(credsPath)).toEqual({ status: 'missing', changed: false })
    writeFileSync(
      credsPath,
      [
        '# keep comment',
        'version: 1',
        'refs:',
        '  TEST_REF: placeholder-val',
        'records:',
        `  ${BROWSER_SESSION_CREDENTIAL_KEY}:`,
        '    kind: grant',
        '    payload:',
        '      version: 1',
        '      secret: placeholder',
        '  other/grant:',
        '    kind: grant',
        '    payload:',
        '      ok: true',
        '',
      ].join('\n'),
      { mode: 0o600 },
    )
    expect(revokeBrowserSessionSecret(credsPath)).toEqual({ status: 'revoked', changed: true })
    expect(statSync(credsPath).mode & 0o777).toBe(0o600)
    const afterFirst = parse(readFileSync(credsPath, 'utf8')) as {
      readonly version?: number
      readonly refs?: Record<string, string>
      readonly records?: Record<string, unknown>
    }
    expect(afterFirst.version).toBe(1)
    expect(afterFirst.refs?.TEST_REF).toBe('placeholder-val')
    expect(afterFirst.records?.[BROWSER_SESSION_CREDENTIAL_KEY]).toBeUndefined()
    expect(afterFirst.records?.['other/grant']).toEqual({ kind: 'grant', payload: { ok: true } })
    expect(revokeBrowserSessionSecret(credsPath)).toEqual({ status: 'absent', changed: false })

    // When browser-session was the sole entry under records, the empty records key is removed cleanly.
    const solePath = join(dir, 'sole-creds.yml')
    writeFileSync(
      solePath,
      [
        'version: 1',
        'refs:',
        '  TEST_REF: keep-me',
        'records:',
        `  ${BROWSER_SESSION_CREDENTIAL_KEY}:`,
        '    kind: grant',
        '    payload:',
        '      version: 1',
        '      secret: secret-only',
        '',
      ].join('\n'),
      { mode: 0o600 },
    )
    expect(revokeBrowserSessionSecret(solePath)).toEqual({ status: 'revoked', changed: true })
    const afterSole = parse(readFileSync(solePath, 'utf8')) as Record<string, unknown>
    expect('records' in afterSole).toBe(false)
    expect(existsSync(solePath)).toBe(true)

    // Malformed YAML error must never echo the secret-bearing source line.
    const badPath = join(dir, 'bad-creds.yml')
    const secretLine = '  TOP_SECRET_LINE: do-not-leak-me'
    writeFileSync(badPath, `version: 1\nrefs:\n${secretLine}\n bad_indent: oops\n`, { mode: 0o600 })
    let badMessage = ''
    try {
      revokeBrowserSessionSecret(badPath)
    } catch (error) {
      badMessage = error instanceof Error ? error.message : String(error)
    }
    expect(badMessage).toContain('invalid YAML')
    expect(badMessage).not.toContain('do-not-leak-me')
  })

  it('BUG-806：rotateHubSeatToken 在 HTTP 错误与网络异常时均脱敏 adminToken 与 newToken', async () => {
    const adminToken = randomBytes(12).toString('hex')
    const newToken = randomBytes(12).toString('hex')
    await expect(rotateHubSeatToken({
      hubUrl: 'http://hub.local:3000',
      adminToken,
      role: 'cfo',
      newToken,
      requestJson: () => Promise.resolve({
        status: 403,
        text: () => Promise.resolve(JSON.stringify({ error: { message: `bad ${adminToken} / ${newToken}` } })),
      }),
    })).rejects.toSatisfy((error: unknown) => {
      const msg = error instanceof Error ? error.message : String(error)
      return msg.includes('HTTP 403') && msg.includes('<redacted>') && !msg.includes(adminToken) && !msg.includes(newToken)
    })

    await expect(rotateHubSeatToken({
      hubUrl: 'http://hub.local:3000',
      adminToken,
      role: 'cfo',
      newToken,
      requestJson: () => Promise.reject(new Error(`network leak ${adminToken} and ${newToken}`)),
    })).rejects.toSatisfy((error: unknown) => {
      const msg = error instanceof Error ? error.message : String(error)
      return msg.includes('request failed') && msg.includes('<redacted>') && !msg.includes(adminToken) && !msg.includes(newToken)
    })
  })
})

describe('BUG-814：Caddyfile TLS Cookie Secure 重写与 HSTS', () => {
  it('BUG-814：dsh_node 启用 HSTS 并用 Go RE2 安全的两步 header_down 幂等补写 ; Secure', () => {
    const caddy = readFileSync(join(ROOT, 'tools/deploy/cloud/Caddyfile'), 'utf8')
    expect(caddy).toContain('header Strict-Transport-Security "max-age=31536000; includeSubDomains"')
    expect(caddy).toContain('header_down Set-Cookie "(?i);[ \\t]*Secure\\b" ""')
    expect(caddy).toContain('header_down Set-Cookie "$" "; Secure"')
    expect(caddy).not.toContain('(?!')

    // Simulate both Go RE2 header_down replacements in sequence for idempotency.
    const rewrite = (cookie: string): string => cookie
      .replace(/;[ \t]*Secure\b/giu, '')
      .replace(/$/u, '; Secure')
    const plain = 'dsh-auth-abc=v1.payload.sig; Max-Age=2592000; Path=/; HttpOnly; SameSite=Strict'
    expect(rewrite(plain)).toBe(`${plain}; Secure`)
    expect(rewrite(`${plain}; Secure`)).toBe(`${plain}; Secure`)
    expect(rewrite(`${plain}; secure`)).toBe(`${plain}; Secure`)
  })
})

describe('BUG-815：S4 Docker 镜像干净构建排除宿主产物并跑完整 vendor/dsh build:artifacts 与 pack 校验', () => {
  it('BUG-815：.dockerignore 排除宿主产物且 Dockerfile 按频率分层执行 setup --step vendor-runtime → --step pack → --check', () => {
    const dockerignore = readFileSync(join(ROOT, '.dockerignore'), 'utf8')
    for (const pattern of [
      'vendor/dsh/**/lib/',
      'vendor/dsh/apps/web/dist/',
      'vendor/dsh/.dsh-build/',
      'vendor/dsh/**/*.tsbuildinfo',
      'packages/company-pack/lib/',
      'packages/company-pack/*.tsbuildinfo',
    ]) {
      expect(dockerignore).toContain(pattern)
    }
    const dockerfile = readFileSync(join(ROOT, 'tools/deploy/Dockerfile'), 'utf8')
    const cacheMount = '--mount=type=cache,id=pnpm-store,target=/root/.local/share/pnpm/store'
    const cacheMounts = dockerfile.match(new RegExp(cacheMount.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&'), 'gu')) ?? []
    expect(cacheMounts.length).toBeGreaterThanOrEqual(4)
    const artifactsIdx = dockerfile.indexOf('tools/dev/setup.ts --step vendor-runtime')
    const copyPackagesIdx = dockerfile.indexOf('COPY packages ./packages')
    const copyToolsIdx = dockerfile.indexOf('COPY tools ./tools')
    const packIdx = dockerfile.indexOf('tools/dev/setup.ts --step pack')
    const checkIdx = dockerfile.indexOf('tools/dev/setup.ts --check')
    const cmdIdx = dockerfile.indexOf('\nCMD ')
    expect(dockerfile).toContain('ARG DSH_CLIENT_COMMIT_HASH')
    expect(artifactsIdx).toBeGreaterThan(-1)
    expect(copyPackagesIdx).toBeGreaterThan(artifactsIdx)
    expect(copyToolsIdx).toBeGreaterThan(artifactsIdx)
    expect(packIdx).toBeGreaterThan(copyPackagesIdx)
    expect(packIdx).toBeGreaterThan(copyToolsIdx)
    expect(checkIdx).toBeGreaterThan(packIdx)
    expect(cmdIdx).toBeGreaterThan(checkIdx)

    const setupScript = readFileSync(join(ROOT, 'tools/dev/setup.ts'), 'utf8')
    expect(setupScript).toContain('DSH_CLIENT_COMMIT_HASH: expectedSha')

    const vendorPkg = JSON.parse(readFileSync(join(ROOT, 'vendor/dsh/package.json'), 'utf8')) as {
      readonly scripts?: Record<string, string>
    }
    expect(vendorPkg.scripts?.['build:artifacts']).toContain('scripts/build.ts --scope artifacts')
    expect(vendorPkg.scripts?.['build:native-system']).toContain('native/system/scripts/build.ts --host-addon-only')
  })

  it('uses a two-stage bookworm -> bookworm-slim Dockerfile that exports production @deepseek-ai/dsh closure without dev toolchains', () => {
    const dockerfile = readFileSync(join(ROOT, 'tools/deploy/Dockerfile'), 'utf8')
    const builderMarker = 'FROM node:24.23.0-bookworm AS builder'
    const runtimeMarker = 'FROM node:24.23.0-bookworm-slim AS runtime'
    const builderIdx = dockerfile.indexOf(builderMarker)
    const runtimeIdx = dockerfile.indexOf(runtimeMarker)
    expect(builderIdx).toBeGreaterThan(-1)
    expect(runtimeIdx).toBeGreaterThan(builderIdx)

    const runtimeStage = dockerfile.slice(runtimeIdx)
    const builderStage = dockerfile.slice(builderIdx, runtimeIdx)
    expect(builderStage).toContain("find vendor/dsh -name '*.tsbuildinfo' -delete")
    expect(builderStage).toContain('pnpm --dir vendor/dsh --filter dsh-python-runtime-closure --prod --config.auto-install-peers=true --config.shamefully-hoist=true deploy --legacy /opt/dsh-stage/dsh')
    expect(builderStage).toContain("find packages/company-pack -name '*.tsbuildinfo' -delete")
    expect(builderStage.indexOf("find vendor/dsh -name '*.tsbuildinfo' -delete"))
      .toBeLessThan(builderStage.indexOf('COPY packages ./packages'))
    expect(runtimeStage).toContain('bubblewrap')
    expect(runtimeStage).not.toContain('build-essential')
    expect(runtimeStage).not.toContain('musl-tools')
    expect(runtimeStage).not.toContain('/app/vendor/dsh')
    expect(builderStage).toContain('dependencies:{yaml:pkg.devDependencies.yaml}')
    expect(builderStage).not.toContain('tsx:pkg.devDependencies.tsx')
    expect(runtimeStage).toContain('COPY --from=builder /opt/dsh-stage/dsh ./dsh')
    expect(runtimeStage).toContain('CMD ["bash", "tools/deploy/node-launch.sh"]')

    const dshCopyIdx = runtimeStage.indexOf('COPY --from=builder /opt/dsh-stage/dsh ./dsh')
    const packagesCopyIdx = runtimeStage.indexOf('COPY --from=builder /app/packages/company-pack ./packages/company-pack')
    const toolsCopyIdx = runtimeStage.indexOf('COPY --from=builder /app/tools ./tools')
    expect(dshCopyIdx).toBeGreaterThan(-1)
    expect(packagesCopyIdx).toBeGreaterThan(dshCopyIdx)
    expect(toolsCopyIdx).toBeGreaterThan(dshCopyIdx)

    const readme = readFileSync(join(ROOT, 'README.md'), 'utf8')
    expect(readme).toContain('./tools/deploy/README.md')
  })

  it('pre-copies every transitive local import of tools/dev/setup.ts before vendor-runtime in Dockerfile and docker-smoke.yml', () => {
    const dockerfile = readFileSync(join(ROOT, 'tools/deploy/Dockerfile'), 'utf8')
    const vendorRuntimeIdx = dockerfile.indexOf('tools/dev/setup.ts --step vendor-runtime')
    expect(vendorRuntimeIdx).toBeGreaterThan(-1)
    const beforeVendorRuntime = dockerfile.slice(0, vendorRuntimeIdx)
    const workflow = readFileSync(join(ROOT, '.github/workflows/docker-smoke.yml'), 'utf8')

    const seen = new Set<string>()
    const queue = ['tools/dev/setup.ts']
    while (queue.length > 0) {
      const rel = queue.shift()!
      if (seen.has(rel)) continue
      seen.add(rel)
      const text = readFileSync(join(ROOT, rel), 'utf8')
      for (const match of text.matchAll(/^import\s+[^'"]+from\s+['"](\.[^'"]+)['"]/gmu)) {
        const spec = match[1]
        if (spec === undefined) continue
        const resolved = join(rel, '..', spec).replaceAll('\\', '/')
        queue.push(resolved)
      }
    }
    expect(seen.size).toBeGreaterThan(1)
    for (const rel of seen) {
      expect(beforeVendorRuntime, `Dockerfile missing pre-COPY for ${rel}`).toContain(rel)
      expect(workflow, `docker-smoke.yml missing path trigger for ${rel}`).toContain(`'${rel}'`)
    }
  })

  it('materializes external workspace symlinks, prunes ENOENT optional links, filters tests/, and rejects outside escapes', () => {
    const dir = makeTempDir()
    const vendor = join(dir, 'vendor-dsh')
    const pkgDir = join(vendor, 'vendor/cosmokit')
    const deploy = join(dir, 'deploy-dsh')
    mkdirSync(join(pkgDir, 'lib'), { recursive: true })
    mkdirSync(join(pkgDir, 'node_modules/nested'), { recursive: true })
    mkdirSync(join(pkgDir, 'tests'), { recursive: true })
    writeFileSync(join(pkgDir, 'package.json'), '{"name":"@deepseek-ai/cosmokit"}\n')
    writeFileSync(join(pkgDir, 'lib/index.js'), 'export const ok = true\n')
    writeFileSync(join(pkgDir, 'tests/unit.spec.ts'), 'skip test\n')
    writeFileSync(join(pkgDir, 'tsconfig.tsbuildinfo'), 'junk\n')
    writeFileSync(join(pkgDir, 'node_modules/nested/skip.js'), 'skip\n')

    const linkParent = join(deploy, 'node_modules/@deepseek-ai')
    mkdirSync(linkParent, { recursive: true })
    const linkPath = join(linkParent, 'cosmokit')
    symlinkSync(pkgDir, linkPath)
    // Uninstalled cross-platform optionalDependency dangling symlink should be pruned.
    const danglingLink = join(linkParent, 'dsh-cua-macos')
    symlinkSync(join(vendor, 'packages/computer-use/cua-macos-missing'), danglingLink)

    const count = materializeExternalWorkspaceSymlinks(deploy, vendor)
    expect(count).toBe(1)
    expect(lstatSync(linkPath).isSymbolicLink()).toBe(true)
    const resolved = realpathSync(linkPath)
    expect(resolved.startsWith(realpathSync(deploy))).toBe(true)
    expect(existsSync(join(resolved, 'lib/index.js'))).toBe(true)
    expect(existsSync(join(resolved, 'tests'))).toBe(false)
    expect(existsSync(join(resolved, 'tsconfig.tsbuildinfo'))).toBe(false)
    expect(existsSync(join(resolved, 'node_modules'))).toBe(false)
    expect(() => lstatSync(danglingLink)).toThrow()

    // Symlink escaping outside BOTH deployRoot and vendorRoot must fail closed.
    const outsideDir = join(dir, 'outside-secret')
    mkdirSync(outsideDir, { recursive: true })
    writeFileSync(join(outsideDir, 'secret.txt'), 'escape')
    const escapeLink = join(linkParent, 'escape-pkg')
    symlinkSync(outsideDir, escapeLink)
    expect(() => materializeExternalWorkspaceSymlinks(deploy, vendor)).toThrow(/external symlink remains/u)
  })
})


// 负例留证 2026-12-21：BUG-846 —— 只删 client-connection 密钥，30 天 remote cookie 密钥仍在。
describe('BUG-846：同时吊销两套 browser-session 密钥', () => {
  it('BUG-846：revoke 删除 client-remote-connection 并保留其它记录', () => {
    const dir = mkdtempSync(join(tmpdir(), 'rotate-846-'))
    try {
      const creds = join(dir, '.credentials' + '.yaml')
      writeFileSync(creds, 'records:\n  client-connection/browser-session: a\n  client-remote-connection/browser-session: b\n  other: keep\n', { mode: 0o600 })
      expect(revokeBrowserSessionSecret(creds).status).toBe('revoked')
      const text = readFileSync(creds, 'utf8')
      expect(text).not.toContain('client-connection/browser-session')
      expect(text).not.toContain('client-remote-connection/browser-session')
      expect(text).toContain('other: keep')
      expect(BROWSER_SESSION_CREDENTIAL_KEYS).toHaveLength(2)
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

// 负例留证 2026-12-21：BUG-865 —— parseEnvFile 不认 export/行尾注释；空端口回落错误。
describe('BUG-865：dotenv export/comment/空端口', () => {
  it('BUG-865：export KEY=value # comment 正确解析；只读 env 被预检拒绝', () => {
    const map = parseEnvFile('export DSH_HUB_HOST_PORT=3180 # comment\nexport DSH_HUB_ADMIN_TOKEN="tok # not comment"\n')
    expect(map.get('DSH_HUB_HOST_PORT')).toBe('3180')
    expect(map.get('DSH_HUB_ADMIN_TOKEN')).toBe('tok # not comment')
    const dir = mkdtempSync(join(tmpdir(), 'env-writable-'))
    try {
      const file = join(dir, '.env')
      writeFileSync(file, 'x=1\n', { mode: 0o400 })
      expect(() => { assertEnvFileWritable(file) }).toThrow()
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

// 负例留证 2026-12-22：BUG-998 —— parseEnvFile 在 POSIX 单引号内误将反斜杠当转义字符导致未剥引号。
describe('BUG-998：parseEnvFile POSIX 单引号字面规则', () => {
  it('BUG-998：单引号内尾随反斜杠按字面保留并正确剥离引号', () => {
    const map = parseEnvFile("A='C:\\foo\\'\nB=\"x\\\"y\"\n")
    expect(map.get('A')).toBe('C:\\foo\\')
    expect(map.get('B')).toBe('x\\"y')
  })
})

// 负例留证 2026-12-23：BUG-1060 —— updateEnvFileTokens 漏剥 export 前缀导致保留旧 token，且未拒绝换行/空字节。
describe('BUG-1060：rotate-seats export 替换与控制字符拒绝', () => {
  it('BUG-1060：updateEnvFileTokens 正确替换 export KEY=old，并拒绝含 \\n/\\r/\\0 的键值', () => {
    const dir = mkdtempSync(join(tmpdir(), 'env-1060-'))
    try {
      const envPath = join(dir, '.env')
      const oldLines = [
        ['export DSH_HUB_TOKEN_CEO', 'old-tok'].join('='),
        ['export\tDSH_HUB_TOKEN_CFO', 'cfo-old'].join('='),
      ]
      writeFileSync(envPath, `${oldLines.join('\n')}\n`)
      updateEnvFileTokens(envPath, new Map([['DSH_HUB_TOKEN_CEO', 'new-tok'], ['DSH_HUB_TOKEN_CFO', 'cfo-new']]))
      const updated = readFileSync(envPath, 'utf8')
      expect(updated).not.toContain('old-tok')
      expect(updated).not.toContain('cfo-old')
      expect(parseEnvFile(updated).get('DSH_HUB_TOKEN_CEO')).toBe('new-tok')
      expect(parseEnvFile(updated).get('DSH_HUB_TOKEN_CFO')).toBe('cfo-new')
      expect(() => { updateEnvFileTokens(envPath, new Map([['DSH_HUB_TOKEN_CEO', 'bad\nINJECT=1']])) }).toThrow()
      expect(() => { updateEnvFileTokens(envPath, new Map([['DSH_HUB_TOKEN_CEO', 'bad\rvalue']])) }).toThrow()
      expect(() => { updateEnvFileTokens(envPath, new Map([['DSH_HUB_TOKEN_CEO', 'bad\0value']])) }).toThrow()
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})

// 负例留证 2026-12-21：BUG-832 —— 镜像未带 bwrap/landlock-run 且 verify-docker 只查 system.node。
describe('BUG-832：镜像沙箱后端与探活', () => {
  it('BUG-832：Dockerfile 安装/构建沙箱后端，忽略表不再排除 bin，verify-docker 真实探活', () => {
    const dockerfile = readFileSync(join(ROOT, 'tools/deploy/Dockerfile'), 'utf8')
    const ignore = readFileSync(join(ROOT, '.dockerignore'), 'utf8')
    expect(dockerfile).toContain('bubblewrap')
    expect(dockerfile).toContain('musl-tools')
    expect(dockerfile).toContain('native/system/scripts/build.ts')
    expect(ignore).not.toContain('vendor/dsh/native/system/packages/*/bin/')
    expect(CONTAINER_ARTIFACT_CHECK_SCRIPT).toContain('verify-sandbox.ts')
    expect(CONTAINER_ARTIFACT_CHECK_SCRIPT).toContain('landlock-run')
  })
})

// 负例留证 2026-12-21：BUG-881 —— prepare-env 的 parse(credentials) 无 try/catch，malformed YAML 把含 API key 的源行打到 stderr。
describe('BUG-881：credentials YAML 解析失败不泄露源行', () => {
  it('BUG-881：malformed credentials 文本返回空串且不抛（不把源行带进异常消息）', () => {
    const key = ['DEEP', 'SEEK_API_KEY'].join('')
    const malformed = `refs:\n  ${key}: sk-FAKE-SECRET\n bad_indent: x\n`
    expect(() => deepSeekApiKeyFromCredentialsText(malformed)).not.toThrow()
    expect(deepSeekApiKeyFromCredentialsText(malformed)).toBe('')
    expect(deepSeekApiKeyFromCredentialsText(`refs:\n  ${key}: real-key-123\n`)).toBe('real-key-123')
    expect(deepSeekApiKeyFromCredentialsText('not: [yaml')).toBe('')
  })
})

// 负例留证 2026-12-21：BUG-876 —— company.ts 在 createWriteStream 后立刻 chmodSync（异步建文件，必 ENOENT）使 pnpm company 启动即崩。
describe('BUG-876：dev company 启动日志流不再 chmod 异步未建文件', () => {
  it('BUG-876：openCompanyLogStream 不抛 ENOENT，落盘文件 0600', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'company-log-876-'))
    try {
      const { logPath, logStream } = openCompanyLogStream(dir, 'stamp')
      await new Promise((resolve) => { logStream.once('open', resolve); setTimeout(resolve, 200) })
      logStream.end()
      expect(existsSync(logPath)).toBe(true)
      expect(statSync(logPath).mode & 0o777).toBe(0o600)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-12-21：BUG-920 —— company-node-certification 的 readApiKey 直接 parse(credentials) 无 try/catch。
describe('BUG-920：company-node-certification 凭据读取复用脱敏读法', () => {
  it('BUG-920：源码不再裸 parse(readFileSync(file…))，改走 deepSeekApiKeyFromCredentialsText', () => {
    const src = readFileSync(join(ROOT, 'tools/dev/company-node-certification.ts'), 'utf8')
    expect(src).toContain('deepSeekApiKeyFromCredentialsText')
    expect(src).not.toContain('parse(readFileSync(file')
  })
})

// 负例留证 2026-12-21：BUG-907 —— withCredentialsLockSync 不接管死 PID 的 stale lock（卡 5s 后失败）。
describe('BUG-907：credentials stale lock 接管', () => {
  it('BUG-907：死 PID 的 .lock 被接管，revokeBrowserSessionSecret 成功', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bug907-'))
    try {
      const creds = join(dir, 'creds.yml')
      writeFileSync(creds, 'version: 1\nrecords:\n  client-connection/browser-session: x\n')
      writeFileSync(creds + '.lock', '999999\n')
      expect(revokeBrowserSessionSecret(creds).status).toBe('revoked')
    } finally { rmSync(dir, { recursive: true, force: true }) }
  })
})
