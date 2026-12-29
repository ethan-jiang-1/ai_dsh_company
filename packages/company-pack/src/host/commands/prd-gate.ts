/**
 * 交付闸门：`present` 之前跑 `/prd check` 的同一套判据（2026-11-13 用户批准的方案 A）。
 *
 * 为什么放在 host：`/prd check` 是操作员命令，但**没人保证它真的跑过**——2026-11-13 一场真实
 * 硬件动议交付了一张 33 条红的 PRD（52KB JSON 账本 + 21KB 正文副本），用户是第一个验收员。
 * `tools.guard()` 能在调用落地前同步单调拒绝，所以把校验放在 present 的前置面上：红 → deny，
 * 把错误原样交给模型；不是"提醒一下"的软约束。
 *
 * 边界：只拦 `present`；只对**声明了 `numbering:` 的动议**生效（整行缺失 = 旧动议只读豁免）。
 *
 * 2026-11-14（BUG-154/155/156）：闸门不许自带第二套事实源——
 * - cwd 与 `present` 同读 `ctx.workingDirectory.get`（会话 `cd` 后 header.cwd 会过期）；
 * - numbering 与 `/req check` 同读 `numberingMarker`（空值/非法值照报，不折成「没有声明」）；
 * - 读取用 `readCompanyFileAt` 的三态（missing 才豁免；symlink/越界/非文件一律 deny）。
 */
import { createHash } from 'node:crypto'
import type { Context } from '@deepseek-ai/cordis'
import type { PreToolDecision } from '@deepseek-ai/dsh-tools'
import { join } from 'node:path'
import { resolveCompanySegments, listCompanyDraftsAt, readCompanyFileAt, verifyCompanySubpathAt, type CompanyDraftList, type CompanyFileRead } from '../run-bundle/company-root.ts'
import { findCompanyWorkspaceRoot, resolvePhysicalPath } from '../run-bundle/paths.ts'
import { isInside, lstatEntry } from '../fs/safe-file.ts'
import { canonicalizeGuardToken, hasInvisibleOrBidiChars, sanitizeHostPath } from '../../lib/shared/path-sanitize.ts'
import { RUN_BUNDLE_DIR } from '../../lib/shared/run-bundle-paths.ts'
import { rawSessionHeaderCwd } from '../../lib/shared/session-header.ts'
import { deliveryModeScalarProblem, parseDeliveryMode, validateDeliveryRules } from '../../lib/docs/delivery-check.ts'
import { checkRequirements, numberingMarker, REQ_DOCS, type MotionDoc } from '../../lib/docs/requirements-check.ts'
import { validateProductDocs } from '../../lib/docs/prd-check.ts'
import { BRIEF_ARTIFACT_PATH_RE, checkVerdictText, splitVerdictText, verdictArtifactSha256 } from '../../lib/docs/verdict-hash.ts'
import { formatDeliveryProblems, loadDeliveryRulesForMode } from './delivery-command.ts'
import { buildReqCheckOptions, isCustomLayeredProductType, resolveProductTypeFromTexts, validateProductTypeLayers } from './req-command.ts'
import { companyLogger, recordCompanySessionTrace, type PresentGateTrace } from '../logging/host-observability.ts'
import { errorMessage } from '../../lib/shared/error-message.ts'
import { attachHostToolGuard } from '../shared/tool-guard-attach.ts'

/** 闸门只读这次调用的几件事（结构最小面，测试可直接构造）。 */
export interface GateToolCall {
  readonly name: string
  readonly arguments: unknown
  /** 已解析的当前工作目录（`registerPrdGate` 用 workingDirectory 服务注入；缺省回退 header.cwd）。 */
  readonly cwd?: string
  readonly agent?: {
    readonly session?: {
      readonly header?: {
        readonly cwd?: string
      }
    }
  } | undefined
}

/** 日志最小面（无声吞错改记结构化诊断，BUG-421）。 */
export interface PrdGateLogger {
  readonly warn?: (message: string, ...args: unknown[]) => void
}

/** 注入面（keyless 可测）。 */
export interface PrdGateDeps {
  readonly check: typeof validateProductDocs
  readonly readFile: (companyHome: string, rel: string) => CompanyFileRead
  readonly checkReq?: typeof checkRequirements
  readonly listDrafts?: (companyHome: string, draftsRel: string) => CompanyDraftList
  readonly listQualityLoop?: (companyHome: string, qlRel: string) => CompanyDraftList
  readonly contentDir?: string
  readonly logger?: PrdGateLogger
  readonly onTrace?: (trace: PresentGateTrace) => void
  /** 公司语言选择器（BUG-714）：deny 回执全随语言；缺省中文。 */
  readonly text?: (zh: string, en: string) => string
}

const META_TO_FILL_RE = /\bto-fill\b/iu
const META_PLACEHOLDER_ANGLE_RE = /<([^>\n]+)>/gu
const FULLWIDTH_PIPE = String.fromCharCode(0xff5c)
const SAFE_HTML_TAGS: ReadonlySet<string> = new Set([
  'a', 'b', 'br', 'code', 'details', 'em', 'hr', 'i', 'kbd', 'li', 'ol', 'p', 'pre', 'small', 'span', 'strong', 'sub', 'summary', 'sup', 'ul',
])
const VERDICT_FILE_RE = /^verdict-r(\d+)\.md$/u
const FINDING_LINE_RE = /^\s*[-*]\s*(F\d+)\s*(?:\[([^\]]+)\])?\s*(?:\[([^\]]+)\])?/u
const DISPOSITION_ROW_RE = /^\|\s*`?(F\d+)\b[^|]*\|\s*[*`]*([a-z]+)[*`]*\s*\|\s*([^|\n]*)(?:\||$)/iu

/** Detect template placeholders (`to-fill` or `<...>` template tokens) left unfilled in `meta.md`. */
export function metaPlaceholderIssues(metaText: string): readonly string[] {
  const hits: string[] = []
  const withoutComments = metaText.replace(/<!--[\s\S]*?-->/gu, '')
  let inFence = false
  for (const rawLine of withoutComments.split('\n')) {
    const trimmed = rawLine.trim()
    if (/^`{3,}|^~{3,}/u.test(trimmed)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    if (META_TO_FILL_RE.test(rawLine)) {
      hits.push(`unfilled "to-fill" placeholder: ${trimmed.slice(0, 80)}`)
      continue
    }
    META_PLACEHOLDER_ANGLE_RE.lastIndex = 0
    for (const match of rawLine.matchAll(META_PLACEHOLDER_ANGLE_RE)) {
      const inner = (match[1] ?? '').trim()
      if (inner === '') continue
      const firstToken = inner.split(/\s+/u)[0] ?? ''
      if (SAFE_HTML_TAGS.has(firstToken) || /^[a-z]+:\/\//iu.test(inner) || /^\/[a-z]/u.test(inner)) continue
      const isLowerPlaceholder = /^[a-z][a-z0-9_-]{1,}(?:\s+[^>\n]+)?$/u.test(inner)
      const isEnumPlaceholder = inner.includes(FULLWIDTH_PIPE) || /^(?:YYYY-MM-DD\b|CEO\+|MRD,\s*StRS\b|X\s+minutes\b)/u.test(inner)
      if (isLowerPlaceholder || isEnumPlaceholder) {
        hits.push(`unfilled template placeholder <${inner}>`)
      }
    }
  }
  return hits
}

function sha256Utf8(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

function sha256NormalizedVerdict(normalizedBody: string): string {
  return sha256Utf8(normalizedBody)
}

function collectDisposedIds(dispositionsText: string, resolved: Set<string>): void {
  for (const line of dispositionsText.split('\n')) {
    const match = DISPOSITION_ROW_RE.exec(line.trim())
    if (match === null) continue
    const id = match[1] ?? ''
    const action = (match[2] ?? '').toLowerCase()
    const note = (match[3] ?? '').trim()
    if ((action === 'fixed' || action === 'rebut') && note !== '') resolved.add(id)
  }
}

function unresolvedVerdictBlockers(verdictBody: string, resolved: ReadonlySet<string>): readonly string[] {
  const blockers: string[] = []
  for (const line of verdictBody.split('\n')) {
    const match = FINDING_LINE_RE.exec(line)
    if (match === null) continue
    const id = match[1] ?? ''
    const tags = [match[2] ?? '', match[3] ?? '']
    if (id !== '' && tags.some(tag => /^blocker$/iu.test(tag))) blockers.push(id)
  }
  return blockers.filter(id => !resolved.has(id))
}

function resolveArtifactRelInsideDeliverable(
  slug: string,
  base: string,
  rawArtifactRel: string,
): { readonly ok: true; readonly rel: string } | { readonly ok: false; readonly reason: string } {
  const candidate = rawArtifactRel.startsWith(`${RUN_BUNDLE_DIR}/`)
    ? rawArtifactRel.slice(RUN_BUNDLE_DIR.length + 1)
    : join(base, rawArtifactRel)
  try {
    const { segments } = resolveCompanySegments(candidate, { allowRoot: false, stripCompanyPrefix: false })
    if (segments[0] !== 'deliverables' || segments[1] !== slug || segments.length < 3) {
      return { ok: false, reason: `artifact path "${rawArtifactRel}" escapes deliverables/${slug}/` }
    }
    return { ok: true, rel: segments.join('/') }
  } catch (error) {
    return { ok: false, reason: `artifact path "${rawArtifactRel}" is invalid (${errorMessage(error)})` }
  }
}

function checkQualityLoopDirectory(
  companyRoot: string,
  slug: string,
  base: string,
  deps: PrdGateDeps,
): { readonly kind: 'ok' } | { readonly kind: 'unsafe'; readonly file: string; readonly reason: string } | { readonly kind: 'errors'; readonly errors: readonly string[] } {
  if (deps.listQualityLoop === undefined) return { kind: 'ok' }
  const qlRel = join(base, 'quality-loop')
  const listed = deps.listQualityLoop(companyRoot, qlRel)
  if (listed.kind === 'missing') return { kind: 'ok' }
  if (listed.kind === 'unsafe') return { kind: 'unsafe', file: 'quality-loop', reason: listed.reason }

  const verdicts = listed.files
    .map(file => ({ file, match: VERDICT_FILE_RE.exec(file) }))
    .filter((entry): entry is { file: string; match: RegExpExecArray } => entry.match !== null)
    .map(entry => ({ file: entry.file, round: Number(entry.match[1]) }))
    .sort((a, b) => a.round - b.round)
  if (verdicts.length === 0) return { kind: 'ok' }

  const errors: string[] = []
  let briefArtifactRel: string | undefined
  const briefRead = deps.readFile(companyRoot, join(qlRel, 'brief.md'))
  if (briefRead.kind === 'unsafe') return { kind: 'unsafe', file: 'quality-loop/brief.md', reason: briefRead.reason }
  if (briefRead.kind === 'text') {
    const match = BRIEF_ARTIFACT_PATH_RE.exec(briefRead.text)
    if (match?.[1] !== undefined && match[1].trim() !== '') briefArtifactRel = match[1].trim()
  }

  const latestIndex = verdicts.length - 1
  const resolvedBlockers = new Set<string>()
  let latestRound: { readonly file: string; readonly round: number; readonly body: string } | undefined
  for (const [i, entry] of verdicts.entries()) {
    const isLatest = i === latestIndex
    const rel = join(qlRel, entry.file)
    const read = deps.readFile(companyRoot, rel)
    if (read.kind === 'unsafe') return { kind: 'unsafe', file: `quality-loop/${entry.file}`, reason: read.reason }
    if (read.kind === 'missing') continue
    const dispFile = `dispositions-r${String(entry.round)}.md`
    const dispRead = deps.readFile(companyRoot, join(qlRel, dispFile))
    if (dispRead.kind === 'unsafe') return { kind: 'unsafe', file: `quality-loop/${dispFile}`, reason: dispRead.reason }
    if (dispRead.kind === 'text') collectDisposedIds(dispRead.text, resolvedBlockers)
    try {
      const split = splitVerdictText(read.text)
      if (isLatest) latestRound = { file: entry.file, round: entry.round, body: split.body }
      const declaredArtifactSha = verdictArtifactSha256(split.fields)
      let expectedArtifactSha: string | undefined
      if (isLatest && declaredArtifactSha !== null) {
        const artifactRel = split.fields.artifact?.trim() || briefArtifactRel || 'final.md'
        const resolved = resolveArtifactRelInsideDeliverable(slug, base, artifactRel)
        if (!resolved.ok) return { kind: 'unsafe', file: artifactRel, reason: resolved.reason }
        const artRead = deps.readFile(companyRoot, resolved.rel)
        if (artRead.kind === 'unsafe') return { kind: 'unsafe', file: artifactRel, reason: artRead.reason }
        if (artRead.kind === 'missing') {
          errors.push(`quality-loop/${entry.file}: artifact-sha256 declared but target artifact "${artifactRel}" is missing`)
        } else {
          expectedArtifactSha = sha256Utf8(artRead.text)
        }
      }
      const checked = checkVerdictText(
        read.text,
        sha256NormalizedVerdict,
        expectedArtifactSha === undefined ? undefined : { artifactSha256: expectedArtifactSha },
      )
      if (!checked.ok) {
        if (checked.actual !== checked.expected) {
          errors.push(`quality-loop/${entry.file}: body-sha256 mismatch (re-run quality_loop_verdict_hash)`)
        } else {
          errors.push(`quality-loop/${entry.file}: artifact-sha256 mismatch (artifact modified after verdict)`)
        }
      }
    } catch (error) {
      errors.push(`quality-loop/${entry.file}: invalid verdict header (${errorMessage(error)})`)
    }
  }

  if (latestRound !== undefined) {
    const unresolved = unresolvedVerdictBlockers(latestRound.body, resolvedBlockers)
    if (unresolved.length > 0) {
      errors.push(
        `quality-loop/${latestRound.file}: unresolved blocker(s) ${unresolved.join(', ')} `
        + `(require fixed/rebut in dispositions-r${String(latestRound.round)}.md)`,
      )
    }
  }
  return errors.length === 0 ? { kind: 'ok' } : { kind: 'errors', errors }
}

/** 从 present 的参数里取文件路径（schema = `files: [{ path, description? }]`）。 */
function presentedPaths(args: unknown): readonly string[] {
  if (typeof args !== 'object' || args === null) return []
  const files = (args as { files?: unknown }).files
  if (!Array.isArray(files)) return []
  return files
    .map(file => (typeof file === 'object' && file !== null ? (file as { path?: unknown }).path : undefined))
    .filter((path): path is string => typeof path === 'string' && path.trim() !== '')
}

type DeliverablePathInspection =
  | { readonly kind: 'non-deliverable' }
  | { readonly kind: 'missing-cwd' }
  | { readonly kind: 'unsafe'; readonly slug: string; readonly reason: string }
  | {
    readonly kind: 'target'
    readonly slug: string
    readonly dir: string
    readonly companyRoot: string
    readonly relInsideCompany: string
  }

const canonicalSegmentLower = (part: string): string => canonicalizeGuardToken(part).toLowerCase()

function inspectLexicalDeliverablePath(path: string, cwd: string | undefined): DeliverablePathInspection {
  if (hasInvisibleOrBidiChars(path)) {
    return {
      kind: 'unsafe',
      slug: 'deliverables',
      reason: 'Deliverable path contains disallowed invisible or Unicode bidirectional control characters.',
    }
  }
  const normPath = path.replaceAll('\\', '/').replace(/\/+/g, '/')
  const isAbs = normPath.startsWith('/') || /^[A-Za-z]:\//.test(normPath)
  const rawNonEmpty = normPath.split('/').filter(part => part !== '' && part !== '.')
  const rawCompanyIndexes = rawNonEmpty.flatMap((part, idx) => canonicalSegmentLower(part) === RUN_BUNDLE_DIR ? [idx] : [])
  const rawDeliverableIndex = rawCompanyIndexes.find((idx) => {
    const next = canonicalSegmentLower(rawNonEmpty[idx + 1] ?? '')
    return next === 'deliverables' || next === 'deliverables-archive'
  })
  const rawCompanyIndex = rawDeliverableIndex ?? (rawCompanyIndexes.at(-1) ?? -1)
  const rawNext = canonicalSegmentLower(rawNonEmpty[rawCompanyIndex + 1] ?? '')
  const mentionsDeliverables = rawCompanyIndex !== -1 && (rawNext === 'deliverables' || rawNext === 'deliverables-archive')
  const rawSlugHint = mentionsDeliverables ? (rawNonEmpty[rawCompanyIndex + 2] ?? rawNext) : 'deliverables'

  let combined: string
  if (isAbs) {
    combined = normPath
  } else if (cwd === undefined) {
    return mentionsDeliverables ? { kind: 'missing-cwd' } : { kind: 'non-deliverable' }
  } else {
    combined = `${cwd.replaceAll('\\', '/').replace(/\/+$/, '')}/${normPath}`
  }
  const rootMatch = /^(\/|[A-Za-z]:\/)/.exec(combined)
  if (rootMatch === null) {
    return mentionsDeliverables ? { kind: 'missing-cwd' } : { kind: 'non-deliverable' }
  }
  const rootPrefix = rootMatch[0]
  const rawParts = combined.slice(rootPrefix.length).split('/')
  // BUG-1089：扫描路径内全部 `.dsh-company` 段，避免祖先同名或尾部诱饵 `.dsh-company` 绕过门禁。
  const companyIndexes = rawParts.flatMap((part, idx) => canonicalSegmentLower(part) === RUN_BUNDLE_DIR ? [idx] : [])
  const deliverableCompanyIndex = companyIndexes.find((idx) => {
    const after = rawParts.slice(idx + 1).filter(part => part !== '' && part !== '.')
    const first = canonicalSegmentLower(after[0] ?? '')
    return first === 'deliverables' || first === 'deliverables-archive'
  })
  const companyIndex = deliverableCompanyIndex ?? (companyIndexes.at(-1) ?? -1)
  if (companyIndex === -1) return { kind: 'non-deliverable' }

  const afterParts = rawParts.slice(companyIndex + 1)
  const afterNonEmpty = afterParts.filter(part => part !== '' && part !== '.')
  const afterFirst = canonicalSegmentLower(afterNonEmpty[0] ?? '')
  const combinedMentionsDeliverables = mentionsDeliverables || afterFirst === 'deliverables' || afterFirst === 'deliverables-archive'
  const slugHint = (afterFirst === 'deliverables' || afterFirst === 'deliverables-archive') && afterNonEmpty[1] !== undefined && afterNonEmpty[1] !== '..'
    ? afterNonEmpty[1]
    : rawSlugHint
  const relInsideCompany = afterParts.join('/')

  const preSegments: string[] = []
  for (const part of rawParts.slice(0, companyIndex)) {
    if (part === '' || part === '.') continue
    if (part === '..') {
      if (preSegments.length > 0) {
        const prefixOnDisk = `${rootPrefix}${preSegments.join('/')}`
        const poppedName = preSegments.pop() as string
        try {
          const stat = lstatEntry(prefixOnDisk, { propagateErrors: true })
          if (stat !== null && (stat.isSymbolicLink() || !stat.isDirectory())) {
            return combinedMentionsDeliverables
              ? {
                kind: 'unsafe',
                slug: slugHint,
                reason: stat.isSymbolicLink()
                  ? `路径前缀段含符号链接目录回退（${poppedName}/..），OS 路径消解与词法路径不一致`
                  : `路径前缀段不是目录（${poppedName}/..）`,
              }
              : { kind: 'non-deliverable' }
          }
        } catch {
          return combinedMentionsDeliverables
            ? { kind: 'unsafe', slug: slugHint, reason: `无法校验路径前缀段（${poppedName}）` }
            : { kind: 'non-deliverable' }
        }
      }
      continue
    }
    preSegments.push(part)
  }
  const companyRoot = `${rootPrefix}${preSegments.join('/')}${preSegments.length > 0 ? '/' : ''}${RUN_BUNDLE_DIR}`

  let segments: readonly string[]
  try {
    segments = resolveCompanySegments(relInsideCompany, { allowRoot: false, stripCompanyPrefix: false }).segments
  } catch (error) {
    return combinedMentionsDeliverables
      ? { kind: 'unsafe', slug: slugHint, reason: errorMessage(error) }
      : { kind: 'non-deliverable' }
  }
  const firstSegment = canonicalSegmentLower(segments[0] ?? '')
  if (firstSegment === 'deliverables-archive') {
    const archSlug = segments[1] !== undefined && segments[1] !== '' ? segments[1] : 'deliverables-archive'
    return {
      kind: 'unsafe',
      slug: archSlug,
      reason: 'Presenting deliverables-archive is blocked; present a validated live deliverable instead.',
    }
  }
  if (firstSegment !== 'deliverables') {
    return combinedMentionsDeliverables
      ? { kind: 'unsafe', slug: slugHint, reason: '交付物路径经由 `..` 回退出了 deliverables 目录' }
      : { kind: 'non-deliverable' }
  }
  const slug = segments[1]
  if (slug === undefined || slug === '') {
    return { kind: 'unsafe', slug: 'deliverables', reason: '交付物路径缺少 <slug> 目录或回退到了 deliverables 根' }
  }
  return {
    kind: 'target',
    slug,
    dir: `${companyRoot}/deliverables/${slug}`,
    companyRoot,
    relInsideCompany,
  }
}

function inspectDeliverablePath(path: string, cwd: string | undefined): DeliverablePathInspection {
  const lexical = inspectLexicalDeliverablePath(path, cwd)
  if (lexical.kind !== 'non-deliverable') return lexical
  const normPath = path.replaceAll('\\', '/')
  const isAbs = normPath.startsWith('/') || /^[A-Za-z]:\//.test(normPath)
  if (!isAbs && cwd === undefined) return lexical
  // BUG-528：tool-present 经 fs.resolve 解引用目录/文件软链并落账；当词法路径未命中 .dsh-company 时，
  // 还原物理解引用路径再判，防止工作区内软链绕过交付闸门。
  const physical = resolvePhysicalPath(path, cwd ?? '/')
  const physInspected = inspectLexicalDeliverablePath(physical, undefined)
  if (physInspected.kind === 'non-deliverable') return lexical
  const anchorBase = cwd === undefined ? undefined : (findCompanyWorkspaceRoot(cwd, false) ?? resolvePhysicalPath('.', cwd))
  if (anchorBase !== undefined && !isInside(anchorBase, physical)) {
    const slug = physInspected.kind === 'target' || physInspected.kind === 'unsafe' ? physInspected.slug : 'deliverables'
    return { kind: 'unsafe', slug, reason: '交付物路径经由符号链接逃出了当前工作区' }
  }
  return physInspected
}

/** 从呈现路径里解出 `<workspace>/.dsh-company/deliverables/<slug>`；不是公司的成品路径 → undefined。 */
export function deliverableOf(
  path: string,
  cwd: string | undefined,
): { readonly slug: string; readonly dir: string; readonly companyRoot: string } | undefined {
  const inspected = inspectDeliverablePath(path, cwd)
  if (inspected.kind !== 'target') return undefined
  return { slug: inspected.slug, dir: inspected.dir, companyRoot: inspected.companyRoot }
}

const CJK_TEXT_RE = /[\u3400-\u9fff]/u

/** 形状挡住校验：不能当旧动议跳过，也不把读者指向内容缺失。 */
function denyShape(
  slug: string,
  name: string,
  detail: string,
  tr: (zh: string, en: string) => string,
  lang: 'zh' | 'en',
): PreToolDecision {
  // 先剔主机前缀（BUG-714：来源串可能带绝对路径），再按语言决定是否用中性英文兜底。
  /** 匿名异常细节仅通过 `sanitizeHostPath` 剔除宿主机路径后拼进文案。 */
  const redacted = sanitizeHostPath(detail)
  const safeDetail = lang === 'en' && CJK_TEXT_RE.test(redacted) ? 'structural problem' : redacted
  return {
    kind: 'deny',
    reason: tr(
      `交付前 PRD 校验被文件形状挡住（${slug}）：${name} ${safeDetail}。\n闸门只读公司盘内的普通文件（不跟随 symlink、不越出 .dsh-company）；把文件放回公司盘内并换成普通文件后重试。`,
      `Pre-present check blocked by an unsafe file shape (${slug}): ${name} ${safeDetail}.\nThe gate only reads plain files inside the company workspace (no symlinks, no paths outside .dsh-company); move the file back inside the workspace as a plain file and retry.`,
    ),
  }
}

/**
 * 对一次工具调用做闸门判断（纯函数，便于 keyless 直测）。
 * @returns deny 决定；undefined = 放行。
 */
export function gateToolCall(exec: GateToolCall, deps: PrdGateDeps): PreToolDecision | undefined {
  if (exec.name !== 'present') return undefined
  const startedAt = Date.now()
  const emit = (trace: Omit<PresentGateTrace, 'durationMs'>): void => {
    deps.onTrace?.({ ...trace, durationMs: Math.max(0, Date.now() - startedAt) })
  }
  const deny = (
    decision: PreToolDecision,
    meta: { readonly slug?: string; readonly reason?: string; readonly errorsCount?: number },
  ): PreToolDecision => {
    emit({
      outcome: 'deny',
      ...(meta.slug === undefined ? {} : { slug: meta.slug }),
      ...(meta.reason === undefined ? {} : { reason: meta.reason }),
      ...(meta.errorsCount === undefined ? {} : { errorsCount: meta.errorsCount }),
    })
    return decision
  }
  const tr = deps.text ?? ((zh: string): string => zh)
  const lang: 'zh' | 'en' = tr('zh', 'en') === 'en' ? 'en' : 'zh'
  const localizeDetail = (value: string): string => (lang === 'en' && CJK_TEXT_RE.test(value) ? 'validation problem' : value)
  const cwd = exec.cwd ?? rawSessionHeaderCwd(exec.agent?.session)
  // BUG-703：同一 slug 可以出现在不同公司盘/归档根；去重键必须带盘根，否则第二份（可能是红）从不校验。
  const seen = new Set<string>()
  let checkedTargets = 0
  let lastSlug: string | undefined
  let skipReason: string | undefined
  for (const path of presentedPaths(exec.arguments)) {
    const inspected = inspectDeliverablePath(path, cwd)
    if (inspected.kind === 'non-deliverable') continue
    if (inspected.kind === 'missing-cwd') {
      // 相对路径 + 公司成品形状但拿不到 cwd：旧行为是静默跳过（BUG-155），现在必须说清楚。
      return deny({
        kind: 'deny',
        reason: tr(
          `present 的路径 ${path} 是相对路径，但本次调用解析不到工作目录。\n改用绝对路径 present，或先 cd 到项目目录再试。`,
          `The presented path ${path} is relative but this call has no resolvable working directory.\nPresent an absolute path, or cd into the project directory first.`,
        ),
      }, { reason: 'missing-cwd', errorsCount: 1 })
    }
    if (inspected.kind === 'unsafe') return deny(denyShape(inspected.slug, sanitizeHostPath(path), inspected.reason, tr, lang), { slug: inspected.slug, reason: 'unsafe-path', errorsCount: 1 })
    try {
      verifyCompanySubpathAt(inspected.companyRoot, inspected.relInsideCompany, lang)
    } catch (error) {
      return deny(denyShape(inspected.slug, sanitizeHostPath(path), errorMessage(error), tr, lang), { slug: inspected.slug, reason: 'unsafe-subpath', errorsCount: 1 })
    }
    const target = inspected
    const targetKey = `${target.companyRoot}\u0000${target.slug}`
    if (seen.has(targetKey)) continue
    seen.add(targetKey)
    lastSlug = target.slug
    const base = join('deliverables', target.slug)
    const meta = deps.readFile(target.companyRoot, join(base, 'meta.md'))
    if (meta.kind === 'unsafe') return deny(denyShape(target.slug, 'meta.md', meta.reason, tr, lang), { slug: target.slug, reason: 'unsafe-meta', errorsCount: 1 })
    if (meta.kind === 'missing') {
      const misplacedMeta = deps.readFile(target.companyRoot, join(base, 'drafts/meta.md'))
      if (misplacedMeta.kind === 'unsafe') return deny(denyShape(target.slug, 'drafts/meta.md', misplacedMeta.reason, tr, lang), { slug: target.slug, reason: 'unsafe-drafts-meta', errorsCount: 1 })
      if (misplacedMeta.kind === 'text') {
        return deny({
          kind: 'deny',
          reason: tr(
            `交付前校验未过（${target.slug}）：meta.md 错放在 drafts/meta.md；先移到 ${base}/meta.md 再 present。`,
            `Pre-present check failed (${target.slug}): meta.md is misplaced at drafts/meta.md; move it to ${base}/meta.md before present.`,
          ),
        }, { slug: target.slug, reason: 'misplaced-meta', errorsCount: 1 })
      }
      const mrdAt = deps.readFile(target.companyRoot, join(base, 'drafts/mrd.md'))
      const prdAt = deps.readFile(target.companyRoot, join(base, 'drafts/prd.md'))
      if (mrdAt.kind === 'unsafe') return deny(denyShape(target.slug, 'drafts/mrd.md', mrdAt.reason, tr, lang), { slug: target.slug, reason: 'unsafe-mrd', errorsCount: 1 })
      if (prdAt.kind === 'unsafe') return deny(denyShape(target.slug, 'drafts/prd.md', prdAt.reason, tr, lang), { slug: target.slug, reason: 'unsafe-prd', errorsCount: 1 })
      if (mrdAt.kind === 'text' && prdAt.kind === 'text') {
        return deny({
          kind: 'deny',
          reason: tr(
            `交付前校验未过（${target.slug}）：drafts/mrd.md 与 drafts/prd.md 都存在，但交付目录根 ${base}/meta.md 缺失。`,
            `Pre-present check failed (${target.slug}): drafts/mrd.md and drafts/prd.md both exist but root ${base}/meta.md is missing.`,
          ),
        }, { slug: target.slug, reason: 'missing-root-meta', errorsCount: 1 })
      }
      skipReason ??= 'no-meta'
      continue
    }

    const placeholderErrors = metaPlaceholderIssues(meta.text)
    if (placeholderErrors.length > 0) {
      const shown = placeholderErrors.slice(0, 8)
      return deny({
        kind: 'deny',
        reason: `Pre-present check failed (${target.slug}): meta.md still contains unfilled template placeholders:\n- ${shown.join('\n- ')}\nFill in meta.md before present.`,
      }, { slug: target.slug, reason: 'meta-placeholders', errorsCount: placeholderErrors.length })
    }

    const qlCheck = checkQualityLoopDirectory(target.companyRoot, target.slug, base, deps)
    if (qlCheck.kind === 'unsafe') {
      return deny(denyShape(target.slug, qlCheck.file, qlCheck.reason, tr, lang), { slug: target.slug, reason: 'unsafe-quality-loop', errorsCount: 1 })
    }
    if (qlCheck.kind === 'errors') {
      const shown = qlCheck.errors.slice(0, 8)
      return deny({
        kind: 'deny',
        reason: `Pre-present quality-loop check failed (${target.slug}):\n- ${shown.join('\n- ')}\nFix quality-loop verdict hashes and blocker dispositions before present.`,
      }, { slug: target.slug, reason: 'quality-loop-failed', errorsCount: qlCheck.errors.length })
    }

    const deliveryErrors: string[] = []
    const deliveryModeProblem = deliveryModeScalarProblem(meta.text)
    if (deliveryModeProblem !== null) {
      deliveryErrors.push(tr(
        `meta 的 deliveryMode 标量语法错误（${deliveryModeProblem}）`,
        `meta deliveryMode scalar syntax error (${deliveryModeProblem})`,
      ))
    }
    const mode = parseDeliveryMode(meta.text)
    if (mode !== 'productized' && deps.contentDir !== undefined) {
      const loaded = loadDeliveryRulesForMode(deps.contentDir, mode)
      if (!loaded.ok) {
        deliveryErrors.push(loaded.message)
      } else {
        const checked = validateDeliveryRules(loaded.rules, rel => deps.readFile(target.companyRoot, join(base, rel)))
        const badPath = checked.unsafePaths[0]
        if (badPath !== undefined) {
          return deny(denyShape(target.slug, badPath.file, badPath.reason, tr, lang), { slug: target.slug, reason: 'unsafe-delivery-file', errorsCount: 1 })
        }
        if (!checked.ok) deliveryErrors.push(...formatDeliveryProblems(checked.problems))
      }
    }

    const numbering = numberingMarker(meta.text)
    if (!numbering.declared) {
      if (deliveryErrors.length === 0) {
        skipReason ??= 'no-numbering'
        continue
      }
      const shown = deliveryErrors.slice(0, 12)
      const more = deliveryErrors.length > shown.length ? `\n- ... (+${deliveryErrors.length - shown.length} more; run /delivery check ${target.slug})` : ''
      return deny({
        kind: 'deny',
        reason: tr(
          `交付前 /delivery 校验未过（${target.slug}）：\n- ${shown.map(localizeDetail).join('\n- ')}${more}\n`
            + `先跑 \`/delivery check ${target.slug}\` 补齐必需文档再 present。`,
          `Pre-present delivery check failed (${target.slug}):\n- ${shown.map(localizeDetail).join('\n- ')}${more}\n`
            + `Run \`/delivery check ${target.slug}\` and complete required documents before present.`,
        ),
      }, { slug: target.slug, reason: 'delivery-check-failed', errorsCount: deliveryErrors.length })
    }
    if (!numbering.valid) {
      return deny({
        kind: 'deny',
        reason: tr(
          `交付前 PRD 校验无法开始：${target.slug} 的 meta.numbering=${JSON.stringify(numbering.value)} 不在词表（只认 identity）。\n`
            + `修 meta.md 的 numbering（新动议写 \`identity\`；旧动议整行删除），再跑 \`/req check ${target.slug}\` 与 \`/prd check ${target.slug}\`。`,
          `Pre-present PRD check cannot start: meta.numbering=${JSON.stringify(numbering.value)} for ${target.slug} is not in the vocabulary (only identity).\n`
            + `Fix numbering in meta.md (new motions use \`identity\`; legacy motions delete the line), then run \`/req check ${target.slug}\` and \`/prd check ${target.slug}\`.`,
        ),
      }, { slug: target.slug, reason: 'invalid-numbering', errorsCount: 1 })
    }

    const mrd = deps.readFile(target.companyRoot, join(base, 'drafts/mrd.md'))
    const prd = deps.readFile(target.companyRoot, join(base, 'drafts/prd.md'))
    for (const [name, read] of [['drafts/mrd.md', mrd], ['drafts/prd.md', prd]] as const) {
      if (read.kind === 'unsafe') return deny(denyShape(target.slug, name, read.reason, tr, lang), { slug: target.slug, reason: 'unsafe-draft', errorsCount: 1 })
    }
    // BUG-702：mrd/prd 放在交付目录根（drafts 为空）是错位，不是「旧动议」。声明 numbering 的动议
    // 必须先按 drafts/ 归位；否则 present 放行而同盘 /prd、/req 报缺文档（判据分叉）。
    for (const name of ['mrd.md', 'prd.md'] as const) {
      const draft = name === 'mrd.md' ? mrd : prd
      if (draft.kind !== 'missing') continue
      const atRoot = deps.readFile(target.companyRoot, join(base, name))
      if (atRoot.kind === 'unsafe') return deny(denyShape(target.slug, name, atRoot.reason, tr, lang), { slug: target.slug, reason: 'unsafe-root-doc', errorsCount: 1 })
      if (atRoot.kind === 'text') {
        return deny({
          kind: 'deny',
          reason: tr(
            `交付前校验未过（${target.slug}）：${name} 错放在 ${base}/${name}；先移到 ${base}/drafts/ 再 present。`,
            `Pre-present check failed (${target.slug}): ${name} is misplaced at ${base}/${name}; move it under ${base}/drafts/ before present.`,
          ),
        }, { slug: target.slug, reason: 'misplaced-draft', errorsCount: 1 })
      }
    }

    const prdErrors: string[] = []
    if (mrd.kind === 'text' && prd.kind === 'text') {
      const prdResult = deps.check(mrd.text, prd.text)
      if (!prdResult.ok) prdErrors.push(...prdResult.errors)
    }

    const reqErrors: string[] = []
    if (deps.checkReq !== undefined) {
      if (deps.listDrafts !== undefined) {
        const listed = deps.listDrafts(target.companyRoot, join(base, 'drafts'))
        if (listed.kind === 'unsafe') return deny(denyShape(target.slug, 'drafts', listed.reason, tr, lang), { slug: target.slug, reason: 'unsafe-drafts-dir', errorsCount: 1 })
      }
      const reqDocs: MotionDoc[] = []
      for (const name of REQ_DOCS) {
        const rel = `drafts/${name}`
        const read = deps.readFile(target.companyRoot, join(base, rel))
        if (read.kind === 'unsafe') return deny(denyShape(target.slug, rel, read.reason, tr, lang), { slug: target.slug, reason: 'unsafe-req-doc', errorsCount: 1 })
        if (read.kind === 'text') reqDocs.push({ rel, text: read.text })
      }
      const companyRead = deps.readFile(target.companyRoot, 'kb/company.md')
      if (companyRead.kind === 'unsafe') {
        return deny(denyShape(target.slug, 'kb/company.md', companyRead.reason, tr, lang), { slug: target.slug, reason: 'unsafe-company-md', errorsCount: 1 })
      }
      const typeResolution = resolveProductTypeFromTexts(
        deps.contentDir,
        meta.text,
        companyRead.kind === 'text' ? companyRead.text : undefined,
      )
      if (typeResolution.error !== null) {
        reqErrors.push(typeResolution.error)
      } else {
        const layerError = validateProductTypeLayers(typeResolution.rules, typeResolution.id, meta.text)
        if (layerError !== null) {
          reqErrors.push(layerError)
        } else if (!isCustomLayeredProductType(typeResolution.rules)) {
          // BUG-702：drafts 为空也要跑 /req 的同一解析（空 docs 由它报缺文档），
          // 不再用 `reqDocs.length > 0` 把整道校验跳过。
          try {
            const reqResult = deps.checkReq(
              { meta: { rel: 'meta.md', text: meta.text }, docs: reqDocs },
              buildReqCheckOptions(typeResolution.rules),
            )
            if (!reqResult.ok) reqErrors.push(...reqResult.errors)
          } catch (error) {
            const msg = sanitizeHostPath(error instanceof Error ? error.message : String(error))
            deps.logger?.warn?.(`prd-gate: req check failed slug=${target.slug} error=${msg}`)
            reqErrors.push(`/req check failed (${msg})`)
          }
        }
      }
    }

    checkedTargets += 1
    const allErrors = [...prdErrors, ...reqErrors, ...deliveryErrors]
    if (allErrors.length === 0) continue
    const shown = allErrors.slice(0, 12)
    const cmds = [
      ...(prdErrors.length > 0 ? [`/prd check ${target.slug}`] : []),
      ...(reqErrors.length > 0 ? [`/req check ${target.slug}`] : []),
      ...(deliveryErrors.length > 0 ? [`/delivery check ${target.slug}`] : []),
    ]
    const prdOnly = prdErrors.length > 0 && reqErrors.length === 0 && deliveryErrors.length === 0
    const more = allErrors.length > shown.length ? `\n- ... (+${String(allErrors.length - shown.length)} more; run ${cmds.join(' / ')})` : ''
    const zhTitle = prdErrors.length > 0 ? `交付前 PRD 校验未过（${target.slug}）：` : `交付前校验未过（${target.slug}）：`
    const enTitle = prdErrors.length > 0 ? `Pre-present PRD check failed (${target.slug}):` : `Pre-present check failed (${target.slug}):`
    const zhFooter = prdOnly
      ? `先跑 \`/prd check ${target.slug}\` 修正再 present；PRD = ### REQ-###（content/templates/prd.md）。`
      : `先跑 ${cmds.map(c => `\`${c}\``).join('、')} 修正再 present。`
    const enFooter = prdOnly
      ? `Run \`/prd check ${target.slug}\` and fix before present; PRD = ### REQ-### (content/templates/prd.md).`
      : `Run ${cmds.map(c => `\`${c}\``).join(', ')} and fix before present.`
    return deny({
      kind: 'deny',
      reason: tr(
        `${zhTitle}\n- ${shown.join('\n- ')}${more}\n${zhFooter}`,
        `${enTitle}\n- ${shown.map(localizeDetail).join('\n- ')}${more}\n${enFooter}`,
      ),
    }, { slug: target.slug, reason: 'validation-failed', errorsCount: allErrors.length })
  }
  if (checkedTargets > 0) {
    emit({ outcome: 'allow', ...(lastSlug === undefined ? {} : { slug: lastSlug }), errorsCount: 0 })
  } else {
    emit({
      outcome: 'skip',
      ...(lastSlug === undefined ? {} : { slug: lastSlug }),
      reason: seen.size === 0 ? 'non-deliverable' : (skipReason ?? 'skipped'),
    })
  }
  return undefined
}

/** workingDirectory 服务的同步读取面（缺失时回退 header.cwd）。 */
interface WorkingDirectorySyncLike {
  readonly get?: (session: unknown) => string
}

interface GuardExecutionLike {
  readonly name: string
  readonly arguments: unknown
  readonly agent?: {
    readonly ctx?: Context
    readonly session?: { readonly header?: { readonly cwd?: string } }
  } | undefined
}

/**
 * 同步读取本次调用应使用的 cwd：与 `present` 同读 working directory projection（`get()` 零 I/O）。
 * @param ctx - host context（服务缺席或抛错时退化 header.cwd）。
 * @param exec - guard 执行载荷。
 * @returns 绝对工作目录；解析不到 → undefined。
 */
function resolveGateCwdSync(ctx: Context, exec: GuardExecutionLike): string | undefined {
  const session = exec.agent?.session
  const headerCwd = rawSessionHeaderCwd(session)
  if (session === undefined) return headerCwd
  const readFrom = (targetCtx: Context | undefined): string | undefined => {
    if (targetCtx === undefined) return undefined
    const lookup = (targetCtx as { get?: (name: string) => unknown }).get
    if (typeof lookup !== 'function') return undefined
    try {
      const service = lookup.call(targetCtx, 'workingDirectory') as WorkingDirectorySyncLike | undefined
      const live = service?.get?.(session)
      return typeof live === 'string' && live.trim() !== '' ? live : undefined
    } catch (error: unknown) {
      console.warn(`[company-pack] prd-gate workingDirectory lookup failed: ${errorMessage(error)}`)
      return undefined
    }
  }
  return readFrom(exec.agent?.ctx) ?? readFrom(ctx) ?? headerCwd
}

/** Build real production `PrdGateDeps` shared by `validate_deliverable`, `close_motion`, and `registerPrdGate`. */
export function buildRealPrdGateDeps(options: {
  readonly contentDir?: string | undefined
  readonly text?: ((zh: string, en: string) => string) | undefined
  readonly readFile?: ((companyHome: string, rel: string) => CompanyFileRead) | undefined
} = {}): PrdGateDeps {
  return {
    check: validateProductDocs,
    readFile: options.readFile ?? readCompanyFileAt,
    checkReq: checkRequirements,
    listDrafts: listCompanyDraftsAt,
    listQualityLoop: listCompanyDraftsAt,
    ...(options.text === undefined ? {} : { text: options.text }),
    ...(options.contentDir === undefined ? {} : { contentDir: options.contentDir }),
  }
}

/** 注册交付闸门（优先同步单调 `ctx.tools.guard()`；自身异常一律 fail-closed 并脱敏提示）。 */
export function registerPrdGate(ctx: Context, overrides: Partial<PrdGateDeps> = {}): void {
  const usesRealReader = overrides.readFile === undefined || overrides.readFile === readCompanyFileAt
  const gateLog = companyLogger(ctx, 'gate')
  const deps: PrdGateDeps = {
    check: validateProductDocs,
    readFile: readCompanyFileAt,
    ...(usesRealReader ? { checkReq: checkRequirements, listDrafts: listCompanyDraftsAt, listQualityLoop: listCompanyDraftsAt } : {}),
    logger: overrides.logger ?? gateLog,
    ...overrides,
  }
  const evaluatePrdGuard = (exec: unknown): string | undefined => {
    const raw = exec as GuardExecutionLike
    if (typeof exec !== 'object' || exec === null || raw.name !== 'present') return undefined
    const startedAt = Date.now()
    let session: { readonly header?: { readonly cwd?: string } } | undefined
    try {
      session = raw.agent?.session
      const cwd = resolveGateCwdSync(ctx, raw)
      const call: GateToolCall = { ...(raw as GateToolCall), ...(cwd === undefined ? {} : { cwd }) }
      const verdict = gateToolCall(call, {
        ...deps,
        onTrace: (trace) => {
          overrides.onTrace?.(trace)
          recordCompanySessionTrace(session, 'plugin:company/present-gate', trace, deps.logger)
          if (trace.outcome === 'deny') {
            gateLog.warn(
              `prd-gate: deny slug=${trace.slug ?? '-'} reason=${trace.reason ?? '-'} errors=${String(trace.errorsCount ?? 0)} (${String(trace.durationMs)}ms)`,
            )
          } else if (trace.outcome === 'allow') {
            gateLog.info(`prd-gate: allow slug=${trace.slug ?? '-'} (${String(trace.durationMs)}ms)`)
          }
        },
      })
      return verdict?.kind === 'deny' ? verdict.reason : undefined
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      recordCompanySessionTrace(session, 'plugin:company/present-gate', {
        outcome: 'error',
        reason: sanitizeHostPath(detail).slice(0, 200),
        durationMs: Math.max(0, Date.now() - startedAt),
      }, deps.logger)
      try {
        deps.logger?.warn?.('prd-gate: unexpected error while gating present', error)
      } catch (logError: unknown) {
        // intentional-fallback: 日志器抛错不得绕过 fail-closed 返回
        process.stderr.write(`company-pack: prd-gate logger failed (${errorMessage(logError)})\n`)
      }
      const tr = deps.text ?? ((zh: string): string => zh)
      return tr(
        '交付前 PRD 校验内部异常，已阻断 present（fail-closed）；请运行 `/prd check` 或查看宿主日志。',
        'Pre-present verification encountered an internal error and blocked present (fail-closed); run `/prd check` or inspect host logs.',
      )
    }
  }

  attachHostToolGuard(ctx, evaluatePrdGuard)
}
