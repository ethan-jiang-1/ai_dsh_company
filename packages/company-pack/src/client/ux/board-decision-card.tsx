/**
 * V6.5 Slice 3 闸门 A · 董事会分歧拍板决策桌（`conversation.composer` chain，`priority: -1`）。
 *
 * 100% 复用 DSH 原生 `ctx.userQuestions`（`PendingQuestion` 协议，零假 RPC）：
 * - 严格鸭子类型 `matchBoardDecisionPending`：仅接管 `kind === 'question'` 且带显式
 *   `board-decision` 元数据块的公司分歧问询；普通 `ask_user_question` 与 `plan-review`
 *   返回 `null` 100% 透传上游 `QuestionComposer`；
 * - 原位替换输入框（不叠罗汉），支持：① 右上角最小化折叠（保留未提交选型与附条件批示草稿，自由回看上方对话）；
 *   ② 核心指标/红线对照条（`tabular-nums`）；③ 2–3 列高管并列分歧立场（保留反对意见不抹平）；
 *   ④ 可执行备选方案 + 原生 `custom` 附条件批示 + 原生 `takeTime`（「再想想」）。
 */
import { useEffect, useMemo, useRef, useState, type FocusEvent, type ReactNode } from 'react'
import { z } from 'zod'
import { Button, Tag } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import {
  parseBoardDecisionMeta,
  type BoardDecisionMeta,
  type BoardDecisionMetricTone,
  type BoardDecisionStanceKind,
} from '../../lib/accounting/board-decision.ts'
import type { COMPANY_NS, CompanyKey, CompanyT } from '../locales.ts'
import { roleText } from '../roles.ts'
import { errorMessage as formatErrorMessage, isAbortError } from '../../lib/shared/error-message.ts'
import { isRecord, isUnknownArray } from '../../lib/shared/guards.ts'
import { ROLE_MARK } from '../contract/RoleBadge.tsx'
import { isImeComposing } from '../contract/ime.ts'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'
import s from './board-decision-card.module.css'
import uxSharedCss from './ux-shared.module.css'

export const BOARD_DECISION_COMPOSER_ID = 'company-board-decision' as const

/** 对齐上游 `@deepseek-ai/dsh-user-questions/types` 的结构化选项类型（零包耦合）。 */
export interface BoardDecisionOptionItem {
  readonly label: string
  readonly description?: string
}

/** 对齐上游 `AskUserQuestionItem` 的最小结构面。 */
export interface BoardDecisionQuestionItem {
  readonly id: string
  readonly question: string
  readonly detail?: string
  readonly header?: string
  readonly options?: readonly BoardDecisionOptionItem[]
  readonly multiSelect?: boolean
  readonly intent?: { readonly kind: string }
}

/** 对齐上游 `AskUserQuestionAnswerItem` 的回答结构。 */
export interface BoardDecisionAnswerItem {
  readonly id: string
  readonly selected: string[]
  readonly custom?: string
}

/** 对齐上游 `AskUserQuestionAnswer` 的批量提交结构。 */
export interface BoardDecisionAnswer {
  readonly answers: BoardDecisionAnswerItem[]
}

export interface BoardDecisionCountdown {
  readonly remainingMs?: number
  readonly totalMs?: number
}

export interface BoardDecisionPendingSnapshot {
  readonly state?: string
  readonly channel?: 'waterfall' | 'rpc' | 'none'
  readonly closed?: boolean
  readonly waitState?: string
  readonly countdown?: BoardDecisionCountdown | undefined
}

export interface BoardDecisionPendingInteraction {
  readonly kind: 'question'
  readonly key: string
  readonly questions: readonly BoardDecisionQuestionItem[]
  readonly review?: readonly BoardDecisionAnswerItem[] | undefined
  readonly answer: (answer: BoardDecisionAnswer) => Promise<void>
  readonly takeTime?: (() => void) | undefined
  readonly engage?: (() => void) | undefined
  readonly holdFocus?: (() => void) | undefined
  readonly releaseFocus?: (() => void) | undefined
  readonly dismiss?: (() => Promise<void>) | undefined
  readonly dismissal?: 'hide' | 'cancel' | undefined
  readonly snapshot?: (() => BoardDecisionPendingSnapshot) | undefined
  readonly subscribe?: ((listener: () => void) => () => void) | undefined
  readonly answerable?: boolean | undefined
}

interface PendingQuestionCandidate {
  readonly kind?: unknown
  readonly key?: unknown
  readonly questions?: unknown
  readonly review?: unknown
  readonly answer?: unknown
  readonly takeTime?: unknown
  readonly engage?: unknown
  readonly dismiss?: unknown
  readonly dismissal?: unknown
  readonly snapshot?: unknown
  readonly answerable?: unknown
}

/**
 * 严格鸭子类型判别：仅接管带显式 `board-decision` 结构元数据的公司董事会问询。
 * 校验 `questions` 中全部条目合法，普通 `ask_user_question`、审批卡与 `plan-review` 永远返回 `null`，100% 透传上游。
 */
export function matchBoardDecisionPending(pending: unknown): BoardDecisionPendingInteraction | null {
  if (typeof pending !== 'object' || pending === null) return null
  const candidate = pending as PendingQuestionCandidate
  if (candidate.kind !== 'question') return null
  if (typeof candidate.key !== 'string' || candidate.key.trim() === '') return null
  if (typeof candidate.answer !== 'function') return null
  if (!Array.isArray(candidate.questions) || candidate.questions.length === 0) return null
  let hasBoardMeta = false
  for (const item of candidate.questions) {
    if (item === null || typeof item !== 'object') return null
    const q = item as BoardDecisionQuestionItem
    if (typeof q.id !== 'string' || typeof q.question !== 'string') return null
    // 任一条目是 plan-review 时整批透传上游 PlanReviewComposer，避免混批误劫持。
    if (q.intent?.kind === 'plan-review') return null
    if (parseBoardDecisionMeta(q) !== null) hasBoardMeta = true
  }
  if (!hasBoardMeta) return null
  return candidate as BoardDecisionPendingInteraction
}

export type BoardDecisionComposerProps =
  PropsRuntime<'conversation.composer'>
  & { readonly matched: BoardDecisionPendingInteraction }
  & PropsLocale<typeof COMPANY_NS>

interface QuestionDraft {
  readonly selected: readonly string[]
  readonly custom: string
  /** BUG-1202：明确跳过本题（提交 selected: [] 且无 custom，对齐 ask_user_question 的 skipped 语义）。 */
  readonly skipped: boolean
}

/** 对齐上游 QuestionComposer 的推荐后缀识别（`（推荐）` / `(Recommended)`，忽略大小写）。 */
function parseRecommendedLabel(label: string): { readonly label: string; readonly recommended: boolean } {
  const suffix = /\s*(?:\((?:recommended|推荐)\)|（(?:recommended|推荐)）)\s*$/i
  return suffix.test(label)
    ? { label: label.replace(suffix, ''), recommended: true }
    : { label, recommended: false }
}

/** 上游语义：多选时全部推荐项预选；单选只认第一项的推荐标记。 */
function recommendedOptions(question: BoardDecisionQuestionItem): readonly string[] {
  const labels = (question.options ?? []).map(option => option.label)
  const candidates = question.multiSelect === true ? labels : labels.slice(0, 1)
  return candidates.filter(label => parseRecommendedLabel(label).recommended)
}

/** 提交值 = 剥掉推荐后缀的 label；若剥后与另一个选项的原文冲突，保留原文（上游 submittedLabel 同款）。 */
function submittedLabel(question: BoardDecisionQuestionItem, label: string): string {
  const stripped = parseRecommendedLabel(label).label
  return (question.options ?? []).some(option => option.label === stripped) ? label : stripped
}

/** 回看值（已剥后缀）→ 原始 option label（上游 recordedOptionLabel 同款）。 */
function recordedOptionLabel(question: BoardDecisionQuestionItem, value: string): string {
  const options = question.options ?? []
  const option = options.find(item => item.label === value)
    ?? options.find(item => parseRecommendedLabel(item.label).label === value)
  return option?.label ?? value
}

const STANCE_TONE: Record<BoardDecisionStanceKind, 'success' | 'danger' | 'warning' | 'neutral'> = {
  support: 'success',
  oppose: 'danger',
  caution: 'warning',
  neutral: 'neutral',
}

const STANCE_FALLBACK_KEY: Record<BoardDecisionStanceKind, CompanyKey> = {
  support: 'boardDecision.stance.support',
  oppose: 'boardDecision.stance.oppose',
  caution: 'boardDecision.stance.caution',
  neutral: 'boardDecision.stance.neutral',
}

function metricToneToTag(tone: BoardDecisionMetricTone | undefined): 'success' | 'warning' | 'danger' | 'neutral' {
  if (tone === 'ok') return 'success'
  if (tone === 'warn') return 'warning'
  if (tone === 'danger') return 'danger'
  return 'neutral'
}

function buildInitialDrafts(
  questions: readonly BoardDecisionQuestionItem[],
  review: readonly BoardDecisionAnswerItem[] | undefined,
): readonly QuestionDraft[] {
  const byId = new Map((review ?? []).map(item => [item.id, item]))
  const settled = review !== undefined
  return questions.map((q) => {
    const recorded = byId.get(q.id)
    const custom = recorded?.custom ?? ''
    // BUG-1201：活体卡按上游契约预选推荐项；回看时把剥过后缀的 recorded 值映射回原 option label。
    const selected = recorded !== undefined
      ? recorded.selected.map(value => recordedOptionLabel(q, value))
      : (settled ? [] : [...recommendedOptions(q)])
    return {
      selected,
      custom,
      // BUG-1202：录得的空选且无 custom = 当时被跳过的题。
      skipped: recorded !== undefined && recorded.selected.length === 0 && custom.trim() === '',
    }
  })
}

function stanceDisplayLabel(
  stance: BoardDecisionStanceKind,
  rawLabel: string | undefined,
  t: CompanyT,
): string {
  if (typeof rawLabel !== 'string' || rawLabel.trim() === '') return t(STANCE_FALLBACK_KEY[stance])
  const lower = rawLabel.trim().toLowerCase()
  if (lower === 'support' || lower === 'approve' || lower === 'go') return t('boardDecision.stance.support')
  if (lower === 'oppose' || lower === 'reject' || lower === 'no-go') return t('boardDecision.stance.oppose')
  if (lower === 'caution' || lower === 'conditional' || lower === 'warn') return t('boardDecision.stance.caution')
  if (lower === 'neutral') return t('boardDecision.stance.neutral')
  return rawLabel
}

const BOARD_DECISION_DRAFT_STORAGE_KEY = 'dsh.company.board-decision.drafts.v1'
const BOARD_DECISION_DRAFT_MAX_KEYS = 32

interface PersistedBoardDraft {
  readonly index: number
  readonly drafts: readonly QuestionDraft[]
}

const persistedBoardDraftSchema = z.object({
  index: z.number().int().nonnegative(),
  drafts: z.array(z.object({
    selected: z.array(z.string()),
    custom: z.string(),
    skipped: z.boolean(),
  })),
})
const persistedBoardDraftMapSchema = z.record(z.string(), z.unknown())

function readAllPersistedBoardDrafts(): Record<string, PersistedBoardDraft> {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(BOARD_DECISION_DRAFT_STORAGE_KEY)
    if (raw === null || raw === '') return {}
    const parsed: unknown = JSON.parse(raw)
    const mapRes = persistedBoardDraftMapSchema.safeParse(parsed)
    if (!mapRes.success) return {}
    const out: Record<string, PersistedBoardDraft> = {}
    for (const [key, entry] of Object.entries(mapRes.data)) {
      const item = persistedBoardDraftSchema.safeParse(entry)
      if (item.success) out[key] = item.data
    }
    return out
  } catch (error: unknown) {
    // intentional-fallback: localStorage 不可用或损坏时安全回退空草稿表，不阻断决策卡渲染。
    if (!(error instanceof SyntaxError) && !isAbortError(error)) {
      console.warn(`[company] board draft read failed: ${formatErrorMessage(error)}`)
    }
    return {}
  }
}

function writeAllPersistedBoardDrafts(store: Record<string, PersistedBoardDraft>): void {
  if (typeof window === 'undefined') return
  try {
    const keys = Object.keys(store)
    if (keys.length === 0) {
      window.localStorage.removeItem(BOARD_DECISION_DRAFT_STORAGE_KEY)
      return
    }
    const trimmed = keys.length > BOARD_DECISION_DRAFT_MAX_KEYS
      ? Object.fromEntries(keys.slice(keys.length - BOARD_DECISION_DRAFT_MAX_KEYS).map(k => [k, store[k]]))
      : store
    window.localStorage.setItem(BOARD_DECISION_DRAFT_STORAGE_KEY, JSON.stringify(trimmed))
  } catch (error: unknown) {
    // intentional-fallback: 隐私模式或存储配额满时降级为内存态，不阻断用户提交决策。
    if (!isAbortError(error)) {
      console.warn(`[company] board draft persist failed: ${formatErrorMessage(error)}`)
    }
  }
}

function readPersistedBoardDraft(key: string, questionCount: number): PersistedBoardDraft | null {
  if (key === '') return null
  const entry = readAllPersistedBoardDrafts()[key] as { readonly index?: unknown; readonly drafts?: unknown } | undefined
  if (entry === undefined) return null
  if (!isUnknownArray(entry.drafts) || entry.drafts.length !== questionCount) return null
  const drafts: QuestionDraft[] = []
  for (const item of entry.drafts) {
    if (!isRecord(item)) return null
    const selected = isUnknownArray(item.selected)
      ? item.selected.filter((v): v is string => typeof v === 'string')
      : []
    const custom = typeof item.custom === 'string' ? item.custom : ''
    drafts.push({ selected, custom, skipped: item.skipped === true })
  }
  const index = typeof entry.index === 'number' && Number.isInteger(entry.index)
    ? Math.max(0, Math.min(questionCount - 1, entry.index))
    : 0
  return { index, drafts }
}

function savePersistedBoardDraft(key: string, index: number, drafts: readonly QuestionDraft[]): void {
  if (key === '') return
  const hasContent = drafts.some(d => d.selected.length > 0 || d.custom.trim() !== '' || d.skipped)
  const store = readAllPersistedBoardDrafts()
  if (!hasContent && !Object.hasOwn(store, key)) return
  Reflect.deleteProperty(store, key)
  if (hasContent) {
    store[key] = { index, drafts }
  }
  writeAllPersistedBoardDrafts(store)
}

function clearPersistedBoardDraft(key: string): void {
  if (key === '') return
  const store = readAllPersistedBoardDrafts()
  if (!Object.hasOwn(store, key)) return
  Reflect.deleteProperty(store, key)
  writeAllPersistedBoardDrafts(store)
}

/** 按 `matched.key` 与读写态隔离实例，防止连续决策间串台或同一 key 切入只读回看时复用旧草稿。 */
export function BoardDecisionCard(props: BoardDecisionComposerProps): ReactNode {
  const modeKey = props.matched.review !== undefined ? 'review' : 'live'
  return <BoardDecisionCardBody key={`${props.matched.key}:${modeKey}`} {...props} />
}

type BoardSubmissionState =
  | { readonly kind: 'idle'; readonly showUnansweredHint: boolean }
  | { readonly kind: 'submitting' }
  | { readonly kind: 'error'; readonly message: string }

function BoardDecisionCardBody({ matched, t }: BoardDecisionComposerProps): ReactNode {
  const questions = matched.questions
  const isReadOnly = matched.review !== undefined
  const initialPersisted = useMemo(
    () => (isReadOnly ? null : readPersistedBoardDraft(matched.key, questions.length)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- keyed remount isolates per matched.key/mode
    [],
  )
  const [index, setIndex] = useState(() => initialPersisted?.index ?? 0)
  const [minimized, setMinimized] = useState(false)
  const [holdingLocal, setHoldingLocal] = useState(false)
  const [submission, setSubmission] = useState<BoardSubmissionState>({ kind: 'idle', showUnansweredHint: false })
  const submitting = submission.kind === 'submitting'
  const errorMessage = submission.kind === 'error' ? submission.message : null
  const showUnansweredHint = submission.kind === 'idle' && submission.showUnansweredHint
  const [drafts, setDrafts] = useState<readonly QuestionDraft[]>(
    () => initialPersisted?.drafts ?? buildInitialDrafts(questions, matched.review),
  )
  const [, bumpSnap] = useState(0)
  const cardRef = useRef<HTMLDivElement | null>(null)
  const waitingRef = useRef(false)
  const sentViaRef = useRef<'waterfall' | null>(null)
  const activeRef = useRef(true)

  useEffect(() => {
    activeRef.current = true
    return () => { activeRef.current = false }
  }, [])

  // BUG-604：活体决策卡选型与附条件批示跨切会话/HQ/刷新持久化（对齐 DSH 0.2.2 QuestionComposer），只读回看态永不写盘。
  useEffect(() => {
    if (isReadOnly) return
    savePersistedBoardDraft(matched.key, index, drafts)
  }, [isReadOnly, matched.key, index, drafts])

  // 订阅真 DSH PendingQuestion 状态变更：timed 模式下 attachWaterfall 挂载倒计时后实时刷新「再想想」与通道状态。
  useEffect(() => {
    if (matched.subscribe === undefined) return
    return matched.subscribe(() => { bumpSnap(v => v + 1) })
  }, [matched])

  // 仅当卡片真持焦（onFocusCapture）才暂停倒计时；切出卡片、失窗、切隐标签、收起或卸载时立即 releaseFocus（对齐上游 QuestionComposer，BUG-625）。
  useEffect(() => {
    if (isReadOnly) return
    const release = (): void => { matched.releaseFocus?.() }
    const refocus = (): void => {
      if (minimized) return
      if (cardRef.current?.contains(document.activeElement) === true) matched.holdFocus?.()
    }
    const visibilityChanged = (): void => {
      if (document.hidden) release()
      else refocus()
    }
    if (minimized) release()
    window.addEventListener('blur', release)
    window.addEventListener('focus', refocus)
    document.addEventListener('visibilitychange', visibilityChanged)
    return () => {
      release()
      window.removeEventListener('blur', release)
      window.removeEventListener('focus', refocus)
      document.removeEventListener('visibilitychange', visibilityChanged)
    }
  }, [isReadOnly, matched, minimized])

  const handleFocusCapture = (event: FocusEvent<HTMLDivElement>): void => {
    if (isReadOnly || minimized) return
    if (!event.currentTarget.contains(event.relatedTarget)) matched.holdFocus?.()
  }

  const handleBlurCapture = (event: FocusEvent<HTMLDivElement>): void => {
    if (isReadOnly) return
    if (!event.currentTarget.contains(event.relatedTarget)) matched.releaseFocus?.()
  }

  const safeIndex = Math.min(index, Math.max(0, questions.length - 1))
  const currentQuestion = questions[safeIndex]
  const currentDraft = drafts[safeIndex] ?? { selected: [], custom: '', skipped: false }
  const meta: BoardDecisionMeta | null = useMemo(
    () => (currentQuestion === undefined ? null : parseBoardDecisionMeta(currentQuestion)),
    [currentQuestion],
  )
  const titleText = meta?.topic ?? currentQuestion?.header ?? t('boardDecision.title')
  const promptText = meta?.cleanQuestion !== undefined
    ? meta.cleanQuestion
    : (currentQuestion?.question ?? '')
  const liveSnap = matched.snapshot?.()
  const countdownActive = liveSnap === undefined
    ? true
    : (liveSnap.countdown !== undefined && (liveSnap.waitState === 'counting' || liveSnap.waitState === 'focused'))
  const countdownSec = typeof liveSnap?.countdown?.remainingMs === 'number' && liveSnap.countdown.remainingMs > 0
    ? Math.ceil(liveSnap.countdown.remainingMs / 1000)
    : undefined
  const holding = liveSnap?.waitState === 'waiting' || (liveSnap === undefined && holdingLocal)
  const canTakeTime = !isReadOnly && !holding && matched.takeTime !== undefined && countdownActive
  // 真实 DSH PendingQuestion 无 answerable 属性：须以 snapshot().channel !== 'none' 且 !snapshot().closed 为准。
  const channelAccepts = liveSnap === undefined
    ? true
    : (liveSnap.channel !== 'none' && liveSnap.closed !== true)
  const canSubmit = matched.answerable !== false && channelAccepts

  // 若 waterfall 提交期间超时转为 continued（rpc），立即解除锁定并提示重发，对齐上游 QuestionComposer。
  useEffect(() => {
    if (sentViaRef.current === 'waterfall' && liveSnap?.state === 'continued') {
      sentViaRef.current = null
      waitingRef.current = false
      setSubmission({ kind: 'error', message: t('boardDecision.timeoutResubmit') })
    }
  }, [liveSnap?.state, t])

  // 当远端问题已被结算/中止（closed === true）时及时清理持久化草稿，不留陈旧项。
  useEffect(() => {
    if (!isReadOnly && liveSnap?.closed === true) {
      clearPersistedBoardDraft(matched.key)
    }
  }, [isReadOnly, liveSnap?.closed, matched.key])

  if (currentQuestion === undefined) return null

  const updateCurrentDraft = (updater: (prev: QuestionDraft) => QuestionDraft): void => {
    if (isReadOnly || submitting || !canSubmit) return
    matched.engage?.()
    setDrafts(prev => prev.map((item, idx) => (idx === safeIndex ? updater(item) : item)))
    // BUG-1238：任何答案编辑都清掉过时的提交失败文案与「请先答完」提示（vendor updateDraft 同款）。
    setSubmission(prev => (prev.kind === 'idle' && !prev.showUnansweredHint ? prev : { kind: 'idle', showUnansweredHint: false }))
  }

  const toggleOption = (label: string): void => {
    const multi = currentQuestion.multiSelect === true
    updateCurrentDraft((prev) => {
      if (!multi) {
        return { ...prev, selected: prev.selected[0] === label ? [] : [label], skipped: false }
      }
      const exists = prev.selected.includes(label)
      return {
        ...prev,
        selected: exists ? prev.selected.filter(item => item !== label) : [...prev.selected, label],
        skipped: false,
      }
    })
  }

  const handleTakeTime = (): void => {
    const takeTime = matched.takeTime
    if (!canTakeTime || submitting || takeTime === undefined) return
    takeTime()
    setHoldingLocal(true)
  }

  const handleDismiss = async (): Promise<void> => {
    if (matched.dismiss === undefined) return
    if (!isReadOnly && (waitingRef.current || submitting)) return
    if (isReadOnly || matched.dismissal === 'hide') {
      try {
        await matched.dismiss()
      } catch (error: unknown) {
        // intentional-fallback: 只读回看或 hide 态撤离面板不写后端，失败不阻塞。
        if (!isAbortError(error)) {
          console.warn(`[company] board decision hide dismiss failed: ${formatErrorMessage(error)}`)
        }
      }
      return
    }
    if (!canSubmit) return
    waitingRef.current = true
    setSubmission({ kind: 'submitting' })
    const channel = matched.snapshot?.().channel
    sentViaRef.current = channel === 'waterfall' ? 'waterfall' : null
    try {
      await matched.dismiss()
      // BUG-990：waterfall dismiss 仅暂离面板，保留草稿以便恢复；仅非 waterfall 才清草稿并复位提交锁。
      if (channel !== 'waterfall') {
        clearPersistedBoardDraft(matched.key)
        if (activeRef.current) {
          sentViaRef.current = null
          waitingRef.current = false
          setSubmission({ kind: 'idle', showUnansweredHint: false })
        }
      }
    } catch (error) {
      if (!activeRef.current) return
      sentViaRef.current = null
      waitingRef.current = false
      setSubmission({ kind: 'error', message: error instanceof Error ? error.message : String(error) })
    }
  }

  // BUG-1202：skipped 也算「已完成」——否则多题批只答一题永远灰着提交。
  const answeredCount = drafts.filter(d => d.skipped || d.selected.length > 0 || d.custom.trim() !== '').length
  const allAnswered = answeredCount === drafts.length

  const handleSubmit = async (): Promise<void> => {
    if (waitingRef.current || submitting || isReadOnly || !canSubmit) return
    if (!allAnswered) {
      setSubmission({ kind: 'idle', showUnansweredHint: true })
      return
    }
    waitingRef.current = true
    setSubmission({ kind: 'submitting' })
    const answers: BoardDecisionAnswerItem[] = questions.map((q, idx) => {
      const draft = drafts[idx] ?? { selected: [], custom: '', skipped: false }
      // BUG-1202：跳过 = 空 selected + 无 custom（vendor skippedAnswerGuidance 同款）。
      if (draft.skipped) return { id: q.id, selected: [] }
      const custom = draft.custom.trim()
      return {
        id: q.id,
        // BUG-1201：提交值剥掉推荐后缀，不把「（推荐）」带进模型看到的答案。
        selected: draft.selected.map(label => submittedLabel(q, label)),
        ...(custom === '' ? {} : { custom }),
      }
    })
    const channel = matched.snapshot?.().channel
    sentViaRef.current = channel === 'waterfall' ? 'waterfall' : null
    try {
      await matched.answer({ answers })
      // BUG-625：waterfall 提交后仅 sent，须等待 liveSnap.closed === true（L351）再清草稿，否则超时转 continued 会丢失选型与附条件批示。
      if (channel !== 'waterfall') {
        clearPersistedBoardDraft(matched.key)
      }
      if (!activeRef.current) return
      // 对齐上游 QuestionComposer：非 waterfall 通道（rpc/none/undefined）提交后立即解锁，避免永久卡在提交中；
      // timed 超时续行（channel === 'rpc'）不会自动退场，还须显式 dismiss 交还输入框。
      if (channel !== 'waterfall') {
        sentViaRef.current = null
        waitingRef.current = false
        setSubmission({ kind: 'idle', showUnansweredHint: false })
        if (channel === 'rpc' && matched.dismiss !== undefined) {
          void Promise.resolve(matched.dismiss()).catch((error: unknown) => {
            // intentional-fallback: rpc 回答已提交，退场失败不再反复重发。
            if (!isAbortError(error)) {
              console.warn(`[company] board decision dismiss failed: ${formatErrorMessage(error)}`)
            }
          })
        }
      }
    } catch (error) {
      if (!activeRef.current) return
      sentViaRef.current = null
      waitingRef.current = false
      setSubmission({ kind: 'error', message: error instanceof Error ? error.message : String(error) })
    }
  }

  const handleSkip = (): void => {
    if (isReadOnly || submitting || !canSubmit) return
    matched.engage?.()
    setDrafts(prev => prev.map((item, idx) => (idx === safeIndex ? { selected: [], custom: '', skipped: true } : item)))
    setSubmission({ kind: 'idle', showUnansweredHint: false })
    if (safeIndex < questions.length - 1) setIndex(safeIndex + 1)
  }

  const selectedSummary = currentDraft.skipped ? t('boardDecision.skipped') : (currentDraft.selected.join(', ') || currentDraft.custom.trim())
  const dismissLabel = isReadOnly || matched.dismissal === 'hide' ? t('boardDecision.close') : t('boardDecision.dismiss')

  const dismissButton = matched.dismiss === undefined ? null : (
    <Button
      size="sm"
      variant="ghost"
      disabled={!isReadOnly && (submitting || (matched.dismissal !== 'hide' && !canSubmit))}
      data-board-decision-dismiss=""
      onClick={() => { void handleDismiss() }}
    >
      {dismissLabel}
    </Button>
  )

  if (minimized) {
    return (
      <div
        className={cx(uxSharedCss['wk-decision-desk'], uxSharedCss['wk-decision-desk-minimized'])}
        role="group"
        aria-label={titleText}
        data-company-board-decision=""
        data-board-decision-minimized="true"
        data-question-key={matched.key}
      >
        <div className={cx(uxSharedCss['wk-decision-mini-main'])}>
          <Tag tone={isReadOnly ? 'neutral' : 'warning'}>
            {isReadOnly ? t('boardDecision.reviewTag') : t('boardDecision.pendingTag')}
          </Tag>
          <span className={cx(s['wk-decision-mini-title'])}>{titleText}</span>
          {selectedSummary !== '' ? (
            <span className={cx(uxSharedCss['wk-decision-mini-draft'])} data-board-decision-mini-draft="">
              {selectedSummary}
            </span>
          ) : null}
        </div>
        <div className={cx(s['wk-decision-head-actions'])}>
          <Button
            size="sm"
            variant="outline"
            data-board-decision-minimize=""
            aria-expanded={false}
            onClick={() => { setMinimized(false) }}
          >
            {t('boardDecision.expand')}
          </Button>
          {dismissButton}
        </div>
      </div>
    )
  }

  const options = currentQuestion.options ?? []

  return (
    <div
      ref={cardRef}
      className={cx(uxSharedCss['wk-decision-desk'])}
      role="group"
      aria-label={titleText}
      aria-busy={submitting ? 'true' : 'false'}
      data-company-board-decision=""
      data-board-decision-minimized="false"
      data-question-key={matched.key}
      onFocusCapture={handleFocusCapture}
      onBlurCapture={handleBlurCapture}
    >
      <div className={cx(s['wk-decision-head'])}>
        <div className={cx(uxSharedCss['wk-decision-head-left'])}>
          <span className={cx(s['wk-decision-title'])}>{titleText}</span>
          <Tag tone={isReadOnly ? 'neutral' : 'warning'}>
            {isReadOnly ? t('boardDecision.reviewTag') : t('boardDecision.pendingTag')}
          </Tag>
          {liveSnap?.state === 'continued' ? (
            <Tag tone="info">{t('boardDecision.continuedTag')}</Tag>
          ) : holding ? (
            <Tag tone="info">{t('boardDecision.holdingTag')}</Tag>
          ) : liveSnap?.waitState === 'focused' ? (
            <Tag tone="neutral">{t('boardDecision.pausedTag')}</Tag>
          ) : countdownActive && countdownSec !== undefined ? (
            <span className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])} data-board-decision-countdown="">{`${String(countdownSec)}s`}</span>
          ) : null}
        </div>
        <div className={cx(s['wk-decision-head-actions'])}>
          {canTakeTime ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={submitting || holding}
              data-board-decision-take-time=""
              onClick={handleTakeTime}
            >
              {t('boardDecision.takeTime')}
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            data-board-decision-minimize=""
            aria-expanded={true}
            onClick={() => { setMinimized(true) }}
          >
            {t('boardDecision.minimize')}
          </Button>
          {dismissButton}
        </div>
      </div>

      <div className={cx(s['wk-decision-body'])}>
        {promptText !== '' ? <div className={cx(s['wk-decision-question'])}>{promptText}</div> : null}

        {meta !== null && meta.metrics.length > 0 ? (
          <div className={cx(uxSharedCss['wk-decision-metrics'])} data-board-decision-metrics="">
            {meta.metrics.map((metric, idx) => (
              <div key={`${metric.label}:${String(idx)}`} className={cx(s['wk-decision-metric-chip'])}>
                <span className={cx(uxSharedCss['wk-decision-metric-label'])}>{metric.label}</span>
                <span className={cx(uxSharedCss['wk-decision-metric-actual'])}>{metric.actual}</span>
                {metric.threshold !== undefined ? (
                  <Tag tone={metricToneToTag(metric.tone)}>
                    {t('boardDecision.thresholdCompare', { threshold: metric.threshold })}
                  </Tag>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}

        {meta !== null && meta.stances.length > 0 ? (
          <div className={cx(uxSharedCss['wk-decision-stances'])} data-board-decision-stances="">
            {meta.stances.map((item, idx) => {
              const roleDisplay = item.roleId !== undefined ? roleText(item.roleId, 'label', t) : item.role
              const roleMark = item.roleId !== undefined ? ROLE_MARK[item.roleId] : item.role.slice(0, 2).toUpperCase()
              return (
                <div key={`${item.role}:${String(idx)}`} className={cx(uxSharedCss['wk-decision-stance-card'])} data-stance={item.stance}>
                  <div className={cx(uxSharedCss['wk-decision-stance-head'])}>
                    <span className={cx(uxSharedCss['wk-decision-stance-role'])}>
                      <span className={cx(uxSharedCss['wk-role-chip-mini'])} data-role={item.roleId ?? 'neutral'} aria-hidden="true">
                        {roleMark}
                      </span>
                      <span>{roleDisplay}</span>
                    </span>
                    <Tag tone={STANCE_TONE[item.stance]}>
                      {stanceDisplayLabel(item.stance, item.label, t)}
                    </Tag>
                  </div>
                  <p className={cx(uxSharedCss['wk-decision-stance-summary'])}>{item.summary}</p>
                </div>
              )
            })}
          </div>
        ) : null}

        {meta?.notes !== undefined && meta.notes !== '' ? (
          <p className={cx(s['wk-decision-notes'])}>{meta.notes}</p>
        ) : null}

        {options.length > 0 ? (
          <div className={cx(s['wk-decision-options'])} data-board-decision-options="">
            {options.map((opt, idx) => {
              const selected = currentDraft.selected.includes(opt.label)
              return (
                <button
                  key={`${opt.label}-${String(idx)}`}
                  type="button"
                  className={cx(s['wk-decision-option-btn'])}
                  data-selected={selected ? 'true' : 'false'}
                  aria-pressed={selected}
                  disabled={isReadOnly || submitting || !canSubmit}
                  onClick={() => { toggleOption(opt.label) }}
                >
                  <span className={cx(s['wk-decision-option-label'])}>{opt.label}</span>
                  {opt.description !== undefined && opt.description.trim() !== '' ? (
                    <span className={cx(s['wk-decision-option-desc'])}>{opt.description}</span>
                  ) : null}
                </button>
              )
            })}
          </div>
        ) : null}

        {isReadOnly && currentDraft.skipped ? (
          <p className={cx(s['wk-decision-hint'])} data-board-decision-skipped="">{t('boardDecision.skipped')}</p>
        ) : null}

        <div className={cx(s['wk-decision-custom-wrap'])}>
          <label className={cx(s['wk-decision-custom-label'])} htmlFor={`wk-bd-custom-${matched.key}`}>
            {t('boardDecision.customLabel')}
          </label>
          <textarea
            id={`wk-bd-custom-${matched.key}`}
            className={cx(uxSharedCss['wk-decision-custom-input'])}
            rows={2}
            disabled={isReadOnly || submitting || !canSubmit}
            placeholder={t('boardDecision.customPlaceholder')}
            data-board-decision-custom=""
            value={currentDraft.custom}
            onChange={(event) => {
              const nextValue = event.currentTarget.value
              updateCurrentDraft(prev => ({ ...prev, custom: nextValue, skipped: false }))
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !isImeComposing(event)) {
                event.preventDefault()
                void handleSubmit()
              }
            }}
          />
        </div>

        {errorMessage !== null ? (
          <p className={cx(uxSharedCss['wk-signoff-error'])} role="alert">
            {t('boardDecision.errorRetry', { message: errorMessage })}
          </p>
        ) : null}
      </div>

      <div className={cx(s['wk-decision-footer'])}>
        {questions.length > 1 ? (
          <div className={cx(s['wk-decision-stepper'])}>
            <Button
              size="sm"
              variant="ghost"
              disabled={safeIndex <= 0}
              onClick={() => { setIndex(prev => Math.max(0, prev - 1)) }}
            >
              {t('boardDecision.prevQuestion')}
            </Button>
            <span className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])}>{`${String(safeIndex + 1)} / ${String(questions.length)}`}</span>
            <span className={cx(primitivesCss['wk-meta'], uxSharedCss['wk-tabular'])} data-board-decision-progress="">
              {t('boardDecision.batchProgress', { answered: answeredCount, total: questions.length })}
            </span>
            <Button
              size="sm"
              variant="ghost"
              disabled={safeIndex >= questions.length - 1}
              onClick={() => { setIndex(prev => Math.min(questions.length - 1, prev + 1)) }}
            >
              {t('boardDecision.nextQuestion')}
            </Button>
            {(!isReadOnly && !allAnswered) || showUnansweredHint ? (
              <span className={cx(s['wk-decision-hint'])} data-board-decision-unanswered-hint="">{t('boardDecision.unansweredHint')}</span>
            ) : null}
          </div>
        ) : (
          <span className={cx(s['wk-decision-hint'])}>
            {isReadOnly ? t('boardDecision.readonlyHint') : t('boardDecision.hint')}
          </span>
        )}
        {!isReadOnly ? (
          <>
            <Button
              size="sm"
              variant="ghost"
              disabled={submitting || !canSubmit}
              aria-pressed={currentDraft.skipped}
              data-board-decision-skip=""
              onClick={handleSkip}
            >
              {t('boardDecision.skip')}
            </Button>
            <Button
              size="sm"
              variant="primary"
              disabled={submitting || !allAnswered || !canSubmit}
              data-board-decision-submit=""
              onClick={() => { void handleSubmit() }}
            >
              {submitting ? t('signoff.submitting') : t('boardDecision.submit')}
            </Button>
          </>
        ) : null}
      </div>
    </div>
  )
}
