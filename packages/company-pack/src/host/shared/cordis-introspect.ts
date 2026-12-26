/**
 * Cordis Context 可选运行态能力探测辅助（零 `as unknown as`）。
 *
 * 为什么集中在一处：DSH Cordis `Context` 在多包测试桩/最小上下文里可能缺省 `get` / `effect` /
 * `inject` / `fiber`。此前 10+ 个 host 模块各自复制 `(ctx as unknown as { get?: ... })`，
 * 拉高 `srcAsUnknownAs` 债务。统一收口为 `Reflect.get` 运行时窄化，消除全部强转。
 */
import type { Context } from '@deepseek-ai/cordis'

/** Cordis `FiberState` 失活阈值（FAILED=3 / DISPOSED=4 / UNLOADING=5；LOADING=1 / ACTIVE=2 为活跃态）。 */
const FIBER_STATE_INACTIVE = 3

/** 运行时安全调用可选 `ctx.get(name)`；缺席或抛错返回 `undefined`。 */
export function cordisGetService(ctx: Context, name: string): unknown {
  const get: unknown = Reflect.get(ctx, 'get')
  if (typeof get !== 'function') return undefined
  try {
    return (get as (key: string) => unknown).call(ctx, name)
  } catch (error: unknown) {
    // Cordis ctx.get() on minimal/disposed contexts may throw when optional services are absent.
    if (error instanceof Error) return undefined
    return undefined
  }
}

/** 运行时安全获取可选 `ctx.effect`；缺席返回 `undefined`。 */
export function cordisEffectFn(
  ctx: Context,
): ((callback: () => () => void, label?: string) => () => void) | undefined {
  const effect: unknown = Reflect.get(ctx, 'effect')
  return typeof effect === 'function'
    ? (effect as (callback: () => () => void, label?: string) => () => void)
    : undefined
}

/** 运行时安全获取可选 `ctx.inject`；缺席返回 `undefined`。 */
export function cordisInjectFn(ctx: Context): ((...args: readonly unknown[]) => unknown) | undefined {
  const inject: unknown = Reflect.get(ctx, 'inject')
  return typeof inject === 'function' ? (inject as (...args: readonly unknown[]) => unknown) : undefined
}

/** 运行时读取可选 `ctx.fiber` 是否处于失活/卸载态。 */
export function isCordisFiberInactive(ctx: Context): boolean {
  const fiber: unknown = Reflect.get(ctx, 'fiber')
  if (fiber === null || typeof fiber !== 'object') return false
  const uid: unknown = Reflect.get(fiber, 'uid')
  const state: unknown = Reflect.get(fiber, 'state')
  return uid === null || (typeof state === 'number' && state >= FIBER_STATE_INACTIVE)
}

/** 运行时读取 `ctx.fiber.uid`（字符串或数字）；缺席返回 `null`。 */
export function cordisFiberUid(ctx: Context): unknown {
  const fiber: unknown = Reflect.get(ctx, 'fiber')
  if (fiber === null || typeof fiber !== 'object') return null
  return Reflect.get(fiber, 'uid') ?? null
}
