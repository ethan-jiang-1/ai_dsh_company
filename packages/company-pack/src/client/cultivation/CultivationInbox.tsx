/**
 * 培养面板 · “需要我处理”块（2026-10-28 R4-E4 自 CultivationBoard 抽出）。
 * 只读 board 状态；控件/文案/错误原话与拆前逐字一致。
 */
import { joinList } from '../contract/list-separator.ts'
import { Button, MarkdownText, PathLabel, Tag, type MarkdownLabels } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { isInSessionSource, roleLabel as defaultRoleLabel, type CultivationRecord } from '../../lib/cultivation/cultivation.ts'
import {
  adoptLine,
  cultivationCopyFor,
  cultivationListSeparator,
  formatCultivationReadReason,
  resolveDraftProblem,
  useCultivationLanguage,
  type CultivationCopyTable,
} from '../contract/cultivation-actions.ts'
import { BODY_PREVIEW_LINES, type CultivationBoardState } from './use-cultivation-board.tsx'
import { cx } from '../contract/cx.ts'
import { isImeComposing } from '../contract/ime.ts'
import { localizeJournalTitle } from '../contract/cultivation-language.ts'
import { formatContextMeta } from '../contract/cultivation-context-data.ts'
import { ledgerInline } from '../contract/ledger-helpers.tsx'
import primitivesCss from '../contract/primitives.module.css'
import s from './cultivation.module.css'

function recordKindLabel(
  record: CultivationRecord,
  roleLabel: (role: string) => string,
  readOnlyRole: boolean,
  copy: CultivationCopyTable,
): string {
  if (record.kind === 'suggestion') return copy.inboxSuggestion(roleLabel(record.proposerRole))
  if (record.proposerKind === 'agent') return copy.inboxCorrectionAgent(roleLabel(record.proposerRole))
  return readOnlyRole ? copy.inboxCorrectionHumanReadOnly : copy.inboxCorrectionHuman
}

/**
 * 拆离来源路径末尾的括号注释（如 `.dsh-company/.../cmo.md (审阅稿)` 或 `（审阅稿）`），
 * 避免 `PathLabel` 在窄列把注释当文件名尾段裁掉真实文件名（BUG-591）。
 */
export function splitSourcePathAndNote(source: string): { readonly path: string; readonly note: string | null } {
  const match = /^(.*?)\s*([（(][^()（）]+[)）])$/.exec(source.trim())
  if (match === null) return { path: source, note: null }
  const cleanPath = match.slice(1, 2).join('').trim()
  if (cleanPath === '') return { path: source, note: null }
  return { path: cleanPath, note: match.slice(2, 3).join('') }
}

function recordProvenance(record: CultivationRecord, roleLabel: (role: string) => string, copy: CultivationCopyTable): string {
  const proposer = record.proposerKind === 'agent' ? copy.inboxProposerAgent(roleLabel(record.proposerRole)) : copy.inboxProposerHuman(roleLabel(record.proposerRole))
  return copy.inboxProvenance(proposer, roleLabel(record.targetRole))
}

export function CultivationInbox({ board, roleLabel = defaultRoleLabel, readOnlyRole = false }: {
  readonly board: CultivationBoardState
  readonly roleLabel?: (role: string) => string
  readonly readOnlyRole?: boolean | undefined
}) {
  const lang = useCultivationLanguage()
  const CULTIVATION_COPY = cultivationCopyFor(lang)
  const markdownLabels: MarkdownLabels = {
    code: { copyLabel: CULTIVATION_COPY.markdownCopy, copiedLabel: CULTIVATION_COPY.markdownCopied },
    footnotes: CULTIVATION_COPY.markdownFootnotes,
  }
  const {
    inbox,
    actions,
    records,
    recordsProblem,
    workspaceLabel,
    brokenRecords,
    unexpandedRecords,
    pendingIds,
    rejectingId,
    expandedContexts,
    openingContextIds,
    contextOutcomes,
    reason,
    reasonProblem,
    highlightId,
    expandedBodies,
    openContextOf,
    capList,
    capControl,
    stampOf,
    run,
    confirmReject,
    outcomeOf,
    setExpandedContexts,
    setExpandedBodies,
    setRejectingId,
    setReason,
    setReasonProblem,
    openContext,
  } = board
  // BUG-1231：open 的「我提交的」是「待对方处理」，不是「已处理」——handled 只数 processed/adopted/rejected；
  // 等待对方处理的 open mine 单列到 waiting，文案按真实状态出。
  const waitingMineCount = inbox.mine.filter(record => record.status === 'open').length
  const handledCount = new Set([
    ...inbox.mine.filter(record => record.status !== 'open'),
    ...inbox.processedForViewer,
    ...inbox.adoptedForViewer,
  ].map(item => item.id)).size
  const inboxHeading = readOnlyRole ? CULTIVATION_COPY.inboxReadOnlyTitle : CULTIVATION_COPY.inboxTitle
  const inboxListAria = readOnlyRole ? CULTIVATION_COPY.inboxReadOnlyListAria : CULTIVATION_COPY.inboxListAria
  const emptyInboxText = records === null
    ? ''
    : records.length === 0
      // 记录目录真的空：点名工作区（BUG-291）。
      ? CULTIVATION_COPY.inboxEmpty(workspaceLabel)
      : waitingMineCount > 0
        // 有「等待对方处理」的提交：不能说都「已处理」；handled 有数则两者都报。
        ? (handledCount > 0
          ? (readOnlyRole
            ? CULTIVATION_COPY.inboxReadOnlyWaitingAndHandled(waitingMineCount, handledCount)
            : CULTIVATION_COPY.inboxNoPendingWaitingAndHandled(waitingMineCount, handledCount))
          : (readOnlyRole
            ? CULTIVATION_COPY.inboxReadOnlyWaiting(waitingMineCount)
            : CULTIVATION_COPY.inboxNoPendingWaiting(waitingMineCount)))
        : handledCount === 0
          // 工作区有记录、但全属其他角色：绝不虚报为当前角色总数或给出悬空「在下面」指引（BUG-408）。
          ? (readOnlyRole
            ? CULTIVATION_COPY.inboxReadOnlyNone(records.length)
            : CULTIVATION_COPY.inboxNoPendingOtherRoles(records.length))
          // 有本角色记录、且均已处理：只计本角色下方可见的已处理条数，不否认工作区有记录（BUG-294 / BUG-408）。
          : (readOnlyRole
            ? CULTIVATION_COPY.inboxReadOnlyNoPending(handledCount)
            : CULTIVATION_COPY.inboxNoPending(handledCount))
  return (
    <div className={cx(primitivesCss['wk-activity-block'])} aria-label={inboxHeading}>
      <strong>{inboxHeading}</strong>
      {(brokenRecords ?? []).length > 0 && (
        <div className={cx(primitivesCss['wk-meta'])}>
          {CULTIVATION_COPY.inboxBroken((brokenRecords ?? []).length, joinList(brokenRecords ?? [], cultivationListSeparator(lang)))}
        </div>
      )}
      {(unexpandedRecords ?? 0) > 0 && (
        <div className={cx(primitivesCss['wk-meta'])}>
          {CULTIVATION_COPY.inboxUnexpanded(unexpandedRecords ?? 0)}
        </div>
      )}
      {records === null
        ? <div className={cx(primitivesCss['wk-meta'])}>{recordsProblem === null
          ? CULTIVATION_COPY.inboxLoading
          : CULTIVATION_COPY.inboxUnread(recordsProblem.path, formatCultivationReadReason(recordsProblem.reason, lang))}</div>
        : inbox.needsDecision.length === 0
          ? <div className={cx(primitivesCss['wk-meta'])}>{emptyInboxText}</div>
          : (
            <>
              <div role="list" aria-label={inboxListAria} className={cx(primitivesCss['wk-list'], s['wk-cultivation-list'])}>
                {capList('inbox', inbox.needsDecision).map((record) => {
                  const outcome = outcomeOf(record.id)
                  return (
                    <div key={record.id} role="listitem" className={cx(primitivesCss['wk-row'], s['wk-cultivation-row'])} aria-label={CULTIVATION_COPY.inboxRowAria(record.id)}>
                      <span className={cx(primitivesCss['wk-row-name'], s['wk-cultivation-row-name'])}>
                        {recordKindLabel(record, roleLabel, readOnlyRole, CULTIVATION_COPY)}
                        <Tag tone="info" className={cx(primitivesCss['wk-tag-wrap'])}>{record.expectation}</Tag>
                        {highlightId === record.id && <Tag tone="success">{CULTIVATION_COPY.justSaved}</Tag>}
                      </span>
                      {/* 首句只在正文**没显示**时当摘要用；正文在下面就地展开时不再重复（走查抓到的重复行）。 */}
                      {record.body === '' && (record.contexts?.length ?? 0) === 0 && (
                        <span className={cx(primitivesCss['wk-row-task'], s['wk-cultivation-row-task'])}>
                          {ledgerInline(localizeJournalTitle(record.title, CULTIVATION_COPY))}
                        </span>
                      )}
                      {record.body === '' && (record.contexts?.length ?? 0) > 0 && (
                        <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.bodyEmptyWithContext}</span>
                      )}
                      {record.work !== undefined && record.work !== '' && <span className={cx(primitivesCss['wk-row-task'], s['wk-cultivation-row-task'])}>{CULTIVATION_COPY.inboxWork(record.work)}</span>}
                      <span className={cx(primitivesCss['wk-meta'])}>{recordProvenance(record, roleLabel, CULTIVATION_COPY)}</span>
                      {(() => {
                        const stamp = stampOf(record.id)
                        const hasContext = (record.contexts?.length ?? 0) > 0
                        const isPathSource = !hasContext
                          && record.source !== ''
                          && !isInSessionSource(record.source)
                          && (record.source.includes('/') || record.source.includes('\\'))
                        if (isPathSource) {
                          const { path, note } = splitSourcePathAndNote(record.source)
                          return (
                            <span className={cx(primitivesCss['wk-meta'], s['wk-cultivation-source'])}>
                              <span>
                                {stamp === null ? '' : `${CULTIVATION_COPY.inboxStamp(stamp)} · `}
                                {CULTIVATION_COPY.inboxSourcePrefix}
                              </span>
                              <PathLabel path={path} />
                              {note !== null && <span className={cx(s['wk-cultivation-source-note'])}>{note}</span>}
                            </span>
                          )
                        }
                        const sourceText = hasContext
                          ? ''
                          : isInSessionSource(record.source)
                            ? CULTIVATION_COPY.inboxSourceSession
                            : record.source !== '' ? CULTIVATION_COPY.inboxSourceRecorded(record.source) : CULTIVATION_COPY.inboxSourceMissing
                        const metaParts = [
                          stamp === null ? '' : CULTIVATION_COPY.inboxStamp(stamp),
                          sourceText,
                        ].filter(part => part !== '')
                        if (metaParts.length === 0) return null
                        return (
                          <span className={cx(primitivesCss['wk-meta'])}>
                            {metaParts.join(' · ')}
                          </span>
                        )
                      })()}
                      {record.contextProblem != null && (
                        <div className={cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>{CULTIVATION_COPY.contextCorrupt}</div>
                      )}
                      {(() => {
                        const background = record.contexts?.[0]
                        if (background === undefined) return null
                        const open = expandedContexts[record.id] === true
                        const openLabel = background.kind === 'session'
                          ? CULTIVATION_COPY.contextOpenSession
                          : CULTIVATION_COPY.contextOpenFile
                        return (
                          <div className={cx(s['wk-cultivation-context-card'])} aria-label={CULTIVATION_COPY.inboxBackgroundAria(background.title)}>
                            <div className={cx(s['wk-cultivation-context-card-head'])}>
                              <strong>{background.title}</strong>
                              <span className={cx(primitivesCss['wk-meta'])}>
                                {formatContextMeta(
                                  background.role,
                                  background.subtitle,
                                  background.turn === undefined ? undefined : CULTIVATION_COPY.inboxTurn(background.turn),
                                  roleLabel,
                                )}
                              </span>
                            </div>
                            <div className={cx(s['wk-cultivation-context-excerpt'])} style={{ whiteSpace: 'pre-wrap' }}>
                              {open ? background.excerpt : background.excerpt.split('\n').slice(0, 2).join('\n')}
                            </div>
                            {background.truncated === true && <div className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.contextClipped}</div>}
                            <div className={cx(s['wk-cultivation-actions'])}>
                              <Button size="sm" variant="ghost" aria-expanded={open}
                                onClick={() => { setExpandedContexts(previous => ({ ...previous, [record.id]: !open })) }}>
                                {open ? CULTIVATION_COPY.contextCollapse : CULTIVATION_COPY.contextExpand}
                              </Button>
                              {openContext !== undefined && (
                                <Button size="sm" variant="ghost" disabled={openingContextIds.has(record.id)}
                                  onClick={() => { void openContextOf(record.id, background) }}>
                                  {openingContextIds.has(record.id) ? CULTIVATION_COPY.contextLoading : openLabel}
                                </Button>
                              )}
                            </div>
                            {contextOutcomes[record.id] !== undefined && contextOutcomes[record.id] !== '' && (
                              <div className={cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>{contextOutcomes[record.id]}</div>
                            )}
                          </div>
                        )
                      })()}
                      {record.bodyTruncated === true && (
                        <div className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.inboxBodyTruncated(record.id)}</div>
                      )}
                      {/* 判断要有材料（S4）：正文就地可见；但**长正文默认只展前几行**（场景轮实测 60 行撑出
                          1156px 行高，把后面 12 条待办顶到看不见的地方）⇒ 给明确的「展开全文（共 N 行）」。 */}
                      {record.body !== '' && (() => {
                        const lines = record.body.split('\n')
                        const clipped = lines.length > BODY_PREVIEW_LINES
                        const expanded = expandedBodies[record.id] === true
                        const visibleBody = expanded || !clipped ? record.body : `${lines.slice(0, BODY_PREVIEW_LINES).join('\n')}\n…`
                        return (
                          <div className={cx(s['wk-cultivation-body'])}>
                            <MarkdownText text={visibleBody} variant="compact" labels={markdownLabels} />
                            {clipped && (
                              <div className={cx(s['wk-cultivation-actions'])}>
                                <Button
                                  size="sm"
                                  onClick={() => { setExpandedBodies(previous => ({ ...previous, [record.id]: !expanded })) }}
                                >
                                  {expanded ? CULTIVATION_COPY.bodyCollapse : CULTIVATION_COPY.bodyExpand(lines.length)}
                                </Button>
                              </div>
                            )}
                          </div>
                        )
                      })()}
                      {actions === undefined
                        ? (readOnlyRole
                          ? null
                          : (
                            <span className={cx(primitivesCss['wk-row-task'], s['wk-cultivation-row-task'])}>
                              {CULTIVATION_COPY.inboxCommand(record.id)}
                            </span>
                          ))
                        : (
                          <div className={cx(s['wk-cultivation-actions'])}>
                            <Button
                              variant="primary"
                              disabled={pendingIds.has(record.id)}
                              onClick={() => { void run(record.id, adoptLine(record.id, lang, board.actionRole)) }}
                            >
                              {pendingIds.has(record.id) ? CULTIVATION_COPY.running : CULTIVATION_COPY.adopt}
                            </Button>
                            <Button
                              disabled={pendingIds.has(record.id)}
                              onClick={() => { setRejectingId(record.id); setReason(''); setReasonProblem(null) }}
                            >
                              {CULTIVATION_COPY.reject}
                            </Button>
                          </div>
                        )}
                      {rejectingId === record.id && (
                        <div className={cx(s['wk-cultivation-reject'])}>
                          <input
                            className={cx(s['wk-cultivation-reason'])}
                            value={reason}
                            disabled={pendingIds.has(record.id)}
                            placeholder={CULTIVATION_COPY.rejectPlaceholder}
                            aria-label={CULTIVATION_COPY.rejectPlaceholder}
                            onChange={(event) => { setReason(event.target.value); setReasonProblem(null) }}
                            // 键盘可用（2026-10-19 场景轮 S24 抓到：此前 Escape 不取消 = 键盘用户被困在表单里）：
                            // Escape 取消（不落盘）、Enter 确认（空理由仍走既有校验）。
                            onKeyDown={(event) => {
                              if (event.key === 'Escape') {
                                if (pendingIds.has(record.id) || isImeComposing(event)) return
                                event.preventDefault()
                                setRejectingId(null)
                                setReasonProblem(null)
                                return
                              }
                              if (event.key === 'Enter') {
                                if (isImeComposing(event)) return
                                event.preventDefault()
                                void confirmReject(record.id)
                              }
                            }}
                          />
                          <Button
                            disabled={pendingIds.has(record.id)}
                            onClick={() => { void confirmReject(record.id) }}
                          >
                            {CULTIVATION_COPY.rejectConfirm}
                          </Button>
                          <Button
                            disabled={pendingIds.has(record.id)}
                            onClick={() => { setRejectingId(null); setReasonProblem(null) }}
                          >
                            {CULTIVATION_COPY.cancel}
                          </Button>
                          {reasonProblem !== null && (
                            <div className={cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>{resolveDraftProblem(reasonProblem, lang)}</div>
                          )}
                        </div>
                      )}
                      {outcome !== undefined && (
                        <div className={outcome.ok ? cx(primitivesCss['wk-meta'], s['wk-cultivation-outcome']) : cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>
                          {outcome.text}
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              {capControl('inbox', inbox.needsDecision.length)}
            </>
          )}
    </div>

  )
}
