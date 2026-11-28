#!/usr/bin/env node
// 状态：常驻
// 何时跑：升级/替换 profile、运行中安装边界改动后；发布前手动
// 成本：~2 分钟 keyless（当前版 boot 中 remove/add 下一 patch，再重启验证）
// 前置：已导出当前 `_dist` tarball；当前 pack 可 npm pack
//
// 证明形状：运行中的旧实例不因 profile 包被替换而崩/丢数据；重启后升到新版本，旧 session 仍在。
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve, sep } from 'node:path'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.mjs'
import { pnpmIsolationEnv } from '../../tools/lib/core/dev-install.mjs'
import { companyCookie, companyRpc } from '../../tools/lib/probe/probe-web.mjs'

const BASE = join(ROOT, 'runtime/upgrade-while-running-smoke')
const CLI = join(ROOT, 'vendor/dsh/apps/cli/lib/bin.js')
const PACK = JSON.parse(readFileSync(join(ROOT, 'packages/company-pack/package.json'), 'utf8'))
const V1 = join(ROOT, '_dist', `dsh-company-pack-${PACK.version}.tgz`)
const V2_VERSION = (() => {
  const parts = PACK.version.split('.')
  const patch = Number(parts[2])
  if (parts.length !== 3 || !Number.isSafeInteger(patch)) throw new Error(`无法从 ${PACK.version} 生成下一版版本`)
  return `${parts[0]}.${parts[1]}.${String(patch + 1)}`
})()
const V2 = join(BASE, `dsh-company-pack-${V2_VERSION}.tgz`)
const HOME = join(BASE, 'home'); const WS = join(HOME, 'company-workspace')
const failures = []; const active = new Set()
const check = (label, ok, detail = '') => { console.log(`  ${ok ? 'PASS' : 'FAIL'} ${label}${detail ? `（${detail}）` : ''}`); if (!ok) failures.push(label) }
const env = { HOME: join(BASE, 'user'), DSH_HOME: HOME, DSH_COMPANY_HOME: WS, PATH: `${join(BASE, 'bin')}:${process.env.PATH}`, ...pnpmIsolationEnv({ storeDir: join(BASE, 'store'), cacheDir: join(BASE, 'cache') }) }
const dsh = args => spawnSync(join(BASE, 'bin/dsh'), args, { cwd: BASE, env, encoding: 'utf8', timeout: 300_000 })
const boot = () => {
  const child = spawn(join(BASE, 'bin/dsh'), ['--profile', 'web', '--', '--port', '0', '--no-open'], { cwd: BASE, env, stdio: ['ignore', 'pipe', 'pipe'] })
  active.add(child); let output = ''
  child.stdout.on('data', c => { output += c }); child.stderr.on('data', c => { output += c })
  return new Promise((resolveBoot, reject) => {
    const timer = setTimeout(() => { child.kill('SIGTERM'); active.delete(child); reject(new Error(output.slice(-2500))) }, 60_000)
    const scan = () => { const m = /http:\/\/127\.0\.0\.1:(\d+)\/\?token=(\S+)/.exec(output); if (m) { clearTimeout(timer); resolveBoot({ child, base: `http://127.0.0.1:${m[1]}`, token: m[2], output: () => output }) } }
    child.stdout.on('data', scan); child.stderr.on('data', scan)
    child.once('exit', code => { clearTimeout(timer); active.delete(child); reject(new Error(`exit ${String(code)}\n${output.slice(-2500)}`)) })
  })
}
const stop = i => new Promise(done => { active.delete(i.child); if (i.child.exitCode !== null) return done(); i.child.once('exit', done); i.child.kill('SIGTERM') })
const rpc = async i => { const cookie = await companyCookie({ fetch: globalThis.fetch, base: i.base, token: i.token }); return companyRpc({ fetch: globalThis.fetch, base: i.base, cookie, prefix: 'upw-' }) }

try {
  rmSync(BASE, { recursive: true, force: true }); mkdirSync(join(BASE, 'bin'), { recursive: true }); mkdirSync(join(BASE, 'user'), { recursive: true }); mkdirSync(WS, { recursive: true })
  writeFileSync(join(BASE, 'bin/dsh'), `#!/bin/sh\nexec ${JSON.stringify(process.execPath)} ${JSON.stringify(CLI)} "$@"\n`, { mode: 0o755 })
  if (!existsSync(V1)) throw new Error(`缺 ${V1}；先导出 _dist`)
  check('当前版安装成功', dsh(['plugin', '--profile', 'web', 'add', `file:${V1}`]).status === 0)
  const old = await boot(); const oldRpc = await rpc(old)
  const created = await oldRpc('session/create', { request: { cwd: WS, agentPreset: 'ceo' } })
  const sessionId = created?.sessionId ?? created?.id
  check('旧实例可建 session', created?.agentPreset === 'ceo')
  const v1Manifest = join(WS, '.dsh-company/bundle.json')
  const v1Bundle = existsSync(v1Manifest) ? JSON.parse(readFileSync(v1Manifest, 'utf8')) : null
  check(`V1 首启写身份 ${PACK.version}`, v1Bundle?.pack?.version === PACK.version, String(v1Bundle?.pack?.version ?? 'missing'))
  mkdirSync(join(WS, '.dsh-company/kb/ceo/journal'), { recursive: true })
  writeFileSync(join(WS, '.dsh-company/kb/company.md'), '公司名: Acme\n')
  writeFileSync(join(WS, '.dsh-company/kb/ceo/journal/acme.md'), '# Acme\n')

  console.log(`① 构造 ${V2_VERSION} tarball`)
  const v2Pack = join(BASE, 'pack-v2')
  cpSync(join(ROOT, 'packages/company-pack'), v2Pack, { recursive: true, filter: p => !p.split(sep).includes('node_modules') && !p.split(sep).includes('.git') })
  const manifest = JSON.parse(readFileSync(join(v2Pack, 'package.json'), 'utf8'))
  manifest.version = V2_VERSION
  writeFileSync(join(v2Pack, 'package.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  writeFileSync(join(v2Pack, 'content/templates/weekly-report.md'), `${readFileSync(join(v2Pack, 'content/templates/weekly-report.md'), 'utf8')}\n<!-- while-running-v2 -->\n`)
  const packed = spawnSync('npm', ['pack', '--pack-destination', BASE], { cwd: v2Pack, env, encoding: 'utf8', timeout: 120_000 })
  check(`${V2_VERSION} tarball 产出`, packed.status === 0 && existsSync(V2), (packed.stderr ?? '').slice(-160))

  console.log(`② 旧实例仍在运行时 remove/add ${V2_VERSION}`)
  const removed = dsh(['plugin', '--profile', 'web', 'remove', 'dsh-company-pack'])
  check('运行中 remove 成功', removed.status === 0, `exit=${String(removed.status)}`)
  const added = dsh(['plugin', '--profile', 'web', 'add', `file:${V2}`])
  check(`运行中 add ${V2_VERSION} 成功`, added.status === 0, `exit=${String(added.status)} ${(added.stderr ?? '').slice(-160)}`)
  let oldAlive = false
  try {
    const r = await oldRpc('agentPresets/list', {})
    oldAlive = (r.presets ?? []).some(p => p.id === 'ceo')
    check('旧实例仍可响应 RPC', oldAlive)
    const again = await oldRpc('session/create', { request: { cwd: WS, agentPreset: 'vp-eng' } })
    check('旧实例仍可建新 session', again?.agentPreset === 'vp-eng')
  } catch (error) { check('旧实例仍可响应 RPC', false, String(error.message).split('\n')[0]) }
  await stop(old)

  console.log(`③ 重启到 ${V2_VERSION}：会话/数据还在`)
  const next = await boot(); const nextRpc = await rpc(next)
  const bundle = JSON.parse(readFileSync(join(WS, '.dsh-company/bundle.json'), 'utf8'))
  // BUG-256 起（2026-11-18）语义：同 name 的版本变化 = 正常升级——保留 id/createdAt，pack.version
  // 跟到新装版本；旧字节按 BUG-279 备份成 `bundle.json.v3-<old>.bak` 供回看。不是「创建版本永远不变」。
  check('bundle 身份保留 id/createdAt（升级不改身份）',
    bundle?.id === v1Bundle?.id && bundle?.createdAt === v1Bundle?.createdAt,
    `${String(bundle?.id)} / ${String(bundle?.createdAt)}`)
  check(`bundle pack.version 跟到 ${V2_VERSION}`, bundle?.pack?.version === V2_VERSION, String(bundle?.pack?.version))
  const versionBackup = join(WS, `.dsh-company/bundle.json.v3-${PACK.version}.bak`)
  check(`升级保留旧字节 ${versionBackup.split(sep).pop()}`,
    existsSync(versionBackup) && JSON.parse(readFileSync(versionBackup, 'utf8'))?.pack?.version === PACK.version)
  check(`profile 依赖已到 ${V2_VERSION}`,
    readFileSync(join(HOME, 'profiles/web/package.json'), 'utf8').includes(V2_VERSION))
  check('重启后 roster 含 ceo', (await nextRpc('agentPresets/list', {})).presets?.some(p => p.id === 'ceo') === true)
  check('旧 session 仍在 session/list', (await nextRpc('session/list', { _request: {} })).items?.some(item => item.sessionId === sessionId) === true, String(sessionId))
  check('数据仍在', readFileSync(join(WS, '.dsh-company/kb/company.md'), 'utf8').includes('Acme') && readFileSync(join(WS, '.dsh-company/kb/ceo/journal/acme.md'), 'utf8').includes('Acme'))
  await stop(next)
} catch (error) { failures.push(error.message); console.error(`upgrade-while-running-smoke: ${error.stack ?? error.message}`) }
finally {
  for (const child of active) { try { child.kill('SIGTERM') } catch { /* gone */ } }
  if (!process.argv.includes('--keep')) rmSync(BASE, { recursive: true, force: true })
}
console.log(failures.length === 0 ? '\nupgrade-while-running-smoke: ALL PASS' : `\nupgrade-while-running-smoke: ${failures.length} FAILURE(S)\n  - ${failures.join('\n  - ')}`)
process.exitCode = failures.length === 0 ? 0 : 1
