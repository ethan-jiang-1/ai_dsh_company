/**
 * workspace 可写目录里的「可读普通文件」判据（2026-11-13，BUG-108/113）。
 *
 * 用户/模型可写的目录里，`statSync().isFile()` 会跟随 symlink：一个 workspace 内的
 * `final.md` / `drafts/mrd.md` 指向 workspace 外时，catalog 与命令面都会把外部文件当内部成品读。
 * 这里把「存在 + 是普通文件 + 不是 symlink + realpath 在 root 内」收成一份判据，读面统一消费。
 */
import { randomUUID } from 'node:crypto'
import {
  closeSync,
  constants,
  copyFileSync,
  cpSync,
  existsSync,
  fstatSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  rmdirSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path'
import { errorMessage, warnUnlessMissingFile, warnUnlessSyntaxError } from '../../lib/shared/error-message.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { isRelativeEscape, splitPathSegments } from '../../lib/shared/path-sanitize.ts'
import { validateBundleManifestValue } from '../run-bundle/bundle-manifest-check.ts'
import { companyWriteBlockReason } from '../run-bundle/write-gate.ts'
import { writeFailureClause } from './write-failure.ts'

export type PlainFileProblem = 'missing' | 'symlink' | 'not-file' | 'outside' | null

/** 目录的同类问题集：目录存在性/类型/非软链/是否在 root 内。 */
export type PlainDirectoryProblem = 'missing' | 'symlink' | 'not-directory' | 'outside' | null


function isMissingPathError(error: unknown): boolean {
  const code = error !== null && typeof error === 'object'
    ? (error as { readonly code?: unknown }).code
    : undefined
  return code === 'ENOENT' || code === 'ENOTDIR'
}

export type RealPathResult =
  | { readonly ok: true; readonly path: string }
  | { readonly ok: false; readonly code: 'ELOOP' | 'IO'; readonly message: string }

/**
 * Segment-by-segment physical path resolution that follows symlinks BEFORE applying `..`
 * and fails closed (`{ ok: false }`) on cyclic symlinks (>40 hops), ELOOP, or EACCES.
 */
export function resolveRealPathResult(path: string): RealPathResult {
  const joined = isAbsolute(path) ? path : resolve(path)
  const volumeRoot = parse(joined).root
  const queue = [...splitPathSegments(joined.slice(volumeRoot.length), process.platform)]
  let current = volumeRoot
  let hops = 0
  while (queue.length > 0) {
    const segment = queue.shift() ?? ''
    if (segment === '' || segment === '.') continue
    if (segment === '..') {
      current = dirname(current)
      continue
    }
    const next = join(current, segment)
    try {
      current = realpathSync.native(next)
    } catch (err) {
      if (!isMissingPathError(err)) {
        const errCode = err !== null && typeof err === 'object' ? (err as { readonly code?: unknown }).code : undefined
        return { ok: false, code: errCode === 'ELOOP' ? 'ELOOP' : 'IO', message: err instanceof Error ? err.message : String(err) }
      }
      let isLink = false
      try {
        isLink = lstatSync(next).isSymbolicLink()
      } catch (statErr) {
        if (!isMissingPathError(statErr)) {
          return { ok: false, code: 'IO', message: statErr instanceof Error ? statErr.message : String(statErr) }
        }
        isLink = false
      }
      if (isLink) {
        if (hops >= 40) {
          return { ok: false, code: 'ELOOP', message: `ELOOP: too many symbolic links encountered while resolving ${path}` }
        }
        let linkTarget: string
        try {
          linkTarget = readlinkSync(next)
        } catch (linkErr) {
          return { ok: false, code: 'IO', message: linkErr instanceof Error ? linkErr.message : String(linkErr) }
        }
        hops += 1
        if (isAbsolute(linkTarget)) {
          const targetRoot = parse(linkTarget).root
          current = targetRoot
          queue.unshift(...splitPathSegments(linkTarget.slice(targetRoot.length), process.platform))
        } else {
          queue.unshift(...splitPathSegments(linkTarget, process.platform))
        }
      } else {
        current = next
      }
    }
  }
  return { ok: true, path: current }
}

export function canonicalRealPath(path: string): string {
  const resolved = resolveRealPathResult(path)
  return resolved.ok ? resolved.path : resolve(path)
}

export function pathComparisonKey(path: string, platform: string = process.platform): string {
  const canonical = canonicalRealPath(path)
  return platform === 'darwin' || platform === 'win32' ? canonical.toLowerCase() : canonical
}

export function isCaseInsensitivePlatform(platform: string = process.platform): boolean {
  return platform === 'darwin' || platform === 'win32'
}

/** 真实路径是否在 root 内（root 自身算内）；darwin/win32 按大小写不敏感比较；环链/超跳/EACCES 一律 fail-closed 返回 false。 */
export function isInside(root: string, target: string): boolean {
  const rootReal = resolveRealPathResult(root)
  const targetReal = resolveRealPathResult(target)
  if (!rootReal.ok || !targetReal.ok) return false
  const fold = isCaseInsensitivePlatform()
  const rel = relative(fold ? rootReal.path.toLowerCase() : rootReal.path, fold ? targetReal.path.toLowerCase() : targetReal.path)
  return rel === '' || (!isRelativeEscape(rel) && !isAbsolute(rel))
}

/**
 * 检查 root 自身及 root 到 target 的每个已存在中间目录段均非符号链接（BUG-803）。
 * 不先 `resolve(target)`：`<symlink>/..` 必须按内核“先跟随软链再回退父目录”的语义检查。
 */
function hasSymlinkBetween(root: string, target: string): boolean {
  let rootInfo
  try { rootInfo = lstatSync(root) } catch (error: unknown) {
    // intentional-fallback: unreadable or absent root falls through to caller check
    warnUnlessMissingFile('company-pack:safe-file root lstat', error)
    return false
  }
  if (rootInfo.isSymbolicLink()) return true
  const fold = isCaseInsensitivePlatform()
  const normSeg = (seg: string): string => (fold ? seg.toLowerCase() : seg)
  const splitParts = (value: string): readonly string[] => splitPathSegments(value.slice(parse(value).root.length), process.platform)
  const rootParts = splitParts(root)
  const targetParts = splitParts(isAbsolute(target) ? target : resolve(target))
  const realRoot = canonicalRealPath(root)
  const realRootParts = splitParts(realRoot)
  // BUG-997：与 isInside 大小写策略对齐，防止 darwin/win32 前缀大小写不同时跳过中间 symlink 巡检。
  const startsWith = (parts: readonly string[], prefix: readonly string[]): boolean => (
    prefix.length <= parts.length && prefix.every((part, index) => normSeg(parts[index] ?? '') === normSeg(part))
  )
  let base = root
  let tailStart = rootParts.length
  if (!(targetParts.length >= rootParts.length && startsWith(targetParts, rootParts))) {
    const physicalAlias = targetParts.length >= realRootParts.length && startsWith(targetParts, realRootParts)
    const rootUnderPhysical = realRootParts.length >= rootParts.length && startsWith(realRootParts, rootParts)
    if (physicalAlias || rootUnderPhysical) {
      // 目标或 root 写法经过 /var → /private/var 之类的别名：以物理根为起点。
      base = realRoot
      tailStart = realRootParts.length
    } else {
      // Dual-alias: root=/alias1/ws and target=/alias2/ws/link_dir/file.txt. Find the prefix matching realRoot.
      const absTarget = isAbsolute(target) ? target : resolve(target)
      const normKey = (p: string): string => (fold ? p.toLowerCase() : p)
      let prefix = parse(absTarget).root
      let matchedStart = -1
      for (let i = 0; i < targetParts.length; i += 1) {
        const part = targetParts[i] ?? ''
        if (part === '..') prefix = dirname(prefix)
        else if (part !== '' && part !== '.') prefix = join(prefix, part)
        try {
          if (normKey(realpathSync.native(prefix)) === normKey(realRoot)) {
            base = prefix
            matchedStart = i + 1
            break
          }
        } catch (error: unknown) {
          // intentional-fallback: continue walking prefix when intermediate alias segment is absent/unreadable
          warnUnlessMissingFile('company-pack:safe-file prefix realpath', error)
        }
      }
      if (matchedStart === -1) return false
      tailStart = matchedStart
    }
  }
  const tail = targetParts.slice(tailStart)
  if (tail.length === 0) return false
  let current = base
  const intermediate = tail.slice(0, -1)
  for (const part of intermediate) {
    if (part === '..') {
      current = dirname(current)
      continue
    }
    if (part === '' || part === '.') continue
    current = join(current, part)
    let info
    try { info = lstatSync(current) } catch (error) {
      // BUG-964：仅 ENOENT 表示中间目录确实不存在；EACCES/ELOOP/ENOTDIR 等一律 fail-closed。
      if (isEnoent(error)) break
      return true
    }
    if (info.isSymbolicLink() || !info.isDirectory()) return true
  }
  return false
}

function isEnoent(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT'
}

/**
 * 目标相对于 root 的问题；`null` = 可读普通文件。
 * 缺失单独标 `missing`（调用方通常当「没有」而不是坏形状）。
 */
export function plainFileProblem(root: string, path: string): PlainFileProblem {
  if (hasSymlinkBetween(root, path)) return 'symlink'
  let info
  try { info = lstatSync(path) } catch (error) { return isEnoent(error) ? 'missing' : 'not-file' }
  if (info.isSymbolicLink()) return 'symlink'
  if (!info.isFile()) return 'not-file'
  return isInside(root, path) ? null : 'outside'
}

/** 目录版 `plainFileProblem`：拒绝缺失、软链、非目录与 root 外目标（同 realpath 判据）。 */
export function plainDirectoryProblem(root: string, path: string): PlainDirectoryProblem {
  if (hasSymlinkBetween(root, path)) return 'symlink'
  let info
  try { info = lstatSync(path) } catch (error) { return isEnoent(error) ? 'missing' : 'not-directory' }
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
  // BUG-1023：只解引用父目录做别名与大小写折叠对齐，保留目标自身文件名（不把 symlink 名替换为目标名）。
  const rootReal = canonicalRealPath(root)
  const name = basename(path)
  const candidate = join(canonicalRealPath(dirname(path)), name)
  const fold = isCaseInsensitivePlatform()
  const relKey = relative(fold ? rootReal.toLowerCase() : rootReal, fold ? candidate.toLowerCase() : candidate)
  if (relKey === '') return RUN_BUNDLE_PATHS.root
  if (!isRelativeEscape(relKey) && !isAbsolute(relKey)) {
    const rootSegs = splitPathSegments(rootReal.slice(parse(rootReal).root.length), process.platform)
    const candSegs = splitPathSegments(candidate.slice(parse(candidate).root.length), process.platform)
    const tail = candSegs.slice(rootSegs.length).join('/')
    return `${RUN_BUNDLE_PATHS.root}/${tail || relKey.split(sep).join('/')}`
  }
  return name
}

/** 读取普通文件并保留 missing 与 unsafe（symlink/非普通文件/越界）区分（BUG-512/BUG-513）。 */
/** Host-local (non-workspace) small text read — best effort, undefined when missing/unreadable (BUG-871 watermark). */
export function readHostLocalText(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8')
  } catch (error: unknown) {
    // intentional-fallback: missing host-local watermark/cache treated as absent
    warnUnlessMissingFile('company-pack:readHostLocalText', error)
    return undefined
  }
}

/** Host-local (non-workspace) small text write — best effort, returns whether written (BUG-871 watermark). */
export function writeHostLocalText(path: string, text: string): boolean {
  try {
    writeFileSync(path, text)
    return true
  } catch (error: unknown) {
    // intentional-fallback: best-effort host-local write reports false to caller
    console.warn(`[company-pack] writeHostLocalText failed: ${errorMessage(error)}`)
    return false
  }
}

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
  // BUG-1024：dir 自身也必须是 root 内的普通非软链目录，拒绝指向盘内其他目录的 symlink 目录。
  if (plainDirectoryProblem(root, dir) !== null) return []
  const rootReal = canonicalRealPath(root)
  const dirReal = canonicalRealPath(dir)
  const out: PlainTextFile[] = []
  const walk = (path: string): void => {
    let entries
    try {
      entries = readdirSync(path, { withFileTypes: true })
    } catch (error: unknown) {
      // intentional-fallback: skip missing or unreadable subdir while listing plain text files
      warnUnlessMissingFile('company-pack:listPlainTextFilesInside readdir', error)
      return
    }
    for (const entry of entries) {
      const child = join(path, entry.name)
      let info
      try {
        info = lstatSync(child)
      } catch (error: unknown) {
        warnUnlessMissingFile('company-pack:listPlainTextFilesInside lstat', error)
        continue
      }
      if (info.isSymbolicLink()) continue
      if (info.isDirectory()) { walk(child); continue }
      if (!info.isFile()) continue
      let text: string
      try {
        text = readFileSync(child, 'utf8')
      } catch (error: unknown) {
        warnUnlessMissingFile('company-pack:listPlainTextFilesInside read', error)
        continue
      }
      out.push({ path: relative(rootReal, child).split(sep).join('/'), text, mtimeMs: info.mtimeMs })
    }
  }
  walk(dirReal)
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
    return !validation.ok && validation.code !== 'legacy-v2'
  } catch (error: unknown) {
    // intentional-fallback: unreadable or corrupt manifest fails closed as blocked
    warnUnlessSyntaxError('company-pack:bundle manifest read', error)
    return true
  }
}

function resolveMutableTargetInside(root: string, path: string): string | null {
  if (companyWriteBlockReason() !== null || isTargetWorkspaceManifestBlocked(root)) return null
  // BUG-1023：与 isInside / hasSymlinkBetween 对齐，使用 canonicalRealPath 与平台大小写折叠比较。
  const rel = relative(pathComparisonKey(root), pathComparisonKey(path))
  if (rel === '' || isRelativeEscape(rel) || isAbsolute(rel)) return null
  if (hasSymlinkBetween(root, path)) return null
  return resolve(path)
}

/** Write a plain text file inside root atomically only when writes are allowed and no segment is a symlink. */
export function writeTextInside(root: string, path: string, text: string): boolean {
  const target = resolveMutableTargetInside(root, path)
  if (target === null) return false
  const existing = plainFileProblem(root, target)
  if (existing !== null && existing !== 'missing') return false
  const tmp = join(dirname(target), `.${basename(target)}.${randomUUID()}.tmp`)
  try {
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(tmp, text, { encoding: 'utf8', flag: 'wx' })
    renameSync(tmp, target)
    return true
  } catch (error: unknown) {
    // intentional-fallback: atomic write failed; log non-ENOENT error and remove staging temp file
    console.warn(`[company-pack] writeTextInside failed: ${errorMessage(error)}`)
    try {
      unlinkSync(tmp)
    } catch (unlinkError: unknown) {
      // intentional-fallback: temp file may not exist
      warnUnlessMissingFile('company-pack:writeTextInside temp cleanup', unlinkError)
    }
    return false
  }
}

/** Remove one regular projection file inside root; missing is a no-op, write-blocked or unsafe targets are refused. */
export function removeTextInside(root: string, path: string): boolean {
  const target = resolveMutableTargetInside(root, path)
  if (target === null) return false
  const problem = plainFileProblem(root, target)
  if (problem === 'missing') return true
  if (problem !== null) return false
  try {
    unlinkSync(target)
    return true
  } catch (error: unknown) {
    // intentional-fallback: remove failed; treat missing as harmless, warn otherwise
    warnUnlessMissingFile('company-pack:removeTextInside', error)
    return false
  }
}

export interface HostEntryStat {
  isFile(): boolean
  isDirectory(): boolean
  isSymbolicLink(): boolean
  readonly size: number
  readonly mtimeMs: number
  readonly dev: number
  readonly ino: number
}

export interface HostDirEntry {
  readonly name: string
  isFile(): boolean
  isDirectory(): boolean
  isSymbolicLink(): boolean
}

function isEnoentError(error: unknown): boolean {
  return error !== null && typeof error === 'object'
    && (error as { readonly code?: unknown }).code === 'ENOENT'
}

/**
 * Inspect one path without following symlinks.
 * When `propagateErrors` is true, returns null only on `ENOENT` and rethrows other errnos.
 */
export function lstatEntry(
  path: string,
  options?: { readonly propagateErrors?: boolean },
): HostEntryStat | null {
  try {
    return lstatSync(path)
  } catch (error) {
    if (options?.propagateErrors === true && !isEnoentError(error)) throw error
    return null
  }
}

/** Inspect one path while following symlinks; returns null when missing or unreadable. */
export function statFollowingEntry(path: string): HostEntryStat | null {
  try {
    return statSync(path)
  } catch (error: unknown) {
    // intentional-fallback: missing path returns null; log unexpected stat errors
    warnUnlessMissingFile('company-pack:statFollowingEntry', error)
    return null
  }
}

/** Check whether a path exists on disk. */
export function pathExists(path: string): boolean {
  return existsSync(path)
}

/** Resolve the physical path strictly, throwing on missing/IO errors. */
export function realpathStrict(path: string): string {
  return realpathSync(path)
}

/** Resolve the native physical path, returning undefined when missing or unreadable. */
export function realpathNativeOrUndefined(path: string): string | undefined {
  try {
    return realpathSync.native(path)
  } catch (error: unknown) {
    // intentional-fallback: missing path returns undefined; log unexpected realpath errors
    warnUnlessMissingFile('company-pack:realpathNativeOrUndefined', error)
    return undefined
  }
}

/** Read directory entries with file type metadata. */
export function listDirectoryEntries(dir: string): readonly HostDirEntry[] {
  return readdirSync(dir, { withFileTypes: true })
}

/** Read directory entry names. */
export function listDirectoryNames(dir: string): readonly string[] {
  return readdirSync(dir)
}

/**
 * Strict UTF-8 text read directly over `node:fs.readFileSync`.
 * Kept as a direct call so test spies on `node:fs.readFileSync` observe exact target reads.
 */
export function readHostTextStrict(path: string): string {
  return readFileSync(path, 'utf8')
}

/** Read a bundled read-only regular file (following symlinks); returns undefined if absent or non-file. */
export function readBundledFileIfRegular(path: string): string | undefined {
  try {
    return statSync(path).isFile() ? readFileSync(path, 'utf8') : undefined
  } catch (error: unknown) {
    // intentional-fallback: missing bundled file returns undefined; log unexpected read errors
    warnUnlessMissingFile('company-pack:readBundledFileIfRegular', error)
    return undefined
  }
}

export type BoundedNoFollowRead =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: 'not-file' | 'too-large' }

/** Open a regular file with `O_NOFOLLOW`, verify type and size via `fstatSync`, and read UTF-8 text. */
export function readBoundedRegularFileNoFollow(path: string, maxBytes: number): BoundedNoFollowRead {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW)
  try {
    const info = fstatSync(fd)
    if (!info.isFile()) return { ok: false, reason: 'not-file' }
    if (info.size > maxBytes) return { ok: false, reason: 'too-large' }
    return { ok: true, text: readFileSync(fd, 'utf8') }
  } finally {
    closeSync(fd)
  }
}

/**
 * Secondary cleanup failures (throwing `onCleanupError` callback or non-writable `cleanupError`
 * slot) must never mask the primary write/rename error thrown to the caller.
 */
function ignoreCleanupSecondaryError(_error: unknown): void {}

/** Write a file atomically via a sibling `wx` temp file and `rename`. */
export function writeHostAtomic(
  path: string,
  data: string,
  options?: {
    readonly ensureParentDir?: boolean
    readonly onCleanupError?: (error: unknown, tempPath: string) => void
    readonly ops?: {
      readonly writeFileSync?: typeof writeFileSync
      readonly renameSync?: typeof renameSync
      readonly unlinkSync?: typeof unlinkSync
    }
  },
): void {
  if (options?.ensureParentDir === true) {
    mkdirSync(dirname(path), { recursive: true })
  }
  const write = options?.ops?.writeFileSync ?? writeFileSync
  const rename = options?.ops?.renameSync ?? renameSync
  const unlink = options?.ops?.unlinkSync ?? unlinkSync
  const temporary = `${path}.${String(process.pid)}.${String(Date.now())}.${randomUUID()}.tmp`
  try {
    write(temporary, data, { flag: 'wx' })
    rename(temporary, path)
  } catch (error) {
    try {
      unlink(temporary)
    } catch (unlinkError) {
      if (!isMissingPathError(unlinkError)) {
        try {
          options?.onCleanupError?.(unlinkError, temporary)
        } catch (callbackError) {
          ignoreCleanupSecondaryError(callbackError)
        }
        if (error instanceof Error && Object.isExtensible(error)) {
          try {
            const desc = Object.getOwnPropertyDescriptor(error, 'cleanupError')
            const canAssign = desc !== undefined ? desc.writable === true : true
            if (canAssign) {
              Object.assign(error, { cleanupError: unlinkError })
            }
          } catch (assignError) {
            ignoreCleanupSecondaryError(assignError)
          }
        }
      }
    }
    throw error
  }
}

/** Exclusively create and write a new file (`flag: 'wx'`). */
export function writeFileExclusive(path: string, data: string): void {
  writeFileSync(path, data, { flag: 'wx' })
}

/** Exclusively publish an existing temp file to `target` via hard link (`linkSync`). */
export function publishFileExclusive(srcTemp: string, target: string): void {
  linkSync(srcTemp, target)
}

/** Create a directory (optionally recursive). */
export function ensureHostDir(path: string, options?: { readonly recursive?: boolean }): void {
  if (options?.recursive === true) mkdirSync(path, { recursive: true })
  else mkdirSync(path)
}

/** Rename a file or directory. */
export function renameHostPath(from: string, to: string): void {
  renameSync(from, to)
}

/** Remove one file link. */
export function unlinkHostPath(path: string): void {
  unlinkSync(path)
}

/** Remove a file or directory with optional `recursive` / `force` flags. */
export function removeHostPath(path: string, options?: { readonly recursive?: boolean; readonly force?: boolean }): void {
  rmSync(path, options)
}

/** Remove an empty directory. */
export function removeEmptyDir(path: string): void {
  rmdirSync(path)
}

/** Copy one file, optionally refusing to overwrite an existing destination (`COPYFILE_EXCL`). */
export function copyHostFile(src: string, dest: string, options?: { readonly noClobber?: boolean }): void {
  if (options?.noClobber === true) copyFileSync(src, dest, constants.COPYFILE_EXCL)
  else copyFileSync(src, dest)
}

/** Recursively copy a directory tree without following symlinks into external targets. */
export function copyHostDirTree(src: string, dest: string): void {
  cpSync(src, dest, { recursive: true, dereference: false })
}

/** Update file access and modification timestamps. */
export function touchHostPath(path: string, atime: Date, mtime: Date): void {
  utimesSync(path, atime, mtime)
}
