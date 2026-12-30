/**
 * Overview, pending-buckets, header, and starter sections for Dream Team HQ.
 *
 * Pure prop-driven JSX sections preserving every `data-*`, ARIA attribute,
 * CSS module class, and `t(...)` key verbatim. Zero CJK literals and zero type escapes.
 */
import { useState, type Dispatch, type ReactNode, type SetStateAction } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { Button, Input, Menu, Modal, Tag, type MenuEntry } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { deriveFourBuckets } from '../../lib/company/collaboration-inbox.ts'
import type { CollaborationPulseSnapshot } from '../../lib/company/collaboration-pulse.ts'
import { ASKS_CAP, attentionItemKey, type AttentionItem } from '../../lib/presence/attention.ts'
import { isRoleId } from '../../lib/shared/role-copy.ts'
import type { CompanyKey, CompanyT } from '../locales.ts'
import {
  HISTORY_PAGE_MESSAGES,
  resolveAttentionOpenTarget,
  type AttentionOpenTarget,
} from '../contract/attention-history.ts'
import { isImeComposing } from '../contract/ime.ts'
import type { ProjectionBag } from '../contract/workspace-text.ts'
import { ATTENTION_KEYS, formatAttentionWhat } from '../contract/attention-format.ts'
import { ROLE_MARK } from '../contract/RoleBadge.tsx'
import { roleText } from '../roles.ts'
import { cx } from '../contract/cx.ts'
import roleBadgeCss from '../contract/RoleBadge.module.css'
import primitivesCss from '../contract/primitives.module.css'
import s from './company-hq.module.css'
import uxSharedCss from './ux-shared.module.css'
import {
  beginCorrectConsult,
  beginRejectSuggestion,
  buildDay0TieredStarters,
  MORE_SHOWCASE_STARTERS,
  resetActionState,
  STARTER_MOTIONS,
  updateBucketDraft,
  type BucketFeedbackTone,
  type CollaborationBucketActionState,
  type HqSessionListSnapshot,
} from './hq-state.ts'
import {
  deriveSessionRowDisplayLabel,
  type HqFormalSessionEntry,
  type HqHistoryBoundaryLike,
} from './hq-selectors.ts'

export const HQ_HISTORY_SCAN_CAP = 20

function isPlainEnterKey(event: { readonly key: string; readonly nativeEvent: KeyboardEvent }): boolean {
  return event.key === 'Enter' && !isImeComposing(event)
}

export function HqStarterGrid({
  t,
  onLaunch,
}: {
  readonly t: CompanyT
  readonly onLaunch: (prompt: string) => void
}): ReactNode {
  return (
    <div className={cx(s['wk-hq-starter-grid'])}>
      {STARTER_MOTIONS.map(item => (
        <article key={item.id} className={cx(s['wk-hq-starter-card'])} data-hq-starter-card={item.id}>
          <div className={cx(s['wk-hq-starter-title'])}>{t(item.titleKey)}</div>
          <p className={cx(s['wk-hq-starter-desc'])}>{t(item.descKey)}</p>
          <div className={cx(s['wk-hq-starter-foot'])}>
            <Button
              size="sm"
              variant="outline"
              data-hq-starter-launch={item.id}
              onClick={() => { onLaunch(t(item.promptKey)) }}
            >
              {t('hq.startersLaunch')}
            </Button>
          </div>
        </article>
      ))}
    </div>
  )
}

export function HqHistoryNotices({
  t,
  historyWorkspaceUnknown,
  boundary,
}: {
  readonly t: CompanyT
  readonly historyWorkspaceUnknown: boolean
  readonly boundary: HqHistoryBoundaryLike
}): ReactNode {
  return (
    <>
      {historyWorkspaceUnknown && (
        <div className={cx(primitivesCss['wk-meta'])}>{t('attention.historyWorkspaceUnknown')}</div>
      )}
      {boundary.candidatesCapped > 0 && boundary.candidatesTotal > 0 && (
        <div className={cx(primitivesCss['wk-meta'])}>
          {t('attention.candidatesCapped', { count: boundary.candidatesCapped })}
        </div>
      )}
      {boundary.asksCapped > 0 && (
        <div className={cx(primitivesCss['wk-meta'])}>
          {t('attention.asksCapped', { count: boundary.asksCapped, limit: ASKS_CAP })}
        </div>
      )}
      {(boundary.subagentsCapped ?? 0) > 0 && (
        <div className={cx(primitivesCss['wk-meta'])} data-hq-subagents-capped="">
          {t('attention.subagentsCapped', {
            count: boundary.subagentsCapped ?? 0,
            limit: HQ_HISTORY_SCAN_CAP,
          })}
        </div>
      )}
      {boundary.failed > 0 && (
        <div className={cx(primitivesCss['wk-error'])}>
          {boundary.failed === 1
            ? t('attention.historyFailedOne')
            : t('attention.historyFailed', { count: boundary.failed })}
        </div>
      )}
      {boundary.window === 'some' && (
        <div className={cx(primitivesCss['wk-meta'])}>{t('attention.historyWindow', { count: HISTORY_PAGE_MESSAGES })}</div>
      )}
    </>
  )
}

/** Localize the closed signoff decision vocabulary for the HQ bucket card. */
export function localizeSignoffDecision(raw: string | undefined, t: CompanyT): string {
  switch (raw) {
    case 'allowed-once': return t('hq.fourBuckets.decision.allowedOnce')
    case 'allowed-always': return t('hq.fourBuckets.decision.allowedAlways')
    case 'approved': return t('hq.fourBuckets.decision.approved')
    case 'denied': return t('hq.fourBuckets.decision.denied')
    case 'rejected': return t('hq.fourBuckets.decision.rejected')
    default: return raw ?? ''
  }
}

export function HqFourBucketsCard({
  t,
  bucketFeedback,
  bucketFeedbackTone = 'error',
  inboxProblem,
  collaborationLoading = false,
  historyNotices,
  fourBuckets,
  collaborationPulse,
  pulseTruncated = false,
  primaryId,
  bucketBusyKey,
  isBucketBusyRef,
  correctingConsultId,
  correctionDraft,
  rejectingSuggestionId,
  rejectDraft,
  setBucketAction,
  byId,
  projectionsBySession,
  openSession,
  onDutyCorrect,
  onSuggestionAdopt,
  onSuggestionReject,
  onTogglePulse,
  onTriggerStarter,
}: {
  readonly t: CompanyT
  readonly bucketFeedback: string | null
  readonly bucketFeedbackTone?: BucketFeedbackTone | undefined
  readonly inboxProblem: 'truncated' | 'unreadable' | 'malformed' | null
  readonly collaborationLoading?: boolean | undefined
  readonly historyNotices: ReactNode
  readonly fourBuckets: ReturnType<typeof deriveFourBuckets>
  readonly collaborationPulse: CollaborationPulseSnapshot
  readonly pulseTruncated?: boolean | undefined
  readonly primaryId: SessionId | undefined
  readonly bucketBusyKey: string | null
  readonly isBucketBusyRef: () => boolean
  readonly correctingConsultId: string | null
  readonly correctionDraft: string
  readonly rejectingSuggestionId: string | null
  readonly rejectDraft: string
  readonly setBucketAction: Dispatch<SetStateAction<CollaborationBucketActionState>>
  readonly byId: HqSessionListSnapshot['byId']
  readonly projectionsBySession: Parameters<typeof resolveAttentionOpenTarget>[2]
  readonly openSession: (target: AttentionOpenTarget) => void
  readonly onDutyCorrect: (consultId: string) => Promise<void>
  readonly onSuggestionAdopt: (recordId: string) => Promise<void>
  readonly onSuggestionReject: (recordId: string) => Promise<void>
  readonly onTogglePulse: (enabled: boolean) => Promise<void>
  readonly onTriggerStarter: (prompt: string) => void
}): ReactNode {
  return (
    <section className={cx(s['wk-hq-card'])} data-hq-pending="" data-hq-four-buckets="">
      <div className={cx(s['wk-hq-card-title'])}>{t('hq.fourBuckets.title')}</div>
      {bucketFeedback !== null ? (
        <p className={cx(bucketFeedbackTone === 'info' ? s['wk-hq-feedback-ok'] : uxSharedCss['wk-signoff-error'])} role="status">{bucketFeedback}</p>
      ) : null}
      {inboxProblem !== null ? (
        <p className={cx(uxSharedCss['wk-signoff-error'])} role="alert" data-hq-inbox-problem={inboxProblem}>
          {t('hq.fourBuckets.inboxProblem')}
        </p>
      ) : null}
      {historyNotices}
      {inboxProblem === null && collaborationLoading ? (
        <div className={cx(s['wk-hq-empty'])} data-hq-four-buckets-loading="">{t('hq.fourBuckets.loading')}</div>
      ) : inboxProblem === null ? (
        <>
          <div data-hq-bucket="pending-questions">
            <div className={cx(primitivesCss['wk-meta'])}>{t('hq.fourBuckets.bucket1')}</div>
            {fourBuckets.pendingQuestions.length === 0 ? (
              <div className={cx(s['wk-hq-empty'])}>{t('hq.fourBuckets.bucket1Empty')}</div>
            ) : (
              <div className={cx(s['wk-hq-list'])}>
                {fourBuckets.pendingQuestions.map(item => (
                  <div key={item.key} className={cx(s['wk-hq-row'])}>
                    <Tag tone="warning">
                      {item.fromSeat === undefined
                        ? t('hq.fourBuckets.bucket1')
                        : isRoleId(item.fromSeat)
                          ? roleText(item.fromSeat, 'label', t)
                          : item.fromSeat}
                    </Tag>
                    <span className={cx(s['wk-hq-row-label'])} title={item.summary}>{item.summary}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        openSession(resolveAttentionOpenTarget(
                          {
                            jumpTo: item.dutySessionId,
                            ...(item.targetSession === undefined ? {} : { targetSession: item.targetSession }),
                          },
                          byId,
                          projectionsBySession,
                          primaryId,
                        ))
                      }}
                    >
                      {t('hq.openSession')}
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div data-hq-bucket="duty-answered">
            <div className={cx(primitivesCss['wk-meta'])}>{t('hq.fourBuckets.bucket2')}</div>
            <div className={cx(primitivesCss['wk-meta'])}>{t('hq.fourBuckets.bucket2Note')}</div>
            {fourBuckets.dutyAnswered.length === 0 ? (
              <div className={cx(s['wk-hq-empty'])}>{t('hq.fourBuckets.bucket2Empty')}</div>
            ) : (
              <div className={cx(s['wk-hq-list'])}>
                {fourBuckets.dutyAnswered.map((item) => {
                  const isCorrecting = correctingConsultId === item.consultId
                  const statusKey: CompanyKey = item.status === 'corrected'
                    ? 'hq.fourBuckets.bucket2Status.corrected'
                    : item.status === 'owner-answered'
                      ? 'hq.fourBuckets.bucket2Status.owner'
                      : item.status === 'failed'
                        ? 'hq.fourBuckets.bucket2Status.failed'
                        : 'hq.fourBuckets.bucket2Status.tier1'
                  const summary = item.status === 'failed'
                    ? item.replySummary || item.promptSummary || t('hq.fourBuckets.bucket2Fallback')
                    : item.promptSummary || item.replySummary || t('hq.fourBuckets.bucket2Fallback')
                  return (
                    <div key={item.consultId} className={cx(s['wk-hq-rule-entry'])}>
                      <div className={cx(s['wk-hq-row'])}>
                        <Tag tone={item.status === 'corrected' ? 'info' : 'outline'}>{t(statusKey)}</Tag>
                        <span className={cx(s['wk-hq-row-label'])} title={summary}>{summary}</span>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => { openSession(item.dutySessionId as SessionId) }}
                        >
                          {t('hq.openSession')}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={bucketBusyKey !== null}
                          data-hq-duty-correct-toggle={item.consultId}
                          onClick={() => {
                            if (isBucketBusyRef() || bucketBusyKey !== null) return
                            if (isCorrecting) {
                              setBucketAction(resetActionState())
                            } else {
                              setBucketAction(beginCorrectConsult(item.consultId, item.correctionText ?? ''))
                            }
                          }}
                        >
                          {t('hq.fourBuckets.correctSend')}
                        </Button>
                      </div>
                      {isCorrecting ? (
                        <div className={cx(s['wk-hq-rule-verify-form'])}>
                          <Input
                            value={correctionDraft}
                            onChange={(e) => { setBucketAction(cur => updateBucketDraft(cur, e.target.value)) }}
                            placeholder={t('hq.fourBuckets.correctPlaceholder')}
                            data-hq-duty-correct-input={item.consultId}
                            disabled={bucketBusyKey !== null}
                            onKeyDown={(e) => {
                              if (isPlainEnterKey(e)) {
                                e.preventDefault()
                                void onDutyCorrect(item.consultId)
                              }
                            }}
                          />
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={bucketBusyKey !== null || correctionDraft.trim() === ''}
                            data-hq-duty-correct-send={item.consultId}
                            onClick={() => { void onDutyCorrect(item.consultId) }}
                          >
                            {t('hq.fourBuckets.correctSend')}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )}
            {fourBuckets.corrections.length > 0 ? (
              <div className={cx(s['wk-hq-list'])} data-hq-received-corrections="">
                <div className={cx(primitivesCss['wk-meta'])}>{t('hq.fourBuckets.correctionsReceived')}</div>
                {fourBuckets.corrections.map(item => (
                  <div key={item.hubMessageId} className={cx(s['wk-hq-row'])}>
                    <Tag tone="info">{isRoleId(item.fromSeat) ? roleText(item.fromSeat, 'short', t) : item.fromSeat}</Tag>
                    <span className={cx(s['wk-hq-row-label'])} title={item.text}>{item.text}</span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <div data-hq-bucket="suggestions">
            <div className={cx(primitivesCss['wk-meta'])}>{t('hq.fourBuckets.bucket3')}</div>
            {fourBuckets.colleagueSuggestions.length === 0 ? (
              <div className={cx(s['wk-hq-empty'])}>{t('hq.fourBuckets.bucket3Empty')}</div>
            ) : (
              <div className={cx(s['wk-hq-list'])}>
                {fourBuckets.colleagueSuggestions.map((item) => {
                  const isRejecting = rejectingSuggestionId === item.localRecordId
                  const statusKey: CompanyKey = item.status === 'adopted'
                    ? 'hq.fourBuckets.suggestionStatus.adopted'
                    : item.status === 'rejected'
                      ? 'hq.fourBuckets.suggestionStatus.rejected'
                      : 'hq.fourBuckets.suggestionStatus.open'
                  const fromLabel = isRoleId(item.fromSeat) ? roleText(item.fromSeat, 'short', t) : item.fromSeat
                  return (
                    <div key={item.suggestionId} className={cx(s['wk-hq-rule-entry'])}>
                      <div className={cx(s['wk-hq-row'])}>
                        <Tag tone="outline">{fromLabel}</Tag>
                        {item.chairmanPinned ? (
                          <span data-hq-chairman-pinned="">
                            <Tag tone="info">{t('hq.fourBuckets.chairmanPinned')}</Tag>
                          </span>
                        ) : null}
                        <Tag tone={item.status === 'open' ? 'warning' : item.status === 'adopted' ? 'success' : 'outline'}>
                          {t(statusKey)}
                        </Tag>
                        <span className={cx(s['wk-hq-row-label'])} title={item.body ? `${item.expectation}\n${item.body}` : item.expectation}>
                          {item.expectation}
                        </span>
                        {item.status === 'open' ? (
                          <>
                            <Button
                              size="sm"
                              variant="primary"
                              disabled={bucketBusyKey !== null}
                              data-hq-suggestion-adopt={item.localRecordId}
                              onClick={() => { void onSuggestionAdopt(item.localRecordId) }}
                            >
                              {t('hq.fourBuckets.adopt')}
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={bucketBusyKey !== null}
                              data-hq-suggestion-reject-toggle={item.localRecordId}
                              onClick={() => {
                                if (isBucketBusyRef() || bucketBusyKey !== null) return
                                if (isRejecting) {
                                  setBucketAction(resetActionState())
                                } else {
                                  setBucketAction(beginRejectSuggestion(item.localRecordId, ''))
                                }
                              }}
                            >
                              {t('hq.fourBuckets.reject')}
                            </Button>
                          </>
                        ) : null}
                      </div>
                      {isRejecting ? (
                        <div className={cx(s['wk-hq-rule-verify-form'])}>
                          <Input
                            value={rejectDraft}
                            onChange={(e) => { setBucketAction(cur => updateBucketDraft(cur, e.target.value)) }}
                            placeholder={t('hq.fourBuckets.rejectPlaceholder')}
                            data-hq-suggestion-reject-input={item.localRecordId}
                            disabled={bucketBusyKey !== null}
                            onKeyDown={(e) => {
                              if (isPlainEnterKey(e)) {
                                e.preventDefault()
                                void onSuggestionReject(item.localRecordId)
                              }
                            }}
                          />
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={bucketBusyKey !== null || rejectDraft.trim() === ''}
                            data-hq-suggestion-reject={item.localRecordId}
                            onClick={() => { void onSuggestionReject(item.localRecordId) }}
                          >
                            {t('hq.fourBuckets.rejectConfirm')}
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
          <div data-hq-bucket="signoffs">
            <div className={cx(primitivesCss['wk-meta'])}>{t('hq.fourBuckets.bucket4')}</div>
            {fourBuckets.signoffRequests.length === 0 ? (
              <div className={cx(s['wk-hq-empty'])}>{t('hq.fourBuckets.bucket4Empty')}</div>
            ) : (
              <div className={cx(s['wk-hq-list'])}>
                {fourBuckets.signoffRequests.map((item) => {
                  const fromLabel = isRoleId(item.fromSeat) ? roleText(item.fromSeat, 'short', t) : item.fromSeat
                  const label = item.deliverableSlug ? `[${item.deliverableSlug}] ${item.line}: ${item.summary}` : `${item.line}: ${item.summary}`
                  return (
                    <div key={item.requestId} className={cx(s['wk-hq-row'])}>
                      <Tag tone="outline">{fromLabel}</Tag>
                      <span className={cx(s['wk-hq-row-label'])} title={label}>{label}</span>
                      {item.status === 'open' ? (
                        <Button
                          size="sm"
                          variant="primary"
                          data-hq-signoff-open={item.requestId}
                          onClick={() => {
                            const slugTag = item.deliverableSlug ? `[deliverable: ${item.deliverableSlug}] ` : ''
                            const requestTag = `[signoff-request: ${item.requestId}] `
                            onTriggerStarter(
                              `${requestTag}${slugTag}${item.line}: ${item.summary} (${fromLabel})\n${t('hq.fourBuckets.signoffPrefillInstruction')}`,
                            )
                          }}
                        >
                          {t('hq.fourBuckets.signoffOpen')}
                        </Button>
                      ) : (
                        <Tag tone="success">{t('hq.fourBuckets.signoffDecided')}</Tag>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
            {fourBuckets.outboundSignoffs.length > 0 ? (
              <div data-hq-outbound-signoffs="">
                <div className={cx(primitivesCss['wk-meta'])}>{t('hq.fourBuckets.outboundSignoffsHeading')}</div>
                <div className={cx(s['wk-hq-list'])}>
                  {fourBuckets.outboundSignoffs.map((item) => {
                    const toLabel = isRoleId(item.toSeat) ? roleText(item.toSeat, 'short', t) : item.toSeat
                    const base = item.deliverableSlug ? `[${item.deliverableSlug}] ${item.line}: ${item.summary}` : `${item.line}: ${item.summary}`
                    return (
                      <div key={item.requestId} className={cx(s['wk-hq-row'])} data-hq-outbound-signoff={item.requestId}>
                        <Tag tone="outline">{toLabel}</Tag>
                        <span className={cx(s['wk-hq-row-label'])} title={base}>{base}</span>
                        {item.status === 'decided' ? (
                          <span className={cx(primitivesCss['wk-meta'])} title={item.signoffPath || undefined}>
                            {t('hq.fourBuckets.outboundSignoffDecided', { decision: localizeSignoffDecision(item.decision, t) })}
                          </span>
                        ) : (
                          <Tag tone="info">{t('hq.fourBuckets.outboundSignoffSent')}</Tag>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            ) : null}
          </div>
        </>
      ) : null}
      <div data-hq-pulse-controls="">
        <div className={cx(s['wk-hq-row'])}>
          <span className={cx(primitivesCss['wk-meta'])}>{t('hq.pulse.title')}</span>
          <span className={cx(s['wk-hq-row-label'], primitivesCss['wk-meta'])}>{t('hq.pulse.subtitle')}</span>
          <Button
            size="sm"
            variant="outline"
            disabled={bucketBusyKey !== null || primaryId === undefined || pulseTruncated}
            data-hq-pulse-toggle=""
            onClick={() => { void onTogglePulse(!collaborationPulse.enabled) }}
          >
            {collaborationPulse.enabled ? t('hq.pulse.optOut') : t('hq.pulse.optIn')}
          </Button>
        </div>
        {pulseTruncated ? (
          <p className={cx(uxSharedCss['wk-signoff-error'])} role="status" data-hq-pulse-truncated="">
            {t('hq.pulse.truncated')}
          </p>
        ) : null}
        {collaborationPulse.enabled ? (
          <div data-hq-company-pulse="">
            <div className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])}>
              {t('hq.pulse.finalDocs', { count: collaborationPulse.finalDocs })}
            </div>
            <div className={cx(s['wk-hq-list'])}>
              {collaborationPulse.seats.map(row => (
                <div key={row.seat} className={cx(s['wk-hq-row'])}>
                  <Tag tone="outline">{isRoleId(row.seat) ? roleText(row.seat, 'short', t) : row.seat}</Tag>
                  <span className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])}>
                    {t('hq.pulse.seatRow', { consults: row.consults, pending: row.pending })}
                  </span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}

export type HqSectionName = 'overview' | 'ledger' | 'strategy' | 'cultivation'

export function HqSinglePendingCard({
  t,
  historyNotices,
  pendingItems,
  effectiveHistoryLoading,
  hqPendingBounded,
  byId,
  projectionsBySession,
  primaryId,
  openSession,
}: {
  readonly t: CompanyT
  readonly historyNotices: ReactNode
  readonly pendingItems: readonly AttentionItem[]
  readonly effectiveHistoryLoading: boolean
  readonly hqPendingBounded: boolean
  readonly byId: HqSessionListSnapshot['byId']
  readonly projectionsBySession: Parameters<typeof resolveAttentionOpenTarget>[2]
  readonly primaryId: SessionId | undefined
  readonly openSession: (target: AttentionOpenTarget) => void
}): ReactNode {
  return (
    <section className={cx(s['wk-hq-card'])} data-hq-pending="">
      <div className={cx(s['wk-hq-card-title'])}>{t('hq.pendingHeading')}</div>
      {historyNotices}
      {pendingItems.length === 0 ? (
        <div className={cx(s['wk-hq-empty'])} data-hq-pending-empty="">
          {effectiveHistoryLoading
            ? t('attention.historyScanning')
            : hqPendingBounded ? t('attention.emptyWaitingBounded') : t('hq.pendingEmpty')}
        </div>
      ) : (
        <div className={cx(s['wk-hq-list'])}>
          {pendingItems.map(item => (
            <div key={attentionItemKey(item)} className={cx(s['wk-hq-row'])}>
              <Tag tone={item.kind === 'approval' ? 'danger' : 'warning'}>
                {t(ATTENTION_KEYS[item.kind])}
              </Tag>
              <span className={cx(s['wk-hq-row-label'])} title={formatAttentionWhat(item, t)}>{formatAttentionWhat(item, t)}</span>
              <Button
                size="sm"
                variant="ghost"
                aria-label={`${t('hq.openSession')}: ${formatAttentionWhat(item, t)}`}
                onClick={() => {
                  openSession(resolveAttentionOpenTarget(item, byId, projectionsBySession, primaryId))
                }}
              >
                {t('hq.openSession')}
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}

function renderInitiativeSessionRow(
  id: SessionId,
  rolePreset: string | null,
  displayLabel: string,
  statusTone: 'success' | 'warning' | 'info' | 'outline',
  statusLabel: string,
  dataAttrs: Readonly<Record<string, string>>,
  openSession: (id: SessionId) => void,
  t: CompanyT,
): ReactNode {
  return (
    <div key={id} className={cx(s['wk-hq-row'])} {...dataAttrs}>
      {rolePreset !== null ? (
        <span className={cx(roleBadgeCss['wk-role-badge'])} data-wk-role={rolePreset} aria-hidden="true">{ROLE_MARK[rolePreset]}</span>
      ) : null}
      <span className={cx(s['wk-hq-row-label'])} title={displayLabel}>{displayLabel}</span>
      <Tag tone={statusTone}>{statusLabel}</Tag>
      <Button
        size="sm"
        variant="ghost"
        aria-label={`${t('hq.openSession')}: ${displayLabel}`}
        onClick={() => { openSession(id) }}
      >
        {t('hq.openSession')}
      </Button>
    </div>
  )
}

export function HqInitiativesCard({
  t,
  formalSessionEntries,
  projectionsBySession,
  openSession,
}: {
  readonly t: CompanyT
  readonly formalSessionEntries: {
    readonly entries: readonly HqFormalSessionEntry[]
    readonly hiddenCasual: number
    readonly casualEntries?: readonly HqFormalSessionEntry[] | undefined
  }
  readonly projectionsBySession: Readonly<Record<string, { readonly values?: ProjectionBag } | undefined>> | undefined
  readonly openSession: (target: AttentionOpenTarget) => void
}): ReactNode {
  const [showCasual, setShowCasual] = useState(false)
  const casualEntries = formalSessionEntries.casualEntries ?? []
  const hiddenLabel = formalSessionEntries.hiddenCasual === 1
    ? t('hq.sessionsHiddenCasualOne')
    : t('hq.sessionsHiddenCasual', { count: formalSessionEntries.hiddenCasual })
  return (
    <section className={cx(s['wk-hq-card'])} data-hq-initiatives="">
      <div className={cx(s['wk-hq-card-head'])}>
        <div className={cx(s['wk-hq-card-title'])}>{t('hq.sessionsHeading')}</div>
        {formalSessionEntries.hiddenCasual > 0 ? (
          casualEntries.length > 0 ? (
            <Button
              size="sm"
              variant="ghost"
              data-hq-toggle-casual=""
              aria-expanded={showCasual}
              onClick={() => { setShowCasual(prev => !prev) }}
            >
              {showCasual ? t('hq.sessionsHideCasual') : hiddenLabel}
            </Button>
          ) : (
            <span className={cx(primitivesCss['wk-meta'])}>{hiddenLabel}</span>
          )
        ) : null}
      </div>
      {formalSessionEntries.entries.length === 0 ? (
        <div className={cx(s['wk-hq-empty'])}>{t('hq.sessionsEmpty')}</div>
      ) : (
        <div className={cx(s['wk-hq-list'])}>
          {formalSessionEntries.entries.map(({ item, stage }) => {
            const { rolePreset, displayLabel } = deriveSessionRowDisplayLabel(item, projectionsBySession, t)
            const statusTone = stage === 'delivered' ? 'success' : item.running === true ? 'warning' : 'info'
            const statusLabel = stage === 'delivered'
              ? t('sessionStage.delivered')
              : item.running === true
                ? t('hq.execStatusRunning')
                : t('sessionStage.initiative')
            return renderInitiativeSessionRow(item.id, rolePreset, displayLabel, statusTone, statusLabel, { 'data-hq-initiative-stage': stage }, openSession, t)
          })}
        </div>
      )}
      {showCasual && casualEntries.length > 0 ? (
        <div className={cx(s['wk-hq-list'])} data-hq-casual-list="">
          {casualEntries.map(({ item }) => {
            const { rolePreset, displayLabel } = deriveSessionRowDisplayLabel(item, projectionsBySession, t)
            return renderInitiativeSessionRow(item.id, rolePreset, displayLabel, 'outline', t('hq.sessionsCasualTag'), { 'data-hq-casual-row': item.id }, openSession, t)
          })}
        </div>
      ) : null}
    </section>
  )
}


export function HqDay0WelcomeDeck({
  t,
  isSample,
  onStartFirst,
  onPreviewSample,
  onViewCharter,
}: {
  readonly t: CompanyT
  readonly isSample: boolean
  readonly onStartFirst: () => void
  readonly onPreviewSample: () => void
  readonly onViewCharter: () => void
}): ReactNode {
  return (
    <section className={cx(s['wk-hq-welcome'])} data-hq-day0-welcome="">
      <div className={cx(s['wk-hq-welcome-head'])}>
        <h2 className={cx(s['wk-hq-welcome-title'])}>{t('hq.day0Welcome.title')}</h2>
        <p className={cx(s['wk-hq-welcome-subtitle'])}>{t('hq.day0Welcome.subtitle')}</p>
      </div>
      <div className={cx(s['wk-hq-welcome-steps'])}>
        <div className={cx(s['wk-hq-welcome-step'])}>
          <div className={cx(s['wk-hq-welcome-step-title'])}>{t('hq.day0Welcome.step1Title')}</div>
          <p className={cx(s['wk-hq-welcome-step-desc'])}>{t('hq.day0Welcome.step1Body')}</p>
        </div>
        <div className={cx(s['wk-hq-welcome-step'])}>
          <div className={cx(s['wk-hq-welcome-step-title'])}>{t('hq.day0Welcome.step2Title')}</div>
          <p className={cx(s['wk-hq-welcome-step-desc'])}>{t('hq.day0Welcome.step2Body')}</p>
        </div>
        <div className={cx(s['wk-hq-welcome-step'])}>
          <div className={cx(s['wk-hq-welcome-step-title'])}>{t('hq.day0Welcome.step3Title')}</div>
          <p className={cx(s['wk-hq-welcome-step-desc'])}>{t('hq.day0Welcome.step3Body')}</p>
        </div>
      </div>
      <div className={cx(s['wk-hq-welcome-actions'])}>
        <Button size="sm" variant="primary" data-hq-day0-start-first="" onClick={onStartFirst}>
          {t('hq.day0Welcome.startFirst')}
        </Button>
        <Button size="sm" variant="outline" data-hq-day0-preview-sample="" onClick={onPreviewSample}>
          {t('hq.day0Welcome.previewSample')}
        </Button>
      </div>
      {isSample ? (
        <div className={cx(s['wk-hq-day0-inline-note'])} data-hq-day0-banner="">
          <Tag tone="info">{t('hq.day0.badge')}</Tag>
          <span className={cx(s['wk-hq-day0-inline-text'])}>{t('hq.day0Welcome.sampleNote')}</span>
          <Button size="sm" variant="ghost" data-hq-day0-view-charter="" onClick={onViewCharter}>
            {t('hq.day0.viewCharter')}
          </Button>
        </div>
      ) : null}
    </section>
  )
}

export function HqDay0TieredStarters({
  t,
  isSample,
  onLaunch,
}: {
  readonly t: CompanyT
  readonly isSample: boolean
  readonly onLaunch: (prompt: string, source: 'day0' | 'starter') => void
}): ReactNode {
  const items = buildDay0TieredStarters(isSample)
  return (
    <>
      <section className={cx(s['wk-hq-section'])} data-hq-starter-motions="">
        <div className={cx(s['wk-hq-section-head'])}>
          <h2 className={cx(s['wk-hq-section-title'])}>{t('hq.day0Welcome.startersHeading')}</h2>
          <p className={cx(s['wk-hq-subtitle'])}>{t('hq.day0Welcome.startersSubtitle')}</p>
        </div>
        <div className={cx(s['wk-hq-starter-grid'])}>
          {items.map(item => (
            <article key={item.id} className={cx(s['wk-hq-starter-card'])} data-hq-starter-card={item.id}>
              <div className={cx(s['wk-hq-starter-badge-row'])}>
                <Tag tone={item.badgeTone}>{t(item.badgeKey)}</Tag>
              </div>
              <div className={cx(s['wk-hq-starter-title'])}>{t(item.titleKey)}</div>
              <p className={cx(s['wk-hq-starter-desc'])}>{t(item.descKey)}</p>
              <div className={cx(s['wk-hq-starter-foot'])}>
                <Button
                  size="sm"
                  variant="outline"
                  data-hq-starter-launch={item.id}
                  onClick={() => { onLaunch(t(item.promptKey), item.source) }}
                >
                  {t('hq.startersFill')}
                </Button>
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className={cx(s['wk-hq-section'])} data-hq-more-starters="">
        <details className={cx(s['wk-hq-starters-details'])}>
          <summary className={cx(s['wk-hq-starters-summary'])}>
            {t('hq.day0Welcome.moreStarters', { count: MORE_SHOWCASE_STARTERS.length })}
          </summary>
          <div className={cx(s['wk-hq-starter-grid'])}>
            {MORE_SHOWCASE_STARTERS.map(item => (
              <article key={item.id} className={cx(s['wk-hq-starter-card'])} data-hq-more-starter-card={item.id}>
                <div className={cx(s['wk-hq-starter-title'])}>{t(item.titleKey)}</div>
                <p className={cx(s['wk-hq-starter-desc'])}>{t(item.descKey)}</p>
                <div className={cx(s['wk-hq-starter-foot'])}>
                  <Button
                    size="sm"
                    variant="outline"
                    data-hq-starter-launch={item.id}
                    onClick={() => { onLaunch(t(item.promptKey), 'starter') }}
                  >
                    {t('hq.startersFill')}
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </details>
      </section>
    </>
  )
}

export function HqDay0Banner({
  t,
  onAskCeo,
  onViewCharter,
}: {
  readonly t: CompanyT
  readonly onAskCeo: () => void
  readonly onViewCharter: () => void
}): ReactNode {
  return (
    <section className={cx(s['wk-hq-day0-banner'])} data-hq-day0-banner="">
      <div className={cx(s['wk-hq-day0-copy'])}>
        <div className={cx(s['wk-hq-day0-head'])}>
          <Tag tone="info">{t('hq.day0.badge')}</Tag>
          <span className={cx(s['wk-hq-card-title'])}>{t('hq.day0.title')}</span>
        </div>
        <p className={cx(primitivesCss['wk-meta'])}>{t('hq.day0.body')}</p>
      </div>
      <div className={cx(s['wk-hq-day0-actions'])}>
        <Button size="sm" variant="primary" data-hq-day0-ask-ceo="" onClick={onAskCeo}>
          {t('hq.day0.askCeo')}
        </Button>
        <Button size="sm" variant="outline" data-hq-day0-view-charter="" onClick={onViewCharter}>
          {t('hq.day0.viewCharter')}
        </Button>
      </div>
    </section>
  )
}

export interface HqCompanyScopeOption {
  readonly cwd: string
  readonly label: string
  readonly initialized: boolean
  readonly workspaceId?: string | undefined
}

/** Compact company-disk menu in the HQ page header. */
export function HqCompanyScopeMenu({
  t,
  options,
  current,
  onSelect,
}: {
  readonly t: CompanyT
  readonly options: readonly HqCompanyScopeOption[]
  readonly current: string | undefined
  readonly onSelect: (cwd: string) => void
}): ReactNode {
  const [open, setOpen] = useState(false)
  const currentOption = options.find(option => option.cwd === current)
  const label = currentOption?.label ?? current ?? ''
  const labelText = label === '' ? t('hq.companyDisk.uninitialized') : t('hq.companyDisk.label', { name: label })
  const initializedCount = options.filter(option => option.initialized).length
  if (initializedCount < 2) {
    return (
      <span className={cx(primitivesCss['wk-meta'], s['wk-hq-workspace-pill'])} data-hq-company-scope="">
        {labelText}
      </span>
    )
  }
  const items: MenuEntry[] = options.map(option => ({
    id: option.cwd,
    label: option.initialized ? option.label : `${option.label} · ${t('hq.companyDisk.uninitialized')}`,
    disabled: !option.initialized,
  }))
  return (
    <Menu
      open={open}
      onClose={() => { setOpen(false) }}
      items={items}
      selectedId={current ?? ''}
      onSelect={(id) => { setOpen(false); onSelect(id) }}
      align="start"
      side="bottom"
      dense
      portal
      anchor={(
        <button
          type="button"
          className={cx(primitivesCss['wk-meta'], s['wk-hq-workspace-pill'], s['wk-hq-scope-button'])}
          data-hq-company-scope=""
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={t('hq.companyDisk.aria')}
          onClick={() => { setOpen(value => !value) }}
        >
          {labelText}
        </button>
      )}
    />
  )
}

export function HqHeader({
  t,
  scopeControl,
  crossWsPending,
  section,
  title,
  subtitle,
  returnToChat,
  onOpenQuickGuide,
}: {
  readonly t: CompanyT
  readonly scopeControl?: ReactNode
  readonly crossWsPending: { readonly pendingCount: number; readonly otherWorkspaces: number }
  readonly section: HqSectionName
  readonly title: string
  readonly subtitle: string
  readonly returnToChat: () => void
  readonly onOpenQuickGuide?: (() => void) | undefined
}): ReactNode {
  return (
    <header className={cx(s['wk-hq-header'])} data-window-drag="" data-hq-section={section}>
      <div className={cx(s['wk-hq-header-inner'])}>
        <div className={cx(s['wk-hq-header-nav'])}>
          <Button size="sm" variant="ghost" className={cx(s['wk-hq-back'])} data-hq-back="" onClick={returnToChat}>
            {t('hq.returnToChat')}
          </Button>
          {onOpenQuickGuide === undefined ? null : (
            <Button size="sm" variant="ghost" className={cx(s['wk-hq-back'])} data-hq-quick-guide-open="" onClick={onOpenQuickGuide}>
              {t('hq.quickGuide.button')}
            </Button>
          )}
        </div>
        <div className={cx(s['wk-hq-header-title'])}>
          <h1 className={cx(s['wk-hq-title'])}>{title}</h1>
          <div className={cx(s['wk-hq-header-meta'])}>
            {scopeControl}
            <p className={cx(s['wk-hq-subtitle'])}>{subtitle}</p>
            {crossWsPending.pendingCount > 0 ? (
              <span data-hq-cross-ws-notice="">
                <Tag tone="warning">
                  {t('hq.crossWsPending', {
                    workspaces: crossWsPending.otherWorkspaces,
                    count: crossWsPending.pendingCount,
                  })}
                </Tag>
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  )
}

export function HqStarterConflictModal({
  t,
  open,
  conflictSource,
  onCancel,
  onOverwrite,
}: {
  readonly t: CompanyT
  readonly open: boolean
  readonly conflictSource?: 'day0' | 'starter' | undefined
  readonly onCancel: () => void
  readonly onOverwrite: () => void
}): ReactNode {
  const isDay0 = conflictSource === 'day0'
  return (
    <Modal
      open={open}
      onClose={onCancel}
      title={isDay0 ? t('hq.day0DraftTitle') : t('hq.starterDraftTitle')}
      closeLabel={t('hq.starterDraftCancel')}
      footer={(
        <div className={cx(uxSharedCss['wk-resource-actions'])}>
          <Button size="sm" variant="ghost" data-starter-draft-cancel="" onClick={onCancel}>
            {t('hq.starterDraftCancel')}
          </Button>
          <Button size="sm" variant="primary" data-starter-draft-overwrite="" onClick={onOverwrite}>
            {isDay0 ? t('hq.day0DraftOverwrite') : t('hq.starterDraftOverwrite')}
          </Button>
        </div>
      )}
    >
      <p className={cx(uxSharedCss['wk-resource-summary'])}>{isDay0 ? t('hq.day0DraftBody') : t('hq.starterDraftBody')}</p>
    </Modal>
  )
}
