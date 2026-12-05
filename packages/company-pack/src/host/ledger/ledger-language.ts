/**
 * 账本/索引面的人可读文案选择器（BUG-552）。
 *
 * 这些模块在 host 深处运行，不该各自持语言状态；调用方（命令/工具）把当前
 * `CompanyLanguage` 传进来，缺省 zh 保持既有内部调用不变。
 */

/** 账本文案语言（与公司工作语言同构）。 */
export type LedgerLang = 'zh' | 'en'

/**
 * 按语言选一句文案。
 * @param lang - 当前公司语言。
 * @param zh - 中文文案。
 * @param en - 英文文案。
 * @returns 目标语言文案（缺省 zh）。
 */
export function ledgerText(lang: LedgerLang, zh: string, en: string): string {
  return lang === 'en' ? en : zh
}
