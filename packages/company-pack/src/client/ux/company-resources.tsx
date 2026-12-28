/**
 * Wave W2 自定义 DSH 资源协议（`ctx.resources.register` + `sidebarRightTabs` 按需资源页签）：
 * - `dsh-resource://company-motion/session/<sessionId>/<slug>` → **动议卷宗**（终稿预览/打开、草稿清单、台账与状态、一键复盘培养）；
 * - `dsh-resource://company-role/<roleId>` → **高管档案**（角色宪章摘要、红线权限、近期参与动议、一键以此角色开会/培养）。
 *
 * 注意：两类按需资源页签**不声明 `guide`**，也不写入 `company-tab-registration.ts` 的 `TAB_REGISTRATIONS`，
 * 从而保持右栏引导页清爽 2 静态页签（作战室 / 档案室），且同 URI 重复打开由 DSH 原生去重聚焦与 `keepMounted` 保活。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  Button,
  MarkdownText,
  Tag,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ResourceSnapshot } from '@deepseek-ai/dsh-client-resources/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { ROLE_CANONICAL, ROLE_COPY, ROLE_IDS, type RoleId } from '../../lib/shared/role-copy.ts'
import { isAbortError, warnUnlessAbort, warnUnlessMissingFile } from '../../lib/shared/error-message.ts'

function warnUnexpectedResourceError(
  scope: string,
  signal: AbortSignal,
  error: unknown,
  allowMissing = false,
): void {
  if (isSignalAborted(signal) || isAbortError(error)) return
  if (allowMissing) warnUnlessMissingFile(scope, error)
  else warnUnlessAbort(scope, error)
}
import { emptyBounded, takeBounded, type Bounded } from '../../lib/shared/bounded.ts'
import { safeTypedArray } from '../../lib/shared/guards.ts'
import { RUN_BUNDLE_DIR_RE, RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { parseMotionLedger } from '../../lib/accounting/ledger.ts'
import { collectPendingSources } from '../../lib/presence/pending-sources.ts'
import type { WorkspaceTextRead } from '../contract/cultivation-data.ts'
import { catalogResultLabel, catalogTypeLabel, parseCatalog, resultTone } from '../contract/deliverables-index.ts'
import { CATALOG_READ_LIMIT, LEDGER_READ_LIMIT, MOTION_FINAL_CITATIONS_READ_LIMIT } from '../contract/read-limits.ts'
import { ledgerInline } from '../contract/ledger-helpers.tsx'
import {
  COMPANY_MOTION_PROTOCOL,
  COMPANY_ROLE_PROTOCOL,
  MOTION_TAB_ID,
  ROLE_TAB_ID,
  companyMarkdownLabels,
  companyMotionAddress,
  companyRoleAddress,
  parseCompanyMotionAddress,
  parseCompanyRoleAddress,
  parseCompanyRoleTarget,
} from '../contract/resource-addresses.ts'
import { COMPANY_NS, type CompanyKey, type CompanyT } from '../locales.ts'
import { roleText } from '../roles.ts'
import { registerCompanySlotEntry, type CompanySlotRegistryLike } from '../contract/company-slot-register.ts'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'
import tabIconsCss from '../contract/tab-icons.module.css'
import s from './company-resources.module.css'
import uxSharedCss from './ux-shared.module.css'

export {
  COMPANY_MOTION_PROTOCOL,
  COMPANY_ROLE_PROTOCOL,
  MOTION_TAB_ID,
  ROLE_TAB_ID,
  companyMarkdownLabels,
  companyMotionAddress,
  companyRoleAddress,
  parseCompanyMotionAddress,
  parseCompanyRoleAddress,
  parseCompanyRoleTarget,
}

export interface CompanyMotionDraftEntry {
  readonly name: string
  readonly path: string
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

function renderPartialWarning(
  tokens: readonly ResourceWarningToken[] | undefined,
  fallback: string | null | undefined,
  t: CompanyT,
): string | null {
  if (tokens !== undefined && tokens.length > 0) {
    return tokens.map(token => t(token.key, token.params)).join(' ')
  }
  return fallback != null && fallback !== '' ? fallback : null
}

function bindTabCommandsEffect(
  actions: { readonly bindCommands?: (handlers: { readonly refresh: () => void }) => () => void } | undefined,
  refresh: () => void,
): (() => void) | undefined {
  return actions?.bindCommands?.({ refresh })
}

function clipBoardOf(nav: { readonly clipboard?: Clipboard }): Clipboard | undefined {
  return nav.clipboard
}

function isSignalAborted(signal: { readonly aborted: boolean }): boolean {
  return signal.aborted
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

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface ResourceProtocolMap {
    'company-motion': CompanyMotionResourceData
    'company-role': CompanyRoleResourceData
  }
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

/** BUG-1206：六人扩编（2026-11-05）前的历史五人集 = ROLE_IDS 前五项（不含 CMO）。 */
const HISTORICAL_FIVE_ROLE_IDS: ReadonlySet<RoleId> = new Set(ROLE_IDS.slice(0, 5))
/** 台账参与列的两种集合写法（R2 禁 client 字面 CJK，故用码点）。 */
const ALL_SIX_ROLES_LABEL = String.fromCharCode(0x5168, 0x5458, 0x516d, 0x4eba)
const ALL_FIVE_ROLES_LABEL = String.fromCharCode(0x5168, 0x5458, 0x4e94, 0x4eba)
/** 「全员」类历史写法（如 全员+交叉核对）与「全职能」旧标签（五角色时代）。 */
const ALL_HANDS_PREFIX = String.fromCharCode(0x5168, 0x5458)
const ALL_FUNCTIONS_LABEL = String.fromCharCode(0x5168, 0x804c, 0x80fd)
const LEDGER_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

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
  data: Pick<CompanyMotionResourceData, 'slug' | 'summary' | 'finalPreview'>,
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

export interface MotionDossierInjected {
  readonly openFinal: (sessionId: SessionId, path: string) => void
  readonly openCultivation: (context?: { readonly filePath?: string }) => void
  readonly runCheck?: ((sessionId: SessionId, kind: MotionCheckKind, dir: string) => Promise<MotionCheckOutcome>) | undefined
  readonly readDraftPreview?: ((sessionId: SessionId, path: string, signal: AbortSignal) => Promise<string | null>) | undefined
  readonly requestRevision?: ((sessionId: SessionId, prompt: string) => void) | undefined
  readonly onCopyBrief?: ((text: string) => Promise<void> | void) | undefined
  readonly reloadResource?: ((address: string, signal: AbortSignal) => Promise<ResourceSnapshot<CompanyMotionResourceData>>) | undefined
}

export type MotionDossierTabProps =
  PropsRuntime<'sidebar.right.pane.tab'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<MotionDossierInjected>

const MOTION_CHECKS: ReadonlyArray<{ readonly kind: MotionCheckKind; readonly labelKey: CompanyKey }> = [
  { kind: 'req', labelKey: 'resource.motion.checkReq' },
  { kind: 'prd', labelKey: 'resource.motion.checkPrd' },
  { kind: 'delivery', labelKey: 'resource.motion.checkDelivery' },
]

interface UnifiedCheckItem {
  readonly kind: MotionCheckKind
  readonly outcome: MotionCheckOutcome
}

/** 仅当宿主 baseSnap 内容未变化时沿用手动刷新快照；一旦实时数据变化立即让位给 baseSnap（BUG-990）。 */
function pickFreshSnap<T>(
  refreshedSnap: { readonly address: string; readonly baseKey: string; readonly snap: T } | null,
  address: string,
  baseKey: string,
  baseSnap: T,
): T {
  return refreshedSnap !== null && refreshedSnap.address === address && refreshedSnap.baseKey === baseKey
    ? refreshedSnap.snap
    : baseSnap
}

/** Shared refreshable-snapshot hook for company resource tabs (preserves BUG-990 live-snap precedence). */
function useRefreshableResource<T>({
  address,
  baseSnap,
  reloadResource,
  tabActions,
  warnScope,
  onAddressChange,
  onBeforeRefresh,
}: {
  readonly address: string
  readonly baseSnap: ResourceSnapshot<T>
  readonly reloadResource?: ((address: string, signal: AbortSignal) => Promise<ResourceSnapshot<T>>) | undefined
  readonly tabActions: Parameters<typeof bindTabCommandsEffect>[0]
  readonly warnScope: string
  readonly onAddressChange?: (() => void) | undefined
  readonly onBeforeRefresh?: (() => void) | undefined
}): {
  readonly snap: ResourceSnapshot<T>
  readonly refreshTick: number
  readonly mountedRef: { readonly current: boolean }
} {
  const baseKey = useMemo(() => JSON.stringify(baseSnap), [baseSnap])
  const [refreshedSnap, setRefreshedSnap] = useState<{
    readonly address: string
    readonly snap: ResourceSnapshot<T>
    readonly baseKey: string
  } | null>(null)
  const [refreshTick, setRefreshTick] = useState(0)
  const mountedRef = useRef(true)
  const refreshAbortRef = useRef<AbortController | null>(null)
  const onAddressChangeRef = useRef(onAddressChange)
  const onBeforeRefreshRef = useRef(onBeforeRefresh)
  onAddressChangeRef.current = onAddressChange
  onBeforeRefreshRef.current = onBeforeRefresh
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      refreshAbortRef.current?.abort()
    }
  }, [])
  useEffect(() => {
    refreshAbortRef.current?.abort()
    refreshAbortRef.current = null
    setRefreshedSnap(null)
    onAddressChangeRef.current?.()
  }, [address])
  const handleRefresh = useCallback(() => {
    refreshAbortRef.current?.abort()
    refreshAbortRef.current = null
    onBeforeRefreshRef.current?.()
    setRefreshTick(v => v + 1)
    if (typeof reloadResource !== 'function') return
    const controller = new AbortController()
    refreshAbortRef.current = controller
    void reloadResource(address, controller.signal)
      .then((nextSnap) => {
        if (controller.signal.aborted || !mountedRef.current) return
        setRefreshedSnap({ address, snap: nextSnap, baseKey })
      })
      .catch((error: unknown) => {
        // intentional-fallback: manual refresh failure preserves last live resource snapshot.
        warnUnlessAbort(warnScope, error)
      })
  }, [address, reloadResource, baseKey, warnScope])
  useEffect(() => bindTabCommandsEffect(tabActions, handleRefresh), [tabActions, handleRefresh])
  return { snap: pickFreshSnap(refreshedSnap, address, baseKey, baseSnap), refreshTick, mountedRef }
}

/** 动议卷宗右栏页签体（V6.5 Slice 3：置顶一分钟摘要、数字溯源切稿高亮、一键复制/修订/合一复核、缺料恢复与折叠技术元信息）。 */
export function MotionDossierTab({
  useTabInfo,
  useResource,
  openFinal,
  openCultivation,
  runCheck,
  readDraftPreview,
  requestRevision,
  onCopyBrief,
  reloadResource,
  t,
}: MotionDossierTabProps): ReactNode {
  const info = useTabInfo()
  const address = info.tab.contentId
  const baseSnap = useResource<'company-motion'>(address)
  const labels = useMemo(() => companyMarkdownLabels(t), [t])
  const [runningCheck, setRunningCheck] = useState<MotionCheckKind | 'all' | null>(null)
  const [checkState, setCheckState] = useState<{ readonly kind: MotionCheckKind; readonly outcome: MotionCheckOutcome } | null>(null)
  const [unifiedChecks, setUnifiedChecks] = useState<readonly UnifiedCheckItem[] | null>(null)
  const [selectedDoc, setSelectedDoc] = useState<'final' | CompanyMotionDraftEntry | null>(null)
  const [draftCache, setDraftCache] = useState<Readonly<Record<string, string | null>>>({})
  const [loadingDraftPath, setLoadingDraftPath] = useState<string | null>(null)
  const [activeCitation, setActiveCitation] = useState<MotionDraftCitation | null>(null)
  const [copyFeedback, setCopyFeedback] = useState<'idle' | 'copied' | 'failed'>('idle')
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const draftCacheRef = useRef<Readonly<Record<string, string | null>>>({})
  const failedDraftPathsRef = useRef<Set<string>>(new Set())
  const runSeqRef = useRef(0)
  useEffect(() => () => {
    if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
  }, [])
  const resetMotionLocalState = useCallback(() => {
    runSeqRef.current += 1
    if (copyTimerRef.current !== null) {
      clearTimeout(copyTimerRef.current)
      copyTimerRef.current = null
    }
    draftCacheRef.current = {}
    failedDraftPathsRef.current.clear()
    setRunningCheck(null)
    setCheckState(null)
    setUnifiedChecks(null)
    setSelectedDoc(null)
    setDraftCache({})
    setLoadingDraftPath(null)
    setActiveCitation(null)
    setCopyFeedback('idle')
  }, [])
  const clearDraftCacheForRefresh = useCallback(() => {
    draftCacheRef.current = {}
    failedDraftPathsRef.current.clear()
    setDraftCache({})
    setLoadingDraftPath(null)
  }, [])
  const { snap, refreshTick, mountedRef } = useRefreshableResource({
    address,
    baseSnap,
    reloadResource,
    tabActions: info.tab.actions,
    warnScope: 'company:motion-refresh',
    onAddressChange: resetMotionLocalState,
    onBeforeRefresh: clearDraftCacheForRefresh,
  })
  const data = snap.status === 'failed' || snap.status === 'loading' || snap.status === 'none'
    ? undefined
    : snap.value
  const firstDraft = data !== undefined && data.finalPath === null && data.finalPreview === null ? data.drafts[0] : undefined
  const activeDoc: 'final' | CompanyMotionDraftEntry = selectedDoc ?? firstDraft ?? 'final'
  const activeDocPath = activeDoc === 'final' ? null : activeDoc.path
  const ceoDraftEntry = useMemo(
    () => data?.drafts.find(entry => entry.name.toLowerCase() === 'ceo.md'),
    [data],
  )
  const ceoDraftCachedText = ceoDraftEntry === undefined ? undefined : draftCache[ceoDraftEntry.path]
  const citationsResult = useMemo(
    () => (
      data === undefined
        ? emptyBounded<MotionDraftCitation>()
        : extractDraftCitations(data.finalFull ?? data.finalPreview, data.drafts)
    ),
    [data],
  )
  const citations = citationsResult.items
  const pendingSources = useMemo(
    () => (data === undefined ? [] : collectPendingSources({
      result: data.result,
      summary: data.summary,
      // BUG-1220：与 citations 同源——final 全文里（240 行之后）的 pending-sources 也必须被读到。
      markdown: [data.finalFull ?? data.finalPreview, ceoDraftCachedText].filter((v): v is string => typeof v === 'string' && v.trim() !== '').join('\n\n') || undefined,
    })),
    [data, ceoDraftCachedText],
  )

  useEffect(() => {
    if (data == null || ceoDraftEntry === undefined || typeof readDraftPreview !== 'function') return
    if (ceoDraftEntry.path === activeDocPath) return
    if (ceoDraftEntry.path in draftCacheRef.current || failedDraftPathsRef.current.has(ceoDraftEntry.path)) return
    const controller = new AbortController()
    const targetPath = ceoDraftEntry.path
    void readDraftPreview(data.sessionId, targetPath, controller.signal)
      .then((text) => {
        if (controller.signal.aborted || !mountedRef.current) return
        if (text === null) {
          failedDraftPathsRef.current.add(targetPath)
        }
        draftCacheRef.current = targetPath in draftCacheRef.current
          ? draftCacheRef.current
          : { ...draftCacheRef.current, [targetPath]: text }
        setDraftCache(draftCacheRef.current)
      })
      .catch((error: unknown) => {
        // intentional-fallback: ceo.md 缺料扫描可选，失败后记入 ref 避免重复重发。
        if (!controller.signal.aborted) {
          warnUnexpectedResourceError(`company:optional ceo.md (${targetPath})`, controller.signal, error, true)
          failedDraftPathsRef.current.add(targetPath)
        }
      })
    return () => { controller.abort() }
  }, [ceoDraftEntry, activeDocPath, data, readDraftPreview, refreshTick, mountedRef])

  useEffect(() => {
    if (data == null || activeDocPath === null || typeof readDraftPreview !== 'function') {
      setLoadingDraftPath(null)
      return
    }
    if (activeDocPath in draftCacheRef.current || failedDraftPathsRef.current.has(activeDocPath)) {
      setLoadingDraftPath(null)
      return
    }
    const controller = new AbortController()
    const targetPath = activeDocPath
    setLoadingDraftPath(targetPath)
    void readDraftPreview(data.sessionId, targetPath, controller.signal)
      .then((text) => {
        if (controller.signal.aborted || !mountedRef.current) return
        if (text === null) failedDraftPathsRef.current.add(targetPath)
        draftCacheRef.current = { ...draftCacheRef.current, [targetPath]: text }
        setDraftCache(draftCacheRef.current)
      })
      .catch((error: unknown) => {
        // intentional-fallback: 草稿暂不可读时标空并在阅卷区给出柔和空态提示。
        if (!controller.signal.aborted && mountedRef.current) {
          warnUnexpectedResourceError(`company:draft preview (${targetPath})`, controller.signal, error, true)
          failedDraftPathsRef.current.add(targetPath)
          draftCacheRef.current = { ...draftCacheRef.current, [targetPath]: null }
          setDraftCache(draftCacheRef.current)
        }
      })
      .finally(() => {
        if (!controller.signal.aborted && mountedRef.current) setLoadingDraftPath(null)
      })
    return () => { controller.abort() }
  }, [activeDocPath, data, readDraftPreview, refreshTick, mountedRef])

  if (snap.status === 'loading' || snap.status === 'none') {
    return (
      <div className={cx(s['wk-resource-pane'])} data-company-resource="motion">
        <div className={cx(primitivesCss['wk-meta'], primitivesCss['wk-loading'])}>{t('resource.motion.loading')}</div>
      </div>
    )
  }
  if (snap.status === 'failed' || data == null) {
    return (
      <div className={cx(s['wk-resource-pane'])} data-company-resource="motion">
        <div className={cx(primitivesCss['wk-error'])}>{translateResourceFailure(snap.failure, t, 'resource.motion.notFound')}</div>
      </div>
    )
  }

  const partialWarningText = renderPartialWarning(data.partialWarnings, data.partialWarning, t)
  const localizedType = data.type === '' ? '' : catalogTypeLabel(data.type, t)
  const checkDir = normalizeMotionDir(data.dir, data.slug)
  const isArchived = data.archived === true
  const businessTitle = motionSlugBase(data.slug) || data.slug

  const triggerCheck = (kind: MotionCheckKind): void => {
    if (typeof runCheck !== 'function' || runningCheck !== null || isArchived) return
    const runId = ++runSeqRef.current
    setRunningCheck(kind)
    setUnifiedChecks(null)
    void runCheck(data.sessionId, kind, checkDir)
      .then((outcome) => {
        if (!mountedRef.current || runId !== runSeqRef.current) return
        setCheckState({ kind, outcome })
      })
      .catch((error: unknown) => {
        if (!mountedRef.current || runId !== runSeqRef.current) return
        setCheckState({ kind, outcome: { ok: false, text: error instanceof Error ? error.message : String(error) } })
      })
      .finally(() => {
        if (mountedRef.current && runId === runSeqRef.current) setRunningCheck(null)
      })
  }

  const triggerUnifiedCheck = (): void => {
    if (typeof runCheck !== 'function' || runningCheck !== null || isArchived) return
    const runId = ++runSeqRef.current
    setRunningCheck('all')
    setUnifiedChecks(null)
    void (async () => {
      const results: UnifiedCheckItem[] = []
      for (const item of MOTION_CHECKS) {
        try {
          const outcome = await runCheck(data.sessionId, item.kind, checkDir)
          results.push({ kind: item.kind, outcome })
        } catch (error) {
          results.push({
            kind: item.kind,
            outcome: { ok: false, text: error instanceof Error ? error.message : String(error) },
          })
        }
        if (!mountedRef.current || runId !== runSeqRef.current) return
      }
      setUnifiedChecks(results)
      const firstFail = results.find(entry => !entry.outcome.ok)
      const lead = firstFail ?? results.at(-1)
      if (lead !== undefined) setCheckState(lead)
      setRunningCheck(null)
    })()
  }

  const handleCopyBrief = (): void => {
    const brief = formatBusinessBrief(data)
    const runCopy = async (): Promise<void> => {
      if (onCopyBrief !== undefined) {
        await onCopyBrief(brief)
        return
      }
      const clipboard = typeof navigator !== 'undefined' ? clipBoardOf(navigator) : undefined
      if (clipboard !== undefined) {
        await clipboard.writeText(brief)
        return
      }
      throw new Error('clipboard unavailable')
    }
    const scheduleCopyReset = (): void => {
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = null
        if (mountedRef.current) setCopyFeedback('idle')
      }, 2000)
    }
    void runCopy()
      .then(() => {
        if (!mountedRef.current) return
        setCopyFeedback('copied')
        scheduleCopyReset()
      })
      .catch((error: unknown) => {
        warnUnlessAbort('company:motion-copy', error)
        if (!mountedRef.current) return
        setCopyFeedback('failed')
        scheduleCopyReset()
      })
  }

  const handleSelectCitation = (citation: MotionDraftCitation): void => {
    const draft = data.drafts.find(d => d.path === citation.draftPath || d.name === citation.draftName)
    if (draft === undefined) return
    setSelectedDoc(draft)
    setActiveCitation(citation)
  }

  const activeDocLabel = activeDoc === 'final' ? t('resource.motion.finalTab') : activeDoc.name
  const currentPreviewText = activeDoc === 'final'
    ? data.finalPreview
    : (draftCache[activeDoc.path] ?? null)
  const citedExcerpt = activeCitation !== null && activeDoc !== 'final' && activeDoc.path === activeCitation.draftPath
    ? findCitedExcerpt(currentPreviewText, activeCitation.section)
    : null
  const unifiedAllPassed = unifiedChecks !== null && unifiedChecks.every(item => item.outcome.ok)

  return (
    <div className={cx(s['wk-resource-pane'])} data-company-resource="motion" data-motion-slug={data.slug}>
      <header className={cx(s['wk-resource-header'])}>
        <div className={cx(s['wk-resource-title-row'])}>
          <h3 className={cx(s['wk-resource-title'])}>{businessTitle}</h3>
          <div className={cx(s['wk-resource-badges'])}>
            {data.result !== '' ? <Tag tone={resultTone(data.result)}>{catalogResultLabel(data.result, t)}</Tag> : null}
            {data.presented === true ? <Tag tone="success">{t('resource.motion.presented')}</Tag> : null}
            {data.presented === false ? <Tag tone="warning">{t('resource.motion.notPresented')}</Tag> : null}
          </div>
        </div>
        {data.summary !== '' ? (
          <div className={cx(s['wk-dossier-exec-summary'])} data-motion-exec-summary="">
            <div className={cx(primitivesCss['wk-section-title'])}>{t('resource.motion.execSummaryHeading')}</div>
            <p className={cx(uxSharedCss['wk-resource-summary'])}>{ledgerInline(data.summary)}</p>
          </div>
        ) : null}
        <div className={cx(uxSharedCss['wk-resource-actions'])} data-motion-chairman-actions="">
          <Button
            size="sm"
            variant="outline"
            data-motion-copy-brief=""
            onClick={handleCopyBrief}
          >
            {copyFeedback === 'copied'
              ? t('resource.motion.briefCopied')
              : copyFeedback === 'failed'
                ? t('resource.motion.briefCopyFailed')
                : t('resource.motion.copyBrief')}
          </Button>
          {requestRevision !== undefined ? (
            <Button
              size="sm"
              variant="outline"
              data-motion-request-revision=""
              onClick={() => {
                requestRevision(
                  data.sessionId,
                  t('resource.motion.revisionPrompt', { title: businessTitle, section: activeDocLabel }),
                )
              }}
            >
              {t('resource.motion.requestRevision')}
            </Button>
          ) : null}
          {runCheck !== undefined ? (
            <Button
              size="sm"
              variant="outline"
              disabled={isArchived || runningCheck !== null}
              data-motion-unified-check=""
              onClick={triggerUnifiedCheck}
            >
              {runningCheck === 'all' ? t('resource.motion.checkRunning') : t('resource.motion.unifiedCheck')}
            </Button>
          ) : null}
          {(() => {
            const finalPath = data.finalPath
            if (finalPath === null) return null
            return (
              <Button
                size="sm"
                variant="primary"
                data-motion-open-final=""
                onClick={() => { openFinal(data.sessionId, finalPath) }}
              >
                {t('resource.motion.openFinal')}
              </Button>
            )
          })()}
          <Button
            size="sm"
            variant="ghost"
            data-motion-cultivate=""
            onClick={() => {
              openCultivation(data.finalPath === null ? undefined : { filePath: data.finalPath })
            }}
          >
            {t('resource.motion.cultivate')}
          </Button>
        </div>
        {partialWarningText !== null ? (
          <div className={cx(primitivesCss['wk-error'])} role="status">{partialWarningText}</div>
        ) : null}
      </header>

      {pendingSources.length > 0 ? (
        <section className={cx(primitivesCss['wk-recovery-card'])} data-pending-sources-recovery="">
          <div className={cx(primitivesCss['wk-recovery-head'])}>
            <Tag tone="warning">{t('recovery.pendingSourcesTag')}</Tag>
            <span className={cx(primitivesCss['wk-recovery-title'])}>{t('recovery.pendingSourcesTitle')}</span>
          </div>
          <p className={cx(primitivesCss['wk-recovery-desc'])}>{t('recovery.pendingSourcesDesc')}</p>
          <ul className={cx(primitivesCss['wk-recovery-list'])}>
            {pendingSources.map(item => (
              <li key={`${item.id}:${item.title}`} className={cx(primitivesCss['wk-recovery-item'])}>
                <span>{item.title}</span>
                {item.assumption !== undefined ? (
                  <span className={cx(primitivesCss['wk-meta'])}>{t('recovery.pendingSourcesImpact', { impact: item.assumption })}</span>
                ) : null}
              </li>
            ))}
          </ul>
          {requestRevision !== undefined ? (
            <div className={cx(primitivesCss['wk-recovery-actions'])}>
              <Button
                size="sm"
                variant="primary"
                data-recovery-attach-file=""
                onClick={() => {
                  const itemsText = pendingSources.map(i => i.title).join(' / ')
                  requestRevision(data.sessionId, t('recovery.attachPrompt', { items: itemsText }))
                }}
              >
                {t('recovery.attachLocalFile')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                data-recovery-provisional=""
                onClick={() => {
                  const itemsText = pendingSources.map(i => i.title).join(' / ')
                  requestRevision(data.sessionId, t('recovery.provisionalPrompt', { items: itemsText }))
                }}
              >
                {t('recovery.proceedProvisional')}
              </Button>
            </div>
          ) : null}
        </section>
      ) : null}

      {unifiedChecks !== null ? (
        <section className={cx(s['wk-resource-section'], s['wk-resource-checks'])} data-motion-check-summary="" role="status">
          <div className={cx(s['wk-resource-badges'])}>
            <Tag tone={unifiedAllPassed ? 'success' : 'warning'}>
              {unifiedAllPassed ? t('resource.motion.unifiedPassed') : t('resource.motion.unifiedAttention')}
            </Tag>
          </div>
          <ul className={cx(s['wk-dossier-check-list'])}>
            {unifiedChecks.map((entry) => {
              const labelKey = MOTION_CHECKS.find(item => item.kind === entry.kind)?.labelKey ?? 'resource.motion.checkReq'
              return (
                <li key={entry.kind} className={cx(s['wk-dossier-check-row'])} data-unified-item={entry.kind}>
                  <Tag tone={entry.outcome.ok ? 'success' : 'warning'}>
                    {entry.outcome.ok ? t('resource.motion.checkPassed') : t('resource.motion.checkFailed')}
                  </Tag>
                  <span className={cx(s['wk-dossier-check-name'])}>{t(labelKey)}</span>
                  <span className={cx(primitivesCss['wk-meta'])}>{entry.outcome.text.trim() !== '' ? entry.outcome.text : t('resource.motion.checkUnavailable')}</span>
                </li>
              )
            })}
          </ul>
        </section>
      ) : null}

      {citations.length > 0 ? (
        <section className={cx(s['wk-resource-section'])} data-motion-citations="">
          <div className={cx(primitivesCss['wk-section-title'])}>{t('resource.motion.citationsHeading')}</div>
          <div className={cx(uxSharedCss['wk-dossier-citations'])}>
            {citations.map(citation => (
              <Button
                key={citation.id}
                size="sm"
                variant={activeCitation?.id === citation.id ? 'primary' : 'outline'}
                data-motion-citation={citation.draftName}
                onClick={() => { handleSelectCitation(citation) }}
              >
                {citation.label}
              </Button>
            ))}
          </div>
          {citationsResult.truncated ? (
            <div className={cx(primitivesCss['wk-meta'])} data-motion-citations-truncated="">
              {t('resource.motion.citationsTruncated', { shown: citations.length, total: citationsResult.total })}
            </div>
          ) : null}
        </section>
      ) : null}

      {data.drafts.length > 0 ? (
        <section className={cx(s['wk-resource-section'])}>
          <div className={cx(primitivesCss['wk-section-title'])}>{t('resource.motion.draftsHeading', { count: data.drafts.length })}</div>
          {readDraftPreview !== undefined ? (
            <div className={cx(uxSharedCss['wk-dossier-switcher'])} data-motion-doc-switcher="">
              <Button
                size="sm"
                variant={activeDoc === 'final' ? 'primary' : 'ghost'}
                aria-pressed={activeDoc === 'final'}
                data-motion-view-doc="final"
                onClick={() => { setSelectedDoc('final'); setActiveCitation(null) }}
              >
                {t('resource.motion.finalTab')}
              </Button>
              {data.drafts.map((draft) => {
                const isSelected = activeDoc !== 'final' && activeDoc.path === draft.path
                return (
                  <Button
                    key={`view:${draft.path}`}
                    size="sm"
                    variant={isSelected ? 'primary' : 'ghost'}
                    aria-pressed={isSelected}
                    data-motion-view-doc={draft.name}
                    onClick={() => { setSelectedDoc(draft); setActiveCitation(null) }}
                  >
                    {draft.name}
                  </Button>
                )
              })}
            </div>
          ) : null}
          <div className={cx(s['wk-resource-drafts'])}>
            {data.drafts.map(draft => (
              <Button
                key={draft.path}
                size="sm"
                variant="outline"
                className={cx(s['wk-resource-draft-btn'])}
                data-motion-draft={draft.name}
                onClick={() => { openFinal(data.sessionId, draft.path) }}
              >
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M4 2.5h5.5L12.5 5.5v8H4v-11Z" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />
                  <path d="M9.5 2.5v3h3" stroke="currentColor" strokeWidth="1.25" strokeLinejoin="round" />
                </svg>
                <span>{draft.name}</span>
              </Button>
            ))}
          </div>
        </section>
      ) : null}

      {citedExcerpt !== null ? (
        <div className={cx(s['wk-dossier-citation-highlight'])} data-motion-citation-highlight="">
          <div className={cx(primitivesCss['wk-section-title'])}>
            {t('resource.motion.citationHighlightTitle', { label: activeCitation?.label ?? activeDocLabel })}
          </div>
          <pre className={cx(s['wk-dossier-citation-excerpt'])}>{citedExcerpt}</pre>
        </div>
      ) : null}

      {loadingDraftPath !== null ? (
        <section className={cx(s['wk-resource-section'])}>
          <div className={cx(primitivesCss['wk-meta'], primitivesCss['wk-loading'])}>{t('resource.motion.loading')}</div>
        </section>
      ) : currentPreviewText !== null && currentPreviewText.trim() !== '' ? (
        <section className={cx(s['wk-resource-section'])} data-motion-active-doc={activeDoc === 'final' ? 'final' : activeDoc.name}>
          <div className={cx(primitivesCss['wk-section-title'])}>
            {activeDoc === 'final' ? t('resource.motion.previewHeading') : t('resource.motion.draftPreviewHeading', { name: activeDoc.name })}
          </div>
          <div className={cx(s['wk-resource-preview'])}>
            <MarkdownText text={currentPreviewText} variant="compact" labels={labels} />
          </div>
        </section>
      ) : activeDoc !== 'final' ? (
        <section className={cx(s['wk-resource-section'])} data-motion-draft-unavailable="">
          <div className={cx(primitivesCss['wk-meta'])}>{t('resource.motion.draftUnavailable')}</div>
        </section>
      ) : (
        <section className={cx(s['wk-resource-section'])} data-motion-preview-empty="">
          <div className={cx(primitivesCss['wk-meta'])}>{t('resource.motion.noPreviewYet')}</div>
        </section>
      )}

      <details className={cx(primitivesCss['wk-ops-details'], 'wk-dossier-tech-meta')} data-motion-tech-meta="">
        <summary className={cx(primitivesCss['wk-ops-details-summary'])}>{t('resource.motion.techMetaSummary')}</summary>
        <div className={cx(s['wk-dossier-tech-body'])}>
          <div className={cx(primitivesCss['wk-meta'])}>
            {[data.slug, data.kickoff, localizedType, data.participants, data.wallClock].filter(v => v.trim() !== '').join(' · ')}
          </div>
          <div className={cx(s['wk-resource-badges'])}>
            {data.ledgered ? <Tag tone="info">{t('resource.motion.ledgered')}</Tag> : <Tag tone="outline">{t('deliverables.unledgeredTag')}</Tag>}
          </div>
          {runCheck !== undefined ? (
            <div className={cx(s['wk-resource-checks'])} data-motion-checks="">
              <div className={cx(primitivesCss['wk-section-title'])}>{t('resource.motion.checksHeading')}</div>
              <div className={cx(s['wk-resource-check-buttons'])}>
                {MOTION_CHECKS.map(item => (
                  <Button
                    key={item.kind}
                    size="sm"
                    variant={checkState?.kind === item.kind ? 'primary' : 'outline'}
                    disabled={isArchived || runningCheck !== null}
                    data-motion-check={item.kind}
                    onClick={() => { triggerCheck(item.kind) }}
                  >
                    {t(item.labelKey)}
                  </Button>
                ))}
              </div>
              {isArchived ? (
                <div className={cx(primitivesCss['wk-meta'])} data-motion-archived-checks="">{t('resource.motion.archivedChecksNote')}</div>
              ) : null}
              {runningCheck !== null ? (
                <div className={cx(primitivesCss['wk-meta'], primitivesCss['wk-loading'])}>{t('resource.motion.checkRunning')}</div>
              ) : checkState !== null ? (
                <div className={cx(s['wk-resource-check-result'])} data-motion-check-result={checkState.kind} role="status">
                  <div className={cx(s['wk-resource-badges'])}>
                    <Tag tone={checkState.outcome.ok ? 'success' : 'warning'}>
                      {checkState.outcome.ok ? t('resource.motion.checkPassed') : t('resource.motion.checkFailed')}
                    </Tag>
                  </div>
                  <div>{checkState.outcome.text.trim() !== '' ? checkState.outcome.text : t('resource.motion.checkUnavailable')}</div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </details>
    </div>
  )
}

export interface RoleProfileInjected {
  readonly startRoleSession: (roleId: RoleId, sessionId?: SessionId) => void
  readonly openCultivation: (roleId?: RoleId) => void
  readonly openMotion: (sessionId: SessionId, slug: string) => void
  readonly reloadResource?: ((address: string, signal: AbortSignal) => Promise<ResourceSnapshot<CompanyRoleResourceData>>) | undefined
}

export type RoleProfileTabProps =
  PropsRuntime<'sidebar.right.pane.tab'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<RoleProfileInjected>

function roleCharterKey(roleId: RoleId): CompanyKey {
  return `roleProfile.${roleId}.charter`
}

function roleRedlineKey(roleId: RoleId): CompanyKey {
  return `roleProfile.${roleId}.redline`
}

/** 高管档案右栏页签体：职责宪章、红线边界、近期参与动议与一键发起会话/培养。 */
export function RoleProfileTab({
  sessionId,
  useTabInfo,
  useResource,
  startRoleSession,
  openCultivation,
  openMotion,
  reloadResource,
  t,
}: RoleProfileTabProps): ReactNode {
  const info = useTabInfo()
  const address = info.tab.contentId
  const baseSnap = useResource<'company-role'>(address)
  const { snap } = useRefreshableResource({
    address,
    baseSnap,
    reloadResource,
    tabActions: info.tab.actions,
    warnScope: 'company:role-refresh',
  })
  const target = parseCompanyRoleTarget(address)
  const roleId = snap.value?.roleId ?? target?.roleId ?? null
  // BUG-547：按 provider 真正读台账的会话打开动议，而不是右栏宿主会话（跨盘/standard 时会找不到）。
  const scopedSessionId = snap.value?.sessionId ?? target?.sessionId ?? sessionId

  if (roleId === null) {
    return (
      <div className={cx(s['wk-resource-pane'])} data-company-resource="role">
        <div className={cx(primitivesCss['wk-error'])}>{t('resource.role.notFound')}</div>
      </div>
    )
  }

  const isLoading = snap.status === 'loading' && snap.value === undefined
  const roleFailure = snap.status === 'failed'
    ? translateResourceFailure(snap.failure, t, 'resource.role.notFound')
    : null
  const recentMotions = snap.value?.recentMotions ?? []
  const rolePartialWarning = renderPartialWarning(snap.value?.partialWarnings, snap.value?.partialWarning, t)
  return (
    <div className={cx(s['wk-resource-pane'])} data-company-resource="role" data-role={roleId}>
      <header className={cx(s['wk-resource-header'])}>
        <div className={cx(s['wk-resource-title-row'])}>
          <span className={cx(uxSharedCss['wk-role-avatar'])} data-role={roleId}>{roleText(roleId, 'short', t)}</span>
          <div>
            <h3 className={cx(s['wk-resource-title'])}>{roleText(roleId, 'label', t)}</h3>
            <div className={cx(primitivesCss['wk-meta'])}>{roleText(roleId, 'full', t)}</div>
          </div>
        </div>
        {roleFailure !== null ? <div className={cx(primitivesCss['wk-error'])} role="status">{roleFailure}</div> : null}
        <div className={cx(uxSharedCss['wk-resource-actions'])}>
          <Button
            size="sm"
            variant="primary"
            data-role-start-session=""
            onClick={() => { startRoleSession(roleId, scopedSessionId) }}
          >
            {t('resource.role.startSession')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            data-role-cultivate=""
            onClick={() => { openCultivation(roleId) }}
          >
            {t('resource.role.cultivate')}
          </Button>
        </div>
      </header>

      <section className={cx(s['wk-resource-section'])}>
        <div className={cx(primitivesCss['wk-section-title'])}>{t('resource.role.charterHeading')}</div>
        <p className={cx(uxSharedCss['wk-resource-summary'])}>{t(roleCharterKey(roleId))}</p>
      </section>

      <section className={cx(s['wk-resource-section'])}>
        <div className={cx(primitivesCss['wk-section-title'])}>{t('resource.role.redlineHeading')}</div>
        <p className={cx(uxSharedCss['wk-resource-summary'])}>{t(roleRedlineKey(roleId))}</p>
      </section>

      <section className={cx(s['wk-resource-section'])}>
        <div className={cx(primitivesCss['wk-section-title'])}>{t('resource.role.recentHeading')}</div>
        {rolePartialWarning !== null ? (
          <div className={cx(primitivesCss['wk-error'])} role="status">{rolePartialWarning}</div>
        ) : null}
        {isLoading ? (
          <div className={cx(primitivesCss['wk-meta'], primitivesCss['wk-loading'])}>{t('resource.role.loading')}</div>
        ) : recentMotions.length === 0 ? (
          <div className={cx(primitivesCss['wk-meta'], primitivesCss['wk-empty'])}>{t('resource.role.recentEmpty')}</div>
        ) : (
          <div className={cx(primitivesCss['wk-list'], s['wk-role-motions'])}>
            {recentMotions.map(item => (
              <button
                key={item.slug}
                type="button"
                className={cx(primitivesCss['wk-row-button'], s['wk-role-motion-row'])}
                onClick={() => { openMotion(scopedSessionId, item.slug) }}
              >
                <span className={cx(s['wk-role-motion-head'])}>
                  <span className={cx(s['wk-role-motion-slug'])}>{item.slug}</span>
                  <span className={cx(primitivesCss['wk-meta'], s['wk-role-motion-meta'])}>{item.date}</span>
                </span>
                <span className={cx(primitivesCss['wk-row-task'])}>{ledgerInline(item.summary)}</span>
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

type ResourceFailure = NonNullable<ResourceSnapshot<unknown>['failure']>

interface CompanyFailureDetails {
  readonly companyKey?: CompanyKey
}

function makeResourceFailure(message: string, companyKey?: CompanyKey): ResourceFailure {
  return {
    isDSHRemoteError: true,
    name: 'RemoteError',
    code: 'invalid_argument',
    message,
    details: companyKey === undefined ? undefined : { companyKey },
  } as unknown as ResourceFailure
}

/**
 * 失败态按当前语言重译（BUG-548）：资源注册只在 open() 时拿一次字典，失败文案若固化成
 * 字符串会冻结旧语言；provider 携带 CompanyKey，渲染层用实时 t 展开。
 */
export function translateResourceFailure(
  failure: ResourceFailure | undefined,
  t: CompanyT,
  fallback: CompanyKey,
): string {
  const details = failure?.details as CompanyFailureDetails | undefined
  const key = details !== undefined && typeof details.companyKey === 'string'
    ? details.companyKey
    : undefined
  return key === undefined ? (failure?.message ?? t(fallback)) : t(key)
}

function MotionTabTitle({ useTabInfo, t }: PropsRuntime<'sidebar.right.pane.tab.title'> & PropsLocale<typeof COMPANY_NS>): ReactNode {
  const { tab } = useTabInfo()
  const parsed = parseCompanyMotionAddress(tab.contentId)
  return <span className={cx(tabIconsCss['wk-tab-title'])}>{parsed?.slug ?? t('resource.motion.title')}</span>
}

function RoleTabTitle({ useTabInfo, t }: PropsRuntime<'sidebar.right.pane.tab.title'> & PropsLocale<typeof COMPANY_NS>): ReactNode {
  const { tab } = useTabInfo()
  const roleId = parseCompanyRoleAddress(tab.contentId)
  return <span className={cx(tabIconsCss['wk-tab-title'])}>{roleId === null ? t('resource.role.title') : roleText(roleId, 'label', t)}</span>
}

export interface CompanyResourcesDeps {
  readonly readCatalog: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly readLedger: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly readFilePreview: (sessionId: SessionId, path: string, signal: AbortSignal) => Promise<string | null>
  /** BUG-1204：完整 final 读面（可选；缺席时引用退回 preview，复用 WorkspaceTextRead）。 */
  readonly readFinalFull?: ((sessionId: SessionId, path: string, signal: AbortSignal) => Promise<WorkspaceTextRead>) | undefined
  readonly listDrafts: (sessionId: SessionId, dirPath: string, signal: AbortSignal) => Promise<readonly CompanyMotionDraftEntry[]>
  readonly currentSessionId: () => SessionId | undefined
  readonly openFinal: (sessionId: SessionId, path: string) => void
  readonly openCultivation: (context?: { readonly filePath?: string; readonly roleId?: RoleId }) => void
  readonly startRoleSession: (roleId: RoleId, sessionId?: SessionId) => void
  readonly runCheck?: ((sessionId: SessionId, kind: MotionCheckKind, dir: string) => Promise<MotionCheckOutcome>) | undefined
  readonly requestRevision?: ((sessionId: SessionId, prompt: string) => void) | undefined
}

export interface MotionResourceWorkspaceFiles {
  readonly read: (
    sessionId: SessionId,
    path: string,
    options: { readonly limit: number },
    signal: AbortSignal,
  ) => Promise<{ readonly ok: true; readonly value: { readonly text: string; readonly eof?: boolean } } | { readonly ok: false }>
  readonly list: (
    sessionId: SessionId,
    dir: string,
    signal: AbortSignal,
  ) => Promise<
    | {
      readonly ok: true
      readonly value: { readonly entries: readonly { readonly kind?: string; readonly type?: string; readonly name: string }[] }
    }
    | { readonly ok: false }
  >
}

/** 构造动议卷宗的终稿预览与草稿列举读取器（显式消费 `eof`，不静默截断）。 */
export function makeMotionResourceReaders(
  workspaceFiles: MotionResourceWorkspaceFiles,
  leadOf: (sessionId: SessionId) => SessionId,
): Pick<CompanyResourcesDeps, 'readFilePreview' | 'readFinalFull' | 'listDrafts'> {
  return {
    readFilePreview: async (sessionId, path, signal) => {
      const res = await workspaceFiles.read(leadOf(sessionId), path, { limit: 240 }, signal)
      if (!res.ok) return null
      const text: string | undefined = res.value.text
      if (typeof text !== 'string') return null
      return res.value.eof === false ? `${text}\n\n…` : text
    },
    // BUG-1204：附卷溯源引用需要完整 final，不能从 240 行预览里抽（后文引用会被静默丢掉）。
    readFinalFull: async (sessionId, path, signal) => {
      const res = await workspaceFiles.read(leadOf(sessionId), path, { limit: MOTION_FINAL_CITATIONS_READ_LIMIT }, signal)
      if (!res.ok) return { ok: false, reason: 'read-failed' }
      const text: string | undefined = res.value.text
      if (typeof text !== 'string') return { ok: false, reason: 'read-failed' }
      // 显式消费 eof（边界纪律）：截断时仍以已读前缀抽引用，同时把 eof 带回给 loadMotionFrame 告警。
      return { ok: true, text, eof: res.value.eof !== false }
    },
    listDrafts: async (sessionId, dirPath, signal) => {
      const res = await workspaceFiles.list(leadOf(sessionId), dirPath, signal)
      if (!res.ok) return []
      type DraftEntriesHolder = {
        readonly entries?: readonly { readonly kind?: string; readonly type?: string; readonly name: string }[]
      }
      const entries = safeTypedArray((res.value as DraftEntriesHolder).entries)
      const drafts: CompanyMotionDraftEntry[] = []
      for (const item of entries) {
        const isFile = item.kind === 'file' || item.type === 'file'
        if (isFile && typeof item.name === 'string' && item.name.endsWith('.md')) {
          drafts.push({ name: item.name, path: `${dirPath}/${item.name}` })
        }
      }
      return drafts
    },
  }
}

export interface MotionCheckCommandsRemote {
  readonly execute: (
    sessionId: SessionId,
    line: string,
    attachments: readonly never[],
  ) => Promise<
    | {
      readonly ok: true
      readonly value?: {
        readonly result?: { readonly kind?: string; readonly text?: string | undefined } | undefined
      } | undefined
    }
    | { readonly ok: false; readonly error?: { readonly message?: string } | undefined }
  >
}

/** 构造动议卷宗的 `/req` / `/prd` / `/delivery` 规范检核执行器（直接消费 Host `kind: 'success' | 'error'`，命令未命中时 fail-closed）。 */
export function makeMotionCheckRunner(
  commands: MotionCheckCommandsRemote,
  leadOf: (sessionId: SessionId) => SessionId,
): NonNullable<CompanyResourcesDeps['runCheck']> {
  return async (sessionId, kind, dir) => {
    const safeDir = dir.trim()
    // BUG-1044：拒绝含空白、..、/、\、前导 - 或控制字符的 dir，防命令参数注入与路径穿越。
    if (
      safeDir === ''
      || safeDir === '.'
      || safeDir === '..'
      || safeDir.startsWith('-')
      || /[\s/\\]/.test(safeDir)
      || /[\u0000-\u001f\u007f]/.test(safeDir)
    ) {
      return { ok: false, text: '' }
    }
    const res = await commands.execute(leadOf(sessionId), `/${kind} check ${safeDir}`, [])
    if (!res.ok) {
      return { ok: false, text: res.error?.message ?? '' }
    }
    const result = res.value?.result
    if (result === undefined) {
      return { ok: false, text: '' }
    }
    const text = typeof result.text === 'string' ? result.text.trim() : ''
    return { ok: result.kind === 'success', text }
  }
}

/** 注册 `company-motion://` 与 `company-role://` 自定义协议及其按需右栏资源页签。 */
export function registerCompanyResources(ctx: ClientContext, deps: CompanyResourcesDeps): void {
  const t = ctx.locale.bind(COMPANY_NS)

  ctx.inject(['resources', 'sidebarRightTabs', 'sidebarRight', 'slots'], (scoped) => {
    const openMotion = (sessionId: SessionId, slug: string): void => {
      scoped.sidebarRight.openResource(companyMotionAddress(sessionId, slug))
    }

    const toSnapshot = <T,>(
      frame: { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: ResourceFailure },
    ): ResourceSnapshot<T> => (
      frame.ok
        ? { status: 'live', value: frame.value, failure: undefined }
        : { status: 'failed', value: undefined, failure: frame.error }
    )

    const loadMotionFrame = async (
      address: string,
      signal: AbortSignal,
    ): Promise<
      | { readonly ok: true; readonly value: CompanyMotionResourceData }
      | { readonly ok: false; readonly error: ResourceFailure }
    > => {
      const parsed = parseCompanyMotionAddress(address)
      if (parsed === null) {
        return { ok: false, error: makeResourceFailure(t('resource.motion.notFound'), 'resource.motion.notFound') }
      }
      const catalogRead = await deps.readCatalog(parsed.sessionId, signal)
        .catch((error: unknown) => {
          // intentional-fallback: surfaced via catalogFailed warning
          warnUnexpectedResourceError('company:motion catalog', signal, error)
          return null
        })
      const ledgerRead = await deps.readLedger(parsed.sessionId, signal)
        .catch((error: unknown) => {
          // intentional-fallback: surfaced via ledgerFailed warning
          warnUnexpectedResourceError('company:motion ledger', signal, error)
          return null
        })
      if (isSignalAborted(signal)) {
        return { ok: false, error: makeResourceFailure(t('resource.motion.notFound'), 'resource.motion.notFound') }
      }

      const catalogFailed = catalogRead === null || !catalogRead.ok
      const ledgerFailed = ledgerRead === null || !ledgerRead.ok
      if (catalogFailed && ledgerFailed) {
        return { ok: false, error: makeResourceFailure(t('resource.motion.unreadable'), 'resource.motion.unreadable') }
      }

      const warningTokens: ResourceWarningToken[] = []
      if (catalogFailed) warningTokens.push({ key: 'deliverables.unreadable' })
      if (ledgerFailed) warningTokens.push({ key: 'ledger.unreadable' })
      const catalog = !catalogFailed && catalogRead.eof ? parseCatalog(catalogRead.text) : null
      if (!catalogFailed && !catalogRead.eof) {
        warningTokens.push({ key: 'deliverables.tooLarge', params: { limit: CATALOG_READ_LIMIT } })
      }
      if (catalog !== null && catalog.skipped > 0) {
        warningTokens.push({ key: 'deliverables.skipped', params: { count: catalog.skipped } })
      }
      const ledger = !ledgerFailed ? parseMotionLedger(ledgerRead.text) : null
      if (!ledgerFailed && !ledgerRead.eof) {
        warningTokens.push({ key: 'ledger.truncated', params: { limit: LEDGER_READ_LIMIT } })
      }
      if (ledger !== null && !ledger.headerOk) {
        warningTokens.push({ key: 'ledger.headerMismatch' })
      }
      if (ledger !== null && ledger.badRows.length > 0) {
        warningTokens.push({ key: 'ledger.badRows', params: { count: ledger.badRows.length } })
      }
      // BUG-546：成品索引可能带 `<YYYY-MM-DD>-` 前缀、台账多为无前缀；按去前缀基名双向匹配。
      const catEntry = catalog?.entries.find((entry) => {
        if (motionSlugMatches(entry.slug, parsed.slug) || motionSlugMatches(entry.dir, parsed.slug)) return true
        return motionSlugMatches(normalizeMotionDir(entry.dir, entry.slug), parsed.slug)
      }) ?? null
      const ledgerRow = ledger !== null && ledger.headerOk
        ? (ledger.rows.find(row => motionSlugMatches(row.slug, parsed.slug)) ?? null)
        : null

      const finalPath = catEntry?.path ?? null
      const dirFromPath = (path: string | null): string | null => {
        if (path === null) return null
        const trimmed = path.trim().replace(/\/+$/, '')
        const slash = trimmed.lastIndexOf('/')
        return slash > 0 ? trimmed.slice(0, slash) : null
      }
      const resolveCatalogDir = (): string => {
        if (catEntry === null) return `${RUN_BUNDLE_PATHS.deliverables}/${parsed.slug}`
        const rootClean = catEntry.root.trim().replace(/\/+$/, '')
        const rawDir = catEntry.dir.trim().replace(/\/+$/, '')
        if (rawDir !== '' && rawDir !== rootClean) {
          return rawDir.startsWith(`${rootClean}/`)
            ? rawDir
            : `${rootClean}/${rawDir}`
        }
        return dirFromPath(catEntry.path) ?? `${rootClean}/${parsed.slug}`
      }
      // 无成品索引时（进行中的动议）按台账日期与两种前缀形态探测真实目录（BUG-546）。
      const ledgerDate = ledgerRow?.date !== undefined && /^\d{4}-\d{2}-\d{2}$/.test(ledgerRow.date) ? ledgerRow.date : null
      const slugBases = [...new Set([parsed.slug, motionSlugBase(parsed.slug)])]
      const prefixedBases = [
        ...(ledgerDate === null ? [] : slugBases.map(slug => `${ledgerDate}-${slug}`)),
        ...slugBases.filter(slug => motionSlugDate(slug) !== null),
      ]
      const candidateDirs: string[] = []
      const pushDir = (dir: string): void => { if (!candidateDirs.includes(dir)) candidateDirs.push(dir) }
      if (catEntry !== null) pushDir(resolveCatalogDir())
      for (const slug of [...prefixedBases, ...slugBases]) {
        for (const root of [RUN_BUNDLE_PATHS.deliverables, RUN_BUNDLE_PATHS.archive]) pushDir(`${root}/${slug}`)
      }

      const listDraftsAt = async (dir: string): Promise<readonly CompanyMotionDraftEntry[]> => {
        const subDrafts = await deps.listDrafts(parsed.sessionId, `${dir}/drafts`, signal)
          .catch((error: unknown) => {
            // intentional-fallback: optional drafts subdir may not exist
            warnUnexpectedResourceError(`company:motion drafts (${dir}/drafts)`, signal, error, true)
            return []
          })
        if (subDrafts.length > 0 || signal.aborted) return subDrafts
        const rootFiles = await deps.listDrafts(parsed.sessionId, dir, signal)
          .catch((error: unknown) => {
            // intentional-fallback: optional motion dir may not exist
            warnUnexpectedResourceError(`company:motion dir (${dir})`, signal, error, true)
            return []
          })
        return rootFiles.filter((entry) => {
          const lower = entry.name.toLowerCase()
          return lower.endsWith('.md') && lower !== 'final.md' && lower !== 'meta.md'
        })
      }

      let dirPath = candidateDirs[0] ?? `${RUN_BUNDLE_PATHS.deliverables}/${parsed.slug}`
      let drafts: readonly CompanyMotionDraftEntry[] = []
      for (const candidate of candidateDirs) {
        const found = await listDraftsAt(candidate)
        if (found.length > 0) {
          dirPath = candidate
          drafts = found
          break
        }
      }
      const finalPreview = finalPath === null
        ? null
        : await deps.readFilePreview(parsed.sessionId, finalPath, signal)
          .catch((error: unknown) => {
            // intentional-fallback: optional preview omitted when unreadable
            warnUnexpectedResourceError(`company:motion final preview (${finalPath})`, signal, error, true)
            return null
          })
      const finalFullRead = finalPath === null || deps.readFinalFull === undefined
        ? null
        : await deps.readFinalFull(parsed.sessionId, finalPath, signal)
          .catch((error: unknown) => {
            // intentional-fallback: optional full-final read for citations omitted when unreadable
            warnUnexpectedResourceError(`company:motion final full (${finalPath})`, signal, error, true)
            return null
          })
      if (finalFullRead !== null && !finalFullRead.ok && !isSignalAborted(signal)) {
        warnUnlessAbort(`company:motion final full (${finalPath ?? ''})`, new Error(finalFullRead.reason))
      }
      const finalFull = finalFullRead !== null && finalFullRead.ok ? finalFullRead.text : null
      if (finalFullRead !== null && finalFullRead.ok && !finalFullRead.eof) {
        warningTokens.push({ key: 'motion.finalTruncated', params: { limit: MOTION_FINAL_CITATIONS_READ_LIMIT } })
      }
      if (isSignalAborted(signal)) {
        return { ok: false, error: makeResourceFailure(t('resource.motion.notFound'), 'resource.motion.notFound') }
      }

      if (catEntry === null && ledgerRow === null && drafts.length === 0 && finalPreview === null) {
        return { ok: false, error: makeResourceFailure(t('resource.motion.notFound'), 'resource.motion.notFound') }
      }

      return {
        ok: true,
        value: {
          sessionId: parsed.sessionId,
          slug: catEntry?.slug ?? ledgerRow?.slug ?? parsed.slug,
          dir: normalizeMotionDir(dirPath, parsed.slug),
          archived: catEntry !== null ? catEntry.root === RUN_BUNDLE_PATHS.archive : dirPath.startsWith(`${RUN_BUNDLE_PATHS.archive}/`),
          // BUG-1205：空串也是「没有」——`??` 会让 catEntry 的空串压掉台账兜底，改 `||`。
          kickoff: catEntry?.kickoff || ledgerRow?.date || '',
          type: catEntry?.type || ledgerRow?.kind || '',
          result: catEntry?.result || '',
          summary: catEntry?.summary || ledgerRow?.summary || '',
          finalPath,
          finalPreview,
          finalFull,
          drafts,
          presented: catEntry?.presented ?? null,
          ledgered: catEntry?.ledgered ?? ledgerRow !== null,
          participants: ledgerRow?.roles ?? '',
          wallClock: ledgerRow?.wallClock ?? '',
          partialWarning: renderPartialWarning(warningTokens, null, t),
          ...(warningTokens.length > 0 ? { partialWarnings: warningTokens } : {}),
        },
      }
    }

    const loadRoleFrame = async (
      address: string,
      signal: AbortSignal,
    ): Promise<
      | { readonly ok: true; readonly value: CompanyRoleResourceData }
      | { readonly ok: false; readonly error: ResourceFailure }
    > => {
      const target = parseCompanyRoleTarget(address)
      if (target === null) {
        return { ok: false, error: makeResourceFailure(t('resource.role.notFound'), 'resource.role.notFound') }
      }
      const { roleId } = target
      let recentMotions: readonly CompanyRoleRecentMotion[] = []
      const warningTokens: ResourceWarningToken[] = []
      const activeSid = target.sessionId ?? deps.currentSessionId()
      if (activeSid !== undefined) {
        const ledgerRead = await deps.readLedger(activeSid, signal)
          .catch((error: unknown) => {
            // intentional-fallback: surfaced via ledger.unreadable warning
            warnUnexpectedResourceError('company:role ledger', signal, error)
            return null
          })
        if (!isSignalAborted(signal)) {
          if (ledgerRead === null || !ledgerRead.ok) {
            warningTokens.push({ key: 'ledger.unreadable' })
          } else {
            if (!ledgerRead.eof) warningTokens.push({ key: 'ledger.truncated', params: { limit: LEDGER_READ_LIMIT } })
            const parsed = parseMotionLedger(ledgerRead.text)
            if (!parsed.headerOk) warningTokens.push({ key: 'ledger.headerMismatch' })
            if (parsed.badRows.length > 0) warningTokens.push({ key: 'ledger.badRows', params: { count: parsed.badRows.length } })
            const copy = ROLE_COPY[roleId]
            const aliases = new Set<string>()
            const addToken = (raw: string): void => {
              const compact = raw.replace(/[-_\s]/g, '').toLowerCase()
              if (compact !== '') aliases.add(compact)
            }
            addToken(roleId)
            addToken(ROLE_CANONICAL[roleId])
            for (const loc of [copy.zh, copy.en]) {
              addToken(loc.short)
              addToken(loc.full)
              for (const part of loc.label.split('·')) addToken(part)
            }
            if (parsed.headerOk) {
              const matchingRows = parsed.rows
                .filter((row) => {
                  const compact = row.roles.replace(/[-_\s]/g, '').toLowerCase()
                  // BUG-1206：全员五人 = 六人扩编前的历史五人集（CEO+VP-Eng+VP-Sales+COO+CFO），不含 CMO；
                  // 只有全员六人才对当前六角色全匹配。不再用宽松的 /全员/ 把历史五人算成 CMO 参与。
                  if (row.roles.includes(ALL_SIX_ROLES_LABEL)) return true
                  if (row.roles.includes(ALL_FIVE_ROLES_LABEL)) return HISTORICAL_FIVE_ROLE_IDS.has(roleId)
                  // BUG-1225：历史合写归一——「全员+…」随日期 curation：2026-11-05 扩编前只算历史五人，之后才是六人；
                  // 「全职能」是扩编前的五人全称（老盘 2026-09-24 的「全员+交叉核对」也按五人算）。
                  if (row.roles.includes(ALL_HANDS_PREFIX)) {
                    const sixRoleEra = LEDGER_DATE_RE.test(row.date) && row.date >= '2026-11-05'
                    return sixRoleEra || HISTORICAL_FIVE_ROLE_IDS.has(roleId)
                  }
                  if (row.roles.includes(ALL_FUNCTIONS_LABEL)) return HISTORICAL_FIVE_ROLE_IDS.has(roleId)
                  if (/\ball\b/i.test(row.roles)) return true
                  for (const token of aliases) {
                    if (compact.includes(token)) return true
                  }
                  return false
                })
                // BUG-1207：ledger 文件序不是日期序——按 date 降序取最近 8 条（同日期稳定保留文件序）。
                // BUG-1219：date-pending 占位符比 '2026-…' 大，会排到第一挤掉真日期——无日期一律排最后。
                .sort((left, right) => {
                  const leftDated = LEDGER_DATE_RE.test(left.date)
                  const rightDated = LEDGER_DATE_RE.test(right.date)
                  if (leftDated !== rightDated) return leftDated ? -1 : 1
                  if (!leftDated) return 0
                  return right.date.localeCompare(left.date)
                })
              const boundedMotions = takeBounded(matchingRows, 8)
              if (boundedMotions.truncated) {
                warningTokens.push({
                  key: 'resource.role.recentTruncated',
                  params: { shown: boundedMotions.items.length, total: boundedMotions.total },
                })
              }
              recentMotions = boundedMotions.items.map(row => ({ slug: row.slug, date: row.date, summary: row.summary }))
            } else {
              recentMotions = []
            }
          }
        }
      }
      if (signal.aborted) {
        return { ok: false, error: makeResourceFailure(t('resource.role.notFound'), 'resource.role.notFound') }
      }
      return {
        ok: true,
        value: {
          roleId,
          ...(activeSid === undefined ? {} : { sessionId: activeSid }),
          recentMotions,
          partialWarning: renderPartialWarning(warningTokens, null, t),
          ...(warningTokens.length > 0 ? { partialWarnings: warningTokens } : {}),
        },
      }
    }

    scoped.effect(() => scoped.resources.register({
      protocol: COMPANY_MOTION_PROTOCOL,
      async *open(address, { signal }) {
        const frame = await loadMotionFrame(address, signal)
        if (!signal.aborted) yield frame
      },
    }), 'company-pack: company-motion resource provider')

    scoped.effect(() => scoped.resources.register({
      protocol: COMPANY_ROLE_PROTOCOL,
      async *open(address, { signal }) {
        const frame = await loadRoleFrame(address, signal)
        if (!signal.aborted) yield frame
      },
    }), 'company-pack: company-role resource provider')

    scoped.effect(() => scoped.sidebarRightTabs.register({
      id: MOTION_TAB_ID,
      kind: COMPANY_MOTION_PROTOCOL,
      priority: 'extension',
      keepMounted: true,
      patterns: ['dsh-resource://company-motion/**'],
      title: address => parseCompanyMotionAddress(address)?.slug ?? t('resource.motion.title'),
    }), 'company-pack: company-motion tab type')

    scoped.effect(() => scoped.sidebarRightTabs.register({
      id: ROLE_TAB_ID,
      kind: COMPANY_ROLE_PROTOCOL,
      priority: 'extension',
      keepMounted: true,
      patterns: ['dsh-resource://company-role/**'],
      title: (address) => {
        const roleId = parseCompanyRoleAddress(address)
        return roleId === null ? t('resource.role.title') : roleText(roleId, 'label', t)
      },
    }), 'company-pack: company-role tab type')

    const slotRegistry = scoped.slots as CompanySlotRegistryLike
    scoped.slots.inject('sidebar.right.pane.tab', () => [
      registerCompanySlotEntry(slotRegistry, {
        name: 'sidebar.right.pane.tab',
        key: MOTION_TAB_ID,
        inject: (): MotionDossierInjected => ({
          openFinal: deps.openFinal,
          openCultivation: deps.openCultivation,
          runCheck: deps.runCheck,
          readDraftPreview: deps.readFilePreview,
          reloadResource: async (addr, signal) => toSnapshot(await loadMotionFrame(addr, signal)),
          ...(deps.requestRevision === undefined ? {} : { requestRevision: deps.requestRevision }),
        }),
      }, MotionDossierTab),
      registerCompanySlotEntry(slotRegistry, {
        name: 'sidebar.right.pane.tab',
        key: ROLE_TAB_ID,
        inject: (): RoleProfileInjected => ({
          startRoleSession: deps.startRoleSession,
          openCultivation: (roleId?: RoleId) => { deps.openCultivation(roleId === undefined ? undefined : { roleId }) },
          openMotion,
          reloadResource: async (addr, signal) => toSnapshot(await loadRoleFrame(addr, signal)),
        }),
      }, RoleProfileTab),
    ])

    scoped.slots.inject('sidebar.right.pane.tab.title', () => [
      registerCompanySlotEntry(slotRegistry, { name: 'sidebar.right.pane.tab.title', key: MOTION_TAB_ID }, MotionTabTitle),
      registerCompanySlotEntry(slotRegistry, { name: 'sidebar.right.pane.tab.title', key: ROLE_TAB_ID }, RoleTabTitle),
    ])
  })
}
