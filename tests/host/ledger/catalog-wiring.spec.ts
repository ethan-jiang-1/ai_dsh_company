/**
 * host 成品目录接线（2026-11-01 v3）：`apply()` 注册的 `session/event` 监听把 present
 * 写进 host-only 账本并重生成 `.dsh-company/kb/deliverables-index.json`；不写 workspace 根。
 */
import { Context } from '@deepseek-ai/cordis'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { apply } from '../../../packages/company-pack/src/index.ts'
import { createTempEnv, type TempEnv } from '../../support/temp-env.ts'
import { provideTypedService } from '../../support/typed-host-fixtures.ts'
import { catalogPath } from '../../../packages/company-pack/src/host/ledger/catalog.ts'
import { ledgerFilePath, ledgerKey } from '../../../packages/company-pack/src/host/ledger/presented-domain.ts'
import { canonicalPath } from '../../../packages/company-pack/src/host/run-bundle/paths.ts'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'

let root: string
let workspace: string
let env: TempEnv
const rel = `${RUN_BUNDLE_PATHS.deliverables}/2026-10-25-alpha/final.md`

async function waitFor(check: () => boolean, timeoutMs = 2_000): Promise<void> {
  const started = Date.now()
  while (!check()) {
    if (Date.now() - started > timeoutMs) throw new Error('waitFor timeout')
    await new Promise(resolve => setTimeout(resolve, 20))
  }
}

beforeEach(() => {
  env = createTempEnv('catalog-wiring-')
  root = env.dir
  workspace = env.workspace
  mkdirSync(join(workspace, RUN_BUNDLE_PATHS.deliverables, '2026-10-25-alpha'), { recursive: true })
  writeFileSync(join(workspace, RUN_BUNDLE_PATHS.deliverables, '2026-10-25-alpha/final.md'), '# final\n')
  writeFileSync(join(workspace, RUN_BUNDLE_PATHS.deliverables, '2026-10-25-alpha/meta.md'),
    'slug: alpha\nkickoff: 2026-10-25\ntype: decision\nresult: completed\nsummary: wiring\n')
  env.set({ DSH_HOME: root, DSH_COMPANY_HOME: workspace })
})

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
  env.cleanup()
})

function realHostCtx(options: { domain?: boolean } = {}) {
  const ctx = new Context()
  const commands: unknown[] = []
  const records = new Map<string, unknown>()
  const warnings: string[] = []
  const warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
  Object.defineProperty(ctx, 'logger', {
    configurable: true,
    value: Object.assign(() => ({ info: () => {}, warn, error: () => {} }), { info: () => {}, warn, error: () => {} }),
  })
  provideTypedService(ctx, 'tools', { register: () => () => {} })
  provideTypedService(ctx, 'commands', { register: (def: unknown) => { commands.push(def); return () => {} } })
  if (options.domain === true) {
    const table = {
      get: (key: string) => records.get(key),
      put: async (key: string, value: unknown) => { records.set(key, value) },
    }
    const handle = { name: 'company_run_bundle_ledger', table: () => table, close: async () => {} }
    provideTypedService(ctx, 'storageDomain', { open: async () => handle })
  }
  disposers.push(() => ctx.fiber.dispose())
  const emit = (event: string, ...args: unknown[]) => {
    Reflect.apply(Reflect.get(ctx, 'emit'), ctx, [event, ...args])
  }
  return { ctx, commands, records, warnings, emit }
}

describe('host catalog wiring', () => {
  it('present 事件写 host-only 账本并重生成索引', async () => {
    const { ctx, emit } = realHostCtx()
    await apply(ctx, {})
    await waitFor(() => existsSync(catalogPath(workspace)))
    const before = JSON.parse(readFileSync(catalogPath(workspace), 'utf8')) as { entries: { presented: boolean | null }[] }
    expect(before.entries).toHaveLength(1)
    expect(before.entries[0]?.presented).toBeNull()

    emit('session/event', {}, { type: 'deliverables/presented', data: { files: [{ path: join(workspace, rel) }] } })
    await waitFor(() => {
      const current = JSON.parse(readFileSync(catalogPath(workspace), 'utf8')) as { entries: { presented: boolean | null }[] }
      return current.entries[0]?.presented === true
    })
    const ledger = JSON.parse(readFileSync(ledgerFilePath(root, canonicalPath(workspace)), 'utf8')) as { paths: Record<string, boolean> }
    expect(ledger.paths[rel]).toBe(true)
    expect(existsSync(join(workspace, RUN_BUNDLE_PATHS.presented))).toBe(false)
  })

  it('domain 可用时走 domain，按 workspace key 分区；模型写 workspace 文件不改权威', async () => {
    const { ctx, records, emit } = realHostCtx({ domain: true })
    await apply(ctx, {})
    await waitFor(() => records.has(ledgerKey(canonicalPath(workspace))))
    expect(records.get(ledgerKey(canonicalPath(workspace)))).toMatchObject({ workspace: canonicalPath(workspace), paths: {} })
    const before = JSON.parse(readFileSync(catalogPath(workspace), 'utf8')) as { entries: { presented: boolean | null }[] }
    expect(before.entries[0]?.presented).toBeNull()

    // 模型/外部直接往盘上写一份成品目录（不经 present）：盘上出现 ≠ 成品。
    // 权威只来自 present 事件 + domain 账本；索引重生成后，多出来的目录只能是「未核」（null）。
    mkdirSync(join(workspace, RUN_BUNDLE_PATHS.deliverables, '2026-10-26-model'), { recursive: true })
    writeFileSync(join(workspace, RUN_BUNDLE_PATHS.deliverables, '2026-10-26-model/final.md'), '# model wrote this\n')
    emit('session/event', {}, { type: 'deliverables/presented', data: { files: [{ path: join(workspace, rel) }] } })
    await waitFor(() => {
      const current = JSON.parse(readFileSync(catalogPath(workspace), 'utf8')) as { entries: { presented: boolean | null }[] }
      return current.entries.some(entry => entry.presented === true)
    })
    const after = JSON.parse(readFileSync(catalogPath(workspace), 'utf8')) as { entries: { dir: string; presented: boolean | null }[] }
    expect(after.entries.find(entry => entry.dir === '2026-10-25-alpha')?.presented).toBe(true)
    expect(after.entries.find(entry => entry.dir === '2026-10-26-model')?.presented).toBeNull()
  })

  it('host guard：session cwd 不在 workspace → 告警；子目录 → 提示用根', async () => {
    const { ctx, warnings, emit } = realHostCtx()
    await apply(ctx, {})
    emit('api-session/added', { origin: 'root', sessionId: 'session-outside', cwd: join(root, 'elsewhere'), running: true })
    expect(warnings.some(message => message.includes('不在 workspace'))).toBe(true)
    emit('api-session/added', { origin: 'root', sessionId: 'session-inside', cwd: workspace, running: true })
    expect(warnings.some(message => message.includes('session-inside'))).toBe(false)
    mkdirSync(join(workspace, 'sub'), { recursive: true })
    emit('api-session/added', { origin: 'root', sessionId: 'session-sub', cwd: join(workspace, 'sub'), running: true })
    expect(warnings.some(message => message.includes('不是根'))).toBe(true)
  })

  it('损坏的 bundle.json 告警且不覆盖', async () => {
    mkdirSync(join(workspace, RUN_BUNDLE_PATHS.root), { recursive: true })
    const path = join(workspace, RUN_BUNDLE_PATHS.manifest)
    writeFileSync(path, '{"v":3,"id":"cut')
    const { ctx, warnings } = realHostCtx()
    await apply(ctx, {})
    expect(warnings.some(message => message.includes('bundle.json 损坏'))).toBe(true)
    expect(readFileSync(path, 'utf8')).toBe('{"v":3,"id":"cut')
  })
})

describe('deliverables 审计命令', () => {
  it('/deliverables audit 写 false 并重生成索引', async () => {
    const { ctx, commands } = realHostCtx()
    await apply(ctx, {})
    await waitFor(() => existsSync(catalogPath(workspace)))
    const command = commands.find(entry => (entry as { name?: string }).name === 'deliverables') as { handler: (input: unknown) => Promise<unknown> } | undefined
    expect(command).toBeDefined()
    const result = await command!.handler({ rawInput: `audit ${rel} false`, agent: undefined, signal: new AbortController().signal })
    expect(result).toMatchObject({ kind: 'success' })
    const ledger = JSON.parse(readFileSync(ledgerFilePath(root, canonicalPath(workspace)), 'utf8')) as { paths: Record<string, boolean> }
    expect(ledger.paths[rel]).toBe(false)
    const catalog = JSON.parse(readFileSync(catalogPath(workspace), 'utf8')) as { entries: { presented: boolean | null }[] }
    expect(catalog.entries[0]?.presented).toBe(false)
  })
})
