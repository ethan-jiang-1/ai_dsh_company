import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, posix } from 'node:path'
import type { MdastNode } from '../core/markdown-links.ts'
import { parseGfmAst } from '../core/repo-markdown.ts'
import { asRecord, errorMessage } from '../core/window-contract.ts'

export const LEDGER_REL_PATH = '_backlog/_archive/ledger.json'
export const ESCAPE_STATS_REL_PATH = '_backlog/_archive/escape-stats.json'
export const BUG_COVERAGE_RATCHET_SINCE = '2026-11-15'
export const ESCAPE_STATS_WINDOW_DAYS = 90
export const EPOCH_ID_RE = /^epoch-\d{3,}$/
export const SHA40_RE = /^[0-9a-f]{40}$/
export const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
export const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/

function isRealCalendarDate(value: string): boolean {
  if (!DATE_RE.test(value)) return false
  const parts = value.split('-')
  const year = Number(parts[0])
  const month = Number(parts[1])
  const day = Number(parts[2])
  const dt = new Date(Date.UTC(year, month - 1, day))
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day
}

const TOP_KEYS = new Set(['version', 'updatedAt', 'watermark', 'epochs'])
const WATERMARK_KEYS = new Set(['maxPrunedBugId', 'maxPrunedIssueDate'])
const EPOCH_KEYS = new Set([
  'id',
  'gcAt',
  'parentSha',
  'settledIssues',
  'bugIntervals',
  'nonFixedBugIds',
  'postRatchetBugIntervals',
  'research',
  'prunedCount',
  'prunedBytes',
])
const ESCAPE_STATS_FILE_KEYS = new Set(['version', 'updatedAt', 'windowDays', 'asOf', 'olderFixedCount', 'undatedFixed', 'daily'])
const DAILY_BUCKET_KEYS = new Set(['date', 'fixedCount', 'classCounts', 'moduleCounts', 'bugIntervals', 'priorBugRefsByBug'])
const UNDATED_BUCKET_KEYS = new Set(['fixedCount', 'classCounts', 'moduleCounts', 'bugIntervals', 'priorBugRefsByBug'])

export type BugInterval = readonly [number, number]

export interface BacklogArchiveEpoch {
  id: string
  gcAt: string
  parentSha: string
  settledIssues: string[]
  bugIntervals: BugInterval[]
  nonFixedBugIds: number[]
  postRatchetBugIntervals: BugInterval[]
  research: string[]
  prunedCount: number
  prunedBytes: number
}

export interface EscapeStatsBucketBase {
  fixedCount: number
  classCounts: Record<string, number>
  moduleCounts: Record<string, number>
  bugIntervals?: BugInterval[]
  priorBugRefsByBug?: Record<string, readonly string[]>
}

export interface EscapeStatsDailyBucket extends EscapeStatsBucketBase {
  date: string
}

export interface EscapeStatsColdSummary {
  windowDays: number
  asOf: string
  olderFixedCount: number
  undatedFixed?: EscapeStatsBucketBase
  daily: EscapeStatsDailyBucket[]
}

export interface BacklogArchiveLedger {
  version: 1
  updatedAt: string
  watermark: {
    maxPrunedBugId: number
    maxPrunedIssueDate: string
  }
  epochs: BacklogArchiveEpoch[]
}

export interface BacklogEscapeStatsFile extends EscapeStatsColdSummary {
  version: 1
  updatedAt: string
}

export interface DerivedPrunedIndex {
  bugIntervals: BugInterval[]
  nonFixedBugIds: Set<number>
  postRatchetBugIntervals: BugInterval[]
  settledIssues: Set<string>
  researchSlugs: Set<string>
}

export interface PrunedFixedBugStatInput {
  bugNumber: number
  date: string | null
  classId: number
  modules: readonly string[]
  priorBugRefs?: readonly string[]
}

export interface ColdEscapeBugRecord {
  bugId: string
  file: string
  pool: 'fixed'
  date: string | null
  classId: number
  classLabel: string
  modules: string[]
  fromLedger: true
  priorBugRefs?: readonly string[]
}

export function formatBugId(id: number): string {
  return `BUG-${String(id).padStart(3, '0')}`
}

/** Parse numeric ID from `BUG-832`, `BUG-0832`, `BUG-1000`, or bare 3+ digit string. */
export function parseBugNumber(value: string): number | undefined {
  const match = /^(?:BUG-)?(\d{3,})$/i.exec(value)
  if (match?.[1] === undefined) return undefined
  const num = Number(match[1])
  return Number.isSafeInteger(num) && num > 0 ? num : undefined
}

/** Numeric ascending comparator for BUG IDs (`BUG-999` < `BUG-1000`), falling back to lexicographic. */
export function compareBugIds(a: string, b: string): number {
  const na = parseBugNumber(a)
  const nb = parseBugNumber(b)
  if (na !== undefined && nb !== undefined) return na - nb || a.localeCompare(b)
  return a.localeCompare(b)
}

/** True when a card filename matches `bugNumber` regardless of 3-digit vs 4+-digit zero padding. */
export function bugFileMatchesNumber(fileName: string, bugNumber: number): boolean {
  const match = /^BUG-(\d{3,})-.*\.md$/.exec(fileName)
  return match?.[1] !== undefined && Number(match[1]) === bugNumber
}

export function normalizeBugIntervals(raw: readonly BugInterval[]): BugInterval[] {
  const valid = raw.filter(([a, b]) => Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b >= 1)
  if (valid.length === 0) return []
  const sorted = valid
    .map(([a, b]): BugInterval => (a <= b ? [a, b] : [b, a]))
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const merged: [number, number][] = []
  for (const [lo, hi] of sorted) {
    const prev = merged[merged.length - 1]
    if (prev !== undefined && lo <= prev[1] + 1) {
      if (hi > prev[1]) prev[1] = hi
    } else {
      merged.push([lo, hi])
    }
  }
  return merged
}

export function mergeBugIntervals(...lists: readonly (readonly BugInterval[])[]): BugInterval[] {
  const combined: BugInterval[] = []
  for (const list of lists) combined.push(...list)
  return normalizeBugIntervals(combined)
}

export function idsToBugIntervals(ids: readonly number[]): BugInterval[] {
  const unique = [...new Set(ids.filter(id => Number.isInteger(id) && id >= 1))].sort((a, b) => a - b)
  return normalizeBugIntervals(unique.map((id): BugInterval => [id, id]))
}

export function bugIntervalsContain(intervals: readonly BugInterval[], id: number): boolean {
  let lo = 0
  let hi = intervals.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const pair = intervals[mid]
    if (pair === undefined) break
    if (id < pair[0]) hi = mid - 1
    else if (id > pair[1]) lo = mid + 1
    else return true
  }
  return false
}

export function expandBugIntervals(intervals: readonly BugInterval[]): number[] {
  const out: number[] = []
  for (const [lo, hi] of intervals) {
    for (let id = lo; id <= hi; id += 1) out.push(id)
  }
  return out
}

export function countBugIntervals(intervals: readonly BugInterval[]): number {
  let total = 0
  for (const [lo, hi] of intervals) total += hi - lo + 1
  return total
}

export function maxBugIdInIntervals(intervals: readonly BugInterval[]): number {
  let maxId = 0
  for (const [, hi] of intervals) {
    if (hi > maxId) maxId = hi
  }
  return maxId
}

function bugIntervalsSubsetOf(inner: readonly BugInterval[], outer: readonly BugInterval[]): boolean {
  let oi = 0
  for (const [lo, hi] of inner) {
    while (oi < outer.length) {
      const candidate = outer[oi]
      if (candidate !== undefined && candidate[1] < lo) oi += 1
      else break
    }
    const container = outer[oi]
    if (container === undefined || container[0] > lo || container[1] < hi) return false
  }
  return true
}

function bugIntervalsOverlap(a: readonly BugInterval[], b: readonly BugInterval[]): boolean {
  let ai = 0
  let bi = 0
  while (ai < a.length && bi < b.length) {
    const left = a[ai]
    const right = b[bi]
    if (left === undefined || right === undefined) break
    if (left[1] < right[0]) ai += 1
    else if (right[1] < left[0]) bi += 1
    else return true
  }
  return false
}

export function issueStemDate(stem: string): string | null {
  const longMatch = /^(\d{4})-(\d{2})-(\d{2})-/.exec(stem)
  if (longMatch?.[1] !== undefined && longMatch[2] !== undefined && longMatch[3] !== undefined) {
    const candidate = `${longMatch[1]}-${longMatch[2]}-${longMatch[3]}`
    return isRealCalendarDate(candidate) ? candidate : null
  }
  const shortMatch = /^(\d{2})(\d{2})(\d{2})-/.exec(stem)
  if (shortMatch?.[1] !== undefined && shortMatch[2] !== undefined && shortMatch[3] !== undefined) {
    const candidate = `20${shortMatch[1]}-${shortMatch[2]}-${shortMatch[3]}`
    return isRealCalendarDate(candidate) ? candidate : null
  }
  return null
}

export function maxSettledIssueDate(stems: readonly string[]): string {
  let latest = ''
  for (const stem of stems) {
    const date = issueStemDate(stem)
    if (date !== null && date > latest) latest = date
  }
  return latest
}

function checkUnknownKeys(
  record: Record<string, unknown>,
  allowed: ReadonlySet<string>,
  scope: string,
  problems: string[],
): void {
  for (const key of Object.keys(record)) {
    if (!allowed.has(key)) problems.push(`${scope}: 存在未定义字段 ${key}`)
  }
}

function parseIntNonNeg(value: unknown, scope: string, problems: string[]): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    problems.push(`${scope}: 必须为非负整数`)
    return 0
  }
  return value
}

function parseIsoTimestamp(value: unknown, scope: string, problems: string[]): string {
  if (typeof value !== 'string' || !ISO_TIMESTAMP_RE.test(value) || Number.isNaN(Date.parse(value))) {
    problems.push(`${scope}: 必须为有效 ISO 日期时间字符串`)
    return ''
  }
  return value
}

function parseDateOnly(value: unknown, scope: string, problems: string[]): string {
  if (typeof value !== 'string' || !isRealCalendarDate(value)) {
    problems.push(`${scope}: 必须为 YYYY-MM-DD 日期`)
    return ''
  }
  return value
}

function parseCanonicalIntervals(
  raw: unknown,
  scope: string,
  problems: string[],
): BugInterval[] {
  if (!Array.isArray(raw)) {
    problems.push(`${scope}: 必须为区间数组`)
    return []
  }
  const rawItems: readonly unknown[] = raw
  const out: BugInterval[] = []
  let prevHi = 0
  for (let i = 0; i < rawItems.length; i += 1) {
    const item = rawItems[i]
    if (!Array.isArray(item) || item.length !== 2) {
      problems.push(`${scope}[${String(i)}]: 必须为 [lo, hi] 二元数组`)
      continue
    }
    const tuple: readonly unknown[] = item
    const lo = tuple[0]
    const hi = tuple[1]
    if (typeof lo !== 'number' || typeof hi !== 'number' || !Number.isInteger(lo) || !Number.isInteger(hi) || lo < 1 || hi < lo) {
      problems.push(`${scope}[${String(i)}]: 区间边界必须为正整数且 lo <= hi`)
      continue
    }
    if (out.length > 0 && lo <= prevHi + 1) {
      problems.push(`${scope}[${String(i)}]: 区间必须严格递增且互不相邻/重叠`)
      continue
    }
    out.push([lo, hi])
    prevHi = hi
  }
  return out
}

function parseStringArray(
  raw: unknown,
  scope: string,
  problems: string[],
  validate?: (item: string, idx: number) => string | null,
): string[] {
  if (!Array.isArray(raw)) {
    problems.push(`${scope}: 必须为字符串数组`)
    return []
  }
  const rawItems: readonly unknown[] = raw
  const out: string[] = []
  for (let i = 0; i < rawItems.length; i += 1) {
    const item = rawItems[i]
    if (typeof item !== 'string' || item === '') {
      problems.push(`${scope}[${String(i)}]: 必须为非空字符串`)
      continue
    }
    if (validate !== undefined) {
      const err = validate(item, i)
      if (err !== null) {
        problems.push(err)
        continue
      }
    }
    out.push(item)
  }
  return out
}

function parseNonFixedBugIds(
  raw: unknown,
  intervals: readonly BugInterval[],
  scope: string,
  problems: string[],
): number[] {
  if (!Array.isArray(raw)) {
    problems.push(`${scope}: 必须为整数数组`)
    return []
  }
  const rawItems: readonly unknown[] = raw
  const out: number[] = []
  let prev = 0
  for (let i = 0; i < rawItems.length; i += 1) {
    const val = rawItems[i]
    if (typeof val !== 'number' || !Number.isInteger(val) || val < 1) {
      problems.push(`${scope}[${String(i)}]: 必须为正整数`)
      continue
    }
    if (val <= prev) {
      problems.push(`${scope}[${String(i)}]: 必须严格升序且无重复`)
      continue
    }
    if (!bugIntervalsContain(intervals, val)) {
      problems.push(`${scope}[${String(i)}]: ${String(val)} 未落入本 epoch 的 bugIntervals`)
      continue
    }
    out.push(val)
    prev = val
  }
  return out
}

function parseCountMap(
  raw: unknown,
  scope: string,
  problems: string[],
  validateKey?: (key: string) => string | null,
): Record<string, number> {
  const rec = asRecord(raw)
  if (rec === null) {
    problems.push(`${scope}: 必须为计数映射对象`)
    return {}
  }
  const out: Record<string, number> = {}
  for (const [key, val] of Object.entries(rec)) {
    if (key === '') {
      problems.push(`${scope}: 键名不能为空`)
      continue
    }
    if (validateKey !== undefined) {
      const err = validateKey(key)
      if (err !== null) {
        problems.push(`${scope}.${key}: ${err}`)
        continue
      }
    }
    out[key] = parseIntNonNeg(val, `${scope}.${key}`, problems)
  }
  return out
}

function parseStatsBucket(
  rec: Record<string, unknown>,
  scope: string,
  problems: string[],
): EscapeStatsBucketBase {
  const fixedCount = parseIntNonNeg(rec.fixedCount, `${scope}.fixedCount`, problems)
  const classCounts = parseCountMap(rec.classCounts, `${scope}.classCounts`, problems, (key) => {
    const id = Number(key)
    return Number.isInteger(id) && id >= 1 && id <= 13 ? null : '必须为 1..13 失败类编号'
  })
  const classSum = Object.values(classCounts).reduce((acc, n) => acc + n, 0)
  if (classSum !== fixedCount) {
    problems.push(`${scope}: classCounts 总和 (${String(classSum)}) 与 fixedCount (${String(fixedCount)}) 不一致`)
  }
  const moduleCounts = parseCountMap(rec.moduleCounts, `${scope}.moduleCounts`, problems)
  for (const [mod, count] of Object.entries(moduleCounts)) {
    if (count > fixedCount) {
      problems.push(`${scope}.moduleCounts.${mod}: 计数 (${String(count)}) 不能超过 fixedCount (${String(fixedCount)})`)
    }
  }
  const bucket: EscapeStatsBucketBase = { fixedCount, classCounts, moduleCounts }
  if (rec.priorBugRefsByBug !== undefined) {
    const raw = asRecord(rec.priorBugRefsByBug)
    if (raw === null) problems.push(`${scope}.priorBugRefsByBug: 必须为对象`)
    else {
      const out: Record<string, string[]> = {}
      for (const [key, val] of Object.entries(raw)) {
        if (!/^BUG-\d{3,}$/.test(key)) { problems.push(`${scope}.priorBugRefsByBug.${key}: key 必须是 BUG-nnn`); continue }
        if (!Array.isArray(val) || val.some(v => typeof v !== 'string' || !/^BUG-\d{3,}$/.test(v))) {
          problems.push(`${scope}.priorBugRefsByBug.${key}: 必须为 BUG-nnn 字符串数组`); continue
        }
        out[key] = val as string[]
      }
      bucket.priorBugRefsByBug = out
    }
  }
  if (rec.bugIntervals !== undefined) {
    const intervals = parseCanonicalIntervals(rec.bugIntervals, `${scope}.bugIntervals`, problems)
    const count = countBugIntervals(intervals)
    if (count !== fixedCount) {
      problems.push(`${scope}.bugIntervals: 覆盖编号数 (${String(count)}) 与 fixedCount (${String(fixedCount)}) 不一致`)
    }
    bucket.bugIntervals = intervals
  }
  return bucket
}

export function parseBacklogEscapeStatsFile(raw: unknown): {
  stats: BacklogEscapeStatsFile | null
  problems: string[]
} {
  const problems: string[] = []
  const rec = asRecord(raw)
  if (rec === null) {
    return { stats: null, problems: ['escape-stats 根元素必须为 JSON 对象'] }
  }
  checkUnknownKeys(rec, ESCAPE_STATS_FILE_KEYS, 'escape-stats', problems)
  if (rec.version !== 1) problems.push('escape-stats.version: 必须为 1')
  const updatedAt = parseIsoTimestamp(rec.updatedAt, 'escape-stats.updatedAt', problems)
  const windowDays = parseIntNonNeg(rec.windowDays, 'escape-stats.windowDays', problems)
  if (windowDays < 1) problems.push('escape-stats.windowDays: 必须 >= 1')
  const asOf = parseDateOnly(rec.asOf, 'escape-stats.asOf', problems)
  const olderFixedCount = parseIntNonNeg(rec.olderFixedCount, 'escape-stats.olderFixedCount', problems)
  if (!Array.isArray(rec.daily)) {
    problems.push('escape-stats.daily: 必须为数组')
  }
  const daily: EscapeStatsDailyBucket[] = []
  let prevDate = ''
  let seenBucketIntervals: BugInterval[] = []
  if (Array.isArray(rec.daily)) {
    for (let i = 0; i < rec.daily.length; i += 1) {
      const scope = `escape-stats.daily[${String(i)}]`
      const bucketRec = asRecord(rec.daily[i])
      if (bucketRec === null) {
        problems.push(`${scope}: 必须为对象`)
        continue
      }
      checkUnknownKeys(bucketRec, DAILY_BUCKET_KEYS, scope, problems)
      const date = parseDateOnly(bucketRec.date, `${scope}.date`, problems)
      if (date !== '' && prevDate !== '' && date <= prevDate) {
        problems.push(`${scope}.date: 必须严格按日期升序排列 (${date} <= ${prevDate})`)
      }
      if (date !== '') prevDate = date
      const base = parseStatsBucket(bucketRec, scope, problems)
      if (base.bugIntervals !== undefined) {
        if (bugIntervalsOverlap(seenBucketIntervals, base.bugIntervals)) {
          problems.push(`${scope}.bugIntervals: 与其他桶编号重叠`)
        }
        seenBucketIntervals = mergeBugIntervals(seenBucketIntervals, base.bugIntervals)
      }
      daily.push({ date, ...base })
    }
  }
  const summary: BacklogEscapeStatsFile = { version: 1, updatedAt, windowDays, asOf, olderFixedCount, daily }
  if (rec.undatedFixed !== undefined) {
    const uRec = asRecord(rec.undatedFixed)
    if (uRec === null) {
      problems.push('escape-stats.undatedFixed: 必须为对象')
    } else {
      checkUnknownKeys(uRec, UNDATED_BUCKET_KEYS, 'escape-stats.undatedFixed', problems)
      const undatedBucket = parseStatsBucket(uRec, 'escape-stats.undatedFixed', problems)
      if (undatedBucket.bugIntervals !== undefined && bugIntervalsOverlap(seenBucketIntervals, undatedBucket.bugIntervals)) {
        problems.push('escape-stats.undatedFixed.bugIntervals: 与 daily 桶编号重叠')
      }
      summary.undatedFixed = undatedBucket
    }
  }
  return { stats: problems.length === 0 ? summary : null, problems }
}

export function renderBacklogEscapeStatsFile(stats: BacklogEscapeStatsFile): string {
  const lines: string[] = [
    '{',
    `  "version": ${String(stats.version)},`,
    `  "updatedAt": ${JSON.stringify(stats.updatedAt)},`,
    `  "windowDays": ${String(stats.windowDays)},`,
    `  "asOf": ${JSON.stringify(stats.asOf)},`,
    `  "olderFixedCount": ${String(stats.olderFixedCount)},`,
  ]
  if (stats.undatedFixed !== undefined) {
    lines.push(`  "undatedFixed": ${JSON.stringify(stats.undatedFixed)},`)
  }
  if (stats.daily.length === 0) {
    lines.push('  "daily": []', '}')
    return `${lines.join('\n')}\n`
  }
  lines.push('  "daily": [')
  for (const [i, day] of stats.daily.entries()) {
    const comma = i < stats.daily.length - 1 ? ',' : ''
    const canonicalDay = {
      date: day.date,
      fixedCount: day.fixedCount,
      classCounts: day.classCounts,
      moduleCounts: day.moduleCounts,
      bugIntervals: day.bugIntervals,
      ...(day.priorBugRefsByBug === undefined ? {} : { priorBugRefsByBug: day.priorBugRefsByBug }),
    }
    lines.push(`    ${JSON.stringify(canonicalDay)}${comma}`)
  }
  lines.push('  ]', '}')
  return `${lines.join('\n')}\n`
}

export function totalFixedCountInEscapeStats(stats: EscapeStatsColdSummary): number {
  let total = stats.olderFixedCount
  for (const bucket of stats.daily) total += bucket.fixedCount
  if (stats.undatedFixed !== undefined) total += stats.undatedFixed.fixedCount
  return total
}

function parseEpoch(raw: unknown, idx: number, problems: string[]): BacklogArchiveEpoch | null {
  const scope = `epochs[${String(idx)}]`
  const rec = asRecord(raw)
  if (rec === null) {
    problems.push(`${scope}: 必须为对象`)
    return null
  }
  checkUnknownKeys(rec, EPOCH_KEYS, scope, problems)
  const id = typeof rec.id === 'string' && EPOCH_ID_RE.test(rec.id) ? rec.id : ''
  if (id === '') problems.push(`${scope}.id: 必须匹配 ^epoch-\\d{3,}$`)
  const gcAt = parseIsoTimestamp(rec.gcAt, `${scope}.gcAt`, problems)
  const parentSha = typeof rec.parentSha === 'string' && SHA40_RE.test(rec.parentSha) ? rec.parentSha : ''
  if (parentSha === '') problems.push(`${scope}.parentSha: 必须为 40 位小写十六进制 SHA`)
  const settledIssues = parseStringArray(rec.settledIssues, `${scope}.settledIssues`, problems, (item, j) => {
    if (
      item === 'README' || item === 'AGENTS' || item === '.' || item === '..'
      || item.includes('/') || item.includes('\\') || item.endsWith('.md')
    ) {
      return `${scope}.settledIssues[${String(j)}]: 必须为不含斜杠或 .md 后缀的卡 stem`
    }
    return null
  })
  const bugIntervals = parseCanonicalIntervals(rec.bugIntervals, `${scope}.bugIntervals`, problems)
  const nonFixedBugIds = parseNonFixedBugIds(rec.nonFixedBugIds, bugIntervals, `${scope}.nonFixedBugIds`, problems)
  const postRatchetBugIntervals = parseCanonicalIntervals(
    rec.postRatchetBugIntervals,
    `${scope}.postRatchetBugIntervals`,
    problems,
  )
  if (!bugIntervalsSubsetOf(postRatchetBugIntervals, bugIntervals)) {
    problems.push(`${scope}.postRatchetBugIntervals: 必须完全落入本 epoch 的 bugIntervals`)
  }
  for (const nonFixedId of nonFixedBugIds) {
    if (bugIntervalsContain(postRatchetBugIntervals, nonFixedId)) {
      problems.push(`${scope}.postRatchetBugIntervals: 不能包含非已修撤回卡 BUG-${String(nonFixedId)}`)
    }
  }
  const research = parseStringArray(rec.research, `${scope}.research`, problems, (item, j) => {
    if (
      item === '.' || item === '..' || item === 'README' || item === 'AGENTS'
      || item === 'README.md' || item === 'AGENTS.md'
      || item.includes('/') || item.includes('\\')
    ) {
      return `${scope}.research[${String(j)}]: 必须为不含 / 的非空研究题目录名`
    }
    return null
  })
  const prunedCount = parseIntNonNeg(rec.prunedCount, `${scope}.prunedCount`, problems)
  const prunedBytes = parseIntNonNeg(rec.prunedBytes, `${scope}.prunedBytes`, problems)
  return {
    id,
    gcAt,
    parentSha,
    settledIssues,
    bugIntervals,
    nonFixedBugIds,
    postRatchetBugIntervals,
    research,
    prunedCount,
    prunedBytes,
  }
}

export function parseBacklogArchiveLedger(raw: unknown): {
  ledger: BacklogArchiveLedger | null
  problems: string[]
} {
  const problems: string[] = []
  const root = asRecord(raw)
  if (root === null) return { ledger: null, problems: ['ledger 根元素必须为 JSON 对象'] }
  checkUnknownKeys(root, TOP_KEYS, 'ledger', problems)

  if (root.version !== 1) problems.push('ledger.version: 必须为 1')
  const updatedAt = parseIsoTimestamp(root.updatedAt, 'ledger.updatedAt', problems)

  const wmRec = asRecord(root.watermark)
  let maxPrunedBugId = 0
  let maxPrunedIssueDate = ''
  if (wmRec === null) {
    problems.push('ledger.watermark: 必须为对象')
  } else {
    checkUnknownKeys(wmRec, WATERMARK_KEYS, 'ledger.watermark', problems)
    maxPrunedBugId = parseIntNonNeg(wmRec.maxPrunedBugId, 'ledger.watermark.maxPrunedBugId', problems)
    if (typeof wmRec.maxPrunedIssueDate !== 'string') {
      problems.push('ledger.watermark.maxPrunedIssueDate: 必须为字符串')
    } else if (wmRec.maxPrunedIssueDate !== '') {
      maxPrunedIssueDate = parseDateOnly(wmRec.maxPrunedIssueDate, 'ledger.watermark.maxPrunedIssueDate', problems)
    }
  }

  if (!Array.isArray(root.epochs)) problems.push('ledger.epochs: 必须为数组')
  const epochs: BacklogArchiveEpoch[] = []
  const seenEpochIds = new Set<string>()
  const seenIssues = new Set<string>()
  const seenResearch = new Set<string>()
  let allBugIntervals: BugInterval[] = []
  let prevEpochNum = 0

  if (Array.isArray(root.epochs)) {
    for (let i = 0; i < root.epochs.length; i += 1) {
      const epoch = parseEpoch(root.epochs[i], i, problems)
      if (epoch === null) continue
      if (epoch.id !== '') {
        if (seenEpochIds.has(epoch.id)) problems.push(`ledger.epochs[${String(i)}]: 重复 epoch id ${epoch.id}`)
        seenEpochIds.add(epoch.id)
        const num = Number(epoch.id.slice('epoch-'.length))
        if (num <= prevEpochNum) problems.push(`ledger.epochs[${String(i)}]: epoch id 必须严格递增 (${epoch.id})`)
        prevEpochNum = num
      }
      if (bugIntervalsOverlap(allBugIntervals, epoch.bugIntervals)) {
        problems.push(`ledger.epochs[${String(i)}]: bugIntervals 与前序 epoch 重叠`)
      }
      allBugIntervals = mergeBugIntervals(allBugIntervals, epoch.bugIntervals)
      for (const stem of epoch.settledIssues) {
        if (seenIssues.has(stem)) problems.push(`ledger.epochs[${String(i)}]: settledIssues 重复记录 ${stem}`)
        seenIssues.add(stem)
      }
      for (const slug of epoch.research) {
        if (seenResearch.has(slug)) {
          problems.push(`ledger.epochs[${String(i)}]: research 重复记录 ${slug}`)
        }
        seenResearch.add(slug)
      }
      epochs.push(epoch)
    }
  }

  const expectedMaxBugId = maxBugIdInIntervals(allBugIntervals)
  if (wmRec !== null && maxPrunedBugId !== expectedMaxBugId) {
    problems.push(
      `ledger.watermark.maxPrunedBugId (${String(maxPrunedBugId)}) 与 epochs 最大 BUG 号 (${String(expectedMaxBugId)}) 不一致`,
    )
  }
  const expectedMaxIssueDate = maxSettledIssueDate([...seenIssues])
  if (wmRec !== null && maxPrunedIssueDate !== expectedMaxIssueDate) {
    problems.push(
      `ledger.watermark.maxPrunedIssueDate (${maxPrunedIssueDate || '空'}) `
      + `与 epochs 最新 settled issue 日期 (${expectedMaxIssueDate || '空'}) 不一致`,
    )
  }

  const ledger: BacklogArchiveLedger = {
    version: 1,
    updatedAt,
    watermark: { maxPrunedBugId, maxPrunedIssueDate },
    epochs,
  }

  return { ledger: problems.length === 0 ? ledger : null, problems }
}

export function emptyBacklogArchiveLedger(nowIso = new Date().toISOString()): BacklogArchiveLedger {
  return {
    version: 1,
    updatedAt: nowIso,
    watermark: {
      maxPrunedBugId: 0,
      maxPrunedIssueDate: '',
    },
    epochs: [],
  }
}

export function renderBacklogArchiveLedger(ledger: BacklogArchiveLedger): string {
  const watermark = {
    maxPrunedBugId: ledger.watermark.maxPrunedBugId,
    maxPrunedIssueDate: ledger.watermark.maxPrunedIssueDate,
  }
  const lines: string[] = [
    '{',
    `  "version": ${String(ledger.version)},`,
    `  "updatedAt": ${JSON.stringify(ledger.updatedAt)},`,
    `  "watermark": ${JSON.stringify(watermark)},`,
  ]
  if (ledger.epochs.length === 0) {
    lines.push('  "epochs": []', '}')
    return `${lines.join('\n')}\n`
  }
  lines.push('  "epochs": [')
  for (const [i, ep] of ledger.epochs.entries()) {
    const comma = i < ledger.epochs.length - 1 ? ',' : ''
    lines.push(
      '    {',
      `      "id": ${JSON.stringify(ep.id)},`,
      `      "gcAt": ${JSON.stringify(ep.gcAt)},`,
      `      "parentSha": ${JSON.stringify(ep.parentSha)},`,
      `      "prunedCount": ${String(ep.prunedCount)},`,
      `      "prunedBytes": ${String(ep.prunedBytes)},`,
      `      "bugIntervals": ${JSON.stringify(ep.bugIntervals)},`,
      `      "nonFixedBugIds": ${JSON.stringify(ep.nonFixedBugIds)},`,
      `      "postRatchetBugIntervals": ${JSON.stringify(ep.postRatchetBugIntervals)},`,
      `      "settledIssues": ${JSON.stringify(ep.settledIssues)},`,
      `      "research": ${JSON.stringify(ep.research)}`,
      `    }${comma}`,
    )
  }
  lines.push('  ]', '}')
  return `${lines.join('\n')}\n`
}

type JsonReadResult =
  | { exists: false }
  | { exists: true; error: string }
  | { exists: true; parsed: unknown }

function readJsonFileSafe(root: string, relPath: string): JsonReadResult {
  const filePath = join(root, relPath)
  if (!existsSync(filePath)) return { exists: false }
  try {
    return { exists: true, parsed: JSON.parse(readFileSync(filePath, 'utf8')) }
  } catch (error) {
    return { exists: true, error: `${relPath}: JSON 解析失败 (${errorMessage(error)})` }
  }
}

export function readBacklogArchiveLedger(root: string): {
  exists: boolean
  ledger: BacklogArchiveLedger | null
  problems: string[]
} {
  const raw = readJsonFileSafe(root, LEDGER_REL_PATH)
  if (!raw.exists) return { exists: false, ledger: null, problems: [] }
  if ('error' in raw) return { exists: true, ledger: null, problems: [raw.error] }
  const { ledger, problems } = parseBacklogArchiveLedger(raw.parsed)
  return { exists: true, ledger, problems }
}

export function readBacklogEscapeStatsFile(root: string): {
  exists: boolean
  stats: BacklogEscapeStatsFile | null
  problems: string[]
} {
  const raw = readJsonFileSafe(root, ESCAPE_STATS_REL_PATH)
  if (!raw.exists) return { exists: false, stats: null, problems: [] }
  if ('error' in raw) return { exists: true, stats: null, problems: [raw.error] }
  const { stats, problems } = parseBacklogEscapeStatsFile(raw.parsed)
  return { exists: true, stats, problems }
}

export function derivePrunedIds(ledger: BacklogArchiveLedger): DerivedPrunedIndex {
  const bugLists: readonly BugInterval[][] = ledger.epochs.map(e => e.bugIntervals)
  const postRatchetLists: readonly BugInterval[][] = ledger.epochs.map(e => e.postRatchetBugIntervals)
  const nonFixedBugIds = new Set<number>()
  const settledIssues = new Set<string>()
  const researchSlugs = new Set<string>()
  for (const epoch of ledger.epochs) {
    for (const id of epoch.nonFixedBugIds) nonFixedBugIds.add(id)
    for (const stem of epoch.settledIssues) settledIssues.add(stem)
    for (const slug of epoch.research) researchSlugs.add(slug)
  }
  return {
    bugIntervals: mergeBugIntervals(...bugLists),
    nonFixedBugIds,
    postRatchetBugIntervals: mergeBugIntervals(...postRatchetLists),
    settledIssues,
    researchSlugs,
  }
}

export function findEpochForBugId(ledger: BacklogArchiveLedger, id: number): BacklogArchiveEpoch | undefined {
  return ledger.epochs.find(epoch => bugIntervalsContain(epoch.bugIntervals, id))
}

export function findEpochForSettledIssue(ledger: BacklogArchiveLedger, stem: string): BacklogArchiveEpoch | undefined {
  return ledger.epochs.find(epoch => epoch.settledIssues.includes(stem))
}

export function findEpochForResearch(ledger: BacklogArchiveLedger, slug: string): BacklogArchiveEpoch | undefined {
  return ledger.epochs.find(epoch => epoch.research.includes(slug))
}

type PrunableArchiveClassification =
  | { readonly pool: 'fixed_bugs'; readonly bugNumber: number; readonly normalized: string }
  | { readonly pool: 'settled_issues'; readonly stem: string; readonly normalized: string }
  | { readonly pool: 'research'; readonly slug: string; readonly normalized: string }

function normalizeArchiveCandidatePath(relPath: string): string {
  const beforeHash = relPath.replace(/\\/g, '/').replace(/^\.\//, '').split('#')[0] ?? ''
  const beforeQuery = beforeHash.split('?')[0] ?? ''
  return beforeQuery.replace(/:\d+(?:-\d+)?$/, '').replace(/\/+$/, '')
}

function decodeArchiveComponentSafe(raw: string): string | null {
  try {
    return decodeURIComponent(raw)
  } catch {
    return null
  }
}

function classifyPrunableArchiveRelPath(relPath: string): PrunableArchiveClassification | null {
  const norm = normalizeArchiveCandidatePath(relPath)
  if (norm === '' || /[*<>…{}\r\n]/.test(norm)) return null
  const fixedMatch = /^_backlog\/_archive\/fixed_bugs\/BUG-(\d{3,})-[^/]+\.md$/.exec(norm)
  if (fixedMatch?.[1] !== undefined) {
    return { pool: 'fixed_bugs', bugNumber: Number(fixedMatch[1]), normalized: norm }
  }
  const issueMatch = /^_backlog\/_archive\/settled_issues\/([^/]+)\.md$/.exec(norm)
  if (issueMatch?.[1] !== undefined && issueMatch[1] !== 'README' && issueMatch[1] !== 'AGENTS') {
    return { pool: 'settled_issues', stem: issueMatch[1], normalized: norm }
  }
  const researchMatch = /^_backlog\/_archive\/research\/([^/]+)(?:\/.*)?$/.exec(norm)
  if (
    researchMatch?.[1] !== undefined
    && researchMatch[1] !== 'README.md'
    && researchMatch[1] !== 'AGENTS.md'
    && researchMatch[1] !== '.'
    && researchMatch[1] !== '..'
  ) {
    return { pool: 'research', slug: researchMatch[1], normalized: norm }
  }
  return null
}

/** Canonical archive pool pin key (`fixed_bugs/<file>`, `settled_issues/<file>`, or `research/<slug>`). */
export function prunableArchivePinKey(relPath: string): string | null {
  const classified = classifyPrunableArchiveRelPath(relPath)
  if (classified === null) return null
  if (classified.pool === 'research') return `_backlog/_archive/research/${classified.slug}`
  return classified.normalized
}

/** Whether `relPath` targets an individual card or topic folder inside a GC-prunable archive pool. */
export function isPrunableArchiveRelPath(relPath: string): boolean {
  return classifyPrunableArchiveRelPath(relPath) !== null
}

const ARCHIVE_REF_FIXTURE_RE = /(^|\/)zz+-/
const BARE_ARCHIVE_TOKEN_RE = new RegExp(
  '(?:^|(?<![A-Za-z0-9_.:/-]))(\\.?\\/?_backlog\\/_archive\\/(?:fixed_bugs|settled_issues|research)\\/'
  + '[^\\s`\'")>\\]。，、；：）」』】》]+)',
  'g',
)

export interface PrunableArchiveRefHit {
  readonly line: number
  readonly target: string
}

function newlinesBefore(str: string, offset: number): number {
  let count = 0
  for (let i = 0; i < offset; i += 1) {
    if (str.charCodeAt(i) === 10) count += 1
  }
  return count
}

/** Find references in active Markdown that point to GC-prunable `_backlog/_archive/` cards or topic trees. */
export function findPrunableArchiveRefsInMarkdown(noteFile: string, text: string): PrunableArchiveRefHit[] {
  const baseDir = posix.dirname(noteFile.replace(/\\/g, '/'))
  const hits: PrunableArchiveRefHit[] = []
  const seen = new Set<string>()
  const pushHit = (line: number, candidate: string, resolveRelative: boolean): void => {
    const rawClean = normalizeArchiveCandidatePath(candidate)
    if (rawClean === '') return
    if (resolveRelative && (rawClean.startsWith('/') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawClean))) return
    const decoded = decodeArchiveComponentSafe(rawClean)
    if (decoded === null) return
    const clean = normalizeArchiveCandidatePath(decoded)
    if (clean === '' || ARCHIVE_REF_FIXTURE_RE.test(clean) || /[*<>…{}\r\n]/.test(clean)) return
    let target = clean
    if (resolveRelative) {
      target = posix.normalize(posix.join(baseDir, clean))
      if (target.startsWith('..') || ARCHIVE_REF_FIXTURE_RE.test(target)) return
    }
    if (!isPrunableArchiveRelPath(target)) return
    const key = `${String(line)}:${target}`
    if (seen.has(key)) return
    seen.add(key)
    hits.push({ line, target })
  }

  const visit = (node: MdastNode): void => {
    const startLine = node.position?.start.line ?? 1
    if ((node.type === 'link' || node.type === 'image' || node.type === 'definition') && typeof node.url === 'string') {
      pushHit(startLine, node.url, true)
    } else if (node.type === 'inlineCode' && typeof node.value === 'string') {
      const trimmed = node.value.trim()
      if (!/\s/.test(trimmed) && (trimmed.startsWith('_backlog/_archive/') || trimmed.startsWith('./_backlog/_archive/'))) {
        pushHit(startLine, trimmed, false)
      } else {
        for (const m of node.value.matchAll(BARE_ARCHIVE_TOKEN_RE)) {
          if (m[1] !== undefined) pushHit(startLine + newlinesBefore(node.value, m.index), m[1], false)
        }
      }
    } else if (node.type === 'text' && typeof node.value === 'string') {
      for (const m of node.value.matchAll(BARE_ARCHIVE_TOKEN_RE)) {
        if (m[1] !== undefined) pushHit(startLine + newlinesBefore(node.value, m.index), m[1], false)
      }
    }
    for (const child of node.children ?? []) {
      visit(child)
    }
  }

  visit(parseGfmAst(text))
  return hits.sort((a, b) => a.line - b.line || a.target.localeCompare(b.target))
}

export function isPrunedArchiveRelPath(relPath: string, derived: DerivedPrunedIndex): boolean {
  const classified = classifyPrunableArchiveRelPath(relPath)
  if (classified === null) return false
  if (classified.pool === 'fixed_bugs') return bugIntervalsContain(derived.bugIntervals, classified.bugNumber)
  if (classified.pool === 'settled_issues') return derived.settledIssues.has(classified.stem)
  return derived.researchSlugs.has(classified.slug)
}

export function backlogLedgerProblems(backlogRoot: string): string[] {
  const ledgerFile = join(backlogRoot, '_archive/ledger.json')
  if (!existsSync(ledgerFile)) return []
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(ledgerFile, 'utf8'))
  } catch (error) {
    return [`_backlog/_archive/ledger.json: JSON 解析失败 (${errorMessage(error)})`]
  }
  const { ledger, problems } = parseBacklogArchiveLedger(parsed)
  if (ledger === null) return problems

  const derived = derivePrunedIds(ledger)
  const fixedDir = join(backlogRoot, '_archive/fixed_bugs')
  if (existsSync(fixedDir)) {
    for (const entry of readdirSync(fixedDir, { withFileTypes: true })) {
      if (!entry.isFile()) continue
      const match = /^BUG-(\d{3,})-.*\.md$/.exec(entry.name)
      if (match?.[1] !== undefined && bugIntervalsContain(derived.bugIntervals, Number(match[1]))) {
        problems.push(`_backlog/_archive/fixed_bugs/${entry.name}: 已登记于 ledger.json，不应继续留在热池`)
      }
    }
  }
  const issuesDir = join(backlogRoot, '_archive/settled_issues')
  if (existsSync(issuesDir)) {
    for (const entry of readdirSync(issuesDir, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith('.md') || entry.name === 'README.md' || entry.name === 'AGENTS.md') continue
      const stem = entry.name.slice(0, -3)
      if (derived.settledIssues.has(stem)) {
        problems.push(`_backlog/_archive/settled_issues/${entry.name}: 已登记于 ledger.json，不应继续留在热池`)
      }
    }
  }
  const researchDir = join(backlogRoot, '_archive/research')
  if (existsSync(researchDir)) {
    for (const entry of readdirSync(researchDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue
      if (derived.researchSlugs.has(entry.name)) {
        problems.push(`_backlog/_archive/research/${entry.name}/: 已登记于 ledger.json，不应继续留在热池`)
      }
    }
  }
  return problems
}

export function backlogEscapeStatsProblems(backlogRoot: string): string[] {
  const repoRoot = join(backlogRoot, '..')
  const statsRead = readBacklogEscapeStatsFile(repoRoot)
  if (statsRead.exists && statsRead.problems.length > 0) {
    return statsRead.problems
  }
  const ledgerRead = readBacklogArchiveLedger(repoRoot)
  if (ledgerRead.exists && ledgerRead.ledger === null) {
    return []
  }
  if (!ledgerRead.exists || ledgerRead.ledger === null) {
    if (statsRead.exists && statsRead.stats !== null) {
      const orphanCount = totalFixedCountInEscapeStats(statsRead.stats)
      if (orphanCount > 0) {
        return [`${ESCAPE_STATS_REL_PATH}: 缺少 ${LEDGER_REL_PATH}，但存在 ${String(orphanCount)} 条孤立冷账逃逸统计`]
      }
    }
    return []
  }
  const derived = derivePrunedIds(ledgerRead.ledger)
  const expectedFixed = countBugIntervals(derived.bugIntervals) - derived.nonFixedBugIds.size
  if (expectedFixed <= 0) {
    if (statsRead.exists && statsRead.stats !== null) {
      const extraFixed = totalFixedCountInEscapeStats(statsRead.stats)
      if (extraFixed > 0) {
        return [
          `${ESCAPE_STATS_REL_PATH}: 累计已修卡数 (${String(extraFixed)}) `
          + `与 ${LEDGER_REL_PATH} 已剪枝已修卡数 (${String(expectedFixed)}) 不一致`,
        ]
      }
    }
    return []
  }
  if (!statsRead.exists || statsRead.stats === null) {
    return [`${LEDGER_REL_PATH}: 已剪枝 ${String(expectedFixed)} 张已修缺陷卡，但缺少 ${ESCAPE_STATS_REL_PATH}`]
  }
  const actualFixed = totalFixedCountInEscapeStats(statsRead.stats)
  if (actualFixed !== expectedFixed) {
    return [
      `${ESCAPE_STATS_REL_PATH}: 累计已修卡数 (${String(actualFixed)}) `
      + `与 ${LEDGER_REL_PATH} 已剪枝已修卡数 (${String(expectedFixed)}) 不一致`,
    ]
  }
  return []
}

interface MutableBucket {
  fixedCount: number
  classCounts: Map<string, number>
  moduleCounts: Map<string, number>
  bugNumbers: Set<number>
  priorBugRefsByBug: Map<string, readonly string[]>
}

function makeMutableBucket(): MutableBucket {
  return {
    fixedCount: 0,
    classCounts: new Map(),
    moduleCounts: new Map(),
    bugNumbers: new Set(),
    priorBugRefsByBug: new Map(),
  }
}

function seedBucketFromBase(target: MutableBucket, source: EscapeStatsBucketBase): void {
  target.fixedCount += source.fixedCount
  for (const [k, v] of Object.entries(source.classCounts)) {
    target.classCounts.set(k, (target.classCounts.get(k) ?? 0) + v)
  }
  for (const [k, v] of Object.entries(source.moduleCounts)) {
    target.moduleCounts.set(k, (target.moduleCounts.get(k) ?? 0) + v)
  }
  if (source.bugIntervals !== undefined) {
    for (const num of expandBugIntervals(source.bugIntervals)) target.bugNumbers.add(num)
  }
  for (const [key, val] of Object.entries(source.priorBugRefsByBug ?? {})) {
    if (!target.priorBugRefsByBug.has(key)) target.priorBugRefsByBug.set(key, val)
  }
}

function addBugToBucket(target: MutableBucket, item: PrunedFixedBugStatInput): void {
  if (target.bugNumbers.has(item.bugNumber)) return
  target.bugNumbers.add(item.bugNumber)
  target.fixedCount += 1
  const classKey = String(item.classId)
  target.classCounts.set(classKey, (target.classCounts.get(classKey) ?? 0) + 1)
  for (const mod of new Set(item.modules)) {
    if (mod === '') continue
    target.moduleCounts.set(mod, (target.moduleCounts.get(mod) ?? 0) + 1)
  }
  if (item.priorBugRefs !== undefined && item.priorBugRefs.length > 0) {
    target.priorBugRefsByBug.set(formatBugId(item.bugNumber), item.priorBugRefs)
  }
}

function finalizeBucket(bucket: MutableBucket): EscapeStatsBucketBase {
  const classCounts: Record<string, number> = {}
  for (const key of [...bucket.classCounts.keys()].sort((a, b) => Number(a) - Number(b))) {
    const val = bucket.classCounts.get(key) ?? 0
    if (val > 0) classCounts[key] = val
  }
  const moduleCounts: Record<string, number> = {}
  for (const key of [...bucket.moduleCounts.keys()].sort()) {
    const val = bucket.moduleCounts.get(key) ?? 0
    if (val > 0) moduleCounts[key] = val
  }
  const out: EscapeStatsBucketBase = {
    fixedCount: bucket.fixedCount,
    classCounts,
    moduleCounts,
  }
  if (bucket.bugNumbers.size > 0) {
    out.bugIntervals = idsToBugIntervals([...bucket.bugNumbers])
  }
  if (bucket.priorBugRefsByBug.size > 0) {
    out.priorBugRefsByBug = Object.fromEntries([...bucket.priorBugRefsByBug.entries()].sort((a, b) => a[0].localeCompare(b[0])))
  }
  return out
}

function isoDateMinusDays(asOf: string, days: number): string {
  const ms = Date.parse(`${asOf}T00:00:00Z`)
  return new Date(ms - days * 86_400_000).toISOString().slice(0, 10)
}

export function rollEscapeStats({
  prev,
  prunedFixed,
  asOf,
  windowDays = ESCAPE_STATS_WINDOW_DAYS,
}: {
  prev?: EscapeStatsColdSummary | undefined
  prunedFixed: readonly PrunedFixedBugStatInput[]
  asOf: string
  windowDays?: number
}): EscapeStatsColdSummary {
  const cutoffDate = isoDateMinusDays(asOf, windowDays)
  let olderFixedCount = prev?.olderFixedCount ?? 0
  const dailyMap = new Map<string, MutableBucket>()
  const undated = makeMutableBucket()
  const knownBugNumbers = new Set<number>()
  let hasUndated = false

  if (prev?.undatedFixed !== undefined && prev.undatedFixed.fixedCount > 0) {
    seedBucketFromBase(undated, prev.undatedFixed)
    for (const num of undated.bugNumbers) knownBugNumbers.add(num)
    hasUndated = true
  }

  for (const bucket of prev?.daily ?? []) {
    if (bucket.date < cutoffDate) {
      olderFixedCount += bucket.fixedCount
      if (bucket.bugIntervals !== undefined) {
        for (const num of expandBugIntervals(bucket.bugIntervals)) knownBugNumbers.add(num)
      }
      continue
    }
    const mut = makeMutableBucket()
    seedBucketFromBase(mut, bucket)
    for (const num of mut.bugNumbers) knownBugNumbers.add(num)
    dailyMap.set(bucket.date, mut)
  }

  for (const item of prunedFixed) {
    if (knownBugNumbers.has(item.bugNumber)) continue
    knownBugNumbers.add(item.bugNumber)
    if (item.date === null) {
      addBugToBucket(undated, item)
      hasUndated = true
      continue
    }
    if (item.date < cutoffDate) {
      olderFixedCount += 1
      continue
    }
    const existing = dailyMap.get(item.date)
    const mut = existing ?? makeMutableBucket()
    addBugToBucket(mut, item)
    if (existing === undefined) dailyMap.set(item.date, mut)
  }

  const daily: EscapeStatsDailyBucket[] = [...dailyMap.keys()]
    .sort()
    .map((date): EscapeStatsDailyBucket => {
      const bucket = dailyMap.get(date) ?? makeMutableBucket()
      return { date, ...finalizeBucket(bucket) }
    })

  const result: EscapeStatsColdSummary = {
    windowDays,
    asOf,
    olderFixedCount,
    daily,
  }
  if (hasUndated && undated.fixedCount > 0) {
    result.undatedFixed = finalizeBucket(undated)
  }
  return result
}

function expandBucketRecords(
  bucket: EscapeStatsBucketBase,
  date: string | null,
  prefix: string,
  labelForClassId: (classId: number) => string,
  existingBugIds?: ReadonlySet<string>,
): ColdEscapeBugRecord[] {
  const count = bucket.fixedCount
  if (count <= 0) return []
  const expandedNumbers = bucket.bugIntervals !== undefined ? expandBugIntervals(bucket.bugIntervals) : []
  const classPool: number[] = []
  for (const [key, n] of Object.entries(bucket.classCounts)) {
    const id = Number(key)
    for (let i = 0; i < n; i += 1) classPool.push(id)
  }
  const perBugModules: string[][] = Array.from({ length: count }, () => [])
  let cursor = 0
  for (const [mod, modCount] of Object.entries(bucket.moduleCounts)) {
    const capped = Math.min(modCount, count)
    for (let i = 0; i < capped; i += 1) {
      const idx = (cursor + i) % count
      perBugModules[idx]?.push(mod)
    }
    cursor = (cursor + capped) % count
  }

  const records: ColdEscapeBugRecord[] = []
  for (let i = 0; i < count; i += 1) {
    const bugNum = expandedNumbers[i]
    const bugId = bugNum !== undefined ? formatBugId(bugNum) : `${prefix}-${String(i + 1)}`
    if (existingBugIds?.has(bugId) === true) continue
    const classId = classPool[i] ?? 1
    records.push({
      bugId,
      file: `${ESCAPE_STATS_REL_PATH}#${bugId}`,
      pool: 'fixed',
      date,
      classId,
      classLabel: labelForClassId(classId),
      modules: perBugModules[i] ?? [],
      fromLedger: true,
      ...(bucket.priorBugRefsByBug?.[bugId] === undefined ? {} : { priorBugRefs: bucket.priorBugRefsByBug[bugId] }),
    })
  }
  return records
}

export function buildPrunedColdBugsForStats(
  stats: EscapeStatsColdSummary | null | undefined,
  labelForClassId: (classId: number) => string,
  existingBugIds?: ReadonlySet<string>,
): ColdEscapeBugRecord[] {
  if (stats === null || stats === undefined) return []
  const records: ColdEscapeBugRecord[] = []
  for (const bucket of stats.daily) {
    records.push(
      ...expandBucketRecords(bucket, bucket.date, `COLD-${bucket.date}`, labelForClassId, existingBugIds),
    )
  }
  if (stats.undatedFixed !== undefined) {
    records.push(
      ...expandBucketRecords(stats.undatedFixed, null, 'COLD-UNDATED', labelForClassId, existingBugIds),
    )
  }
  for (let i = 0; i < stats.olderFixedCount; i += 1) {
    const bugId = `COLD-OLDER-${String(i + 1)}`
    if (existingBugIds?.has(bugId) === true) continue
    records.push({
      bugId,
      file: `${ESCAPE_STATS_REL_PATH}#${bugId}`,
      pool: 'fixed',
      date: '1970-01-01',
      classId: 1,
      classLabel: labelForClassId(1),
      modules: [],
      fromLedger: true,
    })
  }
  return records
}
