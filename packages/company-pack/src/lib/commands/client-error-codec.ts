/**
 * `/company-diagnostics client-error <payload>` 的对称编解码（W4 Command Codec 续）：
 * client 的 error-ring relay 与 host 的 diagnostics 命令共用这一份 URI-encoded JSON 契约，
 * 不再各自 `encodeURIComponent(JSON.stringify(...))` / 手拆。
 */
import { z } from 'zod'

const clientErrorEnvelopeSchema = z.object({
  kind: z.unknown().optional(),
  message: z.unknown().optional(),
  stack: z.unknown().optional(),
  at: z.unknown().optional(),
  href: z.unknown().optional(),
}).loose()

export type ClientErrorKind = 'error' | 'rejection' | 'console'

export interface ClientErrorPayload {
  readonly kind: ClientErrorKind
  readonly message: string
  readonly stack?: string
  readonly at?: number
  readonly href?: string
}

export const CLIENT_ERROR_COMMAND_PREFIX = 'client-error '
export const CLIENT_ERROR_PAYLOAD_MAX_CHARS = 8_000

/** 把 payload 编成 `/company-diagnostics ` 之后的参数串（解析的逆）。 */
export function encodeClientErrorPayload(payload: ClientErrorPayload): string {
  return `${CLIENT_ERROR_COMMAND_PREFIX}${encodeURIComponent(JSON.stringify(payload))}`
}

export type ClientErrorDecodeErrorCode = 'empty' | 'too-long' | 'malformed' | 'not-object' | 'missing-message'

export type DecodedClientErrorPayload =
  | { readonly ok: true; readonly payload: ClientErrorPayload }
  | { readonly ok: false; readonly code: ClientErrorDecodeErrorCode }

const CLIENT_ERROR_KINDS: readonly ClientErrorKind[] = ['error', 'rejection', 'console']

/**
 * 解析 `/company-diagnostics ` 之后的参数串（`client-error <uri-encoded JSON>`）。
 * 只做信封与形状收窄；message/stack/href 的脱敏与截断留给 host handler。
 */
export function decodeClientErrorPayload(rawInput: string): DecodedClientErrorPayload {
  const input = rawInput.trim()
  if (input === CLIENT_ERROR_COMMAND_PREFIX.trim()) return { ok: false, code: 'empty' }
  if (!input.startsWith(CLIENT_ERROR_COMMAND_PREFIX)) return { ok: false, code: 'malformed' }
  const encoded = input.slice(CLIENT_ERROR_COMMAND_PREFIX.length).trim()
  if (encoded === '') return { ok: false, code: 'empty' }
  if (encoded.length > CLIENT_ERROR_PAYLOAD_MAX_CHARS) return { ok: false, code: 'too-long' }
  let raw: unknown
  try {
    raw = JSON.parse(decodeURIComponent(encoded))
  } catch {
    return { ok: false, code: 'malformed' }
  }
  const validated = clientErrorEnvelopeSchema.safeParse(raw)
  if (!validated.success) return { ok: false, code: 'not-object' }
  const source = validated.data
  const kind = CLIENT_ERROR_KINDS.includes(source.kind as ClientErrorKind) ? source.kind as ClientErrorKind : 'error'
  const message = typeof source.message === 'string' ? source.message : ''
  if (message.trim() === '') return { ok: false, code: 'missing-message' }
  return {
    ok: true,
    payload: {
      kind,
      message,
      ...(typeof source.stack === 'string' ? { stack: source.stack } : {}),
      ...(typeof source.at === 'number' ? { at: source.at } : {}),
      ...(typeof source.href === 'string' ? { href: source.href } : {}),
    },
  }
}
