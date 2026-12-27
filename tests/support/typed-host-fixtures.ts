/**
 * Typed host-side test fixture builders (`tests/support/typed-host-fixtures.ts`).
 *
 * Strictly separated from client fixtures so Host `SessionStore` never collides
 * with client `ISessions` augmentation. Uses real Cordis `Context` and minimal
 * typed service registration helpers. Zero `as never`, zero `as unknown as`,
 * zero `as any`.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { CommandDefinition, CommandId } from '@deepseek-ai/dsh-commands'

export function asCommandId(raw: string): CommandId {
  return raw as CommandId
}

/**
 * Runtime dynamic-dispatch service registration using `Reflect.apply` to avoid `as never`
 * and cross-realm `Context.sessions` merge collisions (no compile-time service-map check).
 */
export function provideTypedService(ctx: Context, key: string, service: object): void {
  const provide = Reflect.get(ctx, 'provide')
  if (typeof provide === 'function') {
    Reflect.apply(provide, ctx, [key, service])
  }
}

/**
 * Runtime dynamic-dispatch Cordis event emitter using `Reflect.apply` to avoid `as unknown as`
 * casts on `Context` (no compile-time event-map check).
 */
export function emitTypedHostEvent(ctx: Context, event: string, payload: unknown): void {
  const emit = Reflect.get(ctx, 'emit')
  if (typeof emit === 'function') {
    Reflect.apply(emit, ctx, [event, payload])
  }
}

export interface HostToolStub<TArgs = unknown, TExec = unknown, TResult = unknown> {
  readonly name: string
  readonly description?: string
  readonly execute: (args: TArgs, exec: TExec) => Promise<TResult> | TResult
}

/** Attach a typed `tools` service double to a real Cordis `Context`. */
export function installHostToolsService<T extends { readonly name: string }>(ctx: Context): T[] {
  const registered: T[] = []
  provideTypedService(ctx, 'tools', {
    register: (def: T) => {
      registered.push(def)
      return ctx.effect(() => () => {
        const idx = registered.indexOf(def)
        if (idx !== -1) registered.splice(idx, 1)
      })
    },
  })
  return registered
}

/** Attach an append-only `tools` service double that records re-registrations across reloads. */
export function installHostToolHistoryService<T extends { readonly name: string }>(ctx: Context): T[] {
  const history: T[] = []
  provideTypedService(ctx, 'tools', {
    register: (def: T) => {
      history.push(def)
      return () => {}
    },
  })
  return history
}

/** Attach a typed `commands` service double to a real Cordis `Context`. */
export function installHostCommandsService(ctx: Context): {
  readonly commands: CommandDefinition[]
  readonly latest: () => CommandDefinition | undefined
} {
  const commands: CommandDefinition[] = []
  let active: CommandDefinition | undefined
  provideTypedService(ctx, 'commands', {
    register: (def: CommandDefinition) => {
      commands.push(def)
      active = def
      return () => {
        if (active === def) active = undefined
      }
    },
  })
  return { commands, latest: () => active }
}

/** Attach a typed `approval` service double to a real Cordis `Context`. */
export function installHostApprovalService(
  ctx: Context,
  onRequest?: (req: { readonly reason: string }) => Promise<string> | string,
): string[] {
  const reasons: string[] = []
  provideTypedService(ctx, 'approval', {
    request: async (req: { readonly reason: string }) => {
      reasons.push(req.reason)
      return onRequest !== undefined ? await onRequest(req) : 'allowed-once'
    },
  })
  return reasons
}

/** Attach a typed `agentPresets` service double to a real Cordis `Context`. */
export function installHostAgentPresetsService(ctx: Context, composedPreset: () => string | undefined): void {
  provideTypedService(ctx, 'agentPresets', { composedPreset })
}
