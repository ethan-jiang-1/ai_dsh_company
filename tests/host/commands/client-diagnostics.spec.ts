import { Context } from '@deepseek-ai/cordis'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  CACHE_COMPANY_REL,
  CLIENT_ERRORS_REL,
  registerClientDiagnostics,
  type ClientDiagnosticsOptions,
} from '../../../packages/company-pack/src/host/commands/client-diagnostics.ts'
import { createCompanyLanguageState } from '../../../packages/company-pack/src/host/language/company-language.ts'
import { HOST_LOG_REL } from '../../../packages/company-pack/src/host/logging/host-observability.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'

interface RegisteredCommand {
  readonly name: string
  readonly description: string
  readonly input: { readonly hint: string }
  readonly handler: (input: { readonly rawInput: string }) => Promise<{ readonly kind: 'success' | 'error'; readonly text: string }>
}

const tempDirs: string[] = []
function makeHome(): string {
  const dir = mkdtempSync(join(tmpdir(), 'client-diagnostics-spec-'))
  tempDirs.push(dir)
  return dir
}
const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

function mountDiagnostics(dshHome: string, options: ClientDiagnosticsOptions = {}): RegisteredCommand {
  let current: RegisteredCommand | undefined
  const ctx = new Context()
  ctx.provide('commands', {
    register: (def: RegisteredCommand) => {
      current = def
      return () => { current = undefined }
    },
  } as never)
  registerClientDiagnostics(ctx, dshHome, options)
  disposers.push(() => ctx.fiber.dispose())
  return current!
}

describe('registerClientDiagnostics (/company-diagnostics)', () => {
  it('无参或 status 返回中文运行态自检摘要（含 workspace、可写态、健康 preset、索引体积、最近错误）', async () => {
    const home = makeHome()
    mkdirSync(join(home, CACHE_COMPANY_REL), { recursive: true })
    writeFileSync(join(home, CACHE_COMPANY_REL, 'session-search-company.db'), Buffer.alloc(2048))
    writeFileSync(join(home, CACHE_COMPANY_REL, 'session-search-company.db-wal'), Buffer.alloc(512))
    const cmd = mountDiagnostics(home, {
      workspace: '/repo/company-workspace',
      dataBlocked: false,
      presetHealth: { report: async () => ({ ready: true, broken: [] }) },
      clientReadiness: {
        report: () => ({
          state: 'ready',
          packageName: 'dsh-company-pack',
          expected: ['@fixture/a', '@fixture/b'],
          present: ['@fixture/a', '@fixture/b'],
          missing: [],
        }),
      },
    })

    const writeRes = await cmd.handler({
      rawInput: ` client-error ${encodeURIComponent(JSON.stringify({
        kind: 'error',
        message: 'boom at http://localhost:3000/?token=secret123',
      }))}`,
    })
    expect(writeRes.kind).toBe('success')

    for (const rawInput of ['', '   ', ' status ']) {
      const res = await cmd.handler({ rawInput })
      expect(res.kind).toBe('success')
      expect(res.text).toContain('company-workspace')
      expect(res.text).not.toContain('/repo/company-workspace')
      expect(res.text).toContain('正常可写')
      expect(res.text).toContain('全部正常（0 broken）')
      expect(res.text).toContain('客户端模块：就绪（2/2 条声明依赖在场）')
      expect(res.text).toContain('2.5 KiB')
      expect(res.text).toContain('共 2 个文件')
      expect(res.text).toContain('boom at http://localhost:3000/?token=<redacted>')
      expect(res.text).not.toContain('secret123')
    }
  })

  it('en 模式下无参/status 与停写 + broken preset 摘要完全零中文', async () => {
    const home = makeHome()
    mkdirSync(join(home, CACHE_COMPANY_REL), { recursive: true })
    writeFileSync(join(home, CACHE_COMPANY_REL, 'big.db'), Buffer.alloc(2 * 1024 * 1024))
    const language = createCompanyLanguageState('en')
    const cmd = mountDiagnostics(home, {
      language,
      workspace: '',
      dataBlocked: true,
      blockedReason: '中文原因',
      blockedReasonEn: 'No workspace configured',
      presetHealth: {
        report: async () => ({ ready: true, broken: ['ceo: missing tool config'] }),
      },
      clientReadiness: {
        report: () => ({
          state: 'missing-dependencies',
          packageName: 'dsh-company-pack',
          expected: ['@fixture/a', '@fixture/present'],
          present: ['@fixture/present'],
          missing: ['@fixture/a'],
        }),
      },
    })

    const res = await cmd.handler({ rawInput: 'status' })
    expect(res.kind).toBe('success')
    assertEnglishUiClean(res.text, '/company-diagnostics status en')
    expect(res.text).toContain('(unset)')
    expect(res.text).toContain('blocked (No workspace configured)')
    expect(res.text).toContain('BROKEN (1): ceo: missing tool config')
    expect(res.text).toContain('client modules: PENDING (missing @fixture/a)')
    expect(res.text).toContain('2.00 MiB')
    expect(res.text).toContain(`0 entries (${CLIENT_ERRORS_REL})`)
  })

  it('presetHealth 未就绪与日志损坏回退时不崩；非法参数与坏载荷精准报错', async () => {
    const home = makeHome()
    mkdirSync(join(home, 'logs'), { recursive: true })
    writeFileSync(join(home, CLIENT_ERRORS_REL), '{not-valid-json\n', 'utf8')
    const cmd = mountDiagnostics(home)

    const statusRes = await cmd.handler({ rawInput: '' })
    expect(statusRes.kind).toBe('success')
    expect(statusRes.text).toContain('未就绪')
    expect(statusRes.text).toContain('0 B')

    expect((await cmd.handler({ rawInput: 'unknown-sub' })).kind).toBe('error')
    expect((await cmd.handler({ rawInput: 'client-error   ' })).kind).toBe('error')
    expect((await cmd.handler({ rawInput: 'client-error %E0%A4%A' })).kind).toBe('error')
    expect((await cmd.handler({ rawInput: `client-error ${encodeURIComponent('[]')}` })).kind).toBe('error')
    expect((await cmd.handler({ rawInput: `client-error ${encodeURIComponent('{"kind":"console","message":""}')}` })).kind).toBe('error')
  })

  it.each([
    ['ready', '就绪（1/1 条声明依赖在场）', 'ready (1/1 declared dependencies present)'],
    ['missing-dependencies', 'PENDING（缺 @fixture/client）', 'PENDING (missing @fixture/client)'],
    ['company-row-missing', '公司客户端行缺失（dsh-company-pack）', 'company row absent (dsh-company-pack)'],
    ['unavailable', '不可用（无 clientModules 服务）', 'unavailable (no clientModules service)'],
  ] as const)('客户端模块图状态在 zh/en 下成对呈现：%s', async (state, zhLine, enLine) => {
    const report = {
      state,
      packageName: 'dsh-company-pack',
      expected: ['@fixture/client'],
      present: state === 'ready' ? ['@fixture/client'] : [],
      missing: state === 'missing-dependencies' ? ['@fixture/client'] : [],
    }
    const zh = await mountDiagnostics(makeHome(), { clientReadiness: { report: () => report } }).handler({ rawInput: 'status' })
    expect(zh.kind).toBe('success')
    expect(zh.text).toContain(`客户端模块：${zhLine}`)
    const en = await mountDiagnostics(makeHome(), {
      language: createCompanyLanguageState('en'),
      clientReadiness: { report: () => report },
    }).handler({ rawInput: 'status' })
    expect(en.kind).toBe('success')
    assertEnglishUiClean(en.text, `/company-diagnostics client ${state}`)
    expect(en.text).toContain(`client modules: ${enLine}`)
  })

  it('未提供客户端模块诊断器时不谎报：中文未检查、英文 not checked', async () => {
    const zh = await mountDiagnostics(makeHome()).handler({ rawInput: 'status' })
    expect(zh.text).toContain('客户端模块：未检查')
    const en = await mountDiagnostics(makeHome(), { language: createCompanyLanguageState('en') }).handler({ rawInput: 'status' })
    assertEnglishUiClean(en.text, '/company-diagnostics no client readiness')
    expect(en.text).toContain('client modules: not checked')
  })

  it('status 只显 workspace basename，host/client 错误中的主机绝对路径归一为相对锚点/<host-path>', async () => {
    const home = makeHome()
    const cmd = mountDiagnostics(home, {
      workspace: '/Users/someone/private/company',
      dataBlocked: true,
      blockedReason: 'open /Users/someone/private/company/.dsh-company/bundle.json failed',
      blockedReasonEn: 'open /Users/someone/private/company/.dsh-company/bundle.json failed',
      hostLog: {
        count: () => 1,
        recent: () => [{
          ts: '2026-12-15T00:00:00.000Z',
          level: 'warn',
          name: 'company:test',
          message: 'open /Users/someone/private/company/logs/a.log failed',
        }],
      },
    })
    const writeRes = await cmd.handler({
      rawInput: ` client-error ${encodeURIComponent(JSON.stringify({
        kind: 'error',
        message: 'boom /Users/someone/private/company/secret.txt',
      }))}`,
    })
    expect(writeRes.kind).toBe('success')

    const res = await cmd.handler({ rawInput: 'status' })
    expect(res.kind).toBe('success')
    expect(res.text).toContain('workspace：company')
    expect(res.text).toContain('.dsh-company/bundle.json')
    expect(res.text).toContain('<host-path>')
    expect(res.text).not.toContain('/Users/someone')
    expect(res.text).not.toContain('secret.txt')
  })

  it('生产默认注册命令：不再要求 dev/env 开关，只读状态与客户端错误落盘均可直接用', () => {
    const home = makeHome()
    expect(mountDiagnostics(home).name).toBe('company-diagnostics')
  })

  it('容错摘要：跳过非文件缓存项、空错误日志、缺字段错误条目与磁盘上的 host 日志', async () => {
    const home = makeHome()
    const cacheDir = join(home, CACHE_COMPANY_REL)
    mkdirSync(join(cacheDir, 'nested'), { recursive: true })
    writeFileSync(join(cacheDir, 'cached.db'), Buffer.alloc(8))
    mkdirSync(join(home, 'logs'), { recursive: true })
    writeFileSync(join(home, CLIENT_ERRORS_REL), `${JSON.stringify({ foo: 1 })}\n`, 'utf8')
    writeFileSync(
      join(home, HOST_LOG_REL),
      `${JSON.stringify({ ts: '2026-12-15T00:00:00.000Z', level: 'warn', name: 'company:test', message: 'host file event' })}\n`,
      'utf8',
    )
    const cmd = mountDiagnostics(home)

    const res = await cmd.handler({ rawInput: 'status' })
    expect(res.kind).toBe('success')
    expect(res.text).toContain('共 1 个文件')
    expect(res.text).toContain('[?] error:')
    expect(res.text).toContain('host file event')

    writeFileSync(join(home, CLIENT_ERRORS_REL), '\n\n', 'utf8')
    rmSync(cacheDir, { recursive: true, force: true })
    mkdirSync(join(home, 'cache'), { recursive: true })
    writeFileSync(cacheDir, 'not a directory', 'utf8')
    const fallback = await cmd.handler({ rawInput: 'status' })
    expect(fallback.kind).toBe('success')
    expect(fallback.text).toContain('0 B')
    expect(fallback.text).toContain(`0 条（${CLIENT_ERRORS_REL}）`)
  })
})
