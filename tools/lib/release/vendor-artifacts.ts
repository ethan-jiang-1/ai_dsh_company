/**
 * vendor/dsh 全工作区构建产物预检（纯 node:fs/node:path；zero child_process）。
 *
 * 背景：2026-12-13 S4 初版 `setup.ts --check` 仅查 12 个手工哨兵文件，而 `vendor/dsh` 含 390+ 工作区包
 * （含 Typert DTO / flock.js / 原生 prebuild `.node`）。CI 缓存半残或局部缺构建时会漏过 12 哨兵并在跑测试时才炸。
 * 本模块直接读取 `vendor/dsh` 下 `{packages,apps,vendor,native}` 所有工作区 `package.json`，核对其声明的入口、
 * 类型与平台匹配的 native prebuild 产物是否真实落盘；缺任意目标或扫描空集一律 fail-closed。
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'

export interface VendorArtifactIssue {
  readonly pkgDir: string
  readonly name: string
  readonly field: string
  readonly target: string
  readonly reason: string
}

export interface VendorArtifactsReport {
  readonly checked: number
  readonly pkgCount: number
  readonly missing: readonly VendorArtifactIssue[]
}

export interface VendorPlatformFilter {
  readonly platform?: NodeJS.Platform
  readonly arch?: string
}

export const VENDOR_WORKSPACE_ROOTS = ['packages', 'apps', 'vendor', 'native'] as const

const SKIP_DIRS = new Set(['node_modules', '.git', 'src', 'tests', 'test', 'fixtures', 'e2e', 'lib', 'dist', 'bin', 'coverage'])
const MAX_SCAN_DEPTH = 5

interface RawPackageManifest {
  readonly name?: unknown
  readonly main?: unknown
  readonly module?: unknown
  readonly types?: unknown
  readonly typings?: unknown
  readonly exports?: unknown
  readonly bin?: unknown
  readonly os?: unknown
  readonly cpu?: unknown
}

function walkPackageDirs(dir: string, depth: number, out: string[]): void {
  if (depth > MAX_SCAN_DEPTH || !existsSync(dir)) return
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory() || SKIP_DIRS.has(entry.name)) continue
    const sub = join(dir, entry.name)
    if (existsSync(join(sub, 'package.json'))) out.push(sub)
    walkPackageDirs(sub, depth + 1, out)
  }
}

/**
 * 枚举 `vendor/dsh` `{packages,apps,vendor,native}` 下全部带 `package.json` 的工作区目录。
 */
export function collectVendorPackageDirs(vendorDir: string): string[] {
  const dirs: string[] = []
  for (const rootName of VENDOR_WORKSPACE_ROOTS) {
    walkPackageDirs(join(vendorDir, rootName), 1, dirs)
  }
  return dirs.sort()
}

function matchesPlatformList(list: unknown, current: string): boolean {
  if (!Array.isArray(list) || list.length === 0) return true
  const strings = list.filter((item): item is string => typeof item === 'string' && item !== '')
  if (strings.length === 0) return true
  if (strings.includes(`!${current}`)) return false
  const allowed = strings.filter(item => !item.startsWith('!'))
  return allowed.length === 0 || allowed.includes(current)
}

function extractExportTargets(value: unknown, out: string[]): void {
  if (typeof value === 'string') {
    out.push(value)
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) extractExportTargets(item, out)
    return
  }
  if (value !== null && typeof value === 'object') {
    for (const nested of Object.values(value as Record<string, unknown>)) {
      extractExportTargets(nested, out)
    }
  }
}

function pushStringField(out: Array<{ field: string; target: string }>, field: string, value: unknown): void {
  if (typeof value === 'string' && value !== '') {
    out.push({ field, target: value })
  }
}

function collectManifestTargets(pkg: RawPackageManifest): Array<{ field: string; target: string }> {
  const targets: Array<{ field: string; target: string }> = []
  pushStringField(targets, 'main', pkg.main)
  pushStringField(targets, 'module', pkg.module)
  pushStringField(targets, 'types', pkg.types)
  pushStringField(targets, 'typings', pkg.typings)

  if (typeof pkg.exports === 'string') {
    targets.push({ field: 'exports', target: pkg.exports })
  } else if (pkg.exports !== null && typeof pkg.exports === 'object' && !Array.isArray(pkg.exports)) {
    for (const [subpath, condition] of Object.entries(pkg.exports as Record<string, unknown>)) {
      if (subpath.includes('*')) continue
      const extracted: string[] = []
      extractExportTargets(condition, extracted)
      const label = subpath.startsWith('.') ? `exports[${subpath}]` : `exports.${subpath}`
      for (const target of extracted) targets.push({ field: label, target })
    }
  }

  if (typeof pkg.bin === 'string') {
    targets.push({ field: 'bin', target: pkg.bin })
  } else if (pkg.bin !== null && typeof pkg.bin === 'object' && !Array.isArray(pkg.bin)) {
    for (const [cmd, target] of Object.entries(pkg.bin as Record<string, unknown>)) {
      pushStringField(targets, `bin[${cmd}]`, target)
    }
  }
  return targets
}

function hasNodeAddonRecursive(dir: string): boolean {
  if (!existsSync(dir)) return false
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      if (hasNodeAddonRecursive(fullPath)) return true
    } else if (entry.name.endsWith('.node')) {
      return true
    }
  }
  return false
}

function checkPrebuildAddon(relPkgDir: string, pkgName: string, pkgDir: string): VendorArtifactIssue[] {
  const manifestPath = join(pkgDir, 'prebuilds.json')
  if (!existsSync(manifestPath)) return []
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(manifestPath, 'utf8'))
  } catch (error) {
    return [{
      pkgDir: relPkgDir,
      name: pkgName,
      field: 'prebuilds.json',
      target: 'prebuilds.json',
      reason: `prebuilds.json 解析失败：${error instanceof Error ? error.message : String(error)}`,
    }]
  }
  const binaries = (raw as { readonly binaries?: unknown } | null)?.binaries
  if (!Array.isArray(binaries)) {
    if (hasNodeAddonRecursive(join(pkgDir, 'bin'))) return []
    return [{
      pkgDir: relPkgDir,
      name: pkgName,
      field: 'native-bin',
      target: 'bin/*.node',
      reason: '缺少 native prebuild `.node` 二进制',
    }]
  }
  const issues: VendorArtifactIssue[] = []
  for (const binary of binaries) {
    const path = (binary as { readonly path?: unknown } | null)?.path
    if (typeof path !== 'string' || path === '' || !existsSync(join(pkgDir, path))) {
      issues.push({
        pkgDir: relPkgDir,
        name: pkgName,
        field: 'native-bin',
        target: typeof path === 'string' ? path : 'binaries[*].path',
        reason: '缺少 prebuilds.json 声明的 native 二进制',
      })
    }
  }
  return issues
}

function checkSinglePackage(
  vendorDir: string,
  pkgDir: string,
  platform: NodeJS.Platform,
  arch: string,
): { checked: number; issues: VendorArtifactIssue[] } {
  const relPkgDir = relative(vendorDir, pkgDir) || '.'
  let pkg: RawPackageManifest
  try {
    pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8')) as RawPackageManifest
  } catch (error) {
    return {
      checked: 0,
      issues: [{
        pkgDir: relPkgDir,
        name: relPkgDir,
        field: 'package.json',
        target: 'package.json',
        reason: `JSON 解析失败：${error instanceof Error ? error.message : String(error)}`,
      }],
    }
  }

  const pkgName = typeof pkg.name === 'string' && pkg.name !== '' ? pkg.name : relPkgDir
  if (!matchesPlatformList(pkg.os, platform) || !matchesPlatformList(pkg.cpu, arch)) {
    return { checked: 0, issues: [] }
  }

  const issues: VendorArtifactIssue[] = []
  const prebuildIssues = checkPrebuildAddon(relPkgDir, pkgName, pkgDir)
  issues.push(...prebuildIssues)

  let checked = prebuildIssues.length === 0 && existsSync(join(pkgDir, 'prebuilds.json')) ? 1 : 0
  for (const { field, target } of collectManifestTargets(pkg)) {
    const clean = (target.split(/[?#]/)[0] ?? '').trim()
    if (clean === '' || clean.includes('*') || clean.startsWith('node:')) continue
    checked += 1
    if (!existsSync(resolve(pkgDir, clean))) {
      issues.push({
        pkgDir: relPkgDir,
        name: pkgName,
        field,
        target: clean,
        reason: '声明产物文件缺失',
      })
    }
  }
  return { checked, issues }
}

/**
 * 扫描 `vendor/dsh` 全工作区包，验证运行时入口、类型声明与当前平台的 native `.node` 产物完整落盘。
 * 扫描空集、目录缺失或任一产物缺失一律 fail-closed（返回非空 `missing`）。
 */
export function findVendorArtifactIssues(
  vendorDir: string,
  filter: VendorPlatformFilter = {},
): VendorArtifactsReport {
  if (!existsSync(vendorDir) || !existsSync(join(vendorDir, 'package.json'))) {
    return {
      checked: 0,
      pkgCount: 0,
      missing: [{
        pkgDir: '.',
        name: '(vendor)',
        field: 'package.json',
        target: 'package.json',
        reason: 'vendor/dsh 目录或根 package.json 缺失',
      }],
    }
  }

  const platform = filter.platform ?? process.platform
  const arch = filter.arch ?? process.arch
  const pkgDirs = collectVendorPackageDirs(vendorDir)
  const missing: VendorArtifactIssue[] = []
  let checked = 0

  for (const pkgDir of pkgDirs) {
    const result = checkSinglePackage(vendorDir, pkgDir, platform, arch)
    checked += result.checked
    missing.push(...result.issues)
  }

  if (checked === 0 && missing.length === 0) {
    missing.push({
      pkgDir: '.',
      name: '(vendor)',
      field: 'artifacts',
      target: '.',
      reason: '未扫描到任何 vendor 包导出产物（fail-closed）',
    })
  }

  return { checked, pkgCount: pkgDirs.length, missing }
}

export function formatVendorArtifactIssues(report: VendorArtifactsReport, maxLines = 15): string {
  const shown = report.missing.slice(0, maxLines)
  const lines = shown.map(item => `  - ${item.pkgDir} (${item.field}: ${item.target}) — ${item.reason}`)
  if (report.missing.length > shown.length) {
    lines.push(`  ... 其余 ${String(report.missing.length - shown.length)} 项省略`)
  }
  return lines.join('\n')
}
