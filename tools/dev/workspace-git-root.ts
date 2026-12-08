#!/usr/bin/env node
// 状态：常驻（dev 环境修复入口；不进 tarball）
// 何时跑：fresh clone / `pnpm bundle:init` 之后；也可单独跑本文件。
// 实现与判据住 tools/lib/dev/workspace-git-root.ts（tests 只 import lib，不 import 驱动脚本）。
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { repositoryRoot } from '../lib/core/repository-layout.ts'
import { scopeWorkspaceGitRoot, workspaceGitRootStatus } from '../lib/dev/workspace-git-root.ts'

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log(`用法：tsx tools/dev/workspace-git-root.ts [--check]

将 dev company-workspace 收口为独立 git root 并忽略 .dsh-company/（BUG-574 环境侧修复）。
  --check  仅检查并输出 JSON 状态（未收口时 exit 1），不写入。`)
  process.exit(0)
}

/** 真实 git 执行器（child_process 只在本入口，`tools/lib` 保持 keyless）。 */
const runGit = (args: readonly string[], cwd: string): string =>
  execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }).trim()

const workspace = join(repositoryRoot, 'company-workspace')
if (process.argv.includes('--check')) {
  const status = workspaceGitRootStatus(workspace, { runGit })
  console.log(JSON.stringify({ workspace, mode: 'check', ...status }))
  if (!status.own || !status.ignoreOk) {
    console.error(
      `workspace: 未收口（own=${String(status.own)} ignore=${String(status.ignoreOk)} toplevel=${status.toplevel ?? '—'}）`,
    )
    process.exit(1)
  }
} else {
  const result = scopeWorkspaceGitRoot(workspace, { runGit, log: (line) => { console.log(line) } })
  console.log(JSON.stringify({ workspace, ...result }))
}
