/** 动议卷宗右栏页签（W5 从 company-resources.tsx 抽出）。 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Button, MarkdownText, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ResourceSnapshot } from '@deepseek-ai/dsh-client-resources/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { CompanyKey } from '../locales.ts'
import { COMPANY_NS } from '../locales.ts'
import { warnUnlessAbort } from '../../lib/shared/error-message.ts'
import { cx } from '../contract/cx.ts'
import { isFloatingPaneInfo } from '../contract/PanelFrame.tsx'
import { ledgerInline } from '../contract/ledger-helpers.tsx'
import primitivesCss from '../contract/primitives.module.css'
import uxSharedCss from './ux-shared.module.css'
import s from './company-resources.module.css'
import { clipBoardOf, renderPartialWarning, translateResourceFailure, warnUnexpectedResourceError } from './company-resources-plumbing.tsx'
import { useRefreshableResource } from './company-resource-refresh.ts'
import { emptyBounded } from '../../lib/shared/bounded.ts'
import { collectPendingSources } from '../../lib/presence/pending-sources.ts'
import { catalogResultLabel, catalogTypeLabel, resultTone } from '../contract/deliverables-index.ts'
import { companyMarkdownLabels } from '../contract/resource-addresses.ts'
import { normalizeMotionDir, motionSlugBase, motionSlugMatches, extractDraftCitations, findCitedExcerpt, formatBusinessBrief, type CompanyMotionDraftEntry, type MotionDraftCitation, type CompanyMotionResourceData, type MotionCheckKind, type MotionCheckOutcome } from '../contract/motion-resource-text.ts'
import type { MotionCheckIntentStore } from '../contract/motion-check-intent-store.ts'

export interface MotionDossierInjected {
  readonly openFinal: (sessionId: SessionId, path: string) => void
  readonly openCultivation: (context?: { readonly filePath?: string }) => void
  readonly runCheck?: ((sessionId: SessionId, kind: MotionCheckKind, dir: string) => Promise<MotionCheckOutcome>) | undefined
  readonly readDraftPreview?: ((sessionId: SessionId, path: string, signal: AbortSignal) => Promise<string | null>) | undefined
  readonly requestRevision?: ((sessionId: SessionId, prompt: string) => void) | undefined
  readonly onCopyBrief?: ((text: string) => Promise<void> | void) | undefined
  readonly reloadResource?: ((address: string, signal: AbortSignal) => Promise<ResourceSnapshot<CompanyMotionResourceData>>) | undefined
  readonly motionCheckIntentStore?: MotionCheckIntentStore | undefined
  readonly closeRightbar?: (() => void) | undefined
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
  motionCheckIntentStore,
  closeRightbar,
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
  const [intentTick, setIntentTick] = useState(0)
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

  const executeUnifiedCheck = useCallback((targetSessionId: SessionId, checkDirArg: string, isArchivedArg: boolean) => {
    if (typeof runCheck !== 'function' || runningCheck !== null || isArchivedArg) return
    const runId = ++runSeqRef.current
    setRunningCheck('all')
    setUnifiedChecks(null)
    void (async () => {
      const results: UnifiedCheckItem[] = []
      for (const item of MOTION_CHECKS) {
        try {
          const outcome = await runCheck(targetSessionId, item.kind, checkDirArg)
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
  }, [runCheck, runningCheck, mountedRef])

  useEffect(() => {
    if (motionCheckIntentStore === undefined) return
    return motionCheckIntentStore.subscribe(() => { setIntentTick(tick => tick + 1) })
  }, [motionCheckIntentStore])

  useEffect(() => {
    if (motionCheckIntentStore === undefined || data === undefined || runCheck === undefined) return
    if (data.archived === true || runningCheck !== null) return
    const intent = motionCheckIntentStore.get()
    if (intent === null) return
    if (data.sessionId !== intent.sessionId || !motionSlugMatches(data.slug, intent.slug)) return
    motionCheckIntentStore.consume(intent.id)
    executeUnifiedCheck(data.sessionId, normalizeMotionDir(data.dir, data.slug), false)
  }, [motionCheckIntentStore, intentTick, data, runCheck, runningCheck, executeUnifiedCheck])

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
    executeUnifiedCheck(data.sessionId, checkDir, isArchived)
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
  // UX-17：仅在引用带显式 section 时渲染高亮摘录（无 section 不再重复渲染整份草稿），且用 MarkdownText 呈现。
  const hasCitationSection = activeCitation?.section !== undefined && activeCitation.section.trim() !== ''
  const citedExcerpt = hasCitationSection && activeDoc !== 'final' && activeDoc.path === activeCitation.draftPath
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
            {isArchived ? <span data-motion-archived-badge=""><Tag tone="outline">{t('resource.motion.archivedReadOnly')}</Tag></span> : null}
            {!isFloatingPaneInfo(info) && info.sidebar.fullscreen && closeRightbar !== undefined ? (
              <Button size="sm" variant="outline" data-company-narrow-close="" onClick={closeRightbar}>
                {t('layout.closeRightbar')}
              </Button>
            ) : null}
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
              title={isArchived ? t('resource.motion.archivedChecksNote') : undefined}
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
                title={t('resource.motion.citationTooltip', { name: citation.draftName })}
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
                const openLabel = t('resource.motion.openDraftTab', { name: draft.name })
                return (
                  <span key={draft.path} className={cx(s['wk-resource-draft-chip'])}>
                    <Button
                      size="sm"
                      variant={isSelected ? 'primary' : 'ghost'}
                      aria-pressed={isSelected}
                      data-motion-view-doc={draft.name}
                      onClick={() => { setSelectedDoc(draft); setActiveCitation(null) }}
                    >
                      {draft.name}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className={cx(s['wk-resource-draft-open'])}
                      data-motion-draft={draft.name}
                      aria-label={openLabel}
                      title={openLabel}
                      onClick={() => { openFinal(data.sessionId, draft.path) }}
                    >
                      <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                        <path d="M9.5 2.5H13.5V6.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" strokeLinejoin="round" />
                        <path d="M13.2 2.8L7.5 8.5" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
                        <path
                          d="M12.5 9.5V12.5A1 1 0 0 1 11.5 13.5H3.5A1 1 0 0 1 2.5 12.5V4.5A1 1 0 0 1 3.5 3.5H6.5"
                          stroke="currentColor"
                          strokeWidth="1.35"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </Button>
                  </span>
                )
              })}
            </div>
          ) : (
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
          )}
        </section>
      ) : null}

      {citedExcerpt !== null ? (
        <div className={cx(s['wk-dossier-citation-highlight'])} data-motion-citation-highlight="">
          <div className={cx(primitivesCss['wk-section-title'])}>
            {t('resource.motion.citationHighlightTitle', { label: activeCitation?.label ?? activeDocLabel })}
          </div>
          <div className={cx(s['wk-dossier-citation-excerpt'])}>
            <MarkdownText text={citedExcerpt} variant="compact" labels={labels} />
          </div>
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

