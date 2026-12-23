/**
 * 会话所属公司盘根的**唯一解析面**（2026-12-14，BUG-694 / 689 / 685 / 686 / 706 收家）。
 *
 * 为什么需要：DSH 允许 `session/create` 把 `cwd` 指到任意目录。此前工作区围栏、命令、
 * 启动策略、培养、事件锚点各自用「裸 `header.cwd`」或 `findCompanyWorkspaceRoot`（只要祖先有
 * `.dsh-company/` 就认）当公司盘根，于是：
 * - home / 仓库根会话被当成公司盘 → 可读凭据、可改仓库（BUG-694）；
 * - 公司盘子目录会话绕过高版本/损坏盘停写闸门（BUG-685 / 686 / 687）；
 * - 子目录自造 `.dsh-company` 劫持 presented 事件锚点（BUG-706）；
 * - 父目录的空 `.dsh-company` 把普通子项目放大成公司盘（BUG-689）。
 *
 * 判据（从严到宽，命中即返回）：
 * 1. `cwd` 是危险落点（`/`、OS home、系统临时根）→ 拒绝；
 * 2. `cwd` 自身或其最近带 `.dsh-company/bundle.json` 的盘根（若更外层祖先存在损坏或更高版本 manifest，则优先取最外层受阻根，BUG-826）；
 * 3. `cwd` 在 boot workspace 内 → boot 盘根（子目录会话锚回启动盘，BUG-676 的不可变锚点语义）；
 * 4. `cwd` 自身是**已初始化**公司盘（`.dsh-company/kb` 普通目录；兼容 bundle 前/合成盘）→ 自身；
 * 5. 其余 → `none`（调用方必须 fail-closed；不再回退任意 cwd）。
 *
 * 边界（不证明什么）：本模块只回答「哪个目录算盘根」，不判停写状态（写入口另过
 * `targetWorkspaceWriteBlockReason`）、不判 symlink 逃逸（路径消费方各自 `resolvePhysicalPath`）。
 */
import { dirname, join } from 'node:path'
import { isInside, plainFileProblem, readFileInsideState } from '../fs/safe-file.ts'
import { validateBundleManifestValue } from '../run-bundle/bundle-manifest-check.ts'
import { currentPackMetadata } from '../run-bundle/bundle-manifest.ts'
import { canonicalPath, hasSafeCompanyRoot } from '../run-bundle/paths.ts'
import { isDangerousRoot } from './dangerous-roots.ts'
import { RUN_BUNDLE_DIR } from '../../lib/shared/run-bundle-paths.ts'

/** 解析来源：session = cwd 自身/祖先；boot = 启动盘兜底；seed = 无 bundle 的已初始化盘；none = 盘外。 */
export type CompanyRootSource = 'session' | 'boot' | 'seed' | 'none'

export interface CompanyRootResolution {
  /** 可信公司盘根（规范路径）；`undefined` = 盘外/危险根，调用方必须 fail-closed。 */
  readonly root?: string
  readonly source: CompanyRootSource
  /** cwd 本身是否危险落点（`/`、OS home、系统临时根）。 */
  readonly dangerous: boolean
}

/** 目标是否是 root 内、非 symlink 的普通文件（复用 host/fs 的唯一安全读判据）。 */
function isUnsupportedOrUnparseableBundle(root: string): boolean {
  const read = readFileInsideState(root, join(root, RUN_BUNDLE_DIR, 'bundle.json'))
  if (read.kind !== 'text') return read.kind !== 'missing'
  try {
    const parsed: unknown = JSON.parse(read.text)
    // BUG-885：与 bundle-manifest.ts / safe-file.ts 同一判据——任何 !ok 且非 legacy 的 manifest 都是受阻根
    //（旧 blockedCodes 只认 5 个 code，missing-created-at / missing-pack / bad-run-bundle / pack-mismatch 漏）。
    const validation = validateBundleManifestValue(parsed, currentPackMetadata())
    return validation.unsupportedVersion !== undefined
      || (!validation.ok && validation.legacyVersion === undefined)
  } catch {
    return true
  }
}

/**
 * 从 `start` 向上找最近带 `.dsh-company/bundle.json` 的盘根（保留 BUG-757 独立子盘不遭正常父盘劫持）；
 * 若更外层祖先存在不可解析或更高版本 manifest（如 v: 99），则优先锚回最外层受阻根（BUG-826）。
 */
function findBundleRoot(start: string): string | undefined {
  let cursor = canonicalPath(start)
  let nearest: string | undefined
  let outermostBlocked: string | undefined
  while (cursor !== '' && !isDangerousRoot(cursor)) {
    const bundlePath = join(cursor, RUN_BUNDLE_DIR, 'bundle.json')
    if (plainFileProblem(cursor, bundlePath) !== 'missing') {
      if (nearest === undefined) nearest = cursor
      if (isUnsupportedOrUnparseableBundle(cursor)) outermostBlocked = cursor
    }
    const parent = dirname(cursor)
    if (parent === cursor) break
    cursor = parent
  }
  return outermostBlocked ?? nearest
}

/**
 * 从 `start` 向上找**最外层**已初始化公司盘根（`.dsh-company/kb` 或 `deliverables`）。
 * 取最外层而不是最近层：子目录自造的 `.dsh-company/kb` 不能把真盘的会话锚到自己
 * （BUG-706 / 685）。`includeSelf=false` 时跳过 start 自身。
 */
function findInitializedAncestor(start: string, includeSelf: boolean): string | undefined {
  let cursor = canonicalPath(start)
  let isSelf = true
  let outermost: string | undefined
  while (cursor !== '' && !isDangerousRoot(cursor)) {
    if ((includeSelf || !isSelf) && hasSafeCompanyRoot(cursor, false)) outermost = cursor
    isSelf = false
    const parent = dirname(cursor)
    if (parent === cursor) break
    cursor = parent
  }
  return outermost
}

/**
 * 解析会话所属公司盘根。
 * @param input.cwd - 会话不可变 `session.header.cwd`（不是可变 `workingDirectory`；BUG-154/676）。
 * @param input.bootWorkspace - 宿主启动盘根（可空；子目录会话的最后可信兜底）。
 */
export function resolveCompanySessionRoot(input: {
  readonly cwd?: string | undefined
  readonly bootWorkspace?: string | undefined
}): CompanyRootResolution {
  const boot = typeof input.bootWorkspace === 'string' && input.bootWorkspace.trim() !== ''
    ? canonicalPath(input.bootWorkspace)
    : undefined
  const bootUsable = boot !== undefined && !isDangerousRoot(boot)
  const rawCwd = typeof input.cwd === 'string' ? input.cwd.trim() : ''
  if (rawCwd === '') {
    return bootUsable ? { root: boot, source: 'boot', dangerous: false } : { source: 'none', dangerous: false }
  }
  if (isDangerousRoot(rawCwd)) return { source: 'none', dangerous: true }
  const cwd = canonicalPath(rawCwd)
  // boot 包含判定前置：启动盘的会话（含其任意子目录）永远锚回启动盘，子目录自造的
  // bundle.json/`.dsh-company/kb` 都不能改锚（BUG-685/706；bundle.json 是模型可写字节，
  // 不能让它压过启动盘身份）。
  if (bootUsable && isInside(boot, cwd)) return { root: boot, source: 'boot', dangerous: false }
  const bundleRoot = findBundleRoot(cwd)
  // 最外层已初始化盘（含自身）与最外层 bundle 根取真正更外层的祖先，
  // 防止内层自造 kb 或内层 bundle.json 劫持外层 v99/损坏根（BUG-706 / BUG-826）。
  const outermost = findInitializedAncestor(cwd, true)
  if (bundleRoot !== undefined && outermost !== undefined && bundleRoot !== outermost) {
    const outerWinner = isInside(bundleRoot, outermost) ? bundleRoot : outermost
    return { root: outerWinner, source: outerWinner === boot ? 'boot' : 'session', dangerous: false }
  }
  if (bundleRoot !== undefined) {
    return { root: bundleRoot, source: bundleRoot === boot ? 'boot' : 'session', dangerous: false }
  }
  // 无 bundle 的已初始化次盘（BUG-444/474/509）：子目录会话锚回**最外层**已初始化盘，
  // 不让子目录自造的 `.dsh-company/kb` 抢锚（BUG-706）；空 `.dsh-company/` 不算盘根（BUG-689）。
  if (outermost !== undefined && outermost !== cwd) return { root: outermost, source: 'session', dangerous: false }
  if (hasSafeCompanyRoot(cwd, true)) return { root: cwd, source: 'seed', dangerous: false }
  return { source: 'none', dangerous: false }
}
