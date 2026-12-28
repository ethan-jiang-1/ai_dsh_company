/**
 * 2B-1 pure role public interface card (`.dsh-company/kb/<role>/interface.md`).
 * Contains only the active adopted rule count and explicitly opted-in rule titles;
 * never includes unchecked titles, bodies, work notes, verifications, or journals.
 */
import type { CultivationRecord } from '../cultivation/cultivation-record.ts'
import { splitFrontmatter } from '../docs/markdown-shape.ts'
import { isRoleId, type RoleId } from '../shared/role-copy.ts'
import { takeBounded } from '../shared/bounded.ts'

export interface RoleInterfaceCard {
  readonly role: RoleId
  readonly adoptedRules: number
  readonly publicTitles: readonly string[]
  readonly publicTitlesCapped?: number
}

const MAX_PUBLIC_TITLES = 100
const TITLE_ITEM_PREFIX = '- '

function singleLine(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim()
}

/** Derive the public interface card strictly from active adopted records for one role. */
export function deriveRoleInterfaceCardFromRecords(
  role: RoleId,
  records: readonly CultivationRecord[],
): RoleInterfaceCard {
  const active = records.filter(
    record => record.status === 'adopted' && record.targetRole === role && record.revokedAt === undefined,
  )
  const allTitles: string[] = []
  for (const record of active) {
    if (record.publicTitle !== true) continue
    const title = singleLine(record.expectation)
    if (title === '') continue
    allTitles.push(title)
  }
  const bounded = takeBounded(allTitles, MAX_PUBLIC_TITLES)
  return {
    role,
    adoptedRules: active.length,
    publicTitles: bounded.items,
    ...(bounded.truncated ? { publicTitlesCapped: bounded.capped } : {}),
  }
}

/** Render a deterministic ASCII-structured Markdown document for `kb/<role>/interface.md`. */
export function renderRoleInterfaceCard(card: RoleInterfaceCard): string {
  const cleanTitles = card.publicTitles
    .map(singleLine)
    .filter(title => title !== '')
  const bounded = takeBounded(cleanTitles, MAX_PUBLIC_TITLES)
  const titles = bounded.items
  const rawPriorCapped = card.publicTitlesCapped
  const priorCapped = rawPriorCapped !== undefined && Number.isFinite(rawPriorCapped)
    ? Math.max(0, Math.floor(rawPriorCapped))
    : 0
  const totalCapped = priorCapped + bounded.capped
  const lines = [
    '---',
    `role: ${card.role}`,
    `adoptedRules: ${String(Math.max(0, Math.floor(card.adoptedRules)))}`,
    ...(totalCapped > 0 ? [`publicTitlesCapped: ${String(Math.floor(totalCapped))}`] : []),
    '---',
    '',
    `# Role interface card: ${card.role}`,
    '',
    '## Public titles',
    '',
  ]
  if (titles.length === 0) {
    lines.push('(none)')
  } else {
    for (const title of titles) {
      lines.push(`${TITLE_ITEM_PREFIX}${title}`)
    }
  }
  return `${lines.join('\n')}\n`
}

/** Parse a rendered `interface.md` card; returns null on missing or malformed structure. */
export function parseRoleInterfaceCard(raw: string | null | undefined): RoleInterfaceCard | null {
  if (typeof raw !== 'string') return null
  const split = splitFrontmatter(raw)
  if (!split.present) return null
  const fields = new Map<string, string>()
  for (const line of split.block.split(/\r?\n/)) {
    const colon = line.indexOf(':')
    if (colon <= 0) continue
    const key = line.slice(0, colon).trim()
    if (!/^[a-zA-Z]+$/.test(key)) continue
    fields.set(key, line.slice(colon + 1).trim())
  }
  const role = fields.get('role')
  if (!role || !isRoleId(role)) return null
  const countRaw = fields.get('adoptedRules')
  if (!countRaw || !/^\d+$/.test(countRaw)) return null
  const adoptedRules = Number(countRaw)
  if (!Number.isSafeInteger(adoptedRules) || adoptedRules < 0) return null

  const cappedRaw = fields.get('publicTitlesCapped')
  let frontmatterCapped = 0
  if (cappedRaw !== undefined) {
    if (!/^\d+$/.test(cappedRaw)) return null
    const parsedCapped = Number(cappedRaw)
    if (!Number.isSafeInteger(parsedCapped) || parsedCapped < 0) return null
    frontmatterCapped = parsedCapped
  }

  const body = split.body
  const allTitles: string[] = []
  let inTitles = false
  for (const rawLine of body.split(/\r?\n/)) {
    const trimmed = rawLine.trim()
    if (trimmed === '## Public titles') {
      inTitles = true
      continue
    }
    if (trimmed.startsWith('## ')) {
      inTitles = false
      continue
    }
    if (!inTitles) continue
    if (trimmed.startsWith(TITLE_ITEM_PREFIX)) {
      const title = singleLine(trimmed.slice(TITLE_ITEM_PREFIX.length))
      if (title !== '') allTitles.push(title)
    }
  }
  const bounded = takeBounded(allTitles, MAX_PUBLIC_TITLES)
  const totalCapped = Math.max(frontmatterCapped, bounded.capped)
  return {
    role,
    adoptedRules,
    publicTitles: bounded.items,
    ...(totalCapped > 0 ? { publicTitlesCapped: totalCapped } : {}),
  }
}
