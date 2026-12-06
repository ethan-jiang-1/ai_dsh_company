/**
 * 命令注册的「语言切换即重注册」薄封装（BUG-338）。
 *
 * vendor 的命令 description/hint 是注册时字符串、不支持 per-locale provider；切语言只能
 * dispose + 重新 register（BUG-083 起的既有手法）。四处命令同款 ⇒ 收成一份，避免复制。
 */
import type { Context } from '@deepseek-ai/cordis'
import type { CompanyLanguageState } from '../language/company-language.ts'

/** vendor `commands.register` 的入参类型（避免为一个签名引整个包）。 */
export type CommandDefinition = Parameters<Context['commands']['register']>[0]

/** Cordis `FiberState` 数值常量（`vendor/cordis/src/fiber.ts`）：LOADING（1）与 ACTIVE（2）允许注册，仅 FAILED/DISPOSED/UNLOADING 视为失活。 */
const FIBER_STATE_FAILED = 3
const FIBER_STATE_DISPOSED = 4
const FIBER_STATE_UNLOADING = 5

function isEffectContextActive(ctx: Context): boolean {
  const fiber = (ctx as unknown as {
    readonly fiber?: { readonly uid?: unknown; readonly state?: unknown; readonly inertia?: unknown }
  }).fiber
  if (fiber !== undefined) {
    if (fiber.uid === null) return false
    if (typeof fiber.state === 'number') {
      if (
        fiber.state === FIBER_STATE_FAILED
        || fiber.state === FIBER_STATE_DISPOSED
        || fiber.state === FIBER_STATE_UNLOADING
      ) {
        return false
      }
    } else if (fiber.inertia !== undefined) {
      return false
    }
  }
  const effect = (ctx as unknown as { effect?: (callback: () => () => void, label?: string) => () => void }).effect
  if (typeof effect !== 'function') return true
  try {
    const probe = effect.call(ctx, () => () => {}, 'company-pack.localized-active-probe')
    probe()
    return true
  } catch {
    return false
  }
}

/**
 * 注册可随语言重注册的宿主资源（命令/工具共用，BUG-338/BUG-367/BUG-514）：
 * 在 `UNLOADING` / `DISPOSED` 期间跳过重注册，既不撤销现存句柄也不触发 `INACTIVE_EFFECT`。
 */
export function registerLocalizedRegistration(
  ctx: Context,
  register: () => () => void,
  language: Pick<CompanyLanguageState, 'subscribe'> | undefined,
): void {
  let dispose = register()
  if (language === undefined) return
  let active = true
  let unsubscribe = () => {}
  const effect = (ctx as unknown as { effect?: (callback: () => () => void) => unknown }).effect
  if (typeof effect === 'function') {
    effect.call(ctx, () => () => {
      active = false
      unsubscribe()
      dispose()
    })
  }
  unsubscribe = language.subscribe(() => {
    if (!active || !isEffectContextActive(ctx)) return
    dispose()
    try {
      dispose = register()
    } catch {
      // intentional-fallback: 并发卸载窗口已失活时不再冒泡未捕获异常
    }
  })
}

/**
 * 注册命令；给了语言状态时订阅切换并重注册，卸载时退订并释放最后一次注册。
 * @param ctx - host 上下文。
 * @param definition - 按当前语言构造定义。
 * @param language - 公司语言状态（可选；缺省只注册一次）。
 */
export function registerLocalizedCommand(
  ctx: Context,
  definition: () => CommandDefinition,
  language: Pick<CompanyLanguageState, 'subscribe'> | undefined,
): void {
  registerLocalizedRegistration(ctx, () => ctx.commands.register(definition()), language)
}
