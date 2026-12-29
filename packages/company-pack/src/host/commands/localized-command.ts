/**
 * 命令注册的「语言切换即重注册」薄封装（BUG-338）。
 *
 * vendor 的命令 description/hint 是注册时字符串、不支持 per-locale provider；切语言只能
 * dispose + 重新 register（BUG-083 起的既有手法）。四处命令同款 ⇒ 收成一份，避免复制。
 */
import type { Context } from '@deepseek-ai/cordis'
import type { CompanyLanguageState } from '../language/company-language.ts'
import { cordisEffectFn, isCordisFiberInactive } from '../shared/cordis-introspect.ts'
import { errorMessage } from '../../lib/shared/error-message.ts'

/** vendor `commands.register` 的入参类型（避免为一个签名引整个包）。 */
export type CommandDefinition = Parameters<Context['commands']['register']>[0]

/** Minimal host language interface shared by `host/commands` tools to avoid duplicate cross-subdomain imports. */
export type HostLanguageLike = Pick<CompanyLanguageState, 'text' | 'subscribe'>

function isEffectContextActive(ctx: Context): boolean {
  if (isCordisFiberInactive(ctx)) return false
  const effect = cordisEffectFn(ctx)
  if (effect === undefined) return true
  try {
    const probe = effect.call(ctx, () => () => {}, 'company-pack.localized-active-probe')
    probe()
    return true
  } catch (error: unknown) {
    console.warn(`[company-pack] localized effect probe failed: ${errorMessage(error)}`)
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
  const effect = cordisEffectFn(ctx)
  if (effect !== undefined) {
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
    } catch (error: unknown) {
      // intentional-fallback: 并发卸载窗口已失活时不再冒泡未捕获异常
      if (!isCordisFiberInactive(ctx)) {
        console.warn(`[company-pack] localized re-register failed: ${errorMessage(error)}`)
      }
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
