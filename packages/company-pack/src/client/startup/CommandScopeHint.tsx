/**
 * composer 工具栏上的「命令需要先开始会话」提示（槽 `conversation.input.left`，排在策略按钮之后）。
 *
 * 为什么存在（BUG-290）：会话还没开始时（落地页），斜杠命令的**结果无处可落**——host 侧 handler
 * 实测被调用并返回了文案，但 client 只把它渲染进已打开会话的 transcript，于是「敲了没反应、草稿却被
 * 清空」。丢点在 vendor 的 composer/transcript 面（已记上游提案）。
 *
 * 管理者减重判据（2026-12-04）：消费 DSH 原生标准 `useInput(s => s.draft)`，**常态彻底隐身**，
 * 仅当 `blank === true` 且用户在输入框真的键入 `/` 开头时轻声浮现提醒（日常白纸零黑话 + 完整守住 BUG-290）。
 */
import { useEffect, useState, type ReactNode } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { InjectFace, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import { COMPANY_NS, type CompanyT } from '../locales.ts'
import { isEmbeddedWorkshopSession, subscribeEmbeddedWorkshopSessions } from '../contract/workshop-sessions.ts'
import { registerCompanySlot, withCompanySessionGuard } from '../contract/company-slot-register.ts'
import { cx } from '../contract/cx.ts'
import s from './CommandScopeHint.module.css'

/** 会话列表的快照面（与 RoleBadge 同款：`sessions.list` 的 subscribe/getSnapshot）。 */
export interface SessionListFace {
  readonly subscribe: (listener: () => void) => () => void
  readonly getSnapshot: () => { readonly byId: Record<string, { readonly blank?: boolean } | undefined> }
}

/** 注入面：会话 id + 会话列表快照（`t` 由 `locale: COMPANY_NS` 响应式注入，禁静态覆盖）。 */
export interface CommandScopeHintFace {
  readonly sessionId: SessionId
  readonly list: SessionListFace
}

/** `t` 由槽位 `locale: COMPANY_NS` 响应式注入；`useInput` 由 DSH 原生槽位注入。 */
export type CommandScopeHintProps =
  InjectFace<CommandScopeHintFace>
  & { readonly t: CompanyT }
  & Partial<Pick<PropsRuntime<'conversation.input.left'>, 'useInput'>>

function emptyDraftHook(sel: (s: { readonly draft: string }) => string): string {
  return sel({ draft: '' })
}

/**
 * 会话还没开始且用户真的敲下 `/` 开头时，才提示「斜杠命令要等会话开始才回话」。
 * @param props - 会话 id、会话列表快照面、DSH 原生 `useInput` 与人话表。
 * @returns 提示元素；非空白、未敲 `/` 或内嵌工坊时返回 null。
 */
export function CommandScopeHint(props: CommandScopeHintProps): ReactNode {
  const { sessionId, list, useInput } = props
  const [blank, setBlank] = useState(() => list.getSnapshot().byId[sessionId]?.blank === true)
  const [embedded, setEmbedded] = useState(() => isEmbeddedWorkshopSession(sessionId))
  const readInput = typeof useInput === 'function' ? useInput : emptyDraftHook
  const draft = readInput(s => s.draft)
  useEffect(() => {
    setBlank(list.getSnapshot().byId[sessionId]?.blank === true)
    return list.subscribe(() => {
      setBlank(list.getSnapshot().byId[sessionId]?.blank === true)
    })
  }, [list, sessionId])
  useEffect(() => {
    setEmbedded(isEmbeddedWorkshopSession(sessionId))
    return subscribeEmbeddedWorkshopSessions(() => {
      setEmbedded(isEmbeddedWorkshopSession(sessionId))
    })
  }, [sessionId])
  if (embedded || !blank || !draft.trimStart().startsWith('/')) return null
  return (
    <span className={cx(s['wk-command-scope-hint'])} role="status" title={props.t('command.scopeHint.tooltip')}>
      {props.t('command.scopeHint')}
    </span>
  )
}


/** 注册处最小面（与真实 scoped context 结构相容）。 */
export interface CommandScopeHintScope {
  readonly slots: {
    inject: (name: 'conversation.input.left', register: () => () => void) => void
    register: (definition: { name: 'conversation.input.left'; id: string; order: number; locale: typeof COMPANY_NS; inject: (sessionId: string) => unknown }, component: unknown) => () => void
  }
}

/**
 * 把提示挂到 composer 槽（`conversation.input.left`，排在策略按钮之后）。
 * 为什么单独成函数：这段注册住在 `client/index.ts` 的注入闭包里，那条闭包在单测里不执行——
 * 搬到这里才有判据（`tests/client/startup/command-scope-hint.spec.ts` 直接调它）。
 * @param scope - 已注入 `slots` 的 scoped context。
 * @param list - 会话列表快照面（`sessions.list`）——组件靠它判断会话是否 `blank`。
 */
const GuardedCommandScopeHint = withCompanySessionGuard(CommandScopeHint)

export function registerCommandScopeHint(scope: CommandScopeHintScope, list: SessionListFace): void {
  registerCompanySlot(
    scope.slots,
    {
      name: 'conversation.input.left',
      id: 'company-command-scope',
      order: 11,
      // `list` 必须是**真实**的会话列表快照面：写死 undefined 会让组件在渲染期崩（BUG-293），
      // 而只断言 id/order 的单测看不出来——判据要渲染这个 inject 的真实产物。
      inject: (sessionId: string) => ({ sessionId, list }),
    },
    GuardedCommandScopeHint,
  )
}
