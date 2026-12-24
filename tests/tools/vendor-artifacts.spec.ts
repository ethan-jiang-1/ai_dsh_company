// 负例留证 2026-12-13：Issue 1 —— 删去 `packages/util/flock/lib/index.js` 或平台 `bin/*.node`，
//   `findVendorArtifactIssues` 必须标缺失；`vendor/dsh` 不存在或 0 目标时 fail-closed。
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  cacheGlobToRegExp,
  collectVendorBuildArtifactTargets,
  collectVendorPackageDirs,
  findUncoveredVendorCacheTargets,
  findVendorArtifactIssues,
  formatVendorArtifactIssues,
  isGeneratedVendorArtifactPath,
} from '../../tools/lib/release/vendor-artifacts.ts'

function writeJson(filePath: string, data: unknown): void {
  mkdirSync(join(filePath, '..'), { recursive: true })
  writeFileSync(filePath, `${JSON.stringify(data, null, 2)}\n`, 'utf8')
}

function touch(filePath: string): void {
  mkdirSync(join(filePath, '..'), { recursive: true })
  writeFileSync(filePath, 'export {}\n', 'utf8')
}

describe('vendor 全工作区产物预检（Issue 1）', () => {
  it('当前已构建 vendor/dsh 全工作区包应零缺失；缺包树时 fail-closed', () => {
    const vendorDir = join(ROOT, 'vendor/dsh')
    if (existsSync(join(vendorDir, 'apps/web/dist/index.html'))) {
      const report = findVendorArtifactIssues(vendorDir)
      expect(report.pkgCount).toBeGreaterThan(300)
      expect(report.checked).toBeGreaterThan(1000)
      expect(report.missing).toEqual([])
    }

    const nonexistent = findVendorArtifactIssues(join(ROOT, 'vendor/__missing_dsh__'))
    expect(nonexistent.missing).toHaveLength(1)
    expect(nonexistent.missing[0]?.reason).toContain('缺失')
  })

  it('合成工作区：捕获 main / exports / subpath / bin / prebuild 缺失，并按 os/cpu 过滤无关平台', () => {
    const dir = mkdtempSync(join(tmpdir(), 'vendor-artifacts-'))
    try {
      writeJson(join(dir, 'package.json'), { name: 'vendor-root', private: true })
      const emptyReport = findVendorArtifactIssues(dir, { platform: 'darwin', arch: 'arm64' })
      expect(emptyReport.missing).toHaveLength(1)
      expect(emptyReport.missing[0]?.reason).toContain('fail-closed')

      // 1. 完整包 + 子路径 exports + string bin
      writeJson(join(dir, 'packages/util/flock/package.json'), {
        name: '@deepseek-ai/flock',
        main: './lib/index.js',
        types: './lib/index.d.ts',
        exports: {
          '.': { import: './lib/index.js', types: './lib/index.d.ts' },
          './extra': './lib/extra.js',
          './*': './lib/*.js',
        },
        bin: { flock: './lib/bin.js' },
      })
      touch(join(dir, 'packages/util/flock/lib/index.js'))
      touch(join(dir, 'packages/util/flock/lib/index.d.ts'))
      touch(join(dir, 'packages/util/flock/lib/extra.js'))
      touch(join(dir, 'packages/util/flock/lib/bin.js'))

      // 2. 命中当前平台的 prebuild 包 + 不命中当前平台的 prebuild 包（应忽略）
      writeJson(join(dir, 'native/system/packages/darwin-arm64/package.json'), {
        name: '@native/darwin-arm64',
        os: ['darwin'],
        cpu: ['arm64'],
      })
      writeJson(join(dir, 'native/system/packages/darwin-arm64/prebuilds.json'), { ok: true })
      touch(join(dir, 'native/system/packages/darwin-arm64/bin/addon.node'))

      writeJson(join(dir, 'native/system/packages/linux-x64/package.json'), {
        name: '@native/linux-x64',
        os: ['linux'],
        cpu: ['x64'],
      })
      writeJson(join(dir, 'native/system/packages/linux-x64/prebuilds.json'), { ok: true })

      expect(collectVendorPackageDirs(dir)).toHaveLength(3)
      const ok = findVendorArtifactIssues(dir, { platform: 'darwin', arch: 'arm64' })
      expect(ok.missing).toEqual([])
      expect(ok.checked).toBeGreaterThanOrEqual(6)

      // 负例 1：删掉 sub-export 与 prebuild `.node`
      rmSync(join(dir, 'packages/util/flock/lib/extra.js'))
      rmSync(join(dir, 'native/system/packages/darwin-arm64/bin/addon.node'))
      const broken = findVendorArtifactIssues(dir, { platform: 'darwin', arch: 'arm64' })
      expect(broken.missing.map(m => `${m.pkgDir}:${m.field}`).sort()).toEqual([
        'native/system/packages/darwin-arm64:native-bin',
        'packages/util/flock:exports[./extra]',
      ])
      expect(formatVendorArtifactIssues(broken, 1)).toContain('其余 1 项省略')
      expect(formatVendorArtifactIssues(broken, 10)).not.toContain('省略')

      // 3. string exports / array condition / string bin / module / typings / negated !darwin
      writeJson(join(dir, 'vendor/str-pkg/package.json'), {
        name: '@vendor/str',
        module: './lib/esm.js',
        typings: './lib/index.d.ts',
        exports: './lib/index.js',
        bin: './lib/cli.js',
      })
      touch(join(dir, 'vendor/str-pkg/lib/esm.js'))
      touch(join(dir, 'vendor/str-pkg/lib/index.d.ts'))
      touch(join(dir, 'vendor/str-pkg/lib/index.js'))
      touch(join(dir, 'vendor/str-pkg/lib/cli.js'))

      writeJson(join(dir, 'vendor/arr-pkg/package.json'), {
        exports: { '.': [{ node: './lib/node.js' }, './lib/fallback.js'] },
      })
      touch(join(dir, 'vendor/arr-pkg/lib/node.js'))
      touch(join(dir, 'vendor/arr-pkg/lib/fallback.js'))

      writeJson(join(dir, 'vendor/not-darwin/package.json'), {
        os: ['!darwin'],
        main: './lib/missing.js',
      })
      const extraCheck = findVendorArtifactIssues(dir, { platform: 'darwin', arch: 'arm64' })
      expect(extraCheck.missing.map(m => m.pkgDir).sort()).toEqual([
        'native/system/packages/darwin-arm64',
        'packages/util/flock',
      ])

      // 负例 2：坏 JSON fail-closed
      mkdirSync(join(dir, 'apps/cli'), { recursive: true })
      writeFileSync(join(dir, 'apps/cli/package.json'), '{bad json', 'utf8')
      const badJson = findVendorArtifactIssues(dir, { platform: 'darwin', arch: 'arm64' })
      expect(badJson.missing.some(m => m.pkgDir === 'apps/cli' && m.reason.includes('JSON'))).toBe(true)

      // 4. Linux prebuild 子目录布局（bin/glibc/system.node）—— BUG-815 盲审发现非递归扫 bin/ 导致 Linux 假红
      const linuxDir = mkdtempSync(join(tmpdir(), 'vendor-artifacts-linux-'))
      try {
        writeJson(join(linuxDir, 'package.json'), { name: 'vendor-root', private: true })
        writeJson(join(linuxDir, 'native/system/packages/linux-x64/package.json'), {
          name: '@native/linux-x64',
          os: ['linux'],
          cpu: ['x64'],
        })
        writeJson(join(linuxDir, 'native/system/packages/linux-x64/prebuilds.json'), { platform: 'linux-x64' })
        mkdirSync(join(linuxDir, 'native/system/packages/linux-x64/bin/glibc'), { recursive: true })
        const missingLinux = findVendorArtifactIssues(linuxDir, { platform: 'linux', arch: 'x64' })
        expect(missingLinux.missing.map(m => `${m.pkgDir}:${m.field}`)).toEqual([
          'native/system/packages/linux-x64:native-bin',
        ])
        touch(join(linuxDir, 'native/system/packages/linux-x64/bin/glibc/system.node'))
        const okLinux = findVendorArtifactIssues(linuxDir, { platform: 'linux', arch: 'x64' })
        expect(okLinux.missing).toEqual([])
      } finally {
        rmSync(linuxDir, { recursive: true, force: true })
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('collectVendorBuildArtifactTargets 与 cacheGlobToRegExp 闭环核对 CI 定深缓存路径', () => {
    expect(isGeneratedVendorArtifactPath('vendor/im/core/lib/index.js')).toBe(true)
    expect(isGeneratedVendorArtifactPath('./packages/computer-use/cua-animations/native/bin/darwin-arm64/x')).toBe(true)
    expect(isGeneratedVendorArtifactPath('tsconfig.host.tsbuildinfo')).toBe(true)
    expect(isGeneratedVendorArtifactPath('.dsh-build/client-build-environment.json')).toBe(true)
    expect(isGeneratedVendorArtifactPath('packages/api/gateway/package.json')).toBe(false)

    expect(cacheGlobToRegExp('')).toBeNull()
    expect(cacheGlobToRegExp('# comment')).toBeNull()
    expect(cacheGlobToRegExp('!vendor/dsh/vendor/im')).toBeNull()
    expect(cacheGlobToRegExp('vendor/dsh/**/lib')).toBeNull()
    expect(cacheGlobToRegExp('other/dir/lib')).toBeNull()
    expect(cacheGlobToRegExp('vendor/dsh/')).toBeNull()
    expect(cacheGlobToRegExp('vendor/*/*/lib', '')?.test('vendor/im/core/lib/types/index.d.ts')).toBe(true)

    expect(collectVendorBuildArtifactTargets(join(ROOT, 'vendor/__missing_dsh__'))).toEqual([])
    expect(findUncoveredVendorCacheTargets([], ['vendor/dsh/lib'])).toEqual(['<empty-targets:fail-closed>'])
    expect(findUncoveredVendorCacheTargets(['vendor/im/core/lib/index.js'], ['# only comment'])).toEqual([
      'vendor/im/core/lib/index.js',
    ])

    const dir = mkdtempSync(join(tmpdir(), 'vendor-cache-closure-'))
    try {
      writeJson(join(dir, 'package.json'), { name: 'vendor-root', private: true })
      writeJson(join(dir, 'vendor/im/core/package.json'), {
        name: '@deepseek-ai/im-core',
        main: './lib/index.js',
        types: './lib/types/index.d.ts',
        exports: { '.': './lib/index.js', './package.json': './package.json' },
      })
      writeJson(join(dir, 'packages/util/flock/package.json'), {
        name: '@deepseek-ai/flock',
        exports: { '.': './lib/index.js' },
      })
      writeJson(join(dir, 'native/system/packages/darwin-arm64/package.json'), {
        name: '@native/darwin-arm64',
        os: ['darwin'],
        cpu: ['arm64'],
      })
      writeJson(join(dir, 'native/system/packages/darwin-arm64/prebuilds.json'), {
        binaries: [{ path: './bin/system.node' }],
      })
      writeJson(join(dir, 'native/system/packages/fallback/package.json'), {
        name: '@native/fallback',
        os: ['darwin'],
        cpu: ['arm64'],
      })
      writeJson(join(dir, 'native/system/packages/fallback/prebuilds.json'), { ok: true })
      mkdirSync(join(dir, 'apps/broken'), { recursive: true })
      writeFileSync(join(dir, 'apps/broken/package.json'), '{bad', 'utf8')

      const targets = collectVendorBuildArtifactTargets(dir, { platform: 'darwin', arch: 'arm64' })
      expect(targets).toEqual([
        'native/system/packages/darwin-arm64/bin/system.node',
        'native/system/packages/fallback/bin/addon.node',
        'packages/util/flock/lib/index.js',
        'vendor/im/core/lib/index.js',
        'vendor/im/core/lib/types/index.d.ts',
      ])
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }

    const vendorDir = join(ROOT, 'vendor/dsh')
    if (existsSync(join(vendorDir, 'apps/web/dist/index.html'))) {
      const realTargets = collectVendorBuildArtifactTargets(vendorDir, { platform: 'darwin', arch: 'arm64' })
      expect(realTargets.length).toBeGreaterThan(1000)
      const v2Lines = [
        'vendor/dsh/lib',
        'vendor/dsh/vendor/*/lib',
        'vendor/dsh/packages/*/*/lib',
        'vendor/dsh/apps/*/lib',
        'vendor/dsh/*.tsbuildinfo',
        'vendor/dsh/apps/web/dist',
        'vendor/dsh/.dsh-build',
        'vendor/dsh/native/system/packages/*/lib',
        'vendor/dsh/native/system/packages/*/bin',
      ]
      const v3Lines = [
        ...v2Lines,
        'vendor/dsh/vendor/*/*/lib',
        'vendor/dsh/packages/*/*/native/bin',
      ]
      expect(findUncoveredVendorCacheTargets(realTargets, v2Lines)).toContain('vendor/im/core/lib/index.js')
      expect(findUncoveredVendorCacheTargets(realTargets, v3Lines)).toEqual([])
    }
  })
})
