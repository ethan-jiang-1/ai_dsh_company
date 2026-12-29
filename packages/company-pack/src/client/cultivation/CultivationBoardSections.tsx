/**
 * 培养面板的三个只读/半只读块（2026-10-28 R4-P3 自 CultivationBoard 抽出）：
 * 我提交的 · 已采纳 · journal · 赞踩。状态仍由 `useCultivationBoard` 持有，本文件只渲染。
 */
import { Button, MarkdownText, Modal, PathLabel, Tag, type MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useState, type ReactNode } from 'react'
import { isInSessionSource, roleLabel as defaultRoleLabel, timeParts, VERIFICATION_EVIDENCE_LIMIT, type CultivationRecord, type CultivationRow, type CultivationVerification, type FeedbackItem } from '../../lib/cultivation/cultivation.ts'
import { localizeJournalTitle, formatCultivationReadReason } from '../contract/cultivation-language.ts'
import type { CultivationReadProblem } from '../contract/cultivation-data.ts'
import {
  cultivationClauseSeparator,
  cultivationCopyFor,
  cultivationTimeLabel,
  revokeLine,
  shareLine,
  useCultivationLanguage,
  verifyLine,
  type CultivationCopyTable,
  type CultivationLanguage,
} from '../contract/cultivation-actions.ts'
import { splitSourcePathAndNote } from './CultivationInbox.tsx'
import type { CultivationBoardState } from './use-cultivation-board.tsx'
import { cx } from '../contract/cx.ts'
import { ledgerInline } from '../contract/ledger-helpers.tsx'
import primitivesCss from '../contract/primitives.module.css'
import s from './cultivation.module.css'

/** 验证态 → Tag（V8：未验证 ≠ 已掌握）。 */
function verificationTag(record: CultivationRecord, copy: CultivationCopyTable): { readonly tone: 'success' | 'warning' | 'outline'; readonly text: string } {
  if (record.verification === 'pass') return { tone: 'success', text: copy.adoptedVerified }
  if (record.verification === 'fail') return { tone: 'warning', text: copy.adoptedVerificationFailed }
  return { tone: 'outline', text: copy.adoptedUnverified }
}

const MAX_VISIBLE_VERIFICATIONS = 3

/** 自纠正 = 提出者与目标同一角色；它的决定人就是当前角色语境下的人，不是“对方”。 */
function isSelfRecord(record: CultivationRecord): boolean {
  return record.kind === 'correction' && record.proposerRole === record.targetRole
}

/** 记录类型的人话名词（拒绝回执按 kind 说，不把纠正叫成建议）。 */
function kindNoun(record: CultivationRecord, copy: CultivationCopyTable): string {
  return record.kind === 'suggestion' ? copy.mineKindSuggestion : copy.mineKindCorrection
}

/**
 * `decidedAt` → 人话（BUG-335）：非法 ISO 回退原串而不是拼出 `NaN-NaN-NaN`；
 * 原始 ISO 仍放在 `title` 里供核对。
 */
export function decidedTime(iso: string, now: number, language: CultivationLanguage = 'zh'): string {
  const at = Date.parse(iso)
  return Number.isNaN(at) ? iso : cultivationTimeLabel(timeParts(at, now), language)
}

/** 观察时间用人话；原始 ISO 只放在 title 里供核对。 */
function verificationTime(entry: CultivationVerification, now: number, language: CultivationLanguage = 'zh'): string {
  const at = Date.parse(entry.at)
  return Number.isNaN(at) ? entry.at : cultivationTimeLabel(timeParts(at, now), language)
}

export function CultivationMine({ inbox, roleLabel = defaultRoleLabel, capList, capControl, readOnlyRole = false, highlightId = null }: {
  readonly inbox: CultivationBoardState['inbox']
  readonly roleLabel?: (role: string) => string
  /** 折叠：`LIST_CAPS.mine` 声明在 hook 里，渲染面必须真的用上（BUG-306 是它没接上）。 */
  readonly capList: (key: 'mine', list: readonly CultivationRecord[]) => readonly CultivationRecord[]
  /** 折叠控件：`hidden` = 实际被隐藏的条数（多列表共用一键时必须显式给，BUG-307）。 */
  readonly capControl: (key: 'mine', total: number, hidden?: number) => ReactNode
  readonly readOnlyRole?: boolean | undefined
  /** BUG-1229：刚提交的记录（含跨角色 suggestion，落在我提交的里）也高亮「刚记下」。 */
  readonly highlightId?: string | null | undefined
}) {
  const lang = useCultivationLanguage()
  const CULTIVATION_COPY = cultivationCopyFor(lang)
  const processed = capList('mine', inbox.processedForViewer)
  const mine = capList('mine', inbox.mine)
  return (
    <>
      {(inbox.mine.length > 0 || inbox.processedForViewer.length > 0) && (
        <div className={cx(primitivesCss['wk-activity-block'])} aria-label={readOnlyRole ? CULTIVATION_COPY.mineReadOnlyAria : CULTIVATION_COPY.mineAria}>
          <strong>{readOnlyRole ? CULTIVATION_COPY.mineReadOnlyTitle : CULTIVATION_COPY.mineTitle}</strong>
          <div className={cx(primitivesCss['wk-meta'])}>{readOnlyRole ? CULTIVATION_COPY.mineReadOnlySub : CULTIVATION_COPY.mineSub}</div>
          <div role="list" aria-label={CULTIVATION_COPY.mineListAria} className={cx(primitivesCss['wk-list'], s['wk-cultivation-list'])}>
            {processed.map(record => (
              <div key={record.id} role="listitem" className={cx(primitivesCss['wk-row'], s['wk-cultivation-row'])} aria-label={CULTIVATION_COPY.mineRejectedAria(record.id)}>
                <span className={cx(primitivesCss['wk-row-name'], s['wk-cultivation-row-name'])}>
                  {CULTIVATION_COPY.mineRejectedLine(roleLabel(record.proposerRole), kindNoun(record, CULTIVATION_COPY))}<Tag tone="outline" className={cx(primitivesCss['wk-tag-wrap'])}>{record.expectation}</Tag>
                  <Tag tone="warning" className={cx(primitivesCss['wk-tag-wrap'])}>{CULTIVATION_COPY.mineRejectedByTarget}</Tag>
                </span>
                <span className={cx(primitivesCss['wk-row-task'], s['wk-cultivation-row-task'])}>{CULTIVATION_COPY.mineReason(record.reason ?? CULTIVATION_COPY.inboxNoReason)}</span>
                {record.decidedAt !== undefined && <span className={cx(primitivesCss['wk-meta'])} title={record.decidedAt}>{CULTIVATION_COPY.mineRejectedAt(decidedTime(record.decidedAt, Date.now(), lang))}</span>}
                {record.contextProblem != null && <span className={cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>{CULTIVATION_COPY.contextCorrupt}</span>}

              </div>
            ))}
            {mine.map(record => (
              <div key={record.id} role="listitem" className={cx(primitivesCss['wk-row'], s['wk-cultivation-row'])} aria-label={readOnlyRole ? CULTIVATION_COPY.mineRowReadOnlyAria(record.id) : CULTIVATION_COPY.mineRowAria(record.id)}>
                <span className={cx(primitivesCss['wk-row-name'], s['wk-cultivation-row-name'])}>
                  {record.kind === 'suggestion'
                    ? CULTIVATION_COPY.mineSuggestionFor(roleLabel(record.targetRole))
                    : (readOnlyRole ? CULTIVATION_COPY.mineMyCorrectionReadOnly : CULTIVATION_COPY.mineMyCorrection)}
                  {record.status === 'open' && (
                    <Tag tone="info" className={cx(primitivesCss['wk-tag-wrap'])}>
                      {isSelfRecord(record)
                        ? (readOnlyRole ? CULTIVATION_COPY.minePendingRole : CULTIVATION_COPY.minePendingMe)
                        : CULTIVATION_COPY.minePendingOther}
                    </Tag>
                  )}
                  {record.status === 'adopted' && (
                    record.revokedAt !== undefined
                      ? <Tag tone="warning" className={cx(primitivesCss['wk-tag-wrap'])}>{CULTIVATION_COPY.mineRevokedByTarget(record.methodSlug)}</Tag>
                      : <Tag tone="success" className={cx(primitivesCss['wk-tag-wrap'])}>{CULTIVATION_COPY.mineAdoptedByTarget(record.methodSlug)}</Tag>
                  )}
                  {record.status === 'rejected' && <Tag tone="warning" className={cx(primitivesCss['wk-tag-wrap'])}>{CULTIVATION_COPY.mineRejectedByTarget}</Tag>}
                  {record.status === 'rejected' && <Tag tone="outline" className={cx(primitivesCss['wk-tag-wrap'])}>{record.expectation}</Tag>}
                  {highlightId === record.id && <Tag tone="success" className={cx(primitivesCss['wk-tag-wrap'])}>{CULTIVATION_COPY.justSaved}</Tag>}
                </span>
                <span className={cx(primitivesCss['wk-row-task'], s['wk-cultivation-row-task'])}>
                  {record.status === 'rejected'
                    ? (
                      <>
                        {/* BUG-1228：被拒的「我提交的」也要看得到原文（title/body/reason），不能只剩 reason。 */}
                        <span>{ledgerInline(localizeJournalTitle(record.title, CULTIVATION_COPY))}</span>
                        {record.body !== '' && <span className={cx(primitivesCss['wk-meta'])}> · {ledgerInline(record.body)}</span>}
                        <span className={cx(primitivesCss['wk-meta'])}> · {CULTIVATION_COPY.mineReason(record.reason ?? CULTIVATION_COPY.inboxNoReason)}</span>
                      </>
                    )
                    : record.body === '' && record.contexts?.[0] !== undefined
                      ? record.contexts[0].title
                      : ledgerInline(localizeJournalTitle(record.title, CULTIVATION_COPY))}
                </span>
                {record.work !== undefined && record.work !== '' && <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.mineWork(record.work)}</span>}
                {record.contexts?.[0] !== undefined && (
                  <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.mineBackground(record.contexts[0].kind === 'session' ? CULTIVATION_COPY.mineContextSession : CULTIVATION_COPY.mineContextDeliverable, record.contexts[0].title)}</span>
                )}
              </div>
            ))}
          </div>
          {/* 计数用**折叠前**的总数：capList 之后再取长度会永远等于上限（BUG-306 的同一坑）。 */}
          {capControl('mine', inbox.processedForViewer.length + inbox.mine.length,
            Math.max(0, inbox.processedForViewer.length - 5) + Math.max(0, inbox.mine.length - 5))}
        </div>
      )}
    </>
  )
}

export function CultivationAdopted({ board, records, recordsProblem = null, roleLabel = defaultRoleLabel, readOnlyRole = false }: {
  readonly board: CultivationBoardState
  readonly records: readonly CultivationRecord[] | null
  readonly recordsProblem?: CultivationReadProblem | null | undefined
  readonly roleLabel?: (role: string) => string
  readonly readOnlyRole?: boolean | undefined
}) {
  const lang = useCultivationLanguage()
  const CULTIVATION_COPY = cultivationCopyFor(lang)
  const {
    inbox,
    actions,
    pendingIds,
    revokingSlug,
    revokingRecordId,
    capList,
    capControl,
    stampOf,
    now,
    run,
    outcomeOf,
    setRevokingSlug,
    setRevokingRecordId,
  } = board
  const [verifyingId, setVerifyingId] = useState<string | null>(null)
  const [verificationOutcome, setVerificationOutcome] = useState<'pass' | 'fail'>('pass')
  const [verificationEvidence, setVerificationEvidence] = useState('')
  const [verificationProblem, setVerificationProblem] = useState<'required' | null>(null)
  const [expandedEvidence, setExpandedEvidence] = useState<Readonly<Record<string, boolean>>>({})
  const markdownLabels: MarkdownLabels = {
    code: { copyLabel: CULTIVATION_COPY.markdownCopy, copiedLabel: CULTIVATION_COPY.markdownCopied },
    footnotes: CULTIVATION_COPY.markdownFootnotes,
  }
  const activeAdopted = inbox.adoptedForViewer.filter(r => r.revokedAt === undefined)
  const revokedAdopted = inbox.adoptedForViewer.filter(r => r.revokedAt !== undefined)
  const clearRevoke = (): void => {
    setRevokingSlug(null)
    setRevokingRecordId(null)
  }
  const startVerification = (recordId: string, outcome: 'pass' | 'fail'): void => {
    clearRevoke()
    setVerifyingId(recordId)
    setVerificationOutcome(outcome)
    setVerificationEvidence('')
    setVerificationProblem(null)
  }
  const confirmVerification = (recordId: string): void => {
    const evidence = verificationEvidence.trim()
    if (evidence === '') {
      setVerificationProblem('required')
      return
    }
    void run(recordId, verifyLine(recordId, verificationOutcome, evidence, board.actionRole, lang), () => {
      setVerifyingId(null)
      setVerificationEvidence('')
      setVerificationProblem(null)
    })
  }
  const revokingRecord = revokingRecordId !== null
    ? (inbox.adoptedForViewer.find(r => r.id === revokingRecordId) ?? null)
    : (revokingSlug === null
      ? null
      : (inbox.adoptedForViewer.find(r => r.revokedAt === undefined && (r.methodSlug ?? r.id) === revokingSlug) ?? null))
  const revokeOutcome = revokingRecord === null ? undefined : outcomeOf(revokingRecord.id)
  const renderAdoptedRow = (record: CultivationRecord) => {
    const slug = record.methodSlug ?? record.id
    const outcome = outcomeOf(record.id)
    const revoked = record.revokedAt !== undefined
    return (
      <div key={record.id} role="listitem" className={cx(primitivesCss['wk-row'], s['wk-cultivation-row'])} aria-label={CULTIVATION_COPY.adoptedRowAria(slug)}>
        <span className={cx(primitivesCss['wk-row-name'], s['wk-cultivation-row-name'])}>
          {record.expectation}
          {revoked ? <Tag tone="warning">{CULTIVATION_COPY.adoptedRevoked}</Tag> : <Tag tone="info">{CULTIVATION_COPY.adoptedBadge}</Tag>}
          {!revoked && (() => {
            const v = verificationTag(record, CULTIVATION_COPY)
            return <Tag tone={v.tone}>{v.text}</Tag>
          })()}
        </span>
        <span className={cx(primitivesCss['wk-meta'])}>
          {slug}
          {revoked ? CULTIVATION_COPY.adoptedRevokedSuffix : CULTIVATION_COPY.adoptedActiveSuffix}
        </span>
        <span className={cx(primitivesCss['wk-meta'])}>
          {CULTIVATION_COPY.adoptedProvenance(record.proposerKind === 'agent' ? CULTIVATION_COPY.adoptedProposerAgent(roleLabel(record.proposerRole)) : CULTIVATION_COPY.adoptedProposerHuman(roleLabel(record.proposerRole)), roleLabel(record.targetRole))}
        </span>
        {record.work !== undefined && record.work !== '' && <span className={cx(primitivesCss['wk-row-task'], s['wk-cultivation-row-task'])}>{CULTIVATION_COPY.adoptedWork(record.work)}</span>}
        {(() => {
          const basisContext = record.contexts?.[0]
          if (basisContext !== undefined) {
            return <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.adoptedBasisContext(basisContext.title)}</span>
          }
          return isInSessionSource(record.source)
            ? <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.adoptedSourceSession}</span>
            : record.source !== ''
              ? (record.source.includes('/') || record.source.includes('\\')
                ? (() => {
                  const { path, note } = splitSourcePathAndNote(record.source)
                  return (
                    <span className={cx(primitivesCss['wk-meta'], s['wk-cultivation-source'])}>
                      <span>{CULTIVATION_COPY.adoptedSourcePrefix}</span>
                      <PathLabel path={path} />
                      {note !== null && <span className={cx(s['wk-cultivation-source-note'])}>{note}</span>}
                    </span>
                  )
                })()
                : <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.adoptedSourceRecorded(record.source)}</span>)
              : <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.adoptedSourceMissing}</span>
        })()}
        {stampOf(record.id) !== null && <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.adoptedRaisedAt(String(stampOf(record.id)))}</span>}
        {record.decidedAt !== undefined && <span className={cx(primitivesCss['wk-meta'])} title={record.decidedAt}>{CULTIVATION_COPY.adoptedDecidedAt(decidedTime(record.decidedAt, Date.now(), lang))}</span>}
        {record.contextProblem != null && <span className={cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>{CULTIVATION_COPY.contextCorrupt}</span>}
        {record.body !== '' && (() => {
          const expanded = expandedEvidence[record.id] === true
          const bodyText = expanded || record.body.length <= 360 ? record.body : `${record.body.slice(0, 360)}…`
          return (
            <div className={cx(s['wk-cultivation-body'])}>
              <MarkdownText text={bodyText} variant="compact" labels={markdownLabels} />
              {record.body.length > 360 && <Button size="sm" onClick={() => { setExpandedEvidence(previous => ({ ...previous, [record.id]: !expanded })) }}>{expanded ? CULTIVATION_COPY.adoptedCollapseEvidence : CULTIVATION_COPY.adoptedExpandEvidence}</Button>}
            </div>
          )
        })()}
        {record.bodyTruncated === true && <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.adoptedEvidenceTruncated}</span>}
        {record.verificationHistoryProblem !== null && record.verificationHistoryProblem !== undefined && <span className={cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>{CULTIVATION_COPY.verificationHistoryCorrupt}</span>}
        {record.verification !== undefined && (record.verificationHistory?.length ?? 0) === 0 && record.verificationHistoryProblem == null && <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.adoptedHistoryNotRecorded}</span>}
        {(record.verificationHistory?.length ?? 0) > 0 && (() => {
          const history = record.verificationHistory ?? []
          const expanded = expandedEvidence[`history:${record.id}`] === true
          const visible = expanded ? history : history.slice(-MAX_VISIBLE_VERIFICATIONS)
          return (
            <div className={cx(s['wk-cultivation-verification-history'])} aria-label={CULTIVATION_COPY.adoptedHistoryAria}>
              <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.adoptedHistoryCount(history.length)}</span>
              {visible.map((entry, index) => (
                <div key={`${entry.at}:${index}`} className={cx(s['wk-cultivation-observation'])}>
                  <div className={cx(s['wk-cultivation-observation-head'])}>
                    <Tag tone={entry.outcome === 'pass' ? 'success' : 'warning'}>{entry.outcome === 'pass' ? CULTIVATION_COPY.adoptedPass : CULTIVATION_COPY.adoptedFail}</Tag>
                    <span className={cx(primitivesCss['wk-meta'])} title={entry.at}>{verificationTime(entry, now, lang)}</span>
                  </div>
                  <div className={cx(s['wk-cultivation-observation-evidence'])}>{entry.evidence}</div>
                </div>
              ))}
              {!expanded && history.length > MAX_VISIBLE_VERIFICATIONS && (
                <div className={cx(s['wk-cultivation-actions'])}>
                  <Button size="sm" onClick={() => { setExpandedEvidence(previous => ({ ...previous, [`history:${record.id}`]: true })) }}>{CULTIVATION_COPY.adoptedShowAll(history.length)}</Button>
                </div>
              )}
              {expanded && history.length > MAX_VISIBLE_VERIFICATIONS && (
                <div className={cx(s['wk-cultivation-actions'])}>
                  <Button size="sm" onClick={() => { setExpandedEvidence(previous => ({ ...previous, [`history:${record.id}`]: false })) }}>{CULTIVATION_COPY.adoptedShowRecent(MAX_VISIBLE_VERIFICATIONS)}</Button>
                </div>
              )}
            </div>
          )
        })()}
        {!revoked && actions !== undefined && (
          <div className={cx(s['wk-cultivation-actions'])}>
            {verifyingId === record.id
              ? (
                <div className={cx('wk-cultivation-verification-form')}>
                  <label className={cx(s['wk-cultivation-field'])}>
                    <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.verificationEvidenceLabel}</span>
                    <textarea
                      className={cx(s['wk-cultivation-body-input'])}
                      rows={3}
                      maxLength={VERIFICATION_EVIDENCE_LIMIT}
                      disabled={pendingIds.has(record.id)}
                      value={verificationEvidence}
                      placeholder={CULTIVATION_COPY.verificationEvidencePlaceholder}
                      onChange={(event) => { setVerificationEvidence(event.target.value); setVerificationProblem(null) }}
                      onKeyDown={(event) => {
                        if (event.key === 'Escape' && !pendingIds.has(record.id)) {
                          event.preventDefault()
                          setVerifyingId(null)
                          setVerificationEvidence('')
                          setVerificationProblem(null)
                        }
                      }}
                    />
                  </label>
                  <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.verificationEvidenceHint}</span>
                  {verificationProblem !== null && (
                    <span className={cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>{CULTIVATION_COPY.verificationEvidenceRequired}</span>
                  )}
                  <div className={cx(s['wk-cultivation-actions'])}>
                    <Button variant="primary" disabled={pendingIds.has(record.id)} onClick={() => { confirmVerification(record.id) }}>
                      {verificationOutcome === 'pass' ? CULTIVATION_COPY.verifyPassConfirm : CULTIVATION_COPY.verifyFailConfirm}
                    </Button>
                    <Button disabled={pendingIds.has(record.id)} onClick={() => { setVerifyingId(null); setVerificationEvidence(''); setVerificationProblem(null) }}>{CULTIVATION_COPY.cancel}</Button>
                  </div>
                </div>
              )
              : (
                <>
                  <Button variant="primary" disabled={pendingIds.has(record.id)} onClick={() => { startVerification(record.id, 'pass') }}>{CULTIVATION_COPY.verifyPass}</Button>
                  <Button disabled={pendingIds.has(record.id)} onClick={() => { startVerification(record.id, 'fail') }}>{CULTIVATION_COPY.verifyFail}</Button>
                </>
              )}
            <Button
              disabled={pendingIds.has(record.id)}
              aria-pressed={record.publicTitle === true}
              data-cultivation-share={record.id}
              title={CULTIVATION_COPY.shareTitleHint}
              onClick={() => { void run(record.id, shareLine(record.id, record.publicTitle !== true, lang, board.actionRole)) }}
            >
              {record.publicTitle === true ? CULTIVATION_COPY.shareTitleOn : CULTIVATION_COPY.shareTitleOff}
            </Button>
            <Button
              disabled={pendingIds.has(record.id)}
              onClick={() => {
                setVerifyingId(null)
                setVerificationEvidence('')
                setVerificationProblem(null)
                setRevokingRecordId(record.id)
                setRevokingSlug(slug)
              }}
            >
              {CULTIVATION_COPY.revoke}
            </Button>
          </div>
        )}
        {outcome !== undefined && (
          <div className={outcome.ok ? cx(primitivesCss['wk-meta'], s['wk-cultivation-outcome']) : cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>
            {outcome.text}
          </div>
        )}
      </div>
    )
  }
  return (
    <div className={cx(primitivesCss['wk-activity-block'])} aria-label={CULTIVATION_COPY.adoptedAria}>
      <strong>{CULTIVATION_COPY.adoptedTitle}</strong>
      {records === null
        ? (recordsProblem === null
          ? <div className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.adoptedLoading}</div>
          : (
            <div className={cx(primitivesCss['wk-meta'])} role="status">
              {CULTIVATION_COPY.adoptedUnread(recordsProblem.path, formatCultivationReadReason(recordsProblem.reason, lang))}
            </div>
          ))
        : inbox.adoptedForViewer.length === 0
          ? <div className={cx(primitivesCss['wk-meta'])}>{readOnlyRole ? CULTIVATION_COPY.adoptedEmptyReadOnly : CULTIVATION_COPY.adoptedEmpty}</div>
          : (
            <>
              {activeAdopted.length === 0 ? (
                <div className={cx(primitivesCss['wk-meta'])}>{readOnlyRole ? CULTIVATION_COPY.adoptedEmptyReadOnly : CULTIVATION_COPY.adoptedEmpty}</div>
              ) : (
                <div role="list" aria-label={CULTIVATION_COPY.adoptedAria} className={cx(primitivesCss['wk-list'], s['wk-cultivation-list'])}>
                  {capList('adopted', activeAdopted).map(renderAdoptedRow)}
                </div>
              )}
              {capControl('adopted', activeAdopted.length)}
              {revokedAdopted.length > 0 && (
                <details className={cx(primitivesCss['wk-diag-details'])} data-cultivation-revoked-group="">
                  <summary>{CULTIVATION_COPY.adoptedRevokedGroup(revokedAdopted.length)}</summary>
                  <div role="list" aria-label={CULTIVATION_COPY.adoptedRevokedGroup(revokedAdopted.length)} className={cx(primitivesCss['wk-list'], s['wk-cultivation-list'])}>
                    {revokedAdopted.map(renderAdoptedRow)}
                  </div>
                </details>
              )}
            </>
          )}
      {revokingRecord !== null && revokingSlug !== null && (
        <Modal
          open
          onClose={() => { if (!pendingIds.has(revokingRecord.id)) clearRevoke() }}
          title={CULTIVATION_COPY.revokeModalTitle}
          closeLabel={CULTIVATION_COPY.cancel}
          footer={(
            <>
              <Button
                variant="outline"
                disabled={pendingIds.has(revokingRecord.id)}
                onClick={clearRevoke}
              >
                {CULTIVATION_COPY.cancel}
              </Button>
              <Button
                variant="primary"
                disabled={pendingIds.has(revokingRecord.id)}
                onClick={() => {
                  void run(revokingRecord.id, revokeLine(revokingSlug, board.actionRole, lang), clearRevoke)
                }}
              >
                {pendingIds.has(revokingRecord.id) ? CULTIVATION_COPY.running : CULTIVATION_COPY.revokeConfirm}
              </Button>
            </>
          )}
        >
          <div className={cx(primitivesCss['wk-meta'], s['wk-cultivation-consequence'])}>{CULTIVATION_COPY.revokeConsequence}</div>
          <div className={cx(primitivesCss['wk-meta'])}>{revokingSlug}</div>
          {revokeOutcome !== undefined && !revokeOutcome.ok && (
            <div role="alert" className={cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>{revokeOutcome.text}</div>
          )}
        </Modal>
      )}
    </div>
  )
}

export function CultivationJournal({ rows, roleLabel, viewerRole = null, defaultCollapsed = false }: {
  readonly rows: readonly CultivationRow[] | null
  readonly roleLabel?: ((role: string) => string) | undefined
  readonly viewerRole?: string | null | undefined
  readonly defaultCollapsed?: boolean | undefined
}) {
  const lang = useCultivationLanguage()
  const CULTIVATION_COPY = cultivationCopyFor(lang)
  const [expanded, setExpanded] = useState(false)
  const [showAllRoles, setShowAllRoles] = useState(false)
  const visibleRows = (() => {
    if (rows === null || showAllRoles || viewerRole === null || !rows.some(row => row.role === viewerRole)) {
      return rows
    }
    return rows.filter(row => row.role === viewerRole || row.reach === 'unreachable')
  })()
  const hasHiddenRoles = rows !== null && visibleRows !== null && rows.length > visibleRows.length
  const hasUnreachable = rows?.some(row => row.reach === 'unreachable') === true
  const pendingTotal = (visibleRows ?? rows)?.reduce((sum, row) => sum + row.count, 0) ?? 0
  const collapsible = defaultCollapsed && !hasUnreachable
  const open = !collapsible || expanded
  return (
    <div className={cx(primitivesCss['wk-activity-block'])} aria-label={CULTIVATION_COPY.journalAria}>
      <div className={cx(s['wk-cultivation-journal-head'])}>
        <strong>{CULTIVATION_COPY.journalTitle}</strong>
        {collapsible ? (
          <span className={cx(s['wk-cultivation-journal-controls'])}>
            {rows === null
              ? <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.journalLoading}</span>
              : pendingTotal > 0
                ? <Tag tone="outline">{CULTIVATION_COPY.journalPending(pendingTotal)}</Tag>
                : <Tag tone="outline">{CULTIVATION_COPY.journalNone}</Tag>}
            <Button
              size="sm"
              variant="ghost"
              data-journal-toggle=""
              aria-expanded={open}
              onClick={() => { setExpanded(prev => !prev) }}
            >
              {open ? CULTIVATION_COPY.contextCollapse : CULTIVATION_COPY.contextExpand}
            </Button>
          </span>
        ) : null}
      </div>
      {open ? (
        <>
          {visibleRows === null
            ? <div className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.journalLoading}</div>
            : (
              <div role="list" aria-label={CULTIVATION_COPY.journalListAria} className={cx(primitivesCss['wk-list'], s['wk-cultivation-list'])}>
                {visibleRows.map((row) => {
                  const displayRole = roleLabel === undefined ? row.label : roleLabel(row.role)
                  return (
                    <div key={row.role} role="listitem" className={cx(primitivesCss['wk-row'], s['wk-cultivation-row'])} aria-label={CULTIVATION_COPY.journalRowAria(displayRole, row.count)}>
                      <span className={cx(primitivesCss['wk-row-name'], s['wk-cultivation-row-name'])}>
                        {displayRole}
                        {row.reach === 'unreachable'
                          ? <Tag tone="warning">{CULTIVATION_COPY.journalUnreachable}</Tag>
                          : row.count > 0
                            ? <Tag tone="outline">{CULTIVATION_COPY.journalPending(row.count)}</Tag>
                            : <Tag tone="outline">{CULTIVATION_COPY.journalNone}</Tag>}
                      </span>
                      <span className={cx(primitivesCss['wk-row-task'], s['wk-cultivation-row-task'])}>
                        {row.reach === 'unreachable'
                          ? '—'
                          : row.entries.length === 0
                            ? '—'
                            : row.entries
                              .map(entry => localizeJournalTitle(entry.title, CULTIVATION_COPY))
                              .join(cultivationClauseSeparator(lang))}
                        {row.reach === 'ok' && row.count > row.entries.length ? CULTIVATION_COPY.journalMore(row.count) : ''}
                      </span>
                    </div>
                  )
                })}
              </div>
            )}
          {hasHiddenRoles && (
            <div className={cx(s['wk-cultivation-actions'])}>
              <Button size="sm" variant="ghost" data-journal-show-all-roles="" onClick={() => { setShowAllRoles(true) }}>
                {CULTIVATION_COPY.journalShowAllRoles(rows.length)}
              </Button>
            </div>
          )}
          {showAllRoles && viewerRole !== null && rows !== null && rows.length > 1 && (
            <div className={cx(s['wk-cultivation-actions'])}>
              <Button size="sm" variant="ghost" onClick={() => { setShowAllRoles(false) }}>
                {CULTIVATION_COPY.listShowLess}
              </Button>
            </div>
          )}
          <div className={cx(primitivesCss['wk-meta'])}>
            {CULTIVATION_COPY.journalNote}
          </div>
        </>
      ) : null}
    </div>
  )
}

export function CultivationFeedback({
  feedback,
  reachable,
}: { readonly feedback: readonly FeedbackItem[] | null; readonly reachable: boolean }) {
  const CULTIVATION_COPY = cultivationCopyFor(useCultivationLanguage())
  return (
    <div className={cx(primitivesCss['wk-activity-block'])} aria-label={CULTIVATION_COPY.feedbackAria}>
      <strong>{CULTIVATION_COPY.feedbackTitle}</strong>
      {!reachable
        ? <div className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.feedbackUnreachable}</div>
        : feedback === null
          ? <div className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.feedbackLoading}</div>
          : feedback.length === 0
            ? <div className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.feedbackEmpty}</div>
            : (
              <div role="list" aria-label={CULTIVATION_COPY.feedbackListAria} className={cx(primitivesCss['wk-list'], s['wk-cultivation-list'])}>
                {feedback.map(item => (
                  <div key={item.messageId} role="listitem" className={cx(primitivesCss['wk-row'], s['wk-cultivation-row'])} aria-label={item.rating === 'positive' ? CULTIVATION_COPY.feedbackPositive : CULTIVATION_COPY.feedbackNegative}>
                    <span className={cx(primitivesCss['wk-row-name'], s['wk-cultivation-row-name'])}>
                      {item.rating === 'positive' ? CULTIVATION_COPY.feedbackPositive : CULTIVATION_COPY.feedbackNegative}
                      {item.note !== undefined && item.note !== '' ? `${CULTIVATION_COPY.colonJoin}${item.note}` : ''}
                    </span>
                  </div>
                ))}
              </div>
            )}
    </div>
  )
}
