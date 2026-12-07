/**
 * 右栏打开统一守卫（BUG-393）：全局 `main` 面板（如 HQ）占位时 `sidebarRight.mounted` 为 undefined，
 * 直接调 `openTab`/`openResource` 会抛 `sidebarRight: no session surface is mounted`。
 * 本模块先触发 `returnToMain()` 切回会话，若 `mounted` 在当前 tick 尚未就绪，则一次性订阅
 * `mounted` 变化（附超时清理）直到主会话面重新挂载后再执行右栏操作。
 */

export interface MountedSurfaceSnapshot {
  readonly getSnapshot: () => string | undefined
  readonly subscribe: (listener: () => void) => () => void
}

export interface SidebarRightSurfaceLike {
  readonly mounted?: MountedSurfaceSnapshot | undefined
}

const SURFACE_WAIT_TIMEOUT_MS = 1_500

export type SessionSurfaceOutcome =
  | { readonly ok: true }
  | { readonly ok: false; readonly error: unknown }

/** 先切回会话主区并在 `sidebarRight.mounted` 就绪后执行动作；异常与挂载超时走 `onError` 并通过返回 Promise 兑现。 */
export function openOnSessionSurface(
  sidebarRight: SidebarRightSurfaceLike,
  returnToMain: (() => void) | undefined,
  action: () => void,
  onError?: (error: unknown) => void,
  onSuccess?: () => void,
): Promise<SessionSurfaceOutcome> {
  const run = (): SessionSurfaceOutcome => {
    try {
      action()
    } catch (error) {
      onError?.(error)
      return { ok: false, error }
    }
    onSuccess?.()
    return { ok: true }
  }
  const mounted = sidebarRight.mounted
  if (mounted === undefined || mounted.getSnapshot() !== undefined) {
    returnToMain?.()
    return Promise.resolve(run())
  }
  returnToMain?.()
  if (mounted.getSnapshot() !== undefined) {
    return Promise.resolve(run())
  }
  return new Promise<SessionSurfaceOutcome>((resolve) => {
    let done = false
    let unsubscribe = (): void => {}
    let timer: ReturnType<typeof setTimeout> | undefined = undefined
    const cleanup = (): boolean => {
      if (done) return false
      done = true
      unsubscribe()
      if (timer !== undefined) clearTimeout(timer)
      return true
    }
    unsubscribe = mounted.subscribe(() => {
      if (mounted.getSnapshot() === undefined) return
      if (cleanup()) resolve(run())
    })
    if (mounted.getSnapshot() !== undefined) {
      cleanup()
      resolve(run())
      return
    }
    timer = setTimeout(() => {
      cleanup()
      const timeoutError = new Error('sidebarRight: session surface mount timeout')
      onError?.(timeoutError)
      resolve({ ok: false, error: timeoutError })
    }, SURFACE_WAIT_TIMEOUT_MS)
  })
}

/** 可选挂载 `layout.selectPanel(null)` 回调，供跨表面导航切回会话主区；缺失或卸载 `layout` 时安全降级。 */
export function trackReturnToMain(ctx: {
  inject?(deps: readonly string[], callback: (scoped: unknown) => void): unknown
}): () => void {
  let selectNull: (() => void) | undefined
  ctx.inject?.(['layout'], (scoped) => {
    const carrier = scoped as {
      readonly layout?: { readonly selectPanel?: (panel: null) => void }
      readonly effect?: (fn: () => () => void) => unknown
    } | undefined
    const layout = carrier?.layout
    if (layout !== undefined && typeof layout.selectPanel === 'function') {
      const boundLayout = layout
      const fn = (): void => {
        if (typeof boundLayout.selectPanel === 'function') boundLayout.selectPanel(null)
      }
      selectNull = fn
      carrier?.effect?.(() => () => {
        if (selectNull === fn) selectNull = undefined
      })
    }
  })
  return () => { selectNull?.() }
}
