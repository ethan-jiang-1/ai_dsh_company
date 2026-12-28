/** client 错误对象 → 可读文本（W5/cov 从 client/index.ts 抽出，便于单测）。 */
export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message
  if (typeof error === 'string') return error
  if (typeof error === 'object' && error !== null && 'message' in error && typeof error.message === 'string') {
    return error.message
  }
  try {
    return JSON.stringify(error)
  } catch (error: unknown) {
    // intentional-fallback: non-serializable error value falls back to placeholder
    return error instanceof Error ? error.message : 'unknown error'
  }
}
