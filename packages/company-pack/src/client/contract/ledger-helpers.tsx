/** 台账摘要内联加粗格式化（LedgerTab 与动议卷宗资源共用）。 */
import type { ReactNode } from 'react'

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
