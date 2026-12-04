/**
 * 启动策略的松量共享状态（apply 闭包内一份；按钮与面板共用）。
 *
 * 为什么需要它：composer 按钮要显示「现在按什么跑」，而改动发生在右栏面板——
 * 两者不在同一棵组件树里。用一个极小的订阅仓把「读到的设置/选项」共享，面板保存后
 * 按钮当帧就跟着变，不靠轮询。
 */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import {
  EMPTY_STARTUP_OPTIONS,
  EMPTY_STARTUP_SETTINGS,
  type StartupOptions,
  type StartupSettings,
} from '../../lib/startup/startup-settings.ts'

/** 一次读盘的结果。 */
export interface StartupFace {
  /** 是否已经读过盘（未读 = 按钮显示中性文案，不冒充实值）。 */
  readonly loaded: boolean
  readonly settings: StartupSettings
  readonly options: StartupOptions
  /** `'unreadable'` = 选项文件坏/被截断；空集合不能伪装成「内容里没有可选项」。 */
  readonly optionsProblem?: 'unreadable' | null
  /**
   * 设置文件的问题（BUG-297）：`'corrupt' | 'unsupported' | 'unreadable'`。
   * 缺失/空**不是**问题（合法的「全自动」）；问题存在时面板必须说，不冒充 auto。
   */
  readonly settingsProblem?: 'corrupt' | 'unsupported' | 'unreadable' | null
  /** 设置问题落在哪个字段（BUG-314 的字段级诊断；缺省 = 不指明）。 */
  readonly settingsField?: 'productType' | 'deliveryMode' | 'wiki'
}

/** 订阅仓（按 `sessionId` 分仓读取/写入；未传 `sessionId` 时读写默认初始槽）。 */
export interface StartupStore {
  get(sessionId?: SessionId): StartupFace
  getSnapshot(sessionId?: SessionId): StartupFace
  set(next: StartupFace, sessionId?: SessionId): void
  subscribe(listener: () => void): () => void
}

const DEFAULT_FACE: StartupFace = {
  loaded: false,
  settings: EMPTY_STARTUP_SETTINGS,
  options: EMPTY_STARTUP_OPTIONS,
  optionsProblem: null,
}

/** 建一个按会话隔离的仓；`get(sid)` 在该会话未写入前返回初始快照，避免跨会话/工作区串值（BUG-451）。 */
export function createStartupStore(initial: StartupFace = DEFAULT_FACE): StartupStore {
  let defaultFace = initial
  let lastFace = initial
  const bySession = new Map<SessionId, StartupFace>()
  const listeners = new Set<() => void>()
  const read = (sessionId?: SessionId): StartupFace => (
    sessionId === undefined ? lastFace : (bySession.get(sessionId) ?? defaultFace)
  )
  return {
    get: read,
    getSnapshot: read,
    set: (next, sessionId) => {
      lastFace = next
      if (sessionId === undefined) defaultFace = next
      else bySession.set(sessionId, next)
      for (const listener of listeners) listener()
    },
    subscribe: (listener) => {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
  }
}
