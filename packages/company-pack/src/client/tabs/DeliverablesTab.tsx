/**
 * 成品目录页签（2026-10-19 成品台账卡）：只读渲染 `kb/deliverables-index.json`。
 *
 * UX 取向：
 * - **按成品列，不按动议列**：一行 = 一份 final.md；slug + meta 的一句话结论 + 类型/结果，
 *   点「打开」在右栏预览 final.md。
 * - **静态索引说真话**：数据来自本部署 host 生成的 JSON，不轮询；页签头显示「静态索引 · 生成于 …」，
 *   提供「重读」按钮（host 在 present 后重生成，页面只重读当前文件），不假装实时。
 * - **先看结论，再看细节**：一句话结论复用 `LedgerSummary`（2 行钳制 + 全文入口，键盘/触屏可用）；
 *   slug / 日期 / 类型 / 结果 / 活跃或归档或台账外都是可扫的次要信息。
 * - **分组 + 筛选**：按月分组；全部/活跃/归档/台账外四档，44 条也不至于糊成一片。
 * - **空/错/加载**：缺索引不静默给空表，明确提示检查 host 与 workspace。
 */
import { CATALOG_READ_LIMIT } from '../contract/read-limits.ts'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Button, HoverCard, HoverCardGroup, Input, MarkdownText, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { StateNote } from './company-panels.tsx'
import { PanelFrame, type PanelFrameProps } from '../contract/PanelFrame.tsx'
import { LedgerSummary } from './LedgerTab.tsx'
import { companyMarkdownLabels } from '../contract/resource-addresses.ts'
import { useLeadCompanySessionPulse, useWorkspaceText } from '../contract/workspace-text.ts'
import { defaultCompanyT, type CompanyKey, type CompanyT } from '../locales.ts'
import { joinList, listSeparator } from '../contract/list-separator.ts'
import type { DeliverablesFocusStore } from '../contract/deliverables-focus-store.ts'
import type { DeliverablesTabInjected, DeliverablesTabProps } from '../contract/hq-views.ts'
import {
  catalogResultLabel,
  catalogTypeLabel,
  filterCatalog,
  parseCatalog,
  resultTone,
  type CatalogFilter,
  type DeliverablesCatalog,
  type DeliverablesCatalogEntry,
} from '../contract/deliverables-index.ts'
export { catalogResultLabel, catalogTypeLabel, resultTone, type DeliverablesTabInjected, type DeliverablesTabProps }
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'
import s from './tabs.module.css'

type Filter = CatalogFilter

const FILTERS: readonly Filter[] = ['all', 'active', 'archive', 'unledgered', 'unpresented']

const FILTER_KEYS: Readonly<Record<Filter, CompanyKey>> = {
  all: 'deliverables.filter.all',
  active: 'deliverables.filter.active',
  archive: 'deliverables.filter.archive',
  unledgered: 'deliverables.filter.unledgered',
  unpresented: 'deliverables.filter.unpresented',
}

function filterLabel(key: Filter, t: CompanyT): string {
  return t(FILTER_KEYS[key])
}

function rowAria(entry: DeliverablesCatalogEntry, t: CompanyT): string {
  const type = entry.type === '' ? t('deliverables.untyped') : catalogTypeLabel(entry.type, t)
  const result = entry.result === '' ? t('deliverables.unfilledResult') : catalogResultLabel(entry.result, t)
  const tags: string[] = []
  if (entry.root === RUN_BUNDLE_PATHS.archive) tags.push(t('deliverables.archived'))
  if (!entry.ledgered) tags.push(t('deliverables.unledgeredTag'))
  if (entry.presented === false) tags.push(t('deliverables.notPresentedTag'))
  if (entry.presented === null) tags.push(t('deliverables.presentUnknownTag'))
  return joinList([`${entry.kickoff || t('deliverables.dateMissing')} ${entry.title ?? entry.slug}`, type, result, ...tags], listSeparator(t))
}

function isRequirementRef(target: string): boolean {
  return /^(REQ|MR)-\d+$/i.test(target.trim())
}

function matchesFocusTarget(entry: DeliverablesCatalogEntry, target: string): boolean {
  if (entry.dir === target || entry.slug === target || entry.path === target) return true
  if (!isRequirementRef(target)) return false
  const needle = target.trim().toLowerCase()
  return entry.slug.toLowerCase().includes(needle)
    || (entry.title ?? '').toLowerCase().includes(needle)
    || entry.summary.toLowerCase().includes(needle)
    || entry.dir.toLowerCase().includes(needle)
    || entry.path.toLowerCase().includes(needle)
}

const defaultT = defaultCompanyT

/** 生成时间 → 按当前语言格式化为稳定、可读的 UTC/世界时文案（不依赖浏览器时区）。 */
export function formatGeneratedAt(value: string, t: CompanyT = defaultT): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(value)
  if (match === null) return value
  return t('deliverables.timeUtc', { date: match.slice(1, 2).join(''), time: match.slice(2, 3).join('') })
}

/** 目录视图（纯展示 + 本地筛选；数据读取在页签体内，便于 keyless 静态渲染）。 */
export function DeliverablesView({ catalog, sessionId, openFinal, openMotion, onRefresh, refreshTitle, focusStore, t = defaultT }: {
  readonly catalog: DeliverablesCatalog
  readonly sessionId: SessionId
  readonly openFinal: (sessionId: SessionId, path: string) => void
  readonly openMotion?: ((sessionId: SessionId, slug: string) => void) | undefined
  readonly onRefresh?: (() => void) | undefined
  readonly refreshTitle?: string | undefined
  readonly focusStore?: DeliverablesFocusStore | undefined
  readonly t?: CompanyT
}) {
  const [filter, setFilter] = useState<Filter>('all')
  const [searchQuery, setSearchQuery] = useState(() => {
    const focus = focusStore?.get() ?? null
    return focus !== null && isRequirementRef(focus.target) ? focus.target : ''
  })
  const [highlightedTarget, setHighlightedTarget] = useState<string | null>(() => {
    const focus = focusStore?.get() ?? null
    return focus === null ? null : focus.target
  })
  // BUG-1199：滚动是一次性动作（focus 请求的 nonce），与高亮样式解耦——否则每次无关重渲染都会重滚。
  const [scrollRequest, setScrollRequest] = useState(0)
  const [focusTick, setFocusTick] = useState(0)
  const listRef = useRef<HTMLDivElement | null>(null)
  const prevSessionRef = useRef(sessionId)
  const markdownLabels = useMemo(() => companyMarkdownLabels(t), [t])
  useEffect(() => {
    if (prevSessionRef.current !== sessionId) {
      prevSessionRef.current = sessionId
      // UI-24：若切会话同时携带着待消费的跨会话聚焦请求，保留聚焦状态以免竞态抹除。
      if (focusStore?.get() == null) {
        setFilter('all')
        setSearchQuery('')
        setHighlightedTarget(null)
        setScrollRequest(0)
      }
    }
  }, [sessionId, focusStore])
  useEffect(() => {
    if (focusStore === undefined) return
    return focusStore.subscribe(() => { setFocusTick(tick => tick + 1) })
  }, [focusStore])
  useEffect(() => {
    if (focusStore === undefined) return
    const focus = focusStore.get()
    if (focus === null) return
    setHighlightedTarget(focus.target)
    setScrollRequest(value => value + 1)
    if (isRequirementRef(focus.target)) setSearchQuery(focus.target)
    else setSearchQuery('')
    setFilter('all')
    focusStore.consume(focus.id)
  }, [focusStore, sessionId, focusTick])
  const entries = catalog.entries
  const counts = useMemo(() => ({
    total: entries.length,
    active: entries.filter(entry => entry.root === RUN_BUNDLE_PATHS.deliverables).length,
    archive: entries.filter(entry => entry.root === RUN_BUNDLE_PATHS.archive).length,
    unledgered: entries.filter(entry => !entry.ledgered).length,
    presented: entries.filter(entry => entry.presented === true).length,
    notPresented: entries.filter(entry => entry.presented === false).length,
    presentUnknown: entries.filter(entry => entry.presented === null).length,
  }), [entries])
  const activeFilter: Filter = (filter === 'unledgered' && counts.unledgered === 0)
    || (filter === 'unpresented' && counts.notPresented === 0)
    ? 'all'
    : filter
  const prevCountsRef = useRef(counts)
  useEffect(() => {
    const prev = prevCountsRef.current
    prevCountsRef.current = counts
    if (activeFilter !== filter) {
      setFilter('all')
      return
    }
    if (
      (filter === 'active' && prev.active > 0 && counts.active === 0)
      || (filter === 'archive' && prev.archive > 0 && counts.archive === 0)
    ) {
      setFilter('all')
    }
  }, [activeFilter, filter, counts])
  const trimmedSearch = searchQuery.trim().toLowerCase()
  const filteredByTag = filterCatalog(entries, activeFilter)
  const filtered = trimmedSearch === ''
    ? filteredByTag
    : filteredByTag.filter(entry =>
      entry.slug.toLowerCase().includes(trimmedSearch)
        || (entry.title ?? '').toLowerCase().includes(trimmedSearch)
        || entry.dir.toLowerCase().includes(trimmedSearch)
        || entry.path.toLowerCase().includes(trimmedSearch)
        || entry.summary.toLowerCase().includes(trimmedSearch)
        || entry.kickoff.toLowerCase().includes(trimmedSearch)
        || (entry.type === '' ? '' : catalogTypeLabel(entry.type, t).toLowerCase()).includes(trimmedSearch))
  useEffect(() => {
    if (scrollRequest === 0 || highlightedTarget === null || listRef.current === null) return
    const targetEl = listRef.current.querySelector('[data-highlighted="true"]') as { readonly scrollIntoView?: (options?: ScrollIntoViewOptions) => void } | null
    // 盲审：目标尚未进入目录（目录刷新/新成品迟到）时保留 pending，等 filtered 变化后再滚一次；
    // 滚成功后把 nonce 清零——之后任何无关重渲染都不会再滚。
    if (targetEl === null) return
    targetEl.scrollIntoView?.({ block: 'nearest' })
    setScrollRequest(0)
  }, [scrollRequest, highlightedTarget, filtered])
  const groups = useMemo(() => {
    const byMonth = new Map<string, DeliverablesCatalogEntry[]>()
    for (const entry of filtered) {
      const month = entry.kickoff.slice(0, 7) || t('deliverables.dateMissing')
      byMonth.set(month, [...(byMonth.get(month) ?? []), entry])
    }
    return [...byMonth.entries()]
  }, [filtered, t])
  const filterCount = (key: Filter): number => key === 'all' ? counts.total
    : key === 'active' ? counts.active
      : key === 'archive' ? counts.archive
        : key === 'unledgered' ? counts.unledgered
          : counts.notPresented

  return (
    <>
      {catalog.skipped > 0 && <div className={cx(primitivesCss['wk-error'])}>{t('deliverables.skipped', { count: catalog.skipped })}</div>}
      {counts.total > 0 ? (
        <>
          <div className={cx(s['wk-catalog-summary'])} aria-label={t('deliverables.statsAria')}>
            <span>{t('deliverables.totalPrefix')} <strong>{counts.total}</strong> {counts.total === 1 ? t('deliverables.totalSuffixOne') : t('deliverables.totalSuffix')}</span>
            {counts.presented > 0 && <Tag tone="success">{t('deliverables.presented', { count: counts.presented })}</Tag>}
            {counts.notPresented > 0 && <Tag tone="warning">{t('deliverables.notPresented', { count: counts.notPresented })}</Tag>}
            {counts.unledgered > 0 && <Tag tone="warning">{t('deliverables.unledgered', { count: counts.unledgered })}</Tag>}
            {counts.presentUnknown > 0 && <Tag tone="outline">{t('deliverables.presentUnknown', { count: counts.presentUnknown })}</Tag>}
            {onRefresh !== undefined && (
              <Button size="sm" variant="ghost" className={cx(s['wk-catalog-refresh'])} title={refreshTitle} onClick={onRefresh}>
                {t('deliverables.reread')}
              </Button>
            )}
          </div>
          <div className={cx(s['wk-search-bar'])}>
            <Input
              value={searchQuery}
              onChange={(event) => { setSearchQuery(event.currentTarget.value); setHighlightedTarget(null) }}
              placeholder={t('deliverables.searchPlaceholder')}
              aria-label={t('deliverables.searchPlaceholder')}
              data-deliverables-search=""
            />
          </div>
          <div className={cx(s['wk-catalog-filters'])} role="group" aria-label={t('deliverables.filterAria')}>
            {FILTERS.map(item => (
              (item !== 'unledgered' || counts.unledgered > 0)
              && (item !== 'unpresented' || counts.notPresented > 0) && (
                <Button
                  key={item}
                  size="sm"
                  variant={activeFilter === item ? 'primary' : 'ghost'}
                  aria-pressed={activeFilter === item}
                  onClick={() => { setFilter(item) }}
                >
                  {filterLabel(item, t)} {filterCount(item)}
                </Button>
              )
            ))}
          </div>
        </>
      ) : null}
      {filtered.length === 0
        ? (
          counts.total === 0
            ? (
              <div className={cx(s['wk-empty-row'])}>
                <StateNote text={t('deliverables.emptyAll')} />
                {trimmedSearch !== '' ? (
                  <Button size="sm" variant="ghost" onClick={() => { setSearchQuery(''); setHighlightedTarget(null) }}>
                    {t('deliverables.clearSearch')}
                  </Button>
                ) : null}
                {onRefresh !== undefined ? (
                  <Button size="sm" variant="ghost" title={refreshTitle} onClick={onRefresh}>
                    {t('deliverables.reread')}
                  </Button>
                ) : null}
              </div>
            )
            : trimmedSearch !== ''
              ? (
                <div className={cx(s['wk-empty-row'])}>
                  <StateNote text={t('deliverables.emptySearch', { query: searchQuery.trim() })} />
                  <Button size="sm" variant="ghost" onClick={() => { setSearchQuery(''); setHighlightedTarget(null) }}>
                    {t('deliverables.clearSearch')}
                  </Button>
                </div>
              )
              : <StateNote text={t('deliverables.emptyFilter')} />
        )
        : (
          <HoverCardGroup className={cx(s['wk-deliverable-list'])}>
            <div ref={listRef} role="list" aria-label={t('deliverables.listAria')}>
              {groups.map(([month, rows]) => (
                <div key={month} role="group" aria-label={t('deliverables.monthAria', { month })}>
                  <div className={cx(primitivesCss['wk-section-title'])}>{t('deliverables.monthCount', { month, count: rows.length })}</div>
                  {rows.map((entry) => {
                    const isHighlighted = highlightedTarget !== null && matchesFocusTarget(entry, highlightedTarget)
                    const displayTitle = entry.title ?? entry.slug
                    const hasSeparateSlug = entry.title !== undefined && entry.title !== entry.slug
                    const previewMd = `**${displayTitle}**\n\n${entry.summary || t('deliverables.summaryMissing')}`
                    const slugEl = openMotion === undefined ? (
                      <span className={cx(s['wk-deliverable-slug'])}>{displayTitle}</span>
                    ) : (
                      <button
                        type="button"
                        className={cx(s['wk-row-link'], s['wk-deliverable-slug'])}
                        aria-label={t('ledger.openDossier', { slug: entry.slug })}
                        onClick={() => { openMotion(sessionId, entry.slug) }}
                      >
                        {displayTitle}
                      </button>
                    )
                    const metaParts = [
                      entry.kickoff || t('deliverables.dateMissing'),
                      entry.type === '' ? t('deliverables.untyped') : catalogTypeLabel(entry.type, t),
                      ...(hasSeparateSlug ? [entry.slug] : []),
                    ]
                    return (
                      <div
                        key={entry.path}
                        role="listitem"
                        className={cx(primitivesCss['wk-row'], s['wk-deliverable-item'], s['wk-deliverable-row'])}
                        data-highlighted={isHighlighted ? 'true' : undefined}
                        aria-label={rowAria(entry, t)}
                      >
                        <span className={cx(primitivesCss['wk-row-name'], s['wk-deliverable-item-name'])}>
                          <Tag tone={resultTone(entry.result)}>{entry.result === '' ? t('deliverables.unfilled') : catalogResultLabel(entry.result, t)}</Tag>
                          <HoverCard
                            grouped
                            inline
                            openDelayMs={300}
                            anchor={slugEl}
                            content={(
                              <div className={cx(s['wk-hover-preview'])}>
                                <MarkdownText text={previewMd} variant="compact" labels={markdownLabels} />
                              </div>
                            )}
                          />
                          {entry.root === RUN_BUNDLE_PATHS.archive && <Tag tone="outline">{t('deliverables.archived')}</Tag>}
                          {!entry.ledgered && <Tag tone="warning">{t('deliverables.unledgeredTag')}</Tag>}
                          {entry.presented === false && <Tag tone="warning">{t('deliverables.notPresentedTag')}</Tag>}
                          {entry.presented === null && <Tag tone="outline">{t('deliverables.presentUnknownTag')}</Tag>}
                          {entry.metaProblem !== null && <span title={entry.metaProblem}><Tag tone="warning">{t('deliverables.metaShape')}</Tag></span>}
                          <span className={cx(s['wk-deliverable-meta'])}>{metaParts.join(' · ')}</span>
                        </span>
                        <LedgerSummary summary={entry.summary || t('deliverables.summaryMissing')} t={t} />
                        <Button
                          size="sm"
                          variant="ghost"
                          className={cx(s['wk-deliverable-open'])}
                          title={t('deliverables.openPath', { path: entry.path })}
                          aria-label={t('deliverables.openAria', { slug: entry.slug })}
                          onClick={() => { openFinal(sessionId, entry.path) }}
                        >
                          {t('deliverables.open')}
                        </Button>
                      </div>
                    )
                  })}
                </div>
              ))}
            </div>
          </HoverCardGroup>
        )}
      <details className={cx(primitivesCss['wk-diag-details'], s['wk-catalog-foot'])}>
        <summary>{t('deliverables.auditDetailsSummary')}</summary>
        <div className={cx(primitivesCss['wk-meta'])}>{t('deliverables.footer')}</div>
      </details>
    </>
  )
}

/**
 * 成品目录页签体。
 * @param props - 槽 props + 注入面。
 * @returns 成品目录。
 */
/** 成品索引顶部的错误（纯函数：文案 key + 参数由状态决定，渲染处只翻译）。 */
export type CatalogProblem =
  | { readonly key: 'deliverables.unreadable' }
  | { readonly key: 'deliverables.tooLarge'; readonly params: { readonly limit: number } }
  | { readonly key: 'deliverables.badShape' }
  | null

/**
 * 成品索引的错误判定（**顺序即语义**，BUG-298）：截断导致的解析失败必须报「超出读取上限」，
 * 不能报「形状不符」——后者会让人以为文件坏了、等 host 重建，而重建也解决不了。
 * @param state - 读取状态机。
 * @param catalog - 解析结果（null = 解析失败或未就绪）。
 * @returns 该显示哪一种错误；null = 无错误。
 */
export function catalogProblemOf(
  state: { readonly status: 'loading' | 'unreadable' | 'ready'; readonly truncated?: boolean },
  catalog: DeliverablesCatalog | null,
): CatalogProblem {
  if (state.status === 'unreadable') return { key: 'deliverables.unreadable' }
  if (state.status !== 'ready') return null
  if (state.truncated === true) return { key: 'deliverables.tooLarge', params: { limit: CATALOG_READ_LIMIT } }
  return catalog === null ? { key: 'deliverables.badShape' } : null
}

export function DeliverablesTab(props: DeliverablesTabProps) {
  const pulse = useLeadCompanySessionPulse(props.sessionId, props.useProjection, props.useSessions, props.leadOf)
  const { state, reload } = useWorkspaceText(props.readCatalog, props.sessionId, { invalidationKey: pulse?.presentedCount })
  const catalog = state.status === 'ready' ? parseCatalog(state.text) : null
  // 顺序很重要（BUG-298）：截断导致的 parse 失败必须报「超出读取上限」，不能报「形状不符」。
  const problem = catalogProblemOf(state, catalog)
  const error = problem === null ? null : props.t(problem.key, 'params' in problem ? problem.params : undefined)

  const compact = props.compact === true
  const refreshTitle = catalog === null
    ? props.t('deliverables.rereadTitle')
    : `${props.t('deliverables.staticIndexGenerated', { time: formatGeneratedAt(catalog.generatedAt, props.t) })} · ${props.t('deliverables.rereadTitle')}`
  const refreshButton = (
    <Button size="sm" variant="ghost" title={refreshTitle} onClick={reload}>
      {props.t('deliverables.reread')}
    </Button>
  )

  return (
    <PanelFrame
      title={props.t('deliverables.title')}
      tone="archive"
      tabProps={props satisfies PanelFrameProps}
      compact={compact}
      refreshLabel={catalog === null ? props.t('deliverables.staticIndex') : props.t('deliverables.staticIndexGenerated', { time: formatGeneratedAt(catalog.generatedAt, props.t) })}
      action={compact ? undefined : refreshButton}
    >
      {error !== null && (
        <div className={cx(s['wk-empty-row'])}>
          <div className={cx(primitivesCss['wk-error'])}>{error}</div>
          {compact ? refreshButton : null}
        </div>
      )}
      {catalog === null && error === null && <StateNote kind="loading" text={props.t('deliverables.loading')} />}
      {catalog !== null && (
        <DeliverablesView
          catalog={catalog}
          sessionId={props.sessionId}
          openFinal={props.openFinal}
          openMotion={props.openMotion}
          onRefresh={compact ? reload : undefined}
          refreshTitle={compact ? refreshTitle : undefined}
          focusStore={props.deliverablesFocusStore}
          t={props.t}
        />
      )}
    </PanelFrame>
  )
}
