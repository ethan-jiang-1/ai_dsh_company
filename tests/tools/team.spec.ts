// 负例留证 2026-12-20：BUG-830 —— dev:team --restart 遇陈旧 PID 崩溃、重启随机生成 companyId 孤立旧 Hub 数据、日志明文写 token URL。
/**
 * dev:team pure launch plan (S1):
 * 证明：每节点独立 home/公司盘/duty 盘；子进程默认 DSH_COMPANY_BROWSER=off 且不继承令牌 env；
 *       两节点 collaboration 表把对端列为 remote；启动前 owner/duty 盘独立性门禁拒绝嵌套盘。
 * 不证明：真实 spawn / profile bootstrap / 网络（dev:team 与 keyless 车道实跑另证）。
 */
import { afterEach, describe, expect, it } from 'vitest'
import { mkdirSync, mkdtempSync, readFileSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { HubStore } from '../../packages/company-pack/src/host/hub/hub-store.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  decidePreviousTeamAction,
  ensureProfilesLink,
  resolveHubCompanyId,
  teamChildEnvironment,
  teamCollaboration,
  parseTeamRoles,
  teamLauncherCommandMatches,
  teamLauncherCommandBaseMatches,
  teamNodeCommandMatches,
  TEAM_DUTY_WORKSPACE_DIRNAME,
  TEAM_COMPANY_ROLE_IDS,
  teamNodeLayout,
  teamNodePresetPatch,
} from '../../tools/lib/dev/team.ts'
import { redactTokenUrls } from '../../tools/lib/session/session-diagnose.ts'
import { DUTY_WORKSPACE_DIRNAME } from '../../packages/company-pack/src/lib/company/duty-session.ts'
import { ROLE_IDS } from '../../packages/company-pack/src/lib/shared/role-copy.ts'
import { teamDiskProblems } from '../../packages/company-pack/src/host/company-node/team-disks.ts'

const dirs: string[] = []
afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true })
})

describe('Scenario: dev:team 每节点 preset 补丁', () => {
  it('Given cfo 节点，Then default=cfo、只禁用其他公司角色 preset，support 保持', () => {
    expect([...TEAM_COMPANY_ROLE_IDS]).toEqual([...ROLE_IDS])
    const patch = teamNodePresetPatch('cfo')
    expect(patch).toContain('    default: cfo')
    expect(patch).not.toContain('default: ceo')
    for (const role of ROLE_IDS) {
      if (role === 'cfo') expect(patch).not.toContain(`id: preset-${role}`)
      else expect(patch).toContain(`id: preset-${role}\n  disabled: true`)
    }
    expect(patch).not.toContain('worker')
    expect(patch).not.toContain('quality-loop')
  })
})

describe('Scenario: dev:team 默认三席', () => {
  it('Given 未给 --roles，Then 默认 ceo,cfo,cmo；显式两席仍允许，坏输入拒绝', () => {
    expect(parseTeamRoles(undefined)).toEqual(['ceo', 'cfo', 'cmo'])
    expect(parseTeamRoles('ceo,cfo')).toEqual(['ceo', 'cfo'])
    expect(() => parseTeamRoles('ceo')).toThrow(/at least two roles/)
    expect(() => parseTeamRoles('ceo,ceo')).toThrow(/duplicates/)
    expect(() => parseTeamRoles('nope,cfo')).toThrow(/unknown company role/)
  })
})

describe('Scenario: dev:team --restart 安全校验', () => {
  it('只认 dev:team 的 launcher 命令行，不认普通 node/tsx 进程', () => {
    expect(teamLauncherCommandMatches('node /repo/tools/dev/team.ts --base runtime/e2e/team-sim')).toBe(true)
    expect(teamLauncherCommandMatches('node tools/dev/window.ts --detach')).toBe(false)
    expect(teamLauncherCommandMatches('node -e console.log(1)')).toBe(false)
  })
})

function disk(path: string): void {
  mkdirSync(join(path, '.dsh-company'), { recursive: true })
  writeFileSync(join(path, '.dsh-company', 'bundle.json'), '{}\n')
}

function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-team-plan-'))
  dirs.push(dir)
  return dir
}

describe('Scenario: dev:team 每节点布局与环境', () => {
  it('Given base 与角色/端口，Then home/公司盘/duty 盘/log 独立且 duty 在 home 下', () => {
    const base = temp()
    const ceo = teamNodeLayout(base, 'ceo', 4101)
    const cfo = teamNodeLayout(base, 'cfo', 4102)
    expect(ceo.home).not.toBe(cfo.home)
    expect(ceo.workspace).not.toBe(cfo.workspace)
    expect(ceo.dutyWorkspace).not.toBe(cfo.dutyWorkspace)
    expect(ceo.dutyWorkspace).toBe(join(ceo.home, DUTY_WORKSPACE_DIRNAME))
    expect(TEAM_DUTY_WORKSPACE_DIRNAME).toBe(DUTY_WORKSPACE_DIRNAME)
    expect(ceo.logFile).toContain('ceo')
    expect(cfo.port).toBe(4102)
  })

  it('Given 父环境带 token 和 browser=on，When 子环境，Then browser off、token 不继承', () => {
    const node = teamNodeLayout(temp(), 'cfo', 4102)
    const env = teamChildEnvironment({
      PATH: process.env.PATH,
      DSH_COMPANY_BROWSER: 'on',
      COMPANY_NODE_TOKEN: 'ambient-placeholder',
      COMPANY_HUB_TOKEN: 'ambient-hub-placeholder',
      DSH_HOME: '/ambient/home',
    }, node)
    expect(env.DSH_COMPANY_BROWSER).toBe('off')
    expect(env.DSH_HOME).toBe(node.home)
    expect(env.DSH_COMPANY_HOME).toBe(node.workspace)
    expect(env.COMPANY_NODE_TOKEN).toBeUndefined()
    expect(env.COMPANY_HUB_TOKEN).toBeUndefined()
  })
})

describe('Scenario: dev:team 协作席位表', () => {
  it('Given CEO/CFO 两节点，Then 彼此把对端席位标为 remote，且不列自己', () => {
    const base = temp()
    const nodes = [teamNodeLayout(base, 'ceo', 4101), teamNodeLayout(base, 'cfo', 4102)]
    const ceo = teamCollaboration('ceo', nodes)
    expect(ceo).toEqual({
      enabled: true,
      self: 'ceo',
      seats: { cfo: { mode: 'remote', node: 'cfo', url: 'http://127.0.0.1:4102' } },
    })
    const cfo = teamCollaboration('cfo', nodes)
    expect(Object.keys(cfo.seats)).toEqual(['ceo'])
    expect(cfo.seats.ceo?.url).toBe('http://127.0.0.1:4101')
  })

  it('Given Hub config，Then collaboration 带 hub，无 hub 时形状不变', () => {
    const base = temp()
    const nodes = [teamNodeLayout(base, 'ceo', 4101), teamNodeLayout(base, 'cfo', 4102)]
    const hub = { url: 'http://127.0.0.1:3170', companyId: 'co-test' }
    const withHub = teamCollaboration('ceo', nodes, hub)
    expect(withHub.hub).toEqual(hub)
    expect(teamCollaboration('ceo', nodes).hub).toBeUndefined()
  })

  it('Given tier1Scope draft，Then collaboration 带该节点范围；默认无该字段', () => {
    const nodes = [teamNodeLayout(temp(), 'ceo', 4101), teamNodeLayout(temp(), 'cfo', 4102)]
    expect(teamCollaboration('cfo', nodes, undefined, 'draft').tier1Scope).toBe('draft')
    expect(teamCollaboration('cfo', nodes).tier1Scope).toBeUndefined()
  })
})

describe('Scenario: dev:team 启动前盘独立性门禁', () => {
  it('Given 两个独立 owner 盘与 duty 盘，Then 门禁通过', () => {
    const base = temp()
    const nodes = [teamNodeLayout(base, 'ceo', 4101), teamNodeLayout(base, 'cfo', 4102)]
    for (const node of nodes) {
      disk(node.workspace)
      disk(node.dutyWorkspace)
    }
    expect(teamDiskProblems(nodes)).toEqual([])
  })

  it('Given duty 盘嵌在 boot 公司盘内，Then 门禁在 spawn 前报告 inside-boot', () => {
    const base = temp()
    const node = teamNodeLayout(base, 'ceo', 4101)
    disk(node.workspace)
    const nestedDuty = join(node.workspace, 'duty')
    disk(nestedDuty)
    const problem = teamDiskProblems([{ ...node, dutyWorkspace: nestedDuty }])
    expect(problem).toHaveLength(1)
    expect(problem[0]).toMatchObject({ role: 'ceo', disk: 'duty', code: 'inside-boot' })
  })
})

describe('BUG-830：dev:team --restart 存活判定、Hub companyId 复用与日志脱敏', () => {
  it('decidePreviousTeamAction 先判存活再判归属，陈旧 PID 不触发 ownsBase', () => {
    let ownsCalls = 0
    const owns = (): boolean => { ownsCalls += 1; return true }
    expect(decidePreviousTeamAction(JSON.stringify({ teamPid: 4242 }), {
      isAlive: () => false,
      ownsBase: owns,
      selfPid: 9999,
    })).toEqual({ action: 'skip', reason: 'not-running', pid: 4242 })
    expect(ownsCalls).toBe(0)

    expect(decidePreviousTeamAction(JSON.stringify({ teamPid: 9999 }), {
      isAlive: () => true,
      ownsBase: owns,
      selfPid: 9999,
    })).toEqual({ action: 'skip', reason: 'self', pid: 9999 })
    expect(ownsCalls).toBe(0)

    expect(decidePreviousTeamAction(JSON.stringify({ teamPid: 5555 }), {
      isAlive: () => true,
      ownsBase: () => true,
      selfPid: 9999,
    })).toEqual({ action: 'stop', pid: 5555 })

    expect(decidePreviousTeamAction(JSON.stringify({ teamPid: 6666 }), {
      isAlive: () => true,
      ownsBase: () => false,
      selfPid: 9999,
    })).toEqual({ action: 'reject', pid: 6666 })

    expect(() => decidePreviousTeamAction('{}', {
      isAlive: () => false,
      ownsBase: owns,
      selfPid: 9999,
    })).toThrow(/teamPid/)
  })

  it('resolveHubCompanyId 优先从 hub.sqlite 复用原 company_id，再退回 team.json 与生成器', () => {
    const base = temp()
    const hubDb = join(base, 'hub.sqlite')
    expect(resolveHubCompanyId(base, hubDb, () => 'generated-co')).toBe('generated-co')

    writeFileSync(join(base, 'team.json'), JSON.stringify({ hub: { companyId: 'manifest-co' } }))
    expect(resolveHubCompanyId(base, hubDb, () => 'generated-co')).toBe('manifest-co')

    const store = new HubStore({ dbPath: hubDb, companyId: 'db-persisted-co' })
    store.registerSeat({ seat: 'ceo', nodeId: 'ceo', token: 'ceo-tok-v1', endpoint: 'http://127.0.0.1:1' })
    store.close()
    expect(resolveHubCompanyId(base, hubDb, () => 'generated-co')).toBe('db-persisted-co')
  })

  it('node.log 与启动错误接入 redactTokenUrls、0600 权限且 registerSeat 不硬编码 seatEpoch: 1', () => {
    expect(redactTokenUrls('dsh web: http://127.0.0.1:4101/?token=sample-secret-value\n'))
      .toBe('dsh web: http://127.0.0.1:4101/?token=<redacted>\n')
    const teamSource = readFileSync(join(ROOT, 'tools/dev/team.ts'), 'utf8')
    expect(teamSource).toContain('decidePreviousTeamAction')
    expect(teamSource).toContain('resolveHubCompanyId')
    expect(teamSource).toContain('flushLineBuffer')
    expect(teamSource).toContain('log.write(redactTokenUrls(')
    expect(teamSource).toContain('mode: 0o600')
    expect(teamSource).not.toContain('seatEpoch: 1')
  })
})


// 负例留证 2026-12-21：BUG-865 —— launcherOwnsBase 只匹配 team.ts，未核验 --base，可误杀另一集群。
describe('BUG-865：team launcher base 精确匹配', () => {
  it('BUG-865：不同 --base 不匹配，同 base 才匹配', () => {
    const line = `node ${join(ROOT, 'tools/dev/team.ts')} --base ${join(ROOT, 'runtime/e2e/team-a')} --roles ceo,cfo`
    expect(teamLauncherCommandBaseMatches(line, join(ROOT, 'runtime/e2e/team-a'), join(ROOT, 'runtime/e2e/team-sim'))).toBe(true)
    expect(teamLauncherCommandBaseMatches(line, join(ROOT, 'runtime/e2e/team-b'), join(ROOT, 'runtime/e2e/team-sim'))).toBe(false)
  })
})

// 负例留证 2026-12-21：BUG-877 —— ps 身份正则 (?:^|[\/]) 漏了空格：相对 argv 的 launcher 与 node 子进程都匹配不到。
describe('BUG-877：相对 argv 的 ps 身份匹配', () => {
  it('BUG-877：teamLauncherCommandMatches 与 teamNodeCommandMatches 接受空格前的相对路径', () => {
    expect(teamLauncherCommandMatches('node --require /app/node_modules/tsx/dist/preflight.cjs --import file:///app/node_modules/tsx/dist/loader.mjs tools/dev/team.ts --base /x')).toBe(true)
    expect(teamLauncherCommandMatches('node /repo/tools/dev/team.ts --base /x')).toBe(true)
    expect(teamNodeCommandMatches('node --import tsx/esm vendor/dsh/apps/cli/src/bin.ts --profile company -- --port 45678 --no-open', 45678)).toBe(true)
    expect(teamNodeCommandMatches('node --import tsx/esm vendor/dsh/apps/cli/src/bin.ts --profile company -- --port 45678 --no-open', 45679)).toBe(false)
  })
})

// 负例留证 2026-12-23：BUG-1128 —— ensureProfilesLink 使用 existsSync 对悬空软链返回 false 后 symlinkSync 抛 EEXIST（红）。
describe('BUG-1128：ensureProfilesLink 悬空软链安全重建', () => {
  it('BUG-1128：悬空软链与错目标软链被安全替换，指向目标 profiles 目录', () => {
    const root = temp()
    const home = join(root, 'node-home')
    const target = join(root, 'dev-home/profiles')
    mkdirSync(home, { recursive: true })
    mkdirSync(target, { recursive: true })
    symlinkSync(join(root, 'nonexistent-old'), join(home, 'profiles'), 'dir')
    ensureProfilesLink(home, target)
    expect(readlinkSync(join(home, 'profiles'))).toBe(target)
  })
})
