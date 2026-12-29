/**
 * 右栏空态「今日案头」（V6.5 Slice 2 · `sidebar.right.tab.guide` chain 槽）：
 * - 公司会话：呈现待拍板快捷入口、近期已交付终稿、Day 0 示范底牌软提示、核心工作区入口，
 *   以及底部低调次级链「浏览工作区原始文件」（不再把 `.dsh-company/` 原始文件怼在首屏）。
 * - 非公司 `standard` 会话与内嵌培养工坊：完全屏蔽公司文案/入口，仅渲染上游原生工具。
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SidebarRightGuideBox } from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import { pendingDecisionCount, type AttentionItem } from '../../lib/presence/attention.ts'
import { asOptional } from '../../lib/shared/guards.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { sessionFileAddress } from '../../lib/deliverables/deliverables-address.ts'
import type { WorkspaceTextRead } from '../contract/cultivation-data.ts'
import type { CompanyIdentity } from '../contract/company-identity.ts'
import { parseCatalog, type DeliverablesCatalogEntry } from '../contract/deliverables-index.ts'
import { CATALOG_READ_LIMIT } from '../contract/read-limits.ts'
import {
  isNonCompanyPreset,
  mergeSessionProjectionValues,
  readCompanyPulse,
  resolveRootSessionId,
  type ProjectionBag,
  type SessionProjectionSnapshotLike,
} from '../contract/workspace-text.ts'
import type { COMPANY_NS } from '../locales.ts'
import type { HqSection } from './company-hq.tsx'
import type { SplitPresetId } from './company-triggers-shortcuts.ts'
import { warnUnlessAbort } from '../../lib/shared/error-message.ts'
import { useScopedAsyncLoad } from '../contract/use-scoped-async-load.ts'
import { isEmbeddedWorkshopSession, subscribeEmbeddedWorkshopSessions } from '../contract/workshop-sessions.ts'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'
import tabIconsCss from '../contract/tab-icons.module.css'
import s from './company-guide.module.css'
import uxSharedCss from './ux-shared.module.css'

export interface PartitionedGuideEntries {
  readonly company: readonly SidebarRightGuideBox[]
  readonly upstream: readonly SidebarRightGuideBox[]
}

/** 将 Guide 注册条目切分为「梦之队公司入口」与「上游工具入口（透传）」。 */
export function partitionGuideEntries(entries: readonly SidebarRightGuideBox[]): PartitionedGuideEntries {
  const company: SidebarRightGuideBox[] = []
  const upstream: SidebarRightGuideBox[] = []
  for (const entry of entries) {
    if (entry.providerId.startsWith('dsh-company-pack/')) {
      company.push(entry)
    } else {
      upstream.push(entry)
    }
  }
  return { company, upstream }
}

export interface RecentDeliverablesSelection {
  readonly items: readonly DeliverablesCatalogEntry[]
  readonly skipped: number
  readonly badShape: boolean
}

const EMPTY_GUIDE_DELIVERABLES: {
  readonly selection: RecentDeliverablesSelection
  readonly truncated: boolean
} = {
  selection: { items: [], skipped: 0, badShape: false },
  truncated: false,
}

/** 从成品索引文本提取最多 3 份近期终稿（已发布优先，严格弱序；保留 skipped 与 badShape 防静默）。 */
export function selectRecentDeliverablesWithMeta(text: string, limit = 3): RecentDeliverablesSelection {
  if (text.trim() === '') return { items: [], skipped: 0, badShape: false }
  const parsed = parseCatalog(text)
  if (parsed === null) return { items: [], skipped: 0, badShape: true }
  const { skipped } = parsed
  const sorted = parsed.entries.slice().sort((a, b) => {
    const aPresented = a.presented === true
    const bPresented = b.presented === true
    if (aPresented !== bPresented) return aPresented ? -1 : 1
    return (b.kickoff || '').localeCompare(a.kickoff || '')
  })
  return { items: sorted.slice(0, limit), skipped, badShape: false }
}

/** 从成品索引文本提取最多 3 份近期终稿（已发布优先；忽略残缺条目）。 */
export function selectRecentDeliverables(text: string, limit = 3): readonly DeliverablesCatalogEntry[] {
  return selectRecentDeliverablesWithMeta(text, limit).items
}

export interface CompanyGuideHubInjected {
  readonly hooks: {
    readonly guideEntries: ObservableSnapshot<readonly SidebarRightGuideBox[]>
    readonly attentionItems: ObservableSnapshot<readonly Pick<AttentionItem, 'kind'>[]>
    readonly identity: ObservableSnapshot<CompanyIdentity>
  }
  readonly openSplit: (preset: SplitPresetId) => void
  readonly readCatalog?: ((sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>) | undefined
  readonly openFinal?: ((sessionId: SessionId, path: string) => void) | undefined
  readonly openHq?: ((section?: HqSection) => void) | undefined
  /** BUG-1251：待办 CTA 必须先把作战室切到 attention 子视图（默认停在 presence，会落到别的子面板）。 */
  readonly selectAttention?: (() => void) | undefined
}

export type CompanyGuideHubProps =
  PropsRuntime<'sidebar.right.tab.guide'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<CompanyGuideHubInjected>

const EMPTY_ITEMS: readonly Pick<AttentionItem, 'kind'>[] = []

function emptyAttentionHook<S>(sel: (items: readonly Pick<AttentionItem, 'kind'>[]) => S): S {
  return sel(EMPTY_ITEMS)
}

function emptyIdentityHook<S>(sel: (id: CompanyIdentity) => S): S {
  return sel({ company: '', productName: '', productType: '', timeZone: '' })
}

type GuideSessionValues = {
  readonly agentPreset?: unknown
  readonly companySessionPulse?: unknown
}

function optionalGuideById(
  byId: SessionProjectionSnapshotLike['byId'],
  sessionId: SessionId | undefined,
): ProjectionBag | undefined {
  return sessionId === undefined ? undefined : byId?.[sessionId]?.projectionValues
}

function optionalGuideLive(
  projectionsBySession: SessionProjectionSnapshotLike['projectionsBySession'],
  sessionId: SessionId | undefined,
): ProjectionBag | undefined {
  return sessionId === undefined ? undefined : projectionsBySession?.[sessionId]?.values
}

function safeCloseTab(tab: { readonly actions?: { readonly close?: () => void } } | undefined): void {
  tab?.actions?.close?.()
}

function CompanyGuideWithSessions(props: CompanyGuideHubProps): ReactNode {
  const byId = props.useSessions(s => s.byId) as SessionProjectionSnapshotLike['byId']
  const projectionsBySession = props.useSessions(s => s.projectionsBySession) as SessionProjectionSnapshotLike['projectionsBySession']
  const sessionId = asOptional(props.sessionId)
  const ownLive = optionalGuideLive(projectionsBySession, sessionId)
  const ownSummary = optionalGuideById(byId, sessionId)
  const rootId = sessionId === undefined
    ? undefined
    : byId === undefined
      ? sessionId
      : (resolveRootSessionId(byId, sessionId, projectionsBySession) ?? sessionId)
  const rootLive = optionalGuideLive(projectionsBySession, rootId as SessionId | undefined)
  const rootSummary = optionalGuideById(byId, rootId as SessionId | undefined)
  const rootValues = mergeSessionProjectionValues(rootLive, rootSummary)
  const ownValues = mergeSessionProjectionValues(ownLive, ownSummary)
  const values: GuideSessionValues | undefined = rootValues === undefined && ownValues === undefined
    ? undefined
    : {
      agentPreset: rootId !== sessionId
        ? (rootValues?.agentPreset ?? ownValues?.agentPreset)
        : (ownValues?.agentPreset ?? rootValues?.agentPreset),
      companySessionPulse: rootValues?.companySessionPulse ?? ownValues?.companySessionPulse,
    }
  return <CompanyGuideBody {...props} sessionValues={values} />
}

/** 右栏空态「今日案头」（`sidebar.right.tab.guide` chain 主体）。 */
export function CompanyGuideHub(props: CompanyGuideHubProps): ReactNode {
  if (typeof props.useSessions === 'function') {
    return <CompanyGuideWithSessions {...props} />
  }
  return <CompanyGuideBody {...props} sessionValues={undefined} />
}

function CompanyGuideBody({
  sessionId: rawSessionId,
  sessionValues,
  useTabInfo,
  useGuideEntries,
  useAttentionItems,
  useIdentity,
  openSplit,
  readCatalog,
  openFinal,
  openHq,
  selectAttention,
  t,
}: CompanyGuideHubProps & { readonly sessionValues: GuideSessionValues | undefined }): ReactNode {
  const sessionId = asOptional(rawSessionId)
  const { tab } = useTabInfo()
  const entries = useGuideEntries((items: readonly SidebarRightGuideBox[]) => items)
  const useAttention = typeof useAttentionItems === 'function' ? useAttentionItems : emptyAttentionHook
  const useIdState = typeof useIdentity === 'function' ? useIdentity : emptyIdentityHook

  const pendingItems = useAttention((items: readonly Pick<AttentionItem, 'kind'>[]) => items)
  const identity = useIdState((id: CompanyIdentity) => id)
  const presetRaw = sessionValues?.agentPreset
  const pulse = readCompanyPulse(sessionValues)
  const [embedded, setEmbedded] = useState(() => isEmbeddedWorkshopSession(sessionId))
  useEffect(() => {
    setEmbedded(isEmbeddedWorkshopSession(sessionId))
    return subscribeEmbeddedWorkshopSessions(() => {
      setEmbedded(isEmbeddedWorkshopSession(sessionId))
    })
  }, [sessionId])
  // 与 `workspace-text.isNonCompanyPreset` 同一判据（BUG-644：此前内联复制，改一处漏一处）。
  const isNonCompanySession = isNonCompanyPreset(presetRaw)

  const pulseRevision = pulse?.revision ?? 0
  const presentedCount = pulse?.presentedCount ?? 0
  const loadDeliverables = useCallback(async (signal: AbortSignal): Promise<{
    readonly selection: RecentDeliverablesSelection
    readonly truncated: boolean
  }> => {
    if (typeof readCatalog !== 'function' || typeof sessionId !== 'string') return EMPTY_GUIDE_DELIVERABLES
    const res = await readCatalog(sessionId, signal)
    if (!res.ok) {
      if (res.reason.startsWith('read-denied:') || res.reason === 'unavailable') return EMPTY_GUIDE_DELIVERABLES
      throw new Error(res.reason)
    }
    if (!res.eof) {
      return { selection: { items: [], skipped: 0, badShape: false }, truncated: true }
    }
    return {
      selection: selectRecentDeliverablesWithMeta(res.text, 3),
      truncated: false,
    }
  }, [readCatalog, sessionId])
  const deliverablesLoad = useScopedAsyncLoad({
    scopeKey: String(sessionId ?? ''),
    enabled: !embedded && !isNonCompanySession && typeof readCatalog === 'function' && typeof sessionId === 'string',
    fallbackData: EMPTY_GUIDE_DELIVERABLES,
    refreshKey: `${String(pulseRevision)}:${String(presentedCount)}`,
    keepDataOnRefresh: true,
    load: loadDeliverables,
    onError: (error) => { warnUnlessAbort('company:guide deliverables-scan', error) },
  })
  const deliverablesLoading = deliverablesLoad.status === 'loading'
  const deliverablesError = deliverablesLoad.status === 'error'
  const deliverablesData = deliverablesLoad.status === 'ready' ? deliverablesLoad.data : EMPTY_GUIDE_DELIVERABLES
  const recentDeliverables = deliverablesData.selection.items
  const skippedDeliverables = deliverablesData.selection.skipped
  const badShapeDeliverables = deliverablesData.selection.badShape
  const truncatedDeliverables = deliverablesData.truncated
  const showDeliverablesSection = deliverablesLoading
    || deliverablesError
    || recentDeliverables.length > 0
    || skippedDeliverables > 0
    || truncatedDeliverables
    || badShapeDeliverables

  const { company, upstream } = partitionGuideEntries(entries)

  const openEntry = (kind: string): void => {
    // 对齐 DSH 0.2.2 GuideBody.tsx：目标页签若已在同栏打开被 reveal，须紧随 close() 关闭引导页签防残留僵尸页签（BUG-593）。
    tab.actions.openTab(kind, { replaceTab: true })
    safeCloseTab(tab)
  }

  // 非公司 standard 会话与内嵌培养工坊：完全不泄漏公司语义，仅透传上游原生工具入口。
  if (embedded || isNonCompanySession) {
    if (upstream.length === 0) return null
    return (
      <div className={cx(s['wk-guide-hub'], 'wk-guide-neutral')} data-company-guide-neutral="">
        <div className={cx(s['wk-guide-tools'])}>
          {upstream.map((entry) => {
            const Icon = entry.icon
            return (
              <button
                key={`${entry.providerId}:${entry.id}`}
                type="button"
                className={cx(s['wk-guide-tool'])}
                data-sidebar-right-guide-entry={entry.kind}
                onClick={() => { openEntry(entry.kind) }}
              >
                {Icon === undefined ? null : <Icon size={15} />}
                <span className={cx('wk-guide-tool-label')}>{entry.title()}</span>
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  // BUG-1256：completion 是完成通知，不是「待你拍板」；与 HQ/角标同一 kind 过滤。
  const pendingCount = pendingDecisionCount(pendingItems)
  const identityOpt = asOptional(identity)
  const isSampleCompany = identityOpt?.sample === true

  return (
    <div className={cx(s['wk-guide-hub'])} data-company-guide="" data-guide-surface="todays-desk">
      <div className={cx(s['wk-guide-header'])}>
        <div className={cx(s['wk-guide-title'])}>{t('guide.deskTitle')}</div>
        <div className={cx(s['wk-guide-subtitle'])}>{t('guide.deskSubtitle')}</div>
      </div>

      {pendingCount > 0 ? (
        <div className={cx(uxSharedCss['wk-guide-callout'])} data-guide-pending="">
          <Tag tone="warning">
            {pendingCount === 1 ? t('guide.pendingTitleOne') : t('guide.pendingTitle', { count: pendingCount })}
          </Tag>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              selectAttention?.()
              openEntry('company-ops')
            }}
          >
            {t('guide.pendingAction')}
          </Button>
        </div>
      ) : null}

      {isSampleCompany ? (
        <div className={cx(uxSharedCss['wk-guide-day0'])} data-guide-day0="">
          <span className={cx(s['wk-guide-day0-text'])}>{t('guide.day0Prompt')}</span>
          {openHq === undefined ? null : (
            <Button size="sm" variant="ghost" onClick={() => { openHq('strategy') }}>
              {t('guide.day0Action')}
            </Button>
          )}
        </div>
      ) : null}

      <div className={cx(s['wk-guide-section'])}>
        <div className={cx(s['wk-guide-section-title'])}>{t('guide.companySection')}</div>
        <div className={cx(s['wk-guide-grid'])}>
          {company.map((entry) => {
            const Icon = entry.icon
            const description = entry.description?.()
            return (
              <button
                key={`${entry.providerId}:${entry.id}`}
                type="button"
                className={cx(tabIconsCss['wk-guide-entry'])}
                data-sidebar-right-guide-entry={entry.kind}
                onClick={() => { openEntry(entry.kind) }}
              >
                {Icon === undefined ? null : (
                  <span className={cx(tabIconsCss['wk-guide-entry-icon'])} aria-hidden="true">
                    <Icon size={18} />
                  </span>
                )}
                <span className={cx(tabIconsCss['wk-guide-entry-text'])}>
                  <span className={cx(tabIconsCss['wk-guide-entry-label'])}>{entry.title()}</span>
                  {description === undefined ? null : (
                    <span className={cx(tabIconsCss['wk-guide-entry-desc'])}>{description}</span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {showDeliverablesSection ? (
        <div className={cx(s['wk-guide-section'])} data-guide-deliverables="">
          <div className={cx(s['wk-guide-section-title'])}>{t('guide.recentDeliverables')}</div>
          {deliverablesLoading ? (
            <div className={cx(primitivesCss['wk-meta'])} data-guide-deliverables-loading="">
              {t('guide.deliverablesLoading')}
            </div>
          ) : null}
          {deliverablesError ? (
            <div className={cx(primitivesCss['wk-error'])} role="alert" data-guide-deliverables-error="">
              {t('guide.deliverablesError')}
            </div>
          ) : null}
          {badShapeDeliverables ? (
            <div className={cx(primitivesCss['wk-meta'])} data-guide-deliverables-bad-shape="">
              {t('deliverables.badShape')}
            </div>
          ) : null}
          {truncatedDeliverables ? (
            <div className={cx(primitivesCss['wk-meta'])} data-guide-deliverables-truncated="">
              {t('deliverables.tooLarge', { limit: CATALOG_READ_LIMIT })}
            </div>
          ) : null}
          {skippedDeliverables > 0 ? (
            <div className={cx(primitivesCss['wk-meta'])} data-guide-deliverables-skipped={String(skippedDeliverables)}>
              {t('deliverables.skipped', { count: skippedDeliverables })}
            </div>
          ) : null}
          {recentDeliverables.length > 0 ? (
            <div className={cx(s['wk-guide-deliverables'])}>
              {recentDeliverables.map(item => (
                <button
                  key={item.path}
                  type="button"
                  className={cx(s['wk-guide-deliverable-row'])}
                  onClick={() => {
                    if (sessionId !== undefined && typeof tab.actions.openResource === 'function') {
                      tab.actions.openResource(sessionFileAddress(sessionId, item.path), { replaceTab: true })
                      safeCloseTab(tab)
                    } else if (sessionId !== undefined && openFinal !== undefined) {
                      openFinal(sessionId, item.path)
                      safeCloseTab(tab)
                    } else {
                      openEntry('company-archive')
                    }
                  }}
                >
                  <span className={cx(s['wk-guide-deliverable-slug'])}>{item.title ?? item.slug}</span>
                  {item.summary !== '' ? (
                    <span className={cx(s['wk-guide-deliverable-summary'])} title={item.summary}>{item.summary}</span>
                  ) : null}
                </button>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      <div className={cx(s['wk-guide-actions'])}>
        <span className={cx(s['wk-guide-actions-label'])}>{t('guide.splitLayout')}</span>
        <Button size="sm" variant="ghost" onClick={() => { openSplit('ops'); safeCloseTab(tab) }}>
          {t('layout.splitOps')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => { openSplit('review'); safeCloseTab(tab) }}>
          {t('layout.splitReview')}
        </Button>
        <Button size="sm" variant="ghost" onClick={() => { openSplit('quiet') }}>
          {t('layout.splitQuiet')}
        </Button>
      </div>

      {upstream.length === 0 ? null : (
        <div className={cx(s['wk-guide-footer'])} data-guide-raw-files="">
          <div className={cx(s['wk-guide-tools'])}>
            {upstream.map((entry) => {
              const Icon = entry.icon
              const label = entry.kind === 'files' ? t('guide.rawFilesLink') : entry.title()
              return (
                <button
                  key={`${entry.providerId}:${entry.id}`}
                  type="button"
                  className={cx(s['wk-guide-tool'], s['wk-guide-tool-muted'])}
                  data-sidebar-right-guide-entry={entry.kind}
                  onClick={() => { openEntry(entry.kind) }}
                >
                  {Icon === undefined ? null : <Icon size={14} />}
                  <span className={cx('wk-guide-tool-label')}>{label}</span>
                </button>
              )
            })}
          </div>
          <div className={cx(primitivesCss['wk-meta'])} data-guide-raw-files-hint="">
            {t('guide.rawFilesHint')}
          </div>
          {sessionId !== undefined && (typeof tab.actions.openResource === 'function' || openFinal !== undefined) ? (
            <div className={cx(s['wk-guide-tools'])} data-guide-quick-docs="">
              {([
                { path: RUN_BUNDLE_PATHS.company, labelKey: 'guide.quickDoc.company' },
                { path: RUN_BUNDLE_PATHS.policyLines, labelKey: 'guide.quickDoc.policyLines' },
                { path: RUN_BUNDLE_PATHS.ledger, labelKey: 'guide.quickDoc.ledger' },
              ] as const).map(doc => (
                <button
                  key={doc.path}
                  type="button"
                  className={cx(s['wk-guide-tool'], s['wk-guide-tool-muted'])}
                  data-guide-quick-doc={doc.path}
                  onClick={() => {
                    if (typeof tab.actions.openResource === 'function') {
                      tab.actions.openResource(sessionFileAddress(sessionId, doc.path), { replaceTab: true })
                      safeCloseTab(tab)
                    } else if (openFinal !== undefined) {
                      openFinal(sessionId, doc.path)
                      safeCloseTab(tab)
                    }
                  }}
                >
                  <span className={cx('wk-guide-tool-label')}>{t(doc.labelKey)}</span>
                </button>
              ))}
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}
