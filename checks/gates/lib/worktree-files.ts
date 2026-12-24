// 工作树文件清单（门禁共享）：tracked + untracked 非 ignored。
//
// 为什么不是 `git ls-files`：本地收尾常见顺序是「先 verify、再 git add/commit」。
// 只扫 tracked 会让新文件在 verify 时不可见，commit 后才变红（2026-11-11 实测：
// Note 的绝对 home 路径在 untracked 时 verify 全绿，commit 后 tracked-portability 红）。
// `--exclude-standard` 仍排除 .gitignore 的产物（lib/、runtime/、node_modules/ 等），
// 所以不会把构建残留当源码扫；CI/fresh clone 下与 `git ls-files` 等价。
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, statSync, type Stats, openSync, readSync, closeSync } from 'node:fs'
import { extname, join } from 'node:path'
import { errorMessage } from '../../../tools/lib/core/window-contract.ts'
import { memoizeInGateRun } from '../../lib/gate-run-cache.ts'

export interface GateContext {
  readonly root: string
  readonly ok: (message: string) => void
  readonly fail: (name: string, detail: string) => void
  readonly skip?: ((name: string, reason: string) => void) | undefined
  /**
   * 门禁自洽但交付/环境面有待办的警示（2026-12-09）：必须进 `verify` 汇总行，否则会被 PASS 行淹没。
   * 接口缺席（旧宿主）时门禁须 fail-closed，不得把警示吞成绿。
   */
  readonly warn?: ((name: string, detail: string) => void) | undefined
  readonly verbose?: boolean | undefined
  readonly noCache?: boolean | undefined
}

export function worktreeFiles(root: string): string[] {
  return [...memoizeInGateRun(root, 'worktreeFiles', () => execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  }).split('\0').filter(Boolean))]
}

/**
 * 索引面（tracked + staged）文件：file-size 用这个，避免把本地未提交的大件当仓库资产。
 * 安全/portability 门禁仍用 `worktreeFiles`，因为它们要看“即将提交/可能误提交”的内容。
 */
export function indexFiles(root: string): string[] {
  return [...memoizeInGateRun(root, 'indexFiles', () => execFileSync('git', ['ls-files', '-cz'], {
    cwd: root,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  }).split('\0').filter(Boolean))]
}

/**
 * 索引里的 gitlink（子模块）路径：`worktreeFiles` 只回路径、看不出条目类型，而 gitlink 在 `ls-files -co`
 * 里可能是一条没有 `/` 的根级记录——只按「含 `/`」判目录会把它漏掉（2026-12-09 盲审指出）。
 */
export function indexGitlinks(root: string): string[] {
  return [...memoizeInGateRun(root, 'indexGitlinks', () => {
    const out: string[] = []
    for (const record of execFileSync('git', ['ls-files', '-sz'], {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024,
    }).split('\0')) {
      // 记录形如 `<mode> <sha> <stage>\t<path>`
      const tab = record.indexOf('\t')
      if (tab < 0 || !record.startsWith('160000 ')) continue
      out.push(record.slice(tab + 1))
    }
    return out
  })]
}

/**
 * 递归枚举目录树中匹配指定扩展名列表（小写）的普通文件，返回 POSIX 相对路径数组。
 */
export function walkFilesByExt(absDir: string, extensions: readonly string[], prefix = ''): string[] {
  if (!existsSync(absDir)) return []
  const wanted = new Set(extensions.map(ext => ext.toLowerCase()))
  const out: string[] = []
  for (const entry of readdirSync(absDir, { withFileTypes: true })) {
    const child = prefix === '' ? entry.name : `${prefix}/${entry.name}`
    const full = join(absDir, entry.name)
    if (entry.isDirectory()) out.push(...walkFilesByExt(full, extensions, child))
    else if (entry.isFile() && wanted.has(extname(entry.name).toLowerCase())) out.push(child)
  }
  return out
}

export type WorktreeTextCandidatesResult =
  | { readonly ok: true; readonly files: Array<{ readonly rel: string; readonly abs: string }>; readonly skipped: number }
  | { readonly ok: false; readonly error: string }

/**
 * 枚举工作树中未超字节上限且非跳过前缀的普通文本候选文件，并统计跳过条目数。
 */
export function collectWorktreeTextCandidates(
  root: string,
  options: { readonly maxBytes: number; readonly skipPrefixes: readonly string[] },
): WorktreeTextCandidatesResult {
  let rawFiles: string[]
  try {
    rawFiles = worktreeFiles(root)
  } catch (error) {
    return { ok: false, error: errorMessage(error) }
  }
  const files: Array<{ readonly rel: string; readonly abs: string }> = []
  let skipped = 0
  for (const rel of rawFiles) {
    if (options.skipPrefixes.some(prefix => rel.startsWith(prefix))) continue
    const abs = join(root, rel)
    let stat: Stats
    try {
      stat = statSync(abs)
    } catch {
      continue
    }
    if (!stat.isFile()) {
      skipped++
      continue
    }
    // BUG-1172（2026-12-24）：不再按 maxBytes 静默跳过超大文本文件（2MB padding 曾可绕过密钥扫描）；
    // 超尺寸文件仍先做 8KB NUL 二进制快检——二进制跳过，文本照常读入扫描（maxBytes 保留参数兼容）。
    if (stat.size > options.maxBytes) {
      let fd: number | undefined
      try {
        fd = openSync(abs, 'r')
        const buf = Buffer.alloc(8192)
        const n = readSync(fd, buf, 0, buf.length, 0)
        const hasUtf16Bom = (buf[0] === 0xff && buf[1] === 0xfe) || (buf[0] === 0xfe && buf[1] === 0xff)
        if (!hasUtf16Bom && buf.subarray(0, n).includes(0)) { skipped++; continue }
      } catch {
        skipped++
        continue
      } finally {
        if (fd !== undefined) closeSync(fd)
      }
    }
    files.push({ rel, abs })
  }
  return { ok: true, files, skipped }
}
