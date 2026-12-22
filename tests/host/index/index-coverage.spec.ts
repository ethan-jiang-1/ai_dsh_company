/**
 * host 入口 `apply` 覆盖率补钉（2026-12-22，keyless 行为用例）。
 *
 * 补 index.ts 大函数里被 0.3.0 适配/多节点代码挤出覆盖率的真实路径：
 * ① dataBlocked 时 api-session/added 与 presented 事件都早退（不告警、不投影）；
 * ② boot 时 startup-watch.sync 抛错只告警、不挡启动；随后设置命令的 refreshOptions
 *    抛错也只告警且设置已落盘；
 * ③ presented 事件里没有成品路径 → 忽略，不动账本/目录；
 * ④ 旧 profile 方法层迁移（copied/conflicts/invalid/warnings）都进公司级根 + 告警；
 * ⑤ workspaceRegistry.create 失败只告警，不挡 boot；
 * ⑥ bootstrap 计划报错只告警，manifest 身份照常落盘；
 * ⑦ 编制漂移（缺 CMO）→ 回填并点名漂移，apply 不抛。
 */
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { apply, type HostConfig } from '../../../packages/company-pack/src/index.ts'
import { StartupOptionsWatch } from '../../../packages/company-pack/src/host/startup/startup-watch.ts'
import { readStartupSettings } from '../../../packages/company-pack/src/host/startup/startup-store.ts'
import * as bootstrapModule from '../../../packages/company-pack/src/host/run-bundle/bootstrap.ts'
import { createTempEnv, type TempEnv } from '../../support/temp-env.ts'

let env: TempEnv

beforeEach(() => {
  env = createTempEnv('index-coverage-')
  env.set({
    DSH_HOME: env.home,
    DSH_COMPANY_HOME: env.company,
    DSH_COMPANY_BOOTSTRAP: 'off',
    DSH_COMPANY_REBIND: undefined,
  })
  mkdirSync(env.home, { recursive: true })
  mkdirSync(env.company, { recursive: true })
})

afterEach(() => {
  env.cleanup()
  vi.restoreAllMocks()
})

function wait(): Promise<void> {
  return new Promise(resolve => setImmediate(resolve))
}

async function waitFor(check: () => boolean, timeoutMs = 3_000): Promise<void> {
  const started = Date.now()
  while (!check()) {
    if (Date.now() - started > timeoutMs) throw new Error('waitFor timeout')
    await new Promise(resolve => setTimeout(resolve, 20))
  }
}

interface RegisteredCommand {
  readonly name: string
  handler(input: unknown): Promise<{ readonly kind: string; readonly text: string }>
}

/** 真 Context + 只提供 apply 用到的四件服务；logger 汇成可断言的字符串数组。 */
function mount(extra: { readonly workspaceRegistry?: unknown } = {}): {
  ctx: Context
  commands: Map<string, RegisteredCommand>
  logs: string[]
} {
  const ctx = new Context()
  const commands = new Map<string, RegisteredCommand>()
  const logs: string[] = []
  // 服务替身直接挂在 Context 上（同 signoff-file.spec 的 Object.assign 型挂法），
  // 不走 provide 的具体服务类型重载，避免伪造服务时被迫写类型逃逸断言。
  Object.assign(ctx, {
    tools: { register: () => () => {} },
    commands: {
      register: (definition: RegisteredCommand) => {
        commands.set(definition.name, definition)
        return ctx.effect(() => () => { commands.delete(definition.name) })
      },
    },
    approval: { request: async () => 'rejected' },
    ...(extra.workspaceRegistry === undefined ? {} : { workspaceRegistry: extra.workspaceRegistry }),
  })
  // 真 Context 的 logger 是自带服务（函数对象）；按 apply-lifecycle 的做法直接挂 warn/info 收集。
  ctx.logger.warn = (message: unknown) => { logs.push(String(message)) }
  ctx.logger.info = (message: unknown) => { logs.push(String(message)) }
  return { ctx, commands, logs }
}

async function boot(ctx: Context, config: HostConfig = {}): Promise<void> {
  await apply(ctx, config)
  await wait()
}

function emit(ctx: Context, event: string, ...args: unknown[]): void {
  const emitFn: unknown = Reflect.get(ctx, 'emit')
  if (typeof emitFn === 'function') Reflect.apply(emitFn, ctx, [event, ...args])
}

describe('company-pack host apply 覆盖率补钉', () => {
  it('dataBlocked：api-session/added 与 presented 事件都早退（不告警、不投影）', async () => {
    mkdirSync(join(env.company, '.dsh-company'), { recursive: true })
    writeFileSync(join(env.company, '.dsh-company/bundle.json'), '{not-json')
    const { ctx, logs } = mount()
    await boot(ctx)
    const before = logs.length
    emit(ctx, 'api-session/added', {
      origin: 'human',
      sessionId: 's-cov-outside',
      cwd: join(env.dir, 'somewhere-else'),
      running: true,
    })
    emit(ctx, 'session/event', {}, {
      type: 'deliverables/presented',
      data: { files: [{ path: join(env.company, '.dsh-company/deliverables/alpha/final.md') }] },
    })
    await wait()
    expect(logs.slice(before).some(message => message.includes('不在 workspace'))).toBe(false)
    expect(logs.slice(before).some(message => message.includes('present'))).toBe(false)
    await ctx.fiber.dispose()
  })

  it('startup-watch.sync 抛错：boot 只告警不中断；/company-settings 的设置仍落盘并只告警', async () => {
    const spy = vi.spyOn(StartupOptionsWatch.prototype, 'sync').mockImplementation(() => {
      throw new Error('watch-boom')
    })
    try {
      const { ctx, commands, logs } = mount()
      await boot(ctx)
      expect(logs.some(message => message.includes('启动策略选项派生跳过'))).toBe(true)

      const settings = commands.get('company-settings')
      expect(settings).toBeDefined()
      const result = await settings!.handler({
        rawInput: 'set productType business-software',
        agent: { session: { header: { cwd: env.company } } },
      })
      expect(result.kind).toBe('success')
      expect(logs.some(message => message.includes('启动策略选项刷新跳过'))).toBe(true)
      expect(readStartupSettings(env.company).productType).toBe('business-software')
      await ctx.fiber.dispose()
    } finally {
      spy.mockRestore()
    }
  })

  it('presented 事件里没有成品路径 → 忽略，不写账本/不报错', async () => {
    const { ctx, logs } = mount()
    await boot(ctx)
    await waitFor(() => existsSync(join(env.company, '.dsh-company')) && existsSync(join(env.company, '.dsh-company/bundle.json')))
    const before = logs.length
    emit(ctx, 'session/event', {}, {
      type: 'deliverables/presented',
      data: { files: [{ path: join(env.company, 'README-not-a-deliverable.md') }] },
    })
    await wait()
    await wait()
    expect(logs.slice(before).filter(message => message.includes('present'))).toEqual([])
    await ctx.fiber.dispose()
  })

  it('旧 profile 方法层迁移：copied/conflicts/invalid/warnings 都进公司级根并各有日志', async () => {
    const seedLegacy = (profile: string, role: string, slug: string, description: string): void => {
      const dir = join(env.home, 'profiles', profile, 'company-cultivation', role, slug)
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, 'SKILL.md'), `---\nname: ${slug}\ndescription: ${description}\n---\n\n# ${slug}\n`)
    }
    const methodRoot = join(env.home, 'company', 'methods')
    seedLegacy('web', 'ceo', 'copied-method', 'from web')
    seedLegacy('web', 'ceo', 'conflict-method', 'from web')
    seedLegacy('web', 'ceo', 'Bad Slug', 'bad')
    mkdirSync(join(methodRoot, 'ceo', 'conflict-method'), { recursive: true })
    writeFileSync(
      join(methodRoot, 'ceo', 'conflict-method', 'SKILL.md'),
      '---\nname: conflict-method\ndescription: newer\n---\n\n# conflict\n',
    )

    const { ctx, logs } = mount()
    await boot(ctx, { cultivationRoot: methodRoot })

    expect(logs.some(message => message.includes('方法层已迁公司级'))).toBe(true)
    expect(logs.some(message => message.includes('方法层迁移冲突'))).toBe(true)
    expect(logs.some(message => message.includes('方法层迁移隔离非法 slug'))).toBe(true)
    expect(logs.some(message => message.includes('方法层迁移：'))).toBe(true)
    expect(existsSync(join(methodRoot, 'ceo/copied-method/SKILL.md'))).toBe(true)
    expect(existsSync(join(methodRoot, 'ceo/.legacy/web/conflict-method.md'))).toBe(true)
    await ctx.fiber.dispose()
  })

  it('workspaceRegistry.create 拒绝 → workspace 登记失败只告警，apply 仍完成', async () => {
    const registry = {
      list: () => [],
      create: async () => { throw new Error('registry down') },
    }
    const { ctx, logs } = mount({ workspaceRegistry: registry })
    await boot(ctx)
    expect(logs.some(message => message.includes('workspace 登记失败'))).toBe(true)
    await ctx.fiber.dispose()
  })

  it('bootstrap 计划报错 → 只告警，run bundle 身份照常落盘', async () => {
    const spy = vi.spyOn(bootstrapModule, 'planBootstrap').mockReturnValue({
      workspace: env.company,
      contentDir: '',
      entries: [],
      creates: 0,
      skips: 0,
      warnings: [],
      error: 'stub plan error',
    })
    try {
      const { ctx, logs } = mount()
      await boot(ctx)
      expect(logs.some(message => message.includes('run bundle 初始化跳过：stub plan error'))).toBe(true)
      expect(existsSync(join(env.company, '.dsh-company/bundle.json'))).toBe(true)
      await ctx.fiber.dispose()
    } finally {
      spy.mockRestore()
    }
  })

  it('二次 boot 遇到编制漂移（缺 CMO）：回填并点名 drift，apply 不抛', async () => {
    const first = mount()
    await boot(first.ctx)
    await first.ctx.fiber.dispose()

    const kb = join(env.company, '.dsh-company/kb')
    const orgPath = join(kb, 'org.md')
    const ownersPath = join(kb, 'owners.md')
    const org = readFileSync(orgPath, 'utf8')
    const withoutCmoOrg = org.replace(/### Market and product \(CMO, 3\)[\s\S]*?(?=### )/, '')
    expect(withoutCmoOrg).not.toBe(org)
    writeFileSync(orgPath, withoutCmoOrg)
    const owners = readFileSync(ownersPath, 'utf8')
    const withoutCmoOwners = owners.split('\n').filter(line => !line.startsWith('| CMO |')).join('\n')
    expect(withoutCmoOwners).not.toBe(owners)
    writeFileSync(ownersPath, withoutCmoOwners)
    rmSync(join(kb, 'cmo'), { recursive: true, force: true })

    const second = mount()
    await boot(second.ctx)
    expect(second.logs.some(message => message.includes('workspace 编制已按 pack 补齐'))).toBe(true)
    expect(second.logs.some(message => message.includes('编制'))).toBe(true)
    expect(second.logs.some(message => message.includes('归属'))).toBe(true)
    expect(readFileSync(orgPath, 'utf8')).toContain('### Market and product (CMO, 3)')
    expect(readFileSync(ownersPath, 'utf8')).toMatch(/^\| CMO \|/m)
    await second.ctx.fiber.dispose()
  })
})
