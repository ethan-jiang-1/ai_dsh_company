/**
 * workspace 可写目录里的「可读普通文件」判据（2026-11-13，BUG-108/113）。
 *
 * 用户/模型可写的目录里，`statSync().isFile()` 会跟随 symlink：一个 workspace 内的
 * `final.md` / `drafts/mrd.md` 指向 workspace 外时，catalog 与命令面都会把外部文件当内部成品读。
 * 这里把「存在 + 是普通文件 + 不是 symlink + realpath 在 root 内」收成一份判据，读面统一消费。
 */
import { randomUUID } from 'node:crypto'
import { lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { validateBundleManifestValue } from '../run-bundle/bundle-manifest-check.ts'
import { companyWriteBlockReason } from '../run-bundle/write-gate.ts'
import { writeFailureClause } from './write-failure.ts'

export type PlainFileProblem = 'missing' | 'symlink' | 'not-file' | 'outside' | null

/** 目录的同类问题集：目录存在性/类型/非软链/是否在 root 内。 */
export type PlainDirectoryProblem = 'missing' | 'symlink' | 'not-directory' | 'outside' | null

function realOf(path: string): string {
  try { return realpathSync(path) } catch { return resolve(path) }
}

/** 真实路径是否在 root 内（root 自身算内）。 */
export function isInside(root: string, target: string): boolean {
  const rel = relative(realOf(root), realOf(target))
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))
}

/** 检查 root 自身及 root 到 target 的每个已存在中间目录段均非符号链接（BUG-803）。 */
function hasSymlinkBetween(root: string, target: string): boolean {
  try {
    if (lstatSync(root).isSymbolicLink()) return true
  } catch {
    return false
  }
  const resolvedRoot = resolve(root)
  const resolvedTarget = resolve(target)
  let base = resolvedRoot
  let rel = relative(resolvedRoot, resolvedTarget)
  // macOS 等环境中 root 与 target 分属 `/var` 与 `/private/var` 时（任意方向），
  // 向上定位与 realOf(root) 同物理目录的祖先再逐段 lstat，避免跳过中间软链检查。
  if (rel.startsWith('..')) {
    const physicalRoot = realOf(root)
    const relFromReal = relative(physicalRoot, resolvedTarget)
    if (relFromReal !== '' && !relFromReal.startsWith('..') && !isAbsolute(relFromReal)) {
      base = physicalRoot
      rel = relFromReal
    } else {
      const reversed: string[] = []
      let cursor = dirname(resolvedTarget)
      let matched: string | undefined
      while (true) {
        if (realOf(cursor) === physicalRoot) {
          matched = cursor
          break
        }
        const parent = dirname(cursor)
        if (parent === cursor) break
        reversed.push(basename(cursor))
        cursor = parent
      }
      if (matched === undefined) return false
      if (reversed.length === 0) return false
      let walk = matched
      for (let i = reversed.length - 1; i >= 0; i -= 1) {
        walk = join(walk, reversed[i] as string)
        let info
        try { info = lstatSync(walk) } catch { break }
        if (info.isSymbolicLink() || !info.isDirectory()) return true
      }
      return false
    }
  } else if (rel === '' || isAbsolute(rel)) {
    return false
  }
  let current = base
  for (const part of rel.split(sep).slice(0, -1)) {
    current = join(current, part)
    let info
    try { info = lstatSync(current) } catch { break }
    if (info.isSymbolicLink() || !info.isDirectory()) return true
  }
  return false
}

/**
 * 目标相对于 root 的问题；`null` = 可读普通文件。
 * 缺失单独标 `missing`（调用方通常当「没有」而不是坏形状）。
 */
export function plainFileProblem(root: string, path: string): PlainFileProblem {
  if (hasSymlinkBetween(root, path)) return 'symlink'
  let info
  try { info = lstatSync(path) } catch { return 'missing' }
  if (info.isSymbolicLink()) return 'symlink'
  if (!info.isFile()) return 'not-file'
  return isInside(root, path) ? null : 'outside'
}

/** 目录版 `plainFileProblem`：拒绝缺失、软链、非目录与 root 外目标（同 realpath 判据）。 */
export function plainDirectoryProblem(root: string, path: string): PlainDirectoryProblem {
  if (hasSymlinkBetween(root, path)) return 'symlink'
  let info
  try { info = lstatSync(path) } catch { return 'missing' }
  if (info.isSymbolicLink()) return 'symlink'
  if (!info.isDirectory()) return 'not-directory'
  return isInside(root, path) ? null : 'outside'
}

/** 可读普通文件（非 symlink、realpath 在 root 内）。 */
export function isPlainFileInside(root: string, path: string): boolean {
  return plainFileProblem(root, path) === null
}

export type CompanySafeRead =
  | { readonly kind: 'text'; readonly text: string }
  | { readonly kind: 'missing' }
  | {
    readonly kind: 'unsafe'
    readonly problem: Exclude<PlainFileProblem, 'missing' | null>
    readonly reasonZh: string
    readonly reasonEn: string
  }

/**
 * 回执里的安全展示路径（BUG-664）：在公司盘根内给 `.dsh-company/<相对>`，根外只给文件名。
 * @param root - 公司盘根（`…/.dsh-company`）。
 * @param path - 目标绝对路径。
 * @returns 不含主机前缀的展示串。
 */
function displayPath(root: string, path: string): string {
  const prefix = root.endsWith(sep) ? root : `${root}${sep}`
  if (path.startsWith(prefix)) return `.dsh-company/${path.slice(prefix.length)}`
  return basename(path)
}

/** 读取普通文件并保留 missing 与 unsafe（symlink/非普通文件/越界）区分（BUG-512/BUG-513）。 */
export function readFileInsideState(root: string, path: string): CompanySafeRead {
  const problem = plainFileProblem(root, path)
  if (problem === 'missing') return { kind: 'missing' }
  if (problem !== null) {
    const labelZh = problem === 'symlink' ? 'symlink' : problem === 'outside' ? '越出公司盘根' : '非普通文件'
    const labelEn = problem === 'symlink' ? 'symlink' : problem === 'outside' ? 'resolves outside company root' : 'not a regular file'
    return {
      kind: 'unsafe',
      problem,
      // BUG-664：回执只给相对位置，不回显主机绝对路径。
      reasonZh: `路径不安全（${labelZh}）：${displayPath(root, path)}`,
      reasonEn: `Unsafe path (${labelEn}): ${displayPath(root, path)}`,
    }
  }
  try {
    return { kind: 'text', text: readFileSync(path, 'utf8') }
  } catch (error) {
    return {
      kind: 'unsafe',
      problem: 'not-file',
      reasonZh: `文件不可读（${writeFailureClause(error, zh => zh)}）：${displayPath(root, path)}`,
      reasonEn: `Unreadable file (${writeFailureClause(error, (_zh, en) => en)}): ${displayPath(root, path)}`,
    }
  }
}

/** 读可读普通文件；任何坏形状返回 undefined。 */
export function readTextInside(root: string, path: string): string | undefined {
  const read = readFileInsideState(root, path)
  return read.kind === 'text' ? read.text : undefined
}

export interface PlainTextFile {
  readonly path: string
  readonly text: string
  readonly mtimeMs: number
}

/** List regular, non-symlink text files under a directory; paths are root-relative POSIX paths. */
export function listPlainTextFilesInside(root: string, dir: string): readonly PlainTextFile[] {
  if (!isInside(root, dir)) return []
  const out: PlainTextFile[] = []
  const walk = (path: string): void => {
    let entries
    try { entries = readdirSync(path, { withFileTypes: true }) } catch { return }
    for (const entry of entries) {
      const child = join(path, entry.name)
      let info
      try { info = lstatSync(child) } catch { continue }
      if (info.isSymbolicLink()) continue
      if (info.isDirectory()) { walk(child); continue }
      if (!info.isFile()) continue
      let text: string
      try { text = readFileSync(child, 'utf8') } catch { continue }
      out.push({ path: relative(root, child).split(sep).join('/'), text, mtimeMs: info.mtimeMs })
    }
  }
  walk(dir)
  return out
}

function isTargetWorkspaceManifestBlocked(root: string): boolean {
  const manifestPath = join(root, RUN_BUNDLE_PATHS.manifest)
  const problem = plainFileProblem(root, manifestPath)
  if (problem === 'missing') return false
  if (problem !== null) return true
  try {
    const parsed: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'))
    const validation = validateBundleManifestValue(parsed)
    return !validation.ok && validation.legacyVersion === undefined
  } catch {
    return true
  }
}

/** Write a plain text file inside root atomically only when writes are allowed and no segment is a symlink. */
export function writeTextInside(root: string, path: string, text: string): boolean {
  if (companyWriteBlockReason() !== null || isTargetWorkspaceManifestBlocked(root)) return false
  const rel = relative(resolve(root), resolve(path))
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return false
  if (hasSymlinkBetween(root, path)) return false
  const existing = plainFileProblem(root, path)
  if (existing !== null && existing !== 'missing') return false
  const tmp = join(dirname(path), `.${basename(path)}.${randomUUID()}.tmp`)
  try {
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(tmp, text, { encoding: 'utf8', flag: 'wx' })
    renameSync(tmp, path)
    return true
  } catch {
    try { unlinkSync(tmp) } catch { /* intentional-fallback: temp file may not exist */ }
    return false
  }
}

/** Remove one regular projection file inside root; missing is a no-op, write-blocked or unsafe targets are refused. */
export function removeTextInside(root: string, path: string): boolean {
  if (companyWriteBlockReason() !== null || isTargetWorkspaceManifestBlocked(root)) return false
  const rel = relative(resolve(root), resolve(path))
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel)) return false
  if (hasSymlinkBetween(root, path)) return false
  const problem = plainFileProblem(root, path)
  if (problem === 'missing') return true
  if (problem !== null) return false
  try {
    unlinkSync(path)
    return true
  } catch {
    return false
  }
}
