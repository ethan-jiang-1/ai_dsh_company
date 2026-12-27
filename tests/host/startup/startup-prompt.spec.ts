// 负例留证 2026-11-13：writable=false 仍 watch.sync ⇒ blocked host 写 options（BUG-119）；跳过 sync 即绿。
/**
 * `company:startup-settings` 注入文本的 keyless 判据（2026-11-12）。
 *
 * 判据：
 * ① 全自动 → 空串（不占上下文、也不给模型任何约束暗示）；
 * ② 有设值 → 只列已设项，并显式压住手册的「问一句 / 按特征猜」语义；
 * ③ `wiki` 带「先读 index 再钻页」的用法提示，且按指针位置分三档（A4：内可写 / 外只读 / 失效警示）；
 * ④ 文本不是静态快照：同一设置对象重复取词结果一致（活读由注册处 thunk 保证）。
 */
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  registerStartupSettings,
  STARTUP_SETTINGS_ORDER,
  STARTUP_SETTINGS_SECTION,
  startupSettingsText,
  wikiRule,
} from '../../../packages/company-pack/src/host/startup/startup-prompt.ts'
import { createCompanyLanguageState } from '../../../packages/company-pack/src/host/language/company-language.ts'
import { writeStartupSettings } from '../../../packages/company-pack/src/host/startup/startup-store.ts'
import { EMPTY_STARTUP_SETTINGS, EMPTY_WIKI_CHECK } from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'

describe('startupSettingsText', () => {
  it('全自动 → 空串', () => {
    expect(startupSettingsText(EMPTY_STARTUP_SETTINGS, EMPTY_WIKI_CHECK)).toBe('')
  })

  it('单字段：只列该项并压住问/猜', () => {
    const text = startupSettingsText({ ...EMPTY_STARTUP_SETTINGS, productType: 'business-software' }, EMPTY_WIKI_CHECK)
    expect(text).toContain('产品类型：business-software')
    expect(text).toContain('不要再问用户')
    expect(text).not.toContain('交付模式')
    expect(text).not.toContain('参考资料')
  })

  it('三字段齐全时逐项出现（含 wiki 的 index 用法）', () => {
    const text = startupSettingsText({
      ...EMPTY_STARTUP_SETTINGS,
      productType: 'hardware-software',
      deliveryMode: 'project-services',
      wiki: '../team-wiki',
    }, { value: '../team-wiki', ok: true, problem: null, location: 'inside', checkedAt: '2026-11-12T00:00:00.000Z' })
    expect(text).toContain('产品类型：hardware-software')
    expect(text).toContain('交付模式：project-services')
    expect(text).toContain('参考资料 wiki：../team-wiki')
    expect(text).toContain('index.md')
  })

  it('A4 三档：workspace 内可写 / workspace 外只读 / 失效警示（不含正常查页指引）', () => {
    const base = { ...EMPTY_STARTUP_SETTINGS, wiki: '/w' }
    const inside = startupSettingsText(base, { value: '/w', ok: true, problem: null, location: 'inside', checkedAt: '2026-11-12T00:00:00.000Z' })
    expect(inside).toContain('可以按 wiki 的维护协议新增/修改页面')
    expect(inside).not.toContain('只读')

    const outside = startupSettingsText(base, { value: '/w', ok: true, problem: null, location: 'outside', checkedAt: '2026-11-12T00:00:00.000Z' })
    expect(outside).toContain('只读')
    expect(outside).toContain('不要尝试写入')

    const broken = startupSettingsText(base, { value: '/w', ok: false, problem: 'no-index', location: 'outside', checkedAt: '2026-11-12T00:00:00.000Z' })
    expect(broken).toContain('已失效')
    expect(broken).toContain('目录里没有 index.md')
    expect(broken).toContain('不要')
    expect(broken).not.toContain('先读它下面的 index.md 再钻页')
  })

  it('A4 失效三因各说清楚（缺目录 / 非目录 / 缺 index）', () => {
    const base = { ...EMPTY_STARTUP_SETTINGS, wiki: '/w' }
    const of = (problem: 'missing' | 'not-directory' | 'no-index') =>
      startupSettingsText(base, { value: '/w', ok: false, problem, location: 'outside', checkedAt: '2026-11-12T00:00:00.000Z' })
    expect(of('missing')).toContain('目录不存在')
    expect(of('not-directory')).toContain('不是目录')
    expect(of('no-index')).toContain('没有 index.md')
  })

  it('section 名与顺序和手册错开（手册 500 → 本段 501）', () => {
    expect(STARTUP_SETTINGS_SECTION).toBe('company:startup-settings')
    expect(STARTUP_SETTINGS_ORDER).toBe(501)
  })

  it('en 模式：三字段与 wiki 三档及三类失效原因全部纯英文（零中文泄漏）', () => {
    const full = startupSettingsText({
      ...EMPTY_STARTUP_SETTINGS,
      productType: 'business-software',
      deliveryMode: 'managed-service',
      wiki: '../team-wiki',
    }, { value: '../team-wiki', ok: true, problem: null, location: 'inside', checkedAt: '2026-11-28T00:00:00.000Z' }, 'en')
    assertEnglishUiClean(full, 'startupSettingsText en full')
    expect(full).toContain('Product type: business-software')
    expect(full).toContain('Delivery mode: managed-service')
    expect(full).toContain('Reference wiki: ../team-wiki')

    const outsideEn = wikiRule({ value: '/w', ok: true, problem: null, location: 'outside', checkedAt: '2026-11-28T00:00:00.000Z' }, 'en')
    assertEnglishUiClean(outsideEn, 'wikiRule en outside')
    expect(outsideEn).toContain('read-only')
    expect(outsideEn).toContain('do not glob/grep the external root')
    const insideEn = wikiRule({ value: '/w', ok: true, problem: null, location: 'inside', checkedAt: '2026-11-28T00:00:00.000Z' }, 'en')
    expect(insideEn).toContain('grep when unsure')

    for (const problem of ['missing', 'not-directory', 'no-index'] as const) {
      const brokenEn = wikiRule({ value: '/w', ok: false, problem, location: 'outside', checkedAt: '2026-11-28T00:00:00.000Z' }, 'en')
      assertEnglishUiClean(brokenEn, `wikiRule en ${problem}`)
      expect(brokenEn).toContain('broken')
    }
  })
})

/** 造一个只实现注册面的假 host + agent；返回 section 与 watcher 收到的 workspace。 */
function mount(bootWorkspace: string, cwd: string | undefined, preset?: string) {
  const sections: Array<{ name: string; text: () => string }> = []
  const synced: string[] = []
  const listeners = new Map<string, ((payload: unknown) => void)[]>()
  const ctx = {
    logger: { warn: () => {} },
    on: (name: string, listener: (payload: unknown) => void) => {
      listeners.set(name, [...(listeners.get(name) ?? []), listener])
    },
  }
  const agent = {
    ...(cwd === undefined ? {} : { session: { header: { cwd } } }),
    ctx: {
      get: (name: string) => name === 'agentPresets' && preset !== undefined
        ? { composedPreset: () => preset }
        : undefined,
      inject: (_deps: readonly string[], callback: (scope: unknown) => void) => {
        callback({
          systemPrompt: {
            section: (section: { name: string; text: () => string }) => {
              sections.push(section)
              return () => {}
            },
          },
        })
        return { dispose: async () => {} }
      },
    },
  }
  Reflect.apply(registerStartupSettings, undefined, [ctx, bootWorkspace, {
    watch: { sync: (workspace: string) => { synced.push(workspace) } },
  }])
  const fire = (): void => {
    for (const listener of listeners.get('agent/created') ?? []) listener({ agent })
  }
  return { sections, synced, agent, fire }
}

/** 造一个带 `.dsh-company/startup.json` 的临时 workspace。 */
function workspaceWithSettings(): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'startup-prompt-ws-')))
  // 真实公司盘：至少带 `.dsh-company/kb`（BUG-685 后盘根解析不再接受裸目录）。
  mkdirSync(join(root, '.dsh-company', 'kb'), { recursive: true })
  writeStartupSettings(root, {
    ...EMPTY_STARTUP_SETTINGS,
    productType: 'hardware-software',
    updatedAt: '2026-11-12T00:00:00.000Z',
  })
  return root
}

describe('registerStartupSettings', () => {
  it('boot 无 workspace 也注册：section 读 agent 会话 cwd 的那份 startup.json', () => {
    const ws = workspaceWithSettings()
    try {
      const { sections, synced, fire } = mount('', ws)
      fire()
      expect(synced).toEqual([ws])
      expect(sections).toHaveLength(1)
      const text = sections[0]?.text() ?? ''
      expect(text).toContain('本项目的启动策略')
      expect(text).toContain('产品类型：hardware-software')
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })

  it('会话 cwd 优先于 boot workspace：section 读 cwd 那份，不读 boot 盘；仅合法公司 cwd 触发 sync', () => {
    const boot = workspaceWithSettings()
    const nonCompanyCwd = mkdtempSync(join(tmpdir(), 'startup-prompt-noncompany-'))
    const companyCwd = realpathSync(mkdtempSync(join(tmpdir(), 'startup-prompt-cwd-')))
    mkdirSync(join(companyCwd, '.dsh-company', 'kb'), { recursive: true })
    try {
      const nonCompany = mount(boot, nonCompanyCwd)
      nonCompany.fire()
      expect(nonCompany.synced).toEqual([])
      expect(nonCompany.sections[0]?.text()).toBe('')

      const initialized = mount(boot, companyCwd)
      initialized.fire()
      expect(initialized.synced).toEqual([companyCwd])
      expect(initialized.sections[0]?.text()).toBe('')
    } finally {
      rmSync(boot, { recursive: true, force: true })
      rmSync(nonCompanyCwd, { recursive: true, force: true })
      rmSync(companyCwd, { recursive: true, force: true })
    }
  })

  it('重复 agent/created 不重复装 section（WeakSet 保留）', () => {
    const ws = workspaceWithSettings()
    try {
      const { sections, fire } = mount(ws, ws)
      fire()
      fire()
      expect(sections).toHaveLength(1)
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })

  it('support preset 仍跳过（不注册、不派生）', () => {
    const ws = workspaceWithSettings()
    try {
      const { sections, synced, fire } = mount(ws, ws, 'worker')
      fire()
      expect(sections).toHaveLength(0)
      expect(synced).toEqual([])
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })

  it('无 cwd 且无 boot workspace：不装空 section', () => {
    const { sections, fire } = mount('', undefined)
    fire()
    expect(sections).toHaveLength(0)
  })

  it('writable=false：只装 section，不 sync 派生（BUG-119）', () => {
    const ws = workspaceWithSettings()
    try {
      const synced: string[] = []
      const sections: Array<{ text: () => string }> = []
      const listeners = new Map<string, ((payload: unknown) => void)[]>()
      const ctx = {
        logger: { warn: () => {} },
        on: (name: string, listener: (payload: unknown) => void) => {
          listeners.set(name, [...(listeners.get(name) ?? []), listener])
        },
      }
      const agent = {
        session: { header: { cwd: ws } },
        ctx: {
          get: () => undefined,
          inject: (_deps: readonly string[], cb: (scope: unknown) => void) => {
            cb({ systemPrompt: { section: (section: { text: () => string }) => { sections.push(section); return () => {} } } })
            return { dispose: async () => {} }
          },
        },
      }
      Reflect.apply(registerStartupSettings, undefined, [ctx, '', { writable: false, watch: { sync: (workspace: string) => { synced.push(workspace) } } }])
      for (const listener of listeners.get('agent/created') ?? []) listener({ agent })
      expect(synced).toEqual([])
      expect(sections).toHaveLength(1)
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })

  it('startup.json 损坏时返回可见降级提示；watch.sync 抛错不阻断注册', () => {
    const ws = mkdtempSync(join(tmpdir(), 'startup-prompt-corrupt-'))
    try {
      mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
      writeStartupSettings(ws, { ...EMPTY_STARTUP_SETTINGS, productType: 'business-software', updatedAt: '2026-11-12T00:00:00.000Z' })
      // 写入损坏 JSON 触发 state.problem !== null 分支
      const fs = process.getBuiltinModule('node:fs')
      fs.writeFileSync(join(ws, '.dsh-company', 'startup.json'), '{corrupt-json', 'utf8')
      const sections: Array<{ text: () => string }> = []
      const listeners = new Map<string, ((payload: unknown) => void)[]>()
      const ctx = {
        logger: { warn: () => {} },
        on: (name: string, listener: (payload: unknown) => void) => {
          listeners.set(name, [...(listeners.get(name) ?? []), listener])
        },
      }
      let dynamicCwd: string | undefined = ws
      const agent = {
        get session() { return dynamicCwd === undefined ? undefined : { header: { cwd: dynamicCwd } } },
        ctx: {
          get: () => ({ composedPreset: () => 'ceo' }),
          inject: (_deps: readonly string[], cb: (scope: unknown) => void) => {
            cb({ systemPrompt: { section: (section: { text: () => string }) => { sections.push(section); return () => {} } } })
            return { dispose: async () => {} }
          },
        },
      }
      Reflect.apply(registerStartupSettings, undefined, [ctx, '', {
        watch: { sync: () => { throw new Error('sync failed') } },
      }])
      for (const listener of listeners.get('agent/created') ?? []) listener({ agent })
      expect(sections).toHaveLength(1)
      expect(sections[0]?.text()).toContain('项目启动策略文件不可用')
      dynamicCwd = undefined
      expect(sections[0]?.text()).toBe('')
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })

  it('registerStartupSettings 跟随 CompanyLanguage 动态切换 zh/en（含损坏提示）', () => {
    const ws = workspaceWithSettings()
    try {
      const language = createCompanyLanguageState('en')
      const sections: Array<{ text: () => string }> = []
      const listeners = new Map<string, ((payload: unknown) => void)[]>()
      const ctx = {
        logger: { warn: () => {} },
        on: (name: string, listener: (payload: unknown) => void) => {
          listeners.set(name, [...(listeners.get(name) ?? []), listener])
        },
      }
      const agent = {
        session: { header: { cwd: ws } },
        ctx: {
          get: () => ({ composedPreset: () => 'ceo' }),
          inject: (_deps: readonly string[], cb: (scope: unknown) => void) => {
            cb({ systemPrompt: { section: (section: { text: () => string }) => { sections.push(section); return () => {} } } })
            return { dispose: async () => {} }
          },
        },
      }
      Reflect.apply(registerStartupSettings, undefined, [ctx, '', { language }])
      for (const listener of listeners.get('agent/created') ?? []) listener({ agent })
      const enText = sections[0]?.text() ?? ''
      assertEnglishUiClean(enText, 'registerStartupSettings live en')
      expect(enText).toContain('Product type: hardware-software')

      language.set('zh')
      expect(sections[0]?.text()).toContain('产品类型：hardware-software')

      language.set('en')
      const fs = process.getBuiltinModule('node:fs')
      fs.writeFileSync(join(ws, '.dsh-company', 'startup.json'), '{bad', 'utf8')
      const corruptEn = sections[0]?.text() ?? ''
      assertEnglishUiClean(corruptEn, 'registerStartupSettings corrupt en')
      expect(corruptEn).toContain('startup settings file is unusable')
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })

  // 负例留证 2026-12-04：若 registerStartupSettings 仍仅按 NON_ROLE_PRESETS 黑名单跳过而不按 isRoleId 白名单校验 ⇒ standard 会拿到启动设置段并触发 watch.sync，
  // BUG-470 红；白名单校验后绿。BUG-470
  it('BUG-470：standard 等非公司 preset 不注入启动设置 section 也不触发 watch.sync', () => {
    const ws = workspaceWithSettings()
    try {
      const sections: Array<{ text: () => string }> = []
      const syncCalls: string[] = []
      const listeners = new Map<string, ((payload: unknown) => void)[]>()
      const ctx = {
        logger: { warn: () => {} },
        on: (name: string, listener: (payload: unknown) => void) => {
          listeners.set(name, [...(listeners.get(name) ?? []), listener])
        },
      }
      for (const preset of ['standard', 'custom-other']) {
        const agent = {
          session: { header: { cwd: ws } },
          ctx: {
            get: () => ({ composedPreset: () => preset }),
            inject: (_deps: readonly string[], cb: (scope: unknown) => void) => {
              cb({ systemPrompt: { section: (section: { text: () => string }) => { sections.push(section); return () => {} } } })
              return { dispose: async () => {} }
            },
          },
        }
        Reflect.apply(registerStartupSettings, undefined, [ctx, '', {
          watch: {
            sync: (cwd: string) => { syncCalls.push(cwd); return null },
          },
        }])
        for (const listener of listeners.get('agent/created') ?? []) listener({ agent })
        listeners.clear()
      }
      expect(sections).toHaveLength(0)
      expect(syncCalls).toEqual([])
    } finally { rmSync(ws, { recursive: true, force: true }) }
  })

  // 负例留证 2026-12-05：BUG-532 —— registerStartupSettings 对不含 .dsh-company 的普通 Git 目录或工作区子目录无条件调用 watch.sync ⇒ 静默建出
  // <dir>/.dsh-company/startup-options.json，本用例红；收紧公司根校验后绿。
  it('BUG-532：非公司普通目录与公司工作区子目录打开 ceo 会话不得静默创建 .dsh-company/startup-options.json', async () => {
    const { StartupOptionsWatch } = await import('../../../packages/company-pack/src/host/startup/startup-watch.ts')
    const boot = mkdtempSync(join(tmpdir(), 'startup-532-boot-'))
    const normalRepo = mkdtempSync(join(tmpdir(), 'startup-532-repo-'))
    const subdir = join(boot, 'packages', 'app')
    mkdirSync(join(boot, '.dsh-company', 'kb'), { recursive: true })
    mkdirSync(subdir, { recursive: true })
    const watch = new StartupOptionsWatch()
    try {
      for (const cwd of [normalRepo, subdir]) {
        const listeners = new Map<string, ((payload: unknown) => void)[]>()
        const ctx = {
          logger: { warn: () => {} },
          on: (name: string, listener: (payload: unknown) => void) => { listeners.set(name, [...(listeners.get(name) ?? []), listener]) },
        }
        const agent = {
          session: { header: { cwd } },
          ctx: {
            get: (name: string) => name === 'agentPresets' ? { composedPreset: () => 'ceo' } : undefined,
            inject: (_deps: readonly string[], cb: (scope: unknown) => void) => {
              cb({ systemPrompt: { section: () => () => {} } })
              return { dispose: async () => {} }
            },
          },
        }
        Reflect.apply(registerStartupSettings, undefined, [ctx, boot, { watch, writable: true }])
        for (const listener of listeners.get('agent/created') ?? []) listener({ agent })
        expect(existsSync(join(cwd, '.dsh-company'))).toBe(false)
      }
    } finally {
      watch.dispose()
      rmSync(boot, { recursive: true, force: true })
      rmSync(normalRepo, { recursive: true, force: true })
    }
  })

  it('次工作区 bundle.json 为 corrupt 或高版本 v99 时，registerStartupSettings 不触发 watch.sync 写入', () => {
    const boot = mkdtempSync(join(tmpdir(), 'startup-sec-boot-'))
    const secCorrupt = mkdtempSync(join(tmpdir(), 'startup-sec-corrupt-'))
    const secV99 = mkdtempSync(join(tmpdir(), 'startup-sec-v99-'))
    mkdirSync(join(boot, '.dsh-company', 'kb'), { recursive: true })
    mkdirSync(join(secCorrupt, '.dsh-company', 'kb'), { recursive: true })
    writeFileSync(join(secCorrupt, '.dsh-company', 'bundle.json'), '{bad json')
    mkdirSync(join(secV99, '.dsh-company', 'kb'), { recursive: true })
    writeFileSync(join(secV99, '.dsh-company', 'bundle.json'), JSON.stringify({ v: 99, id: 'future' }))

    const syncCalls: string[] = []
    try {
      for (const cwd of [secCorrupt, secV99]) {
        const listeners = new Map<string, ((payload: unknown) => void)[]>()
        const ctx = {
          logger: { warn: () => {} },
          on: (name: string, listener: (payload: unknown) => void) => {
            listeners.set(name, [...(listeners.get(name) ?? []), listener])
          },
        }
        const agent = {
          session: { header: { cwd } },
          ctx: {
            get: (name: string) => name === 'agentPresets' ? { composedPreset: () => 'ceo' } : undefined,
            inject: (_deps: readonly string[], cb: (scope: unknown) => void) => {
              cb({ systemPrompt: { section: () => () => {} } })
              return { dispose: async () => {} }
            },
          },
        }
        Reflect.apply(registerStartupSettings, undefined, [ctx, boot, {
          writable: true,
          watch: { sync: (ws: string) => { syncCalls.push(ws); return null } },
        }])
        for (const listener of listeners.get('agent/created') ?? []) listener({ agent })
      }
      expect(syncCalls).toEqual([])
    } finally {
      rmSync(boot, { recursive: true, force: true })
      rmSync(secCorrupt, { recursive: true, force: true })
      rmSync(secV99, { recursive: true, force: true })
    }
  })
})
