/**
 * 统一从 `unknown` 异常提取可读消息，消灭散落的强制类型断言 `.message`
 * （非 `Error` 抛出物如 string / null / 普通对象不再返回 undefined 或二次抛 TypeError）。
 */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/** 识别标准的 AbortError / 取消异常（host 与 client 双面通用，零 Node 依赖）。 */
export function isAbortError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const name: unknown = Reflect.get(error, 'name')
  if (name === 'AbortError') return true
  const code: unknown = Reflect.get(error, 'code')
  return code === 'ABORT_ERR'
}

/** 识别可预期的文件/路径缺失错误码（ENOENT / ENOTDIR；host 与 client 双面通用）。 */
export function isMissingFileError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const code: unknown = Reflect.get(error, 'code')
  return code === 'ENOENT' || code === 'ENOTDIR'
}

/** 识别浏览器存储权限/配额异常（SecurityError / QuotaExceededError；双面通用）。 */
export function isStorageAccessError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  const name: unknown = Reflect.get(error, 'name')
  return name === 'SecurityError' || name === 'QuotaExceededError'
}

function emitWarn(scope: string, error: unknown, warn?: (msg: string) => void): void {
  const message = `[${scope}] ${errorMessage(error)}`
  if (warn !== undefined) {
    warn(message)
  } else {
    console.warn(message)
  }
}

/** 仅在非缺失文件异常（排除 ENOENT/ENOTDIR）时记录告警。 */
export function warnUnlessMissingFile(scope: string, error: unknown, warn?: (msg: string) => void): void {
  if (!isMissingFileError(error)) emitWarn(scope, error, warn)
}

/** 仅在非取消异常（排除 AbortError/ABORT_ERR）时记录告警。 */
export function warnUnlessAbort(scope: string, error: unknown, warn?: (msg: string) => void): void {
  if (!isAbortError(error)) emitWarn(scope, error, warn)
}

/** 仅在非浏览器存储拒绝/配额满时记录告警。 */
export function warnUnlessStorageBlocked(scope: string, error: unknown, warn?: (msg: string) => void): void {
  if (!isStorageAccessError(error)) emitWarn(scope, error, warn)
}

/** 仅在非 SyntaxError 且非存储拒绝/配额满时记录告警。 */
export function warnUnlessParseOrStorageError(scope: string, error: unknown, warn?: (msg: string) => void): void {
  if (!(error instanceof SyntaxError) && !isStorageAccessError(error)) emitWarn(scope, error, warn)
}

/** 仅在非 SyntaxError 时记录告警（用于容错解析非 JSON 历史文本）。 */
export function warnUnlessSyntaxError(scope: string, error: unknown, warn?: (msg: string) => void): void {
  if (!(error instanceof SyntaxError)) emitWarn(scope, error, warn)
}

/** 纯解析器守卫：除 SyntaxError 外一律重新抛出，避免吞掉编程错误。 */
export function rethrowUnlessSyntaxError(error: unknown): void {
  if (!(error instanceof SyntaxError)) throw error
}

/** 纯解码+解析守卫：除 SyntaxError 与 URIError 外一律重新抛出。 */
export function rethrowUnlessParseError(error: unknown): void {
  if (!(error instanceof SyntaxError) && !(error instanceof URIError)) throw error
}

/** 仅在非 SyntaxError 且非缺失文件异常（排除 ENOENT/ENOTDIR）时记录告警。 */
export function warnUnlessParseOrMissingFile(scope: string, error: unknown, warn?: (msg: string) => void): void {
  if (!(error instanceof SyntaxError) && !isMissingFileError(error)) emitWarn(scope, error, warn)
}

/** 仅在非锁竞争（EEXIST）且非缺失文件异常时记录告警。 */
export function warnUnlessLockContention(scope: string, error: unknown, warn?: (msg: string) => void): void {
  if (isMissingFileError(error)) return
  const code: unknown = typeof error === 'object' && error !== null ? Reflect.get(error, 'code') : undefined
  if (code !== 'EEXIST') emitWarn(scope, error, warn)
}
