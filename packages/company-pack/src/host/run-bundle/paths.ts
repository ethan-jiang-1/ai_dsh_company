/**
 * 路径规范化（2026-10-27 R3-22 收家：此前 `canonicalPath` 在 index/bundle-manifest/cultivation/
 * catalog/runtime-guard 五处各一份、逐字相同）。
 *
 * 语义：存在的路径走 `realpath`（解符号链接），不存在的退 `resolve`（只做绝对化）。
 * 为什么住 host/：用了 `node:fs`，不能进 lib/（lib 会被编进浏览器叶，TS2591 已实证）。
 */
import { lstatSync, readlinkSync, realpathSync } from 'node:fs'
import { canonicalRealPath } from '../fs/safe-file.ts'
import { dirname, isAbsolute, join, parse, resolve } from 'node:path'
import { isDangerousRoot } from '../workspace/dangerous-roots.ts'
import { splitPathSegments } from '../../lib/shared/path-sanitize.ts'

/** 规范路径：能 realpath 就 realpath，否则 resolve。 */
export function canonicalPath(path: string): string {
  return canonicalRealPath(path)
}

/**
 * 逐段物理解析：每一步都先 realpath 当前段，再处理下一段；`..` 回退的是物理父目录。
 * 用于路径围栏与交付物闸门，防止 `<ws>/link/../secret` 或工作区内软链绕过词法路径检查。
 */
export function resolvePhysicalPath(path: string, base: string): string {
  const absoluteBase = isAbsolute(base) ? base : resolve(base)
  const joined = isAbsolute(path) ? path : `${absoluteBase}/${path}`
  const volumeRoot = parse(joined).root
  const queue = [...splitPathSegments(joined.slice(volumeRoot.length), process.platform)]
  let current = volumeRoot
  let hops = 0
  while (queue.length > 0) {
    const segment = queue.shift() ?? ''
    if (segment === '' || segment === '.') continue
    if (segment === '..') { current = dirname(current); continue }
    const next = join(current, segment)
    try {
      current = realpathSync.native(next)
    } catch {
      // BUG-1080：悬空软链 realpath 抛 ENOENT 时不得回退词法路径；改用 lstat+readlink 展开真实目标，超跳数抛 ELOOP fail-closed。
      let followed = false
      let isLink = false
      try {
        isLink = lstatSync(next).isSymbolicLink()
      } catch { isLink = false }
      if (isLink) {
        if (hops >= 40) {
          const loopErr = new Error(`ELOOP: too many symbolic links encountered while resolving ${path}`) as NodeJS.ErrnoException
          loopErr.code = 'ELOOP'
          throw loopErr
        }
        const linkTarget = readlinkSync(next)
        hops += 1
        if (isAbsolute(linkTarget)) {
          const targetRoot = parse(linkTarget).root
          current = targetRoot
          queue.unshift(...splitPathSegments(linkTarget.slice(targetRoot.length), process.platform))
        } else {
          queue.unshift(...splitPathSegments(linkTarget, process.platform))
        }
        followed = true
      }
      if (!followed) current = next
    }
  }
  return current
}

function isPlainDir(target: string): boolean {
  try {
    const info = lstatSync(target)
    return !info.isSymbolicLink() && info.isDirectory()
  } catch {
    return false
  }
}

/** 判断目录是否为非危险根、含非软链 `.dsh-company/` 的合法公司工作区根。 */
export function hasSafeCompanyRoot(dir: string, requireKb = false): boolean {
  if (dir === '' || isDangerousRoot(dir)) return false
  const companyDir = join(dir, '.dsh-company')
  if (!isPlainDir(companyDir)) return false
  if (requireKb) return isPlainDir(join(companyDir, 'kb'))
  return isPlainDir(join(companyDir, 'kb')) || isPlainDir(join(companyDir, 'deliverables'))
}

/** 从任意目录或其子目录向上定位所属安全公司工作区根；找不到返回 undefined。 */
export function findCompanyWorkspaceRoot(startDir: string, requireKb = false): string | undefined {
  if (startDir.trim() === '' || isDangerousRoot(startDir)) return undefined
  let cursor = canonicalPath(startDir)
  while (cursor !== '' && !isDangerousRoot(cursor)) {
    if (hasSafeCompanyRoot(cursor, requireKb)) return cursor
    const parent = dirname(cursor)
    if (parent === cursor) break
    cursor = parent
  }
  return undefined
}
