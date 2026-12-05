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
  /** 当前侧栏「新建会话」按钮的无障碍名（随语言热切换）。 */
  readonly newSessionLabel: () => string
  /** 主视图当前会话 id；无会话返回 `undefined`。 */
  readonly currentSession: () => string | undefined
  /** 把焦点交给该会话的 composer；成功返回 `true`。 */
  readonly focusComposer: (sessionId: string) => boolean
  /** 对应 window（测试注入）。 */
  readonly win?: (Window & typeof globalThis) | undefined
}

/**
 * 监听「新建会话」按钮的点击并在 no-op 分支归还焦点。
 * @param doc - 浏览器 document（测试注入）。
 * @param deps - 字典/会话/聚焦依赖。
 * @returns 清理函数。
 */
export function installNewSessionFocusReturn(doc: Document, deps: NewSessionFocusDeps): () => void {
  const win = deps.win ?? doc.defaultView ?? undefined
  const onClick = (event: Event): void => {
    const target = event.target
    if (!(target instanceof Element)) return
    const button = target.closest('button[aria-label]')
    if (button === null) return
    const label = deps.newSessionLabel()
    if (label === '' || button.getAttribute('aria-label') !== label) return
    const before = deps.currentSession()
    const settle = (): void => {
      const after = deps.currentSession()
      const active = doc.activeElement
      const activeElementIsTrigger = active === button || button.contains(active)
      if (!shouldReturnComposerFocus({ sessionBefore: before, sessionAfter: after, activeElementIsTrigger })) return
      if (after === undefined) return
      deps.focusComposer(after)
    }
    if (win === undefined) settle()
    else win.setTimeout(settle, 0)
  }
  doc.addEventListener('click', onClick)
  return () => { doc.removeEventListener('click', onClick) }
}
