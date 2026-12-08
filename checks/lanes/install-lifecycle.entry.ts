#!/usr/bin/env node
// 状态：常驻
// 何时跑：install/remove/upgrade/profile 组合/恢复路径改动后；发布前手动
// 成本：keyless（合并自 multi-install / profile-row / interrupted-install / upgrade-while-running）
// 前置：已导出 `_dist/dsh-company-pack-<version>.tgz`
//
// 证明形状：
// A 多 home 隔离 + 用户 profile `cordis.patch.yml` 生效 + 第二 disabled bundle 共存/卸载 + 重复 add 幂等；
// B 非空 home 先有 stock workspace+session 再装 pack + 自定义缺 web-app 反例（presets pending）与重建恢复；
// C remove 后坏 add（损坏/不存在 tarball）不毁公司数据；坏 profile package.json 可诊断且修复恢复；
// D 运行中旧实例升级（remove/add V2）不停服不丢数据，重启后升到 V2 且保留旧 v3 备份与历史 session。
import { spawn, spawnSync, type ChildProcess, type SpawnSyncReturns } from 'node:child_process'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, sep } from 'node:path'
import { pnpmIsolationEnv } from '../../tools/lib/core/dev-install.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { unknownText } from '../../tools/lib/core/window-contract.ts'
import { companyCookie, companyRpc, type CompanyRpcClient } from '../../tools/lib/probe/probe-web.ts'

interface BootedInstance {
  readonly child: ChildProcess
  readonly base: string
  readonly token: string
  readonly output: () => string
}

interface ProfileManifest {
  dsh?: { profile?: { bundles?: unknown[] } }
}

interface BundleManifest {
  id?: unknown
  createdAt?: unknown
  pack?: { version?: unknown }
}

interface PresetsListValue {
  presets?: Array<{ id?: unknown }>
}

interface SessionCreatedValue {
  agentPreset?: unknown
  sessionId?: unknown
  id?: unknown
}

interface SessionListValue {
  items?: Array<{ sessionId?: unknown }>
}

const KEEP = process.argv.includes('--keep')
const BASE = join(ROOT, 'runtime/tmp/install-lifecycle-smoke')
const CLI = join(ROOT, 'vendor/dsh/apps/cli/lib/bin.js')
const PACK = JSON.parse(readFileSync(join(ROOT, 'packages/company-pack/package.json'), 'utf8')) as { version: string }
const TARBALL = join(ROOT, '_dist', `dsh-company-pack-${PACK.version}.tgz`)
const V2_VERSION = (() => {
  const parts = PACK.version.split('.')
  const patch = Number(parts[2])
  if (parts.length !== 3 || !Number.isSafeInteger(patch) || parts[0] === undefined || parts[1] === undefined) {
    throw new Error(`无法从 ${PACK.version} 生成下一版版本`)
  }
  return `${parts[0]}.${parts[1]}.${String(patch + 1)}`
})()
const failures: string[] = []
const active = new Set<ChildProcess>()
const check = (label: string, ok: boolean, detail = ''): void => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${label}${detail === '' ? '' : `（${detail}）`}`)
  if (!ok) failures.push(label)
}
const sha = (p: string): string => createHash('sha256').update(readFileSync(p)).digest('hex')
const envFor = (home: string, workspace: string): Record<string, string | undefined> => ({
  HOME: join(home, 'user'),
  DSH_HOME: join(home, 'dsh'),
  DSH_COMPANY_HOME: workspace,
  PATH: `${join(BASE, 'bin')}:${process.env.PATH ?? ''}`,
  ...pnpmIsolationEnv({ storeDir: join(BASE, 'store'), cacheDir: join(BASE, 'cache') }),
})
const makeHome = (name: string): string => {
  const home = join(BASE, name)
  for (const dir of ['user', 'dsh', 'ws']) mkdirSync(join(home, dir), { recursive: true })
  return home
}
const dsh = (home: string, args: string[], timeout = 300_000): SpawnSyncReturns<string> =>
  spawnSync(join(BASE, 'bin/dsh'), args, {
    cwd: BASE,
    env: envFor(home, join(home, 'ws')),
    encoding: 'utf8',
    timeout,
  })
const install = (home: string, profile: string, spec: string): SpawnSyncReturns<string> =>
  dsh(home, ['plugin', '--profile', profile, 'add', spec])
const initProfile = (home: string, profile: string): SpawnSyncReturns<string> =>
  dsh(home, ['--profile', profile, '--from-default-profile', 'web', '--dump-default-config'], 120_000)
const profileBundles = (home: string, profile: string): unknown[] => {
  const pkg = JSON.parse(readFileSync(join(home, 'dsh/profiles', profile, 'package.json'), 'utf8')) as ProfileManifest
  return pkg.dsh?.profile?.bundles ?? []
}
const boot = (home: string, workspace: string, profile = 'web'): Promise<BootedInstance> => {
  const child = spawn(join(BASE, 'bin/dsh'), ['--profile', profile, '--', '--port', '0', '--no-open'], {
    cwd: BASE,
    env: envFor(home, workspace),
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  active.add(child)
  let output = ''
  child.stdout.on('data', (c: string | Buffer) => { output += String(c) })
  child.stderr.on('data', (c: string | Buffer) => { output += String(c) })
  return new Promise((resolveBoot, reject) => {
    const timer = setTimeout(() => {
      child.kill('SIGTERM')
      active.delete(child)
      reject(new Error(`boot timeout\n${output.slice(-2500)}`))
    }, 90_000)
    const scan = (): void => {
      const m = /http:\/\/127\.0\.0\.1:(\d+)\/\?token=(\S+)/.exec(output)
      if (m === null) return
      clearTimeout(timer)
      resolveBoot({ child, base: `http://127.0.0.1:${String(m[1])}`, token: String(m[2]), output: () => output })
    }
    child.stdout.on('data', scan)
    child.stderr.on('data', scan)
    child.once('exit', (code) => {
      clearTimeout(timer)
      active.delete(child)
      reject(new Error(`boot exited ${String(code)}\n${output.slice(-2500)}`))
    })
  })
}
const stop = (i: BootedInstance | undefined): Promise<void> =>
  new Promise((done) => {
    if (i === undefined) { done(); return }
    active.delete(i.child)
    if (i.child.exitCode !== null) { done(); return }
    i.child.once('exit', () =>{  done() })
    i.child.kill('SIGTERM')
    setTimeout(() => { try { i.child.kill('SIGKILL') } catch { /* gone */ } }, 3000)
  })
const rpc = async (i: BootedInstance): Promise<CompanyRpcClient> => {
  const cookie = await companyCookie({ fetch: globalThis.fetch, base: i.base, token: i.token })
  return companyRpc({ fetch: globalThis.fetch, base: i.base, cookie, prefix: 'life-' })
}
const writeCompany = (workspace: string, name: string): void => {
  mkdirSync(join(workspace, '.dsh-company/kb/ceo/journal'), { recursive: true })
  writeFileSync(join(workspace, '.dsh-company/kb/company.md'), `公司名: ${name}\n`)
  writeFileSync(join(workspace, '.dsh-company/kb/ceo/journal/acme.md'), `# ${name}\n`)
}

try {
  rmSync(BASE, { recursive: true, force: true })
  for (const dir of ['bin', 'store', 'cache']) mkdirSync(join(BASE, dir), { recursive: true })
  writeFileSync(
    join(BASE, 'bin/dsh'),
    `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(CLI)} "$@"\n`,
    { mode: 0o755 },
  )
  if (!existsSync(TARBALL)) throw new Error(`缺 ${TARBALL}；先导出 _dist`)
  console.log(`install-lifecycle-smoke: ${String(TARBALL.split('/').pop())}`)

  // ── 1. 多 home 隔离 + profile-row + 第二 bundle 共存/卸载 + 重复安装幂等 ──
  console.log('① 多 home 隔离、profile patch 与第二 bundle 组合行')
  const homeAcme = makeHome('home-acme')
  const homeBeta = makeHome('home-beta')
  for (const [home, name] of [[homeAcme, 'Acme'], [homeBeta, 'Beta']] as const) {
    check(`${name} 安装成功`, install(home, 'web', `file:${TARBALL}`).status === 0)
    const patchFile = join(home, 'dsh/profiles/web/cordis.patch.yml')
    mkdirSync(join(home, 'dsh/profiles/web'), { recursive: true })
    writeFileSync(
      patchFile,
      '- id: agent-preset-registry\n  name: \'@deepseek-ai/dsh-agent-preset-registry\'\n  config:\n    default: vp-eng\n',
    )
    const again = install(home, 'web', `file:${TARBALL}`)
    check(`${name} 重复 add 保留用户 profile patch`, again.status === 0 && readFileSync(patchFile, 'utf8').includes('default: vp-eng'))
    const ws = join(home, 'ws')
    const booted = await boot(home, ws)
    const r = await rpc(booted)
    const createdCeo = (await r('session/create', { request: { cwd: ws, agentPreset: 'ceo' } })) as SessionCreatedValue
    check(`${name} 可建 ceo 会话`, createdCeo.agentPreset === 'ceo')
    const createdDefault = (await r('session/create', { request: { cwd: ws } })) as SessionCreatedValue
    check(`${name} profile patch 真实生效（default=vp-eng）`, createdDefault.agentPreset === 'vp-eng')
    writeCompany(ws, name)
    await stop(booted)
  }
  const idA = (JSON.parse(readFileSync(join(homeAcme, 'ws/.dsh-company/bundle.json'), 'utf8')) as BundleManifest).id
  const idB = (JSON.parse(readFileSync(join(homeBeta, 'ws/.dsh-company/bundle.json'), 'utf8')) as BundleManifest).id
  check('两个 home 的 bundle id 不同', idA !== idB)
  check(
    '两个 home 的 company.md/journal 不串',
    readFileSync(join(homeAcme, 'ws/.dsh-company/kb/company.md'), 'utf8').includes('Acme')
      && readFileSync(join(homeBeta, 'ws/.dsh-company/kb/company.md'), 'utf8').includes('Beta'),
  )
  check(
    '两个 home 的 session 目录都非空',
    [homeAcme, homeBeta].every(h => existsSync(join(h, 'dsh/sessions')) && readdirSync(join(h, 'dsh/sessions')).length > 0),
  )
  check('重复 add bundle 不重复', profileBundles(homeAcme, 'web').filter(id => id === 'dsh-company-pack').length === 1)

  const extraRow = join(BASE, 'acme-row-bundle')
  mkdirSync(extraRow, { recursive: true })
  const extraPkg = { name: 'acme-row-bundle', version: '0.0.1', dsh: { bundle: { patch: ['./cordis.patch.yml'] } } }
  writeFileSync(join(extraRow, 'package.json'), `${JSON.stringify(extraPkg, null, 2)}\n`)
  writeFileSync(
    join(extraRow, 'cordis.patch.yml'),
    '- insert:\n    - id: acme-disabled-row\n      name: \'@deepseek-ai/dsh-tool-todo\'\n      disabled: true\n',
  )
  check('第二 disabled row bundle 安装成功', install(homeAcme, 'web', `file:${extraRow}`).status === 0)
  check('profile 同时含两个 bundle', ['dsh-company-pack', 'acme-row-bundle'].every(id => profileBundles(homeAcme, 'web').includes(id)))
  const coBoot = await boot(homeAcme, join(homeAcme, 'ws'))
  const coCreated = (await (await rpc(coBoot))('session/create', { request: { cwd: join(homeAcme, 'ws') } })) as SessionCreatedValue
  check('第二 bundle 共存后 default 仍是 vp-eng', coCreated.agentPreset === 'vp-eng')
  await stop(coBoot)
  check('第二 bundle 可卸载', dsh(homeAcme, ['plugin', '--profile', 'web', 'remove', 'acme-row-bundle']).status === 0)
  const postRm = await boot(homeAcme, join(homeAcme, 'ws'))
  const postCreated = (await (await rpc(postRm))('session/create', { request: { cwd: join(homeAcme, 'ws') } })) as SessionCreatedValue
  check('卸载后 default 仍是 vp-eng', postCreated.agentPreset === 'vp-eng')
  await stop(postRm)

  // ── 2. 非空 home + 自定义缺 web-app 反例与恢复 ──
  console.log('② 非空 home 后装 pack & 自定义 profile 反例/恢复')
  const stock = makeHome('home-stock')
  const stockBoot = await boot(stock, join(stock, 'ws'))
  const stockRpc = await rpc(stockBoot)
  await stockRpc('workspace/create', { request: { path: join(stock, 'ws') } })
  const stockSession = (await stockRpc('session/create', {
    request: { cwd: join(stock, 'ws'), agentPreset: 'standard' },
  })) as SessionCreatedValue
  await stop(stockBoot)
  check('非空 home 后装 pack 成功', install(stock, 'web', `file:${TARBALL}`).status === 0)
  const afterStock = await boot(stock, join(stock, 'ws'))
  const stockPresets = ((await (await rpc(afterStock))('agentPresets/list', {})) as PresetsListValue).presets ?? []
  check('非空 home 后 roster 含 ceo', stockPresets.some(p => p.id === 'ceo'))
  check(
    '非空 home 的旧 session 文件仍在',
    existsSync(join(stock, 'dsh/sessions')) && readdirSync(join(stock, 'dsh/sessions')).length > 0,
    unknownText(stockSession.sessionId ?? ''),
  )
  await stop(afterStock)

  const shared = makeHome('home-shared')
  for (const profile of ['web-a', 'web-b']) {
    check(`同 home ${profile} 安装成功`, install(shared, profile, `file:${TARBALL}`).status === 0)
  }
  check('自动 profile 只有 base（缺 web-app）', !profileBundles(shared, 'web-a').includes('@deepseek-ai/dsh-web-app'))
  let customFailed = false
  try {
    const c = await boot(shared, join(shared, 'ws'), 'web-a')
    await rpc(c)
    await stop(c)
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : String(error)
    customFailed = /did not activate|waiting for service: agentPresets|pending/.test(msg)
    check('base-only 自定义 profile 启动失败且诊断指向 presets', customFailed, msg.split('\n')[0] ?? '')
  }
  if (!customFailed) check('base-only 自定义 profile 未失败', false)
  check('官方 --from-default-profile web 重置成功', initProfile(shared, 'web-a').status === 0)
  check('重建后重装 pack 成功', install(shared, 'web-a', `file:${TARBALL}`).status === 0)
  const customBoot = await boot(shared, join(shared, 'ws'), 'web-a')
  const customPresets = ((await (await rpc(customBoot))('agentPresets/list', {})) as PresetsListValue).presets ?? []
  check('补 web-app 后 roster 含 ceo', customPresets.some(p => p.id === 'ceo'))
  await stop(customBoot)

  // ── 3. interrupted-install：remove 后坏 add 不毁数据，坏 profile 可诊断 ──
  console.log('③ interrupted-install：remove 后坏 add 保数据、坏 profile 可诊断')
  const intr = makeHome('home-interrupted')
  const iws = join(intr, 'ws')
  check('interrupted 首次安装成功', install(intr, 'web', `file:${TARBALL}`).status === 0)
  const iFirst = await boot(intr, iws)
  await (await rpc(iFirst))('session/create', { request: { cwd: iws, agentPreset: 'ceo' } })
  writeCompany(iws, 'Acme')
  mkdirSync(join(iws, '.dsh-company/deliverables/2026-10-26-a'), { recursive: true })
  writeFileSync(join(iws, '.dsh-company/deliverables/2026-10-26-a/final.md'), '# final\n')
  const snap = {
    company: sha(join(iws, '.dsh-company/kb/company.md')),
    journal: sha(join(iws, '.dsh-company/kb/ceo/journal/acme.md')),
    final: sha(join(iws, '.dsh-company/deliverables/2026-10-26-a/final.md')),
  }
  const sessionsBefore = readdirSync(join(intr, 'dsh/sessions')).length
  await stop(iFirst)
  check('remove 成功', dsh(intr, ['plugin', '--profile', 'web', 'remove', 'dsh-company-pack']).status === 0)
  check('remove 后 bundles 不含 pack', !profileBundles(intr, 'web').includes('dsh-company-pack'))
  check(
    'remove 后 workspace run bundle / home 身份 / presented 账本仍在',
    existsSync(join(iws, '.dsh-company/bundle.json'))
      && existsSync(join(intr, 'dsh/company/identity')) && readdirSync(join(intr, 'dsh/company/identity')).length > 0
      && existsSync(join(intr, 'dsh/storages/company_run_bundle_ledger.json')),
  )
  const corrupt = join(BASE, 'corrupt.tgz')
  const bytes = readFileSync(TARBALL)
  const lastIdx = bytes.length - 1
  if (lastIdx >= 0 && bytes[lastIdx] !== undefined) bytes[lastIdx] ^= 0xff
  writeFileSync(corrupt, bytes)
  check('损坏 tarball add 失败', install(intr, 'web', `file:${corrupt}`).status !== 0)
  check('损坏 add 后 bundles 仍不含 pack', !profileBundles(intr, 'web').includes('dsh-company-pack'))
  check('不存在 tarball add 失败', install(intr, 'web', `file:${join(BASE, 'missing.tgz')}`).status !== 0)
  check('不存在 add 后 bundles 仍不含 pack', !profileBundles(intr, 'web').includes('dsh-company-pack'))
  check(
    '坏 add 后数据与 session 仍在',
    sha(join(iws, '.dsh-company/kb/company.md')) === snap.company
      && sha(join(iws, '.dsh-company/kb/ceo/journal/acme.md')) === snap.journal
      && sha(join(iws, '.dsh-company/deliverables/2026-10-26-a/final.md')) === snap.final
      && readdirSync(join(intr, 'dsh/sessions')).length === sessionsBefore,
  )
  check('re-add 好包成功', install(intr, 'web', `file:${TARBALL}`).status === 0)
  const manifestPath = join(intr, 'dsh/profiles/web/package.json')
  const goodManifest = readFileSync(manifestPath, 'utf8')
  writeFileSync(manifestPath, goodManifest.slice(0, Math.floor(goodManifest.length / 2)))
  let badPkgFailed = false
  let badPkgDiag = ''
  try {
    const broken = await boot(intr, iws)
    await stop(broken)
  } catch (error: unknown) {
    badPkgFailed = true
    badPkgDiag = error instanceof Error ? error.message : String(error)
  }
  check('坏 profile package 启动失败且可诊断', badPkgFailed && /JSON|Unexpected|package\.json|parse/i.test(badPkgDiag))
  writeFileSync(manifestPath, goodManifest)
  const iThird = await boot(intr, iws)
  const thirdPresets = ((await (await rpc(iThird))('agentPresets/list', {})) as PresetsListValue).presets ?? []
  check('修复 profile 后 boot 恢复', thirdPresets.some(p => p.id === 'ceo'))
  await stop(iThird)

  // ── 4. upgrade-while-running：运行中旧实例升级 V2 ──
  console.log(`④ upgrade-while-running：运行中升级到 ${V2_VERSION}`)
  const up = makeHome('home-upgrade')
  const uws = join(up, 'ws')
  check('upgrade 当前版安装成功', install(up, 'web', `file:${TARBALL}`).status === 0)
  const oldInst = await boot(up, uws)
  const oldRpc = await rpc(oldInst)
  const created = (await oldRpc('session/create', { request: { cwd: uws, agentPreset: 'ceo' } })) as SessionCreatedValue
  const sessionId = created.sessionId ?? created.id
  const v1Bundle = JSON.parse(readFileSync(join(uws, '.dsh-company/bundle.json'), 'utf8')) as BundleManifest
  check(`V1 首启写身份 ${PACK.version}`, v1Bundle.pack?.version === PACK.version)
  writeCompany(uws, 'Acme')

  const v2Pack = join(BASE, 'pack-v2')
  cpSync(join(ROOT, 'packages/company-pack'), v2Pack, {
    recursive: true,
    filter: p => !p.split(sep).includes('node_modules') && !p.split(sep).includes('.git'),
  })
  const v2Pkg = JSON.parse(readFileSync(join(v2Pack, 'package.json'), 'utf8')) as { version: string }
  v2Pkg.version = V2_VERSION
  writeFileSync(join(v2Pack, 'package.json'), `${JSON.stringify(v2Pkg, null, 2)}\n`)
  const V2_TGZ = join(BASE, `dsh-company-pack-${V2_VERSION}.tgz`)
  const packed = spawnSync('npm', ['pack', '--pack-destination', BASE], {
    cwd: v2Pack,
    env: envFor(up, uws),
    encoding: 'utf8',
    timeout: 120_000,
  })
  check(`${V2_VERSION} tarball 产出`, packed.status === 0 && existsSync(V2_TGZ))
  check('运行中 remove 成功', dsh(up, ['plugin', '--profile', 'web', 'remove', 'dsh-company-pack']).status === 0)
  check(`运行中 add ${V2_VERSION} 成功`, install(up, 'web', `file:${V2_TGZ}`).status === 0)
  const midSession = (await oldRpc('session/create', { request: { cwd: uws, agentPreset: 'vp-eng' } })) as SessionCreatedValue
  const midPresets = ((await oldRpc('agentPresets/list', {})) as PresetsListValue).presets ?? []
  check('旧实例仍可创建会话与响应 RPC', Boolean(midSession.sessionId ?? midSession.id) && midPresets.some(p => p.id === 'ceo'))
  await stop(oldInst)

  const nextInst = await boot(up, uws)
  const nextRpc = await rpc(nextInst)
  const bundle = JSON.parse(readFileSync(join(uws, '.dsh-company/bundle.json'), 'utf8')) as BundleManifest
  check('bundle 身份保留 id/createdAt（升级不改身份）', bundle.id === v1Bundle.id && bundle.createdAt === v1Bundle.createdAt)
  check(`bundle pack.version 跟到 ${V2_VERSION}`, bundle.pack?.version === V2_VERSION)
  check(`profile 声明已切到 ${V2_VERSION}`, readFileSync(join(up, 'dsh/profiles/web/package.json'), 'utf8').includes(V2_VERSION))
  const nextPresets = ((await nextRpc('agentPresets/list', {})) as PresetsListValue).presets ?? []
  check('重启后 roster 仍含 ceo', nextPresets.some(p => p.id === 'ceo'))
  const versionBackup = join(uws, `.dsh-company/bundle.json.v3-${PACK.version}.bak`)
  const backupBundle = existsSync(versionBackup)
    ? (JSON.parse(readFileSync(versionBackup, 'utf8')) as BundleManifest)
    : undefined
  check(`升级保留旧字节 ${String(versionBackup.split(sep).pop())}`, backupBundle?.pack?.version === PACK.version)
  const listed = ((await nextRpc('session/list', { _request: {} })) as SessionListValue).items ?? []
  check('旧 session 仍在 session/list', listed.some(item => item.sessionId === sessionId))
  check('数据仍在', readFileSync(join(uws, '.dsh-company/kb/company.md'), 'utf8').includes('Acme'))
  await stop(nextInst)
} catch (error: unknown) {
  const err = error instanceof Error ? error : new Error(String(error))
  failures.push(err.message)
  console.error(`install-lifecycle-smoke: ${err.stack ?? err.message}`)
} finally {
  for (const child of active) { try { child.kill('SIGTERM') } catch { /* gone */ } }
  if (!KEEP) rmSync(BASE, { recursive: true, force: true })
}
const summary = failures.length === 0
  ? '\ninstall-lifecycle-smoke: ALL PASS'
  : `\ninstall-lifecycle-smoke: ${String(failures.length)} FAILURE(S)\n  - ${failures.join('\n  - ')}`
console.log(summary)
process.exitCode = failures.length === 0 ? 0 : 1
