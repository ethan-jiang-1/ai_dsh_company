/**
 * 创作面（培养 GUI 卡 S5，判据 ①/G1；2026-10-23 背景卡 D1=A / D2=A 扩可选背景；
 * 2026-10-30 工作优先切片：去掉纠正/建议二选一，单表单以「这次什么工作」为第一字段，
 * 目标角色显式可改，提交前有实时预览——原型 A「案例工坊」的第一步落在现有命令面上）。
 *
 * 为什么不挤进记录行：创作属于**另一个时刻**（复盘后沉淀），混进待办行会让人分不清"我在下判"还是"我在提一条"；
 * 入口固定在面板顶部，点开即表单。纠正/建议不再是两个入口：由目标角色是否等于当前角色推导
 * `correct`/`suggest`——人先说工作，类型是推导结果不是选择题。
 *
 * 分工：命令线构造与校验在 `cultivation-actions.ts`；背景 token 编码在 `lib/cultivation-context.ts`；
 * 候选/预览在 `cultivation-context-data.ts`；本组件只显示状态与提交。
 * 背景是**可选**的：没有 `sources` 注入时整段不渲染，旧表单行为不变。
 *
 * keyless 判据 = `tests/client/cultivation/cultivation-board-actions.spec.ts` +
 * `tests/client/cultivation/cultivation-compose-context.spec.ts`。
 */
import { Button, Input, PathLabel, Pill } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useCallback, useEffect, useId, useRef, useState } from 'react'
import { asOptional } from '../../lib/shared/guards.ts'
import { CULTIVATION_ROLES, extractSubmittedRecordId, roleLabel as defaultRoleLabel } from '../../lib/cultivation/cultivation.ts'
import { clipExcerpt, encodeContextToken, secretLikeFindings, type CultivationContextRef } from '../../lib/cultivation/cultivation-context.ts'
import {
  correctLine,
  cultivationCopyFor,
  renderThrown,
  resolveDraftProblem,
  suggestLine,
  useCultivationLanguage,
  type ActionOutcome,
  type CultivationActions,
  type DraftProblem,
} from '../contract/cultivation-actions.ts'
import type { ComposeIntentStore, ComposeIntentTarget } from '../contract/compose-intent-store.ts'
import { extractDeliverableRelativePath, extractDeliverableTarget } from '../contract/deliverables-focus-store.ts'
import roleBadgeCss from '../contract/RoleBadge.module.css'
import { formatContextMeta } from '../contract/cultivation-context-data.ts'
import { CultivationContextPicker, type ContextPickerPick } from './CultivationContextPicker.tsx'
import type { ContextDeliverableRow, ContextSessionRow, CultivationContextSources } from '../contract/cultivation-context-data.ts'
import { cx } from '../contract/cx.ts'
import primitivesCss from '../contract/primitives.module.css'
import s from './cultivation.module.css'

/** 已选背景的展示卡（ref 是命令载荷；其余字段只用于显示）。 */
export interface ComposeContextCard {
  readonly ref: CultivationContextRef
  readonly title: string
  readonly subtitle?: string
  readonly role?: string
  readonly turn?: number
  readonly excerpt: string
  readonly truncated?: boolean
}

/** 创作面 props（viewer 角色缺席时面板不渲染本组件——不猜身份）。 */
export interface CultivationComposeProps {
  /** 当前会话角色（纠正的目标 = 它；建议不得指向它）。 */
  readonly viewerRole: string
  /** 实际发起命令的会话角色（惰性培养专页下可能不同于 viewerRole，UX-01 方案 A）。 */
  readonly callerRole?: string | undefined
  /** 人侧动作面（同治理按钮）。 */
  readonly actions: CultivationActions
  /** 提交成功后重读数据。 */
  readonly onRefresh?: (() => void) | undefined
  /** 提交成功后把新记录 id 交给面板高亮（id 从 host 回执里取，取不到不调用）。 */
  readonly onSubmitted?: ((id: string) => void) | undefined
  /** 背景源（缺席 = 不渲染背景区；旧表单行为不变）。 */
  readonly sources?: CultivationContextSources | undefined
  /** 当前会话 id（默认带“本次会话最近一轮”）。 */
  readonly currentSessionId?: string | undefined
  /** 当前会话是 teammate 子会话（D2=A：只做源，按 Lead 身份记账，界面明说）。 */
  readonly teammate?: boolean | undefined
  /** 角色名表达层取用；缺席 = canonical 英文。 */
  readonly roleLabel?: (role: string) => string
  /** 意图消费作用域（区分总部工坊与侧栏页签，避免双挂载互抢；缺席 = 全消费）。 */
  readonly intentScope?: ComposeIntentTarget | undefined
  /** 按插件实例隔离的上下文意图仓（`apply(ctx)` 闭包内创建，禁止模块级单例）。 */
  readonly intentStore?: ComposeIntentStore | undefined
}

type ContextStatus = 'idle' | 'loading'

const cardFromSession = (row: ContextSessionRow, text: string, turn: number | undefined): ComposeContextCard => {
  const clipped = clipExcerpt(text, 1_200)
  return {
    // BUG-562：turn 必须进 ref（提交只编码 ref），否则 Host 读到最后一轮而非预览的第 N 轮。
    ref: turn === undefined ? row.ref : { ...row.ref, turn },
    title: row.title,
    ...(row.role === undefined ? {} : { role: row.role }),
    ...(turn === undefined ? {} : { turn }),
    excerpt: clipped.text,
    ...(clipped.truncated ? { truncated: true } : {}),
  }
}

const clipContextLabel = (raw: string): string =>
  Array.from(raw.replace(/[\u0000-\u001f\u007f]/gu, ' ')).slice(0, 200).join('').trim()

const cardFromDeliverable = (row: ContextDeliverableRow): ComposeContextCard => {
  const safeLabel = clipContextLabel(row.slug)
  return {
    ref: { kind: 'deliverable', ref: row.path, ...(safeLabel === '' ? {} : { label: safeLabel }) },
    title: row.slug,
    subtitle: row.result,
    excerpt: row.summary,
  }
}

/**
 * 创作入手处（单表单：工作 → 下次做法 → 目标角色 → 可选补充/背景 → 预览 → 提交）。
 * @param props - 见 {@link CultivationComposeProps}。
 * @returns 入口按钮或展开的表单（含预览、回执与校验提示）。
 */
type ComposeContextState =
  | { readonly kind: 'empty' }
  | { readonly kind: 'loading'; readonly previous: ComposeContextCard | null }
  | { readonly kind: 'ready'; readonly card: ComposeContextCard }
  | { readonly kind: 'error'; readonly message: string; readonly previous: ComposeContextCard | null }

type ComposeSubmitState =
  | { readonly kind: 'idle' }
  | { readonly kind: 'submitting' }
  | { readonly kind: 'invalid'; readonly problem: DraftProblem | string }
  | { readonly kind: 'done'; readonly outcome: ActionOutcome }

export function CultivationCompose(props: CultivationComposeProps) {
  const lang = useCultivationLanguage()
  const CULTIVATION_COPY = cultivationCopyFor(lang)
  const roleLabel = props.roleLabel ?? defaultRoleLabel
  const [open, setOpen] = useState(false)
  const [targetRole, setTargetRole] = useState(props.viewerRole)
  const [work, setWork] = useState('')
  const [expectation, setExpectation] = useState('')
  const [body, setBody] = useState('')
  const [submitState, setSubmitState] = useState<ComposeSubmitState>({ kind: 'idle' })
  const [contextState, setContextState] = useState<ComposeContextState>({ kind: 'empty' })
  const [pickerOpen, setPickerOpen] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const problem = submitState.kind === 'invalid' ? submitState.problem : null
  const outcome = submitState.kind === 'done' ? submitState.outcome : null
  const pending = submitState.kind === 'submitting'
  const context = contextState.kind === 'ready'
    ? contextState.card
    : (contextState.kind === 'loading' || contextState.kind === 'error' ? contextState.previous : null)
  const contextStatus: ContextStatus = contextState.kind === 'loading' ? 'loading' : 'idle'
  const contextProblem = contextState.kind === 'error' ? contextState.message : null
  const setProblem = (next: DraftProblem | string | null): void => {
    setSubmitState(cur => (next !== null
      ? { kind: 'invalid', problem: next }
      : (cur.kind === 'invalid' ? { kind: 'idle' } : cur)))
  }
  const setOutcome = (next: ActionOutcome | null): void => {
    setSubmitState(cur => (next !== null
      ? { kind: 'done', outcome: next }
      : (cur.kind === 'done' ? { kind: 'idle' } : cur)))
  }
  const setContext = (next: ComposeContextCard | null): void => {
    setContextState(next === null ? { kind: 'empty' } : { kind: 'ready', card: next })
  }
  const setContextProblem = (message: string | null): void => {
    setContextState((cur) => {
      const previous = cur.kind === 'ready' ? cur.card : (cur.kind === 'loading' || cur.kind === 'error' ? cur.previous : null)
      if (message !== null) return { kind: 'error', message, previous }
      return previous === null ? { kind: 'empty' } : { kind: 'ready', card: previous }
    })
  }
  const pickerId = useId()
  const pickerTriggerRef = useRef<HTMLElement | null>(null)
  const restoreTriggerFocusRef = useRef(false)
  const seq = useRef(0)
  const inflight = useRef<AbortController | null>(null)
  const submittingRef = useRef(false)
  const mountedRef = useRef(true)
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      inflight.current?.abort()
    }
  }, [])
  const togglePicker = (trigger: HTMLElement): void => {
    pickerTriggerRef.current = trigger
    setPickerOpen(open => !open)
  }
  useEffect(() => {
    if (!pickerOpen && restoreTriggerFocusRef.current) {
      restoreTriggerFocusRef.current = false
      pickerTriggerRef.current?.focus()
    }
  }, [pickerOpen])

  const sources = props.sources
  const currentSessionId = props.currentSessionId
  const canContext = sources !== undefined && currentSessionId !== undefined && currentSessionId !== ''

  const pickSession = useCallback(async (
    row: ContextSessionRow,
    auto: boolean,
    messageId?: string,
    onOutcome?: (outcome: { readonly ok: true } | { readonly ok: false; readonly problem: string }) => void,
  ): Promise<void> => {
    if (sources === undefined) {
      if (!auto) setContextProblem(CULTIVATION_COPY.contextNoText)
      onOutcome?.({ ok: false, problem: CULTIVATION_COPY.contextNoText })
      return
    }
    const id = ++seq.current
    inflight.current?.abort()
    const controller = new AbortController()
    inflight.current = controller
    setContextState((cur) => {
      const previous = cur.kind === 'ready' ? cur.card : (cur.kind === 'loading' || cur.kind === 'error' ? cur.previous : null)
      return { kind: 'loading', previous }
    })
    setPickerOpen(false)
    let result: Awaited<ReturnType<typeof sources.readPreview>>
    try {
      result = await sources.readPreview(row, controller.signal, messageId === undefined ? undefined : { messageId })
    } catch (error) {
      // BUG-1103：readPreview reject 时复位状态并显式报错，防 unhandled rejection 与 UI 永久锁死。
      if (id !== seq.current || !mountedRef.current) return
      const errMessage = error instanceof Error ? error.message : String(error)
      setContextProblem(errMessage)
      onOutcome?.({ ok: false, problem: errMessage })
      return
    } finally {
      if (id === seq.current && mountedRef.current) {
        setContextState(cur => (cur.kind !== 'loading'
          ? cur
          : (cur.previous === null ? { kind: 'empty' } : { kind: 'ready', card: cur.previous })))
        inflight.current = null
      }
    }
    if (id !== seq.current || !mountedRef.current) return
    if (!result.ok || result.turn === undefined) {
      const problem = result.problem ?? CULTIVATION_COPY.contextNoText
      // 显式触发（手动选择或带 messageId 跳转）失败时必须明说原因，不得静默吞错（BUG-541）。
      if (!auto || messageId !== undefined) setContextProblem(problem)
      onOutcome?.({ ok: false, problem })
      return
    }
    setContext(cardFromSession(row, result.turn.text, result.turn.turn))
    setExpanded(false)
    onOutcome?.({ ok: true })
  }, [sources, CULTIVATION_COPY.contextNoText])

  useEffect(() => {
    const store = props.intentStore
    if (store === undefined) return
    const applyIntent = (): void => {
      const intent = store.get()
      if (intent === null) return
      if (intent.target !== undefined && props.intentScope !== undefined && intent.target !== props.intentScope) return
      store.consume(intent.id)
      seq.current += 1
      inflight.current?.abort()
      inflight.current = null
      setOpen(true)
      setProblem(null)
      setOutcome(null)
      setPickerOpen(false)
      setExpanded(false)
      const nextTargetRole = intent.roleId !== undefined && (CULTIVATION_ROLES as readonly string[]).includes(intent.roleId)
        ? intent.roleId
        : props.viewerRole
      setTargetRole(nextTargetRole)
      setWork(intent.work ?? intent.sceneText ?? '')
      setExpectation(intent.expectation ?? '')
      setBody(intent.body ?? '')
      if (intent.filePath !== undefined) {
        const relPath = extractDeliverableRelativePath(intent.filePath)
        const slug = extractDeliverableTarget(intent.filePath) ?? intent.filePath
        const safeLabel = clipContextLabel(slug)
        if (relPath === null) {
          setContextState({ kind: 'error', message: CULTIVATION_COPY.contextPathInvalid, previous: null })
        } else {
          setContextState({
            kind: 'ready',
            card: {
              ref: { kind: 'deliverable', ref: relPath, ...(safeLabel === '' ? {} : { label: safeLabel }) },
              title: slug,
              excerpt: relPath,
            },
          })
        }
        return
      }
      setContextState({ kind: 'empty' })
      const intentMessageId = intent.messageId
      if (intentMessageId !== undefined) {
        const sourceSessionId = intent.sessionId ?? currentSessionId
        if (!sources || !sourceSessionId) {
          setContextProblem(CULTIVATION_COPY.contextCwdUnknown)
          store.reportOutcome?.({ id: intent.id, ok: false, messageId: intentMessageId, problem: CULTIVATION_COPY.contextCwdUnknown })
          return
        }
        const report = (res: { readonly ok: true } | { readonly ok: false; readonly problem: string }): void => {
          store.reportOutcome?.(res.ok
            ? { id: intent.id, ok: true, messageId: intentMessageId }
            : { id: intent.id, ok: false, messageId: intentMessageId, problem: res.problem })
        }
        const result = sources.listSessions(sourceSessionId, nextTargetRole)
        if (!result.ok) {
          if (intent.parentSessionId !== undefined) {
            void pickSession({
              sessionId: sourceSessionId,
              title: '',
              member: true,
              at: 0,
              current: true,
              ref: {
                kind: 'session',
                ref: sourceSessionId,
                parentSessionId: intent.parentSessionId,
                mode: intent.mode ?? 'unknown',
                role: nextTargetRole,
              },
            }, false, intentMessageId, report)
            return
          }
          const err = asOptional(result.problem) ?? ''
          setContextProblem(err === '' ? CULTIVATION_COPY.contextCwdUnknown : err)
          report({ ok: false, problem: err === '' ? CULTIVATION_COPY.contextCwdUnknown : err })
          return
        }
        const capped = result.capped ?? 0
        const matched = result.value.find(row => row.sessionId === sourceSessionId) ?? result.value.find(row => row.current)
        if (matched !== undefined) {
          void pickSession(matched, false, intentMessageId, report)
        } else if (capped >= 0) {
          void pickSession({
            sessionId: sourceSessionId,
            title: '',
            member: intent.parentSessionId !== undefined,
            at: 0,
            current: true,
            ref: {
              kind: 'session',
              ref: sourceSessionId,
              ...(intent.parentSessionId === undefined
                ? {}
                : { parentSessionId: intent.parentSessionId, mode: intent.mode ?? 'unknown' }),
              role: nextTargetRole,
            },
          }, false, intent.messageId, report)
        }
      }
    }
    applyIntent()
    return store.subscribe(applyIntent)
  }, [
    props.intentStore,
    props.viewerRole,
    props.intentScope,
    sources,
    currentSessionId,
    pickSession,
    CULTIVATION_COPY.contextCwdUnknown,
    CULTIVATION_COPY.contextPathInvalid,
  ])
  // 纠正/建议由目标角色推导：人先说工作，类型不是选择题。
  const effectiveCallerRole = props.callerRole ?? props.viewerRole
  const isSuggest = targetRole !== effectiveCallerRole

  const resetContext = (): void => {
    seq.current += 1
    inflight.current?.abort()
    inflight.current = null
    setContextState({ kind: 'empty' })
    setPickerOpen(false)
    setExpanded(false)
  }

  const openForm = (): void => {
    resetContext()
    setOpen(true)
    setProblem(null)
    setOutcome(null)
    setWork('')
    setExpectation('')
    setBody('')
    setTargetRole(props.viewerRole)
    if (canContext) {
      const result = sources.listSessions(currentSessionId, props.viewerRole)
      // BUG-340：capped 必须消费；结果被截时不自动带背景（宁可让用户手选）。
      if (result.ok && (result.capped ?? 0) === 0) {
        const current = result.value.find(row => row.current)
        if (current !== undefined) void pickSession(current, true)
      }
    }
  }

  const closeForm = (): void => {
    resetContext()
    setOpen(false)
    setProblem(null)
    setWork('')
    setExpectation('')
    setBody('')
  }

  const onPick = (pick: ContextPickerPick): void => {
    setPickerOpen(false)
    if (pick.kind === 'deliverable') {
      seq.current += 1
      inflight.current?.abort()
      setContextState({ kind: 'ready', card: cardFromDeliverable(pick.row) })
      setExpanded(false)
      return
    }
    void pickSession(pick.row, false)
  }

  const removeContext = (): void => {
    resetContext()
    setProblem(null)
  }

  const submit = async (): Promise<void> => {
    if (submittingRef.current) return
    let token: string | undefined
    if (context !== null) {
      const encoded = encodeContextToken({
        v: 1,
        mode: isSuggest ? 'suggest' : 'correct',
        ...(isSuggest ? { targetRole } : {}),
        items: [context.ref],
      }, lang)
      if (!encoded.ok) {
        setProblem(encoded.problem)
        return
      }
      token = encoded.token
    }
    // work 是可选字段：空串 = 没填（不是"填了但为空"），不触发必填校验。
    const workText = work.trim() === '' ? undefined : work
    const draft = isSuggest
      ? suggestLine(targetRole, expectation, body, effectiveCallerRole, token, workText, lang)
      : correctLine(expectation, body, token, workText, lang)
    if (!draft.ok) {
      setProblem(draft.problem)
      return
    }
    submittingRef.current = true
    setSubmitState({ kind: 'submitting' })
    let result: ActionOutcome
    try {
      result = await props.actions.run(draft.line)
    } catch (error) {
      // BUG-958：保证 setPending(false) 在 finally 内执行并兜底异常，避免表单永久卡死在「处理中…」。
      result = { ok: false, text: renderThrown(error, lang) }
    } finally {
      submittingRef.current = false
      if (mountedRef.current) {
        setSubmitState(cur => (cur.kind === 'submitting' ? { kind: 'idle' } : cur))
      }
    }
    if (!mountedRef.current) return
    setSubmitState({ kind: 'done', outcome: result })
    if (!result.ok) return
    const savedId = extractSubmittedRecordId(result.text)
    closeForm()
    props.onRefresh?.()
    if (savedId !== null) props.onSubmitted?.(savedId)
  }

  const previewRows: readonly { readonly label: string; readonly value: string }[] = [
    { label: CULTIVATION_COPY.previewWork, value: work.trim() === '' ? CULTIVATION_COPY.previewEmptyWork : work.trim() },
    { label: CULTIVATION_COPY.previewExpectation, value: expectation.trim() },
    ...(body.trim() === '' ? [] : [{ label: CULTIVATION_COPY.previewBody, value: body.trim() }]),
    ...(context === null ? [] : [{ label: CULTIVATION_COPY.previewBackground, value: context.title }]),
  ]
  const hasDraft = work.trim() !== '' || expectation.trim() !== '' || body.trim() !== ''

  return (
    <div className={cx(primitivesCss['wk-activity-block'], 'wk-cultivation-compose')} aria-label={CULTIVATION_COPY.composeAria}>
      {props.teammate === true && <div className={cx(primitivesCss['wk-meta'], s['wk-cultivation-teammate'])}>{CULTIVATION_COPY.teammateBanner}</div>}
      {!open
        ? (
          <div className={cx(s['wk-cultivation-main-entry'])}>
            <Button variant="primary" onClick={openForm}>{CULTIVATION_COPY.composeOpen}</Button>
          </div>
        )
        : (
          <div className={cx(s['wk-cultivation-compose-form'])}>
            <label className={cx(s['wk-cultivation-field'])}>
              <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.workLabel}</span>
              <textarea
                className={cx(s['wk-cultivation-body-input'])}
                value={work}
                rows={2}
                disabled={pending}
                placeholder={CULTIVATION_COPY.workPlaceholder}
                onChange={(event) => { setWork(event.target.value); setProblem(null) }}
              />
            </label>
            <label className={cx(s['wk-cultivation-field'])}>
              <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.expectationLabel}</span>
              <Input
                value={expectation}
                disabled={pending}
                placeholder={CULTIVATION_COPY.expectationPlaceholder}
                onChange={(event) => { setExpectation(event.target.value); setProblem(null) }}
              />
            </label>
            <div className={cx(s['wk-cultivation-field'])}>
              <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.targetRoleLabel}</span>
              <div className={cx(s['wk-cultivation-roles'])} role="group" aria-label={CULTIVATION_COPY.targetRoleLabel}>
                {[props.viewerRole, ...CULTIVATION_ROLES.filter(role => role !== props.viewerRole)].map(role => (
                  <Pill
                    key={role}
                    active={role === targetRole}
                    aria-pressed={role === targetRole}
                    disabled={pending}
                    onClick={() => { setTargetRole(role); setProblem(null) }}
                  >
                    <span className={cx(roleBadgeCss['wk-role-dot'])} data-wk-role={role} aria-hidden="true" />
                    {roleLabel(role)}
                  </Pill>
                ))}
              </div>
              <span className={cx(primitivesCss['wk-meta'], s['wk-cultivation-role-hint'])}>
                {isSuggest ? CULTIVATION_COPY.suggestNote(roleLabel(targetRole)) : CULTIVATION_COPY.selfNote(roleLabel(props.viewerRole))}
              </span>
            </div>
            <label className={cx(s['wk-cultivation-field'])}>
              <span className={cx(primitivesCss['wk-meta'])}>{context === null ? CULTIVATION_COPY.bodyLabel : CULTIVATION_COPY.bodyOptionalLabel}</span>
              <textarea
                className={cx(s['wk-cultivation-body-input'])}
                value={body}
                rows={4}
                disabled={pending}
                onChange={(event) => { setBody(event.target.value); setProblem(null) }}
              />
              <span className={cx(primitivesCss['wk-meta'], s['wk-cultivation-hint'])}>
                {context === null ? CULTIVATION_COPY.bodyHint : CULTIVATION_COPY.bodyOptionalHint}
              </span>
            </label>
            {canContext && (
              <div className={cx(s['wk-cultivation-context'])}>
                <div className={cx(s['wk-cultivation-context-head'])}>
                  <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.contextLabel}</span>
                  {context === null && contextStatus === 'idle' && contextProblem === null && (
                    <Button size="sm" disabled={pending} aria-expanded={pickerOpen} aria-controls={pickerOpen ? pickerId : undefined}
                      onClick={(event) => { togglePicker(event.currentTarget) }}>
                      {CULTIVATION_COPY.contextAdd}
                    </Button>
                  )}
                </div>
                {contextStatus === 'loading' && <div className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.contextLoading}</div>}
                {contextProblem !== null && (
                  <div className={cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>
                    {contextProblem}
                    <Button size="sm" variant="ghost" disabled={pending} aria-expanded={pickerOpen}
                      onClick={(event) => { togglePicker(event.currentTarget) }}>{CULTIVATION_COPY.contextAdd}</Button>
                  </div>
                )}
                {context !== null && (() => {
                  const isPathOnly = context.ref.kind === 'deliverable' && context.excerpt === context.ref.ref
                  const canExpand = !isPathOnly && context.excerpt.split('\n').length > 3
                  return (
                    <div className={cx(s['wk-cultivation-context-card'])} aria-label={CULTIVATION_COPY.composeContextAria(context.title)}>
                      <div className={cx(s['wk-cultivation-context-card-head'])}>
                        <strong>{context.title}</strong>
                        <span className={cx(primitivesCss['wk-meta'])}>
                          {formatContextMeta(
                            context.role,
                            context.subtitle,
                            context.turn === undefined ? undefined : CULTIVATION_COPY.composeTurn(context.turn),
                            roleLabel,
                          )}
                        </span>
                      </div>
                      <div className={cx(s['wk-cultivation-context-excerpt'])} style={{ whiteSpace: 'pre-wrap' }}>
                        {isPathOnly
                          ? <PathLabel path={context.ref.ref} />
                          : (expanded ? context.excerpt : context.excerpt.split('\n').slice(0, 3).join('\n'))}
                      </div>
                      {context.truncated === true && <div className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.contextClipped}</div>}
                      {secretLikeFindings(context.excerpt, lang).length > 0 && (
                        <div className={cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>{CULTIVATION_COPY.contextSecretWarning}</div>
                      )}
                      <div className={cx(s['wk-cultivation-actions'])}>
                        {canExpand && (
                          <Button size="sm" variant="ghost" aria-expanded={expanded}
                            onClick={() => { setExpanded(value => !value) }}>
                            {expanded ? CULTIVATION_COPY.contextCollapse : CULTIVATION_COPY.contextExpand}
                          </Button>
                        )}
                        <Button size="sm" variant="ghost" disabled={pending} aria-expanded={pickerOpen} onClick={(event) => { togglePicker(event.currentTarget) }}>
                          {CULTIVATION_COPY.contextChange}
                        </Button>
                        <Button size="sm" variant="ghost" disabled={pending} onClick={removeContext}>{CULTIVATION_COPY.contextRemove}</Button>
                      </div>
                    </div>
                  )
                })()}
                {pickerOpen && (
                  <div id={pickerId}>
                    <CultivationContextPicker
                      roleLabel={roleLabel}
                      sources={sources}
                      currentSessionId={currentSessionId}
                      targetRole={isSuggest ? targetRole : undefined}
                      onPick={onPick}
                      onCancel={() => {
                        restoreTriggerFocusRef.current = true
                        setPickerOpen(false)
                      }}
                    />
                  </div>
                )}
              </div>
            )}
            {hasDraft && (
              <details className={cx(s['wk-cultivation-preview'], primitivesCss['wk-diag-details'])} aria-label={CULTIVATION_COPY.previewLabel}>
                <summary>{CULTIVATION_COPY.previewLabel}</summary>
                <div className={cx(s['wk-cultivation-preview-row'])}>
                  <span className={cx(primitivesCss['wk-meta'])}>{CULTIVATION_COPY.previewTarget}</span>
                  <strong>{roleLabel(targetRole)}{isSuggest ? CULTIVATION_COPY.composeSuggestionSuffix : ''}</strong>
                </div>
                {previewRows.map(row => (
                  <div key={row.label} className={cx(s['wk-cultivation-preview-row'])}>
                    <span className={cx(primitivesCss['wk-meta'])}>{row.label}</span>
                    <span>{row.value}</span>
                  </div>
                ))}
              </details>
            )}
            <div className={cx(s['wk-cultivation-actions'])}>
              <Button variant="primary" disabled={pending || contextStatus === 'loading'} onClick={() => { void submit() }}>
                {pending ? CULTIVATION_COPY.running : CULTIVATION_COPY.submit}
              </Button>
              <Button disabled={pending} onClick={closeForm}>{CULTIVATION_COPY.cancel}</Button>
            </div>
          </div>
        )}
      {problem !== null && (
        <div className={cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>
          {typeof problem === 'string' ? problem : resolveDraftProblem(problem, lang)}
        </div>
      )}
      {outcome !== null && (
        <div className={outcome.ok ? cx(primitivesCss['wk-meta'], s['wk-cultivation-outcome']) : cx(primitivesCss['wk-meta'], s['wk-cultivation-problem'])}>
          {outcome.text}
        </div>
      )}
    </div>
  )
}
