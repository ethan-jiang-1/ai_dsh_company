/**
 * 培养存储层 host 面（2026-10-15 安全加固轮落地；2026-10-16 自 `cultivation.ts` 拆出）：
 * 记录目录与方法层的全部文件操作，承载路径安全判据。
 *
 * 威胁模型（如实声明）：单进程、无对抗性并发改动——check-then-use 竞态不声称免疫。
 * 信任锚：配置的 profile 根之上的路径段、会话 cwd 之上的路径段视为可信；本模块校验
 * 自己拥有的每个组件（培养目录 / 记录目录 / 方法层根 / 角色方法目录 / 方法目录 / 记录文件）。
 *
 * 安全不变量：
 * - 记录 id 只拒路径语义（分隔符 / 绝对路径 / 盘符 / 点段 / NUL / 超长），legacy 任意非路径 id 继续可读；
 * - symlink 组件一律拒绝（读 / 写 / 枚举 / 删除各路径都先 lstat 判普通文件或目录）；
 * - 新建文件用同目录 temp + `link` 独占发布——既有文件零覆盖；记录改写用 sibling-temp + `rename` 原子替换；
 * - 方法目录独占 `mkdir` 占位；碰撞返回未安装且不改动既有文件。
 *
 * keyless 判据 = `tests/host/cultivation/cultivation-maintenance.spec.ts` 与 `revoke-journal.spec.ts`（命令行为经 `CultivationStorage` 观察同一面）。
 */
import { plainDirectoryProblem } from '../fs/safe-file.ts'
import { assertCompanyWritesAllowed } from '../run-bundle/write-gate.ts'
import { ensureCompanyDir } from '../run-bundle/company-root.ts'
import {
  constants,
  copyFileSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs'
import type { Dirent } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { dirname, isAbsolute, join, relative, sep, win32 } from 'node:path'
import {
  CULTIVATION_ROLES,
  parseRecord,
  recordStampOf,
  recordText,
  type CultivationRecord,
} from '../../lib/cultivation/cultivation.ts'
import { splitFrontmatter } from '../../lib/docs/markdown-shape.ts'
import { RUN_BUNDLE_DIR } from '../../lib/shared/run-bundle-paths.ts'

/** 名册集合（提案目标必须是六高管角色）。 */
export const ROSTER = new Set<string>(CULTIVATION_ROLES)

/** 方法 slug 合法形状（skill 目录名安全；中文期望走默认 slug = method-<recordId>）。 */
// BUG-709：与 vendor skill loader 的 kebab 文法对齐（首字符字母、单连字符、≤64），
// 并避免纯数字/布尔 slug 在 YAML frontmatter 里被解析成 number/boolean。
/** 迁移遇到 symlink 组件的统一告警（同一句只留一个字面量）。 */
const MIGRATION_SYMLINK_REJECTED = '：目录是 symlink，已拒绝迁移'

// 2026-12-14（BUG-709 复核）：与 vendor `SKILL_NAME` 同文法（首字符可数字、单连字符），
// 额外排除 YAML 保留布尔词与纯数字（`name: 123`/`true` 会被 YAML 解析成非字符串），并保留 64 字符上限。
export const SLUG_RE = /^(?!(?:true|false|yes|no|on|off|null|\d+)$)(?=.{1,64}$)[a-z0-9]+(?:-[a-z0-9]+)*$/

/** Record IDs may be legacy text, but never a path, drive prefix, or dot segment. */
export function isSafeRecordId(id: string): boolean {
  return id !== '' && id.length <= 128 && id !== '.' && id !== '..'
    && !id.includes('/') && !id.includes('\\') && !id.includes('\0') && !id.includes(':')
    && !isAbsolute(id) && !win32.isAbsolute(id)
}

/** 记录 id：时间戳 + 短随机（文件名倒序 ≈ 最新在前）。 */
export function newRecordId(now = new Date()): string {
  const pad = (n: number): string => String(n).padStart(2, '0')
  const rand = Math.random().toString(36).slice(2, 6)
  return `${String(now.getFullYear())}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}-${rand}`
}

export class UnsafeCultivationPathError extends Error {
  /** 英文原话（命令面按 locale 选，BUG-326）。 */
  readonly messageEn: string
  constructor(path: string) {
    super(`拒绝不安全的培养路径：${path}`)
    this.name = 'UnsafeCultivationPathError'
    this.messageEn = `Refusing an unsafe cultivation path: ${path}`
  }
}

/** Return null only when a path component is absent; propagate other filesystem failures. */
function lstatOrNull(path: string): NonNullable<ReturnType<typeof lstatSync>> | null {
  try {
    return lstatSync(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

/** Require a real directory at this app-owned path component; never accept a symlink. */
/** 路径若在公司盘内，逐级证明 `.dsh-company` 根与父目录不是 symlink（BUG-149/BUG-497）。 */
function assertCompanyResidency(path: string, create = true): void {
  const marker = `${sep}${RUN_BUNDLE_DIR}${sep}`
  // BUG-951：使用 lastIndexOf 定位最内层工作区 .dsh-company，避免祖先目录含同名段时误截根。
  const index = path.lastIndexOf(marker)
  if (index < 0) return
  const workspace = path.slice(0, index)
  ensureCompanyDir(workspace, relative(join(workspace, RUN_BUNDLE_DIR), dirname(path)), { create })
}

function ensureDirectory(path: string): void {
  assertCompanyResidency(path)
  let info = lstatOrNull(path)
  if (info === null) {
    mkdirSync(path, { recursive: true })
    info = lstatOrNull(path)
  }
  if (info === null || info.isSymbolicLink() || !info.isDirectory()) throw new UnsafeCultivationPathError(path)
}

/** The configured profile root is trusted; all role/slug components below it are checked individually. */
function ensureMethodRoot(root: string): void {
  assertCompanyResidency(root)
  let info = lstatOrNull(root)
  if (info === null) {
    mkdirSync(root, { recursive: true })
    info = lstatOrNull(root)
  }
  if (info === null || info.isSymbolicLink() || !info.isDirectory()) throw new UnsafeCultivationPathError(root)
}

/** 旧 profile 方法层 → 公司级根的一次性迁移标记（skill loader 忽略非 .md 文件）。 */
export const METHOD_MIGRATION_MARKER = '.migrated'

/** 一次方法层迁移的结果（host 日志与测试共用）。 */
export interface MethodMigrationResult {
  readonly copied: readonly string[]
  readonly conflicts: readonly string[]
  /** 因目标域不合法而隔离到 `.legacy-invalid/` 的旧 slug。 */
  readonly invalid: readonly string[]
  readonly warnings: readonly string[]
  readonly skipped: boolean
}

/**
 * 把 `<DSH_HOME>/profiles/<p>/company-cultivation/<role>/<slug>/SKILL.md` 迁到公司级根
 * （2026-10-28 M3）。只读旧文件、不删；新根已有且内容不同时，旧版本落 `.legacy/<profile>/`
 * （不是 SKILL.md，不会被 skill loader 当技能）并记 conflict。marker 保证幂等。
 * @param dshHome - DSH home。
 * @param methodRoot - 新的公司级方法根。
 * @param now - 时钟（marker 用）。
 */
export function migrateLegacyMethodLayers(
  dshHome: string,
  methodRoot: string,
  now: Date = new Date(),
): MethodMigrationResult {
  const result = { copied: [] as string[], conflicts: [] as string[], invalid: [] as string[], warnings: [] as string[], skipped: false }
  // BUG-1091：迁移入口遵守全局写闸，写闸封锁时零副作用抛错。
  assertCompanyWritesAllowed()
  if (existsSync(join(methodRoot, METHOD_MIGRATION_MARKER))) return { ...result, skipped: true }
  ensureMethodRoot(methodRoot)
  const profilesDir = join(dshHome, 'profiles')
  let profiles: Dirent[] = []
  try {
    profiles = readdirSync(profilesDir, { withFileTypes: true })
  } catch { /* intentional-fallback: 没有 profiles 目录即无旧方法 */ }
  for (const profile of profiles.filter(entry => entry.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    const legacyRoot = join(profilesDir, profile.name, 'company-cultivation')
    let roles: Dirent[] = []
    try {
      roles = readdirSync(legacyRoot, { withFileTypes: true })
    } catch { continue }
    for (const role of roles.filter(entry => entry.isDirectory() && ROSTER.has(entry.name))) {
      const roleRoot = join(legacyRoot, role.name)
      // BUG-708：旧目录任一层是 symlink 都不得跟随写出方法根之外。
      const roleInfo = lstatOrNull(roleRoot)
      if (roleInfo === null || roleInfo.isSymbolicLink() || !roleInfo.isDirectory()) continue
      let slugs: Dirent[] = []
      try {
        slugs = readdirSync(roleRoot, { withFileTypes: true })
      } catch { continue }
      for (const slug of slugs.filter(entry => entry.isDirectory())) {
        const slugDir = join(roleRoot, slug.name)
        const slugInfo = lstatOrNull(slugDir)
        if (slugInfo === null || slugInfo.isSymbolicLink() || !slugInfo.isDirectory()) {
          result.invalid.push(`${role.name}/${slug.name}`)
          result.warnings.push(`${role.name}/${slug.name}${MIGRATION_SYMLINK_REJECTED}`)
          continue
        }
        const source = join(slugDir, 'SKILL.md')
        const sourceInfo = lstatOrNull(source)
        if (sourceInfo === null || sourceInfo.isSymbolicLink() || !sourceInfo.isFile()) continue
        // BUG-708 复核：目标方法层的角色目录 / slug 目录 / 隔离与备份目录任一是 symlink，
        // 都在**任何写入之前**拒绝（含 `.legacy-invalid` 与 `.legacy` 两条隔离通道）。
        const destRoleDir = join(methodRoot, role.name)
        const destDir = join(destRoleDir, slug.name)
        const destRoleInfo = lstatOrNull(destRoleDir)
        const destDirInfo = lstatOrNull(destDir)
        const unsafeDest = destRoleInfo?.isSymbolicLink() === true
          || destDirInfo?.isSymbolicLink() === true
          || lstatOrNull(join(destRoleDir, '.legacy-invalid'))?.isSymbolicLink() === true
          || lstatOrNull(join(destRoleDir, '.legacy-invalid', profile.name))?.isSymbolicLink() === true
          || lstatOrNull(join(destRoleDir, '.legacy'))?.isSymbolicLink() === true
          || lstatOrNull(join(destRoleDir, '.legacy', profile.name))?.isSymbolicLink() === true
        if (unsafeDest) {
          result.invalid.push(`${role.name}/${slug.name}`)
          result.warnings.push(`${role.name}/${slug.name}${MIGRATION_SYMLINK_REJECTED}`)
          continue
        }
        const text = readFileSync(source, 'utf8')
        if (!SLUG_RE.test(slug.name)) {
          // 旧格式允许自由目录名；目标域有 slug 约束。非法项不进方法根（否则可见但删不掉），
          // 落到 `.legacy-invalid/<profile>/` 作证据，并在迁移结果里点名（BUG-093）。
          const quarantine = join(methodRoot, role.name, '.legacy-invalid', profile.name, `${slug.name}.md`)
          try {
            mkdirSync(dirname(quarantine), { recursive: true })
            copyFileSync(source, quarantine, constants.COPYFILE_EXCL)
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
          }
          result.invalid.push(`${role.name}/${slug.name}`)
          result.warnings.push(`${role.name}/${slug.name}：slug 不合法（隔离到 .legacy-invalid/${profile.name}/，不进方法根）`)
          continue
        }
        const dest = join(destDir, 'SKILL.md')
        try {
          mkdirSync(destDir, { recursive: true })
          try {
            copyFileSync(source, dest, constants.COPYFILE_EXCL)
            result.copied.push(`${role.name}/${slug.name}`)
            continue
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
          }
          if (readFileSync(dest, 'utf8') === text) continue
          const conflict = join(methodRoot, role.name, '.legacy', profile.name, `${slug.name}.md`)
          mkdirSync(dirname(conflict), { recursive: true })
          try {
            copyFileSync(source, conflict, constants.COPYFILE_EXCL)
          } catch (error) {
            if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
          }
          result.conflicts.push(`${role.name}/${slug.name} (${profile.name})`)
        } catch (error) {
          result.warnings.push(`${role.name}/${slug.name}：${(error as Error).message}`)
        }
      }
    }
  }
  try {
    writeFileSync(join(methodRoot, METHOD_MIGRATION_MARKER), `${JSON.stringify({
      version: 1,
      migratedAt: now.toISOString(),
      copied: result.copied.length,
      conflicts: result.conflicts.length,
      invalid: result.invalid.length,
    })}\n`, { flag: 'wx' })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') result.warnings.push(`写迁移 marker 失败：${(error as Error).message}`)
  }
  return result
}

/** Publish a new file without replacing an existing destination. Both paths share one directory/filesystem. */
function writeNewFile(path: string, text: string): void {
  assertCompanyResidency(path)
  assertCompanyWritesAllowed()
  const temporary = `${path}.${randomUUID()}.tmp`
  try {
    writeFileSync(temporary, text, { flag: 'wx' })
    linkSync(temporary, path)
  } catch (error) {
    try { unlinkSync(temporary) } catch { /* intentional-fallback: temporary not created or link already moved */ }
    throw error
  }
  try { unlinkSync(temporary) } catch { /* intentional-fallback: new hard link published; stale temporary is harmless */ }
}

function recordPath(recordsDir: string, id: string): string | null {
  if (!isSafeRecordId(id)) return null
  return join(recordsDir, `${id}.md`)
}

function recordsDirectoryState(recordsDir: string): 'missing' | 'ready' {
  // BUG-497：读前先验 `.dsh-company` 与中间目录 residency，防止 `.dsh-company` 为 symlink 时读入盘外记录。
  assertCompanyResidency(recordsDir, false)
  const workspaceCultivationDir = dirname(recordsDir)
  const parentInfo = lstatOrNull(workspaceCultivationDir)
  if (parentInfo === null) return 'missing'
  if (parentInfo.isSymbolicLink() || !parentInfo.isDirectory()) throw new UnsafeCultivationPathError(workspaceCultivationDir)
  const recordsInfo = lstatOrNull(recordsDir)
  if (recordsInfo === null) return 'missing'
  if (recordsInfo.isSymbolicLink() || !recordsInfo.isDirectory()) throw new UnsafeCultivationPathError(recordsDir)
  return 'ready'
}

function ensureRecordsDirectory(recordsDir: string): void {
  assertCompanyResidency(recordsDir)
  const cultivationDir = dirname(recordsDir)
  if (lstatOrNull(cultivationDir) === null) mkdirSync(cultivationDir, { recursive: true })
  ensureDirectory(cultivationDir)
  ensureDirectory(recordsDir)
}

/** 记录归档目录（与 records/ 同级）。 */
function recordsArchiveDirOf(recordsDir: string): string {
  return join(dirname(recordsDir), 'records-archive')
}

/** 记录的物理文件：live 优先，其次 records-archive/（BUG-711；BUG-800 校验归档目录驻留且非软链）。 */
function recordFileOf(recordsDir: string, id: string): string | null {
  const live = recordPath(recordsDir, id)
  if (live === null) return null
  const liveInfo = lstatOrNull(live)
  if (liveInfo !== null && !liveInfo.isSymbolicLink() && liveInfo.isFile()) return live
  const archiveDir = recordsArchiveDirOf(recordsDir)
  if (plainDirectoryProblem(dirname(recordsDir), archiveDir) !== null) return null
  const archived = join(archiveDir, `${id}.md`)
  const archivedInfo = lstatOrNull(archived)
  return archivedInfo !== null && !archivedInfo.isSymbolicLink() && archivedInfo.isFile() ? archived : null
}

function readRecordsFrom(dir: string, seen: Set<string>, records: CultivationRecord[]): { broken: number; unreadable: boolean } {
  let broken = 0
  let names: string[]
  // BUG-947：区分 ENOENT（空）与 EACCES/其他读取异常，避免 chmod 000 被伪装成 reachable=true 零记录击穿 BUG-090。
  try {
    names = readdirSync(dir).filter(n => n.endsWith('.md')).sort().reverse()
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code === 'ENOENT') return { broken: 0, unreadable: false }
    return { broken: 1, unreadable: true }
  }
  for (const name of names) {
    const id = name.replace(/\.md$/, '')
    if (seen.has(id)) continue
    const path = join(dir, name)
    const info = lstatOrNull(path)
    if (info === null || info.isSymbolicLink() || !info.isFile()) { broken++; continue }
    let text: string
    try { text = readFileSync(path, 'utf8') } catch { broken++; continue }
    const record = parseRecord(id, text)
    if (record === null) { broken++; continue }
    seen.add(id)
    records.push(record)
  }
  return { broken, unreadable: false }
}

/**
 * 读记录（文件名倒序 = 最新在前；坏形状或非普通文件跳过并计数）。
 * @param includeArchive - 是否并读 `records-archive/`（check/revoke 用；archive 自己只看 live）。
 */
function loadRecords(
  recordsDir: string,
  includeArchive = false,
): { readonly records: readonly CultivationRecord[]; readonly broken: number; readonly reachable: boolean } {
  if (recordsDirectoryState(recordsDir) === 'missing') return { records: [], broken: 0, reachable: false }
  const records: CultivationRecord[] = []
  const seen = new Set<string>()
  const live = readRecordsFrom(recordsDir, seen, records)
  let broken = live.broken
  let reachable = !live.unreadable
  if (includeArchive) {
    const archiveDir = recordsArchiveDirOf(recordsDir)
    const archiveProblem = plainDirectoryProblem(dirname(recordsDir), archiveDir)
    if (archiveProblem === null) {
      const archived = readRecordsFrom(archiveDir, seen, records)
      broken += archived.broken
      if (archived.unreadable) reachable = false
    } else if (archiveProblem !== 'missing') {
      broken += 1
      reachable = false
    }
  }
  return { records, broken, reachable }
}

/**
 * 纯函数：把 frontmatter 字段 upsert 到记录全文（正文原样保留）。
 * 恢复日志用它从旧全文推导“目标全文”，不靠 `includes('revokedAt:')` 猜。
 * @param text - 当前记录全文。
 * @param updates - 要 upsert 的字段。
 * @returns 新全文；没有 frontmatter 给 null。
 */
export function applyRecordUpdates(text: string, updates: Readonly<Record<string, string>>): string | null {
  const split = splitFrontmatter(text)
  if (!split.present) return null
  const lines = split.block.split('\n')
  for (const [key, value] of Object.entries(updates)) {
    if (/[\r\n\0]/.test(key) || /[\r\n\0]/.test(value)) {
      throw new Error(`Refusing frontmatter field with newline or control character: ${key}`)
    }
    const indices = lines.flatMap((line, index) => (line.startsWith(`${key}:`) ? [index] : []))
    if (indices.length === 0) {
      lines.push(`${key}: ${value}`)
      continue
    }
    // BUG-710：重复键（手工编辑/合并产生）全部收敛成一行；只改第一处会让 reject 回执与盘上
    // 另一个 `status: open` 并存，且下次 parse 取到旧值。
    const first = indices[0]
    if (first === undefined) continue
    lines[first] = `${key}: ${value}`
    for (const index of indices.slice(1).sort((a, b) => b - a)) lines.splice(index, 1)
  }
  // 保留 closing `---` 之后的原始分隔（可能是一个空行），只替换 frontmatter 字段。
  return `---\n${lines.join('\n')}\n---${split.afterClosingFence}${split.body}`
}

/** 改写 frontmatter 字段（upsert）；正文原样保留，并以 sibling-temp + rename 避免截断。 */
function updateRecordFile(recordsDir: string, id: string, updates: Readonly<Record<string, string>>, expectedText?: string): boolean {
  // BUG-951：先以 create=false 校验驻留与目标存在性，避免无操作/错误路径创建目录。
  assertCompanyResidency(recordsDir, false)
  assertCompanyWritesAllowed()
  const path = recordFileOf(recordsDir, id)
  if (path === null) throw new Error(`拒绝更新非普通记录：${id}`)
  if (recordsDirectoryState(recordsDir) !== 'ready') throw new Error(`记录目录不可达：${recordsDir}`)
  assertCompanyResidency(recordsDir, true)
  // recordFileOf 已保证目标是普通文件；这里不再重复 lstat（也避免同一文案写两份）。
  const text = readFileSync(path, 'utf8')
  if (expectedText !== undefined && text !== expectedText) return false
  const next = applyRecordUpdates(text, updates)
  if (next === null) throw new Error(`记录 ${path} 没有 frontmatter，无法改写`)
  // CAS：读后到 rename 前若被外部改过，放弃本次写，调用方提示重试。
  if (readFileSync(path, 'utf8') !== text) return false
  const temporary = join(dirname(path), `.${id}.${randomUUID()}.tmp`)
  try {
    writeFileSync(temporary, next, { flag: 'wx' })
    renameSync(temporary, path)
  } catch (error) {
    try { unlinkSync(temporary) } catch { /* intentional-fallback: not created, already renamed, or cleanup denied */ }
    throw error
  }
  return true
}

/** 恢复一条记录到先前读到的全文（revoke 失败回滚用；只写普通文件，原子替换）。 */
function restoreRecordFile(recordsDir: string, id: string, text: string): boolean {
  // BUG-919：写闸 block 时恢复路径也不得写盘（其余 7 个写入口都有这一句）。
  assertCompanyWritesAllowed()
  const path = recordFileOf(recordsDir, id)
  if (path === null) return false
  if (recordsDirectoryState(recordsDir) !== 'ready') return false
  const info = lstatOrNull(path)
  if (info === null || info.isSymbolicLink() || !info.isFile()) return false
  const temporary = join(dirname(path), `.${id}.${randomUUID()}.restore.tmp`)
  try {
    writeFileSync(temporary, text, { flag: 'wx' })
    renameSync(temporary, path)
    return true
  } catch {
    try { unlinkSync(temporary) } catch { /* intentional-fallback: temporary cleanup failure */ }
    return false
  }
}

/** 把一条记录移动到归档目录（同一公司盘内；只用于已处理/旧记录）。 */
function archiveRecordFile(recordsDir: string, archiveDir: string, id: string): boolean {
  // BUG-951：目标存在性校验前不创建归档目录。
  assertCompanyResidency(archiveDir, false)
  assertCompanyWritesAllowed()
  const path = recordPath(recordsDir, id)
  if (path === null) return false
  if (recordsDirectoryState(recordsDir) !== 'ready') return false
  const info = lstatOrNull(path)
  if (info === null || info.isSymbolicLink() || !info.isFile()) return false
  assertCompanyResidency(archiveDir, true)
  const archiveInfo = lstatOrNull(archiveDir)
  if (archiveInfo === null) mkdirSync(archiveDir, { recursive: true })
  else if (archiveInfo.isSymbolicLink() || !archiveInfo.isDirectory()) throw new UnsafeCultivationPathError(archiveDir)
  const target = join(archiveDir, `${id}.md`)
  if (lstatOrNull(target) !== null) return false
  renameSync(path, target)
  return true
}

/** 列一个角色方法层里的方法 slug（只认含 SKILL.md 的普通目录）。 */
function listMethodSlugs(root: string, role: string): string[] {
  if (!ROSTER.has(role)) throw new Error(`不安全的方法路径：${role}`)
  const rootInfo = lstatOrNull(root)
  if (rootInfo === null) return []
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) throw new UnsafeCultivationPathError(root)
  const roleDir = join(root, role)
  const roleInfo = lstatOrNull(roleDir)
  if (roleInfo === null) return []
  if (roleInfo.isSymbolicLink() || !roleInfo.isDirectory()) throw new UnsafeCultivationPathError(roleDir)
  const slugs: string[] = []
  for (const entry of readdirSync(roleDir, { withFileTypes: true })) {
    // 方法发现面与 revoke/read 的目标域一致：非法目录名不进列表，避免「看得见但删不掉」（BUG-093）。
    if (!entry.isDirectory() || !SLUG_RE.test(entry.name)) continue
    const file = join(roleDir, entry.name, 'SKILL.md')
    const info = lstatOrNull(file)
    if (info !== null && !info.isSymbolicLink() && info.isFile()) slugs.push(entry.name)
  }
  return slugs.sort()
}

/** 删除归档目录里早于 cutoff 的记录（只动 .md 普通文件；open 不在这里）。 */
function purgeArchiveFiles(archiveDir: string, cutoff: number): { removed: number; failed: number } {
  // BUG-951：空工作区 purgeArchive 不得创建 `.dsh-company/cultivation/`。
  assertCompanyResidency(archiveDir, false)
  assertCompanyWritesAllowed()
  const info = lstatOrNull(archiveDir)
  if (info === null) return { removed: 0, failed: 0 }
  if (info.isSymbolicLink() || !info.isDirectory()) throw new UnsafeCultivationPathError(archiveDir)
  let removed = 0
  let failed = 0
  for (const name of readdirSync(archiveDir).filter(entry => entry.endsWith('.md'))) {
    const id = name.replace(/\.md$/, '')
    const stamp = recordStampOf(id)
    if (stamp === null || stamp >= cutoff) continue
    const path = join(archiveDir, name)
    const file = lstatOrNull(path)
    if (file === null || file.isSymbolicLink() || !file.isFile()) { failed += 1; continue }
    // BUG-711：不删唯一引用——归档里仍生效（adopted 且未撤回）的记录保留，交回 check/revoke。
    try {
      const archived = parseRecord(id, readFileSync(path, 'utf8'))
      if (archived !== null && archived.status === 'adopted' && archived.revokedAt === undefined) { failed += 1; continue }
    } catch { failed += 1; continue }
    try { unlinkSync(path); removed += 1 } catch { failed += 1 }
  }
  return { removed, failed }
}

/**
 * 方法目录的路径安全阶梯（读与删共用同一份判据）：名册/ slug 先校验，再逐级 lstat——
 * 任一级缺失返回 null，symlink 或非目录一律抛错。
 */
function resolveMethodDir(root: string, role: string, slug: string): string | null {
  if (!ROSTER.has(role) || !SLUG_RE.test(slug)) throw new Error(`不安全的方法路径：${role}/${slug}`)
  const rootInfo = lstatOrNull(root)
  if (rootInfo === null) return null
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) throw new UnsafeCultivationPathError(root)
  const roleDir = join(root, role)
  const roleInfo = lstatOrNull(roleDir)
  if (roleInfo === null) return null
  if (roleInfo.isSymbolicLink() || !roleInfo.isDirectory()) throw new UnsafeCultivationPathError(roleDir)
  const methodDir = join(roleDir, slug)
  const methodInfo = lstatOrNull(methodDir)
  if (methodInfo === null) return null
  if (methodInfo.isSymbolicLink() || !methodInfo.isDirectory()) throw new UnsafeCultivationPathError(methodDir)
  return methodDir
}

/** 读一个已部署方法（revoke 先留副本，失败时恢复）。 */
function readMethodFile(root: string, role: string, slug: string): string | null {
  const methodDir = resolveMethodDir(root, role, slug)
  if (methodDir === null) return null
  const file = join(methodDir, 'SKILL.md')
  const fileInfo = lstatOrNull(file)
  if (fileInfo === null || fileInfo.isSymbolicLink() || !fileInfo.isFile()) return null
  return readFileSync(file, 'utf8')
}

/** Write a record without replacing a colliding filename. */
function writeRecord(recordsDir: string, draft: Parameters<typeof recordText>[0]): string {
  ensureRecordsDirectory(recordsDir)
  for (let attempt = 0; attempt < 8; attempt++) {
    const id = newRecordId()
    const path = recordPath(recordsDir, id)
    if (path === null) throw new Error(`Generated an unsafe cultivation record id: ${id}`)
    try {
      writeNewFile(path, recordText(draft))
      return id
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    }
  }
  throw new Error('Unable to allocate a unique cultivation record id after 8 attempts')
}

/** Minimum `ctx.fs` face used for model-initiated record writes (no vendor type leak). */
export interface FsWriteLike {
  resolve(path: string, opts?: { cwd?: string; signal?: AbortSignal }): Promise<unknown>
  writeText(
    target: unknown,
    content: string,
    expected?: { kind: 'createIfAbsent' },
    signal?: AbortSignal,
    sandboxPolicy?: unknown,
  ): Promise<unknown>
}

/**
 * 模型发起的记录写入走 `ctx.fs`（2026-10-28 二轮）：目录仍由 host provisioning 建；
 * 文件内容用 `createIfAbsent` 发布，既有文件零覆盖；`FS_NOT_OBSERVED` 视为 id 碰撞重试。
 * fs 缺席时调用方回退 `writeRecord`（node:fs + link wx）；两者都不做盲覆盖。
 */
export async function writeRecordViaFs(
  fs: FsWriteLike,
  recordsDir: string,
  draft: Parameters<typeof recordText>[0],
  signal?: AbortSignal,
  sandboxPolicy?: unknown,
): Promise<string> {
  const policyMode = typeof sandboxPolicy === 'object' && sandboxPolicy !== null
    ? (sandboxPolicy as { readonly mode?: unknown }).mode
    : undefined
  // A read-only sandbox must not receive a side-effecting mkdir before fs.writeText rejects it (BUG-852).
  if (policyMode !== 'read-only') ensureRecordsDirectory(recordsDir)
  for (let attempt = 0; attempt < 8; attempt++) {
    const id = newRecordId()
    const path = recordPath(recordsDir, id)
    if (path === null) throw new Error(`Generated an unsafe cultivation record id: ${id}`)
    try {
      const target = await fs.resolve(path)
      await fs.writeText(target, recordText(draft), { kind: 'createIfAbsent' }, signal, sandboxPolicy)
      return id
    } catch (error) {
      if ((error as { code?: unknown }).code !== 'FS_NOT_OBSERVED') throw error
    }
  }
  throw new Error('Unable to allocate a unique cultivation record id after 8 attempts')
}

/** Command/storage contract stays private; Node fs remains the only production implementation. */
export interface CultivationStorage {
  writeRecord(recordsDir: string, draft: Parameters<typeof recordText>[0]): string
  removeRecord?(recordsDir: string, id: string): boolean
  readRecord(recordsDir: string, id: string): { readonly text: string } | null
  updateRecord(recordsDir: string, id: string, updates: Readonly<Record<string, string>>, expectedText?: string): boolean
  restoreRecord(recordsDir: string, id: string, text: string): boolean
  archiveRecord(recordsDir: string, archiveDir: string, id: string): boolean
  purgeArchive(archiveDir: string, cutoff: number): { removed: number; failed: number }
  loadRecords(recordsDir: string, includeArchive?: boolean): ReturnType<typeof loadRecords>
  installMethod(root: string, role: string, slug: string, text: string): boolean
  readMethod(root: string, role: string, slug: string): string | null
  listMethods(root: string, role: string): string[]
  removeMethod(root: string, role: string, slug: string): string | null
}

/** Host filesystem adapter; IDs and every app-owned path component are checked before I/O. */
export const nodeCultivationStorage: CultivationStorage = {
  writeRecord,
  removeRecord(recordsDir, id) {
    assertCompanyWritesAllowed()
    const path = recordPath(recordsDir, id)
    if (path === null || recordsDirectoryState(recordsDir) !== 'ready') return false
    assertCompanyResidency(path, false)
    const info = lstatOrNull(path)
    if (info === null || info.isSymbolicLink() || !info.isFile()) return false
    unlinkSync(path)
    return true
  },
  readRecord(recordsDir, id) {
    if (recordsDirectoryState(recordsDir) !== 'ready') return null
    const path = recordFileOf(recordsDir, id)
    return path === null ? null : { text: readFileSync(path, 'utf8') }
  },
  updateRecord: updateRecordFile,
  restoreRecord: restoreRecordFile,
  archiveRecord: archiveRecordFile,
  purgeArchive: purgeArchiveFiles,
  loadRecords,
  installMethod(root, role, slug, text) {
    assertCompanyWritesAllowed()
    if (!ROSTER.has(role) || !SLUG_RE.test(slug)) throw new Error(`不安全的方法路径：${role}/${slug}`)
    ensureMethodRoot(root)
    const roleDir = join(root, role)
    ensureDirectory(roleDir)
    const methodDir = join(roleDir, slug)
    try {
      mkdirSync(methodDir)
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false
      throw error
    }
    try {
      writeNewFile(join(methodDir, 'SKILL.md'), text)
      return true
    } catch (error) {
      try { rmdirSync(methodDir) } catch { /* intentional-fallback: remove only empty directory created above */ }
      throw error
    }
  },
  readMethod: readMethodFile,
  listMethods: listMethodSlugs,
  removeMethod(root, role, slug) {
    assertCompanyWritesAllowed()
    const methodDir = resolveMethodDir(root, role, slug)
    if (methodDir === null) return null
    rmSync(methodDir, { recursive: true })
    return methodDir
  },
}
