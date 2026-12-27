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
