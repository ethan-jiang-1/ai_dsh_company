// 负例留证 2026-12-05：把 `planWorkspaceGitRoot` 的 needsInit 判据改成恒 false（或摘掉 `.gitignore` 写入）⇒ 本文件 BUG-574 的用例红。BUG-574
/**
 * dev 公司盘的 git 作用域（BUG-574 的环境侧修复）：自己的 git root + 盘内忽略内容。
 *
 * 本 spec 用**注入的 git 执行器**钉「建不建仓 / 写不写忽略」的判据（分层守卫禁止 spec 直起子进程）；
 * 真 git 的端到端由收口车道实跑 `pnpm exec tsx tools/dev/workspace-git-root.ts --check` 记录。
 */
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { repositoryRoot } from '../../tools/lib/core/repository-layout.ts'
import {
  isOwnGitRoot,
  mergeGitignore,
  planWorkspaceGitRoot,
  scopeWorkspaceGitRoot,
  WORKSPACE_GITIGNORE_LINES,
  workspaceGitRootStatus,
} from '../../tools/lib/dev/workspace-git-root.ts'

const dirs: string[] = []
function workspaceFixture(): { workspace: string } {
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'dsh-ws-scope-')))
  dirs.push(parent)
  const workspace = join(parent, 'company-workspace')
  mkdirSync(join(workspace, '.dsh-company', 'deliverables', 'm1'), { recursive: true })
  writeFileSync(join(workspace, '.dsh-company', 'deliverables', 'm1', 'meta.md'), 'today: 2026-12-05\n')
  return { workspace }
}

/** 假 git：rev-parse 先报父仓，init 之后报公司盘自己；记录调用序列。 */
function fakeGit(parent: string, workspace: string): { runGit: (args: readonly string[], cwd: string) => string; calls: string[] } {
  const calls: string[] = []
  let initialized = false
  return {
    calls,
    runGit: (args, _cwd) => {
      const key = args.join(' ')
      calls.push(key)
      if (key === 'rev-parse --show-toplevel') return initialized ? workspace : parent
      if (key === 'init -q') { initialized = true; return '' }
      throw new Error(`unexpected git call: ${key}`)
    },
  }
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('mergeGitignore / isOwnGitRoot / planWorkspaceGitRoot（BUG-574）', () => {
  it('缺的行补在末尾，已有内容不动；二次写入幂等', () => {
    const once = mergeGitignore('node_modules/\n')
    expect(once.startsWith('node_modules/\n')).toBe(true)
    for (const line of WORKSPACE_GITIGNORE_LINES) expect(once).toContain(line)
    expect(mergeGitignore(once)).toBe(once)
  })

  it('toplevel 与工作区同路径才算自己的根（尾斜杠无关）', () => {
    expect(isOwnGitRoot('/a/b', '/a/b')).toBe(true)
    expect(isOwnGitRoot('/a/b/', '/a/b')).toBe(true)
    expect(isOwnGitRoot('/a', '/a/b')).toBe(false)
    expect(isOwnGitRoot(undefined, '/a/b')).toBe(false)
  })

  it('嵌套盘才建仓；已是自己的根 / 仓外都不建', () => {
    expect(planWorkspaceGitRoot('/parent', '/parent/company-workspace')).toEqual({ own: false, needsInit: true })
    expect(planWorkspaceGitRoot('/p/company-workspace', '/p/company-workspace')).toEqual({ own: true, needsInit: false })
    expect(planWorkspaceGitRoot(undefined, '/p/company-workspace')).toEqual({ own: false, needsInit: false })
  })
})

describe('scopeWorkspaceGitRoot（BUG-574）', () => {
  it('嵌套盘 ⇒ 建仓 + 写忽略；盘内内容被忽略由固定行保证', () => {
    const { workspace } = workspaceFixture()
    const git = fakeGit('/parent', workspace)
    const result = scopeWorkspaceGitRoot(workspace, { runGit: git.runGit })
    expect(result.status).toBe('scoped')
    expect(git.calls).toEqual(['rev-parse --show-toplevel', 'init -q'])
    const body = readFileSync(join(workspace, '.gitignore'), 'utf8')
    for (const line of WORKSPACE_GITIGNORE_LINES) expect(body).toContain(line)
  })

  it('幂等：已收口的盘再跑一次 status unchanged、不再 init', () => {
    const { workspace } = workspaceFixture()
    const git = fakeGit('/parent', workspace)
    expect(scopeWorkspaceGitRoot(workspace, { runGit: git.runGit }).status).toBe('scoped')
    expect(scopeWorkspaceGitRoot(workspace, { runGit: git.runGit }).status).toBe('unchanged')
    expect(git.calls.filter(call => call === 'init -q')).toHaveLength(1)
    expect(workspaceGitRootStatus(workspace, { runGit: git.runGit })).toMatchObject({ own: true, ignoreOk: true })
  })

  it('不在任何 git 仓库里的公司盘不建仓（无需收口）', () => {
    const { workspace } = workspaceFixture()
    const result = scopeWorkspaceGitRoot(workspace, {
      runGit: () => { throw new Error('not a git repository') },
    })
    expect(result.status).toBe('outside-repo')
    expect(workspaceGitRootStatus(workspace, { runGit: () => { throw new Error('not a git repository') } }))
      .toMatchObject({ own: false, ignoreOk: false })
  })
})

// 负例留证 2026-12-05：把 `bundle-init.mjs` 的 `{ runGit: gitExec }` 键改回 `exec` ⇒ 本条红。BUG-574
describe('bootstrap 接线（BUG-574）', () => {
  it('bundle:init 与 CLI 按 runGit 注入执行器（键名漂移会让 bootstrap 直接抛错）', () => {
    const init = readFileSync(join(repositoryRoot, 'tools', 'dev', 'bundle-init.ts'), 'utf8')
    expect(init).toContain('{ runGit: gitExec }')
    expect(init).not.toMatch(/\{\s*exec:/)
    const cli = readFileSync(join(repositoryRoot, 'tools', 'dev', 'workspace-git-root.ts'), 'utf8')
    expect(cli).toContain('{ runGit }')
    expect(cli).toContain('const runGit =')
  })
})
