/**
 * Charter, policy, rules-library, and executive-wall sections for Dream Team HQ.
 *
 * Pure prop-driven JSX sections preserving every `data-*`, ARIA attribute,
 * CSS module class, and `t(...)` key verbatim. Zero CJK literals and zero type escapes.
 */
import { useMemo, useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Button, Input, MarkdownText, Pill, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { CompanyCharterInfo, PolicyLineSummary } from '../../lib/company/charter-docs.ts'
import { parseMotionLedger } from '../../lib/accounting/ledger.ts'
import type { RoleInterfaceCard } from '../../lib/company/role-interface-card.ts'
import type { deriveFourBuckets } from '../../lib/company/collaboration-inbox.ts'
import { RUN_BUNDLE_PATHS } from '../../lib/shared/run-bundle-paths.ts'
import { isRoleId, ROLE_CANONICAL, ROLE_IDS, type RoleId } from '../../lib/shared/role-copy.ts'
import type { CompanyKey, CompanyT } from '../locales.ts'
import { isImeComposing } from '../contract/ime.ts'
import { CHARTER_READ_LIMIT, INTERFACE_CARD_READ_LIMIT, LEDGER_READ_LIMIT, POLICY_LINES_READ_LIMIT } from '../contract/read-limits.ts'
import { companyMarkdownLabels } from '../contract/resource-addresses.ts'
import { compareLedgerDateDesc, ledgerInline } from '../contract/ledger-helpers.tsx'
import { useWorkspaceText } from '../contract/workspace-text.ts'
import type { WorkspaceTextRead } from '../contract/cultivation-data.ts'
import type { useViewerSeats } from '../contract/viewer-seats.ts'
import { formatStartupOptionLabel } from '../contract/startup-types.ts'
import { ROLE_MARK } from '../contract/RoleBadge.tsx'
import { roleText } from '../roles.ts'
import { cx } from '../contract/cx.ts'
import roleBadgeCss from '../contract/RoleBadge.module.css'
import primitivesCss from '../contract/primitives.module.css'
import s from './company-hq.module.css'
import uxSharedCss from './ux-shared.module.css'
import {
  beginRequestSignoff,
  beginVerifyRule,
  resetActionState,
  updateSignoffDraft,
  updateVerifyEvidence,
  type BucketFeedbackTone,
  type CollaborationBucketActionState,
  type RulesActionState,
} from './hq-state.ts'
import type { HqRoleStatus } from './hq-selectors.ts'

function isPlainEnterKey(event: { readonly key: string; readonly nativeEvent: KeyboardEvent }): boolean {
  return event.key === 'Enter' && !isImeComposing(event)
}

function sanitizePolicyDetail(detail: string, t: CompanyT): string {
  const replacement = t('attention.tool.requestSignoff')
  return detail.replace(/`?request_signoff`?/g, replacement)
}

export interface HqRuleRecordRow {
  readonly id: string
  readonly targetRole: string
  readonly expectation: string
  readonly methodSlug?: string | undefined
}


const CHARTER_BODY_PREVIEW_CHARS = 360

export function HqCharterAndPolicyCards({
  t,
  sessionId,
  charterLoaded,
  activeCharter,
  activeCharterTruncated,
  activePolicyLines,
  activePolicyFileTruncated,
  activePolicyItemsTruncated,
  openWorkspaceFile,
  onTriggerStarter,
}: {
  readonly t: CompanyT
  readonly sessionId: SessionId
  readonly charterLoaded: boolean
  readonly activeCharter: CompanyCharterInfo | null
  readonly activeCharterTruncated: boolean
  readonly activePolicyLines: readonly PolicyLineSummary[]
  readonly activePolicyFileTruncated: boolean
  readonly activePolicyItemsTruncated: boolean
  readonly openWorkspaceFile?: ((sessionId: SessionId, path: string) => void) | undefined
  readonly onTriggerStarter: (prompt: string) => void
}): ReactNode {
  const [bodyExpanded, setBodyExpanded] = useState(false)
  const [syncedCharterSessionId, setSyncedCharterSessionId] = useState<SessionId>(sessionId)
  if (syncedCharterSessionId !== sessionId) {
    setSyncedCharterSessionId(sessionId)
    setBodyExpanded(false)
  }
  const markdownLabels = useMemo(() => companyMarkdownLabels(t), [t])
  const fullBody = activeCharter?.bodyMarkdown?.trim() ?? ''
  const bodyTooLong = fullBody.length > CHARTER_BODY_PREVIEW_CHARS
  const displayedBody = bodyTooLong && !bodyExpanded
    ? `${fullBody.slice(0, CHARTER_BODY_PREVIEW_CHARS).trimEnd()}…`
    : fullBody
  const metaParts = activeCharter === null ? [] : [
    activeCharter.productName,
    activeCharter.productType !== '' ? formatStartupOptionLabel(activeCharter.productType, t) : '',
    activeCharter.timeZone,
  ].filter(part => part !== '')

  return (
    <div className={cx(s['wk-hq-charter-grid'])}>
      <section className={cx(s['wk-hq-charter-doc'])} data-hq-charter-card="">
        <div className={cx(s['wk-hq-card-head'])}>
          <div className={cx(s['wk-hq-card-title'])}>{t('hq.charter.title')}</div>
          {activeCharter !== null ? (
            activeCharter.isSample ? (
              <Tag tone="info">{t('hq.charter.sampleTag')}</Tag>
            ) : (
              <Tag tone="success">{t('hq.charter.configuredTag')}</Tag>
            )
          ) : null}
        </div>
        {activeCharterTruncated ? (
          <div className={cx(primitivesCss['wk-meta'])} data-hq-charter-truncated="">
            {t('hq.charter.truncated', { limit: CHARTER_READ_LIMIT })}
          </div>
        ) : null}
        {!charterLoaded ? (
          <div className={cx(s['wk-hq-empty'])}>{t('hq.charter.loading')}</div>
        ) : activeCharter === null ? (
          <div className={cx(s['wk-hq-empty'])}>{t('hq.charter.unreadable')}</div>
        ) : (
          <>
            <div className={cx(s['wk-hq-charter-identity'])}>
              {activeCharter.company !== '' ? (
                <div className={cx(s['wk-hq-charter-company'])}>{activeCharter.company}</div>
              ) : null}
              {metaParts.length > 0 ? (
                <div className={cx(primitivesCss['wk-meta'])}>{metaParts.join(' · ')}</div>
              ) : null}
            </div>
            <dl className={cx(s['wk-hq-kv-list'])}>
              {activeCharter.company !== '' ? (
                <div className={cx(s['wk-hq-kv-row'])}>
                  <dt>{t('hq.charter.companyLabel')}</dt>
                  <dd>{activeCharter.company}</dd>
                </div>
              ) : null}
              {activeCharter.productName !== '' ? (
                <div className={cx(s['wk-hq-kv-row'])}>
                  <dt>{t('hq.charter.productNameLabel')}</dt>
                  <dd>{activeCharter.productName}</dd>
                </div>
              ) : null}
              {activeCharter.productType !== '' ? (
                <div className={cx(s['wk-hq-kv-row'])}>
                  <dt>{t('hq.charter.productTypeLabel')}</dt>
                  <dd>{formatStartupOptionLabel(activeCharter.productType, t)}</dd>
                </div>
              ) : null}
              {activeCharter.timeZone !== '' ? (
                <div className={cx(s['wk-hq-kv-row'])}>
                  <dt>{t('hq.charter.timeZoneLabel')}</dt>
                  <dd>{activeCharter.timeZone}</dd>
                </div>
              ) : null}
            </dl>
            {displayedBody !== '' ? (
              <div className={cx(s['wk-hq-charter-prose'])} data-hq-charter-body="">
                <div className={cx(primitivesCss['wk-meta'])}>{t('hq.charter.bodyHeading')}</div>
                <MarkdownText text={displayedBody} variant="compact" labels={markdownLabels} />
                {bodyTooLong ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    data-hq-charter-body-toggle=""
                    aria-expanded={bodyExpanded}
                    onClick={() => { setBodyExpanded(v => !v) }}
                  >
                    {bodyExpanded ? t('hq.charter.collapseBody') : t('hq.charter.expandBody')}
                  </Button>
                ) : null}
              </div>
            ) : null}
          </>
        )}
        <div className={cx(s['wk-hq-card-actions'])}>
          {openWorkspaceFile !== undefined ? (
            <Button
              size="sm"
              variant="outline"
              data-hq-open-company-file=""
              onClick={() => { openWorkspaceFile(sessionId, RUN_BUNDLE_PATHS.company) }}
            >
              {t('hq.charter.openFile')}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            data-hq-ask-ceo-charter=""
            onClick={() => { onTriggerStarter(t('hq.day0.askCeoPrompt')) }}
          >
            {t('hq.charter.askCeoUpdate')}
          </Button>
        </div>
      </section>

      <section className={cx(s['wk-hq-block'])} data-hq-policy-lines-card="">
        <div className={cx(s['wk-hq-block-head'])}>
          <div className={cx(s['wk-hq-block-title'])}>
            <span>{t('hq.policy.title')}</span>
            {activePolicyLines.length > 0 ? (
              <Tag tone="warning" data-hq-policy-count="">{t('hq.policy.countBadge', { count: activePolicyLines.length })}</Tag>
            ) : null}
          </div>
          {openWorkspaceFile !== undefined ? (
            <Button
              size="sm"
              variant="ghost"
              data-hq-open-policy-file=""
              onClick={() => { openWorkspaceFile(sessionId, RUN_BUNDLE_PATHS.policyLines) }}
            >
              {t('hq.charter.openFile')}
            </Button>
          ) : null}
        </div>
        <p className={cx(primitivesCss['wk-meta'])}>{t('hq.policy.subtitle')}</p>
        {activePolicyFileTruncated ? (
          <div className={cx(primitivesCss['wk-meta'])} data-hq-policy-truncated="">
            {t('hq.policy.truncated', { limit: POLICY_LINES_READ_LIMIT })}
          </div>
        ) : activePolicyItemsTruncated ? (
          <div className={cx(primitivesCss['wk-meta'])} data-hq-policy-truncated="">
            {t('hq.policy.itemsTruncated', { limit: activePolicyLines.length })}
          </div>
        ) : null}
        {!charterLoaded ? (
          <div className={cx(s['wk-hq-empty'])}>{t('hq.charter.loading')}</div>
        ) : activePolicyLines.length === 0 ? (
          <div className={cx(s['wk-hq-empty'])}>{t('hq.policy.empty')}</div>
        ) : (
          <ul className={cx(s['wk-hq-surface-list'], s['wk-hq-policy-surface'])}>
            {activePolicyLines.map((line, idx) => {
              const cleanDetail = sanitizePolicyDetail(line.detail, t)
              return (
                <li key={`${line.label}:${String(idx)}`} className={cx(s['wk-hq-hairline-row'], s['wk-hq-accent-warn'])}>
                  <div className={cx(s['wk-hq-policy-copy'])}>
                    <span className={cx(s['wk-hq-policy-label'])}>{line.label}</span>
                    <span className={cx(s['wk-hq-policy-detail'])}>{cleanDetail}</span>
                  </div>
                  <Button
                    size="sm"
                    variant="ghost"
                    className={cx(s['wk-hq-hover-reveal'])}
                    data-hq-policy-adjust={String(idx)}
                    onClick={() => {
                      onTriggerStarter(t('hq.policy.adjustPrompt', { line: line.label, detail: cleanDetail }))
                    }}
                  >
                    {t('hq.policy.adjust')}
                  </Button>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}

export function HqRulesLibraryCard({
  t,
  primarySeat,
  rulesFilterRole,
  setRulesFilterRole,
  rulesFeedback,
  setRulesFeedback,
  openRuleProposalsCount,
  filteredRules,
  rulesLoading = false,
  rulesUnreadable = false,
  rulesBusy,
  isRulesBusyRef,
  revokingSlug,
  verifyingId,
  verifyEvidence,
  verifyingBusy,
  setRulesAction,
  onTriggerEnact,
  onOpenPendingProposals,
  onRevokeRule,
  onVerifyRule,
}: {
  readonly t: CompanyT
  readonly primarySeat: RoleId
  readonly rulesFilterRole: RoleId | 'all'
  readonly setRulesFilterRole: Dispatch<SetStateAction<RoleId | 'all'>>
  readonly rulesFeedback: string | null
  readonly setRulesFeedback: Dispatch<SetStateAction<string | null>>
  readonly openRuleProposalsCount: number
  readonly filteredRules: readonly HqRuleRecordRow[]
  readonly rulesLoading?: boolean | undefined
  readonly rulesUnreadable?: boolean | undefined
  readonly rulesBusy: boolean
  readonly isRulesBusyRef: () => boolean
  readonly revokingSlug: string | null
  readonly verifyingId: string | null
  readonly verifyEvidence: string
  readonly verifyingBusy: boolean
  readonly setRulesAction: Dispatch<SetStateAction<RulesActionState>>
  readonly onTriggerEnact: (defaultRole?: RoleId) => void
  readonly onOpenPendingProposals?: (() => void) | undefined
  readonly onRevokeRule: (roleId: string, slug: string) => Promise<void>
  readonly onVerifyRule: (recordId: string, roleId: string, evidence: string) => Promise<void>
}): ReactNode {
  return (
    <section className={cx(s['wk-hq-card'])} data-hq-rules-library="">
      <div className={cx(s['wk-hq-card-head'])}>
        <div>
          <div className={cx(s['wk-hq-card-title'])}>{t('hq.rules.title')}</div>
          <p className={cx(primitivesCss['wk-meta'])}>{t('hq.rules.subtitle')}</p>
        </div>
        <Button
          size="sm"
          variant="primary"
          data-hq-rules-new=""
          onClick={() => { onTriggerEnact(rulesFilterRole === 'all' ? primarySeat : rulesFilterRole) }}
        >
          {t('hq.rules.newRule')}
        </Button>
      </div>
      <div className={cx(uxSharedCss['wk-hq-role-switcher'])} role="group" aria-label={t('hq.rules.title')}>
        <Pill
          active={rulesFilterRole === 'all'}
          aria-pressed={rulesFilterRole === 'all'}
          data-hq-rules-filter="all"
          onClick={() => { setRulesFilterRole('all') }}
        >
          {t('hq.rules.allRoles')}
        </Pill>
        {ROLE_IDS.map(roleId => (
          <Pill
            key={roleId}
            active={rulesFilterRole === roleId}
            aria-pressed={rulesFilterRole === roleId}
            data-hq-rules-filter={roleId}
            onClick={() => { setRulesFilterRole(roleId) }}
          >
            <span className={cx(roleBadgeCss['wk-hq-role-pill'])}>
              <span className={cx(roleBadgeCss['wk-role-badge'])} data-wk-role={roleId} aria-hidden="true">{ROLE_MARK[roleId]}</span>
              <span>{roleText(roleId, 'short', t)}</span>
            </span>
          </Pill>
        ))}
      </div>
      {rulesFeedback !== null ? (
        <p className={cx(uxSharedCss['wk-signoff-error'])} role="alert">{rulesFeedback}</p>
      ) : null}
      {openRuleProposalsCount > 0 ? (
        onOpenPendingProposals !== undefined ? (
          <div>
            <Button
              size="sm"
              variant="ghost"
              data-hq-rules-open-pending=""
              onClick={onOpenPendingProposals}
            >
              {t('hq.rules.pendingCount', { count: openRuleProposalsCount })}
            </Button>
          </div>
        ) : (
          <div className={cx(primitivesCss['wk-meta'])}>
            {t('hq.rules.pendingCount', { count: openRuleProposalsCount })}
          </div>
        )
      ) : null}
      {rulesLoading ? (
        <div className={cx(s['wk-hq-empty'])} data-hq-rules-loading="">{t('hq.rules.loading')}</div>
      ) : rulesUnreadable ? (
        <p className={cx(uxSharedCss['wk-signoff-error'])} role="alert" data-hq-rules-unreadable="">
          {t('hq.rules.unreadable')}
        </p>
      ) : filteredRules.length === 0 ? (
        <div className={cx(s['wk-hq-empty'])}>{t('hq.rules.empty')}</div>
      ) : (
        <div className={cx(s['wk-hq-surface-list'])}>
          {filteredRules.map((rec) => {
            const slug = rec.methodSlug
            const roleKey = isRoleId(rec.targetRole) ? rec.targetRole : null
            const busyKey = slug !== undefined ? `${rec.targetRole}:${slug}` : ''
            const isVerifying = verifyingId === rec.id
            return (
              <div key={rec.id} className={cx(s['wk-hq-rule-entry'], s['wk-hq-hairline-block'])} data-hq-rule-row={rec.id}>
                <div className={cx(s['wk-hq-hairline-row'])}>
                  {roleKey !== null ? (
                    <span className={cx(roleBadgeCss['wk-role-badge'])} data-wk-role={roleKey} aria-hidden="true">{ROLE_MARK[roleKey]}</span>
                  ) : null}
                  <span className={cx(s['wk-hq-row-label'])} title={rec.expectation}>{rec.expectation}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    className={cx(s['wk-hq-hover-reveal'])}
                    disabled={rulesBusy}
                    data-hq-rule-verify={rec.id}
                    onClick={() => {
                      if (isRulesBusyRef() || rulesBusy) return
                      setRulesFeedback(null)
                      setRulesAction(isVerifying ? resetActionState() : beginVerifyRule(rec.id, ''))
                    }}
                  >
                    {t('hq.rules.verifyPass')}
                  </Button>
                  {slug !== undefined ? (
                    <Button
                      size="sm"
                      variant="outline"
                      className={cx(s['wk-hq-hover-reveal'])}
                      disabled={rulesBusy}
                      data-hq-rule-revoke={slug}
                      onClick={() => { void onRevokeRule(rec.targetRole, slug) }}
                    >
                      {revokingSlug === busyKey ? t('hq.rules.revoking') : t('hq.rules.revoke')}
                    </Button>
                  ) : null}
                </div>
                {isVerifying ? (
                  <div className={cx(s['wk-hq-rule-verify-form'])} data-hq-rule-verify-form={rec.id}>
                    <Input
                      value={verifyEvidence}
                      onChange={(e) => { setRulesAction(cur => updateVerifyEvidence(cur, e.target.value)) }}
                      placeholder={t('hq.rules.verifyPlaceholder')}
                      data-hq-rule-verify-input=""
                      disabled={verifyingBusy}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault()
                          if (isRulesBusyRef() || rulesBusy) return
                          setRulesAction(resetActionState())
                          setRulesFeedback(null)
                          return
                        }
                        if (e.key === 'Enter' && !isImeComposing(e)) {
                          e.preventDefault()
                          void onVerifyRule(rec.id, rec.targetRole, verifyEvidence)
                        }
                      }}
                    />
                    <Button
                      size="sm"
                      variant="primary"
                      disabled={verifyingBusy}
                      data-hq-rule-verify-confirm=""
                      onClick={() => { void onVerifyRule(rec.id, rec.targetRole, verifyEvidence) }}
                    >
                      {t('hq.rules.verifyConfirm')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={rulesBusy}
                      data-hq-rule-verify-cancel=""
                      onClick={() => {
                        if (isRulesBusyRef() || rulesBusy) return
                        setRulesAction(resetActionState())
                        setRulesFeedback(null)
                      }}
                    >
                      {t('hq.rules.verifyCancel')}
                    </Button>
                  </div>
                ) : null}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}

export function HqExecutiveWallSection({
  t,
  bucketFeedback,
  bucketFeedbackTone = 'error',
  roleStatusMap,
  activeRulesByRole,
  pendingByRole,
  viewerSeats,
  fourBuckets,
  interfaceCards,
  truncatedInterfaces,
  cappedInterfaceTitles = {},
  primaryId,
  primarySessionId,
  primaryWorkspaceId,
  bucketBusyKey,
  isBucketBusyRef,
  requestingSignoffRole,
  signoffSlugDraft,
  signoffLineDraft,
  signoffSummaryDraft,
  setBucketAction,
  startRoleSession,
  openRoleProfile,
  selectCultivationRole,
  onTriggerEnact,
  onRequestSignoff,
  onlyRole,
  defaultRoleId,
  onMakeDefaultRole,
}: {
  readonly t: CompanyT
  readonly bucketFeedback: string | null
  readonly bucketFeedbackTone?: BucketFeedbackTone | undefined
  readonly roleStatusMap: ReadonlyMap<RoleId, HqRoleStatus>
  readonly activeRulesByRole: ReadonlyMap<RoleId, number>
  readonly pendingByRole: ReadonlyMap<RoleId, number>
  readonly viewerSeats: ReturnType<typeof useViewerSeats>
  readonly fourBuckets: ReturnType<typeof deriveFourBuckets>
  readonly interfaceCards: Readonly<Partial<Record<RoleId, RoleInterfaceCard>>>
  readonly truncatedInterfaces: readonly RoleId[]
  readonly cappedInterfaceTitles?: Readonly<Partial<Record<RoleId, number>>> | undefined
  readonly primaryId: SessionId | undefined
  readonly primarySessionId: SessionId | undefined
  readonly primaryWorkspaceId: string | undefined
  readonly bucketBusyKey: string | null
  readonly isBucketBusyRef: () => boolean
  readonly requestingSignoffRole: RoleId | null
  readonly signoffSlugDraft: string
  readonly signoffLineDraft: string
  readonly signoffSummaryDraft: string
  readonly setBucketAction: Dispatch<SetStateAction<CollaborationBucketActionState>>
  readonly startRoleSession?: ((roleId: RoleId, workspaceId?: string) => void) | undefined
  readonly openRoleProfile?: ((roleId: RoleId, sessionId?: SessionId) => void) | undefined
  readonly selectCultivationRole?: ((role: RoleId | null) => void) | undefined
  readonly onTriggerEnact: (defaultRole?: RoleId) => void
  readonly onRequestSignoff: (roleId: RoleId) => Promise<void>
  /** Render one role in detail mode (compact hero + full actions); omitted = the 6-role wall. */
  readonly onlyRole?: RoleId | undefined
  readonly defaultRoleId?: string | undefined
  readonly onMakeDefaultRole?: ((roleId: RoleId) => void) | undefined
}): ReactNode {
  const visibleRoles: readonly RoleId[] = onlyRole === undefined ? ROLE_IDS : [onlyRole]
  const isDetail = onlyRole !== undefined
  return (
    <section className={cx(s['wk-hq-section'])} data-hq-executives="" data-hq-exec-detail={isDetail ? 'true' : 'false'}>
      {isDetail ? null : (
        <div className={cx(s['wk-hq-section-head'])}>
          <h2 className={cx(s['wk-hq-section-title'])}>{t('hq.execWallHeading')}</h2>
          <p className={cx(s['wk-hq-subtitle'])}>{t('hq.execWallSubtitle')}</p>
        </div>
      )}
      {bucketFeedback !== null ? (
        <p className={cx(bucketFeedbackTone === 'info' ? s['wk-hq-feedback-ok'] : uxSharedCss['wk-signoff-error'])} role="status" data-hq-signoff-feedback="">
          {bucketFeedback}
        </p>
      ) : null}
      <div className={cx(isDetail ? s['wk-hq-exec-hero-wrap'] : s['wk-hq-exec-grid'])}>
        {visibleRoles.map((roleId) => {
          const status = roleStatusMap.get(roleId) ?? 'ready'
          const statusTone = status === 'running' ? 'info' : status === 'active' ? 'success' : 'outline'
          const statusKey: CompanyKey = status === 'running'
            ? 'hq.execStatusRunning'
            : status === 'active'
              ? 'hq.execStatusActive'
              : 'hq.execStatusReady'
          const activeRuleCount = activeRulesByRole.get(roleId) ?? 0
          const isDefault = defaultRoleId === roleId
          const seat = viewerSeats.seats.find(candidate => candidate.role === roleId)
          const seatPosition = seat?.position ?? 'local'
          const localOnly = viewerSeats.mode === 'multi-node' && seatPosition !== 'self'
          const seatPositionKey: CompanyKey = seatPosition === 'self'
            ? 'hq.execSeatSelf'
            : seatPosition === 'remote'
              ? 'hq.execSeatRemote'
              : seatPosition === 'unlisted'
                ? 'hq.execSeatUnlisted'
                : 'hq.execSeatLocal'
          const outboundSuggestions = viewerSeats.mode === 'multi-node'
            ? (fourBuckets.outboundBySeat[roleId] ?? [])
            : []
          return (
            <article
              key={roleId}
              className={cx(s['wk-hq-exec-card'], isDetail ? s['wk-hq-exec-hero'] : s['wk-hq-exec-tile'])}
              data-hq-exec-card={roleId}
              onClick={isDetail ? undefined : () => { selectCultivationRole?.(roleId) }}
            >
              {isDetail ? null : <span className={cx(s['wk-hq-exec-arrow'])} aria-hidden="true">↗</span>}
              <div className={cx(s['wk-hq-exec-head'])}>
                <span className={cx(uxSharedCss['wk-role-avatar'])} data-role={roleId}>{roleText(roleId, 'short', t)}</span>
                <div className={cx(s['wk-hq-exec-id'])}>
                  <button
                    type="button"
                    className={cx(s['wk-hq-exec-name'], s['wk-hq-exec-name-button'])}
                    data-hq-open-role={roleId}
                    onClick={(event) => {
                      event.stopPropagation()
                      selectCultivationRole?.(roleId)
                    }}
                  >
                    {roleText(roleId, 'label', t)}
                  </button>
                  <div className={cx(s['wk-hq-exec-tags'])}>
                    {isDefault ? (
                      <span data-hq-role-default-badge={roleId}>
                        <Tag tone="info">{t('hq.roles.defaultBadge')}</Tag>
                      </span>
                    ) : isDetail && onMakeDefaultRole !== undefined ? (
                      <Button
                        size="sm"
                        variant="ghost"
                        data-hq-role-set-default={roleId}
                        onClick={(event) => {
                          event.stopPropagation()
                          onMakeDefaultRole(roleId)
                        }}
                      >
                        {t('hq.roles.setDefault')}
                      </Button>
                    ) : null}
                    {viewerSeats.mode === 'multi-node' ? (
                      <span data-hq-seat-position={roleId} data-position={seatPosition}>
                        <Tag tone="outline">{t(seatPositionKey)}</Tag>
                      </span>
                    ) : null}
                    {outboundSuggestions.map(entry => (
                      <span key={entry.suggestionId} data-hq-outbound-suggestion={roleId}>
                        <Tag tone={entry.status === 'adopted' ? 'success' : entry.status === 'rejected' ? 'outline' : 'info'}>
                          {t(`hq.fourBuckets.outbound.${entry.status}`)}
                        </Tag>
                      </span>
                    ))}
                    {localOnly ? null : <Tag tone={statusTone}>{t(statusKey)}</Tag>}
                    {!localOnly && activeRuleCount > 0 ? (
                      <span className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])}>{t('hq.execActiveRules', { count: activeRuleCount })}</span>
                    ) : null}
                    {!localOnly && (pendingByRole.get(roleId) ?? 0) > 0 ? (
                      <span className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])} data-hq-pending={roleId}>{t('hq.execPendingSuggestions', { count: pendingByRole.get(roleId) ?? 0 })}</span>
                    ) : null}
                  </div>
                </div>
              </div>
              <p className={cx(s['wk-hq-exec-charter'])}>{t(`roleProfile.${roleId}.charter`)}</p>
              {isDetail ? null : (
                <p className={cx(s['wk-hq-exec-guard'])}>
                  <strong>{t('hq.roles.redlinePrefix')}</strong>
                  {t(`roleProfile.${roleId}.redline`)}
                </p>
              )}
              {viewerSeats.mode === 'multi-node' && interfaceCards[roleId] !== undefined ? (
                <div data-hq-interface-card={roleId}>
                  <div className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])} data-hq-interface-count={roleId}>
                    {t('hq.interface.count', { count: interfaceCards[roleId].adoptedRules })}
                  </div>
                  {truncatedInterfaces.includes(roleId) ? (
                    <div className={cx(primitivesCss['wk-meta'])} data-hq-interface-truncated={roleId}>
                      {t('hq.interface.truncated', { limit: INTERFACE_CARD_READ_LIMIT })}
                    </div>
                  ) : null}
                  {(cappedInterfaceTitles[roleId] ?? 0) > 0 ? (
                    <div className={cx(primitivesCss['wk-meta'])} data-hq-interface-titles-capped={roleId}>
                      {t('hq.interface.titlesCapped', { count: cappedInterfaceTitles[roleId] ?? 0 })}
                    </div>
                  ) : null}
                  {interfaceCards[roleId].publicTitles.length > 0 ? (
                    <ul className={cx(s['wk-hq-policy-list'])} data-hq-interface-titles={roleId} aria-label={t('hq.interface.titlesHeading')}>
                      {interfaceCards[roleId].publicTitles.map((title, idx) => (
                        <li key={`${roleId}-title-${String(idx)}`} className={cx(primitivesCss['wk-meta'])}>{title}</li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              ) : null}
              <div className={cx(s['wk-hq-exec-actions'])} onClick={(event) => { event.stopPropagation() }}>
                {localOnly ? null : (
                  <Button
                    size="sm"
                    variant={isDetail ? 'primary' : 'outline'}
                    data-hq-start-role={roleId}
                    onClick={() => { startRoleSession?.(roleId, primaryWorkspaceId) }}
                  >
                    {t('hq.execStartSession')}
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  data-hq-role-profile={roleId}
                  onClick={() => { openRoleProfile?.(roleId, primarySessionId) }}
                >
                  {t('hq.execViewProfile')}
                </Button>
                {primaryId !== undefined && viewerSeats.mode === 'multi-node' && seatPosition === 'remote' ? (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      data-hq-suggest-role={roleId}
                      onClick={() => { onTriggerEnact(roleId) }}
                    >
                      {t('hq.execSuggestRule')}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={bucketBusyKey !== null}
                      data-hq-request-signoff={roleId}
                      onClick={() => {
                        if (isBucketBusyRef() || bucketBusyKey !== null) return
                        if (requestingSignoffRole === roleId) {
                          setBucketAction(resetActionState())
                        } else {
                          setBucketAction(beginRequestSignoff(roleId))
                        }
                      }}
                    >
                      {t('hq.execRequestSignoff')}
                    </Button>
                  </>
                ) : null}
                {primaryId !== undefined && !localOnly ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    data-hq-enact-role={roleId}
                    onClick={() => { onTriggerEnact(roleId) }}
                  >
                    {t('hq.execEnactRule')}
                  </Button>
                ) : null}
                {primaryId !== undefined && !localOnly ? (
                  <Button
                    size="sm"
                    variant="outline"
                    data-hq-cultivate={roleId}
                    onClick={() => { selectCultivationRole?.(roleId) }}
                  >
                    {t('hq.cultivateRole')}
                  </Button>
                ) : null}
              </div>
              {primaryId !== undefined && viewerSeats.mode === 'multi-node' && seatPosition === 'remote' && requestingSignoffRole === roleId ? (
                <div className={cx(s['wk-hq-rule-verify-form'])} data-hq-request-signoff-form={roleId} onClick={(event) => { event.stopPropagation() }}>
                  <Input
                    value={signoffSlugDraft}
                    onChange={(e) => { setBucketAction(cur => updateSignoffDraft(cur, { slug: e.target.value })) }}
                    placeholder={t('hq.requestSignoff.slugPlaceholder')}
                    data-hq-request-signoff-slug={roleId}
                    disabled={bucketBusyKey !== null}
                  />
                  <Input
                    value={signoffLineDraft}
                    onChange={(e) => { setBucketAction(cur => updateSignoffDraft(cur, { line: e.target.value })) }}
                    placeholder={t('hq.requestSignoff.linePlaceholder')}
                    data-hq-request-signoff-line={roleId}
                    disabled={bucketBusyKey !== null}
                  />
                  <Input
                    value={signoffSummaryDraft}
                    onChange={(e) => { setBucketAction(cur => updateSignoffDraft(cur, { summary: e.target.value })) }}
                    placeholder={t('hq.requestSignoff.summaryPlaceholder')}
                    data-hq-request-signoff-summary={roleId}
                    disabled={bucketBusyKey !== null}
                    onKeyDown={(e) => {
                      if (isPlainEnterKey(e)) {
                        e.preventDefault()
                        void onRequestSignoff(roleId)
                      }
                    }}
                  />
                  <Button
                    size="sm"
                    variant="primary"
                    disabled={bucketBusyKey !== null || signoffLineDraft.trim() === '' || signoffSummaryDraft.trim() === ''}
                    data-hq-request-signoff-send={roleId}
                    onClick={() => { void onRequestSignoff(roleId) }}
                  >
                    {t('hq.requestSignoff.send')}
                  </Button>
                </div>
              ) : null}
            </article>
          )
        })}
      </div>
    </section>
  )
}

function rowMentionsRole(rolesText: string, roleId: RoleId): boolean {
  const lower = rolesText.toLowerCase()
  const canonical = ROLE_CANONICAL[roleId].toLowerCase()
  return lower.includes(roleId.toLowerCase()) || lower.includes(canonical)
}

const EMPTY_LEDGER_READ = (): Promise<WorkspaceTextRead> => Promise.resolve({ ok: true as const, text: '', eof: true })

/** In-place role charter, redline, and recent ledgered motions inside the single-role workbench. */
export function HqRoleInlineProfile({
  t,
  roleId,
  sessionId,
  readLedger,
  onReadMotionInArchive,
}: {
  readonly t: CompanyT
  readonly roleId: RoleId
  readonly sessionId: SessionId | undefined
  readonly readLedger: (sessionId: SessionId, signal: AbortSignal) => Promise<WorkspaceTextRead>
  readonly onReadMotionInArchive: (slug: string) => void
}): ReactNode {
  const reader = sessionId === undefined ? EMPTY_LEDGER_READ : readLedger
  const ledger = useWorkspaceText(reader, (sessionId ?? 'hq-none') as SessionId)
  const { recentRows, badRowsCount, headerMismatch } = useMemo(() => {
    if (ledger.state.status !== 'ready') return { recentRows: [], badRowsCount: 0, headerMismatch: false }
    const parsed = parseMotionLedger(ledger.state.text)
    if (!parsed.headerOk) return { recentRows: [], badRowsCount: parsed.badRows.length, headerMismatch: ledger.state.text.trim() !== '' }
    return {
      recentRows: [...parsed.rows]
        .sort(compareLedgerDateDesc)
        .filter(row => rowMentionsRole(row.roles, roleId))
        .slice(0, 8),
      badRowsCount: parsed.badRows.length,
      headerMismatch: false,
    }
  }, [ledger.state, roleId])

  return (
    <div className={cx(s['wk-hq-role-profile-inline'])} data-hq-role-profile-inline={roleId}>
      <section className={cx(s['wk-hq-charter-doc'])}>
        <div className={cx(primitivesCss['wk-meta'])}>{t('resource.role.charterHeading')}</div>
        <p className={cx(s['wk-hq-exec-charter'])}>{t(`roleProfile.${roleId}.charter`)}</p>
        <div className={cx(primitivesCss['wk-meta'])}>{t('resource.role.redlineHeading')}</div>
        <div className={cx(s['wk-hq-inline-redline'])}>{t(`roleProfile.${roleId}.redline`)}</div>
      </section>
      <section className={cx(s['wk-hq-block'])}>
        <div className={cx(s['wk-hq-block-head'])}>
          <div className={cx(s['wk-hq-block-title'])}>{t('resource.role.recentHeading')}</div>
        </div>
        {headerMismatch ? <div className={cx(primitivesCss['wk-error'])}>{t('ledger.headerMismatch')}</div> : null}
        {badRowsCount > 0 ? <div className={cx(primitivesCss['wk-error'])}>{t('ledger.badRows', { count: badRowsCount })}</div> : null}
        {ledger.state.status === 'ready' && ledger.state.truncated ? (
          <div className={cx(primitivesCss['wk-meta'])} data-hq-role-ledger-truncated="">
            {t('ledger.truncated', { limit: LEDGER_READ_LIMIT })}
          </div>
        ) : null}
        {sessionId === undefined ? (
          <div className={cx(s['wk-hq-empty'])}>{t('hq.roles.recentMotionsEmpty')}</div>
        ) : ledger.state.status === 'loading' ? (
          <div className={cx(primitivesCss['wk-meta'])}>{t('resource.role.loading')}</div>
        ) : ledger.state.status === 'unreadable' ? (
          <p className={cx(primitivesCss['wk-error'])} role="alert" data-hq-role-ledger-unreadable="">
            {t('ledger.unreadable')}
          </p>
        ) : recentRows.length === 0 ? (
          <div className={cx(s['wk-hq-empty'])}>{t('hq.roles.recentMotionsEmpty')}</div>
        ) : (
          <div className={cx(s['wk-hq-surface-list'])}>
            {recentRows.map((row, idx) => (
              <div key={`${row.slug}#${String(idx)}`} className={cx(s['wk-hq-hairline-row'])}>
                <div className={cx(s['wk-hq-policy-copy'])}>
                  <span className={cx(s['wk-hq-policy-label'])}>{row.slug}</span>
                  <span className={cx(s['wk-hq-policy-detail'])}>
                    {row.date}
                    {' · '}
                    {ledgerInline(row.summary)}
                  </span>
                </div>
                <Button
                  size="sm"
                  variant="ghost"
                  data-hq-role-recent-open={row.slug}
                  onClick={() => { onReadMotionInArchive(row.slug) }}
                >
                  {t('hq.roles.readMotion')}
                </Button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  )
}

