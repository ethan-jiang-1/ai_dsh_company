/**
 * 培养文案的语言状态与选择器（2026-12-29 W5：从已退役的 cultivation-copy 模块拆出）。
 *
 * 双语字典本体已并入 `client/locales.zh.ts` / `client/locales.en.ts`（`cultivationCopyZh` /
 * `cultivationCopyEn`）；本文件只留语言 Context、按语言选表与纯函数格式化（零字典字面量）。
 */
import { createContext, useContext } from 'react'
import { type TimeParts } from '../../lib/cultivation/cultivation.ts'
import { JOURNAL_EMPTY_TITLE } from '../../lib/cultivation/cultivation-inbox.ts'
import { cultivationCopyEn } from '../locales.en.ts'
import { cultivationCopyZh } from '../locales.zh.ts'

export type CultivationLanguage = 'zh' | 'en'
export type CultivationCopyTable = typeof cultivationCopyZh

/** 按组件树作用域隔离的培养表达语言 Context（替代模块级单例）。 */
export const CultivationLanguageContext = createContext<CultivationLanguage>('zh')

/** 读取当前 React 渲染树中的培养语言。 */
export function useCultivationLanguage(): CultivationLanguage {
  return useContext(CultivationLanguageContext)
}

/** 纯函数取指定语言的培养文案表（不读写模块级状态）。 */
/**
 * 把 lib 里语言无关的空占位标题本地化（BUG-639）。
 *
 * `journalTitle` / 记录标题在 lib 层用一个常量占位（`（空）`），客户端渲染前过这一层：
 * 中文环境原样显示，英文环境换成 `(empty)`——不再把中文字面量漏进非中文界面。
 * @param title - lib 产出的标题。
 * @param copy - 当前语言的培养文案表。
 * @returns 本地化后的标题。
 */
export function localizeJournalTitle(title: string, copy: CultivationCopyTable): string {
  return title === JOURNAL_EMPTY_TITLE ? copy.journalEmpty : title
}

export function cultivationCopyFor(language: CultivationLanguage = 'zh'): CultivationCopyTable {
  return language === 'en' ? cultivationCopyEn : cultivationCopyZh
}

/** 指定培养语言下的列表分隔符（zh「、」/ en ", "，BUG-329）；字面量住字典 `listSeparator`。 */
export function cultivationListSeparator(language: CultivationLanguage = 'zh'): string {
  return cultivationCopyFor(language).listSeparator
}

/** 指定培养语言下的从句分隔符（zh「；」/ en "; "）；字面量住字典 `clauseSeparator`。 */
export function cultivationClauseSeparator(language: CultivationLanguage = 'zh'): string {
  return cultivationCopyFor(language).clauseSeparator
}

/** 将数据层返回的机器读取失败 reason token 折成指定语言文案。 */
export function formatCultivationReadReason(reason: string, language: CultivationLanguage = 'zh'): string {
  const copy = cultivationCopyFor(language)
  if (reason === 'dir-denied') return copy.inboxUnreadDirDenied
  if (reason.startsWith('read-denied: ')) {
    return `${copy.inboxUnreadReadDenied} (${reason.slice('read-denied: '.length)})`
  }
  return reason
}

/**
 * 时间片段 → 指定语言的人话（培养面板的唯一时间渲染出口）。
 * @param parts - `timeParts` 的结构片段。
 * @param language - 目标语言（默认 `zh`）。
 * @returns 人话时间。
 */
export function cultivationTimeLabel(parts: TimeParts, language: CultivationLanguage = 'zh'): string {
  const copy = cultivationCopyFor(language)
  switch (parts.kind) {
    case 'just-now': return copy.timeJustNow
    case 'minutes': return copy.timeMinutesAgo(parts.n)
    case 'hours': return copy.timeHoursAgo(parts.n)
    case 'yesterday': return copy.timeYesterday(parts.hhmm)
    case 'date': return copy.timeDate(parts.text)
    case 'invalid': return copy.timeInvalid
  }
}

/** 测试专用：zh 原表（sweep 全部文案条目，避免死文案）。 */
export const CULTIVATION_COPY_ZH_FOR_TEST: CultivationCopyTable = cultivationCopyZh
