/**
 * Full-screen Archive master-detail in-place reader for the bottom-left Archive panel.
 *
 * Reuses `parseCatalog`, `parseMotionLedger`, and `motion-resource-text` helpers directly
 * from `contract/` and `lib/` (zero cross-domain imports into `tabs/`). Selecting any
 * deliverable or ledger motion reads its final document and executive drafts in place
 * without closing Archive or kicking the user back to chat.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Button, Input, MarkdownText, Pill, SegmentedTabs, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { LEDGER_KIND_CANONICAL, parseMotionLedger } from '../../lib/accounting/ledger.ts'

type LedgerRow = ReturnType<typeof parseMotionLedger>['rows'][number]
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { warnUnlessAbort } from '../../lib/shared/error-message.ts'
import type { CompanyKey, CompanyT } from '../locales.ts'
import type { WorkspaceTextRead } from '../contract/cultivation-data.ts'
import type { DeliverablesFocusStore } from '../contract/deliverables-focus-store.ts'
import {
  catalogResultLabel,
  catalogTypeLabel,
  filterCatalog,
  parseCatalog,
  resultTone,
  type CatalogFilter,
  type DeliverablesCatalogEntry,
} from '../contract/deliverables-index.ts'
import { compareLedgerDateDesc, ledgerInline } from '../contract/ledger-helpers.tsx'
import {
  extractDraftCitations,
  findCitedExcerpt,
  formatBusinessBrief,
  motionSlugBase,
  motionSlugDate,
  motionSlugMatches,
  normalizeMotionDir,
  type CompanyMotionDraftEntry,
  type MotionDraftCitation,
} from '../contract/motion-resource-text.ts'
import { CATALOG_READ_LIMIT, LEDGER_READ_LIMIT, MOTION_FINAL_CITATIONS_READ_LIMIT } from '../contract/read-limits.ts'
import { emptyBounded } from '../../lib/shared/bounded.ts'
import { companyMarkdownLabels } from '../contract/resource-addresses.ts'
import { hasOpenOverlaySurface } from '../contract/dom-anchors.ts'
import { useWorkspaceText } from '../contract/workspace-text.ts'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'
import s from './company-hq.module.css'

export interface HqArchiveReaderProps {
  readonly t: CompanyT
  readonly sessionId: SessionId
  readonly mode: 'deliverables' | 'ledger'
  readonly onModeChange: (next: 'deliverables' | 'ledger') => void
  readonly pulseRevision?: number | undefined
  readonly readCatalog: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly readLedger: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly listMotionDrafts?: ((
    sessionId: SessionId,
    dirPath: string,
    signal: AbortSignal,
  ) => Promise<readonly CompanyMotionDraftEntry[]>) | undefined
  readonly readMotionPreview?: ((sessionId: SessionId, path: string, signal: AbortSignal) => Promise<string | null>) | undefined
  readonly readMotionFinalFull?: ((sessionId: SessionId, path: string, signal: AbortSignal) => Promise<WorkspaceTextRead>) | undefined
  readonly deliverablesFocusStore?: DeliverablesFocusStore | undefined
  readonly openFinal: (sessionId: SessionId, path: string) => void
  readonly openMotion?: ((sessionId: SessionId, slug: string) => void) | undefined
  readonly onOpenCultivation?: ((filePath?: string) => void) | undefined
}

interface ArchiveListItem {
  readonly key: string
  readonly slug: string
  readonly title: string
  readonly date: string
  readonly month: string
  readonly type: string
  readonly result: string
  readonly summary: string
  readonly roles: string
  readonly wallClock: string
  readonly archived: boolean
  readonly presented: boolean | null
  readonly finalPath: string | null
  readonly dir: string
  readonly root: string
  readonly ledgered: boolean
}

interface LoadedDossierContent {
  readonly key: string
  readonly loading: boolean
  readonly finalPreview: string | null
  readonly finalFull: string | null
  readonly finalTruncated: boolean
  readonly drafts: readonly CompanyMotionDraftEntry[]
  readonly error: boolean
}

type ActiveDocTab = { readonly kind: 'final' } | { readonly kind: 'draft'; readonly path: string }
const FINAL_DOC_TAB: ActiveDocTab = { kind: 'final' }

const FILTERS: readonly CatalogFilter[] = ['all', 'active', 'archive', 'unledgered', 'unpresented']

const FILTER_KEYS: Readonly<Record<CatalogFilter, CompanyKey>> = {
  all: 'deliverables.filter.all',
  active: 'deliverables.filter.active',
  archive: 'deliverables.filter.archive',
  unledgered: 'deliverables.filter.unledgered',
  unpresented: 'deliverables.filter.unpresented',
}

const LEDGER_KIND_KEYS: Readonly<Record<'decision' | 'production' | 'diagnostic' | 'qa', CompanyKey>> = {
  decision: 'catalog.type.decision',
  production: 'catalog.type.production',
  diagnostic: 'catalog.type.diagnostic',
  qa: 'catalog.type.qa',
}

function ledgerKindLabel(kind: string, t: CompanyT): string {
  const canonical = Object.hasOwn(LEDGER_KIND_CANONICAL, kind) ? LEDGER_KIND_CANONICAL[kind] : undefined
  return canonical === undefined ? kind : t(LEDGER_KIND_KEYS[canonical])
}

function dirFromPath(path: string | null): string | null {
  if (path === null) return null
  const trimmed = path.trim().replace(/\/+$/, '')
  const slash = trimmed.lastIndexOf('/')
  return slash > 0 ? trimmed.slice(0, slash) : null
}

function candidateDirsFor(item: ArchiveListItem): readonly string[] {
  const dirs: string[] = []
  const push = (dir: string): void => { if (dir !== '' && !dirs.includes(dir)) dirs.push(dir) }
  const rootClean = item.root.trim().replace(/\/+$/, '')
  const rawDir = item.dir.trim().replace(/\/+$/, '')
  if (rootClean !== '' && rawDir !== '' && rawDir !== rootClean) {
    push(rawDir.startsWith(`${rootClean}/`) ? rawDir : `${rootClean}/${rawDir}`)
  }
  const fromPath = dirFromPath(item.finalPath)
  if (fromPath !== null) push(fromPath)
  const slugBases = [...new Set([item.slug, motionSlugBase(item.slug)])]
  const datePrefix = /^\d{4}-\d{2}-\d{2}$/.test(item.date) ? item.date : null
  const prefixed = [
    ...(datePrefix === null ? [] : slugBases.map(slug => `${datePrefix}-${slug}`)),
    ...slugBases.filter(slug => motionSlugDate(slug) !== null),
  ]
  for (const slug of [...prefixed, ...slugBases]) {
    for (const root of [RUN_BUNDLE_PATHS.deliverables, RUN_BUNDLE_PATHS.archive]) {
      push(`${root}/${slug}`)
    }
  }
  return dirs
}

function buildDeliverableItems(
  entries: readonly DeliverablesCatalogEntry[],
  ledgerRows: readonly LedgerRow[],
  t: CompanyT,
): ArchiveListItem[] {
  return entries.map((entry) => {
    const ledgerMatch = ledgerRows.find(row => motionSlugMatches(row.slug, entry.slug))
    return {
      key: `deliv:${entry.path}`,
      slug: entry.slug,
      title: entry.title ?? (motionSlugBase(entry.slug) || entry.slug),
      date: entry.kickoff || ledgerMatch?.date || '',
      month: entry.kickoff.slice(0, 7) || t('deliverables.dateMissing'),
      type: entry.type === '' ? '' : catalogTypeLabel(entry.type, t),
      result: entry.result,
      summary: entry.summary,
      roles: ledgerMatch?.roles ?? '',
      wallClock: ledgerMatch?.wallClock ?? '',
      archived: entry.root === RUN_BUNDLE_PATHS.archive,
      presented: entry.presented,
      finalPath: entry.path,
      dir: entry.dir,
      root: entry.root,
      ledgered: entry.ledgered,
    }
  })
}

function buildLedgerItems(
  rows: readonly LedgerRow[],
  catalogEntries: readonly DeliverablesCatalogEntry[],
  t: CompanyT,
): ArchiveListItem[] {
  return rows.map((row, idx) => {
    const catMatch = catalogEntries.find(entry => (
      motionSlugMatches(entry.slug, row.slug)
      || motionSlugMatches(entry.dir, row.slug)
      || motionSlugMatches(normalizeMotionDir(entry.dir, entry.slug), row.slug)
    ))
    return {
      key: `ledger:${row.slug}#${String(idx)}`,
      slug: row.slug,
      title: catMatch?.title ?? (motionSlugBase(row.slug) || row.slug),
      date: row.date,
      month: row.date.slice(0, 7) || t('deliverables.dateMissing'),
      type: row.kind === '' ? '' : ledgerKindLabel(row.kind, t),
      result: catMatch?.result ?? '',
      summary: catMatch?.summary || row.summary,
      roles: row.roles,
      wallClock: row.wallClock,
      archived: catMatch?.root === RUN_BUNDLE_PATHS.archive,
      presented: catMatch?.presented ?? null,
      finalPath: catMatch?.path ?? null,
      dir: catMatch?.dir ?? row.slug,
      root: catMatch?.root ?? RUN_BUNDLE_PATHS.deliverables,
      ledgered: true,
    }
  })
}

const EMPTY_WORKSPACE_TEXT_LOADER = (): Promise<WorkspaceTextRead> => Promise.resolve({ ok: true, text: '', eof: true })

/** Full-screen Archive: single-row toolbar + left 38% list + right 62% in-place reader. */
export function HqArchiveReader({
  t,
  sessionId,
  mode,
  onModeChange,
  pulseRevision,
  readCatalog,
  readLedger,
  listMotionDrafts,
  readMotionPreview,
  readMotionFinalFull,
  deliverablesFocusStore,
  openFinal,
  openMotion,
  onOpenCultivation,
}: HqArchiveReaderProps): ReactNode {
  const [ledgerRequested, setLedgerRequested] = useState(mode === 'ledger')
  if (mode === 'ledger' && !ledgerRequested) {
    setLedgerRequested(true)
  }
  const catalogRead = useWorkspaceText(readCatalog, sessionId, { invalidationKey: pulseRevision })
  const ledgerRead = useWorkspaceText(
    ledgerRequested ? readLedger : EMPTY_WORKSPACE_TEXT_LOADER,
    sessionId,
    { invalidationKey: ledgerRequested ? pulseRevision : undefined },
  )
  const catalog = useMemo(
    () => (catalogRead.state.status === 'ready' && !catalogRead.state.truncated ? parseCatalog(catalogRead.state.text) : null),
    [catalogRead.state],
  )
  const catalogSkipped = catalog?.skipped ?? 0
  const parsedLedger = useMemo(
    () => (ledgerRead.state.status === 'ready' ? parseMotionLedger(ledgerRead.state.text) : null),
    [ledgerRead.state],
  )
  const ledgerBadRowsCount = parsedLedger?.badRows.length ?? 0
  const sortedLedgerRows = useMemo(
    () => (parsedLedger === null ? [] : [...parsedLedger.rows].sort(compareLedgerDateDesc)),
    [parsedLedger],
  )

  const [filter, setFilter] = useState<CatalogFilter>('all')
  const [query, setQuery] = useState('')
  const [selectedKey, setSelectedKey] = useState<string | null>(null)
  const [focusReader, setFocusReader] = useState(false)
  const [activeDoc, setActiveDoc] = useState<ActiveDocTab>(FINAL_DOC_TAB)
  const [activeCitation, setActiveCitation] = useState<MotionDraftCitation | null>(null)
  const [copyFeedback, setCopyFeedback] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [draftCache, setDraftCache] = useState<Readonly<Record<string, string | null>>>({})
  const [loadingDraftPath, setLoadingDraftPath] = useState<string | null>(null)
  const [dossier, setDossier] = useState<LoadedDossierContent>({
    key: '',
    loading: false,
    finalPreview: null,
    finalFull: null,
    finalTruncated: false,
    drafts: [],
    error: false,
  })
  const searchRef = useRef<HTMLInputElement | null>(null)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const markdownLabels = useMemo(() => companyMarkdownLabels(t), [t])

  useEffect(() => () => {
    if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
  }, [])

  // Reset per-workspace selection cleanly on session/workspace switch.
  useEffect(() => {
    setFilter('all')
    setQuery('')
    setSelectedKey(null)
    setActiveDoc(FINAL_DOC_TAB)
    setActiveCitation(null)
    setDraftCache({})
    setLoadingDraftPath(null)
  }, [sessionId])

  const allCatalogEntries = useMemo(() => catalog?.entries ?? [], [catalog])
  const counts = useMemo(() => ({
    total: allCatalogEntries.length,
    active: allCatalogEntries.filter(e => e.root === RUN_BUNDLE_PATHS.deliverables).length,
    archive: allCatalogEntries.filter(e => e.root === RUN_BUNDLE_PATHS.archive).length,
    unledgered: allCatalogEntries.filter(e => !e.ledgered).length,
    unpresented: allCatalogEntries.filter(e => e.presented === false).length,
  }), [allCatalogEntries])

  const effectiveFilter: CatalogFilter = (filter === 'unledgered' && counts.unledgered === 0)
    || (filter === 'unpresented' && counts.unpresented === 0)
    ? 'all'
    : filter

  const rawItems = useMemo(() => {
    if (mode === 'deliverables') {
      return buildDeliverableItems(filterCatalog(allCatalogEntries, effectiveFilter), sortedLedgerRows, t)
    }
    return buildLedgerItems(sortedLedgerRows, allCatalogEntries, t)
  }, [mode, allCatalogEntries, effectiveFilter, sortedLedgerRows, t])

  const trimmedQuery = query.trim().toLowerCase()
  const visibleItems = useMemo(() => {
    if (trimmedQuery === '') return rawItems
    return rawItems.filter(item =>
      item.title.toLowerCase().includes(trimmedQuery)
      || item.slug.toLowerCase().includes(trimmedQuery)
      || item.summary.toLowerCase().includes(trimmedQuery)
      || item.roles.toLowerCase().includes(trimmedQuery)
      || item.date.toLowerCase().includes(trimmedQuery)
      || item.type.toLowerCase().includes(trimmedQuery))
  }, [rawItems, trimmedQuery])

  // Honor deliverablesFocusStore requests in-place (e.g., jumping from a role's recent motion).
  useEffect(() => {
    if (deliverablesFocusStore === undefined) return
    const consumeFocus = (): void => {
      const focus = deliverablesFocusStore.get()
      if (focus === null) return
      const target = focus.target
      const hit = rawItems.find(item => (
        motionSlugMatches(item.slug, target)
        || item.finalPath === target
        || item.dir === target
      ))
      if (hit !== undefined) {
        setSelectedKey(hit.key)
        setActiveDoc(FINAL_DOC_TAB)
        setActiveCitation(null)
        deliverablesFocusStore.consume(focus.id)
      }
    }
    consumeFocus()
    return deliverablesFocusStore.subscribe(consumeFocus)
  }, [deliverablesFocusStore, rawItems])

  const selectedItem = useMemo(() => {
    if (visibleItems.length === 0) return null
    return visibleItems.find(item => item.key === selectedKey) ?? visibleItems[0] ?? null
  }, [visibleItems, selectedKey])

  const selectItem = useCallback((item: ArchiveListItem): void => {
    setSelectedKey(item.key)
    setActiveDoc(FINAL_DOC_TAB)
    setActiveCitation(null)
  }, [])

  // Keyboard navigation: `/` focuses search, `ArrowUp`/`ArrowDown` browses list (yields to overlays & reader prose).
  useEffect(() => {
    if (typeof window === 'undefined') return
    const onKeyDown = (event: KeyboardEvent): void => {
      if (hasOpenOverlaySurface(document)) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName ?? ''
      const isEditable = tag === 'INPUT' || tag === 'TEXTAREA' || target?.isContentEditable === true
      if (isEditable) return
      if (event.key === '/' && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault()
        searchRef.current?.focus()
        return
      }
      if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && visibleItems.length > 0) {
        if (target instanceof Element && target.closest('[data-hq-archive-reader]') !== null) return
        event.preventDefault()
        const curIdx = selectedItem === null ? 0 : visibleItems.findIndex(item => item.key === selectedItem.key)
        const nextIdx = event.key === 'ArrowDown'
          ? Math.min(visibleItems.length - 1, Math.max(0, curIdx) + 1)
          : Math.max(0, curIdx - 1)
        const nextItem = visibleItems[nextIdx]
        if (nextItem !== undefined) selectItem(nextItem)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => { window.removeEventListener('keydown', onKeyDown) }
  }, [visibleItems, selectedItem, selectItem])

  // Load selected item's final text and executive drafts in-place.
  useEffect(() => {
    setActiveDoc(FINAL_DOC_TAB)
    setActiveCitation(null)
    setCopyFeedback('idle')
    if (selectedItem === null) {
      setDossier({ key: '', loading: false, finalPreview: null, finalFull: null, finalTruncated: false, drafts: [], error: false })
      return
    }
    const controller = new AbortController()
    const itemKey = selectedItem.key
    setDossier({ key: itemKey, loading: true, finalPreview: null, finalFull: null, finalTruncated: false, drafts: [], error: false })
    setDraftCache({})
    setLoadingDraftPath(null)

    const load = async (): Promise<void> => {
      const dirs = candidateDirsFor(selectedItem)
      let drafts: readonly CompanyMotionDraftEntry[] = []
      if (listMotionDrafts !== undefined) {
        for (const dir of dirs) {
          if (controller.signal.aborted) return
          const sub = await listMotionDrafts(sessionId, `${dir}/drafts`, controller.signal).catch((cause: unknown) => {
            warnUnlessAbort(`company:archive drafts (${dir}/drafts)`, cause)
            return []
          })
          if (sub.length > 0) {
            drafts = sub
            break
          }
          const rootFiles = await listMotionDrafts(sessionId, dir, controller.signal).catch((cause: unknown) => {
            warnUnlessAbort(`company:archive dir (${dir})`, cause)
            return []
          })
          const filteredRoot = rootFiles.filter((entry) => {
            const lower = entry.name.toLowerCase()
            return lower.endsWith('.md') && lower !== 'final.md' && lower !== 'meta.md'
          })
          if (filteredRoot.length > 0) {
            drafts = filteredRoot
            break
          }
        }
      }
      let finalPreview: string | null = null
      let finalFull: string | null = null
      let finalTruncated = false
      let error = false
      if (selectedItem.finalPath !== null) {
        if (readMotionPreview !== undefined) {
          finalPreview = await readMotionPreview(sessionId, selectedItem.finalPath, controller.signal).catch((cause: unknown) => {
            warnUnlessAbort('company:archive final preview', cause)
            error = true
            return null
          })
        }
        if (readMotionFinalFull !== undefined) {
          const fullRes = await readMotionFinalFull(sessionId, selectedItem.finalPath, controller.signal).catch((cause: unknown) => {
            warnUnlessAbort('company:archive final full', cause)
            error = true
            return null
          })
          if (fullRes !== null && fullRes.ok) {
            finalFull = fullRes.text
            finalTruncated = !fullRes.eof
          } else if (fullRes !== null) {
            error = true
          }
        }
      }
      if (controller.signal.aborted) return
      setDossier({ key: itemKey, loading: false, finalPreview, finalFull, finalTruncated, drafts, error })
    }
    void load()
    return () => { controller.abort() }
  }, [selectedItem, sessionId, listMotionDrafts, readMotionPreview, readMotionFinalFull])

  // Lazy-load the active draft markdown when switching from final to a draft tab.
  useEffect(() => {
    if (activeDoc.kind !== 'draft' || readMotionPreview === undefined) {
      setLoadingDraftPath(null)
      return
    }
    const path = activeDoc.path
    if (path in draftCache) {
      setLoadingDraftPath(null)
      return
    }
    const controller = new AbortController()
    setLoadingDraftPath(path)
    void readMotionPreview(sessionId, path, controller.signal)
      .then((text) => {
        if (controller.signal.aborted) return
        setDraftCache(prev => ({ ...prev, [path]: text }))
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return
        warnUnlessAbort('company:archive draft preview', cause)
        setDraftCache(prev => ({ ...prev, [path]: null }))
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingDraftPath(null)
      })
    return () => { controller.abort() }
  }, [activeDoc, draftCache, readMotionPreview, sessionId])

  const groupedItems = useMemo(() => {
    const byMonth = new Map<string, ArchiveListItem[]>()
    for (const item of visibleItems) {
      byMonth.set(item.month, [...(byMonth.get(item.month) ?? []), item])
    }
    return [...byMonth.entries()]
  }, [visibleItems])

  const currentDossier = selectedItem !== null && dossier.key === selectedItem.key ? dossier : null
  const citationsResult = useMemo(() => {
    if (currentDossier === null) return emptyBounded<MotionDraftCitation>()
    return extractDraftCitations(currentDossier.finalFull ?? currentDossier.finalPreview, currentDossier.drafts)
  }, [currentDossier])
  const citations = citationsResult.items

  const activeDraftEntry = activeDoc.kind === 'final'
    ? null
    : (currentDossier?.drafts.find(d => d.path === activeDoc.path) ?? null)
  const activeMarkdown = activeDoc.kind === 'final'
    ? (currentDossier?.finalFull ?? currentDossier?.finalPreview ?? null)
    : (draftCache[activeDoc.path] ?? null)

  const citedExcerpt = activeCitation !== null && activeDoc.kind === 'draft' && activeDoc.path === activeCitation.draftPath
    ? findCitedExcerpt(activeMarkdown, activeCitation.section)
    : null

  const handleCopyBrief = (): void => {
    if (selectedItem === null) return
    const brief = formatBusinessBrief({
      slug: selectedItem.slug,
      summary: selectedItem.summary,
      finalPreview: currentDossier?.finalPreview ?? null,
    })
    const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined
    if (clip === undefined || typeof clip.writeText !== 'function') {
      setCopyFeedback('failed')
      return
    }
    void clip.writeText(brief).then(() => {
      setCopyFeedback('copied')
      if (copyTimerRef.current !== null) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => { setCopyFeedback('idle') }, 2000)
    }).catch((cause: unknown) => {
      warnUnlessAbort('company:archive copy brief', cause)
      setCopyFeedback('failed')
    })
  }

  const catalogProblem = catalogRead.state.status === 'unreadable'
    ? t('deliverables.unreadable')
    : catalogRead.state.status === 'ready' && catalogRead.state.truncated
      ? t('deliverables.tooLarge', { limit: CATALOG_READ_LIMIT })
      : catalogRead.state.status === 'ready' && catalog === null
        ? t('deliverables.badShape')
        : null
  const ledgerProblem = ledgerRead.state.status === 'unreadable'
    ? t('ledger.unreadable')
    : ledgerRead.state.status === 'ready' && ledgerRead.state.truncated
      ? t('ledger.truncated', { limit: LEDGER_READ_LIMIT })
      : parsedLedger !== null && !parsedLedger.headerOk
        ? t('ledger.headerMismatch')
        : null

  const activeProblem = mode === 'deliverables' ? catalogProblem : ledgerProblem
  const activeLoading = mode === 'deliverables'
    ? catalogRead.state.status === 'loading'
    : ledgerRead.state.status === 'loading'

  const filterCount = (key: CatalogFilter): number => (
    key === 'all' ? counts.total
      : key === 'active' ? counts.active
        : key === 'archive' ? counts.archive
          : key === 'unledgered' ? counts.unledgered
            : counts.unpresented
  )

  return (
    <div className={cx(s['wk-hq-archive-shell'])} data-hq-space="outcomes" data-hq-archive-workbench="">
      <div className={cx(s['wk-hq-archive-toolbar'])} data-hq-archive-toolbar="">
        <div className={cx(s['wk-hq-archive-toolbar-inner'])}>
          <div className={cx(primitivesCss['wk-tablist-scroll'])}>
            <SegmentedTabs<'deliverables' | 'ledger'>
              size="sm"
              className={cx(s['wk-hq-tabs'])}
              label={t('hq.outcomes.title')}
              value={mode}
              onChange={onModeChange}
              items={[
                {
                  value: 'deliverables',
                  label: t('hq.archive.tabDeliverables', { count: counts.total }),
                  id: 'company-hq-outcomes-segments-deliverables',
                  panelId: 'company-hq-outcomes-segments-deliverables-panel',
                },
                {
                  value: 'ledger',
                  label: ledgerRequested && ledgerRead.state.status === 'ready'
                    ? t('hq.archive.tabLedger', { count: sortedLedgerRows.length })
                    : t('ledger.listAria'),
                  id: 'company-hq-outcomes-segments-ledger',
                  panelId: 'company-hq-outcomes-segments-ledger-panel',
                },
              ]}
            />
          </div>
          <div className={cx(s['wk-hq-archive-search'])}>
            <Input
              ref={searchRef}
              value={query}
              onChange={(event) => { setQuery(event.currentTarget.value) }}
              placeholder={t('hq.archive.searchHint')}
              aria-label={t('hq.archive.searchHint')}
              data-hq-archive-search=""
            />
          </div>
          {mode === 'deliverables' && counts.total > 0 ? (
            <div className={cx(s['wk-hq-archive-filters'])} role="group" aria-label={t('deliverables.filterAria')}>
              {FILTERS.map(item => (
                (item !== 'unledgered' || counts.unledgered > 0)
                && (item !== 'unpresented' || counts.unpresented > 0) && (
                  <Pill
                    key={item}
                    active={effectiveFilter === item}
                    aria-pressed={effectiveFilter === item}
                    data-hq-archive-filter={item}
                    onClick={() => { setFilter(item) }}
                  >
                    {`${t(FILTER_KEYS[item])} ${String(filterCount(item))}`}
                  </Pill>
                )
              ))}
            </div>
          ) : null}
          <div className={cx(s['wk-hq-archive-toolbar-end'])}>
            <Button
              size="sm"
              variant="ghost"
              data-hq-archive-focus-toggle=""
              aria-pressed={focusReader}
              onClick={() => { setFocusReader(v => !v) }}
            >
              {focusReader ? t('hq.archive.showList') : t('hq.archive.focusReader')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              data-hq-archive-reload=""
              onClick={() => {
                catalogRead.reload()
                ledgerRead.reload()
              }}
            >
              {t('deliverables.reread')}
            </Button>
          </div>
        </div>
      </div>

      <div
        className={cx(s['wk-hq-archive-split'], focusReader && s['wk-hq-archive-split-focus'])}
        data-hq-archive-focus={focusReader ? 'true' : 'false'}
        id={`company-hq-outcomes-segments-${mode}-panel`}
      >
        <div className={cx(s['wk-hq-archive-list'])} role="listbox" aria-label={t('hq.outcomes.title')} data-hq-archive-list="">
          {activeProblem !== null ? (
            <div className={cx(primitivesCss['wk-error'])} role="alert">{activeProblem}</div>
          ) : null}
          {mode === 'deliverables' && catalogSkipped > 0 ? (
            <div className={cx(primitivesCss['wk-error'])} role="status">{t('deliverables.skipped', { count: catalogSkipped })}</div>
          ) : null}
          {mode === 'ledger' && ledgerBadRowsCount > 0 ? (
            <div className={cx(primitivesCss['wk-error'])} role="status">{t('ledger.badRows', { count: ledgerBadRowsCount })}</div>
          ) : null}
          {activeLoading ? (
            <div className={cx(s['wk-hq-empty'])}>{mode === 'deliverables' ? t('deliverables.loading') : t('ledger.loading')}</div>
          ) : visibleItems.length === 0 ? (
            <div className={cx(s['wk-hq-empty'])}>
              <span>{trimmedQuery !== '' ? t('deliverables.emptySearch', { query: query.trim() }) : (mode === 'deliverables' ? t('deliverables.emptyAll') : t('ledger.emptyAll'))}</span>
              {trimmedQuery !== '' ? (
                <Button size="sm" variant="ghost" onClick={() => { setQuery('') }}>{t('deliverables.clearSearch')}</Button>
              ) : null}
            </div>
          ) : (
            groupedItems.map(([month, rows]) => (
              <div key={month} className={cx(s['wk-hq-archive-group'])}>
                <div className={cx(s['wk-hq-archive-month'])}>{t('deliverables.monthCount', { month, count: rows.length })}</div>
                {rows.map((item) => {
                  const isSelected = selectedItem?.key === item.key
                  return (
                    <button
                      key={item.key}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      data-hq-archive-item={item.slug}
                      className={cx(s['wk-hq-archive-row'], isSelected && s['wk-hq-archive-row-selected'])}
                      onClick={() => { selectItem(item) }}
                    >
                      <div className={cx(s['wk-hq-archive-row-top'])}>
                        <span className={cx(s['wk-hq-archive-row-title'])}>{item.title}</span>
                        {item.result !== '' ? (
                          <Tag tone={resultTone(item.result)}>{catalogResultLabel(item.result, t)}</Tag>
                        ) : item.archived ? (
                          <Tag tone="outline">{t('deliverables.archived')}</Tag>
                        ) : null}
                      </div>
                      {item.summary !== '' ? (
                        <div className={cx(s['wk-hq-archive-row-sum'])}>{ledgerInline(item.summary)}</div>
                      ) : null}
                      <div className={cx(s['wk-hq-archive-row-meta'])}>
                        {[item.date || t('deliverables.dateMissing'), item.type, item.roles, mode === 'ledger' ? item.wallClock : '']
                          .filter(v => v.trim() !== '')
                          .join(' · ')}
                      </div>
                    </button>
                  )
                })}
              </div>
            ))
          )}
          <p className={cx(s['wk-hq-archive-same-source'])} data-hq-archive-same-source="">
            {t('hq.archive.sameSource')}
          </p>
        </div>

        <div className={cx(s['wk-hq-archive-reader'])} data-hq-archive-reader="">
          {selectedItem === null ? (
            <div className={cx(s['wk-hq-empty'])}>{t('hq.archive.emptySelect')}</div>
          ) : (
            <div className={cx(s['wk-hq-reader-inner'])}>
              <div className={cx(s['wk-hq-reader-head'])}>
                <div className={cx(s['wk-hq-reader-title-col'])}>
                  <div className={cx(s['wk-hq-reader-title-row'])}>
                    <h2 className={cx(s['wk-hq-reader-title'])} data-hq-reader-title="">{selectedItem.title}</h2>
                    {selectedItem.result !== '' ? (
                      <Tag tone={resultTone(selectedItem.result)}>{catalogResultLabel(selectedItem.result, t)}</Tag>
                    ) : null}
                    {selectedItem.presented === true ? <Tag tone="success">{t('resource.motion.presented')}</Tag> : null}
                    {selectedItem.presented === false ? <Tag tone="warning">{t('resource.motion.notPresented')}</Tag> : null}
                    {selectedItem.archived ? <Tag tone="outline">{t('deliverables.archived')}</Tag> : null}
                  </div>
                  <div className={cx(primitivesCss['wk-meta'])}>
                    {[selectedItem.date, selectedItem.type, selectedItem.roles, selectedItem.wallClock]
                      .filter(v => v.trim() !== '')
                      .join(' · ')}
                  </div>
                </div>
                <div className={cx(s['wk-hq-reader-actions'])}>
                  <Button size="sm" variant="outline" data-hq-reader-copy="" onClick={handleCopyBrief}>
                    {copyFeedback === 'copied'
                      ? t('resource.motion.briefCopied')
                      : copyFeedback === 'failed'
                        ? t('resource.motion.briefCopyFailed')
                        : t('resource.motion.copyBrief')}
                  </Button>
                  {onOpenCultivation !== undefined ? (
                    <Button
                      size="sm"
                      variant="outline"
                      data-hq-reader-cultivate=""
                      onClick={() => { onOpenCultivation(selectedItem.finalPath ?? undefined) }}
                    >
                      {t('resource.motion.cultivate')}
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    variant="ghost"
                    data-hq-reader-open-chat=""
                    onClick={() => {
                      if (selectedItem.finalPath !== null) openFinal(sessionId, selectedItem.finalPath)
                      else openMotion?.(sessionId, selectedItem.slug)
                    }}
                  >
                    {t('hq.archive.openInChat')}
                  </Button>
                </div>
              </div>

              {selectedItem.summary !== '' ? (
                <div className={cx(s['wk-hq-reader-summary'])} data-hq-reader-summary="">
                  <div className={cx(primitivesCss['wk-meta'])}>{t('resource.motion.execSummaryHeading')}</div>
                  <p className={cx(s['wk-hq-reader-summary-text'])}>{ledgerInline(selectedItem.summary)}</p>
                </div>
              ) : null}

              {citations.length > 0 ? (
                <div className={cx(s['wk-hq-reader-citations'])} data-hq-reader-citations="">
                  <span className={cx(primitivesCss['wk-meta'])}>{t('resource.motion.citationsHeading')}</span>
                  {citations.map(citation => (
                    <Pill
                      key={citation.id}
                      active={activeCitation?.id === citation.id}
                      aria-pressed={activeCitation?.id === citation.id}
                      data-hq-reader-citation={citation.draftName}
                      onClick={() => {
                        setActiveDoc({ kind: 'draft', path: citation.draftPath })
                        setActiveCitation(citation)
                      }}
                    >
                      {citation.label}
                    </Pill>
                  ))}
                  {citationsResult.truncated ? (
                    <span className={cx(primitivesCss['wk-meta'])}>
                      {t('resource.motion.citationsTruncated', { shown: citations.length, total: citationsResult.total })}
                    </span>
                  ) : null}
                </div>
              ) : null}

              {(selectedItem.finalPath !== null || (currentDossier?.drafts.length ?? 0) > 0) ? (
                <div className={cx(s['wk-hq-underline-tabs'])} role="group" aria-label={t('resource.motion.previewHeading')}>
                  {selectedItem.finalPath !== null ? (
                    <button
                      type="button"
                      aria-pressed={activeDoc.kind === 'final'}
                      data-hq-reader-doc="final"
                      className={cx(s['wk-hq-underline-tab'], activeDoc.kind === 'final' && s['wk-hq-underline-tab-active'])}
                      onClick={() => { setActiveDoc(FINAL_DOC_TAB); setActiveCitation(null) }}
                    >
                      {t('resource.motion.finalTab')}
                    </button>
                  ) : null}
                  {(currentDossier?.drafts ?? []).map(draft => (
                    <button
                      key={draft.path}
                      type="button"
                      aria-pressed={activeDoc.kind === 'draft' && activeDoc.path === draft.path}
                      data-hq-reader-doc={draft.name}
                      className={cx(
                        s['wk-hq-underline-tab'],
                        activeDoc.kind === 'draft' && activeDoc.path === draft.path && s['wk-hq-underline-tab-active'],
                      )}
                      onClick={() => { setActiveDoc({ kind: 'draft', path: draft.path }); setActiveCitation(null) }}
                    >
                      {t('hq.archive.draftTab', { name: draft.name })}
                    </button>
                  ))}
                </div>
              ) : null}

              {currentDossier?.finalTruncated === true && activeDoc.kind === 'final' ? (
                <div className={cx(primitivesCss['wk-meta'])}>
                  {t('motion.finalTruncated', { limit: MOTION_FINAL_CITATIONS_READ_LIMIT })}
                </div>
              ) : null}

              {citedExcerpt !== null ? (
                <div className={cx(s['wk-hq-reader-cite-box'])} data-hq-reader-cite-highlight="">
                  <div className={cx(primitivesCss['wk-meta'])}>
                    {t('resource.motion.citationHighlightTitle', { label: activeCitation?.label ?? activeDraftEntry?.name ?? '' })}
                  </div>
                  <MarkdownText text={citedExcerpt} variant="compact" labels={markdownLabels} />
                </div>
              ) : null}

              {currentDossier?.loading === true || loadingDraftPath !== null ? (
                <div className={cx(primitivesCss['wk-meta'])}>{t('hq.archive.loadingReader')}</div>
              ) : activeMarkdown !== null && activeMarkdown.trim() !== '' ? (
                <article className={cx(s['wk-hq-reader-prose'])} data-hq-reader-prose="">
                  <MarkdownText text={activeMarkdown} variant="compact" labels={markdownLabels} />
                </article>
              ) : currentDossier?.error === true && activeDoc.kind === 'final' ? (
                <p className={cx(primitivesCss['wk-error'])} role="alert" data-hq-reader-error="">
                  {t('deliverables.unreadable')}
                </p>
              ) : selectedItem.finalPath === null && activeDoc.kind === 'final' ? (
                <div className={cx(s['wk-hq-empty'])}>{t('hq.archive.ledgerNoFinal')}</div>
              ) : (
                <div className={cx(s['wk-hq-empty'])}>
                  {activeDoc.kind === 'final' ? t('resource.motion.noPreviewYet') : t('resource.motion.draftUnavailable')}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
