// 门禁共享原语（仅限 checks/gates/** 消费；不新增 gate 文件以守住 MAX_GATES = 58）。
//
// 唯一事实源：把「目标在干净 clone（HEAD）里能不能解析」从 md-links 推广到 bare-path / retired-path /
// layout-block（含 vendor/dsh 子模块 tracked 集，绝不把作者盘上 gitignored 残留或幽灵目录当绿）。
import { spawnSync } from 'node:child_process'
import { existsSync, realpathSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { RUNTIME_TOP_DIRS } from '../../../tools/lib/core/repository-layout.ts'
import { memoizeInGateRun } from '../../lib/gate-run-cache.ts'
import { indexGitlinks, worktreeFiles } from './worktree-files.ts'

export function normalizeRelPath(rel: string): string {
  return rel.replaceAll('\\', '/').replace(/^\.\//, '').replace(/\/+$/, '')
}

/** 路径前缀匹配：同时覆盖带尾斜杠（`runtime/`）与裸目录名（`runtime`）。 */
export function matchesPathPrefix(raw: string, prefix: string): boolean {
  const normRaw = normalizeRelPath(raw)
  const normPrefix = normalizeRelPath(prefix)
  if (normPrefix === '') return false
  return normRaw === normPrefix || normRaw.startsWith(`${normPrefix}/`)
}

/** 合同声明的活跃运行态根目录与封闭槽位（单源 = `RUNTIME_TOP_DIRS`）。 */
export const ACTIVE_RUNTIME_DIR_PREFIXES: readonly string[] = [
  'runtime/',
  ...RUNTIME_TOP_DIRS.map(slot => `runtime/${slot}/`),
  'company-workspace/',
]

/** 判断路径是否属于仍活跃的运行态根目录或封闭槽位（区别于未登记的退役子目录）。 */
export function isActiveRuntimePath(rel: string): boolean {
  const norm = normalizeRelPath(rel)
  if (norm === 'runtime' || norm === 'company-workspace' || norm.startsWith('company-workspace/')) return true
  return RUNTIME_TOP_DIRS.some(slot => matchesPathPrefix(norm, `runtime/${slot}/`))
}

function isExactGitTopLevel(dir: string): boolean {
  return memoizeInGateRun(dir, 'isExactGitTopLevel', () => {
    if (!existsSync(dir)) return false
    const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: dir, encoding: 'utf8' })
    if (top.error !== undefined) {
      throw new Error(`git rev-parse failed: ${top.error.message}`)
    }
    if (top.status !== 0) {
      const stderr = (top.stderr || '').trim()
      if (/not a git repository/i.test(stderr)) return false
      const detail = stderr.split('\n')[0] || `status=${String(top.status)}`
      throw new Error(`git rev-parse failed: ${detail}`)
    }
    try {
      return realpathSync(top.stdout.trim()) === realpathSync(dir)
    } catch {
      return false
    }
  })
}

function safeGitlinks(root: string): readonly string[] {
  // BUG-1111：indexGitlinks 失败必须向上抛出（fail-closed），绝不静默返回空数组放行被忽略路径。
  return indexGitlinks(root)
}

function isUnderGitlink(rel: string, gitlinks: readonly string[]): boolean {
  return gitlinks.some(link => rel === link || rel.startsWith(`${link}/`))
}

/**
 * 读取 `vendor/dsh` 钉住 commit (`HEAD`) 的全部 tracked 文件与祖先目录。
 * 当 `vendor/dsh` 不是独立 git 工作树（例如仅目录夹具）时返回 `null`，由调用方回退存在性检查。
 */
export function vendorTrackedPaths(root: string): ReadonlySet<string> | null {
  return memoizeInGateRun(root, 'vendorTrackedPaths', () => {
    const vendorDir = join(root, 'vendor/dsh')
    if (!isExactGitTopLevel(vendorDir)) return null
    const listed = spawnSync('git', ['-C', vendorDir, 'ls-tree', '-r', '--name-only', '-z', 'HEAD'], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    })
    if (listed.error !== undefined || listed.status !== 0) return null
    const tracked = new Set<string>()
    for (const file of listed.stdout.split('\0')) {
      if (file === '') continue
      tracked.add(file)
      let slash = file.lastIndexOf('/')
      while (slash > 0) {
        const dir = file.slice(0, slash)
        if (tracked.has(dir)) break
        tracked.add(dir)
        slash = dir.lastIndexOf('/')
      }
    }
    return tracked
  })
}

function runCheckIgnore(root: string, inputs: readonly string[]): Set<string> {
  if (inputs.length === 0) return new Set()
  const result = spawnSync('git', ['check-ignore', '--stdin', '-z'], {
    cwd: root,
    input: `${inputs.join('\0')}\0`,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  })
  // BUG-1111：git check-ignore 仅 0/1 为正常语义退出码；其余出错/异常退出码必须 fail-closed 抛错。
  if (result.error !== undefined) {
    throw new Error(`git check-ignore failed: ${result.error.message}`)
  }
  if (result.status !== 0 && result.status !== 1) {
    const detail = (result.stderr || '').trim().split('\n')[0] || `status=${String(result.status)}`
    throw new Error(`git check-ignore failed: ${detail}`)
  }
  return new Set(result.stdout.split('\0').filter(Boolean))
}

/**
 * 批量判定主仓相对路径是否被 `.gitignore` 忽略。
 * 仅当 `root` 自身是 git top-level 时查询（防 `node_modules/.cache` 等嵌套测试夹具被外层忽略规则误杀）；
 * 自动排除 `vendor/` 与其他子模块子路径，避免 `git check-ignore` 对子模块 pathspec 报错中断整批查询。
 */
export function gitIgnoredRelPaths(root: string, relPaths: readonly string[]): Set<string> {
  if (relPaths.length === 0 || !isExactGitTopLevel(root)) return new Set()
  const gitlinks = safeGitlinks(root)
  const seen = new Set<string>()
  const inside: string[] = []
  for (const raw of relPaths) {
    const rel = normalizeRelPath(raw)
    if (rel === '' || rel === '.' || rel === '..' || rel.startsWith('../')) continue
    if (rel === 'vendor' || rel.startsWith('vendor/') || isUnderGitlink(rel, gitlinks)) continue
    if (seen.has(rel)) continue
    seen.add(rel)
    inside.push(rel)
  }
  return runCheckIgnore(root, inside)
}

/**
 * `md-links` 专用的 repo-closed 目标忽略判定：
 * - 主仓目标走 `git check-ignore --stdin -z`；
 * - `vendor/dsh/...` 目标对照 `vendor/dsh` `HEAD` 的 tracked 树（盘上存在但未进 pin HEAD 者视为 `ignored`）。
 */
export function gitIgnoredTargets(root: string, absTargets: readonly string[]): Set<string> {
  if (absTargets.length === 0) return new Set()
  const isRepo = isExactGitTopLevel(root)
  const gitlinks = isRepo ? safeGitlinks(root) : []
  const insideMain: string[] = []
  const vendorTargets: Array<{ readonly target: string; readonly sub: string }> = []
  for (const target of absTargets) {
    const rel = relative(root, target).split(sep).join('/')
    if (rel === '..' || rel.startsWith('../')) continue
    if (rel.startsWith('vendor/dsh/')) {
      const sub = normalizeRelPath(rel.slice('vendor/dsh/'.length))
      if (sub !== '') vendorTargets.push({ target, sub })
      continue
    }
    if (!isRepo || rel === 'vendor' || rel.startsWith('vendor/') || isUnderGitlink(rel, gitlinks)) continue
    insideMain.push(target)
  }
  const ignored = isRepo ? runCheckIgnore(root, insideMain) : new Set<string>()
  if (vendorTargets.length > 0) {
    const vendorTracked = vendorTrackedPaths(root)
    if (vendorTracked !== null) {
      for (const { target, sub } of vendorTargets) {
        if (!vendorTracked.has(sub) && existsSync(target)) ignored.add(target)
      }
    }
  }
  return ignored
}

/**
 * 计算工作树内（tracked + untracked 非 ignored + 子模块 gitlink）仍有活文件的目录前缀集（带尾斜杠）。
 * 非 git 目录返回 `null`，供调用方回退 `existsSync`。
 */
export function worktreeDirSet(root: string): ReadonlySet<string> | null {
  if (!isExactGitTopLevel(root)) return null
  // BUG-1111：worktreeFiles/indexGitlinks 失败必须 fail-closed 向上抛出，绝不吞掉回退 existsSync。
  const files = worktreeFiles(root)
  const gitlinks = safeGitlinks(root)
  const dirs = new Set<string>()
  for (const rel of files) {
    let slash = rel.lastIndexOf('/')
    while (slash > 0) {
      const dir = `${rel.slice(0, slash)}/`
      if (dirs.has(dir)) break
      dirs.add(dir)
      slash = rel.lastIndexOf('/', slash - 1)
    }
  }
  for (const link of gitlinks) {
    dirs.add(`${link}/`)
    let slash = link.lastIndexOf('/')
    while (slash > 0) {
      dirs.add(`${link.slice(0, slash)}/`)
      slash = link.lastIndexOf('/', slash - 1)
    }
  }
  return dirs
}

/** 工作树（tracked + untracked 非 ignored）文件集合；非 git 目录返回 `null`。 */
export function worktreeFileSet(root: string): ReadonlySet<string> | null {
  if (!isExactGitTopLevel(root)) return null
  // BUG-1111：失败必须 fail-closed 向上抛出，绝不静默返回 null。
  return new Set(worktreeFiles(root))
}
