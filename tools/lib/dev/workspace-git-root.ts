// 状态：常驻（dev 环境修复的判据与 I/O；入口 = tools/dev/workspace-git-root.ts）
// 何时跑：fresh clone / `pnpm bundle:init` 之后；也可单独 `pnpm exec tsx tools/dev/workspace-git-root.ts`。
// 解决的问题（BUG-574）：dev 的 `company-workspace/` 嵌在本仓 git root 下，vendor 的回合
//   文件卡（`workspace-changes`）按 **git work-tree** 取整棵仓库的快照差，于是父仓库
//   `_backlog/**` 的并发改动会被算进某个回合的「已编辑 N 个文件」。
// 做法：把公司盘做成**自己的 git root**，并在盘内忽略 `.dsh-company/`——这样回合快照只看
//   到这个空壳，真正的文件变化由 recorder 的**逐写捕获**（本会话本轮的工具写入）供给：
//   别人（父仓库 / 同盘其它会话）的改动不再进入本回合。
// 边界：只动 dev 盘（gitignored 的 `company-workspace/`），不改 vendor、不改产品代码；
//   真实安装（用户自己的公司盘）不走本脚本。
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

/** 盘内 `.gitignore` 的固定行（幂等写入；内容是 BUG-574 的判据本身）。 */
export const WORKSPACE_GITIGNORE_LINES = [
  '# Company workspace turn-diff scope (BUG-574).',
  '# This nested repository exists so the DSH per-turn git snapshot is rooted at the',
  '# workspace instead of the enclosing repository; content stays out of the snapshot',
  '# and a turn is attributed only the files its own tools wrote (recorder captures).',
  '.dsh-company/',
]

/**
 * 缺的行补进去；已有行与顺序保持不动（幂等）。
 * @param {string} existing
 * @returns {string}
 */
export function mergeGitignore(existing: string): string {
  const lines = existing.split('\n')
  const present = new Set(lines.map(line => line.trim()))
  const missing = WORKSPACE_GITIGNORE_LINES.filter(line => !present.has(line.trim()))
  if (missing.length === 0) return existing
  const base = existing === '' || existing.endsWith('\n') ? existing : `${existing}\n`
  return `${base}${missing.join('\n')}\n`
}

/** 是否已经是自己的 git root（`toplevel` 与工作区同路径）。 */
export function isOwnGitRoot(toplevel: string | undefined, workspace: string): boolean {
  if (toplevel === undefined || toplevel === '') return false
  const normalize = (value: string): string => value.replace(/\/+$/, '')
  return normalize(toplevel) === normalize(workspace)
}

/**
 * 纯判据：这次要不要建仓（已经在仓外/已经是自己的根都不建）。
 */
export function planWorkspaceGitRoot(
  toplevel: string | undefined,
  workspace: string,
): { own: boolean; needsInit: boolean } {
  const own = isOwnGitRoot(toplevel, workspace)
  return { own, needsInit: toplevel !== undefined && toplevel !== '' && !own }
}

/**
 * git 执行器合同：`(args, cwd) => stdout`；抛错 = 命令失败。
 * 默认执行器（child_process）住入口 `tools/dev/workspace-git-root.ts`——`tools/lib` 保持 keyless。
 */
export type GitExec = (args: readonly string[], cwd: string) => string

/**
 * 让公司盘成为自己的 git root，并写入忽略规则。
 */
export function scopeWorkspaceGitRoot(
  workspace: string,
  options: { log?: (line: string) => void; runGit: GitExec },
): { status: 'skipped' | 'outside-repo' | 'scoped' | 'unchanged'; toplevel?: string } {
  const runGit = options.runGit
  if (typeof runGit !== 'function') throw new Error('scopeWorkspaceGitRoot 需要注入 git 执行器（runGit）')
  const log = options.log ?? (() => {})
  if (!existsSync(workspace)) return { status: 'skipped' }
  let toplevel: string | undefined
  try {
    toplevel = runGit(['rev-parse', '--show-toplevel'], workspace) || undefined
  } catch {
    return { status: 'outside-repo' }
  }
  if (toplevel === undefined) return { status: 'outside-repo' }
  const plan = planWorkspaceGitRoot(toplevel, workspace)
  if (plan.needsInit) {
    runGit(['init', '-q'], workspace)
    log(`workspace: git root=${workspace}（原属 ${toplevel}）`)
  }
  const ignorePath = join(workspace, '.gitignore')
  const current = existsSync(ignorePath) ? readFileSync(ignorePath, 'utf8') : ''
  const next = mergeGitignore(current)
  if (next !== current) writeFileSync(ignorePath, next, 'utf8')
  return { status: plan.own && next === current ? 'unchanged' : 'scoped', toplevel }
}

/**
 * 当前 dev 盘是否已按 BUG-574 收口（给检查/测试用）。
 */
export function workspaceGitRootStatus(
  workspace: string,
  options: { runGit: GitExec },
): { own: boolean; ignoreOk: boolean; toplevel: string | undefined } {
  const runGit = options.runGit
  if (typeof runGit !== 'function') throw new Error('workspaceGitRootStatus 需要注入 git 执行器（runGit）')
  const ignorePath = join(workspace, '.gitignore')
  const body = existsSync(ignorePath) ? readFileSync(ignorePath, 'utf8') : ''
  const present = new Set(body.split('\n').map(line => line.trim()))
  const ignoreOk = WORKSPACE_GITIGNORE_LINES.every(line => present.has(line.trim()))
  try {
    const toplevel = runGit(['rev-parse', '--show-toplevel'], workspace).trim()
    return { own: isOwnGitRoot(toplevel, workspace), ignoreOk, toplevel }
  } catch {
    return { own: false, ignoreOk, toplevel: undefined }
  }
}
