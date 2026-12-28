import { readFileSync } from 'node:fs'
import { join } from 'node:path'

/** 读页签标题字典文本：locales.ts 出口 + locales.zh.ts / locales.en.ts（W5 拆字典后）。 */
export function readCompanyTabCopy(repositoryRoot: string): string {
  return ['locales.ts', 'locales.zh.ts', 'locales.en.ts']
    .map(name => readFileSync(join(repositoryRoot, 'packages/company-pack/src/client', name), 'utf8'))
    .join('\n')
}

// 从 client 页签注册面（company-tab-registration.ts）解析页签目录。
//
// 为什么：cdp-probe 原先手写 8 个页签，2026-10-19 新增「成品」后仍是 8/8 绿——
// 清单是手维护的，必漂。这里让探针从注册源读同一份 catalog；解析失败就 fail-loud，
// 不静默退化成「少一个也算全」。

// 2026-10-23（架构评审候选 3）：页签身份收进 tab-icons 的 FACES 表后，注册行只带 face 键；
// 标题不再出现在注册源里 ⇒ 解析器必须同时读身份源，缺一即空（fail-loud，不静默少一个）。
const TAB_ROW = /id:\s*'(dsh-company-pack\/[^']+)',\s*kind:\s*'[^']+',\s*face:\s*'([^']+)'/g
const FACE_ROW = /^\s{2}(\w+): \{ tone: '[^']+', glyph: \w+ \}/gm
const TAB_LABEL = /'tabs\.([a-z-]+)\.label':\s*'([^']+)'/g
const EN_BLOCK = /export const en\b[^=]*=\s*\{/

export interface CompanyTabCatalogEntry {
  id: string
  title: string
  enTitle: string
}

/** 一段字典文本里的 `tabs.<face>.label`（同名后者覆盖前者；zh/en 各切一段用）。 */
function labelsOf(text: string): Map<string, string> {
  const labels = new Map<string, string>()
  for (const match of text.matchAll(TAB_LABEL)) {
    labels.set(String(match[1]), String(match[2]))
  }
  return labels
}

/**
 * 解析页签注册目录（注册源 + 身份源 + 同一份字典）。
 *
 * 为什么 zh/en 都从 locale 字典（readCompanyTabCopy）派生：cdp-probe 曾手维护 `EN_TAB_TITLES`，新增「策略」时漏映射，
 * `--lang en` 假红且第 10 页签无覆盖（2026-11-12）。现在缺任一语言的 label 就整体返回空——
 * 探针/门禁 fail-loud，而不是静默落回中文。
 * @returns 按注册源顺序；face 不在身份源 / 缺任一语言 label ⇒ []。
 */
export function parseCompanyTabCatalog(
  source: string,
  identitySource: string,
  copySource: string,
): CompanyTabCatalogEntry[] {
  if (typeof identitySource !== 'string' || typeof copySource !== 'string') return []
  const faces = new Set([...identitySource.matchAll(FACE_ROW)].map(match => String(match[1])))
  // zh 对象在 en 之前；按 `export const en` 切块，避免同 key 串台。
  const enAt = EN_BLOCK.exec(copySource)
  const zhLabels = labelsOf(enAt === null ? copySource : copySource.slice(0, enAt.index))
  const enLabels = enAt === null ? new Map<string, string>() : labelsOf(copySource.slice(enAt.index))
  const rows: CompanyTabCatalogEntry[] = []
  for (const match of source.matchAll(TAB_ROW)) {
    const id = String(match[1])
    const face = String(match[2])
    const title = zhLabels.get(face)
    const enTitle = enLabels.get(face)
    if (!faces.has(face) || title === undefined || enTitle === undefined) return []
    rows.push({ id, title, enTitle })
  }
  return rows
}
