/**
 * Wave W2 `userText` 语义芯片：
 * - `companyRoleUserTextRule` (order: 20)：识别 `@ceo` / `@vp-eng` / `@vp-sales` / `@coo` / `@cfo` / `@cmo`
 *   （位于上游 `session` order 10 与 `file`/`folder` order 30 之间，不截胡邮箱与 `@file` 路径）；
 * - `companyReqUserTextRule` (order: 25)：识别 `REQ-###` / `MR-###` 需求/动议编号（不截胡 `/req check` 与路径段）；
 * - `CompanyRoleReference` / `CompanyReqReference`：用 DSH 原生 `ReferenceChip` 渲染，点击打开高管档案或档案室定位。
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { ReactNode } from 'react'
import { ReferenceChip, UserTextRun } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { UserTextNodeProps, UserTextRule } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { isRoleId, ROLE_CANONICAL, ROLE_IDS, type RoleId } from '../../lib/shared/role-copy.ts'
import { COMPANY_NS } from '../locales.ts'
import { roleText } from '../roles.ts'
import { registerCompanySlotEntry, type CompanySlotRegistryLike } from '../contract/company-slot-register.ts'
import { cx } from '../contract/cx.ts'
import s from './company-user-text.module.css'

export const COMPANY_ROLE_RULE_ID = 'company-role' as const
export const COMPANY_REQ_RULE_ID = 'company-req' as const

declare module '@deepseek-ai/dsh-client-ui-conversation/client' {
  interface UserTextDataMap {
    'company-role': { readonly roleId: RoleId; readonly raw: string }
    'company-req': { readonly refId: string; readonly kind: 'REQ' | 'MR'; readonly raw: string }
  }
}

const ROLE_LOOKUP: ReadonlyMap<string, RoleId> = new Map(
  ROLE_IDS.map(id => [id.toLowerCase(), id]),
)

const LEFT_BOUNDARY_RE = /[A-Za-z0-9._:/-]/
const RIGHT_TOKEN_RE = /[A-Za-z0-9_/-]/

function isLeftBoundary(text: string, index: number): boolean {
  if (index <= 0) return true
  return !LEFT_BOUNDARY_RE.test(text[index - 1] ?? '')
}

function isRightBoundary(text: string, end: number): boolean {
  if (end >= text.length) return true
  const next = text[end] ?? ''
  if (next === '.') {
    // 区分英文句末标点（@ceo. / @vp-eng. 後接空白/行尾/右括号）与文件后缀/域名（@ceo.md / @ceo.com）。
    const afterDot = text[end + 1] ?? ''
    return afterDot === '' || !/[A-Za-z0-9]/.test(afterDot)
  }
  return !RIGHT_TOKEN_RE.test(next)
}

/** 识别 `@ceo`/`@vp-eng`/`@vp-sales`/`@coo`/`@cfo`/`@cmo`（order 20：低于显式 session 10、高于 file 30）。 */
export const companyRoleUserTextRule: UserTextRule<typeof COMPANY_ROLE_RULE_ID> = {
  id: COMPANY_ROLE_RULE_ID,
  order: 20,
  match(text, from) {
    const pattern = /@(vp-eng|vp-sales|ceo|coo|cfo|cmo)/gi
    pattern.lastIndex = Math.max(0, from)
    for (let m = pattern.exec(text); m !== null; m = pattern.exec(text)) {
      const start = m.index
      const raw = m[0]
      const end = start + raw.length
      if (!isLeftBoundary(text, start) || !isRightBoundary(text, end)) continue
      const roleId = ROLE_LOOKUP.get((m[1] ?? '').toLowerCase())
      if (roleId === undefined) continue
      return {
        id: COMPANY_ROLE_RULE_ID,
        start,
        end,
        data: { roleId, raw },
      }
    }
    return undefined
  },
}

/** 识别 `REQ-###` / `MR-###`（order 25：跳过路径段、文件名与斜杠命令 `/req check`）。 */
export const companyReqUserTextRule: UserTextRule<typeof COMPANY_REQ_RULE_ID> = {
  id: COMPANY_REQ_RULE_ID,
  order: 25,
  match(text, from) {
    const pattern = /\b(REQ|MR)-(\d{1,6})\b/g
    pattern.lastIndex = Math.max(0, from)
    for (let m = pattern.exec(text); m !== null; m = pattern.exec(text)) {
      const start = m.index
      const raw = m[0]
      const end = start + raw.length
      if (start > 0) {
        const prev = text[start - 1] ?? ''
        if (/[A-Za-z0-9_/-]/.test(prev)) continue
        if (prev === '.' && start >= 2 && /[A-Za-z0-9]/.test(text[start - 2] ?? '')) continue
      }
      if (!isRightBoundary(text, end)) continue
      const kind = m[1] === 'MR' ? 'MR' : 'REQ'
      return {
        id: COMPANY_REQ_RULE_ID,
        start,
        end,
        data: { refId: raw, kind, raw },
      }
    }
    return undefined
  },
}

export interface CompanyRoleRefInjected {
  readonly openRole: (roleId: RoleId) => void
}

export interface CompanyReqRefInjected {
  readonly openReq: (refId: string) => void
}

export type CompanyRoleReferenceProps =
  UserTextNodeProps<typeof COMPANY_ROLE_RULE_ID>
  & InjectFace<CompanyRoleRefInjected>
  & PropsLocale<typeof COMPANY_NS>

export type CompanyReqReferenceProps =
  UserTextNodeProps<typeof COMPANY_REQ_RULE_ID>
  & InjectFace<CompanyReqRefInjected>
  & PropsLocale<typeof COMPANY_NS>

interface UserTextSessionStateLike {
  readonly projectionsBySession?: Readonly<Record<string, { readonly values?: Readonly<Record<string, unknown>> } | undefined>>
  readonly byId?: Readonly<Record<string, { readonly projectionValues?: Readonly<Record<string, unknown>> } | undefined>>
}

function noopHook<S>(sel: (state: UserTextSessionStateLike) => S): S {
  return sel({})
}

function noopProjectionHook(): undefined {
  return undefined
}

/** 仅公司角色会话（@preset 白名单）激活 @角色 / REQ-### 芯片；standard 等非公司会话退化为纯文本（BUG-448）。 */
function useCompanyUserTextAllowed(
  sessionId: SessionId | undefined,
  useSessions: UserTextNodeProps['useSessions'] | undefined,
  useProjection: UserTextNodeProps['useProjection'] | undefined,
): boolean {
  const hasSessionsHook = typeof useSessions === 'function'
  const hasProjectionHook = typeof useProjection === 'function'
  const sessionsHook = hasSessionsHook ? (useSessions as typeof noopHook) : noopHook
  const projectionHook = hasProjectionHook ? useProjection : noopProjectionHook
  const fromSessions = sessionsHook((state) => {
    if (sessionId === undefined) return undefined
    return state.projectionsBySession?.[sessionId]?.values?.agentPreset
      ?? state.byId?.[sessionId]?.projectionValues?.agentPreset
  })
  const fromProjection = projectionHook('agentPreset')
  // 独立组件单元测试未注入会话 hook 时保留原预览能力；真实宿主会话始终提供两者。
  if (!hasSessionsHook && !hasProjectionHook) return true
  const preset = typeof fromSessions === 'string' && fromSessions !== '' ? fromSessions : fromProjection
  return typeof preset === 'string' && isRoleId(preset)
}

/** 将 `@vp-eng` 等渲染为带角色色标的原生 `ReferenceChip`，点击打开高管档案；非公司会话退回纯文本。 */
export function CompanyRoleReference({
  node,
  raw,
  interactive,
  sessionId,
  useSessions,
  useProjection,
  openRole,
  t,
}: CompanyRoleReferenceProps): ReactNode {
  const allowed = useCompanyUserTextAllowed(sessionId, useSessions, useProjection)
  if (!allowed) return <UserTextRun text={raw} />
  const { roleId } = node.data
  const fullLabel = roleText(roleId, 'label', t)
  const chipLabel = ROLE_CANONICAL[roleId]
  return (
    <span className={cx(s['wk-role-chip-wrap'])} data-role={roleId}>
      <ReferenceChip
        appearance="session"
        label={chipLabel}
        title={t('chip.roleTitle', { role: fullLabel, raw })}
        {...(interactive ? { onActivate: () => { openRole(roleId) } } : {})}
      />
    </span>
  )
}

/** 将 `REQ-###` / `MR-###` 渲染为原生 `ReferenceChip`，点击在档案室定位关联动议；非公司会话退回纯文本。 */
export function CompanyReqReference({
  node,
  raw,
  interactive,
  sessionId,
  useSessions,
  useProjection,
  openReq,
  t,
}: CompanyReqReferenceProps): ReactNode {
  const allowed = useCompanyUserTextAllowed(sessionId, useSessions, useProjection)
  if (!allowed) return <UserTextRun text={raw} />
  const { refId, kind } = node.data
  return (
    <span className={cx(s['wk-req-chip-wrap'])} data-req-kind={kind}>
      <ReferenceChip
        appearance="file"
        label={refId}
        title={t('chip.reqTitle', { refId, raw })}
        {...(interactive ? { onActivate: () => { openReq(refId) } } : {})}
      />
    </span>
  )
}

export interface CompanyUserTextDeps {
  readonly openRole: (roleId: RoleId, sessionId?: SessionId) => void
  readonly openReq: (sessionId: SessionId, refId: string) => void
}

/** 注册 `userText` 规则与 `conversation.user.text.node` keyed 渲染器。 */
export function registerCompanyUserText(ctx: ClientContext, deps: CompanyUserTextDeps): void {
  ctx.inject(['uiConversation', 'slots'], (scoped) => {
    scoped.effect(
      () => scoped.uiConversation.userText.register(companyRoleUserTextRule),
      'company-pack: userText role rule',
    )
    scoped.effect(
      () => scoped.uiConversation.userText.register(companyReqUserTextRule),
      'company-pack: userText req rule',
    )
    const slotRegistry = scoped.slots as CompanySlotRegistryLike
    scoped.slots.inject('conversation.user.text.node', () => [
      registerCompanySlotEntry(slotRegistry, {
        name: 'conversation.user.text.node',
        key: COMPANY_ROLE_RULE_ID,
        priority: 50,
        inject: (sessionId: SessionId): CompanyRoleRefInjected => ({
          openRole: (roleId: RoleId) => { deps.openRole(roleId, sessionId) },
        }),
      }, CompanyRoleReference),
      registerCompanySlotEntry(slotRegistry, {
        name: 'conversation.user.text.node',
        key: COMPANY_REQ_RULE_ID,
        priority: 50,
        inject: (sessionId: SessionId): CompanyReqRefInjected => ({
          openReq: (refId: string) => { deps.openReq(sessionId, refId) },
        }),
      }, CompanyReqReference),
    ])
  })
}
