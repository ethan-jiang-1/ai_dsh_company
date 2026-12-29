/**
 * 多实例探活横幅（卡②，2026-10-10 用户拍板：警告横幅）：同一浏览器的多个观察窗实例
 * 共享 localStorage——心跳互见即并存。并存 + 同写共享盘 = 静默互踩（E2 实证）⇒ 明确告知。
 * 检测面 = 同浏览器标签页（跨浏览器实例不在此列，已知边界，卡②已登记）。
 */

import { z } from 'zod'
import { zh, type CompanyT } from '../locales.ts'
import { warnUnlessStorageBlocked, warnUnlessSyntaxError } from '../../lib/shared/error-message.ts'

const heartbeatMapSchema = z.record(z.string(), z.unknown())

export const HEARTBEAT_KEY = 'dsh-company-pack/instances/v1'
const KEY = HEARTBEAT_KEY
const STALE_MS = 20_000
/** 允许的时钟偏差：超过 now + SKEW 的心跳视为「不存在」（时钟回拨/换机残留），不告警（BUG-364）。 */
const SKEW_MS = 5_000
const BANNER_ID = 'dsh-instance-guard-banner'

const fallbackWarning = (count: number): string =>
  zh['instanceGuard.warning'].replace('{count}', String(count))

/** 纯判据：心跳簿里是否有别人（非 selfId）的新鲜（<20s）心跳。有 ⇒ 返回横幅文案。 */
export function shouldWarn(raw: string | null, now: number, selfId: string, t?: CompanyT): string | null {
  let parsed: unknown = {}
  try {
    parsed = raw ? JSON.parse(raw) : {}
  } catch (error: unknown) {
    // intentional-fallback: corrupt heartbeat JSON treated as absent
    warnUnlessSyntaxError('company:instance-guard parse', error)
    return null
  }
  // BUG-989：合法 JSON `"null"` / 数组 / 原始值不是对象，不得抛 TypeError 阻断启动。
  const validated = heartbeatMapSchema.safeParse(parsed)
  if (!validated.success) return null
  const beats = validated.data
  // 双边窗口：既不能太旧，也不能来自未来（负年龄不是新鲜，BUG-364）。
  const others = Object.entries(beats).filter(([id, ts]) => id !== selfId
    && typeof ts === 'number' && Number.isFinite(ts)
    && ts <= now + SKEW_MS && now - ts < STALE_MS)
  if (others.length === 0) return null
  return t ? t('instanceGuard.warning', { count: others.length }) : fallbackWarning(others.length)
}

function writeBeat(selfId: string): void {
  try {
    const win = window
    const now = Date.now()
    const beats: Record<string, number> = {}
    try {
      const validated = heartbeatMapSchema.safeParse(JSON.parse(win.localStorage.getItem(KEY) ?? '{}'))
      if (validated.success) {
        for (const [id, ts] of Object.entries(validated.data)) {
          if (id !== selfId && typeof ts === 'number' && Number.isFinite(ts) && ts <= now + SKEW_MS && now - ts < STALE_MS) {
            beats[id] = ts
          }
        }
      }
    } catch (error: unknown) {
      // intentional-fallback: reset corrupt heartbeat store
      warnUnlessSyntaxError('company:instance-guard read', error)
    }
    beats[selfId] = now
    win.localStorage.setItem(KEY, JSON.stringify(beats))
  } catch (error: unknown) {
    // intentional-fallback: localStorage 不可用（隐私模式等）探活退场
    warnUnlessStorageBlocked('company:instance-guard write', error)
  }
}

function upsertBanner(doc: Document, message: string): void {
  let el = doc.getElementById(BANNER_ID)
  if (el === null) {
    el = doc.createElement('div')
    el.id = BANNER_ID
    el.setAttribute('role', 'status')
    // 位置 / 对比度 / 层级全部由 global.css 的 #dsh-instance-guard-banner 令牌规则承担（BUG-551）：
    // 内联旧令牌对比度仅 2.75:1 且 top:0 物理遮挡侧栏开关与品牌栏。
    doc.body.appendChild(el)
  }
  el.textContent = message
}

function removeBanner(doc: Document): void {
  doc.getElementById(BANNER_ID)?.remove()
}

/** 启动探活：心跳每 5s 一跳、判据每 10s 一查；支持语言热切换即时重译（BUG-397）。 */
export function startInstanceGuard(
  doc: Document = document,
  t?: CompanyT,
  subscribeLocale?: (onChange: () => void) => () => void,
): () => void {
  const selfId = `tab-${Math.random().toString(36).slice(2, 10)}`
  writeBeat(selfId)
  const beatTimer = window.setInterval(() => { writeBeat(selfId) }, 5_000)
  const check = () => {
    let raw: string | null = null
    try {
      const view = doc.defaultView
      const storage = view?.localStorage as { getItem?(key: string): string | null } | undefined
      raw = storage?.getItem?.(KEY) ?? null
    } catch {
      // BUG-1255：受限 iframe / 隐私模式下 localStorage getter 或 getItem 会抛 SecurityError；
      // 与 writeBeat 同款降级：按「无 storage」处理（不警告、不抛）。
      raw = null
    }
    const message = shouldWarn(raw, Date.now(), selfId, t)
    if (message === null) {
      removeBanner(doc)
    } else {
      upsertBanner(doc, message)
    }
  }
  check()
  const checkTimer = window.setInterval(check, 10_000)
  const offLocale = subscribeLocale?.(check)
  const onUnload = () => {
    try {
      const win = window
      const validated = heartbeatMapSchema.safeParse(JSON.parse(win.localStorage.getItem(KEY) ?? '{}'))
      if (!validated.success) return
      const parsed = validated.data
      Reflect.deleteProperty(parsed, selfId)
      win.localStorage.setItem(KEY, JSON.stringify(parsed))
    } catch (error: unknown) {
      // intentional-fallback: localStorage 不可用卸载清理退场
      warnUnlessStorageBlocked('company:instance-guard unload', error)
    }
  }
  win()?.addEventListener('beforeunload', onUnload)
  return () => {
    window.clearInterval(beatTimer)
    window.clearInterval(checkTimer)
    offLocale?.()
    win()?.removeEventListener('beforeunload', onUnload)
    onUnload()
    removeBanner(doc)
  }
}

function win(): Window | null {
  return typeof window === 'undefined' ? null : window
}
