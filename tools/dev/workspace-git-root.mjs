// 状态：常驻（dev 环境修复；不进 tarball）
// 何时跑：fresh clone / `pnpm bundle:init` 之后；也可单独 `node tools/dev/workspace-git-root.mjs`。
// 解决的问题（BUG-574）：dev 的 `company-workspace/` 嵌在本仓 git root 下，vendor 的回合
//   文件卡（`workspace-changes`）按 **git work-tree** 取整棵仓库的快照差，于是父仓库
//   `_backlog/**` 的并发改动会被算进某个回合的「已编辑 N 个文件」。
// 做法：把公司盘做成**自己的 git root**，并在盘内忽略 `.dsh-company/`——这样回合快照只看
//   到这个空壳，真正的文件变化由 recorder 的**逐写捕获**（本会话本轮的工具写入）供给：
//   别人（父仓库 / 同盘其它会话）的改动不再进入本回合。
// 边界：只动 dev 盘（gitignored 的 `company-workspace/`），不改 vendor、不改产品代码；
//   真实安装（用户自己的公司盘）不走本脚本。
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { repositoryRoot } from '../lib/core/repository-layout.mjs'

/** 盘内 `.gitignore` 的固定行（幂等写入；内容是 BUG-574 的判据本身）。 */
export const WORKSPACE_GITIGNORE_LINES = [
  '# Company workspace turn-diff scope (BUG-574).',
  '# This nested repository exists so the DSH per-turn git snapshot is rooted at the',
  '# workspace instead of the enclosing repository; content stays out of the snapshot',
  '# and a turn is attributed only the files its own tools wrote (recorder captures).',
  '.dsh-company/',
]

/** 缺的行补进去；已有行与顺序保持不动（幂等）。 */
export function mergeGitignore(existing) {
  const lines = existing.split('\n')
  const present = new Set(lines.map(line => line.trim()))
  const missing = WORKSPACE_GITIGNORE_LINES.filter(line => !present.has(line.trim()))
  if (missing.length === 0) return existing
  const base = existing === '' || existing.endsWith('\n') ? existing : `${existing}\n`
  return `${base}${missing.join('\n')}\n`
}

/** 是否已经是自己的 git root（`toplevel` 与工作区同路径）。 */
export function isOwnGitRoot(toplevel, workspace) {
  if (toplevel === undefined || toplevel === '') return false
  const normalize = value => value.replace(/\/+$/, '')
  return normalize(toplevel) === normalize(workspace)
}

/**
 * 纯判据：这次要不要建仓（已经在仓外/已经是自己的根都不建）。
 * @param {string|undefined} toplevel `git rev-parse --show-toplevel` 的结果；仓外 = undefined。
 * @param {string} workspace 公司盘绝对路径。
 * @returns {{ own: boolean, needsInit: boolean }} own = 已是自己的根；needsInit = 嵌套在别人的仓里。
 */
export function planWorkspaceGitRoot(toplevel, workspace) {
  const own = isOwnGitRoot(toplevel, workspace)
  return { own, needsInit: toplevel !== undefined && toplevel !== '' && !own }
}

/** 默认 git 执行器（测试可注入，避免 spec 直起子进程）。 */
const defaultExec = (args, cwd) => execFileSync('git', args, {
  cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'],
}).trim()

/**
 * 让公司盘成为自己的 git root，并写入忽略规则。
 * @param {string} workspace - 公司盘绝对路径。
 * @param {{ log?: (line: string) => void, exec?: (args: string[], cwd: string) => string }} [options]
 * @returns {{ status: 'skipped' | 'outside-repo' | 'scoped' | 'unchanged', toplevel?: string }}
 */
export function scopeWorkspaceGitRoot(workspace, options = {}) {
  const log = options.log ?? (() => {})
  const exec = options.exec ?? defaultExec
  if (!existsSync(workspace)) return { status: 'skipped' }
  let toplevel
  try {
    toplevel = exec(['rev-parse', '--show-toplevel'], workspace) || undefined
  } catch {
    return { status: 'outside-repo' }
  }
  if (toplevel === undefined) return { status: 'outside-repo' }
  const plan = planWorkspaceGitRoot(toplevel, workspace)
  if (plan.needsInit) {
    exec(['init', '-q'], workspace)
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
 * @param {string} workspace - 公司盘绝对路径。
 * @param {{ exec?: (args: string[], cwd: string) => string }} [options]
 * @returns {{ own: boolean, ignoreOk: boolean, toplevel?: string }}
 */
export function workspaceGitRootStatus(workspace, options = {}) {
  const exec = options.exec ?? defaultExec
  const ignorePath = join(workspace, '.gitignore')
  const body = existsSync(ignorePath) ? readFileSync(ignorePath, 'utf8') : ''
  const present = new Set(body.split('\n').map(line => line.trim()))
  const ignoreOk = WORKSPACE_GITIGNORE_LINES.every(line => present.has(line.trim()))
  try {
    const toplevel = exec(['rev-parse', '--show-toplevel'], workspace).trim()
    return { own: isOwnGitRoot(toplevel, workspace), ignoreOk, toplevel }
  } catch {
    return { own: false, ignoreOk, toplevel: undefined }
  }
}

const invokedDirectly = process.argv[1] !== undefined && process.argv[1] === fileURLToPath(import.meta.url)
if (invokedDirectly) {
  const workspace = join(repositoryRoot, 'company-workspace')
  if (process.argv.includes('--check')) {
    const status = workspaceGitRootStatus(workspace)
    console.log(JSON.stringify({ workspace, mode: 'check', ...status }))
    if (!status.own || !status.ignoreOk) {
      console.error(`workspace: 未收口（own=${String(status.own)} ignore=${String(status.ignoreOk)} toplevel=${status.toplevel ?? '—'}）`)
      process.exit(1)
    }
  } else {
    const result = scopeWorkspaceGitRoot(workspace, { log: line => { console.log(line) } })
    console.log(JSON.stringify({ workspace, ...result }))
  }
}
