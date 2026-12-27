/**
 * `/company-settings` 覆盖率补钉（2026-12-22，keyless 行为用例）。
 *
 * 只补矩阵里漏掉的两条真实行为路径：
 * ① `pulse off` 的 Hub 确认失败（HTTP 非 2xx）→ 可读 error，本地 collaboration.json 不改；
 * ② 写 startup.json 底层抛出的值不是 Error（错误对象被换成字符串）→ 回执仍要点名细节。
 */
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { registerSettingsCommand } from '../../../packages/company-pack/src/host/commands/settings-command.ts'
import * as companyRootModule from '../../../packages/company-pack/src/host/run-bundle/company-root.ts'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'

const CONTENT_DIR = join(ROOT, 'packages/company-pack/content')

type Result = { readonly kind: string; readonly text: string }
type Definition = {
  name: string
  handler: (input: {
    readonly rawInput: string
    readonly agent?: { readonly session?: { readonly header?: { readonly cwd?: string } } }
  }) => Promise<Result>
}

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
  vi.restoreAllMocks()
})

function workspace(): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'settings-command-cov-')))
  mkdirSync(join(root, '.dsh-company', 'kb'), { recursive: true })
  roots.push(root)
  return root
}

function mount(root: string, hub?: {
  readonly hubUrl: string
  readonly hubToken: string
  readonly fetchImpl: (url: string, init: { readonly method: 'GET' | 'POST' | 'PUT' }) => Promise<Response>
}): Definition {
  let definition: Definition | undefined
  const ctx = new Context()
  Object.assign(ctx, { commands: { register: (def: Definition) => { definition = def } } })
  registerSettingsCommand(ctx, {
    workspace: root,
    dataBlocked: false,
    contentDir: CONTENT_DIR,
    text: zh => zh,
    ...(hub === undefined ? {} : { hubCollaboration: hub }),
  })
  return definition as Definition
}

describe('/company-settings 覆盖率补钉', () => {
  it('pulse off：Hub 回 503 → error 回执点名 HTTP 状态，本地 collaboration.json 不改', async () => {
    const root = workspace()
    const collaborationPath = join(root, '.dsh-company/collaboration.json')
    writeFileSync(collaborationPath, JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } },
    }))
    const before = readFileSync(collaborationPath, 'utf8')
    const calls: string[] = []
    const def = mount(root, {
      hubUrl: 'http://hub.local',
      hubToken: 'tok',
      fetchImpl: async (url, init) => {
        calls.push(`${init.method} ${url}`)
        return new Response('hub down', { status: 503 })
      },
    })

    const result = await def.handler({
      rawInput: 'pulse off',
      agent: { session: { header: { cwd: root } } },
    })

    expect(result.kind).toBe('error')
    expect(result.text).toContain('HTTP 503')
    expect(result.text).toContain('本地状态未改')
    expect(calls).toEqual(['POST http://hub.local/pulse/opt-in'])
    expect(readFileSync(collaborationPath, 'utf8')).toBe(before)
  })

  it('写 startup.json 抛出的值不是 Error → 回执仍点名其字符串细节（不丢成 [object Object]）', async () => {
    const root = workspace()
    const def = mount(root)
    const spy = vi.spyOn(companyRootModule, 'writeCompanyAtomic').mockImplementation(() => {
      throw 'disk exploded'
    })
    try {
      const result = await def.handler({
        rawInput: 'set productType business-software',
        agent: { session: { header: { cwd: root } } },
      })
      expect(result.kind).toBe('error')
      expect(result.text).toContain('disk exploded')
      expect(result.text).toContain('写入 startup.json 失败')
    } finally {
      spy.mockRestore()
    }
  })

  it('set 与 reset 写盘成功后派生 refresh 抛错仅告警，不回滚成功回执', async () => {
    const root = workspace()
    mkdirSync(join(root, '.dsh-company/startup-options.json'), { recursive: true })
    const warnings: string[] = []
    const origWarn = console.warn
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
    try {
      const def = mount(root)
      const setRes = await def.handler({
        rawInput: 'set productType business-software',
        agent: { session: { header: { cwd: root } } },
      })
      const resetRes = await def.handler({
        rawInput: 'reset',
        agent: { session: { header: { cwd: root } } },
      })
      expect(setRes.kind).toBe('success')
      expect(resetRes.kind).toBe('success')
      expect(warnings.filter(msg => msg.includes('settings') && msg.includes('refresh failed')).length).toBeGreaterThanOrEqual(2)
    } finally {
      console.warn = origWarn
    }
  })
})
