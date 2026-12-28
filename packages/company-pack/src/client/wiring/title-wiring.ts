/** 窗口标题 + 角色色条（W5 从 client/index.ts 抽出，行为不变）。 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { COMPANY_NS } from '../locales.ts'
import { applyTitleSnapshot, titleUpdateFor } from './title-state.ts'
import { ROLE_SHORT, readPresetOf, sessionTitleOf } from '../contract/RoleBadge.tsx'
import { clearConversationPaneRoles, syncConversationPaneRole } from '../contract/pane-role.ts'
import { conversationPanes, UPSTREAM_DOM_ANCHORS } from '../contract/dom-anchors.ts'
import {
  clearHiddenWorkshopSidebarRows,
  isWorkshopSessionTitle,
  readStoredWorkshopSessionIds,
  syncHiddenWorkshopSidebarRows,
} from '../contract/workshop-sessions.ts'

/** 从 `sessions.list` 快照中取当前主视图会话（无 mainView 保留时返回 undefined）。 */
export function mainViewSession<T extends { readonly retainedBy?: { readonly mainView?: number } }>(
  byId: Readonly<Record<string, T | undefined>>,
): T | undefined {
  return Object.values(byId).find((s): s is T => s !== undefined && (s.retainedBy?.mainView ?? 0) > 0)
}

const DEV_TITLE_PREFIX_RE = /^(\[dev:[^\]]+\])\s*/u

function stripDevTitlePrefix(title: string): string {
  return title.replace(DEV_TITLE_PREFIX_RE, '')
}

function formatWithDevTitlePrefix(currentTitle: string, bareTitle: string): string {
  const m = DEV_TITLE_PREFIX_RE.exec(currentTitle)
  if (m === null) return bareTitle
  const prefix = m[1] ?? ''
  return bareTitle === '' ? prefix : `${prefix} ${bareTitle}`
}

export function registerTitle(ctx: ClientContext): void {
  // 角色身份 UX · C 段：窗口标题带角色 + 整窗角色色条（2026-09-26 立，提案 §五 C）。
  // vendor 的 DocumentTitle 只在 activePanelId===null 时显示会话标题（用户真实用法下不可靠，
  // 实测"压根儿找不到变化"）⇒ 本效果无条件接管标题：始终「【角色】会话标题」；
  // 并把当前角色写到 :root[data-wk-role] 供 CSS 顶部色条使用。
  // 数据 = 上游 agentPreset 投影（A 段已验）+ 会话列表标题；订阅快照，无轮询。
  ctx.inject(['sessions'], (scoped) => {
    const tCompany = ctx.locale.bind(COMPANY_NS)
    let triggerUpdate: (() => void) | undefined
    scoped.effect(() => {
      const list = scoped.sessions.list
      const baseTitle = stripDevTitlePrefix(typeof document !== 'undefined' ? document.title : '')
      const tracker = applyTitleSnapshot(baseTitle)
      let desiredTitle: string | undefined
      let reapplying = false
      const writeTitle = (next: string): void => {
        if (typeof document === 'undefined') return
        const target = formatWithDevTitlePrefix(document.title, next)
        if (document.title === target) return
        reapplying = true
        try {
          document.title = target
        } finally {
          reapplying = false
        }
      }
      const update = (): void => {
        const state = list.getSnapshot()
        const current = mainViewSession(state.byId)
        const preset = current === undefined ? null : readPresetOf(list, current.id)
        const rawUpdate = titleUpdateFor({ current, preset, roleShort: ROLE_SHORT, titleOf: sessionTitleOf, t: tCompany })
        const result = tracker.apply(rawUpdate)
        desiredTitle = rawUpdate.title !== undefined ? result.title : undefined
        if (result.title !== undefined) writeTitle(result.title)
        const root = document.documentElement
        if (result.role === undefined) delete root.dataset.wkRole
        else root.dataset.wkRole = result.role
        // 按单个会话面板同步 data-company-role，避免全局 :root[data-wk-role] 污染分屏 standard 会话（BUG-587）。
        for (const el of conversationPanes(document)) {
          const sid = el.getAttribute(UPSTREAM_DOM_ANCHORS.conversationSession)
          if (sid !== null && sid !== '') {
            syncConversationPaneRole(sid, readPresetOf(list, sid as SessionId), document)
          }
        }
        const workshopIds: string[] = [...readStoredWorkshopSessionIds()]
        for (const [id, entry] of Object.entries(state.byId) as ReadonlyArray<
          [string, { readonly title?: string; readonly displayTitle?: string } | undefined]
        >) {
          if (entry !== undefined && (isWorkshopSessionTitle(entry.title) || isWorkshopSessionTitle(entry.displayTitle))) {
            workshopIds.push(id)
          }
        }
        syncHiddenWorkshopSidebarRows(workshopIds, 'title')
      }
      triggerUpdate = update
      update()
      const hasHead = (doc: { readonly head?: unknown }): boolean => doc.head !== null && doc.head !== undefined
      const observer = typeof MutationObserver !== 'undefined' && typeof document !== 'undefined' && hasHead(document)
        ? new MutationObserver(() => {
          if (!reapplying && desiredTitle !== undefined && stripDevTitlePrefix(document.title) !== desiredTitle) {
            writeTitle(desiredTitle)
          }
        })
        : null
      observer?.observe(document.head, { childList: true, characterData: true, subtree: true })
      const offList = list.subscribe(update)
      const offLocale = ctx.on('locale/change', update)
      return () => {
        triggerUpdate = undefined
        observer?.disconnect()
        observer?.takeRecords()
        offList()
        offLocale()
        desiredTitle = undefined
        const reset = tracker.apply({})
        if (reset.title !== undefined) writeTitle(reset.title)
        if (typeof document !== 'undefined') delete document.documentElement.dataset.wkRole
        clearConversationPaneRoles()
        clearHiddenWorkshopSidebarRows('title')
      }
    })
    scoped.inject(['layout'], (withLayout) => {
      withLayout.effect(() => {
        const off = withLayout.layout.panelInfo.subscribe(() => triggerUpdate?.())
        triggerUpdate?.()
        return off
      })
    })
  })
}

