/**
 * 消息级与文档级上下文动作（L0 增量）：
 * 1) `conversation.chat.assistant-actions`：每条高管回复下的「纠正 / 沉淀方法」快捷触发；
 * 2) `sidebar.right.tab.document.actions`：仅对 `.dsh-company/deliverables/.../final.md` 终稿注入动作，
 *    普通 Markdown（如 README.md / drafts）返回 `null`，绝不劫持原生文档预览。
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-documentpreview/client'
import { ROLE_COPY } from '../../lib/shared/role-copy.ts'
import { resolveSessionDisplayRole } from '../../lib/delegation/delegation-tree.ts'
import { normalizeSeatRoleId } from '../../lib/presence/session-events.ts'
import { RUN_BUNDLE_DIR_RE } from '../../lib/shared/run-bundle-paths.ts'
import { deriveCompanySessionStage, mergeSessionProjectionValues, type ProjectionBag } from '../contract/workspace-text.ts'
import type { COMPANY_NS } from '../locales.ts'
import { isEmbeddedWorkshopSession, subscribeEmbeddedWorkshopSessions } from '../contract/workshop-sessions.ts'
import { roleText } from '../roles.ts'
import { cx } from '../contract/cx.ts'
import uxSharedCss from './ux-shared.module.css'

const DELIVERABLE_FINAL_RE = new RegExp(`(?:^|[\\\\/])${RUN_BUNDLE_DIR_RE}[\\\\/](?:deliverables|deliverables-archive)[\\\\/][^\\\\/]+[\\\\/]final\\.md$`, 'i')

/** 严格匹配公司正式交付终稿路径；普通工作区 Markdown 与草稿目录一律返回 false。 */
export function isDeliverableFinalMarkdown(absolutePath: string | undefined): boolean {
  if (absolutePath === undefined || absolutePath.trim() === '') return false
  return DELIVERABLE_FINAL_RE.test(absolutePath.trim())
}

export interface ContextualOpenInjected {
  readonly openCultivation: (context?: {
    readonly sessionId?: string
    readonly parentSessionId?: string
    readonly mode?: 'continuable' | 'one-shot' | 'unknown'
    readonly roleId?: string
    readonly messageId?: string
    readonly filePath?: string
  }) => void
}

export type AssistantCultivateActionProps =
  PropsRuntime<'conversation.chat.assistant-actions'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<ContextualOpenInjected>

type AssistantUseSessions = NonNullable<AssistantCultivateActionProps['useSessions']>

type AssistantSessionEntryLike = {
  readonly origin?: string
  readonly parentId?: string
  readonly parentSessionId?: string
  readonly projectionValues?: Readonly<Record<string, unknown>>
}

const EMPTY_ASSISTANT_SESSIONS_SNAPSHOT: {
  readonly byId: Record<string, AssistantSessionEntryLike | undefined>
  readonly projectionsBySession: Record<string, { readonly values: Record<string, unknown> } | undefined>
} = { byId: {}, projectionsBySession: {} }

function emptyAssistantSessions<S>(sel: (state: {
  readonly byId?: Record<string, AssistantSessionEntryLike | undefined>
  readonly projectionsBySession: Record<string, { readonly values: Record<string, unknown> } | undefined>
}) => S): S {
  return sel(EMPTY_ASSISTANT_SESSIONS_SNAPSHOT)
}

/** 高管消息末尾「纠正 / 沉淀方法」按钮（仅公司角色会话展示，内嵌培养工坊与普通非公司会话自动隐藏）。 */
export function AssistantCultivateAction({
  sessionId,
  messageId,
  useSessions,
  t,
  openCultivation,
}: AssistantCultivateActionProps): ReactNode {
  const [embedded, setEmbedded] = useState(() => isEmbeddedWorkshopSession(sessionId))
  useEffect(() => {
    setEmbedded(isEmbeddedWorkshopSession(sessionId))
    return subscribeEmbeddedWorkshopSessions(() => {
      setEmbedded(isEmbeddedWorkshopSession(sessionId))
    })
  }, [sessionId])
  const useSessionState: AssistantUseSessions = typeof useSessions === 'function'
    ? useSessions
    : (emptyAssistantSessions as unknown as AssistantUseSessions)
  // 分别选择 store 稳定引用再经 useMemo 派生（避免 inline selector 每次返回新对象在真实 useSyncExternalStoreWithSelector 下抖动）。
  const projections = useSessionState(state => state.projectionsBySession)
  const byId = useSessionState(state => (state as { readonly byId?: Record<string, AssistantSessionEntryLike | undefined> }).byId)
  const sourceMeta = useMemo(() => {
    const entry = byId?.[sessionId]
    const parentId = typeof entry?.parentId === 'string' && entry.parentId !== ''
      ? entry.parentId
      : typeof entry?.parentSessionId === 'string' && entry.parentSessionId !== ''
        ? entry.parentSessionId
        : undefined
    const projMap = projections as Readonly<
      Record<string, { readonly values?: { readonly agentTeam?: unknown; readonly subagentCatalog?: unknown } } | undefined>
    > | undefined
    const parentTeam = parentId === undefined
      ? undefined
      : (projMap?.[parentId]?.values?.agentTeam ?? byId?.[parentId]?.projectionValues?.agentTeam) as {
        readonly members?: unknown
      } | undefined
    const teamMembers = Array.isArray(parentTeam?.members) ? parentTeam.members : []
    const matchedMember = teamMembers.find(
      (m): m is { readonly id?: unknown; readonly name?: unknown } =>
        m !== null && typeof m === 'object' && !Array.isArray(m) && Reflect.get(m, 'id') === sessionId,
    )
    const teamMemberRole = matchedMember?.name
    const parentCatalog = parentId === undefined
      ? undefined
      : (projMap?.[parentId]?.values?.subagentCatalog ?? byId?.[parentId]?.projectionValues?.subagentCatalog)
    let mode: 'continuable' | 'one-shot' | 'unknown' | undefined
    let catalogRole: string | undefined
    if (parentId !== undefined && Array.isArray(parentCatalog)) {
      const catEntry = parentCatalog.find(e => e !== null && typeof e === 'object' && (e as { id?: unknown }).id === sessionId) as { mode?: unknown; name?: unknown } | undefined
      mode = catEntry?.mode === 'continuable' || catEntry?.mode === 'one-shot' ? catEntry.mode : 'unknown'
      const rawCatName = typeof catEntry?.name === 'string' && catEntry.name.trim() !== '' ? catEntry.name.trim() : undefined
      if (rawCatName !== undefined && !/^agent-\d+$/i.test(rawCatName)) {
        catalogRole = normalizeSeatRoleId(rawCatName) ?? rawCatName
      }
    }
    const resolvedRole = resolveSessionDisplayRole(sessionId, { byId, projectionsBySession: projections })
    const presetRaw = resolvedRole ?? catalogRole ?? teamMemberRole
    const liveValues = projMap?.[sessionId]?.values as ProjectionBag | undefined
    const summaryValues = entry?.projectionValues
    // BUG-1049：复用 mergeSessionProjectionValues，防止 liveValues 中的 undefined 键覆盖摘要投影。
    const entryValues = mergeSessionProjectionValues(liveValues, summaryValues)
    const stage = deriveCompanySessionStage(entryValues)
    return {
      presetRaw,
      // BUG-863：只有 origin=subagent 才是真子代理；side/fork 的 parentId 不是投递目标。
      parentId: entry?.origin === 'subagent' ? parentId : undefined,
      mode,
      stage,
    }
  }, [projections, byId, sessionId])
  const roleId = typeof sourceMeta.presetRaw === 'string' && Object.hasOwn(ROLE_COPY, sourceMeta.presetRaw)
    ? sourceMeta.presetRaw
    : undefined
  // V6.5 Slice 4：普通轻聊（stage === 'normal' 且非子代理）静默返回 null，保微信轻感；
  // 仅在正式推进、已出成品或子代理会审态露出轻量「记成规矩」入口。
  if (embedded || roleId === undefined || (sourceMeta.stage === 'normal' && sourceMeta.parentId === undefined)) return null
  return (
    <span className={cx(uxSharedCss['wk-ux-action-wrap'])} data-company-assistant-action="cultivate">
      <Button
        size="sm"
        variant="ghost"
        title={t('assistantAction.cultivateTooltip')}
        onClick={() => {
          openCultivation({
            sessionId,
            roleId,
            ...(sourceMeta.parentId === undefined ? {} : { parentSessionId: sourceMeta.parentId, mode: sourceMeta.mode ?? 'unknown' }),
            messageId,
          })
        }}
      >
        {t('selectionAction.cultivate', { role: roleText(roleId, 'short', t) })}
      </Button>
    </span>
  )
}

export interface DeliverableDocActionsInjected {
  readonly openDeliverables: (filePath?: string) => void
  readonly openCultivation: (context?: { readonly filePath?: string }) => void
}

export type DeliverableFinalDocActionsProps =
  PropsRuntime<'sidebar.right.tab.document.actions'>
  & PropsLocale<typeof COMPANY_NS>
  & InjectFace<DeliverableDocActionsInjected>

/** 右栏文档预览头部动作：仅命中公司交付终稿 `final.md` 时显示。 */
export function DeliverableFinalDocActions({
  absolutePath,
  t,
  openDeliverables,
  openCultivation,
}: DeliverableFinalDocActionsProps): ReactNode {
  if (!isDeliverableFinalMarkdown(absolutePath)) return null
  return (
    <span className={cx(uxSharedCss['wk-doc-actions'])} data-company-doc-actions="final">
      <Button
        size="sm"
        variant="outline"
        title={t('docAction.compareDraftsTooltip')}
        onClick={() => { openDeliverables(absolutePath) }}
      >
        {t('docAction.compareDrafts')}
      </Button>
      <Button
        size="sm"
        variant="ghost"
        title={t('docAction.startCultivationTooltip')}
        onClick={() => { openCultivation({ filePath: absolutePath }) }}
      >
        {t('docAction.startCultivation')}
      </Button>
    </span>
  )
}
