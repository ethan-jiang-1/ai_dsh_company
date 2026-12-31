import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'
import { COMPANY_ROLE_IDS } from '../../../tools/lib/company/company-roles.ts'
import {
  DEFAULT_DEV_PORT,
  DEV_PORT_ENV,
  devInstallSpec,
  devPortFromEnv,
  devTarballName,
  ensureDefaultPort,
  migrationNotice,
  needsInstall,
  planDevStart,
  pnpmIsolationEnv,
  resolveDevMode,
  shouldReuseBuild,
  splitLauncherPatchArgs,
} from '../../../tools/lib/core/dev-install.ts'

const SHA = 'a'.repeat(64)

describe('dev 启动器安装规划（dev/产品路径 parity）', () => {
  it('默认 tarball（产品同形）；--link 才走快速通道', () => {
    expect(resolveDevMode([])).toBe('tarball')
    expect(resolveDevMode(['--port', '0'])).toBe('tarball')
    expect(resolveDevMode(['--link'])).toBe('link')
  })

  it('端口缺省 3089；DSH_WINDOW_PORT 可改；显式 --port / --port= 不被覆盖', () => {
    expect(ensureDefaultPort(['--no-open'], {})).toEqual(['--no-open', '--port', '3089'])
    expect(ensureDefaultPort(['--port', '3081'], { [DEV_PORT_ENV]: '4000' })).toEqual(['--port', '3081'])
    expect(ensureDefaultPort(['--port=3082'], {})).toEqual(['--port=3082'])
    expect(ensureDefaultPort([], {})).toEqual(['--port', '3089'])
    expect(ensureDefaultPort([], { [DEV_PORT_ENV]: ' 4000 ' })).toEqual(['--port', '4000'])
    expect(ensureDefaultPort([], { [DEV_PORT_ENV]: '0' })).toEqual(['--port', '0'])
  })

  it('DSH_WINDOW_PORT 坏值 fail-loud，不静默回退', () => {
    expect(devPortFromEnv({})).toBe(DEFAULT_DEV_PORT)
    expect(devPortFromEnv({ [DEV_PORT_ENV]: '' })).toBe(DEFAULT_DEV_PORT)
    expect(devPortFromEnv({ [DEV_PORT_ENV]: '4000' })).toBe(4000)
    expect(() => devPortFromEnv({ [DEV_PORT_ENV]: 'abc' })).toThrow(DEV_PORT_ENV)
    expect(() => devPortFromEnv({ [DEV_PORT_ENV]: '70000' })).toThrow(DEV_PORT_ENV)
  })

  it('tarball spec 是 file:，link spec 是 link:', () => {
    expect(devInstallSpec({ mode: 'tarball', tarballPath: '/tmp/x.tgz', sourceDir: '/src' })).toBe('file:/tmp/x.tgz')
    expect(devInstallSpec({ mode: 'link', tarballPath: '/tmp/x.tgz', sourceDir: '/src' })).toBe('link:/src')
  })

  it('tarball 名内容寻址：内容一变 spec 就变（否则 pnpm 不会换安装副本）', () => {
    const a = devTarballName({ name: 'dsh-company-pack', version: '0.7.0', sha256: SHA })
    const b = devTarballName({ name: 'dsh-company-pack', version: '0.7.0', sha256: 'b'.repeat(64) })
    expect(a).toBe('dsh-company-pack-0.7.0-aaaaaaaa.tgz')
    expect(a).not.toBe(b)
    expect(() => devTarballName({ name: 'p', version: '1.0.0', sha256: 'short' })).toThrow()
  })

  it('同 spec 不重复安装；不同 spec 才装', () => {
    expect(needsInstall('file:/a.tgz', 'file:/a.tgz')).toBe(false)
    expect(needsInstall('link:/src', 'file:/a.tgz')).toBe(true)
    expect(needsInstall(undefined, 'file:/a.tgz')).toBe(true)
  })

  it('从 link 迁到默认 tarball 时有显式提示（不静默改）', () => {
    expect(migrationNotice({ mode: 'tarball', currentDependency: 'link:/src' })).toContain('--link')
    expect(migrationNotice({ mode: 'tarball', currentDependency: 'file:/a.tgz' })).toBeUndefined()
    expect(migrationNotice({ mode: 'link', currentDependency: 'link:/src' })).toBeUndefined()
  })

  it('规划顺序：缺 profile 先初始化；tarball 先构建后打包；最后 exec', () => {
    const plan = planDevStart({
      mode: 'tarball', version: '0.7.0', profileExists: false,
      currentDependency: undefined, tarballPath: '/tmp/a.tgz', sourceDir: '/src',
    })
    expect(plan.steps.map(step => step.kind)).toEqual(['init-profile', 'build', 'pack', 'install', 'exec'])
    expect(plan.steps.find(step => step.kind === 'install')?.spec).toBe('file:/tmp/a.tgz')
  })

  it('dev 启动器默认路径包含 pack + sanitize + plugin add file:（门禁同判据）', () => {
    const launcher = readFileSync(join(ROOT, 'tools/dev/company.ts'), 'utf8')
    expect(launcher, '缺 npm pack').toMatch(/npm'\s*,\s*\['pack'/)
    expect(launcher, '缺 repackSanitizedTarball（dev 与 release 打包面必须同形）').toContain('repackSanitizedTarball(')
    expect(launcher, 'dev 缓存指纹须纳入 releasePipelineFingerprint（防改 sanitizer 命中旧缓存）').toContain('releasePipelineFingerprint(')
    expect(launcher, '缺 plugin add file:').toMatch(/'plugin', '--profile', 'company', 'add'/)
    expect(launcher, '默认模式必须从 resolveDevMode 来').toContain('resolveDevMode(args)')
    for (const caller of ['tools/release/export-dist.ts', 'checks/lanes/release.entry.ts']) {
      expect(readFileSync(join(ROOT, caller), 'utf8'), `${caller} 须共用 repackSanitizedTarball`).toContain('repackSanitizedTarball(')
    }
  })
})

describe('构建缓存判据（源未变才复用 tarball）', () => {
  const fingerprint = 'f'.repeat(64)
  const stamp = { schema: 1, version: '0.8.8', fingerprint, tarball: '/tmp/x.tgz', tarballSha: SHA }
  const ok = {
    stamp, fingerprint, version: '0.8.8',
    tarballPresent: true, tarballShaMatches: true, libPresent: true,
  }

  it('全部匹配才复用', () => {
    expect(shouldReuseBuild(ok)).toBe(true)
  })

  it('指纹变/版本变 → 重建', () => {
    expect(shouldReuseBuild({ ...ok, fingerprint: 'e'.repeat(64) })).toBe(false)
    expect(shouldReuseBuild({ ...ok, version: '0.8.9' })).toBe(false)
    expect(shouldReuseBuild({ ...ok, fingerprint: '' })).toBe(false)
  })

  it('缺戳/坏戳/缺产物/缺 lib 或 sha 不符 → 重建', () => {
    expect(shouldReuseBuild({ ...ok, stamp: undefined })).toBe(false)
    expect(shouldReuseBuild({ ...ok, stamp: { ...stamp, schema: 2 } })).toBe(false)
    expect(shouldReuseBuild({ ...ok, tarballPresent: false })).toBe(false)
    expect(shouldReuseBuild({ ...ok, tarballShaMatches: false })).toBe(false)
    expect(shouldReuseBuild({ ...ok, libPresent: false })).toBe(false)
  })

  it('--rebuild / 缺 vendor pin 信息 → 强制重建', () => {
    expect(shouldReuseBuild({ ...ok, force: true })).toBe(false)
  })

  it('company.ts 真的调用了判据与指纹（wiring）', () => {
    const launcher = readFileSync(join(ROOT, 'tools/dev/company.ts'), 'utf8')
    expect(launcher).toContain('shouldReuseBuild')
    expect(launcher).toContain('devBuildFingerprint')
    expect(launcher).toContain('--rebuild')
  })
})

describe('dev 初始化工具与角色唯一事实家', () => {
  it('bundle:init 覆盖全部公司角色（含 2026-11-05 新增的 CMO）', () => {
    const launcher = readFileSync(join(ROOT, 'tools/dev/bundle-init.ts'), 'utf8')
    for (const role of COMPANY_ROLE_IDS) expect(launcher, role).toContain(`'${role}'`)
  })

  it('B2 回归：company.ts 把 --patch 转绝对路径并拼在 -- 之前（launcher 旗标不落入 web-app）', () => {
    const split = splitLauncherPatchArgs(
      ['--no-open', '--patch', 'tools/dev/overlays/debug.overlay.yml', '--patch=overlays/extra.yml', '--port', '4123'],
      '/repo',
    )
    expect(split).toEqual({
      launcherArgs: ['--patch', '/repo/tools/dev/overlays/debug.overlay.yml', '--patch', '/repo/overlays/extra.yml'],
      passthrough: ['--no-open', '--port', '4123'],
    })
    const launcher = readFileSync(join(ROOT, 'tools/dev/company.ts'), 'utf8')
    expect(launcher).toContain('splitLauncherPatchArgs')
    expect(launcher).toMatch(/\.\.\.launcherArgs,\s*'--',\s*\.\.\.childArgs/)
  })

  // 负例留证 2026-11-28：把 tools/dev/company.ts 或 checks/lanes/*.entry.ts 退回失效的 npm_config_store_dir / 仅写 .npmrc ⇒ 本组回归红（pnpm v11
  // 忽略两者并报 ERR_PNPM_UNEXPECTED_STORE）；统一走 pnpmIsolationEnv 后绿。BUG-424
  it('BUG-424：pnpmIsolationEnv 走 pnpm v11 生效的 pnpm_config_* 且全仓 dev 启动器与隔离车道零残留失效的 npm_config_store_dir', () => {
    expect(pnpmIsolationEnv({
      storeDir: '/repo/.pnpm-store',
      cacheDir: '/dsh-state/cache/pnpm',
      npmCacheDir: '/dsh-state/cache/npm',
      verifyDepsBeforeRun: false,
    })).toEqual({
      pnpm_config_store_dir: '/repo/.pnpm-store',
      pnpm_config_cache_dir: '/dsh-state/cache/pnpm',
      npm_config_cache: '/dsh-state/cache/npm',
      pnpm_config_verify_deps_before_run: 'false',
    })
    // 调用方已显式设 pnpm_config_store_dir 时尊重覆盖；缺 storeDir/cacheDir 时 fail-closed
    expect(pnpmIsolationEnv({
      storeDir: '/repo/.pnpm-store',
      cacheDir: '/dsh-state/cache/pnpm',
      baseEnv: { pnpm_config_store_dir: '/custom/store' },
    }).pnpm_config_store_dir).toBe('/custom/store')
    expect(() => pnpmIsolationEnv({ storeDir: '', cacheDir: '/dsh-state/cache/pnpm' })).toThrow('storeDir')
    expect(() => pnpmIsolationEnv({ storeDir: '/repo/.pnpm-store', cacheDir: '' })).toThrow('cacheDir')

    // 全仓扫描：dev 启动器、sync-dsh 与所有隔离车道不得再使用被 pnpm v11 忽略的 npm_config_store_dir / npm_config_verify_deps_before_run
    const checkedFiles = [
      'tools/dev/company.ts',
      'tools/repo/sync-dsh.ts',
      ...readdirSync(join(ROOT, 'checks/lanes'))
        .filter(f => f.endsWith('.ts'))
        .map(f => `checks/lanes/${f}`),
    ]
    for (const rel of checkedFiles) {
      const content = readFileSync(join(ROOT, rel), 'utf8')
      expect(content, `${rel} 不得使用被 pnpm v11 忽略的 npm_config_store_dir`).not.toContain('npm_config_store_dir')
      expect(content, `${rel} 不得使用被 pnpm v11 忽略的 npm_config_verify_deps_before_run`).not.toContain('npm_config_verify_deps_before_run')
    }
    expect(readFileSync(join(ROOT, 'tools/dev/company.ts'), 'utf8')).toContain('pnpmIsolationEnv(')
    expect(readFileSync(join(ROOT, 'tools/repo/sync-dsh.ts'), 'utf8')).toContain('pnpmIsolationEnv(')
  })
})
