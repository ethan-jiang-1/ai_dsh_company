/**
 * Real Cordis `Context` host + per-agent test harness (`@deepseek-ai/cordis`).
 *
 * Why this exists: hand-rolled `{ inject: (_deps, cb) => { cb(...); return { dispose: async () => {} } } }`
 * stubs silently ignore fiber disposal, turning real `agent.ctx` plugin-unload leaks into false greens.
 * Every registration on `host` and `agent.ctx` here is backed by a real `ctx.effect()`, so unloading
 * either owner (`agent.dispose()` or `pluginFiber.dispose()`) tests genuine Cordis fiber unwinding.
 */
import { Context, Service } from '@deepseek-ai/cordis'
export { Context, Service }

/** Runtime dynamic-dispatch helper emitting `agent/created` without `as never` casts (no compile-time event-map check). */
export function emitAgentCreated(ctx: Context, agent: unknown): void {
  Reflect.apply(Reflect.get(ctx, 'emit'), ctx, ['agent/created', { agent }])
}

/** Runtime dynamic-dispatch helper emitting `agent/disposed` without `as never` casts (no compile-time event-map check). */
export function emitAgentDisposed(ctx: Context, agent: unknown): void {
  Reflect.apply(Reflect.get(ctx, 'emit'), ctx, ['agent/disposed', { agent }])
}

/** Runtime dynamic-dispatch helper calling `ctx.provide` without `as never` casts (no compile-time service-map check). */
function provideSvc(ctx: Context, name: string, value: object): void {
  Reflect.apply(Reflect.get(ctx, 'provide'), ctx, [name, value])
}

export interface PromptSectionRecord {
  readonly name: string
  readonly order?: number
  readonly text: string | ((args?: { readonly agent?: unknown; readonly scope?: unknown; readonly toolSet?: unknown }) => string)
  readonly interpolate?: boolean
}

export interface PromptContextRecord extends PromptSectionRecord {
  readonly required?: boolean
}

export interface RealAgentOptions {
  readonly id?: string
  readonly preset?: string
  readonly cwd?: string
  readonly parentSession?: string
  readonly delegationDepth?: number
  readonly runtimeDepth?: number
  readonly ownEvents?: () => readonly { type: string; data: unknown; seq?: number }[]
  readonly fixedTools?: readonly string[]
  readonly teamRole?: 'lead' | 'teammate'
}

export interface RealAgentHarness {
  readonly agent: {
    readonly id: string
    readonly status: 'idle' | 'running'
    readonly ctx: Context
    readonly session: {
      readonly id: string
      readonly header: {
        readonly id: string
        readonly cwd?: string
        readonly parentSession?: string
        readonly delegationDepth?: number
      }
      ownEvents(): readonly { type: string; data: unknown; seq?: number }[]
    }
    readonly options: Record<string, unknown>
  }
  readonly sections: Map<string, PromptSectionRecord>
  readonly contexts: Map<string, PromptContextRecord>
  readonly tools: Map<string, { readonly name: string; readonly execute?: (...args: unknown[]) => unknown }>
  readonly guards: Set<(exec: { readonly name: string }) => string | undefined>
  readSectionText(name: string): string | undefined
  readContextText(name: string): string | undefined
  disposeAgent(hostCtx?: Context): Promise<void>
}

export function createRealAgentHarness(options: RealAgentOptions = {}): RealAgentHarness {
  const agentCtx = new Context()
  const sections = new Map<string, PromptSectionRecord>()
  const contexts = new Map<string, PromptContextRecord>()
  const tools = new Map<string, { readonly name: string; readonly execute?: (...args: unknown[]) => unknown }>()
  const guards = new Set<(exec: { readonly name: string }) => string | undefined>()
  const fixedTools = new Set(options.fixedTools ?? ['workflow', 'subagent', 'subagent_fork', 'team_task_list'])

  if (options.preset !== undefined) {
    const preset = options.preset
    provideSvc(agentCtx, 'agentPresets', {
      composedPreset: () => preset,
    })
  }

  if (options.teamRole !== undefined) {
    const role = options.teamRole
    provideSvc(agentCtx, 'agentTeams', {
      isEnabled: () => true,
    })
    provideSvc(agentCtx, 'subagents', {
      rootOf: (a: unknown) => (role === 'lead' ? a : { id: 'root-session' }),
    })
  }

  class TestSystemPromptService extends Service {
    constructor(ctx: Context) {
      super(ctx, 'systemPrompt')
    }
    getSectionOrder(): number {
      return 2800
    }
    section(record: PromptSectionRecord) {
      sections.set(record.name, record)
      return this.ctx.effect(() => () => {
        sections.delete(record.name)
      })
    }
    context(record: PromptContextRecord) {
      contexts.set(record.name, record)
      return this.ctx.effect(() => () => {
        contexts.delete(record.name)
      })
    }
  }

  class TestToolsService extends Service {
    constructor(ctx: Context) {
      super(ctx, 'tools')
    }
    get(name: string) {
      if (tools.has(name)) return tools.get(name)
      if (fixedTools.has(name)) return { name }
      return undefined
    }
    register(tool: { readonly name: string; readonly execute?: (...args: unknown[]) => unknown }) {
      tools.set(tool.name, tool)
      return this.ctx.effect(() => () => {
        tools.delete(tool.name)
      })
    }
    guard(fn: (exec: { readonly name: string }) => string | undefined) {
      guards.add(fn)
      return this.ctx.effect(() => () => {
        guards.delete(fn)
      })
    }
  }

  agentCtx.plugin(TestSystemPromptService)
  agentCtx.plugin(TestToolsService)

  const id = options.id ?? 'session-real-agent'
  const header = {
    id,
    ...(options.cwd === undefined ? {} : { cwd: options.cwd }),
    ...(options.parentSession === undefined ? {} : { parentSession: options.parentSession }),
    ...(options.delegationDepth === undefined ? {} : { delegationDepth: options.delegationDepth }),
  }

  const agent: RealAgentHarness['agent'] = {
    id,
    status: 'idle',
    ctx: agentCtx,
    session: {
      id,
      header,
      ownEvents: options.ownEvents ?? (() => []),
    },
    options: options.runtimeDepth === undefined ? {} : { subagentDepth: options.runtimeDepth },
  }

  return {
    agent,
    sections,
    contexts,
    tools,
    guards,
    readSectionText(name: string): string | undefined {
      const entry = sections.get(name)
      if (entry === undefined) return undefined
      return typeof entry.text === 'function' ? entry.text({ agent, scope: agentCtx }) : entry.text
    },
    readContextText(name: string): string | undefined {
      const entry = contexts.get(name)
      if (entry === undefined) return undefined
      return typeof entry.text === 'function' ? entry.text({ agent, scope: agentCtx }) : entry.text
    },
    async disposeAgent(hostCtx?: Context): Promise<void> {
      if (hostCtx !== undefined) emitAgentDisposed(hostCtx, agent)
      await agentCtx.fiber.dispose()
    },
  }
}

export interface RealHostHarness {
  readonly ctx: Context
  readonly warns: string[]
  readonly hostTools: Map<string, unknown>
  readonly hostGuards: Set<(exec: { readonly name: string }) => string | { readonly reason: string } | undefined>
  readonly hostCommands: Map<string, unknown>
  readonly liveAgents: RealAgentHarness['agent'][]
  readonly subagentsCalls: number
  provideSubagents(): void
}

export function createRealHostHarness(initialAgents: readonly RealAgentHarness['agent'][] = []): RealHostHarness {
  const ctx = new Context()
  const warns: string[] = []
  const hostTools = new Map<string, unknown>()
  const hostGuards = new Set<(exec: { readonly name: string }) => string | { readonly reason: string } | undefined>()
  const hostCommands = new Map<string, unknown>()
  const liveAgents = [...initialAgents]
  let subagentsCalls = 0

  provideSvc(ctx, 'tools', {
    register: (def: { readonly name: string }) => {
      hostTools.set(def.name, def)
      return ctx.effect(() => () => { hostTools.delete(def.name) })
    },
    guard: (fn: (exec: { readonly name: string }) => string | { readonly reason: string } | undefined) => {
      hostGuards.add(fn)
      return ctx.effect(() => () => { hostGuards.delete(fn) })
    },
  })

  provideSvc(ctx, 'commands', {
    register: (def: { readonly name: string }) => {
      hostCommands.set(def.name, def)
      return ctx.effect(() => () => { hostCommands.delete(def.name) })
    },
  })

  provideSvc(ctx, 'approval', {
    request: async () => 'rejected',
  })

  provideSvc(ctx, 'agents', {
    list: () => [...liveAgents],
    get: (id: string) => liveAgents.find(a => a.id === id),
  })

  const logger: unknown = ctx.logger
  if ((typeof logger === 'object' || typeof logger === 'function') && logger !== null) {
    Reflect.set(logger, 'warn', (...args: unknown[]) => {
      warns.push(args.map(String).join(' '))
    })
  }

  return {
    ctx,
    warns,
    hostTools,
    hostGuards,
    hostCommands,
    liveAgents,
    get subagentsCalls() { return subagentsCalls },
    provideSubagents() {
      provideSvc(ctx, 'subagents', {
        startActivation: async () => {
          subagentsCalls += 1
          return { childId: 'child-1', result: Promise.resolve({ output: [], stopReason: 'completed' }) }
        },
      })
    },
  }
}
