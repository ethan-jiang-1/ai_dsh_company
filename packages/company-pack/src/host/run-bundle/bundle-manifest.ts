/**
 * run bundle 身份（2026-11-01 v3）。
 *
 * 形状：
 * - `<workspace>/.dsh-company/bundle.json`；
 * - v3 只记 `id / createdAt / pack / runBundle.schema`；不再记手册目标或骨架哈希
 *   （手册/模板是只读 pack 内容，不属于 run bundle 身份）；
 * - v2 身份可原地升 v3：保留 id/createdAt，旧文件备份 `bundle.v2.json`；
 * - v3 身份遇 pack 版本变化：保留 id/createdAt，旧字节备份 `bundle.json.v3-<oldVersion>.bak`；
 * - home 留一份 `company/identity/<id>.json` 恢复备份；
 * - manifest 在 workspace 是**模型可写**的 host-owned 约定，不是防篡改边界。
 *
 * 本模块只做纯事；调用方接住错误，apply 期不抛。
 */
import { isRelativeEscape } from '../../lib/shared/path-sanitize.ts'
import { assertCompanyWritesAllowed, companyWriteBlockReason } from './write-gate.ts'
import { companyFileProblem, readCompanyFile, writeCompanyAtomic, ensureCompanyRoot } from './company-root.ts'
import { randomUUID } from 'node:crypto'
import {
  constants,
  copyFileSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import { dirname, isAbsolute, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { isRecord } from '../../lib/shared/guards.ts'
import { RUN_BUNDLE_REL } from './run-bundle.ts'
import { appendRotatingLine } from '../logging/rotating-log.ts'
import {
  BUNDLE_MANIFEST_VERSION,
  isSafeBundleId,
  validateBundleManifestValue,
} from './bundle-manifest-check.ts'

export { BUNDLE_MANIFEST_VERSION, isSafeBundleId }
const BUNDLE_MANIFEST_REL = RUN_BUNDLE_REL.manifest
const BUNDLE_UPGRADE_LOG = `${RUN_BUNDLE_REL.logs}/company-pack-upgrade.log`
const BUNDLE_IDENTITY_DIR = 'company/identity'

/** manifest 的绝对路径（`<workspace>/.dsh-company/bundle.json`）。 */
export const bundleManifestPath = (workspace: string): string => join(workspace, BUNDLE_MANIFEST_REL)

/** home 身份备份路径；不安全 id 直接拒绝，结果必须仍在 `company/identity/` 下。 */
export const identityBackupPath = (dshHome: string, id: string): string => {
  if (!isSafeBundleId(id)) throw new Error(`不安全的 bundle id：${JSON.stringify(id)}`)
  const root = join(dshHome, BUNDLE_IDENTITY_DIR)
  const target = join(root, `${id}.json`)
  const rel = relative(root, target)
  if (isRelativeEscape(rel) || isAbsolute(rel)) throw new Error(`bundle id 穿出身份目录：${JSON.stringify(id)}`)
  return target
}

/** 基部升级日志（workspace 内、按次追加）；写闸阻塞、冻结盘或目标是 symlink/目录/越界时跳过。 */
export function appendUpgradeLog(workspace: string, message: string): void {
  // BUG-1026：遵守全局写闸与目标盘 manifest 只读冻结保护，零磁盘副作用。
  if (companyWriteBlockReason() !== null || targetWorkspaceWriteBlockReason(workspace) !== null) return
  if (companyFileProblem(workspace, BUNDLE_UPGRADE_LOG) === 'unsafe') return
  appendRotatingLine(join(workspace, BUNDLE_UPGRADE_LOG), `${new Date().toISOString()} ${message}\n`)
}

export interface PackMetadata {
  readonly name: string
  readonly version: string
}

export interface BundleManifest {
  readonly v: typeof BUNDLE_MANIFEST_VERSION
  readonly id: string
  readonly createdAt: string
  readonly pack: PackMetadata
  readonly runBundle: { readonly schema: 1 }
}

export interface ManifestPlan {
  readonly path: string
  readonly manifest: BundleManifest
  readonly backupPath: string
  readonly action: 'create' | 'skip' | 'upgrade'
  readonly legacyPath?: string
  /** v3 版本升级时旧字节的去处（`bundle.json.v3-<oldVersion>.bak`）；v2 仍用 `legacyPath`。 */
  readonly previousVersionPath?: string
  readonly error?: string
}

const VERSION_LABEL_MAX = 64

/**
 * 升 v3 后旧版本的备份路径：`bundle.json.v3-<oldVersion>.bak`（BUG-279）。
 *
 * `oldVersion` 来自盘上 manifest（workspace 是模型可写面），必须当不可信输入：
 * 只留 `[0-9A-Za-z._-]`、折叠点段/连字符、夹掉首尾、截断；清空则落固定名
 * `bundle.json.v3-prev.bak`。结果始终是 `path` 同目录的单段文件名。
 */
function versionBackupPath(path: string, oldVersion: string): string {
  const label = oldVersion
    .replace(/[^0-9A-Za-z._-]+/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/-{2,}/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
    .slice(0, VERSION_LABEL_MAX)
  return label === '' ? `${path}.v3-prev.bak` : `${path}.v3-${label}.bak`
}

/** 同目录临时文件 + rename：崩溃时要么旧文件、要么新文件，不留半截。 */
function atomicWriteFile(path: string, data: string): void {
  const temporary = `${path}.${String(process.pid)}.${String(Date.now())}.${randomUUID()}.tmp`
  try {
    writeFileSync(temporary, data, { flag: 'wx' })
    renameSync(temporary, path)
  } catch (error) {
    try { unlinkSync(temporary) } catch { /* intentional-fallback: temp file may already be renamed or uncreated before rethrowing */ }
    throw error
  }
}

const MISSING_PACK_META_ZH = 'pack package.json 缺 name/version：'

/** 从本模块位置读当前 pack 的 name/version（boot 对账用）。 */
export function currentPackMetadata(moduleUrl: string = import.meta.url): PackMetadata {
  // 源码模块在 src/host/run-bundle（../../../=包根），bundled 后在 lib/index.js（../=包根）。
  for (const rel of ['../package.json', '../../../package.json']) {
    const path = fileURLToPath(new URL(rel, moduleUrl))
    if (!existsSync(path)) continue
    const pkg = JSON.parse(readFileSync(path, 'utf8')) as { name?: unknown; version?: unknown }
    if (typeof pkg.name !== 'string' || typeof pkg.version !== 'string') throw new Error(`${MISSING_PACK_META_ZH}${path}`)
    return { name: pkg.name, version: pkg.version }
  }
  throw new Error('pack package.json 不在模块附近')
}

/** 读 `<pack>/package.json` 的 name/version。 */
export function resolvePackMetadata(moduleUrl: string): PackMetadata {
  const path = fileURLToPath(new URL('../package.json', moduleUrl))
  const pkg = JSON.parse(readFileSync(path, 'utf8')) as { name?: unknown; version?: unknown }
  if (typeof pkg.name !== 'string' || typeof pkg.version !== 'string') {
    throw new Error(`${MISSING_PACK_META_ZH}${path}`)
  }
  return { name: pkg.name, version: pkg.version }
}

/** 写 home 身份备份（workspace manifest 的恢复副本；不是第二权威）。 */
function writeIdentityBackup(backupPath: string, manifest: BundleManifest): void {
  mkdirSync(dirname(backupPath), { recursive: true })
  atomicWriteFile(backupPath, `${JSON.stringify(manifest, null, 2)}\n`)
}

export type BundleManifestState =
  | { readonly status: 'missing'; readonly path: string }
  | { readonly status: 'corrupt'; readonly path: string; readonly error: string }
  | { readonly status: 'unsupported'; readonly path: string; readonly version: number; readonly error: string }
  | { readonly status: 'legacy'; readonly path: string; readonly version: 2; readonly manifest: { readonly id?: unknown; readonly createdAt?: unknown; readonly pack?: unknown } }
  | { readonly status: 'ok'; readonly path: string; readonly manifest: BundleManifest }

export interface TargetWorkspaceWriteBlock {
  readonly status: 'corrupt' | 'unsupported'
  readonly zh: string
  readonly en: string
}

/**
 * 检查目标工作区的 `.dsh-company/bundle.json` 是否处于禁写态（损坏/不安全或更高版本）。
 * `ok`、`missing`（未初始化合成测试盘或首启前）与 `legacy`（可就地升级的 v2）均返回 `null`。
 * 返回文案不含主机绝对路径，供跨工作区写入口统一复用（BUG-677 / BUG-680）。
 */
export function targetWorkspaceWriteBlockReason(
  workspace: string,
  moduleUrl: string = import.meta.url,
): TargetWorkspaceWriteBlock | null {
  if (workspace.trim() === '') return null
  const state = readBundleManifestState(workspace, currentPackMetadata(moduleUrl))
  if (state.status === 'corrupt') {
    return {
      status: 'corrupt',
      zh: '目标工作区的 .dsh-company/bundle.json 损坏或路径不安全，已暂停写入以防误覆盖',
      en: 'target workspace .dsh-company/bundle.json is corrupt or unsafe; writes are paused to prevent clobbering',
    }
  }
  if (state.status === 'unsupported') {
    return {
      status: 'unsupported',
      zh: `.dsh-company/bundle.json v${String(state.version)}（${state.error}）`,
      en: `target workspace .dsh-company/bundle.json version (v${String(state.version)}) is newer than supported v${String(BUNDLE_MANIFEST_VERSION)}; writes are paused to prevent downgrade corruption`,
    }
  }
  return null
}

interface ManifestValidation {
  readonly ok: boolean
  readonly manifest?: BundleManifest
  readonly error?: string
  readonly unsupportedVersion?: number
  readonly legacyVersion?: number
}

/** 校验 v3 身份形状；委托纯叶子模块 `bundle-manifest-check.ts` 并映射为既有中文错误文（BUG-256）。 */
function validateBundleManifest(value: unknown, expectedPack?: PackMetadata): ManifestValidation {
  const result = validateBundleManifestValue(value, expectedPack)
  if (result.ok) return result
  switch (result.code) {
    case 'not-object': return { ...result, error: '不是对象' }
    case 'bad-version': return { ...result, error: `v 不是正整数（${String(result.versionDetail)}）` }
    case 'unsupported-version': return { ...result, error: `manifest 版本 ${String(result.unsupportedVersion)} 高于本包支持的 ${String(BUNDLE_MANIFEST_VERSION)}` }
    case 'legacy-v2': return { ...result, error: 'v2 身份待原地升级' }
    case 'unsupported-exact-version': return { ...result, error: `不支持的 manifest 版本 ${String(result.versionDetail)}` }
    case 'bad-id': return { ...result, error: 'id 缺失或不是安全的单段文件名' }
    case 'missing-created-at': return { ...result, error: 'createdAt 缺失' }
    case 'bad-created-at': return { ...result, error: 'createdAt 不是 ISO 往返日期' }
    case 'missing-pack': return { ...result, error: 'pack.name/pack.version 缺失' }
    case 'pack-mismatch': return { ...result, error: `pack 名称不匹配（manifest ${result.manifestPackLabel ?? ''}；当前 ${result.expectedPackLabel ?? ''}）` }
    case 'bad-run-bundle': return { ...result, error: 'runBundle.schema 缺失或不是 1' }
    default: return result
  }
}

/** 读 manifest 状态；不存在/坏/更高版本/legacy 分开报。 */
export function readBundleManifestState(workspace: string, expectedPack?: PackMetadata): BundleManifestState {
  const path = bundleManifestPath(workspace)
  const read = readCompanyFile(workspace, BUNDLE_MANIFEST_REL)
  if (read.kind === 'missing') return { status: 'missing', path }
  if (read.kind === 'unsafe') return { status: 'corrupt', path, error: 'bundle.json 路径不安全（symlink/目录/越界）' }
  try {
    const raw: unknown = JSON.parse(read.text)
    const validation = validateBundleManifest(raw, expectedPack)
    if (validation.unsupportedVersion !== undefined) {
      return {
        status: 'unsupported',
        path,
        version: validation.unsupportedVersion,
        error: validation.error ?? 'unsupported',
      }
    }
    if (validation.legacyVersion === 2) {
      const legacy = isRecord(raw) ? raw : {}
      return { status: 'legacy', path, version: 2, manifest: legacy }
    }
    if (!validation.ok || validation.manifest === undefined) {
      return { status: 'corrupt', path, error: validation.error ?? 'invalid' }
    }
    return { status: 'ok', path, manifest: validation.manifest }
  } catch (error) {
    return { status: 'corrupt', path, error: (error as Error).message }
  }
}

/**
 * 生成 manifest 计划（只读；不写盘）。
 * - 无文件：create，新 id；
 * - v3 有效：skip；pack 版本变化：upgrade，旧字节备份 `bundle.json.v3-<oldVersion>.bak`；
 * - v2 legacy：upgrade，保留 id/createdAt（缺失则新生成），旧文件备份；
 * - 坏/更高版本：skip + error（调用方告警，不覆盖）。
 */
export function planBundleManifest(options: {
  readonly dshHome: string
  readonly workspace: string
  readonly pack: PackMetadata
  readonly now?: Date
  readonly id?: string
}): ManifestPlan {
  const path = bundleManifestPath(options.workspace)
  const state = readBundleManifestState(options.workspace, options.pack)
  if (options.id !== undefined && !isSafeBundleId(options.id)) {
    return {
      path,
      manifest: {
        v: BUNDLE_MANIFEST_VERSION,
        id: `bundle-${randomUUID()}`,
        createdAt: (options.now ?? new Date()).toISOString(),
        pack: options.pack,
        runBundle: { schema: 1 },
      },
      backupPath: '',
      action: 'skip',
      error: '调用方给的 bundle id 不安全（拒绝当路径组件）',
    }
  }
  if (state.status === 'ok') {
    if (state.manifest.pack.version !== options.pack.version) {
      // 升级 = 安装新版 pack 后重启；pack 字段只是「创建此状态的版本」，不能因此判 corrupt。
      return {
        path,
        manifest: { ...state.manifest, pack: options.pack },
        backupPath: identityBackupPath(options.dshHome, state.manifest.id),
        previousVersionPath: versionBackupPath(path, state.manifest.pack.version),
        action: 'upgrade',
      }
    }
    return {
      path,
      manifest: state.manifest,
      backupPath: identityBackupPath(options.dshHome, state.manifest.id),
      action: 'skip',
    }
  }
  if (state.status === 'corrupt' || state.status === 'unsupported') {
    return {
      path,
      manifest: {
        v: BUNDLE_MANIFEST_VERSION,
        id: options.id ?? `bundle-${randomUUID()}`,
        createdAt: (options.now ?? new Date()).toISOString(),
        pack: options.pack,
        runBundle: { schema: 1 },
      },
      backupPath: '',
      action: 'skip',
      error: state.error,
    }
  }
  const legacy = state.status === 'legacy' ? state.manifest : undefined
  // v2 legacy 的 id 若不符合目标域（大写/空格/../…），生成新 id 并保留旧 manifest 备份，不原样带进 v3。
  const legacyId = legacy?.id
  const id = options.id
    ?? (isSafeBundleId(legacyId) ? legacyId : `bundle-${randomUUID()}`)
  const legacyCreatedAt = typeof legacy?.createdAt === 'string' ? legacy.createdAt : ''
  const legacyDate = new Date(legacyCreatedAt)
  const createdAt = legacyCreatedAt.trim() !== '' && !Number.isNaN(legacyDate.getTime()) && legacyDate.toISOString() === legacyCreatedAt
    ? legacyCreatedAt
    : (options.now ?? new Date()).toISOString()
  const manifest: BundleManifest = {
    v: BUNDLE_MANIFEST_VERSION,
    id,
    createdAt,
    pack: options.pack,
    runBundle: { schema: 1 },
  }
  return {
    path,
    manifest,
    backupPath: identityBackupPath(options.dshHome, id),
    action: state.status === 'legacy' ? 'upgrade' : 'create',
    ...(state.status === 'legacy' ? { legacyPath: `${path}.v2.bak` } : {}),
  }
}

/** 执行计划：创建/升级；v2 旧文件与 v3 版本升级旧字节各自备份；身份备份；绝不覆盖有效 v3。 */
export function writeBundleManifest(
  plan: ManifestPlan,
  _deps: { readonly link?: typeof linkSync } = {},
): { created: boolean; skipped: boolean; upgraded: boolean; fallback?: 'wx' } {
  assertCompanyWritesAllowed()
  if (plan.error !== undefined || plan.action === 'skip') {
    return { created: false, skipped: true, upgraded: false }
  }
  const workspace = dirname(dirname(plan.path))
  ensureCompanyRoot(workspace, { create: true })
  if (plan.action === 'create' && existsSync(plan.path)) return { created: false, skipped: true, upgraded: false }
  const stalePath = plan.legacyPath ?? plan.previousVersionPath
  if (plan.action === 'upgrade' && stalePath !== undefined && existsSync(plan.path)) {
    try {
      // BUG-1025 + BUG-1063：保留原 bundle.json 的同时绝不跟随源/目标软链覆写宿主机文件。
      const srcInfo = lstatSync(plan.path)
      let staleSafe = true
      try {
        const staleInfo = lstatSync(stalePath)
        staleSafe = !staleInfo.isSymbolicLink() && staleInfo.isFile()
      } catch (err) {
        if ((err as NodeJS.ErrnoException).code !== 'ENOENT') staleSafe = false
      }
      if (!srcInfo.isSymbolicLink() && srcInfo.isFile() && staleSafe) {
        const backupTmp = `${stalePath}.${String(process.pid)}.${randomUUID().slice(0, 8)}.tmp`
        try {
          copyFileSync(plan.path, backupTmp, constants.COPYFILE_EXCL)
          renameSync(backupTmp, stalePath)
        } catch {
          try { unlinkSync(backupTmp) } catch { /* intentional-fallback: cleanup temp backup */ }
        }
      }
    } catch { /* intentional-fallback: backup copy is best-effort; atomic write proceeds safely */ }
  }
  writeCompanyAtomic(workspace, BUNDLE_MANIFEST_REL, `${JSON.stringify(plan.manifest, null, 2)}\n`)
  writeIdentityBackup(plan.backupPath, plan.manifest)
  return { created: plan.action === 'create', skipped: false, upgraded: plan.action === 'upgrade' }
}
