/**
 * 培养卡 2026-12-09 S3 · 事故现场划选入口（`conversation.chat.text-interaction` keyed 槽）。
 *
 * 在已完成的助手回复里划选一段话 ⇒ 选区旁浮出「培养 <角色>」按钮（与官方「引用」同一交互面，
 * 注册面 = `uiConversation.interactions.register` + `trigger: 'selection'`，官方 message-quotes 先例）。
 * 点击后经 `inlineCoachingStore` 打开一句话立规矩浮层，选中文字作为现场依据（`sceneText`）。
 *
 * 2026-12-13 BUG-669：官方 `message-quotes` 的交互派发是「首个 `open()` 胜出」，且 `ChatView` 只渲染
 * 胜出者的 `entryKey`（`quote`）。因此本包**不能再靠自己申请的 `entryKey`** 出现，而是用
 * `key: 'quote', priority: -1` 在同一 key 上以更低 priority 赢得渲染（槽位规则：priority 最低者渲染），
 * 条目内同时给出「引用」与「培养 <角色>」两个动作——不碰 `vendor/dsh/`，`standard` 会话的引用也不丢。
 * 自己那条 `CULTIVATION_SELECTION_ID` 仍保留：没有 `message-quotes` 的组合下由它兜底。
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { isRoleId, type RoleId } from '../../lib/shared/role-copy.ts'
import { resolveSessionDisplayRole, type DelegationSessionStoreLike } from '../../lib/delegation/delegation-tree.ts'
import { isEmbeddedWorkshopSession, subscribeEmbeddedWorkshopSessions } from '../contract/workshop-sessions.ts'
import { isUserBubbleOrReasoning } from '../contract/dom-anchors.ts'
import { roleText } from '../roles.ts'
import { cx } from '../contract/cx.ts'
import type { COMPANY_NS } from '../locales.ts'
import css from './cultivation-selection-action.module.css'

/** 注册进 `uiConversation.interactions` 的定义 id（同时是兜底槽的 entryKey）。 */
export const CULTIVATION_SELECTION_ID = 'company-cultivate-selection' as const

/** 官方 `message-quotes` 的槽位 key（`vendor/dsh/.../message-quotes/src/client/index.ts`）。 */
export const QUOTE_SELECTION_KEY = 'quote' as const

/** 本包条目相对官方 `quote`（priority 0）的遮蔽优先级：最低者渲染。 */
export const QUOTE_SELECTION_PRIORITY = -1

/** 打开浮层所需的最小请求面（与 `InlineCoachingRequest` 对齐）。 */
export interface CultivationOpenRequest {
  readonly sessionId: SessionId
  readonly defaultRole: RoleId
  readonly sceneText: string
}

export interface CultivationSelectionInjected {
  /** 打开一句话立规矩浮层（带现场）；未接浮层仓时入口整体静默（真闸在调用方，这里只管 UX）。 */
  readonly openInlineCoaching?: ((req: CultivationOpenRequest) => void) | undefined
}

export type CultivationSelectionActionProps =
  PropsRuntime<'conversation.chat.text-interaction'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<CultivationSelectionInjected>

/**
 * 当前选区是否落在用户气泡或推理块里（BUG-693）：这两处也有 `data-text-interaction-source`，
 * 但培养入口只属于「已完成的助手正式回复」。判定失败时按允许处理，不误伤正常回复。
 */
export function selectionTouchesUserOrReasoning(): boolean {
  const selection = globalThis.getSelection()
  const nodes = [selection?.anchorNode ?? null, selection?.focusNode ?? null]
  return nodes.some((node) => {
    if (node === null) return false
    const element = node.nodeType === 1 ? (node as Element) : node.parentElement
    return isUserBubbleOrReasoning(element)
  })
}

/** 选区动作共用的会话角色解析：非公司角色 / 内嵌培养工坊帧 / 用户气泡或推理块 / 未接浮层仓 ⇒ undefined。 */
function useCultivateRole(
  sessionId: SessionId,
  useSessions: CultivationSelectionActionProps['useSessions'],
  openInlineCoaching: CultivationSelectionInjected['openInlineCoaching'],
): RoleId | undefined {
  const byId = useSessions((state: DelegationSessionStoreLike) => state.byId ?? {})
  const projections = useSessions((state: DelegationSessionStoreLike) => state.projectionsBySession ?? {})
  const [embedded, setEmbedded] = useState(() => isEmbeddedWorkshopSession(sessionId))
  useEffect(() => {
    setEmbedded(isEmbeddedWorkshopSession(sessionId))
    return subscribeEmbeddedWorkshopSessions(() => { setEmbedded(isEmbeddedWorkshopSession(sessionId)) })
  }, [sessionId])
  if (openInlineCoaching === undefined) return undefined
  if (embedded) return undefined
  if (selectionTouchesUserOrReasoning()) return undefined
  const rawRole = resolveSessionDisplayRole(String(sessionId), { byId, projectionsBySession: projections })
  return rawRole !== undefined && isRoleId(rawRole) ? rawRole : undefined
}

interface CultivationActivation {
  readonly sessionId: SessionId
  readonly role: RoleId
  readonly readText: () => string | null
  readonly clearSelection: () => void
  readonly dismiss: () => void
  readonly openInlineCoaching: NonNullable<CultivationSelectionInjected['openInlineCoaching']>
}

/** 选中文字作为现场依据交给浮层；空选区只收起气泡，不打开浮层。 */
function activateCultivation(activation: CultivationActivation): void {
  const text = activation.readText()
  if (text === null || text.trim() === '') {
    activation.dismiss()
    return
  }
  activation.openInlineCoaching({
    sessionId: activation.sessionId,
    defaultRole: activation.role,
    sceneText: text.trim(),
  })
  activation.clearSelection()
  activation.dismiss()
}

interface CultivateSelectionButtonProps {
  readonly role: RoleId
  readonly sessionId: SessionId
  readonly readText: () => string | null
  readonly clearSelection: () => void
  readonly dismiss: () => void
  readonly openInlineCoaching: NonNullable<CultivationSelectionInjected['openInlineCoaching']>
  readonly t: CultivationSelectionActionProps['t']
}

/** 「培养 <角色>」按钮本体（两个座位条目共用一份）。 */
function CultivateSelectionButton({
  role,
  sessionId,
  readText,
  clearSelection,
  dismiss,
  openInlineCoaching,
  t,
}: CultivateSelectionButtonProps): ReactNode {
  return (
    <Button
      type="button"
      size="sm"
      variant="primary"
      className={cx(css['wk-cultivate-selection'])}
      data-cultivate-selection=""
      onPointerDown={(event) => { event.preventDefault() }}
      onClick={() => { activateCultivation({ sessionId, role, readText, clearSelection, dismiss, openInlineCoaching }) }}
    >
      {t('selectionAction.cultivate', { role: roleText(role, 'short', t) })}
    </Button>
  )
}

/** 选区旁的「培养 <角色>」动作（兜底条目：组合里没有 `message-quotes` 时的唯一入口）。 */
export function CultivationSelectionAction({
  sessionId,
  readText,
  clearSelection,
  dismiss,
  useSessions,
  openInlineCoaching,
  t,
}: CultivationSelectionActionProps): ReactNode {
  const role = useCultivateRole(sessionId, useSessions, openInlineCoaching)
  if (role === undefined || openInlineCoaching === undefined) return null
  return (
    <CultivateSelectionButton
      role={role}
      sessionId={sessionId}
      readText={readText}
      clearSelection={clearSelection}
      dismiss={dismiss}
      openInlineCoaching={openInlineCoaching}
      t={t}
    />
  )
}

/**
 * 与官方「引用」共存的选区动作（`key: 'quote'`, `priority: -1`）。
 *
 * 官方条目被遮蔽后，本组件必须自己保住引用能力：`inputActions.insertQuote(text)` 成功才清选区；
 * 公司角色会话再多给一颗「培养 <角色>」。两者都不可用时收起气泡（与官方 `dismiss()` 语义一致）。
 */
export function CompanyQuoteSelectionAction({
  sessionId,
  readText,
  clearSelection,
  dismiss,
  useSession,
  useSessions,
  inputActions,
  openInlineCoaching,
  t,
}: CultivationSelectionActionProps): ReactNode {
  const quoteEnabled = useSession(session =>
    !session.removed && (session.subagent === null || session.subagent.address.mode === 'continuable'))
  const role = useCultivateRole(sessionId, useSessions, openInlineCoaching)
  useEffect(() => {
    if (!quoteEnabled && role === undefined) dismiss()
  }, [quoteEnabled, role, dismiss])
  if (!quoteEnabled && role === undefined) return null
  return (
    <span className={cx(css['wk-selection-actions'])}>
      {quoteEnabled ? (
        <button
          type="button"
          className={cx(css['wk-quote-selection'])}
          aria-label={t('selectionAction.quote')}
          data-quote-selection=""
          onPointerDown={(event) => { event.preventDefault() }}
          onClick={() => {
            const text = readText()
            if (text === null) {
              dismiss()
              return
            }
            if (!inputActions.insertQuote(text)) return
            clearSelection()
            dismiss()
          }}
        >
          {t('selectionAction.quote')}
        </button>
      ) : null}
      {role === undefined || openInlineCoaching === undefined ? null : (
        <CultivateSelectionButton
          role={role}
          sessionId={sessionId}
          readText={readText}
          clearSelection={clearSelection}
          dismiss={dismiss}
          openInlineCoaching={openInlineCoaching}
          t={t}
        />
      )}
    </span>
  )
}
