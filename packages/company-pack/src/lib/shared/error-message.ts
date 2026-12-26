/**
 * 统一从 `unknown` 异常提取可读消息，消灭散落的强制类型断言 `.message`
 * （非 `Error` 抛出物如 string / null / 普通对象不再返回 undefined 或二次抛 TypeError）。
 */
export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}
