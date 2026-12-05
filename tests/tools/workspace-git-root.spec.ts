// 负例留证 2026-12-05：把 `scopeWorkspaceGitRoot` 改成 no-op（不建 .git / 不写 .gitignore）⇒ 本文件 BUG-574 的「嵌套盘收口」用例红。BUG-574
/** dev 公司盘的 git 作用域（BUG-574 的环境侧修复）：自己的 git root + 盘内忽略内容。 */
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  isOwnGitRoot,
  mergeGitignore,
  scopeWorkspaceGitRoot,
  WORKSPACE_GITIGNORE_LINES,
  workspaceGitRootStatus,
} from '../../tools/dev/workspace-git-root.mjs'

const git = (cwd: string, args: readonly string[]): string =>
  execFileSync('git', [...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()

const dirs: string[] = []
function fixture(): { parent: string; workspace: string } {
  // macOS 的 /var → /private/var 是 symlink；git 的 --show-toplevel 给 realpath，两侧对齐。
  const parent = realpathSync(mkdtempSync(join(tmpdir(), 'dsh-ws-scope-')))
  dirs.push(parent)
  const workspace = join(parent, 'company-workspace')
  mkdirSync(join(workspace, '.dsh-company', 'deliverables', 'm1'), { recursive: true })
  writeFileSync(join(workspace, '.dsh-company', 'deliverables', 'm1', 'meta.md'), 'today: 2026-12-05\n')
  execFileSync('git', ['init', '-q'], { cwd: parent, stdio: 'ignore' })
  return { parent, workspace }
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

describe('mergeGitignore / isOwnGitRoot（BUG-574）', () => {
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
})

describe('scopeWorkspaceGitRoot（BUG-574）', () => {
  it('嵌套盘 ⇒ 变成自己的 git root；盘内内容被忽略；父仓库不变', () => {
    const { parent, workspace } = fixture()
    expect(git(workspace, ['rev-parse', '--show-toplevel'])).toBe(parent)

    const result = scopeWorkspaceGitRoot(workspace)
    expect(result.status).toBe('scoped')
    expect(git(workspace, ['rev-parse', '--show-toplevel'])).toBe(workspace)
    expect(git(parent, ['rev-parse', '--show-toplevel'])).toBe(parent)
    // 回合快照看不到盘内内容 ⇒ 只由 recorder 的逐写捕获供给。
    expect(() => git(workspace, ['check-ignore', '-q', '.dsh-company/deliverables/m1/meta.md'])).not.toThrow()
    // 私有索引加不进被忽略的内容（快照因此为空壳，不会把别人的写算进回合）。
    git(workspace, ['add', '--all'])
    expect(git(workspace, ['status', '--porcelain'])).not.toContain('.dsh-company')
    expect(readFileSync(join(workspace, '.gitignore'), 'utf8')).toContain('.dsh-company/')
  })

  it('幂等：已收口的盘再跑一次状态 unchanged', () => {
    const { workspace } = fixture()
    expect(scopeWorkspaceGitRoot(workspace).status).toBe('scoped')
    expect(scopeWorkspaceGitRoot(workspace).status).toBe('unchanged')
    expect(workspaceGitRootStatus(workspace)).toMatchObject({ own: true, ignoreOk: true })
  })

  it('不在任何 git 仓库里的公司盘不建仓（无需收口）', () => {
    const stand = realpathSync(mkdtempSync(join(tmpdir(), 'dsh-ws-standalone-')))
    dirs.push(stand)
    mkdirSync(join(stand, '.dsh-company'), { recursive: true })
    expect(scopeWorkspaceGitRoot(stand).status).toBe('outside-repo')
    expect(workspaceGitRootStatus(stand)).toMatchObject({ own: false, ignoreOk: false })
  })
})
