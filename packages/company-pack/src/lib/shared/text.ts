// 纯文本小工具（2026-10-20 审计：presence.ts / attention.ts 各有一份同义 firstText）。
// 零 import、零副作用；只做「首段非空文本的首行」。

/** 消息内容块的最小形状（只取 text 块）。 */
export interface TextBlock {
  readonly type: string
  readonly text?: string
}

function isUnknownArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value)
}

/**
 * 取第一个非空 text 块的首行；取不到给空串（由调用方落「（空）」）。
 * @param content - 消息 content 块。
 * @returns 首行文本或空串。
 */
export function firstText(content: readonly TextBlock[] | undefined | null): string {
  // 部分/旧 wire 可以缺 content；字符串 content 也不是块数组（BUG-242）。
  if (!isUnknownArray(content)) return ''
  for (const rawBlock of content as readonly unknown[]) {
    if (rawBlock === null || typeof rawBlock !== 'object') continue
    const block = rawBlock as { readonly type?: unknown; readonly text?: unknown }
    if (block.type === 'text' && typeof block.text === 'string' && block.text.trim() !== '') {
      // CRLF/孤立 CR 先归一（BUG-361）：`a\r\nb` 的首行不能带 `\r`。
      const normalized = block.text.replace(/\r\n?/g, '\n').trim()
      const nl = normalized.indexOf('\n')
      return (nl === -1 ? normalized : normalized.slice(0, nl)).trim()
    }
  }
  return ''
}

/** 剥离 DSH 会话 ID 固定 `session-` 前缀后再取短串（BUG-390：避免列表统一显示 `session-`）。 */
export function shortSessionId(id: string): string {
  const stripped = id.replace(/^session-/, '')
  return (stripped !== '' ? stripped : id).slice(0, 8)
}

/** 截断长文本到 `max` 个字符；超出补省略号（按码点截断不劈裂代理对，负/零/NaN 返回空串，Infinity 返回原串，BUG-1040/1075）。 */
export function clip(text: string, max: number): string {
  if (Number.isNaN(max) || max <= 0) return ''
  if (!Number.isFinite(max)) return text
  const chars = Array.from(text)
  return chars.length <= max ? text : `${chars.slice(0, max).join('')}…`
}

/** 头 7 成 + 尾 3 成的摘录（保留结论与结尾；由调用方决定是否展示 truncated）。 */
export function clipExcerpt(text: string, max = 1_200): { readonly text: string; readonly truncated: boolean } {
  const chars = Array.from(text)
  if (chars.length <= max) return { text, truncated: false }
  const head = Math.max(1, Math.floor(max * 0.7))
  const tail = Math.max(1, max - head)
  return { text: `${chars.slice(0, head).join('')}\n…\n${chars.slice(-tail).join('')}`, truncated: true }
}
