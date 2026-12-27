// 负例留证 2026-11-24：把 language 从四条命令注册里去掉 ⇒ 本 spec 红（en 实例的描述/停写回执回到中文）。BUG-338
/**
 * host 命令面的语言合同（BUG-338）：`en` 实例的命令描述/提示/停写回执随 locale，
 * zh 仍是缺省。证明边界 = 注册面与停写分支；真 locale 切换由 `company-language` spec 守。
 */
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createCompanyLanguageState } from '../../../packages/company-pack/src/host/language/company-language.ts'
import { registerDeliverablesCommand } from '../../../packages/company-pack/src/host/commands/deliverables-command.ts'
import { registerPrdCommand } from '../../../packages/company-pack/src/host/commands/prd-command.ts'
import { registerReqCommand } from '../../../packages/company-pack/src/host/commands/req-command.ts'
import { registerDeliveryCommand } from '../../../packages/company-pack/src/host/commands/delivery-command.ts'
import { registerSettingsCommand } from '../../../packages/company-pack/src/host/commands/settings-command.ts'
import { registerClientDiagnostics } from '../../../packages/company-pack/src/host/commands/client-diagnostics.ts'
import { registerLocalizedCommand } from '../../../packages/company-pack/src/host/commands/localized-command.ts'
import { assertEnglishUiClean } from '../../support/i18n-assertions.ts'
import { provideTypedService } from '../../support/typed-host-fixtures.ts'

interface Definition {
  readonly name: string
  readonly description: string
  readonly input: { readonly hint: string }
  readonly handler: (input: { readonly rawInput: string }) => Promise<{ readonly kind: string; readonly text: string }>
}

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

const register = <TOpts extends object>(fn: (ctx: Context, options: TOpts) => void, options: TOpts): Definition => {
  let definition: Definition | undefined
  const ctx = new Context()
  provideTypedService(ctx, 'commands', { register: (def: Definition) => { definition = def; return () => {} } })
  fn(ctx, options)
  disposers.push(() => ctx.fiber.dispose())
  return definition as Definition
}

describe('host 命令面语言合同（BUG-338）', () => {
  it('en：四条操作员命令的描述/提示/停写回执零中文', async () => {
    const language = createCompanyLanguageState('en')
    const definitions = [
      register(registerDeliverablesCommand, { dataBlocked: true, workspace: '', language, exportNow: async () => ({ ok: true as const, path: '' }) }),
      register(registerPrdCommand, { dataBlocked: true, workspace: '', language }),
      register(registerReqCommand, { dataBlocked: true, workspace: '', language }),
      register(registerDeliveryCommand, { dataBlocked: true, workspace: '', language }),
    ]
    for (const definition of definitions) {
      assertEnglishUiClean(definition.description, `${definition.name} en description`)
      assertEnglishUiClean(definition.input.hint, `${definition.name} en hint`)
      const result = await definition.handler({ rawInput: 'check demo' })
      expect(result.kind).toBe('error')
      assertEnglishUiClean(result.text, `${definition.name} en blocked receipt`)
    }
  })

  it('en：/company-diagnostics 的描述与错误回执零中文', async () => {
    const language = createCompanyLanguageState('en')
    let definition: Definition | undefined
    const ctx = new Context()
    provideTypedService(ctx, 'commands', { register: (def: Definition) => { definition = def; return () => {} } })
    disposers.push(() => ctx.fiber.dispose())
    registerClientDiagnostics(ctx, '/tmp/dsh-home', { language })
    assertEnglishUiClean(definition!.description, 'diagnostics en description')
    const result = await definition!.handler({ rawInput: ' client-error' })
    expect(result.kind).toBe('error')
    assertEnglishUiClean(result.text, 'diagnostics en usage')
    const statusResult = await definition!.handler({ rawInput: 'status' })
    expect(statusResult.kind).toBe('success')
    assertEnglishUiClean(statusResult.text, 'diagnostics en status')
  })

  it('en：/company-settings 的停写回执与缺 workspace 回执零中文', async () => {
    const language = createCompanyLanguageState('en')
    const definition = register(registerSettingsCommand, {
      dataBlocked: true,
      workspace: '',
      contentDir: '/tmp/content',
      language,
      text: (zh: string, en: string) => language.text(zh, en),
    })
    const result = await definition.handler({ rawInput: 'show' })
    expect(result.kind).toBe('error')
    assertEnglishUiClean(result.text, '/company-settings en blocked receipt')
  })

  // 负例留证 2026-12-04：BUG-514 —— fiber.dispose() 进入 UNLOADING 期触发 language.set() ⇒ 旧 dispose() 先撤除且重注册调 ctx.effect 抛 INACTIVE_EFFECT，
  // 红；活性守卫后绿。
  it('BUG-514：fiber.dispose() UNLOADING 微任务窗口触发 language.set 不撤旧命令且不抛 INACTIVE_EFFECT', async () => {
    const language = createCompanyLanguageState('zh')
    const ctx = new Context()
    let disposeCount = 0
    let registerCount = 0
    provideTypedService(ctx, 'commands', {
      register: () => {
        registerCount += 1
        // 模拟真实 CommandRuntime 调 ctx.effect 的行为：UNLOADING 期必抛 INACTIVE_EFFECT
        ctx.effect(() => () => { disposeCount += 1 })
        return () => { disposeCount += 1 }
      },
    })
    registerLocalizedCommand(ctx, () => ({
      name: 'probe-cmd',
      description: language.text('中文', 'English'),
      input: { hint: 'h' },
      handler: async () => ({ kind: 'success' as const }),
    }), language)
    expect(registerCount).toBe(1)

    const disposePromise = ctx.fiber.dispose()
    expect(() =>{  language.set('en') }).not.toThrow()
    expect(registerCount).toBe(1)
    expect(disposeCount).toBe(0)
    await disposePromise
  })

  // 负例留证 2026-12-07：BUG-576 同族 —— isEffectContextActive 把 async apply() LOADING 期的 fiber.inertia 当成卸载态 ⇒ 加载期切语言漏掉重注册，红；按 FiberState 判定后绿。
  it('BUG-576：Cordis async apply() LOADING 期（fiber.inertia 非空）切换语言仍正常重注册命令', async () => {
    const language = createCompanyLanguageState('zh')
    const root = new Context()
    let registerCount = 0
    const provideService: (name: string, service: unknown) => void = root.provide.bind(root)
    provideService('commands', {
      register: () => {
        registerCount += 1
        return () => {}
      },
    })
    let releaseApply!: () => void
    const applyGate = new Promise<void>((resolve) => { releaseApply = resolve })
    let registered!: () => void
    const regReady = new Promise<void>((resolve) => { registered = resolve })

    root.plugin({
      name: 'async-cmd-probe',
      inject: ['commands'],
      async apply(subCtx) {
        registerLocalizedCommand(subCtx, () => ({
          name: 'probe-async-cmd',
          description: language.text('中文', 'English'),
          input: { hint: 'h' },
          handler: async () => ({ kind: 'success' as const }),
        }), language)
        registered()
        await applyGate
      },
    })

    await regReady
    expect(registerCount).toBe(1)
    language.set('en')
    releaseApply()
    await root.fiber.dispose()
    expect(registerCount).toBe(2)
  })

  // 负例留证 2026-12-04：BUG-510 —— 5 条命令仅接 blockedReason 而不接 blockedReasonEn ⇒ en 模式停写回执漏中文，红；blockedFields 补全 blockedReasonEn 后绿。
  it('BUG-510：en 模式下五条命令收到中文 blockedReason + 英文 blockedReasonEn 时零中文输出', async () => {
    const language = createCompanyLanguageState('en')
    const shared = {
      dataBlocked: true,
      blockedReason: 'writer lease 被占用（pid 123）',
      blockedReasonEn: 'writer lease held by pid 123',
      workspace: '',
      language,
    }
    const defs = [
      register(registerDeliverablesCommand, { ...shared, exportNow: async () => ({ ok: true as const, path: '' }) }),
      register(registerPrdCommand, shared),
      register(registerReqCommand, shared),
      register(registerDeliveryCommand, shared),
      register(registerSettingsCommand, { ...shared, contentDir: '/tmp/content', text: (zh: string, en: string) => language.text(zh, en) }),
    ]
    for (const def of defs) {
      const cmdInput = def.name === 'company-settings' ? 'set productType x' : 'check demo'
      const result = await def.handler({ rawInput: cmdInput })
      expect(result.kind, def.name).toBe('error')
      expect(result.text, def.name).toContain('writer lease held by pid 123')
      assertEnglishUiClean(result.text, `${def.name} en blockedReasonEn`)
    }
  })

  it('ctx.effect 探测抛错时跳过语言重注册而不破坏既有注册', async () => {
    const { registerLocalizedRegistration } = await import('../../../packages/company-pack/src/host/commands/localized-command.ts')
    const root = new Context()
    const language = createCompanyLanguageState('zh')
    let calls = 0
    let disposed = 0
    let probeReady = false
    const origEffect = root.effect.bind(root)
    const spy = vi.spyOn(root, 'effect').mockImplementation(((cb: () => () => void, label?: string) => {
      if (probeReady && label === 'company-pack.localized-active-probe') throw new Error('inactive')
      return origEffect(cb, label)
    }) as typeof root.effect)
    try {
      registerLocalizedRegistration(root, () => {
        calls += 1
        return () => { disposed += 1 }
      }, language)
      probeReady = true
      language.set('en')
      expect(calls).toBe(1)
      expect(disposed).toBe(0)
    } finally {
      spy.mockRestore()
      await root.fiber.dispose()
    }
  })

  it('活跃 fiber 上语言切换重注册抛错时记录告警而不冒泡', async () => {
    const { registerLocalizedRegistration } = await import('../../../packages/company-pack/src/host/commands/localized-command.ts')
    const root = new Context()
    const language = createCompanyLanguageState('zh')
    const warnings: string[] = []
    const origWarn = console.warn
    console.warn = (...args: unknown[]) => { warnings.push(args.map(String).join(' ')) }
    let calls = 0
    try {
      registerLocalizedRegistration(root, () => {
        calls += 1
        if (calls === 2) throw new Error('reregister boom')
        return () => {}
      }, language)
      expect(() => { language.set('en') }).not.toThrow()
      expect(warnings.some(msg => msg.includes('localized re-register failed') && msg.includes('reregister boom'))).toBe(true)

      // Also verify inactive-fiber branch stays quiet without warning
      warnings.length = 0
      const inactiveRoot = new Context()
      let inactiveCalls = 0
      const origEffect = inactiveRoot.effect.bind(inactiveRoot)
      const spy = vi.spyOn(inactiveRoot, 'effect').mockImplementation(((cb: () => () => void, label?: string) => {
        if (label === 'company-pack.localized-active-probe') return () => {}
        return origEffect(cb, label)
      }) as typeof inactiveRoot.effect)
      try {
        registerLocalizedRegistration(inactiveRoot, () => {
          inactiveCalls += 1
          if (inactiveCalls === 2) {
            Object.defineProperty(inactiveRoot.fiber, 'state', { value: 3, configurable: true })
            throw new Error('inactive boom')
          }
          return () => {}
        }, language)
        expect(() => { language.set('zh') }).not.toThrow()
        expect(warnings).toEqual([])
      } finally {
        spy.mockRestore()
        await inactiveRoot.fiber.dispose()
      }
    } finally {
      console.warn = origWarn
      await root.fiber.dispose()
    }
  })
})
