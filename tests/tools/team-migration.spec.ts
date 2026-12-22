import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { applyTeamMigration, planTeamMigration, type TeamMigrationNode } from '../../tools/lib/dev/team-migration.ts'

const roots: string[] = []
afterEach(() => {
  while (roots.length > 0) rmSync(roots.pop()!, { recursive: true, force: true })
})

function put(path: string, text: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, text)
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'dsh-team-migration-'))
  roots.push(root)
  const workspace = join(root, 'company-workspace')
  const dshHome = join(root, 'harness-home')
  put(join(workspace, '.dsh-company/kb/ceo/journal/a.md'), 'ceo journal')
  put(join(workspace, '.dsh-company/kb/cfo/journal/b.md'), 'cfo journal')
  put(join(workspace, '.dsh-company/kb/cfo/interface.md'), 'cfo public')
  put(join(workspace, '.dsh-company/cultivation/records/ceo-record.md'), '---\ntargetRole: ceo\n---\nceo record\n')
  put(join(workspace, '.dsh-company/cultivation/records/cfo-record.md'), '---\ntargetRole: cfo\n---\ncfo record\n')
  put(join(workspace, '.dsh-company/cultivation/records/bad.md'), 'no frontmatter')
  put(join(dshHome, 'company/methods/ceo/m1/SKILL.md'), 'ceo method')
  put(join(dshHome, 'company/methods/cfo/m2/SKILL.md'), 'cfo method')
  put(join(dshHome, 'company/methods/quality-loop-producer/m3/SKILL.md'), 'shared support method')
  const nodes: TeamMigrationNode[] = [
    { role: 'ceo', home: join(root, 'ceo/home'), workspace: join(root, 'ceo/workspace') },
    { role: 'cfo', home: join(root, 'cfo/home'), workspace: join(root, 'cfo/workspace') },
  ]
  return { root, workspace, dshHome, nodes }
}

describe('S3 单机盘 → dev:team 按席位迁移', () => {
  it('Given 单机盘与两席 team，Then 按角色计划 journal/record/method，support methods 复制到每席', () => {
    const { workspace, dshHome, nodes } = fixture()
    const plan = planTeamMigration({ sourceWorkspace: workspace, sourceDshHome: dshHome, nodes })
    const count = (kind: string) => plan.actions.filter(action => action.kind === kind).length
    expect(count('journal')).toBe(2)
    expect(count('interface')).toBe(1)
    expect(count('record')).toBe(2)
    expect(count('method')).toBe(4)
    expect(plan.actions.some(action => action.kind === 'record' && action.role === 'ceo' && action.to.includes('ceo/workspace'))).toBe(true)
    expect(plan.actions.some(action => action.kind === 'method' && action.role === 'cfo' && action.from.includes('quality-loop-producer'))).toBe(true)
    expect(plan.warnings.join('\n')).toContain('bad.md')
  })

  it('Given plan，When apply，Then 目标盘有角色私有数据、旧数据仍保留', () => {
    const { workspace, dshHome, nodes } = fixture()
    const plan = planTeamMigration({ sourceWorkspace: workspace, sourceDshHome: dshHome, nodes })
    const result = applyTeamMigration(plan)
    expect(result.copied).toBe(plan.actions.length)
    expect(readFileSync(join(nodes[0]!.workspace, '.dsh-company/kb/ceo/journal/a.md'), 'utf8')).toBe('ceo journal')
    expect(existsSync(join(nodes[0]!.workspace, '.dsh-company/kb/cfo/journal/b.md'))).toBe(false)
    expect(readFileSync(join(nodes[1]!.workspace, '.dsh-company/kb/cfo/interface.md'), 'utf8')).toBe('cfo public')
    expect(readFileSync(join(nodes[0]!.home, 'company/methods/quality-loop-producer/m3/SKILL.md'), 'utf8')).toBe('shared support method')
    expect(existsSync(join(workspace, '.dsh-company/kb/ceo/journal/a.md'))).toBe(true)
  })
})

describe('team-migration 边界分支', () => {
  it('skips non-md records, directories, unknown roles and non-directory methods; malformed frontmatter warns', () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-team-migration-edges-'))
    roots.push(root)
    const workspace = join(root, 'company-workspace')
    const dshHome = join(root, 'harness-home')
    const records = join(workspace, '.dsh-company/cultivation/records')
    put(join(records, 'notes.txt'), 'not a record')
    mkdirSync(join(records, 'dir.md'), { recursive: true })
    put(join(records, 'unclosed.md'), '---\ntargetRole: ceo\n')
    put(join(records, 'bad-yaml.md'), '---\ntargetRole: [broken\n---\nbody\n')
    put(join(records, 'coo-record.md'), '---\ntargetRole: coo\n---\nbody\n')
    put(join(dshHome, 'company/methods/not-a-dir.txt'), 'x')
    put(join(dshHome, 'company/methods/ceo/m1/SKILL.md'), 'm')
    const nodes: TeamMigrationNode[] = [{ role: 'ceo', home: join(root, 'ceo/home'), workspace: join(root, 'ceo/workspace') }]
    const plan = planTeamMigration({ sourceWorkspace: workspace, sourceDshHome: dshHome, nodes })
    expect(plan.actions.filter(action => action.kind === 'record')).toEqual([])
    expect(plan.actions.filter(action => action.kind === 'method')).toHaveLength(1)
    expect(plan.warnings.join('\n')).toContain('unclosed.md')
    expect(plan.warnings.join('\n')).toContain('bad-yaml.md')
  })
})


// 负例留证 2026-12-21：BUG-866 —— yaml.parse 把含冒号/方括号/星号的平面 frontmatter 当语法错误并丢记录。
describe('BUG-866：迁移平面记录含 YAML 标点仍保留', () => {
  it('BUG-866：[Q4]/冒号/星号文本完整迁移', () => {
    const root = mkdtempSync(join(tmpdir(), 'team-migration-866-'))
    roots.push(root)
    const workspace = join(root, 'workspace')
    const home = join(root, 'home')
    const records = join(workspace, '.dsh-company/cultivation/records')
    put(join(records, 'punct.md'), '---\nschema: 2\nkind: correction\ntargetRole: ceo\nproposerRole: cfo\nproposerKind: human\nwork: [Q4] pricing review\nexpectation: API: always return JSON\nstatus: open\n---\nbody\n')
    const nodes: TeamMigrationNode[] = [{ role: 'ceo', home: join(root, 'ceo/home'), workspace: join(root, 'ceo/workspace') }]
    const plan = planTeamMigration({ sourceWorkspace: workspace, sourceDshHome: home, nodes })
    expect(plan.actions.some(a => a.kind === 'record' && a.role === 'ceo')).toBe(true)
    expect(plan.warnings).toEqual([])
  })
})

// 负例留证 2026-12-22：BUG-944 —— 目标已存在且未给 --force，applyTeamMigration 仍返回 copied=plan.actions.length（谎报 applied）。
describe('BUG-944：applyTeamMigration 的 copied/skipped 计数', () => {
  it('BUG-944：重复 apply（目标已存在、无 force）→ copied=0 + skipped>0；force 才按实际写入计', () => {
    const { workspace, dshHome, nodes } = fixture()
    const plan = planTeamMigration({ sourceWorkspace: workspace, sourceDshHome: dshHome, nodes })
    const first = applyTeamMigration(plan)
    expect(first.copied).toBe(plan.actions.length)
    const second = applyTeamMigration(plan)
    expect(second.copied).toBe(0)
    expect(second.skipped).toBeGreaterThan(0)
    const forced = applyTeamMigration(plan, { force: true })
    expect(forced.copied).toBe(plan.actions.length)
    expect(forced.skipped).toBe(0)
  })
})

// 负例留证 2026-12-23：BUG-1061 —— applyTeamMigration 仅查动作根软链，漏检父链/嵌套软链并把悬空软链计 copied。
describe('BUG-1061：team-migration 递归/父链软链与悬空计数', () => {
  it('BUG-1061：拒绝嵌套源软链、父链目标软链与悬空目标软链', () => {
    const { root, workspace, dshHome, nodes } = fixture()
    const outside = join(root, 'outside.md')
    writeFileSync(outside, 'secret')

    // 1. 嵌套源软链
    const planNested = planTeamMigration({ sourceWorkspace: workspace, sourceDshHome: dshHome, nodes })
    const journalAction = planNested.actions.find(a => a.kind === 'journal' && a.role === 'ceo')!
    symlinkSync(outside, join(journalAction.from, 'evil.md'))
    expect(() => applyTeamMigration({ actions: [journalAction], warnings: [] })).toThrow(/symlink/i)
    rmSync(join(journalAction.from, 'evil.md'))

    // 2. 父链目标软链（.dsh-company/kb 为软链）
    const evilTargetBase = join(root, 'evil-target')
    mkdirSync(evilTargetBase, { recursive: true })
    mkdirSync(join(nodes[0]!.workspace, '.dsh-company'), { recursive: true })
    symlinkSync(evilTargetBase, join(nodes[0]!.workspace, '.dsh-company', 'kb'))
    expect(() => applyTeamMigration({ actions: [journalAction], warnings: [] })).toThrow(/symlink/i)
    rmSync(join(nodes[0]!.workspace, '.dsh-company', 'kb'))

    // 3. 悬空目标软链
    const danglingDir = join(nodes[0]!.workspace, '.dsh-company/kb/ceo/journal')
    mkdirSync(danglingDir, { recursive: true })
    symlinkSync(join(root, 'does-not-exist.md'), join(danglingDir, 'a.md'))
    expect(() => applyTeamMigration({ actions: [journalAction], warnings: [] })).toThrow(/symlink/i)
    rmSync(join(danglingDir, 'a.md'))

    // 4. 目标内部嵌套中间目录软链（journal/sub -> evilTargetBase）
    mkdirSync(join(journalAction.from, 'sub'), { recursive: true })
    writeFileSync(join(journalAction.from, 'sub', 'nested.md'), 'nested data')
    symlinkSync(evilTargetBase, join(danglingDir, 'sub'))
    expect(() => applyTeamMigration({ actions: [journalAction], warnings: [] })).toThrow(/symlink/i)
    expect(existsSync(join(evilTargetBase, 'nested.md'))).toBe(false)
    rmSync(join(danglingDir, 'sub'))
  })
})
