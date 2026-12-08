#!/usr/bin/env node
// 状态：常驻
// 何时跑：present 事件 → catalog/账本接线、run bundle 路径改动后
// 成本：秒级 keyless（临时 home/workspace + host apply + 假 session/event；不调模型）
// 用法：node --import tsx/esm checks/lanes/present-catalog.e2e.ts
// 为什么带 tsx：本脚本 import src/**.ts（源码面）；plain node 的 strip-only 模式不支持参数属性等
//   TS-only 语法——2026-11-13 release --verify 实测 ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX
//   （startup-watch.ts:104 的 constructor 参数属性）。
//
// 证明：host apply 注册的 session/event 监听把 `.dsh-company/deliverables/.../final.md` 的 present
// 写进 host-only 账本，并重生成 `.dsh-company/kb/deliverables-index.json`；workspace 不写旧 W 账本。
import { Context } from '@deepseek-ai/cordis'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../../packages/company-pack/src/index.ts'
import { ledgerFilePath } from '../../packages/company-pack/src/host/ledger/presented-domain.ts'
import { canonicalPath } from '../../packages/company-pack/src/host/run-bundle/paths.ts'
import { RUN_BUNDLE_PATHS } from '../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'

const failures: string[] = []
const check = (label: string, ok: boolean, detail = ''): void => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${label}${detail === '' ? '' : `（${detail}）`}`)
  if (!ok) failures.push(label)
}
const sleep = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms))
async function waitFor(predicate: () => boolean, label: string, timeoutMs = 5_000): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error(`waitFor 超时：${label}`)
    await sleep(25)
  }
}

const root = realpathSync(mkdtempSync(join(tmpdir(), 'present-catalog-')))
const workspace = join(root, 'workspace')
const home = join(root, 'home')
const saved = { DSH_HOME: process.env.DSH_HOME, DSH_COMPANY_HOME: process.env.DSH_COMPANY_HOME }
process.env.DSH_HOME = home
process.env.DSH_COMPANY_HOME = workspace

const ctx = new Context()
try {
  mkdirSync(join(workspace, RUN_BUNDLE_PATHS.deliverables, '2026-10-25-alpha'), { recursive: true })
  mkdirSync(home, { recursive: true })
  const rel = `${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-alpha/final.md`
  writeFileSync(join(workspace, rel), '# final\n')
  writeFileSync(
    join(workspace, RUN_BUNDLE_PATHS.deliverables, '2026-10-25-alpha/meta.md'),
    'slug: alpha\nkickoff: 2026-10-25\ntype: decision\nresult: completed\nsummary: present e2e\n',
  )

  const warn = (...args: unknown[]): void => { console.error(`  warn ${args.map(String).join(' ')}`) }
  Object.defineProperty(ctx, 'logger', {
    configurable: true,
    value: Object.assign(() => ({ info: () => {}, warn, error: () => {} }), { info: () => {}, warn, error: () => {} }),
  })
  ctx.provide('tools', { register: () => () => {} } as never)
  ctx.provide('commands', { register: () => () => {} } as never)
  ctx.provide('approval', {} as never)
  ctx.provide('workspaceRegistry', { create: () => Promise.resolve({ id: 'ws-test', path: workspace }) } as never)

  await apply(ctx)
  const catalogPath = join(workspace, RUN_BUNDLE_PATHS.catalog)
  await waitFor(() => existsSync(catalogPath), '首启 catalog')
  const before = JSON.parse(readFileSync(catalogPath, 'utf8')) as { entries?: Array<{ presented?: unknown }> }
  check('首启生成 catalog（presented=null）', before.entries?.length === 1 && before.entries[0]?.presented === null)

  const event = { type: 'deliverables/presented', data: { files: [{ path: join(workspace, rel) }] } }
  ctx.emit('session/event' as never, {} as never, event as never)
  await waitFor(() => {
    try {
      const current = JSON.parse(readFileSync(catalogPath, 'utf8')) as { entries?: Array<{ presented?: unknown }> }
      return current.entries?.[0]?.presented === true
    } catch { return false }
  }, 'present 投影')
  const after = JSON.parse(readFileSync(catalogPath, 'utf8')) as { entries?: Array<{ presented?: unknown }> }
  check('present 后 catalog presented=true', after.entries?.[0]?.presented === true)

  const ledger = JSON.parse(readFileSync(ledgerFilePath(home, canonicalPath(workspace)), 'utf8')) as {
    paths?: Record<string, unknown>
  }
  check('host-only 账本记录 .dsh-company 路径', ledger.paths?.[rel] === true, JSON.stringify(ledger.paths))
  check('workspace 不写旧 W 账本', !existsSync(join(workspace, RUN_BUNDLE_PATHS.presented)))
} catch (error: unknown) {
  const err = error instanceof Error ? error : new Error(String(error))
  failures.push(err.message)
  console.error(`present-catalog-smoke: ${err.stack ?? err.message}`)
} finally {
  await ctx.fiber.dispose().catch(() => {})
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) Reflect.deleteProperty(process.env, key)
    else process.env[key] = value
  }
  rmSync(root, { recursive: true, force: true })
}

const summary = failures.length === 0
  ? '\npresent-catalog-smoke: ALL PASS'
  : `\npresent-catalog-smoke: ${String(failures.length)} FAILURE(S)\n  - ${failures.join('\n  - ')}`
console.log(summary)
process.exitCode = failures.length === 0 ? 0 : 1
