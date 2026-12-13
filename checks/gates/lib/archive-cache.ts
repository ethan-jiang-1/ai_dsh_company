/**
 * `runtime/cache/verify/` 内容寻址归档门禁缓存（仅限 `checks/gates/**` 消费）。
 *
 * 契约（fail-closed）：
 * - 任何场景下遇到 `--no-cache`、非 git 根（`--show-toplevel !== root`）、浅克隆（`--is-shallow-repository == true`）、
 *   被监视目录下存在任何已追踪修改或未跟踪文件（`git status --porcelain=v1 -uall -z` 非空）、
 *   门禁源码哈希（`codeHash`）变化、或路径逃逸/JSON 损坏，一律返回未命中并**禁止写入**缓存；
 * - 仅缓存干净全绿结果；调用方还需校验各自额外外部依赖（如 `package.json` `scripts` 哈希、
 *   本地可执行文件/磁盘命令目标、外部 `Owns`/`Pin` 目标或 `git merge-base --is-ancestor` 历史可达性）。
 */
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { runtimePath } from '../../../tools/lib/core/repository-layout.ts'

export interface GitArchiveSnapshot {
  readonly rootReal: string
  readonly headSha: string
  readonly trees: Readonly<Record<string, string>>
}

const MAX_STDIO_BYTES = 16 * 1024 * 1024

function runGit(root: string, args: readonly string[]): string | undefined {
  const res = spawnSync('git', args, {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: MAX_STDIO_BYTES,
  })
  if (res.error !== undefined || res.status !== 0) return undefined
  return res.stdout
}

export function sha256Text(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

/** 计算一组门禁与依赖源码文件的确定性 SHA-256；任一文件不可读时返回 `undefined`（fail-closed）。 */
export function hashSourceFiles(filePaths: readonly string[]): string | undefined {
  if (filePaths.length === 0) return undefined
  const hash = createHash('sha256')
  for (const filePath of [...filePaths].sort()) {
    try {
      const content = readFileSync(filePath, 'utf8')
      hash.update(`${filePath}\0${content}\0`)
    } catch {
      return undefined
    }
  }
  return hash.digest('hex')
}

/**
 * 采集完整 git 历史仓库中一组目录的当前纯净快照（`HEAD` SHA + 每个监视目录 tree SHA）。
 * 非 git、非仓根目录、浅克隆、任意监视目录缺失/脏/含未跟踪文件时返回 `undefined`（fail-closed）。
 */
export function readCleanArchiveSnapshot(
  root: string,
  watchedDirs: readonly string[],
): GitArchiveSnapshot | undefined {
  if (!existsSync(root) || watchedDirs.length === 0) return undefined
  const revArgs = [
    'rev-parse',
    '--is-inside-work-tree',
    '--is-shallow-repository',
    '--show-toplevel',
    'HEAD',
    ...watchedDirs.map(d => `HEAD:${d}`),
  ]
  const revOut = runGit(root, revArgs)
  if (revOut === undefined) return undefined
  const lines = revOut.trim().split('\n')
  const insideWorkTree = lines[0]
  const isShallow = lines[1]
  const topLevel = lines[2]
  const headSha = lines[3]
  if (
    insideWorkTree !== 'true'
    || isShallow === 'true'
    || !topLevel
    || !headSha
    || lines.length !== 4 + watchedDirs.length
  ) {
    return undefined
  }
  let rootReal: string
  try {
    rootReal = realpathSync(root)
    if (realpathSync(topLevel) !== rootReal) return undefined
  } catch {
    return undefined
  }
  const statusOut = runGit(root, ['status', '--porcelain=v1', '-uall', '-z', '--', ...watchedDirs])
  if (statusOut === undefined || statusOut !== '') return undefined

  const trees: Record<string, string> = {}
  for (let i = 0; i < watchedDirs.length; i += 1) {
    const dir = watchedDirs[i]
    const treeSha = lines[4 + i]
    if (dir === undefined || !treeSha) return undefined
    trees[dir] = treeSha
  }
  return { rootReal, headSha, trees }
}

export function treesEqual(
  a: Readonly<Record<string, string>> | undefined,
  b: Readonly<Record<string, string>>,
): boolean {
  if (a === undefined) return false
  const keysB = Object.keys(b)
  if (Object.keys(a).length !== keysB.length) return false
  return keysB.every(k => a[k] !== undefined && a[k] === b[k])
}

export function isCommitAncestorOfHead(root: string, ancestorSha: string): boolean {
  if (!ancestorSha) return false
  return runGit(root, ['merge-base', '--is-ancestor', ancestorSha, 'HEAD']) !== undefined
}

export interface ArchiveCacheBase {
  readonly version: number
  readonly rootReal: string
  readonly codeHash: string
  readonly trees: Readonly<Record<string, string>>
}

export type ArchiveCacheRecord = ArchiveCacheBase & Readonly<Record<string, unknown>>

export function archiveCacheFilePath(root: string, gateId: string, version: number): string {
  return runtimePath(root, 'cache', 'verify', `${gateId}.v${String(version)}.json`)
}

export function readArchiveCache(
  root: string,
  gateId: string,
  version: number,
  snapshot: GitArchiveSnapshot,
  codeHash: string,
): ArchiveCacheRecord | undefined {
  const filePath = archiveCacheFilePath(root, gateId, version)
  if (!existsSync(filePath)) return undefined
  try {
    const parsed = JSON.parse(readFileSync(filePath, 'utf8')) as Partial<ArchiveCacheRecord>
    if (parsed.version !== version || parsed.rootReal !== snapshot.rootReal || parsed.codeHash !== codeHash) {
      return undefined
    }
    if (!treesEqual(parsed.trees, snapshot.trees)) return undefined
    return parsed as ArchiveCacheRecord
  } catch {
    return undefined
  }
}

export function writeArchiveCache(root: string, gateId: string, version: number, payload: ArchiveCacheRecord): void {
  const filePath = archiveCacheFilePath(root, gateId, version)
  try {
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8')
  } catch {
    // 仅作为可选加速缓存落盘，写盘受阻时不隐藏上游门禁结论。
  }
}
