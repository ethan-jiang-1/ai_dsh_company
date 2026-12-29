/**
 * Company Web UI 的 typed 字典（W5 拆成 locales.zh.ts / locales.en.ts；本文件是出口 + 类型 + 默认翻译器）。
 *
 * 规则：任何 company 自有 UI 文案都必须住这里，zh/en 成对；组件不写中文字面量。
 * 注意：`packages/company-pack/locale/*.json` 是 DSH 包展示元数据（Plugin Manager/market 的
 * `meta.title`/`meta.description`），不是运行时 UI 字典；运行时文案只住本文件族。
 * `zh` 是 key 源；`en` 用 `Record<CompanyKey, string>` 编译期强制完整。
 * 命名空间 `company` 通过 declaration merge 合进 ui-slots 的 LocaleNamespaceMap，
 * 这样 `ctx.locale.register(NS, { zh, en })` 和 slot 的 `locale: NS` 都是 typed 的。
 */
import type { TranslateNS } from '@deepseek-ai/dsh-client-locale/client'
import type { LocaleKeysOf } from '@deepseek-ai/dsh-client-ui-slots/client'
import { zh, type CompanyKey } from './locales.zh.ts'

export { zh, cultivationCopyZh, type CompanyKey } from './locales.zh.ts'
export { en, cultivationCopyEn } from './locales.en.ts'

export const COMPANY_NS = 'company'

/** 公司 locale 的 translate 函数类型（`t` seat / bind 同形，兼容 vendor `PropsLocale<'company'>`）。 */
export type CompanyT = TranslateNS<'company'>

type ExtractLocaleParams<S extends string> =
  S extends `${string}{${infer Param}}${infer Rest}`
    ? Param | ExtractLocaleParams<Rest>
    : never

/** Placeholder parameter names extracted at compile time from the `zh` source template. */
export type CompanyLocaleParamNames<K extends CompanyKey> =
  ExtractLocaleParams<(typeof zh)[K]>

/** Typed parameter map for a `company` locale key (empty when template has zero placeholders). */
export type CompanyLocaleParams<K extends CompanyKey> =
  [CompanyLocaleParamNames<K>] extends [never]
    ? Record<never, never>
    : Record<CompanyLocaleParamNames<K>, string | number>

/** Strict opt-in view over `CompanyT` that enforces exact `{param}` names at compile time. */
export type StrictCompanyT = <K extends LocaleKeysOf<'company'>>(
  key: K,
  ...args: K extends CompanyKey
    ? [CompanyLocaleParamNames<K>] extends [never]
      ? []
      : [params: Record<CompanyLocaleParamNames<K>, string | number>]
    : [params?: Parameters<CompanyT>[1]]
) => string

/** Narrow a `CompanyT` translator into its compile-time `{param}`-checked view. */
export function strictCompanyT(t: CompanyT): StrictCompanyT {
  return t
}

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Company Web UI copy. */
    company: CompanyKey
  }
}

/** 独立渲染/测试未经过 Slot 注入 `t` 时的默认中文翻译器。 */
export const defaultCompanyT: CompanyT = ((key: CompanyKey, params?: Record<string, string | number>) => {
  const template = zh[key]
  return params === undefined ? template : template.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
}) as CompanyT
