// 负例留证 2026-11-13：去掉 dataBlocked 写前判断 ⇒「set 被拒」用例 success（BUG-121）；还原即绿。
// 负例留证 2026-12-27：双引号字面 "auto" 与清空哨兵 auto 未区分 → 目录 auto 存不进去，BUG-1240 用例红；quoted literal 协议后绿。BUG-1240
// 负例留证 2026-11-13：writeStartupSettings 直接 writeFileSync ⇒「startup.json 是目录」用例抛 EISDIR（BUG-133）；改 safe 写即绿。
/**
 * `/company-settings` 命令（2026-11-12）：读写项目启动策略。
 *
 * 判据：
 * ① `show` 回当前三项与内容包可选项；
 * ② `set <field> <value>` 只改目标字段并落盘；未知值 fail-closed 且列可用项；
 * ③ `set <field> auto` 恢复该项自动；`reset` 三项全清；
 * ④ 非法子命令给用法；未知字段给可用字段；
 * ⑤ `wiki` 允许带空格（指针是路径）。
 *
 * 红配方：把 `parseSettingsCommand` 的 `auto` 分支删掉 → 「恢复自动」用例红；
 * 把未知值校验去掉 → 「未知值 fail-closed」用例红。
 */
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { installHostCommandsService } from '../../support/typed-host-fixtures.ts'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { blockCompanyWrites, unblockCompanyWrites } from '../../../packages/company-pack/src/host/run-bundle/write-gate.ts'
import * as companyRootModule from '../../../packages/company-pack/src/host/run-bundle/company-root.ts'
import {
  parseSettingsCommand,
  registerSettingsCommand,
} from '../../../packages/company-pack/src/host/commands/settings-command.ts'
import { STARTUP_COMMAND_COPY } from '../../../packages/company-pack/src/lib/startup/startup-command-copy.ts'
import { readStartupSettings } from '../../../packages/company-pack/src/host/startup/startup-store.ts'
import { createCompanyLanguageState } from '../../../packages/company-pack/src/host/language/company-language.ts'
import { parseCollaborationPulse } from '../../../packages/company-pack/src/lib/company/collaboration-pulse.ts'
import { readFileSync } from 'node:fs'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'

const CONTENT_DIR = join(ROOT, 'packages/company-pack/content')

type Result = { readonly kind: string; readonly text: string }
type Definition = {
  name: string
  description?: string
  input?: { hint: string }
  handler: (input: {
    readonly rawInput: string
    readonly agent?: { readonly session?: { readonly header?: { readonly cwd?: string } } }
  }) => Promise<Result>
}

const roots: string[] = []

function mount(root = ''): Definition {
  const ctx = new Context()
  const { latest } = installHostCommandsService(ctx)
  registerSettingsCommand(ctx, {
    workspace: root,
    dataBlocked: false,
    contentDir: CONTENT_DIR,
    text: zh => zh,
  })
  const def = latest()
  if (def === undefined) throw new Error('registerSettingsCommand did not register command')
  return def as Definition
}

function workspace(): string {
  // 真实公司工作区（`/var` → `/private/var` 的 realpath 也一并对齐，便于回执比较）。
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'settings-command-')))
  mkdirSync(join(root, '.dsh-company', 'kb'), { recursive: true })
  roots.push(root)
  return root
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

describe('parseSettingsCommand', () => {
  it('空输入 = show', () => {
    expect(parseSettingsCommand('')).toEqual({ kind: 'show' })
    expect(parseSettingsCommand('show')).toEqual({ kind: 'show' })
  })

  it('set 解析字段与值；auto → null', () => {
    expect(parseSettingsCommand('set productType business-software'))
      .toEqual({ kind: 'set', field: 'productType', value: 'business-software' })
    expect(parseSettingsCommand('set deliveryMode auto'))
      .toEqual({ kind: 'set', field: 'deliveryMode', value: null })
  })

  it('BUG-1240：双引号包住的 "auto" 是字面值；裸 auto 仍是清空哨兵', () => {
    expect(parseSettingsCommand('set wiki "auto"')).toEqual({ kind: 'set', field: 'wiki', value: 'auto' })
    expect(parseSettingsCommand('set wiki auto')).toEqual({ kind: 'set', field: 'wiki', value: null })
  })

  it('2026-12-28：引号字面值走 JSON 编码往返（字面 "auto" 不再被剥成 auto）', () => {
    for (const value of ['"auto"', 'auto', ' a ', 'a"b', 'x"']) {
      expect(parseSettingsCommand(`set wiki ${JSON.stringify(value)}`)).toEqual({ kind: 'set', field: 'wiki', value })
    }
    expect(parseSettingsCommand('set wiki plain')).toEqual({ kind: 'set', field: 'wiki', value: 'plain' })
    expect(parseSettingsCommand('set wiki "not json')).toEqual({ kind: 'set', field: 'wiki', value: '"not json' })
  })

  it('wiki 允许空格路径，且连续空格不被折叠（值取原始剩余串）', () => {
    expect(parseSettingsCommand('set wiki /data/my wiki/index'))
      .toEqual({ kind: 'set', field: 'wiki', value: '/data/my wiki/index' })
    expect(parseSettingsCommand('set wiki /data/my  wiki/index'))
      .toEqual({ kind: 'set', field: 'wiki', value: '/data/my  wiki/index' })
    expect(parseSettingsCommand('set wiki   /a  b')).toEqual({ kind: 'set', field: 'wiki', value: '/a  b' })
  })

  it('未知字段 / 缺值 / 未知子命令 → 用法或字段提示', () => {
    expect(parseSettingsCommand('set nope x').kind).toBe('error')
    expect(parseSettingsCommand('set productType').kind).toBe('error')
    expect(parseSettingsCommand('frobnicate')).toEqual({ kind: 'error', code: 'usage' })
  })
})

describe('/company-settings handler', () => {
  it('show 回当前与可选项', async () => {
    const def = mount()
    const result = await def.handler({ rawInput: 'show', agent: { session: { header: { cwd: workspace() } } } })
    expect(result.kind).toBe('success')
    expect(result.text).toContain('productType=auto')
    expect(result.text).toContain('business-software')
    expect(result.text).toContain('productized')
  })

  it('set 落盘 + auto 清回', async () => {
    const def = mount()
    const root = workspace()
    // workspace 为空时命令退回会话 cwd；这里给 agent.cwd。
    const agent = { session: { header: { cwd: root } } }
    const set = await def.handler({ rawInput: 'set productType hardware-software', agent })
    expect(set.kind).toBe('success')
    expect(readStartupSettings(root).productType).toBe('hardware-software')

    const cleared = await def.handler({ rawInput: 'set productType auto', agent })
    expect(cleared.kind).toBe('success')
    expect(readStartupSettings(root).productType).toBeNull()
  })

  it('未知值 fail-closed 并列可用项', async () => {
    const def = mount()
    const root = workspace()
    const agent = { session: { header: { cwd: root } } }
    const result = await def.handler({ rawInput: 'set productType retired-type', agent })
    expect(result.kind).toBe('error')
    expect(result.text).toContain('retired-type')
    expect(result.text).toContain('business-software')
    expect(readStartupSettings(root).productType).toBeNull()
  })

  it('reset 三项全清', async () => {
    const def = mount()
    const root = workspace()
    const agent = { session: { header: { cwd: root } } }
    await def.handler({ rawInput: 'set deliveryMode project-services', agent })
    await def.handler({ rawInput: 'set wiki /x/wiki', agent })
    const result = await def.handler({ rawInput: 'reset', agent })
    expect(result.kind).toBe('success')
    const settings = readStartupSettings(root)
    expect([settings.productType, settings.deliveryMode, settings.wiki]).toEqual([null, null, null])
  })
})

describe('workspace 权威：会话 cwd ≠ boot workspace', () => {
  function mountWith(boot: string, refreshed: string[] = []) {
    const ctx = new Context()
    const { latest } = installHostCommandsService(ctx)
    registerSettingsCommand(ctx, {
      workspace: boot,
      dataBlocked: false,
      contentDir: CONTENT_DIR,
      text: zh => zh,
      refreshOptions: (target) => { refreshed.push(target) },
    })
    const definition = latest()
    if (definition === undefined) throw new Error('expected command')
    return definition as Definition
  }

  it('set 写会话 cwd 那份；show 读回同一份；boot 盘不动', async () => {
    const boot = workspace()
    const cwd = workspace()
    const refreshed: string[] = []
    const def = mountWith(boot, refreshed)
    const agent = { session: { header: { cwd } } }

    const set = await def.handler({ rawInput: 'set deliveryMode project-services', agent })
    expect(set.kind).toBe('success')
    expect(readStartupSettings(cwd).deliveryMode).toBe('project-services')
    expect(readStartupSettings(boot).deliveryMode).toBeNull()
    expect(refreshed).toEqual([cwd])

    const show = await def.handler({ rawInput: 'show', agent })
    expect(show.text).toContain('deliveryMode=project-services')
    // UI-13：wiki=auto 仅出现一次，不重复输出
    expect(show.text.match(/wiki=/g)).toHaveLength(1)
  })

  it('子目录会话锚回盘根写；v99 子目录仍被停写拦截；盘外项目不建 .dsh-company', async () => {
    const boot = workspace()
    const v99 = workspace()
    writeFileSync(join(v99, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))
    const healthySub = join(boot, 'team', 'subproject')
    const v99Sub = join(v99, 'team', 'subproject')
    mkdirSync(healthySub, { recursive: true })
    mkdirSync(v99Sub, { recursive: true })
    const outside = realpathSync(mkdtempSync(join(tmpdir(), 'settings-outside-')))
    const refreshed: string[] = []
    try {
      const def = mountWith(boot, refreshed)
      const ok = await def.handler({ rawInput: 'set deliveryMode project-services', agent: { session: { header: { cwd: healthySub } } } })
      expect(ok.kind).toBe('success')
      expect(readStartupSettings(boot).deliveryMode).toBe('project-services')
      expect(existsSync(join(healthySub, '.dsh-company/startup.json'))).toBe(false)
      expect(refreshed).toEqual([boot])

      const blocked = await def.handler({ rawInput: 'set productType hardware-software', agent: { session: { header: { cwd: v99Sub } } } })
      expect(blocked.kind).toBe('error')
      expect(blocked.text).toContain('bundle.json')
      expect(existsSync(join(v99Sub, '.dsh-company/startup.json'))).toBe(false)

      const outsideResult = await def.handler({ rawInput: 'set productType hardware-software', agent: { session: { header: { cwd: outside } } } })
      expect(outsideResult.kind).toBe('error')
      expect(existsSync(join(outside, '.dsh-company'))).toBe(false)
    } finally {
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('会话没有 cwd 才回退 boot workspace', async () => {
    const boot = workspace()
    const refreshed: string[] = []
    const def = mountWith(boot, refreshed)
    const result = await def.handler({ rawInput: 'set productType hardware-software', agent: {} })
    expect(result.kind).toBe('success')
    expect(readStartupSettings(boot).productType).toBe('hardware-software')
    expect(refreshed).toEqual([boot])
  })
})

describe('en 命令面（双语单一源）', () => {
  const CJK = /[\u4e00-\u9fff]/

  function mountEn(): { definition: Definition } {
    const ctx = new Context()
    const { latest } = installHostCommandsService(ctx)
    registerSettingsCommand(ctx, {
      workspace: '',
      dataBlocked: false,
      contentDir: CONTENT_DIR,
      text: (_zh, en) => en,
      language: { current: () => 'en', subscribe: () => () => {} },
    })
    const definition = latest()
    if (definition === undefined) throw new Error('expected command')
    return { definition: definition as Definition }
  }

  it('description / hint / usage / 未知字段 / 回执全都不含中文', async () => {
    const { definition } = mountEn()
    expect(definition.description).toBe(STARTUP_COMMAND_COPY.description.en)
    expect(definition.description).not.toMatch(CJK)
    expect(definition.input?.hint).not.toMatch(CJK)
    const agent = { session: { header: { cwd: workspace() } } }
    const usage = await definition.handler({ rawInput: 'frobnicate', agent })
    expect(usage.kind).toBe('error')
    expect(usage.text).not.toMatch(CJK)
    const unknown = await definition.handler({ rawInput: 'set nope x', agent })
    expect(unknown.text).not.toMatch(CJK)
    const show = await definition.handler({ rawInput: 'show', agent })
    expect(show.kind).toBe('success')
    expect(show.text).not.toMatch(CJK)
  })

  it('语言切换时重注册 description（注册面没有 per-locale provider）', () => {
    let listener: (() => void) | undefined
    let active: 'zh' | 'en' = 'zh'
    const ctx = new Context()
    const { commands, latest } = installHostCommandsService(ctx)
    registerSettingsCommand(ctx, {
      workspace: '',
      dataBlocked: false,
      contentDir: CONTENT_DIR,
      text: (_zh, en) => active === 'en' ? en : _zh,
      language: { current: () => active, subscribe: (fn) => { listener = fn; return () => {} } },
    })
    expect(latest()?.description).toBe(STARTUP_COMMAND_COPY.description.zh)
    active = 'en'
    listener?.()
    expect(latest()?.description).toBe(STARTUP_COMMAND_COPY.description.en)
    expect(commands.length).toBe(2)
  })

  it('dataBlocked：set/reset 拒绝，show 仍可读（BUG-121）', async () => {
    const root = workspace()
    const ctx = new Context()
    const { latest } = installHostCommandsService(ctx)
    registerSettingsCommand(ctx, {
      workspace: root, dataBlocked: true, contentDir: CONTENT_DIR, text: zh => zh,
    })
    const definition = latest()!
    const agent = { session: { header: { cwd: root } } }
    const set = await (definition as Definition).handler({ rawInput: 'set productType business-software', agent })
    expect(set.kind).toBe('error')
    expect(set.text).toContain('公司数据已停写')
    const show = await (definition as Definition).handler({ rawInput: 'show', agent })
    expect(show.kind).toBe('success')
    expect(readStartupSettings(root).productType).toBeNull()
  })

  it('startup.json 被目录占用 → 可读 error，不抛（BUG-133）', async () => {
    const root = workspace()
    mkdirSync(join(root, '.dsh-company', 'startup.json'), { recursive: true })
    const def = mount()
    const agent = { session: { header: { cwd: root } } }
    const result = await def.handler({ rawInput: 'set productType business-software', agent })
    expect(result.kind).toBe('error')
    expect(result.text).toContain('目录占用')
  })
})

// 负例留证 2026-11-24：problemNote 只写中文分支 ⇒ 本用例红（en 的 show 漏出「⚠ startup.json 损坏」）。BUG-338
describe('/company-settings en 损坏路径（BUG-338）', () => {
  it('en：损坏 startup.json 的 show 回执零中文并给出警告', async () => {
    const language = createCompanyLanguageState('en')
    const ctx = new Context()
    const { latest } = installHostCommandsService(ctx)
    registerSettingsCommand(ctx, {
      workspace: '',
      dataBlocked: false,
      contentDir: CONTENT_DIR,
      text: (zh, en) => language.text(zh, en),
      language,
    })
    const definition = latest()!
    const root = workspace()
    mkdirSync(join(root, '.dsh-company'), { recursive: true })
    writeFileSync(join(root, '.dsh-company', 'startup.json'), '{ not json')
    const result = await (definition as Definition).handler({ rawInput: 'show', agent: { session: { header: { cwd: root } } } })
    expect(result.kind).toBe('success')
    expect(result.text).toContain('startup.json')
    expect(result.text).not.toMatch(/[\u3400-\u9fff]/u)
  })

  // 负例留证 2026-12-04：BUG-511 —— en 写失败漏中文、show 把 unsafe 报成损坏、set wiki <path> 写入 null 却回执设成 <path> ⇒ 以下三用例红；修复后绿。
  it('BUG-511：en 模式写失败零中文，unsafe 不误报损坏，set wiki 占位符拒写不撒谎', async () => {
    const language = createCompanyLanguageState('en')
    const ctx = new Context()
    const { latest } = installHostCommandsService(ctx)
    registerSettingsCommand(ctx, {
      workspace: '',
      dataBlocked: false,
      contentDir: CONTENT_DIR,
      text: (zh, en) => language.text(zh, en),
      language,
    })
    const definition = latest()! as Definition
    const root = workspace()

    // 1) en 写失败（write-gate blocked + dir 占坑）零中文
    blockCompanyWrites('writer lease 丢失', 'writer lease lost')
    try {
      const gated = await definition.handler({ rawInput: 'reset', agent: { session: { header: { cwd: root } } } })
      expect(gated.kind).toBe('error')
      expect(gated.text).not.toMatch(/[\u3400-\u9fff]/u)
    } finally {
      unblockCompanyWrites()
    }

    mkdirSync(join(root, '.dsh-company', 'startup.json'), { recursive: true })
    const dirErr = await definition.handler({ rawInput: 'set productType business-software', agent: { session: { header: { cwd: root } } } })
    expect(dirErr.kind).toBe('error')
    expect(dirErr.text).not.toMatch(/[\u3400-\u9fff]/u)

    // 2) show 对 unsafe 不误报 corrupt / 损坏
    const showUnsafe = await definition.handler({ rawInput: 'show', agent: { session: { header: { cwd: root } } } })
    expect(showUnsafe.kind).toBe('success')
    expect(showUnsafe.text.toLowerCase()).not.toContain('corrupt')
    expect(showUnsafe.text.toLowerCase()).toMatch(/unsafe|symlink|directory/)

    // 3) set wiki <my-wiki> 不落盘 null 却撒谎设成功
    const rootClean = workspace()
    mkdirSync(join(rootClean, '.dsh-company'), { recursive: true })
    const outside = mkdtempSync(join(tmpdir(), 'settings-wiki-sym-'))
    symlinkSync(outside, join(rootClean, '.dsh-company', 'startup.json'))
    const symShow = await definition.handler({ rawInput: 'show', agent: { session: { header: { cwd: rootClean } } } })
    expect(symShow.kind).toBe('success')
    expect(symShow.text.toLowerCase()).toMatch(/unsafe|symlink/)
    rmSync(join(rootClean, '.dsh-company', 'startup.json'))
    const placeholder = await definition.handler({ rawInput: 'set wiki <my-wiki>', agent: { session: { header: { cwd: rootClean } } } })
    expect(placeholder.kind).toBe('error')
    expect(readStartupSettings(rootClean).wiki).toBeNull()
    rmSync(outside, { recursive: true, force: true })
  })

  it('parseSettingsCommand 与 show/set wiki 指针覆盖 not-directory / no-index / ok 全分支', async () => {
    expect(parseSettingsCommand('show extra')).toEqual({ kind: 'error', code: 'usage' })
    expect(parseSettingsCommand('reset extra')).toEqual({ kind: 'error', code: 'usage' })
    expect(parseSettingsCommand('set wiki    ')).toEqual({ kind: 'error', code: 'usage' })

    const root = workspace()
    const def = mount(root)

    const fileWiki = join(root, 'not-a-dir.txt')
    writeFileSync(fileWiki, 'x')
    const setFile = await def.handler({ rawInput: `set wiki ${fileWiki}` })
    expect(setFile.text).toContain('不是目录')
    expect((await def.handler({ rawInput: 'show' })).text).toContain('不是目录')

    const emptyDirWiki = join(root, 'empty-wiki-dir')
    mkdirSync(emptyDirWiki, { recursive: true })
    const setNoIndex = await def.handler({ rawInput: `set wiki ${emptyDirWiki}` })
    expect(setNoIndex.text).toContain('index.md')
    expect((await def.handler({ rawInput: 'show' })).text).toContain('index.md')

    writeFileSync(join(emptyDirWiki, 'index.md'), '# Wiki')
    const setValid = await def.handler({ rawInput: `set wiki ${emptyDirWiki}` })
    expect(setValid.text).not.toContain('不可用')
  })

  // 负例留证 2026-12-13：BUG-677 —— 主盘健康时次工作区 `bundle.json` 损坏/v99 原先绕过停写闸门写入 `startup.json`，
  // 接入 `targetWorkspaceWriteBlockReason` 与实时停写拦截后 set/reset 拒写而 show 只读（先红后绿）。
  it('BUG-677：次盘 bundle.json 损坏/v99 时 set/reset 拒写且 show 只读；主盘实时停写亦拦', async () => {
    const language = createCompanyLanguageState('en')
    let definition: Definition | undefined
    const ctx = new Context()
    ctx.provide('commands' as string, { register: (def: Definition) => { definition = def; return () => {} } })
    const bootWs = workspace()
    registerSettingsCommand(ctx, {
      workspace: bootWs,
      dataBlocked: false,
      contentDir: CONTENT_DIR,
      text: (zh, en) => language.text(zh, en),
      language,
    })

    const secCorrupt = workspace()
    mkdirSync(join(secCorrupt, '.dsh-company'), { recursive: true })
    writeFileSync(join(secCorrupt, '.dsh-company/bundle.json'), '{bad json')

    const secV99 = workspace()
    mkdirSync(join(secV99, '.dsh-company'), { recursive: true })
    writeFileSync(join(secV99, '.dsh-company/bundle.json'), JSON.stringify({ v: 99, id: 'future' }))

    try {
      for (const [sec, cmd] of [[secCorrupt, 'set productType hardware-software'], [secV99, 'reset']] as const) {
        const res = await (definition as Definition).handler({
          rawInput: cmd,
          agent: { session: { header: { cwd: sec } } },
        })
        expect(res.kind).toBe('error')
        expect(res.text).toContain('bundle.json')
        expect(res.text).not.toContain(sec)
        expect(res.text).not.toMatch(/[\u3400-\u9fff]/u)
        expect(existsSync(join(sec, '.dsh-company/startup.json'))).toBe(false)

        const showRes = await (definition as Definition).handler({
          rawInput: 'show',
          agent: { session: { header: { cwd: sec } } },
        })
        expect(showRes.kind).toBe('success')
      }

      // 主盘进入运行期停写态时 set 被实时拦截（不进入参数校验或写盘），show 仍可只读
      blockCompanyWrites('运行中失锁', 'Lease lost during run')
      try {
        const liveBlockedSet = await (definition as Definition).handler({
          rawInput: 'set deliveryMode productized',
          agent: { session: { header: { cwd: bootWs } } },
        })
        expect(liveBlockedSet.kind).toBe('error')
        expect(liveBlockedSet.text).toContain('Lease lost during run')
        expect(existsSync(join(bootWs, '.dsh-company/startup.json'))).toBe(false)
      } finally {
        unblockCompanyWrites()
      }
    } finally {
      await ctx.fiber.dispose()
    }
  })
})

// 覆盖率补钉 2026-12-14（只加 keyless 行为用例，不改生产代码）：补上棘轮新露出的分支 ——
// langOf 无 language 服务时的 en 回退、reset 落盘失败的 catch 回执、运行期停写只有中文原话时的 en 回执、
// startup.json schema 超前的 unsupported 告警、wiki 指针可用（工作区内可写 / 工作区外只读）、
// 内容包缺省时空选项与未知值回执。
describe('/company-settings 覆盖率补钉', () => {
  function mountWith(options: {
    readonly text: (zh: string, en: string) => string
    readonly contentDir?: string
  }): Definition {
    const ctx = new Context()
    const { latest } = installHostCommandsService(ctx)
    registerSettingsCommand(ctx, {
      workspace: '',
      dataBlocked: false,
      text: options.text,
      ...(options.contentDir === undefined ? {} : { contentDir: options.contentDir }),
    })
    const definition = latest()
    if (definition === undefined) throw new Error('expected command')
    return definition as Definition
  }

  it('没有 language 服务时按 text() 判语言：en 文案全走英文（langOf 回退）', async () => {
    const def = mountWith({ text: (_zh, en) => en, contentDir: CONTENT_DIR })
    const result = await def.handler({ rawInput: 'frobnicate', agent: { session: { header: { cwd: workspace() } } } })
    expect(result.kind).toBe('error')
    expect(result.text).toBe(STARTUP_COMMAND_COPY.usage.en)
  })

  it('reset 落盘失败 → 可读 error，不抛（catch 回执）', async () => {
    const root = workspace()
    mkdirSync(join(root, '.dsh-company', 'startup.json'), { recursive: true })
    const def = mount(root)
    const result = await def.handler({ rawInput: 'reset', agent: { session: { header: { cwd: root } } } })
    expect(result.kind).toBe('error')
    expect(result.text).toContain('恢复自动失败')
    expect(readStartupSettings(root).productType).toBeNull()
  })

  it('运行期停写只有中文原话时 en 回执直出原话（不伪造翻译）', async () => {
    const root = workspace()
    const def = mountWith({ text: (_zh, en) => en, contentDir: CONTENT_DIR })
    blockCompanyWrites('运行中失锁')
    try {
      const result = await def.handler({
        rawInput: 'set deliveryMode project-services',
        agent: { session: { header: { cwd: root } } },
      })
      expect(result.kind).toBe('error')
      expect(result.text).toContain('Company data writes are paused')
      expect(result.text).toContain('运行中失锁')
      expect(readStartupSettings(root).deliveryMode).toBeNull()
    } finally {
      unblockCompanyWrites()
    }
  })

  it('startup.json schema 超前 → show 报 unsupported（不误报损坏）', async () => {
    const root = workspace()
    writeFileSync(join(root, '.dsh-company/startup.json'), JSON.stringify({ v: 2, productType: 'future-type' }))
    const def = mount()
    const result = await def.handler({ rawInput: 'show', agent: { session: { header: { cwd: root } } } })
    expect(result.kind).toBe('success')
    expect(result.text).toContain('schema 高于本包支持')
    expect(result.text).not.toContain('损坏')
  })

  it('wiki 指针可用 → show 按真实目标报可写/只读', async () => {
    const root = workspace()
    const def = mount(root)
    const agent = { session: { header: { cwd: root } } }
    const insideWiki = join(root, 'wiki')
    mkdirSync(insideWiki, { recursive: true })
    writeFileSync(join(insideWiki, 'index.md'), '# Wiki')
    const outsideWiki = realpathSync(mkdtempSync(join(tmpdir(), 'settings-wiki-ok-')))
    try {
      writeFileSync(join(outsideWiki, 'index.md'), '# Wiki')
      expect((await def.handler({ rawInput: `set wiki ${insideWiki}`, agent })).kind).toBe('success')
      const insideShow = await def.handler({ rawInput: 'show', agent })
      expect(insideShow.text).toContain('可用；可写')
      expect(insideShow.text).not.toContain('只读')
      expect((await def.handler({ rawInput: `set wiki ${outsideWiki}`, agent })).kind).toBe('success')
      const outsideShow = await def.handler({ rawInput: 'show', agent })
      expect(outsideShow.text).toContain('可用；只读')
    } finally {
      rmSync(outsideWiki, { recursive: true, force: true })
    }
  })

  it('内容包缺省 → 选项回（无）；未知值回执也回（无）', async () => {
    const root = workspace()
    const def = mountWith({ text: zh => zh })
    const agent = { session: { header: { cwd: root } } }
    const show = await def.handler({ rawInput: 'show', agent })
    expect(show.kind).toBe('success')
    expect(show.text.match(/（无）/g) ?? []).toHaveLength(2)
    const unknown = await def.handler({ rawInput: 'set productType business-software', agent })
    expect(unknown.kind).toBe('error')
    expect(unknown.text).toContain('可用：（无）')
    expect(readStartupSettings(root).productType).toBeNull()
  })

  it('2B-4: /company-settings pulse on|off 落盘 collaboration.json 与 collaboration-pulse.json', async () => {
    expect(parseSettingsCommand('pulse on')).toEqual({ kind: 'pulse', enabled: true })
    expect(parseSettingsCommand('pulse off')).toEqual({ kind: 'pulse', enabled: false })
    expect(parseSettingsCommand('pulse maybe')).toEqual({ kind: 'error', code: 'pulse-usage' })

    const root = workspace()
    const singleDef = mount(root)
    expect((await singleDef.handler({ rawInput: 'pulse on', agent: { session: { header: { cwd: root } } } })).kind).toBe('error')

    const usageDef = mount(workspace())
    const usageRes = await usageDef.handler({ rawInput: 'pulse maybe', agent: { session: { header: { cwd: root } } } })
    expect(usageRes.kind).toBe('error')

    const corruptRoot = workspace()
    writeFileSync(join(corruptRoot, '.dsh-company/collaboration.json'), '{broken')
    const corruptDef = mount(corruptRoot)
    expect((await corruptDef.handler({ rawInput: 'pulse on', agent: { session: { header: { cwd: corruptRoot } } } })).kind).toBe('error')

    const warnRoot = workspace()
    writeFileSync(join(warnRoot, '.dsh-company/collaboration.json'), JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: {},
    }))
    const warnDef = mount(warnRoot)
    const warnRes = await warnDef.handler({ rawInput: 'pulse on', agent: { session: { header: { cwd: warnRoot } } } })
    expect(warnRes.kind).toBe('success')

    writeFileSync(join(root, '.dsh-company/collaboration.json'), JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } },
    }))
    const calls: string[] = []
    const ctx = new Context()
    const { latest } = installHostCommandsService(ctx)
    registerSettingsCommand(ctx, {
      workspace: root,
      dataBlocked: false,
      contentDir: CONTENT_DIR,
      text: zh => zh,
      hubCollaboration: {
        hubUrl: 'http://hub.local',
        hubToken: 'tok',
        fetchImpl: async (url, init) => {
          calls.push(`${init.method} ${url}`)
          if (url.endsWith('/pulse/opt-in')) {
            return new Response(JSON.stringify({ ok: true, enabled: true }), { status: 200 })
          }
          return new Response(JSON.stringify({
            ok: true,
            pulse: { finalDocs: 2, seats: [{ seat: 'ceo', consults: 1, pending: 0 }] },
          }), { status: 200 })
        },
      },
    })
    const def = latest()!
    const onRes = await (def as Definition).handler({ rawInput: 'pulse on', agent: { session: { header: { cwd: root } } } })
    expect(onRes.kind).toBe('success')
    expect(calls).toEqual(['POST http://hub.local/pulse/opt-in', 'GET http://hub.local/pulse'])
    const snap = parseCollaborationPulse(readFileSync(join(root, '.dsh-company/collaboration-pulse.json'), 'utf8'))
    expect(snap.enabled).toBe(true)
    expect(snap.finalDocs).toBe(2)

    const offRes = await (def as Definition).handler({ rawInput: 'pulse off', agent: { session: { header: { cwd: root } } } })
    expect(offRes.kind).toBe('success')
    const offSnap = parseCollaborationPulse(readFileSync(join(root, '.dsh-company/collaboration-pulse.json'), 'utf8'))
    expect(offSnap.enabled).toBe(false)
    expect(offSnap.seats).toEqual([])
  })

  // 负例留证 2026-12-23：BUG-1051 —— 宿主 parseSettingsCommand 未拒 \r/\n/\0 控制字符。
  it('BUG-1051：parseSettingsCommand 拒绝含 \\r/\\n/\\0 的 set 值', () => {
    expect(parseSettingsCommand('set wiki a\nb')).toEqual({ kind: 'error', code: 'usage' })
    expect(parseSettingsCommand('set wiki a\rb')).toEqual({ kind: 'error', code: 'usage' })
    expect(parseSettingsCommand('set wiki a\0b')).toEqual({ kind: 'error', code: 'usage' })
  })

  afterEach(() => { vi.restoreAllMocks() })

  function mountWithHub(root: string, hub: {
    readonly hubUrl: string
    readonly hubToken: string
    readonly fetchImpl: (url: string, init: { readonly method: 'GET' | 'POST' | 'PUT' }) => Promise<Response>
  }): Definition {
    const ctx = new Context()
    const { latest } = installHostCommandsService(ctx)
    registerSettingsCommand(ctx, {
      workspace: root,
      dataBlocked: false,
      contentDir: CONTENT_DIR,
      text: zh => zh,
      hubCollaboration: hub,
    })
    const definition = latest()
    if (definition === undefined) throw new Error('expected command')
    return definition as Definition
  }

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
    const def = mountWithHub(root, {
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

describe('settings-command coverage 补测（usage / pulse hub-failed）', () => {
  it('未知子命令 → usage 回执（非 unknown-field 分支）', async () => {
    const def = mount()
    const root = workspace()
    const result = await def.handler({ rawInput: 'bogus', agent: { session: { header: { cwd: root } } } })
    expect(result.kind).toBe('error')
    expect(result.text).toContain('用法：/company-settings')
  })

  it('pulse on：Hub 回 503 → hub-failed 回执点名 HTTP 503', async () => {
    const root = workspace()
    writeFileSync(join(root, '.dsh-company/collaboration.json'), JSON.stringify({
      enabled: true,
      self: 'ceo',
      seats: { cfo: { mode: 'remote', node: 'cfo-1', url: 'http://127.0.0.1:4101' } },
    }))
    const ctx = new Context()
    const { latest } = installHostCommandsService(ctx)
    registerSettingsCommand(ctx, {
      workspace: root,
      dataBlocked: false,
      contentDir: CONTENT_DIR,
      text: zh => zh,
      hubCollaboration: {
        hubUrl: 'http://hub.local',
        hubToken: 'tok',
        fetchImpl: async () => new Response('hub down', { status: 503 }),
      },
    })
    const def = latest()!
    const result = await (def as Definition).handler({ rawInput: 'pulse on', agent: { session: { header: { cwd: root } } } })
    expect(result.kind).toBe('error')
    expect(result.text).toContain('HTTP 503')
  })
})

describe('settings-command coverage 补测 2（无 fetchImpl / 非 Error 对象）', () => {
  it('pulse on：hubCollaboration 有 hub 无 fetchImpl → 走默认 fetch（single-host 短路，无网络）', async () => {
    const root = workspace()
    const ctx = new Context()
    const { latest } = installHostCommandsService(ctx)
    registerSettingsCommand(ctx, {
      workspace: root,
      dataBlocked: false,
      contentDir: CONTENT_DIR,
      text: zh => zh,
      hubCollaboration: { hubUrl: 'http://hub.local', hubToken: 'tok' },
    })
    const result = await (latest()! as Definition).handler({
      rawInput: 'pulse on',
      agent: { session: { header: { cwd: root } } },
    })
    expect(result.kind).toBe('error')
  })

  it('写盘抛非 Error 的普通对象（无 message）→ localizedErrorDetail 回退 String(error)', async () => {
    const root = workspace()
    const def = mount(root)
    const spy = vi.spyOn(companyRootModule, 'writeCompanyAtomic').mockImplementation(() => {
      throw { code: 'EBUSY' }
    })
    try {
      const result = await def.handler({
        rawInput: 'set productType business-software',
        agent: { session: { header: { cwd: root } } },
      })
      expect(result.kind).toBe('error')
      expect(result.text).toContain('[object Object]')
    } finally {
      spy.mockRestore()
    }
  })
})
