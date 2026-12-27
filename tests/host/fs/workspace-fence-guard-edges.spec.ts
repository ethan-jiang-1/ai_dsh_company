/**
 * workspace-fence 注册面的边角行为（覆盖率补测）。
 *
 * 用最小宿主替身捕获 `registerWorkspaceFence` 真正注册的两个口：
 * `tools.guard` 的同步判据与 `tools/pre-execute` 的异步 schedule 归属核查。
 * 断言都是「构造调用 → 允许/拒绝与原因」，不 mock 规则层。
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterAll, describe, expect, it } from 'vitest'
import { registerWorkspaceFence } from '../../../packages/company-pack/src/host/fs/workspace-fence.ts'

const root = mkdtempSync(join(tmpdir(), 'workspace-fence-edges-'))
const ws = join(root, 'ws')
const other = join(root, 'other')
const content = join(root, 'pack', 'content')
for (const dir of [ws, other, content, join(root, 'pack', 'presets')]) mkdirSync(dir, { recursive: true })
writeFileSync(join(ws, 'inside.md'), '# inside\n')
writeFileSync(join(other, 'outside.md'), '# outside\n')
afterAll(() => { rmSync(root, { recursive: true, force: true }) })

type GuardFn = (exec: unknown) => string | undefined
type PreExecuteFn = (exec: unknown, next: () => Promise<unknown>) => Promise<unknown>

interface MountOptions {
  readonly services?: Record<string, unknown>
  readonly withGet?: boolean
  readonly withOn?: boolean
  readonly presetOf?: (agentCtx: unknown) => string | undefined
  readonly wikiRootFor?: (cwd: string) => string | undefined
}

interface FenceHandle {
  readonly guard: GuardFn | undefined
  readonly preExecute: PreExecuteFn | undefined
  readonly warnings: string[]
}

function mountFence(options: MountOptions = {}): FenceHandle {
  const guards: GuardFn[] = []
  const preExecutes: PreExecuteFn[] = []
  const warnings: string[] = []
  const services = new Map<string, unknown>(Object.entries(options.services ?? {}))
  const withGet = options.withGet !== false
  if (withGet) {
    services.set('tools', {
      guard: (fn: GuardFn) => {
        guards.push(fn)
        return () => {}
      },
    })
  }
  const ctx = new Context()
  Object.defineProperty(ctx, 'get', {
    value: withGet ? (name: string) => services.get(name) : undefined,
    configurable: true,
  })
  if (options.withOn !== false) {
    Object.defineProperty(ctx, 'on', {
      value: (event: string, handler: PreExecuteFn) => {
        if (event === 'tools/pre-execute') preExecutes.push(handler)
        return () => {}
      },
      configurable: true,
    })
  } else {
    Object.defineProperty(ctx, 'on', { value: undefined, configurable: true })
  }
  registerWorkspaceFence(ctx, {
    contentDir: content,
    packRoot: join(root, 'pack'),
    methodsRoot: join(root, 'methods'),
    attachmentsRoot: join(root, 'attachments'),
    workspace: ws,
    presetOf: options.presetOf ?? (() => 'ceo'),
    wikiRootFor: options.wikiRootFor ?? (() => undefined),
    logger: { warn: (message: string) => { warnings.push(message) } },
  })
  return { guard: guards[0], preExecute: preExecutes[0], warnings }
}

interface Decision {
  readonly kind?: string
  readonly reason?: string
}

async function runPreExecute(handle: FenceHandle, exec: unknown): Promise<Decision> {
  if (handle.preExecute === undefined) throw new Error('no tools/pre-execute handler registered')
  return await handle.preExecute(exec, async () => ({ kind: 'allow' })) as Decision
}

const session = { id: 'sess-1', header: { cwd: ws } }

function execWith(name: string, args: unknown, sessionValue: unknown = session): unknown {
  return { name, arguments: args, agent: { ctx: {}, session: sessionValue } }
}

describe('schedule 归属核查（pre-execute 异步口）', () => {
  const sameSessionTask = { id: 'task-1', target: { kind: 'session', sessionId: 'sess-1' } }

  it('schedule_edit 不得把任务改指向别的会话；this_session 可改且归属同会话则放行', async () => {
    const fence = mountFence({
      services: {
        schedule: {
          view: async () => sameSessionTask,
        },
      },
    })
    const retarget = await runPreExecute(fence, execWith('schedule_edit', { id: 'task-1', target: 'other_session' }))
    expect(retarget.kind).toBe('deny')
    expect(retarget.reason).toContain('retarget')
    const allowed = await runPreExecute(fence, execWith('schedule_edit', { id: 'task-1', target: 'this_session' }))
    expect(allowed.kind).toBe('allow')
  })

  it('schedule_list：list 返回无 total 的空表可放行；非法响应与抛错都 fail-closed', async () => {
    const emptyList = mountFence({ services: { schedule: { list: async () => ({ items: [] }) } } })
    expect((await runPreExecute(emptyList, execWith('schedule_list', {}))).kind).toBe('allow')

    const invalid = mountFence({ services: { schedule: { list: async () => null } } })
    const invalidDecision = await runPreExecute(invalid, execWith('schedule_list', {}))
    expect(invalidDecision.kind).toBe('deny')
    expect(invalidDecision.reason).toContain('invalid schedule listing response')

    const throwing = mountFence({ services: { schedule: { list: async () => { throw new Error('list boom') } } } })
    const throwingDecision = await runPreExecute(throwing, execWith('schedule_list', {}))
    expect(throwingDecision.kind).toBe('deny')
    expect(throwingDecision.reason).toContain('could not verify task ownership')
  })

  it('schedule 服务缺席时拒绝枚举（fail-closed），不退回宿主全局视图', async () => {
    const fence = mountFence()
    const decision = await runPreExecute(fence, execWith('schedule_list', {}))
    expect(decision.kind).toBe('deny')
    expect(decision.reason).toContain('Schedule service unavailable')
  })

  it('schedule_edit 的 arguments 不是对象 / id 缺失时无法验证归属 → 拒绝', async () => {
    const fence = mountFence({ services: { schedule: { view: async () => sameSessionTask } } })
    for (const args of [null, 'not-an-object', { id: 42 }, {}]) {
      const decision = await runPreExecute(fence, execWith('schedule_edit', args))
      expect(decision.kind, JSON.stringify(args)).toBe('deny')
      expect(decision.reason, JSON.stringify(args)).toContain('cannot verify task ownership')
    }
  })

  it('schedule_view：同会话任务放行；view 抛错时拒绝', async () => {
    const ok = mountFence({ services: { schedule: { view: async () => sameSessionTask } } })
    expect((await runPreExecute(ok, execWith('schedule_view', { id: 'task-1' }))).kind).toBe('allow')

    const failing = mountFence({ services: { schedule: { view: async () => { throw new Error('view boom') } } } })
    const decision = await runPreExecute(failing, execWith('schedule_view', { id: 'task-1' }))
    expect(decision.kind).toBe('deny')
    expect(decision.reason).toContain('failed to verify task ownership')
  })

  it('preset 读取抛错时 schedule 核查也 fail-closed', async () => {
    const fence = mountFence({
      presetOf: () => { throw new Error('preset boom') },
      services: { schedule: { list: async () => ({ items: [] }) } },
    })
    const decision = await runPreExecute(fence, execWith('schedule_list', {}))
    expect(decision.kind).toBe('deny')
    expect(decision.reason).toContain('internal error')
  })

  it('缺 session.id 时用 header.id 作为当前会话；duty 会话无 preset 也进入核查', async () => {
    const fromHeader = mountFence({
      services: {
        schedule: { list: async () => ({ items: [{ target: { kind: 'session', sessionId: 'duty-7' } }] }) },
      },
    })
    const headerExec = {
      name: 'schedule_list',
      arguments: {},
      agent: { ctx: {}, session: { header: { id: 'duty-7', cwd: ws } } },
    }
    expect((await runPreExecute(fromHeader, headerExec)).kind).toBe('allow')

    const dutyExec = {
      name: 'schedule_list',
      arguments: {},
      agent: { session: { id: 'duty-7', header: { cwd: ws } } },
    }
    const dutyFence = mountFence({
      services: { schedule: { list: async () => ({ items: [] }) } },
    })
    expect((await runPreExecute(dutyFence, dutyExec)).kind).toBe('allow')
  })

  it('空白 session id 视为无当前会话：非空目标不能与它匹配', async () => {
    const fence = mountFence({
      services: {
        schedule: { list: async () => ({ items: [{ target: { kind: 'session', sessionId: 'sess-1' } }] }) },
      },
    })
    const decision = await runPreExecute(
      fence,
      { name: 'schedule_list', arguments: {}, agent: { ctx: {}, session: { id: '', header: { cwd: ws } } } },
    )
    expect(decision.kind).toBe('deny')
    expect(decision.reason).toContain('cross-session')
  })

  it('宿主无 ctx.get：lookup 不可用 → schedule 服务读不到 → 拒绝', async () => {
    const fence = mountFence({ withGet: false })
    const decision = await runPreExecute(fence, execWith('schedule_list', {}))
    expect(decision.kind).toBe('deny')
    expect(decision.reason).toContain('Schedule service unavailable')
  })
})

describe('同步 guard 的边角分支', () => {
  it('没有 session 的调用仍按 boot workspace 锚定：工作区内读放行', () => {
    const fence = mountFence()
    expect(fence.guard).toBeDefined()
    const exec = { name: 'read', arguments: { file_path: join(ws, 'inside.md') }, agent: { ctx: {} } }
    expect(fence.guard?.(exec)).toBeUndefined()
  })

  it('同步口也拒绝 schedule_create 的非 this_session 目标', () => {
    const fence = mountFence()
    const reason = fence.guard?.(execWith('schedule_create', { target: 'new_once', prompt: 'x' }))
    expect(reason).toBeDefined()
    expect(reason).toContain('this_session')
  })

  it('preset 读取抛非 Error 值时，回执仍 fail-closed 且日志有字符串化原因', () => {
    const fence = mountFence({ presetOf: () => { throw 'preset offline' } })
    const reason = fence.guard?.(execWith('read', { file_path: join(other, 'outside.md') }))
    expect(reason).toContain('fail-closed')
    expect(fence.warnings.some(message => message.includes('preset offline'))).toBe(true)
  })

  it('wiki 解析抛 Error 时，同步口 fail-closed（不把原始异常带给模型）', () => {
    const fence = mountFence({ wikiRootFor: () => { throw new Error('wiki offline') } })
    const reason = fence.guard?.(execWith('read', { file_path: join(other, 'outside.md') }))
    expect(reason).toContain('fail-closed')
    expect(reason).not.toContain('wiki offline')
    expect(fence.warnings.some(message => message.includes('wiki offline'))).toBe(true)
  })

  it('宿主既无 ctx.get 也无 agent.ctx.get：非 schedule 工具仍走同步围栏并拒绝越界读', async () => {
    const fence = mountFence({ withGet: false })
    const exec = {
      name: 'read',
      arguments: { file_path: join(other, 'outside.md') },
      agent: { ctx: {}, session },
    }
    const decision = await runPreExecute(fence, exec)
    expect(decision.kind).toBe('deny')
    expect(decision.reason).toContain('outside')
  })

  it('宿主没有 ctx.on 时仍通过 tools.guard 注册同步围栏', () => {
    const fence = mountFence({ withOn: false })
    expect(fence.preExecute).toBeUndefined()
    const reason = fence.guard?.(execWith('read', { file_path: join(other, 'outside.md') }))
    expect(reason).toContain('outside')
  })

  it('workingDirectory.get 抛错时记录告警并回退 header.cwd（不静默吞错）', () => {
    const fence = mountFence({
      services: {
        workingDirectory: {
          get: () => { throw new Error('wd service boom') },
        },
      },
    })
    expect(fence.guard?.(execWith('read', { file_path: join(ws, 'inside.md') }))).toBeUndefined()
    expect(fence.warnings.some(message => message.includes('workingDirectory lookup failed') && message.includes('wd service boom'))).toBe(true)
  })
})
