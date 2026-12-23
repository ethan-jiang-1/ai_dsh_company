/**
 * V6.5 Slice 3：缺外部材料（`pending-sources`）结构化识别纯函数（零影子协议，直读仓内真实约定）。
 *
 * 识别来源（与 `content/generic/work-handoff.md`、`collaboration.md` 及 `deliverables-audit` 同一口径）：
 * 1. `drafts/ceo.md` / `final.md` 里的派活行：`ASSIGN｜T#｜<role>｜<title>｜...｜status: pending-sources[｜assumption: ...]`；
 * 2. 团队看板任务（`agentTeam` tasks）中 `status`/`subject`/`description` 标注 `pending-sources` 的阻塞项；
 * 3. 动议终稿/摘要明确标注 `result: 'pending-sources'` 或正文中带有缺料提示段。
 */
import { scanDocumentDetailed } from '../docs/markdown-shape.ts'

export interface PendingSourceItem {
  readonly id: string
  readonly role?: string
  readonly title: string
  readonly assumption?: string
}

export interface PendingSourceTaskLike {
  readonly id?: string
  readonly subject?: string
  readonly description?: string
  readonly owner?: string
  readonly status?: string
}

const FULLWIDTH_PIPE = String.fromCharCode(0xff5c)
const FULLWIDTH_COLON = String.fromCharCode(0xff1a)
const PIPE_CLASS = `[${FULLWIDTH_PIPE}|]`
const COLON_CLASS = `[:${FULLWIDTH_COLON}]`

const ASSIGN_LINE_RE = new RegExp(`^ASSIGN\\s*${PIPE_CLASS}([^${FULLWIDTH_PIPE}|]+)${PIPE_CLASS}([^${FULLWIDTH_PIPE}|]+)${PIPE_CLASS}([^${FULLWIDTH_PIPE}|]+)(.*)$`, 'i')
const PENDING_STATUS_RE = new RegExp(`(?:^|${PIPE_CLASS}\\s*)status\\s*${COLON_CLASS}\\s*pending-sources\\s*(?:$|${PIPE_CLASS})`, 'i')
const ASSUMPTION_RE = new RegExp(`(?:^|${PIPE_CLASS}\\s*)assumption\\s*${COLON_CLASS}\\s*([^${FULLWIDTH_PIPE}|]+)`, 'i')
const EXPLICIT_LINE_PENDING_RE = new RegExp(`(?:^|\\n)\\s*(?:result|status)\\s*${COLON_CLASS}\\s*pending-sources\\b`, 'i')
const PENDING_TOKEN_RE = /\bpending-sources\b/i
const CLOSED_TASK_STATUSES = new Set(['completed', 'done', 'cancelled', 'canceled'])
const MAX_PENDING_SOURCES = 6

function isReadableMarkdownLine(index: number, entry: { readonly structural: boolean }, frontmatterEndOffset: number | undefined): boolean {
  // BUG-1067：与 deliverables-catalog / requirements-check 对齐，保留 YAML frontmatter 行，同时剔除围栏/注释行。
  const isFrontmatter = frontmatterEndOffset !== undefined && index > 0 && index < frontmatterEndOffset
  return entry.structural || isFrontmatter
}

function stripFencedCodeBlocks(text: string): string {
  const scan = scanDocumentDetailed(text)
  return scan.lines
    .filter((line, index) => isReadableMarkdownLine(index, line, scan.frontmatterEndOffset))
    .map(line => line.text)
    .join('\n')
}

/** 从 Markdown 文本（`drafts/ceo.md` 或 `final.md`）提取所有 `status: pending-sources` 阻塞任务（跳过代码块，保留 frontmatter）。 */
export function parsePendingSourcesFromMarkdown(text: string | null | undefined): readonly PendingSourceItem[] {
  if (typeof text !== 'string' || text.trim() === '') return []
  const items: PendingSourceItem[] = []
  const seen = new Set<string>()
  const scan = scanDocumentDetailed(text)
  for (const [index, entry] of scan.lines.entries()) {
    if (items.length >= MAX_PENDING_SOURCES) break
    if (!isReadableMarkdownLine(index, entry, scan.frontmatterEndOffset)) continue
    const trimmed = entry.text.trim()
    const stripped = trimmed
      .replace(/^(?:[-*]|\d+[.)])\s+/, '')
      .replace(/^`+|`+$/g, '')
      .trim()
    const match = ASSIGN_LINE_RE.exec(stripped)
    if (match === null) continue
    const tail = match[4] ?? ''
    if (!PENDING_STATUS_RE.test(tail)) continue
    const id = (match[1] ?? '').trim()
    const role = (match[2] ?? '').trim()
    const title = (match[3] ?? '').trim()
    if (title === '') continue
    const key = `${id}:${title}`
    if (seen.has(key)) continue
    seen.add(key)
    const assumptionMatch = ASSUMPTION_RE.exec(tail)
    const assumption = assumptionMatch?.[1]?.trim()
    items.push({
      id: id === '' ? `ps-${String(items.length + 1)}` : id,
      ...(role === '' ? {} : { role }),
      title,
      ...(typeof assumption === 'string' && assumption !== '' ? { assumption } : {}),
    })
  }
  return items
}

/** 聚合任务板与动议文本中的 `pending-sources` 缺料阻塞项（去重、跳过已完结任务、拒绝散文误报且有界）。 */
export function collectPendingSources(input: {
  readonly result?: string | null | undefined
  readonly summary?: string | null | undefined
  readonly markdown?: string | null | undefined
  readonly tasks?: readonly PendingSourceTaskLike[] | undefined
}): readonly PendingSourceItem[] {
  const items: PendingSourceItem[] = [...parsePendingSourcesFromMarkdown(input.markdown)]
  const seen = new Set<string>(items.map(item => `${item.id}:${item.title}`))

  for (const task of input.tasks ?? []) {
    if (items.length >= MAX_PENDING_SOURCES) break
    const normalizedStatus = typeof task.status === 'string' ? task.status.trim().toLowerCase() : ''
    if (CLOSED_TASK_STATUSES.has(normalizedStatus)) continue
    const hay = `${task.status ?? ''} ${task.subject ?? ''} ${task.description ?? ''}`
    if (!PENDING_TOKEN_RE.test(hay)) continue
    const id = typeof task.id === 'string' && task.id.trim() !== '' ? task.id.trim() : `task-${String(items.length + 1)}`
    const title = (task.subject ?? task.description ?? '').trim()
    if (title === '') continue
    const key = `${id}:${title}`
    if (seen.has(key)) continue
    seen.add(key)
    const role = typeof task.owner === 'string' && task.owner.trim() !== '' ? task.owner.trim() : undefined
    items.push({
      id,
      ...(role === undefined ? {} : { role }),
      title,
    })
  }

  if (items.length === 0) {
    const resultHit = typeof input.result === 'string' && PENDING_TOKEN_RE.test(input.result)
    const summaryText = typeof input.summary === 'string' ? input.summary.trim() : ''
    const summaryHit = PENDING_TOKEN_RE.test(summaryText)
    const mdExplicitHit = typeof input.markdown === 'string' && EXPLICIT_LINE_PENDING_RE.test(stripFencedCodeBlocks(input.markdown))
    if (resultHit || summaryHit || mdExplicitHit) {
      items.push({
        id: 'pending-sources',
        title: summaryText !== '' ? summaryText : 'pending-sources',
      })
    }
  }

  return items
}
