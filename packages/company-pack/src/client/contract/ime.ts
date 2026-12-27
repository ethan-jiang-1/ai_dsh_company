/**
 * Structural keyboard event shape for IME composition detection.
 *
 * Keeps `keyCode?: number` on a local structural interface so call sites handle
 * legacy browsers that omit `isComposing` without per-site `@deprecated` lint suppressions.
 */
export interface KeyboardImeEventLike {
  readonly isComposing?: boolean
  readonly keyCode?: number
  readonly nativeEvent?: {
    readonly isComposing?: boolean
    readonly keyCode?: number
  }
}

/** Return true when a keyboard event fired during an active IME composition session. */
export function isImeComposing(event: KeyboardImeEventLike): boolean {
  return event.nativeEvent?.isComposing === true
    || event.isComposing === true
    || event.keyCode === 229
    || event.nativeEvent?.keyCode === 229
}
