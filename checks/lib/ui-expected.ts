// 纯逻辑：真页面 UI 金样的归一化与比较（keyless，无 I/O）。
//
// 为什么（2026-10-27/28 六维提分 D5）：公司页签此前只有"挂载/非空"冒烟，没有"内容变了要发现"的
// 回归网。金样档把隔离场景（无会话的公司壳）每个页签的可见文本存成一份 JSON，改动即红，
// 由人决定"这是有意的 UI 变化（--refresh-expected）还是回归"。
//
// 边界：金样只覆盖**隔离空壳**（无会话数据面）；会话内数据渲染仍由 keyless 渲染 spec 与
// 真模型档覆盖。文本归一化 = 去零宽字符、折叠空白、去首尾，并把隔离盘首次建档产生的
// `YYYY-MM-DD HH:MM UTC` 实时索引时间折叠为 `<UTC>`（否则跨分钟跑必漂）；其余文本严格原样比对。

import { unknownText } from '../../tools/lib/core/window-contract.ts'

export interface UiGolden {
  schema: number
  scene: string
  catalog: string[]
  tabs: Record<string, string>
}

export interface UiGoldenCompareResult {
  catalogProblems: string[]
  tabProblems: Array<{ tab: string; expected: string; actual: string }>
}

/** 归一化可见文本：去零宽、折叠 `YYYY-MM-DD HH:MM UTC` 生成时间戳、折叠空白、trim。 */
export function normalizeText(text: unknown): string {
  return unknownText(text)
    .replace(/\u200b/g, '')
    .replace(/\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?: UTC|（世界时）)?/g, '<UTC>')
    .replace(/\s+/g, ' ')
    .trim()
}

/** 从 {标题: 原始文本} 造一份可提交的金样（不含时间戳，保证 diff 干净）。 */
export function buildGolden({ catalog, tabTexts }: { catalog: readonly string[]; tabTexts?: Record<string, unknown> }): UiGolden {
  const tabs: Record<string, string> = {}
  for (const title of catalog) tabs[title] = normalizeText(tabTexts?.[title])
  return { schema: 1, scene: 'company-shell', catalog: [...catalog], tabs }
}

/**
 * 比对金样与本次捕获。
 */
export function compareGolden(
  golden: { catalog?: unknown; tabs?: Record<string, unknown> } | null | undefined,
  { catalog, tabTexts }: { catalog: readonly string[]; tabTexts?: Record<string, unknown> },
): UiGoldenCompareResult {
  const goldenCatalog = Array.isArray(golden?.catalog) ? (golden.catalog as string[]) : []
  const catalogProblems: string[] = []
  if (goldenCatalog.join('|') !== [...catalog].join('|')) {
    catalogProblems.push(`页签目录变了：金样 [${goldenCatalog.join('、')}] / 注册面 [${catalog.join('、')}]`)
  }
  const tabProblems: Array<{ tab: string; expected: string; actual: string }> = []
  for (const title of goldenCatalog) {
    const expected = normalizeText(golden?.tabs?.[title])
    const actual = normalizeText(tabTexts?.[title])
    if (expected !== actual) tabProblems.push({ tab: title, expected, actual })
  }
  return { catalogProblems, tabProblems }
}

/** 金样形状校验（门禁用）：schema/catalog/tabs 齐、每个页签都有非空文本。 */
export function goldenProblems(golden: unknown, catalog: readonly string[]): string[] {
  const problems: string[] = []
  if (golden === null || typeof golden !== 'object' || Array.isArray(golden)) return ['金样不是对象']
  const rec = golden as { schema?: unknown; scene?: unknown; tabs?: Record<string, unknown> }
  if (rec.schema !== 1) problems.push(`schema 应为 1，实际 ${String(rec.schema)}`)
  if (rec.scene !== 'company-shell') problems.push(`scene 应为 company-shell，实际 ${String(rec.scene)}`)
  const tabs = rec.tabs ?? {}
  for (const title of catalog) {
    const text = normalizeText(tabs[title])
    if (text === '') problems.push(`页签「${title}」的金样文本为空`)
  }
  const extra = Object.keys(tabs).filter(title => !catalog.includes(title))
  if (extra.length > 0) problems.push(`金样含注册面没有的页签：${extra.join('、')}`)
  return problems
}

/** 首处差异的可读片段（失败信息用；不打印整段）。 */
export function firstTextDiff(expected: unknown, actual: unknown): { at: number; expected: string; actual: string } {
  const left = String(expected)
  const right = String(actual)
  let i = 0
  while (i < left.length && i < right.length && left.charAt(i) === right.charAt(i)) i += 1
  const from = Math.max(0, i - 30)
  return {
    at: i,
    expected: left.slice(from, i + 60),
    actual: right.slice(from, i + 60),
  }
}
