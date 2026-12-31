/** 台账摘要内联加粗格式化（LedgerTab 与动议卷宗资源共用）。 */
import type { ReactNode } from 'react'
import { LEDGER_KIND_CANONICAL } from '../../lib/accounting/ledger.ts'
import type { CompanyKey, CompanyT } from '../locales.ts'

/** 台账 kind 的本地化键（LedgerTab 与 hq-archive-reader 共用；原两处重复）。 */
export const LEDGER_KIND_KEYS: Readonly<Record<'decision' | 'production' | 'diagnostic' | 'qa', CompanyKey>> = {
  decision: 'catalog.type.decision',
  production: 'catalog.type.production',
  diagnostic: 'catalog.type.diagnostic',
  qa: 'catalog.type.qa',
}

export function ledgerKindLabel(kind: string, t: CompanyT): string {
  const canonical = Object.hasOwn(LEDGER_KIND_CANONICAL, kind) ? LEDGER_KIND_CANONICAL[kind] : undefined
  return canonical === undefined ? kind : t(LEDGER_KIND_KEYS[canonical])
}

/** 台账 `YYYY-MM-DD` 标准日期匹配（无日期/占位符一律垫底）。 */
export const LEDGER_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** 台账行按日期降序比较器（最新在前；无有效日期垫底且相对保序）。 */
export function compareLedgerDateDesc(left: { readonly date: string }, right: { readonly date: string }): number {
  const leftDated = LEDGER_DATE_RE.test(left.date)
  const rightDated = LEDGER_DATE_RE.test(right.date)
  if (leftDated !== rightDated) return leftDated ? -1 : 1
  if (!leftDated) return 0
  return right.date.localeCompare(left.date)
}

/**
 * 台账摘要的内联加粗：历史行里带 `**…**` 这类记号，直接吐出来在面板上是噪声（呈现层的事，
 * 不动数据）。只认**成对**的 `**…**` → `<strong>`；落单的记号原样保留（宁可难看，不许吞字）。
 * @param text - 摘要原文。
 * @returns 文本与粗体片段交替的节点数组。
 */
export function ledgerInline(text: string): ReactNode[] {
  const parts: ReactNode[] = []
  const pattern = /\*\*([^*]+)\*\*/g
  let cursor = 0
  for (const match of text.matchAll(pattern)) {
    const at = match.index
    if (at > cursor) parts.push(text.slice(cursor, at))
    parts.push(<strong key={`b${String(at)}`}>{match[1]}</strong>)
    cursor = at + match[0].length
  }
  if (cursor < text.length) parts.push(text.slice(cursor))
  return parts
}
