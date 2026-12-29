/**
 * `request_signoff` 双签体验升级（Wave S1 + V6.5 Slice 3 闸门 B）：
 * 1) 对话流内 `tool.call.toolview`（key: `request_signoff`）：结构化展示签字红线、红线对照、高管立场与决策结局（L0）；
 * 2) 输入区 `conversation.composer` chain（priority: 0，鸭子类型精确识别）：仅接管 `request_signoff`
 *    审批条，严守 `ctx.approval.request()` 硬审计对（`approval/asked` + `approval/decided`）与 fail-closed；
 *    支持右上角最小化折叠、红线标尺对照、并列高管立场卡片，以及「退回并说明条件」（先完成 `answer('rejected')`
 *    审计闭环再恢复并聚焦主输入框预填退回缘由）；非双签审批（如 `bash`）返回 `null` 100% 透传上游 `ui-approval`。
 */
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { z } from 'zod'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-approval/client'
import { parseStanceKind } from '../../lib/accounting/board-decision.ts'
import { parseSignoffReason, type SignoffExecutiveStance, type SignoffMetricComparison } from '../../lib/accounting/signoff.ts'
import { normalizeSeatRoleId } from '../../lib/presence/session-events.ts'
import { isRoleId, type RoleId } from '../../lib/shared/role-copy.ts'
import { cardStateOf, parseArgsObject, resultTextOf, textOf, type CardState } from '../../lib/presence/tool-card.ts'
import type { COMPANY_NS, CompanyKey, CompanyT } from '../locales.ts'
import { roleText } from '../roles.ts'
import { ROLE_MARK } from '../contract/RoleBadge.tsx'
import { cx } from '../contract/cx.ts'
import { isImeComposing } from '../contract/ime.ts'
import s from './signoff-card.module.css'
import uxSharedCss from './ux-shared.module.css'

export const SIGNOFF_TOOL_KEY = 'request_signoff' as const

export type SignoffDisplayReason = string | { readonly en: string; readonly zh?: string }

export interface SignoffPendingInteraction {
  readonly kind: 'approval'
  readonly key?: string
  readonly toolName: 'request_signoff'
  readonly reason?: string
  readonly displayReason?: SignoffDisplayReason
  readonly answerable?: boolean
  readonly answer: (outcome: 'allowed-once' | 'rejected') => Promise<void>
}

/** 纯鸭子类型判别：不引入 `ui-approval` 私有类实例检查，只接管 `request_signoff`。 */
export function isSignoffPendingInteraction(pending: unknown): pending is SignoffPendingInteraction {
  if (pending === null || typeof pending !== 'object') return false
  const record = pending as Record<string, unknown>
  return record.kind === 'approval'
    && record.toolName === SIGNOFF_TOOL_KEY
    && typeof record.answer === 'function'
}

interface SignoffDecisionInfo {
  readonly decision: string
  readonly note: string
}

const signoffDecisionSchema = z.object({
  decision: z.string(),
  note: z.string().optional(),
})

function parseDecisionResult(raw: string | null): SignoffDecisionInfo | null {
  if (raw === null || raw.trim() === '') return null
  try {
    const parsed: unknown = JSON.parse(raw)
    const validated = signoffDecisionSchema.safeParse(parsed)
    if (validated.success) {
      return {
        decision: validated.data.decision,
        note: validated.data.note ?? '',
      }
    }
  } catch {
    return { decision: '', note: raw }
  }
  return { decision: '', note: raw }
}

const DECISION_TAG: Record<string, { readonly key: CompanyKey; readonly tone: 'success' | 'danger' | 'warning' | 'neutral' }> = {
  'allowed-once': { key: 'signoff.decision.allowed', tone: 'success' },
  rejected: { key: 'signoff.decision.rejected', tone: 'danger' },
  cancelled: { key: 'signoff.decision.cancelled', tone: 'warning' },
  unavailable: { key: 'signoff.decision.unavailable', tone: 'neutral' },
}

const STATE_FALLBACK_TAG: Record<CardState, { readonly key: CompanyKey; readonly tone: 'warning' | 'danger' | 'neutral' }> = {
  running: { key: 'signoff.pendingTag', tone: 'warning' },
  ok: { key: 'signoff.state.settled', tone: 'neutral' },
  error: { key: 'signoff.state.error', tone: 'danger' },
  stopped: { key: 'signoff.state.stopped', tone: 'warning' },
}

function stanceDisplayVerdict(rawVerdict: string, t: CompanyT): string {
  const lower = rawVerdict.trim().toLowerCase()
  if (lower === 'support' || lower === 'approve' || lower === 'go') return t('boardDecision.stance.support')
  if (lower === 'oppose' || lower === 'reject' || lower === 'no-go') return t('boardDecision.stance.oppose')
  if (lower === 'caution' || lower === 'conditional' || lower === 'warn') return t('boardDecision.stance.caution')
  if (lower === 'neutral') return t('boardDecision.stance.neutral')
  return rawVerdict
}

function resolveStanceRoleId(raw: string): RoleId | null {
  const normalized = normalizeSeatRoleId(raw) ?? raw.trim().toLowerCase().replace(/_/g, '-')
  return isRoleId(normalized) ? normalized : null
}

function stanceToneFor(verdict: string): 'success' | 'danger' | 'warning' | 'neutral' {
  const kind = parseStanceKind(verdict)
  if (kind === 'oppose') return 'danger'
  if (kind === 'support') return 'success'
  if (kind === 'caution') return 'warning'
  return 'neutral'
}

type ParsedToolArgs = ReturnType<typeof parseArgsObject>

function parseMetricArg(args: ParsedToolArgs): SignoffMetricComparison | null {
  const raw = args?.metric
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null
  const candidate = raw as { readonly label?: unknown; readonly actual?: unknown; readonly threshold?: unknown }
  const label = typeof candidate.label === 'string' ? candidate.label.trim() : ''
  const actual = typeof candidate.actual === 'string' ? candidate.actual.trim() : ''
  const threshold = typeof candidate.threshold === 'string' ? candidate.threshold.trim() : ''
  return label !== '' && actual !== '' && threshold !== '' ? { label, actual, threshold } : null
}

function parseStancesArg(args: ParsedToolArgs): readonly SignoffExecutiveStance[] {
  const raw = args?.stances
  if (!Array.isArray(raw)) return []
  const items: SignoffExecutiveStance[] = []
  for (const entry of raw) {
    if (items.length >= 6) break
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) continue
    const candidate = entry as { readonly role?: unknown; readonly verdict?: unknown; readonly summary?: unknown }
    const role = typeof candidate.role === 'string' ? candidate.role.trim() : ''
    const verdict = typeof candidate.verdict === 'string' ? candidate.verdict.trim() : ''
    const summary = typeof candidate.summary === 'string' ? candidate.summary.trim() : ''
    if (role !== '' && verdict !== '' && summary !== '') items.push({ role, verdict, summary })
  }
  return items
}

/** 对话流内的 `request_signoff` 工具调用卡（L0）。 */
export function SignoffToolView({ block, t }: ToolCallViewProps & { readonly t: CompanyT }): ReactNode {
  const settled = 'kind' in block
  const call = settled ? block.call : block
  const argsRaw = (call !== null && 'argsRaw' in call ? call.argsRaw : undefined) ?? ''
  const args = parseArgsObject(argsRaw)
  const line = textOf(args, 'line')
  const summary = textOf(args, 'summary')
  const detail = textOf(args, 'detail')
  const metric = parseMetricArg(args)
  const stances = parseStancesArg(args)
  const state = cardStateOf(block)
  const parsedResult = parseDecisionResult(resultTextOf(block))
  const decisionMeta = parsedResult !== null && Object.hasOwn(DECISION_TAG, parsedResult.decision)
    ? DECISION_TAG[parsedResult.decision]
    : undefined
  const fallbackTag = STATE_FALLBACK_TAG[state]

  return (
    <div className={cx(uxSharedCss['wk-signoff-tool'])} data-company-signoff-tool="" data-state={state}>
      <div className={cx(uxSharedCss['wk-signoff-head'])}>
        <span className={cx(uxSharedCss['wk-signoff-title'])}>{t('signoff.title')}</span>
        {decisionMeta !== undefined ? (
          <Tag tone={decisionMeta.tone}>{t(decisionMeta.key)}</Tag>
        ) : (
          <Tag tone={fallbackTag.tone}>{t(fallbackTag.key)}</Tag>
        )}
      </div>
      {line !== '' ? (
        <div className={cx(uxSharedCss['wk-signoff-row'])}>
          <span className={cx(s['wk-signoff-label'])}>{t('signoff.lineLabel')}</span>
          <span className={cx(uxSharedCss['wk-signoff-value'])}>{line}</span>
        </div>
      ) : null}
      {summary !== '' ? (
        <div className={cx(uxSharedCss['wk-signoff-row'])}>
          <span className={cx(s['wk-signoff-label'])}>{t('signoff.summaryLabel')}</span>
          <span className={cx(uxSharedCss['wk-signoff-value'])}>{summary}</span>
        </div>
      ) : null}
      {metric !== null ? (
        <div className={cx(uxSharedCss['wk-signoff-ruler'])} data-signoff-metric="">
          <span className={cx(uxSharedCss['wk-signoff-ruler-label'])}>{metric.label}</span>
          <span className={cx(uxSharedCss['wk-signoff-ruler-actual'])}>{metric.actual}</span>
          <Tag tone="warning">{t('signoff.metricThreshold', { threshold: metric.threshold })}</Tag>
        </div>
      ) : null}
      {stances.length > 0 ? (
        <div className={cx(uxSharedCss['wk-decision-stances'])} data-signoff-stances="">
          {stances.map((item, idx) => {
            const roleId = resolveStanceRoleId(item.role)
            return (
              <div key={`${item.role}:${String(idx)}`} className={cx(uxSharedCss['wk-decision-stance-card'])}>
                <div className={cx(uxSharedCss['wk-decision-stance-head'])}>
                  <span className={cx(uxSharedCss['wk-decision-stance-role'])}>
                    <span className={cx(uxSharedCss['wk-role-chip-mini'])} data-role={roleId ?? 'neutral'} aria-hidden="true">
                      {roleId !== null ? ROLE_MARK[roleId] : item.role.slice(0, 2).toUpperCase()}
                    </span>
                    <span>{roleId !== null ? roleText(roleId, 'label', t) : item.role}</span>
                  </span>
                  <Tag tone={stanceToneFor(item.verdict)}>{stanceDisplayVerdict(item.verdict, t)}</Tag>
                </div>
                <p className={cx(uxSharedCss['wk-decision-stance-summary'])}>{item.summary}</p>
              </div>
            )
          })}
        </div>
      ) : null}
      {detail !== '' ? (
        <div className={cx(uxSharedCss['wk-signoff-detail'])}>{detail}</div>
      ) : null}
      {parsedResult !== null && parsedResult.note !== '' ? (
        <div className={cx(uxSharedCss['wk-signoff-note'])}>{parsedResult.note}</div>
      ) : null}
    </div>
  )
}

export type SignoffComposerProps =
  PropsRuntime<'conversation.composer'>
  & {
    readonly matched: SignoffPendingInteraction
    readonly resolveReason?: ((text: SignoffDisplayReason) => string) | undefined
    /** 「退回并说明条件」在完成 `answer('rejected')` 审计闭环后调用，恢复并聚焦主输入框预填退回缘由。 */
    readonly prefillAfterReject?: ((text: string) => void) | undefined
  }
  & PropsLocale<typeof COMPANY_NS>

/** 按契约优先解析本地化 `displayReason`，未接 `resolveReason` 时按当前公司语言取用，最后回退 `reason`（BUG-389）。 */
export function resolveSignoffReason(
  matched: Pick<SignoffPendingInteraction, 'reason' | 'displayReason'>,
  t: CompanyT,
  resolveReason?: (text: SignoffDisplayReason) => string,
): string {
  const { displayReason, reason } = matched
  if (displayReason !== undefined) {
    if (resolveReason !== undefined) {
      const resolved = resolveReason(displayReason)
      if (resolved.trim() !== '') return resolved
    }
    // BUG-1193：空串 / 纯空白不是有效候选——否则 zh:'' 会遮住 en fallback。
    if (typeof displayReason === 'string') return displayReason.trim() !== '' ? displayReason : (reason ?? '')
    const lang = t('meta.language') === 'en' ? 'en' : 'zh'
    const candidates: readonly (string | undefined)[] = [displayReason[lang], displayReason.en, reason]
    return candidates.find((textValue): textValue is string => typeof textValue === 'string' && textValue.trim() !== '') ?? ''
  }
  return reason ?? ''
}

/** 输入区 Chain 替换卡（按 `matched.key` 隔离实例，防止连续审批间 state/ref 串台）。 */
export function SignoffComposerCard(props: SignoffComposerProps): ReactNode {
  return <SignoffComposerCardBody key={props.matched.key ?? '__none__'} {...props} />
}

function SignoffComposerCardBody({ matched, resolveReason, prefillAfterReject, t }: SignoffComposerProps): ReactNode {
  const [submitting, setSubmitting] = useState<'allowed-once' | 'rejected' | 'reject-with-note' | null>(null)
  const [minimized, setMinimized] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const waitingRef = useRef(false)
  const reqGenRef = useRef(0)
  const activeRef = useRef(true)
  const composingRef = useRef(false)
  const compositionEndedRef = useRef(false)
  const parsed = parseSignoffReason(resolveSignoffReason(matched, t, resolveReason))
  const answerable = matched.answerable !== false
  const busy = submitting !== null

  useEffect(() => {
    activeRef.current = true
    return () => { activeRef.current = false }
  }, [])

  useEffect(() => {
    reqGenRef.current += 1
    waitingRef.current = false
    setSubmitting(null)
    setMinimized(false)
    setErrorMessage(null)
  }, [matched.key])

  useEffect(() => {
    if (!answerable || minimized || typeof document === 'undefined') return
    const active = document.activeElement
    if (active === null || active === document.body) {
      cardRef.current?.focus({ preventScroll: true })
    }
  }, [answerable, matched.key, minimized])

  const submitDecision = async (outcome: 'allowed-once' | 'rejected', withConditionNote = false): Promise<void> => {
    if (waitingRef.current || busy || !answerable) return
    const gen = reqGenRef.current
    waitingRef.current = true
    setSubmitting(withConditionNote ? 'reject-with-note' : outcome)
    setErrorMessage(null)
    try {
      await matched.answer(outcome)
    } catch (error) {
      if (!activeRef.current || gen !== reqGenRef.current) return
      waitingRef.current = false
      setErrorMessage(error instanceof Error ? error.message : String(error))
      setSubmitting(null)
      return
    }
    // 审批结算后 ui-approval 会同步移除审批卡触发卸载，不可用 activeRef 拦截正常的后置预填。
    if (withConditionNote && prefillAfterReject !== undefined && gen === reqGenRef.current) {
      const lineText = parsed.line !== '' ? parsed.line : t('signoff.title')
      try {
        prefillAfterReject(t('signoff.rejectConditionPrefill', { line: lineText }))
      } catch (error: unknown) {
        // intentional-fallback: 审批已落盘结算，后置预填异常绝不重新解锁不可逆审批按钮。
        console.warn(`[company] signoff post-reject prefill failed: ${String(error)}`)
      }
    }
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (minimized || waitingRef.current || busy || !answerable || event.defaultPrevented) return
    const active = typeof document === 'undefined' ? null : document.activeElement
    if (active !== null && active !== document.body && !event.currentTarget.contains(active)) return
    const targetElement = event.target instanceof Element ? event.target : null
    const activeWithin = active instanceof Element && event.currentTarget.contains(active) ? active : null
    const matchesAny = (selector: string): boolean =>
      targetElement?.closest(selector) !== null && targetElement?.closest(selector) !== undefined
      || activeWithin?.closest(selector) !== null && activeWithin?.closest(selector) !== undefined
    if (matchesAny('input, textarea, select, [contenteditable="true"], [contenteditable=""]')) return
    if (event.key !== 'Enter' && event.key !== 'Escape') return
    if (event.key === 'Escape') {
      const openDetails = targetElement?.closest('details[open]') ?? activeWithin?.closest('details[open]') ?? null
      if (openDetails !== null) {
        event.preventDefault()
        event.stopPropagation()
        openDetails.removeAttribute('open')
        return
      }
      if (matchesAny('button, a[href], [role="button"], summary')) return
    }
    if (event.key === 'Enter' && matchesAny('button, a[href], [role="button"], summary')) return
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    event.preventDefault()
    event.stopPropagation()
    const isIme = isImeComposing(event)
    if (event.repeat || composingRef.current || compositionEndedRef.current || isIme) return
    void submitDecision(event.key === 'Enter' ? 'allowed-once' : 'rejected')
  }

  const rejectLabel = answerable ? t('signoff.reject') : t('signoff.rejectReadOnly')
  const approveLabel = answerable ? t('signoff.approve') : t('signoff.approveReadOnly')

  if (minimized) {
    return (
      <div
        ref={cardRef}
        className={cx(uxSharedCss['wk-signoff-composer'], uxSharedCss['wk-signoff-composer-minimized'])}
        role="group"
        aria-label={t('signoff.title')}
        data-company-signoff-composer=""
        data-signoff-minimized="true"
        data-approval-key={matched.key ?? ''}
      >
        <div className={cx(uxSharedCss['wk-decision-mini-main'])}>
          <Tag tone="warning">{t('signoff.pendingTag')}</Tag>
          <span className={cx(uxSharedCss['wk-signoff-title'])}>{parsed.line !== '' ? parsed.line : t('signoff.title')}</span>
          {parsed.summary !== '' ? <span className={cx(uxSharedCss['wk-decision-mini-draft'])}>{parsed.summary}</span> : null}
        </div>
        <Button
          size="sm"
          variant="outline"
          data-signoff-minimize=""
          aria-expanded={false}
          onClick={() => { setMinimized(false) }}
        >
          {t('signoff.expand')}
        </Button>
      </div>
    )
  }

  return (
    <div
      ref={cardRef}
      className={cx(uxSharedCss['wk-signoff-composer'])}
      role="group"
      aria-label={t('signoff.title')}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onKeyUpCapture={() => { compositionEndedRef.current = false }}
      onCompositionStartCapture={() => { composingRef.current = true; compositionEndedRef.current = false }}
      onCompositionEndCapture={() => { composingRef.current = false; compositionEndedRef.current = true }}
      data-company-signoff-composer=""
      data-signoff-minimized="false"
      data-approval-key={matched.key ?? ''}
      aria-busy={busy ? 'true' : 'false'}
    >
      <div className={cx(uxSharedCss['wk-signoff-head'])}>
        <div className={cx(uxSharedCss['wk-decision-head-left'])}>
          <span className={cx(uxSharedCss['wk-signoff-title'])}>{t('signoff.title')}</span>
          <Tag tone="warning">{t('signoff.pendingTag')}</Tag>
        </div>
        <Button
          size="sm"
          variant="ghost"
          data-signoff-minimize=""
          aria-expanded={true}
          onClick={() => { setMinimized(true) }}
        >
          {t('signoff.minimize')}
        </Button>
      </div>
      <div className={cx(uxSharedCss['wk-signoff-body'])}>
        {parsed.line !== '' ? (
          <div className={cx(uxSharedCss['wk-signoff-row'])}>
            <span className={cx(s['wk-signoff-label'])}>{t('signoff.lineLabel')}</span>
            <span className={cx(uxSharedCss['wk-signoff-value'])}>{parsed.line}</span>
          </div>
        ) : null}
        {parsed.summary !== '' ? (
          <div className={cx(uxSharedCss['wk-signoff-row'])}>
            <span className={cx(s['wk-signoff-label'])}>{t('signoff.summaryLabel')}</span>
            <span className={cx(uxSharedCss['wk-signoff-value'])}>{parsed.summary}</span>
          </div>
        ) : null}
        {parsed.metric !== undefined ? (
          <div className={cx(uxSharedCss['wk-signoff-ruler'])} data-signoff-metric="">
            <span className={cx(uxSharedCss['wk-signoff-ruler-label'])}>{parsed.metric.label}</span>
            <span className={cx(uxSharedCss['wk-signoff-ruler-actual'])}>{parsed.metric.actual}</span>
            <Tag tone="warning">{t('signoff.metricThreshold', { threshold: parsed.metric.threshold })}</Tag>
          </div>
        ) : null}
        {parsed.stances !== undefined && parsed.stances.length > 0 ? (
          <div className={cx(uxSharedCss['wk-decision-stances'])} data-signoff-stances="">
            {parsed.stances.map((item, idx) => {
              const roleId = resolveStanceRoleId(item.role)
              return (
                <div key={`${item.role}:${String(idx)}`} className={cx(uxSharedCss['wk-decision-stance-card'])}>
                  <div className={cx(uxSharedCss['wk-decision-stance-head'])}>
                    <span className={cx(uxSharedCss['wk-decision-stance-role'])}>
                      <span className={cx(uxSharedCss['wk-role-chip-mini'])} data-role={roleId ?? 'neutral'} aria-hidden="true">
                        {roleId !== null ? ROLE_MARK[roleId] : item.role.slice(0, 2).toUpperCase()}
                      </span>
                      <span>{roleId !== null ? roleText(roleId, 'label', t) : item.role}</span>
                    </span>
                    <Tag tone={stanceToneFor(item.verdict)}>{stanceDisplayVerdict(item.verdict, t)}</Tag>
                  </div>
                  <p className={cx(uxSharedCss['wk-decision-stance-summary'])}>{item.summary}</p>
                </div>
              )
            })}
          </div>
        ) : null}
        {parsed.detail !== '' ? (
          <details className={cx(uxSharedCss['wk-signoff-details'])} data-signoff-detail-toggle="">
            <summary className={cx(s['wk-signoff-details-toggle'])}>{t('signoff.detailToggle')}</summary>
            <div className={cx(uxSharedCss['wk-signoff-row'])}>
              <span className={cx(s['wk-signoff-label'])}>{t('signoff.detailLabel')}</span>
              <span className={cx(uxSharedCss['wk-signoff-value'])}>{parsed.detail}</span>
            </div>
          </details>
        ) : null}
        <p className={cx(uxSharedCss['wk-signoff-hint'])}>{answerable ? t('signoff.hint') : t('signoff.readonlyHint')}</p>
        {errorMessage !== null ? (
          <p className={cx(uxSharedCss['wk-signoff-error'])} role="alert">{t('signoff.errorRetry', { message: errorMessage })}</p>
        ) : null}
      </div>
      <div className={cx(uxSharedCss['wk-signoff-actions'])}>
        <Button size="sm" variant="outline" disabled={busy || !answerable} onClick={() => { void submitDecision('rejected') }}>
          {submitting === 'rejected' ? t('signoff.submitting') : rejectLabel}
        </Button>
        {answerable && prefillAfterReject !== undefined ? (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            data-signoff-reject-with-note=""
            onClick={() => { void submitDecision('rejected', true) }}
          >
            {submitting === 'reject-with-note' ? t('signoff.submitting') : t('signoff.rejectWithNote')}
          </Button>
        ) : null}
        <Button size="sm" variant="primary" disabled={busy || !answerable} onClick={() => { void submitDecision('allowed-once') }}>
          {submitting === 'allowed-once' ? t('signoff.submitting') : approveLabel}
        </Button>
      </div>
    </div>
  )
}
