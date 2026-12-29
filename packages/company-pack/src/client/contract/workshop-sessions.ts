/**
 * 总部内嵌培养工坊会话登记簿（BUG-393）：
 * 用于识别正在 HQ 右半侧内嵌 `conversation.content` 运行的培养会话，
 * 使外围会话 Chrome（`MotionCommandDock` / `CommandScopeHint` / `StrategyButton`）
 * 自动让位，不把顶层推进检查与策略控件挤进窄内嵌框。
 */
import { useEffect, useState } from 'react'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { en, zh } from '../locales.ts'
import { UPSTREAM_DOM_ANCHORS } from './dom-anchors.ts'
import { warnUnlessStorageBlocked } from '../../lib/shared/error-message.ts'

const WORKSHOP_TITLE_PREFIXES: readonly string[] = [
  zh['hq.cultivationSessionPrefix'],
  en['hq.cultivationSessionPrefix'],
]
const WORKSHOP_HIDE_STYLE_ID = 'wk-hidden-workshop-rows'

const embeddedWorkshopSessions = new Map<string, number>()
const workshopListeners = new Set<() => void>()

function notifyWorkshopListeners(): void {
  for (const listener of Array.from(workshopListeners)) listener()
}

/** 根据持久化标题识别 HQ 培养工坊会话（跨重载/清 localStorage 仍可靠，BUG-449）。 */
export function isWorkshopSessionTitle(title: unknown): boolean {
  if (typeof title !== 'string' || title === '') return false
  return WORKSHOP_TITLE_PREFIXES.some(prefix => title.startsWith(prefix))
}

function escapeAttrValue(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')
}

const hiddenWorkshopOwners = new Map<string, readonly string[]>()

function documentTarget(doc: { readonly head?: Element | null; readonly documentElement?: Element | null }): Element | null | undefined {
  return doc.head ?? doc.documentElement
}

function renderHiddenWorkshopStyle(): void {
  if (typeof document === 'undefined') return
  const head = documentTarget(document)
  if (!head) return
  const merged = new Set<string>()
  for (const ids of hiddenWorkshopOwners.values()) {
    for (const id of ids) {
      const normalized = id.trim()
      if (normalized !== '') merged.add(normalized)
    }
  }
  const unique = [...merged].sort()
  const existing = document.getElementById(WORKSHOP_HIDE_STYLE_ID)
  if (unique.length === 0) {
    existing?.remove()
    return
  }
  const rules = unique
    .map(id => `[${UPSTREAM_DOM_ANCHORS.rowKey}="session:${escapeAttrValue(id)}"] { display: none; }`)
    .join('\n')
  if (existing !== null) {
    if (existing.textContent !== rules) existing.textContent = rules
    return
  }
  const style = document.createElement('style')
  style.id = WORKSHOP_HIDE_STYLE_ID
  style.textContent = rules
  head.append(style)
}

/** 从 localStorage 读取已知 HQ 培养工坊 sessionId（供关闭 HQ 卸载后根生命周期样式继续隐藏，BUG-449）。 */
export function readStoredWorkshopSessionIds(): readonly string[] {
  const out: string[] = []
  try {
    if (typeof localStorage === 'undefined') return []
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i)
      if (key === null || !key.startsWith('dsh-company-hq-cultivation:')) continue
      const val = localStorage.getItem(key)
      if (val !== null && val.trim() !== '') out.push(val.trim())
    }
  } catch (error: unknown) {
    // intentional-fallback: sandboxed localStorage 不可读时仅依会话标题识别
    warnUnlessStorageBlocked('company:workshop-sessions', error)
  }
  return out
}

/** 按 owner 分片同步隐藏左侧栏中的培养工坊会话行（BUG-449），任一 owner 卸载不误删另一 owner 持有的样式。 */
export function syncHiddenWorkshopSidebarRows(ids: Iterable<string>, owner = 'hq'): void {
  const unique = [...new Set([...ids].map(id => id.trim()).filter(id => id !== ''))]
  if (unique.length === 0) {
    hiddenWorkshopOwners.delete(owner)
  } else {
    hiddenWorkshopOwners.set(owner, unique)
  }
  renderHiddenWorkshopStyle()
}

/** 卸载时清理指定 owner 的隐藏条目；仅所有 owner 都为空时移除 `<style>` 节点。 */
export function clearHiddenWorkshopSidebarRows(owner = 'hq'): void {
  hiddenWorkshopOwners.delete(owner)
  renderHiddenWorkshopStyle()
}

/** 登记/注销某个 HQ 内嵌培养工坊正在挂载的 sessionId（引用计数防双挂早删）。 */
export function registerEmbeddedWorkshopSession(sessionId: SessionId): () => void {
  const key = String(sessionId)
  const prev = embeddedWorkshopSessions.get(key) ?? 0
  embeddedWorkshopSessions.set(key, prev + 1)
  if (prev === 0) notifyWorkshopListeners()
  let released = false
  return () => {
    if (released) return
    released = true
    const current = embeddedWorkshopSessions.get(key) ?? 0
    if (current <= 1) {
      if (embeddedWorkshopSessions.delete(key)) notifyWorkshopListeners()
    } else {
      embeddedWorkshopSessions.set(key, current - 1)
    }
  }
}

/** 订阅 HQ 内嵌培养工坊会话集合变更，供槽装饰组件响应式重渲染。 */
export function subscribeEmbeddedWorkshopSessions(listener: () => void): () => void {
  workshopListeners.add(listener)
  return () => { workshopListeners.delete(listener) }
}

/** 判断某 sessionId 当前是否作为 HQ 内嵌培养工坊运行。 */
export function isEmbeddedWorkshopSession(sessionId: SessionId | undefined): boolean {
  if (sessionId === undefined) return false
  return (embeddedWorkshopSessions.get(String(sessionId)) ?? 0) > 0
}

/** 响应式订阅某 sessionId 是否作为 HQ 内嵌培养工坊挂载。 */
export function useIsEmbeddedWorkshop(sessionId: SessionId | undefined): boolean {
  const [embedded, setEmbedded] = useState(() => isEmbeddedWorkshopSession(sessionId))
  useEffect(() => {
    setEmbedded(isEmbeddedWorkshopSession(sessionId))
    return subscribeEmbeddedWorkshopSessions(() => {
      setEmbedded(isEmbeddedWorkshopSession(sessionId))
    })
  }, [sessionId])
  return embedded
}
