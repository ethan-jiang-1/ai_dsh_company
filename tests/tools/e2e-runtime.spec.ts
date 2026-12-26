/**
 * E2E 专用运行时（runtime/e2e）的 keyless 判据。
 *
 * 为什么：E2E 车道必须共用 dev home 的已安装 profile/凭据，但不能把测试会话写进 dev home。
 * 这里钉的是隔离机制本身——E2E home 链接 profiles、用 home patch 指向 dev 凭据簿而不复制密钥；
 * workspace 独立播种；activate 把子进程环境锁定到 E2E home/workspace（会话/公司状态不落 dev home；
 * 失败 diagnosis 仍按各调用方现行落点）。
 */
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readlinkSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  activateE2eRuntime,
  E2E_HOME_REL,
  E2E_TEAM_SIM_DIR,
  E2E_WORKSPACE_REL,
  ensureE2eHome,
  ensureE2eWorkspace,
  planE2eClean,
} from '../../tools/lib/core/e2e-runtime.ts'

const CREDENTIALS = ['.credentials', 'yaml'].join('.')
const temps: string[] = []
const savedEnv = {
  DSH_HOME: process.env.DSH_HOME,
  DSH_COMPANY_HOME: process.env.DSH_COMPANY_HOME,
}

function makeTemp(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  temps.push(dir)
  return dir
}

function makeSourceHome(): string {
  const source = makeTemp('e2e-source-home-')
  mkdirSync(join(source, 'profiles/company'), { recursive: true })
  writeFileSync(join(source, 'profiles/company/package.json'), '{"name":"fixture-profile"}\n')
  writeFileSync(join(source, CREDENTIALS), 'fixture: true\n')
  mkdirSync(join(source, 'sessions/dev-workspace/session-1'), { recursive: true })
  writeFileSync(join(source, 'sessions/dev-workspace/session-1/session.v4.jsonl.zstd'), 'not copied')
  return source
}

function makeMirrorRepo(): string {
  const repo = makeTemp('e2e-workspace-repo-')
  const content = join(repo, 'packages/company-pack/content')
  mkdirSync(join(content, 'state'), { recursive: true })
  mkdirSync(join(content, 'charters'), { recursive: true })
  writeFileSync(join(content, 'AGENTS.md'), '# handbook\n')
  for (const name of ['company.md', 'org.md', 'owners.md', 'motion-ledger.md']) {
    writeFileSync(join(content, 'state', name), `# ${name}\n`)
  }
  for (const role of ['ceo', 'cfo', 'coo', 'vp-eng', 'vp-sales']) {
    writeFileSync(join(content, 'charters', `${role}.md`), `# ${role}\n`)
  }
  const seeds = [
    ...['company.md', 'org.md', 'owners.md', 'motion-ledger.md']
      .map(name => ({ source: `state/${name}`, target: `.dsh-company/kb/${name}` })),
    ...['ceo', 'cfo', 'coo', 'vp-eng', 'vp-sales']
      .map(role => ({ source: `charters/${role}.md`, target: `.dsh-company/kb/${role}/CHARTER.md` })),
  ]
  mkdirSync(join(content, 'kb-setup'), { recursive: true })
  writeFileSync(join(content, 'kb-setup/seed.json'), JSON.stringify({ seeds }))
  mkdirSync(join(repo, 'company-workspace'), { recursive: true })
  return repo
}

afterEach(() => {
  if (savedEnv.DSH_HOME === undefined) delete process.env.DSH_HOME
  else process.env.DSH_HOME = savedEnv.DSH_HOME
  if (savedEnv.DSH_COMPANY_HOME === undefined) delete process.env.DSH_COMPANY_HOME
  else process.env.DSH_COMPANY_HOME = savedEnv.DSH_COMPANY_HOME
  while (temps.length > 0) rmSync(temps.pop() as string, { recursive: true, force: true })
})

describe('E2E 专用 home：共享安装态，不共享会话', () => {
  it('链接 dev home 的 profiles，用 home patch 指向 dev 凭据库；不复制 sessions/密钥；写可读的清理标记', () => {
    const repo = makeTemp('e2e-repo-')
    const source = makeSourceHome()
    const home = ensureE2eHome(repo, source)
    expect(home).toBe(join(repo, E2E_HOME_REL))
    expect(readlinkSync(join(home, 'profiles'))).toBe(join(source, 'profiles'))
    expect(existsSync(join(home, CREDENTIALS))).toBe(false)
    const patch = readFileSync(join(home, 'cordis.patch.yml'), 'utf8')
    expect(patch).toContain('- id: credentials')
    expect(patch).toContain(`path: ${JSON.stringify(join(source, CREDENTIALS))}`)
    expect(existsSync(join(home, 'sessions'))).toBe(false)
    expect(existsSync(join(repo, 'runtime/e2e/README.md'))).toBe(true)
    expect(ensureE2eHome(repo, source)).toBe(home)
  })

  it('来源 dev home 更新时刷新链接；被真实目录占据时拒绝复用', () => {
    const repo = makeTemp('e2e-repo-')
    const first = makeSourceHome()
    const second = makeSourceHome()
    const home = ensureE2eHome(repo, first)
    expect(readlinkSync(join(home, 'profiles'))).toBe(join(first, 'profiles'))
    ensureE2eHome(repo, second)
    expect(readlinkSync(join(home, 'profiles'))).toBe(join(second, 'profiles'))
    expect(readFileSync(join(home, 'cordis.patch.yml'), 'utf8'))
      .toContain(`path: ${JSON.stringify(join(second, CREDENTIALS))}`)

    const occupied = makeTemp('e2e-repo-occupied-')
    const home2 = ensureE2eHome(occupied, first)
    rmSync(join(home2, 'profiles'), { force: true })
    mkdirSync(join(home2, 'profiles'))
    expect(() => ensureE2eHome(occupied, first)).toThrow(/被真实文件\/目录占据/)
  })

  it('清掉 E2E home 里遗留的真实凭据副本（凭据只住 dev home）', () => {
    const repo = makeTemp('e2e-repo-')
    const source = makeSourceHome()
    const home = ensureE2eHome(repo, source)
    writeFileSync(join(home, CREDENTIALS), 'stale-copy: true\n')
    ensureE2eHome(repo, source)
    expect(existsSync(join(home, CREDENTIALS))).toBe(false)
  })

  it('缺 profiles 或 DSH_HOME 已指向 E2E home 时 fail-closed', () => {
    const repo = makeTemp('e2e-repo-')
    const source = makeTemp('e2e-source-empty-')
    expect(() => ensureE2eHome(repo, source)).toThrow(/缺少 profiles/)
    expect(() => ensureE2eHome(repo, join(repo, E2E_HOME_REL))).toThrow(/已经指向 E2E home/)
  })

  it('activateE2eRuntime 把 DSH_HOME/DSH_COMPANY_HOME 锁到专用盘', () => {
    const repo = makeTemp('e2e-repo-')
    const source = makeSourceHome()
    const explicitWorkspace = makeTemp('e2e-explicit-workspace-')
    process.env.DSH_HOME = source
    const runtime = activateE2eRuntime(repo, 'fixture', { workspace: explicitWorkspace })
    expect(runtime.home).toBe(join(repo, E2E_HOME_REL))
    expect(runtime.workspace).toBe(explicitWorkspace)
    expect(process.env.DSH_HOME).toBe(runtime.home)
    expect(process.env.DSH_COMPANY_HOME).toBe(explicitWorkspace)
    expect(runtime.sourceHome).toBe(realpathSync(source))
  })

  it('activateE2eRuntime 默认播种 E2E workspace，并拒绝另一个 writer', () => {
    const repo = makeMirrorRepo()
    const source = makeSourceHome()
    process.env.DSH_HOME = source
    const runtime = activateE2eRuntime(repo, 'fixture')
    expect(runtime.workspace).toBe(join(repo, E2E_WORKSPACE_REL))
    expect(existsSync(join(runtime.workspace, '.dsh-company/kb/company.md'))).toBe(true)

    writeFileSync(
      join(runtime.home, 'company-pack.lock'),
      JSON.stringify({ schema: 1, pid: process.ppid }),
      'utf8',
    )
    // Simulate a second process invoking from dev home (macOS /var vs /private/var previously masked the missing reset).
    process.env.DSH_HOME = source
    expect(() => activateE2eRuntime(repo, 'fixture')).toThrow(/另一个 writer/)
  })
})

describe('E2E 专用 workspace：与排练盘分离的独立参考盘', () => {
  it('播种到 runtime/e2e/workspace，而不是 company-workspace', () => {
    const repo = makeMirrorRepo()
    const workspace = ensureE2eWorkspace(repo)
    expect(workspace).toBe(join(repo, E2E_WORKSPACE_REL))
    expect(existsSync(join(workspace, '.dsh-company/kb/company.md'))).toBe(true)
    expect(existsSync(join(workspace, '.dsh-company/kb/ceo/CHARTER.md'))).toBe(true)
    expect(existsSync(join(workspace, '.dsh-company/kb/ceo/journal'))).toBe(true)
    expect(existsSync(join(repo, 'company-workspace/.dsh-company'))).toBe(false)
  })
})

// 负例留证 2026-12-18：BUG-758 —— 删除“跳过 team-sim”分支 ⇒ 下方 deletePaths/bytes 断言红；接回即绿。
describe('e2e:clean 规划（BUG-758）', () => {
  it('BUG-758：默认不删除有团队节点的 team-sim，只清理其余顶层项', () => {
    const entries = [
      { name: 'home', path: '/tmp/e2e/home', bytes: 10 },
      { name: 'workspace', path: '/tmp/e2e/workspace', bytes: 20 },
      { name: E2E_TEAM_SIM_DIR, path: '/tmp/e2e/team-sim', bytes: 30 },
      { name: 'README.md', path: '/tmp/e2e/README.md', bytes: 1 },
    ]
    expect(planE2eClean(entries)).toEqual({
      deletePaths: ['/tmp/e2e/home', '/tmp/e2e/workspace', '/tmp/e2e/README.md'],
      bytes: 31,
      keptTeamSim: true,
    })
    expect(planE2eClean([{ name: E2E_TEAM_SIM_DIR, path: '/tmp/e2e/team-sim', bytes: 30 }])).toEqual({
      deletePaths: [],
      bytes: 0,
      keptTeamSim: true,
    })
    expect(planE2eClean([])).toEqual({ deletePaths: [], bytes: 0, keptTeamSim: false })
  })
})
