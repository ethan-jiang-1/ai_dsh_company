/**
 * 「新会话」no-op 之后把焦点还给 composer（BUG-572，包内降级；vendor 边界见
 * docs/contracts/client-ui.md §3）。
 *
 * 上游 `startSession()` 在当前会话已是空白会话时复用该会话：`dsh.sessions.current` 不变，
 * composer 的焦点 effect 依赖 `sessionId` 因而不重跑；焦点留在按钮上，用户随后的键入被静默
 * 丢弃。公司包在点击「新建会话」后确认「会话没换、焦点仍在按钮」，再把焦点交还 composer。
 *
 * 触发面只认侧栏按钮的无障碍名（从 DSH 自己的 `sidebar` 字典读取，不硬编码文案）；会话 id
 * 变了 = 上游已自行聚焦，本兜底不动。
 */

/** 焦点兜底的判据输入。 */
export interface FocusReturnInput {
  /** 点击前的当前会话 id；无会话 = `undefined`。 */
  readonly sessionBefore: string | undefined
  /** 点击后（下一个宏任务）的当前会话 id。 */
  readonly sessionAfter: string | undefined
  /** 点击后焦点是否仍在触发按钮里。 */
  readonly activeElementIsTrigger: boolean
}

/**
 * 是否把焦点交还 composer：会话没有变化（复用了空白会话）且焦点仍停在按钮上。
 * @param input - 判据输入。
 * @returns 需要兜底聚焦时 `true`。
 */
export function shouldReturnComposerFocus(input: FocusReturnInput): boolean {
  return input.sessionBefore !== undefined
    && input.sessionBefore === input.sessionAfter
    && input.activeElementIsTrigger
}

/** 安装器依赖（全部经公开服务/字典取，测试可换实现）。 */
export interface NewSessionFocusDeps {
  /** 当前侧栏顶部「新建会话」按钮的无障碍名（随语言热切换）。 */
  readonly newSessionLabel: () => string
  /** 工作区行内「在“{name}”中新建会话」按钮的无障碍名模板渲染器（来自 DSH `workspace` 字典 `actions.newSession.aria`，BUG-606）。 */
  readonly workspaceNewSessionLabel?: ((name: string) => string) | undefined
  /** 主视图当前会话 id；无会话返回 `undefined`。 */
  readonly currentSession: () => string | undefined
  /** 把焦点交给该会话的 composer；成功返回 `true`。 */
  readonly focusComposer: (sessionId: string) => boolean
  /** 对应 window（测试注入）。 */
  readonly win?: (Window & typeof globalThis) | undefined
}

const WORKSPACE_NAME_SENTINEL = '\u0000WS_NAME\u0000'

function matchesNewSessionButton(ariaLabel: string, deps: Pick<NewSessionFocusDeps, 'newSessionLabel' | 'workspaceNewSessionLabel'>): boolean {
  if (ariaLabel === '') return false
  const primary = deps.newSessionLabel()
  if (primary !== '' && ariaLabel === primary) return true
  if (deps.workspaceNewSessionLabel === undefined) return false
  const pattern = deps.workspaceNewSessionLabel(WORKSPACE_NAME_SENTINEL)
  const splitAt = pattern.indexOf(WORKSPACE_NAME_SENTINEL)
  if (splitAt === -1) return pattern !== '' && ariaLabel === pattern
  const prefix = pattern.slice(0, splitAt)
  const suffix = pattern.slice(splitAt + WORKSPACE_NAME_SENTINEL.length)
  if (prefix === '' && suffix === '') return false
  return ariaLabel.startsWith(prefix)
    && ariaLabel.endsWith(suffix)
    && ariaLabel.length > prefix.length + suffix.length
}

/**
 * 监听「新建会话」按钮（顶栏主按钮与工作区行内 `+` 按钮）的点击并在 no-op 分支归还焦点。
 * @param doc - 浏览器 document（测试注入）。
 * @param deps - 字典/会话/聚焦依赖。
 * @returns 清理函数。
 */
export function installNewSessionFocusReturn(doc: Document, deps: NewSessionFocusDeps): () => void {
  const win = deps.win ?? doc.defaultView ?? undefined
  let pendingTimer: number | undefined
  let disposed = false
  const onClick = (event: Event): void => {
    if (disposed) return
    const target = event.target
    if (!(target instanceof Element)) return
    const button = target.closest('button[aria-label]')
    if (button === null) return
    const ariaLabel = button.getAttribute('aria-label') ?? ''
    if (!matchesNewSessionButton(ariaLabel, deps)) return
    const before = deps.currentSession()
    const settle = (): void => {
      pendingTimer = undefined
      if (disposed) return
      const after = deps.currentSession()
      const active = doc.activeElement
      const activeElementIsTrigger = active === button || button.contains(active)
      if (!shouldReturnComposerFocus({ sessionBefore: before, sessionAfter: after, activeElementIsTrigger })) return
      if (after === undefined) return
      deps.focusComposer(after)
    }
    if (pendingTimer !== undefined && win !== undefined) {
      win.clearTimeout(pendingTimer)
      pendingTimer = undefined
    }
    if (win === undefined) settle()
    else pendingTimer = win.setTimeout(settle, 0)
  }
  // BUG-606：工作区行内 `+` 按钮的 React onClick 会调用 e.stopPropagation() 防止折叠行，
  // 必须在 capture 阶段监听 click 才能观察到该触发，且 settle 仍经 setTimeout(0) 在上游动作之后判据。
  doc.addEventListener('click', onClick, true)
  return () => {
    disposed = true
    if (pendingTimer !== undefined && win !== undefined) {
      win.clearTimeout(pendingTimer)
      pendingTimer = undefined
    }
    doc.removeEventListener('click', onClick, true)
  }
}
