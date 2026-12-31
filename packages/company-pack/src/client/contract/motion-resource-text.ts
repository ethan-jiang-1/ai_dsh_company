/** 动议卷宗纯文本 helper（W5 从 client/ux/company-resources.tsx 抽出；行为不变）。 */
import { emptyBounded, takeBounded, type Bounded } from '../../lib/shared/bounded.ts'
import { RUN_BUNDLE_DIR_RE } from '../../lib/shared/run-bundle-paths.ts'
import type { RoleId } from '../../lib/shared/role-copy.ts'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { CompanyKey } from '../locales.ts'
import type { WorkspaceTextRead } from './cultivation-data.ts'

export interface CompanyMotionDraftEntry {
  readonly name: string
  readonly path: string
}

/** 动议卷宗的三件读回调（CompanyHqInjected 与 HqArchiveReaderProps 共用）。 */
export interface MotionDraftReaderProps {
  readonly listMotionDrafts?: ((
    sessionId: SessionId,
    dirPath: string,
    signal: AbortSignal,
  ) => Promise<readonly CompanyMotionDraftEntry[]>) | undefined
  readonly readMotionPreview?: ((sessionId: SessionId, path: string, signal: AbortSignal) => Promise<string | null>) | undefined
  readonly readMotionFinalFull?: ((sessionId: SessionId, path: string, signal: AbortSignal) => Promise<WorkspaceTextRead>) | undefined
}

/** 将目录字段规范化为单段目录名（剥离 `.dsh-company/deliverables(-archive)/` 前缀与尾部斜杠）。 */
export function normalizeMotionDir(rawDir: string | undefined, fallbackSlug: string): string {
  if (rawDir === undefined) return fallbackSlug
  const trimmed = rawDir.trim().replace(/^\/+|\/+$/g, '')
  if (trimmed === '') return fallbackSlug
  const segments = trimmed.split('/').filter(Boolean)
  const leaf = segments.at(-1)
  return leaf !== undefined && leaf !== '' ? leaf : fallbackSlug
}

const MOTION_DATE_PREFIX = /^(\d{4}-\d{2}-\d{2})-(.+)$/

/** 动议 slug 的日期前缀（`2026-11-05-foo` → `2026-11-05`）；无前缀 = null。 */
export function motionSlugDate(slug: string): string | null {
  return MOTION_DATE_PREFIX.exec(slug)?.[1] ?? null
}

/** 去掉 `<YYYY-MM-DD>-` 前缀后的目录基名。 */
export function motionSlugBase(slug: string): string {
  return MOTION_DATE_PREFIX.exec(slug)?.[2] ?? slug
}

/** 目录名/slug 双向归一匹配：`2026-11-05-foo` ↔ `foo`（BUG-546）。 */
export function motionSlugMatches(candidate: string, requested: string): boolean {
  return candidate === requested || motionSlugBase(candidate) === motionSlugBase(requested)
}

export interface MotionDraftCitation {
  readonly id: string
  readonly draftName: string
  readonly draftPath: string
  readonly section?: string
  readonly label: string
}

const MAX_DRAFT_CITATIONS = 8

/** 从终稿预览提取指向本案高管草稿的溯源引用（如 `drafts/cfo.md#毛利测算` 或 `mrd.md`）。 */
export function extractDraftCitations(
  markdown: string | null | undefined,
  drafts: readonly CompanyMotionDraftEntry[],
): Bounded<MotionDraftCitation> {
  if (typeof markdown !== 'string' || markdown.trim() === '' || drafts.length === 0) return emptyBounded()
  const found: MotionDraftCitation[] = []
  const seen = new Set<string>()
  // BUG-1222：全角「！」「？」也是 section 的终止符；缺了会把后文一并吞成 section。
  const CJK_STOP_CHARS = new Set([0x3001, 0x3002, 0x300b, 0x300d, 0xff01, 0xff09, 0xff0c, 0xff1a, 0xff1b, 0xff1f])
  const clipAtCjkStop = (raw: string): string => {
    let end = 0
    while (end < raw.length && !CJK_STOP_CHARS.has(raw.charCodeAt(end))) {
      end += 1
    }
    return raw.slice(0, end).trim()
  }
  const cleanSection = (raw: string): string => {
    const trimmed = clipAtCjkStop(raw).replace(/[*_.:!?]+$/, '').trim()
    if (trimmed === '') return ''
    try {
      return decodeURIComponent(trimmed)
    } catch {
      return trimmed
    }
  }
  for (const draft of drafts) {
    const escaped = draft.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const re = new RegExp(`(?:drafts\\/)?${escaped}(?!\\.[A-Za-z0-9]|[A-Za-z0-9_-])(?:(?:#|\u00a7)([^\\s)\\]>,;\`"']+))?`, 'gi')
    let match: RegExpExecArray | null
    while ((match = re.exec(markdown)) !== null) {
      if (match.index > 0 && /[A-Za-z0-9_-]/.test(markdown[match.index - 1] ?? '')) continue
      const rawSection = match[1]?.trim()
      const section = typeof rawSection === 'string' ? cleanSection(rawSection) : undefined
      const key = `${draft.name}:${section ?? ''}`
      if (seen.has(key)) continue
      seen.add(key)
      const hasSection = typeof section === 'string' && section !== ''
      found.push({
        id: key,
        draftName: draft.name,
        draftPath: draft.path,
        ...(hasSection ? { section } : {}),
        label: hasSection ? `${draft.name} \u00a7 ${section}` : draft.name,
      })
    }
  }
  return takeBounded(found, MAX_DRAFT_CITATIONS)
}

/** 在高管草稿 Markdown 中按引用节名定位最相关的核对摘录（找不到时回退首段实质正文）。 */
export function findCitedExcerpt(draftMarkdown: string | null | undefined, sectionHint?: string): string | null {
  if (typeof draftMarkdown !== 'string' || draftMarkdown.trim() === '') return null
  const lines = draftMarkdown.split('\n')
  if (sectionHint !== undefined && sectionHint.trim() !== '') {
    const needle = sectionHint.trim().toLowerCase()
    const matchIdx = lines.findIndex(line => line.toLowerCase().includes(needle))
    if (matchIdx >= 0) {
      return lines.slice(matchIdx, Math.min(lines.length, matchIdx + 5)).join('\n').trim()
    }
  }
  const firstMeaningful = lines.filter(line => line.trim() !== '' && !line.trim().startsWith('---')).slice(0, 4).join('\n').trim()
  return firstMeaningful === '' ? null : firstMeaningful
}

/** 生成去除内部路径、编号与技术前缀的纯业务摘要（便于董事长一键复制外发团队）。 */
export function formatBusinessBrief(
  data: { readonly slug: string; readonly summary: string; readonly finalPreview: string | null },
): string {
  const cleanTitle = motionSlugBase(data.slug).replace(/[-_]+/g, ' ').trim() || data.slug
  const ZH_OPEN_PAREN = String.fromCharCode(0xff08)
  const ZH_CLOSE_PAREN = String.fromCharCode(0xff09)
  const FULLWIDTH_PIPE = String.fromCharCode(0xff5c)
  const assignLineRe = new RegExp(`^(?:[-*]\\s+)?ASSIGN\\s*[${FULLWIDTH_PIPE}|]`, 'i')
  const emptyZhParensRe = new RegExp(`${ZH_OPEN_PAREN}\\s*${ZH_CLOSE_PAREN}`, 'g')
  const stripFences = (raw: string): string => raw.replace(/```[\s\S]*?```/g, '')
  // BUG-1221：路径 token 在 .md 或明确边界处就停，不吞紧随其后的 CJK 正文（带 #锚 也一样）。
  // BUG-1224：drafts / deliverables 相对引用（含 CJK 文件名、**粗体**包围、无空格紧贴中文）与 .md#锚 也要清。
  const pathStop = '\\s`\'"()\\[\\]{}*<>|\\uFF08\\uFF09\\u300C\\u300D\\u3010\\u3011\\u3001\\u3002\\uFF0C\\uFF1B\\uFF1A\\uFF01\\uFF1F,;:!?'
  // 锚点的文字部分不吞（'#毛利底线后按此执行' 无法在词内判边界）；只连 '#' 一起剥掉路径，后文原样留下。
  const anchorTail = '#?'
  const bundlePathRe = new RegExp(`${RUN_BUNDLE_DIR_RE}/[^${pathStop}]+?\\.md${anchorTail}`, 'g')
  const relativeRefRe = new RegExp(
    `(?<![A-Za-z0-9_./-])(?:\\.\\/)?(?:drafts|deliverables(?:-archive)?)/[^${pathStop}]+?\\.md${anchorTail}`,
    'g',
  )
  const bareRefRe = new RegExp(`(?<![A-Za-z0-9_./-])[A-Za-z0-9_.-]+\\.md${anchorTail}`, 'g')
  const sanitize = (raw: string): string => stripFences(raw)
    .replace(bundlePathRe, '')
    .replace(relativeRefRe, '')
    .replace(bareRefRe, '')
    .replace(/\b(?:REQ|MR|PR|SR|DR|TC)-\d+\b/g, '')
    .replace(/`\s*`/g, '')
    .replace(/\(\s*\)/g, '')
    .replace(emptyZhParensRe, '')
    .replace(/\s{2,}/g, ' ')
    .trim()

  const parts: string[] = [cleanTitle]
  const cleanSummary = sanitize(data.summary)
  if (cleanSummary !== '') parts.push(cleanSummary)
  if (data.finalPreview !== null && data.finalPreview.trim() !== '') {
    const excerptLines = stripFences(data.finalPreview)
      .split('\n')
      .filter(line => !assignLineRe.test(line.trim()))
      .map(line => sanitize(line.replace(/^#+\s*/, '')))
      .filter(line => line !== '' && line !== cleanSummary && line !== cleanTitle)
      .slice(0, 6)
    if (excerptLines.length > 0) parts.push(excerptLines.join('\n'))
  }
  return parts.join('\n\n')
}


export type MotionCheckKind = 'req' | 'prd' | 'delivery'

export interface MotionCheckOutcome {
  readonly ok: boolean
  readonly text: string
}

/** 资源页签的结构化部分降级告警令牌（渲染期按当前语言翻译，避免热切语言后滞留旧语）。 */
export interface ResourceWarningToken {
  readonly key: CompanyKey
  readonly params?: Readonly<Record<string, string | number>> | undefined
}

export interface CompanyRoleRecentMotion {
  readonly slug: string
  readonly date: string
  readonly summary: string
}

export interface CompanyRoleResourceData {
  readonly roleId: RoleId
  /** 本资源实际读台账所用的会话；档案页据此打开同盘动议（BUG-547）。 */
  readonly sessionId?: SessionId | undefined
  readonly recentMotions: readonly CompanyRoleRecentMotion[]
  readonly partialWarning?: string | null | undefined
  readonly partialWarnings?: readonly ResourceWarningToken[] | undefined
}

export interface CompanyMotionResourceData {
  readonly sessionId: SessionId
  readonly slug: string
  readonly dir?: string | undefined
  readonly kickoff: string
  readonly type: string
  readonly result: string
  readonly summary: string
  readonly finalPath: string | null
  readonly finalPreview: string | null
  /** BUG-1204：完整 final 全文（附卷溯源引用从全文抽，不受 240 行预览窗截断）。 */
  readonly finalFull?: string | null | undefined
  readonly drafts: readonly CompanyMotionDraftEntry[]
  readonly presented: boolean | null
  readonly ledgered: boolean
  readonly archived?: boolean | undefined
  readonly participants: string
  readonly wallClock: string
  readonly partialWarning?: string | null | undefined
  readonly partialWarnings?: readonly ResourceWarningToken[] | undefined
}
