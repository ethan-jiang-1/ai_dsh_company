/**
 * `/company-settings` 参数的唯一编解码器（W4）：typed encode ↔ decode，往返保真。
 * host 的 `parseSettingsCommand` 与 client 的 `saveStartup` 都走这里，不再各自拼字符串。
 */
import { isStartupField, type StartupField } from '../startup/startup-settings.ts'

export type SettingsCommand =
  | { readonly kind: 'show' }
  | { readonly kind: 'reset' }
  | { readonly kind: 'pulse'; readonly enabled: boolean }
  | { readonly kind: 'set'; readonly field: StartupField; readonly value: string | null }

export type SettingsCommandErrorCode = 'usage' | 'unknown-field' | 'pulse-usage'

export type ParsedSettingsCommand =
  | SettingsCommand
  | { readonly kind: 'error'; readonly code: SettingsCommandErrorCode; readonly field?: string }

/** 需要 JSON 字符串编码的字面值：会被 host 误读（auto / 空串 / 首尾引号 / 首尾空白）。 */
function needsQuotes(value: string): boolean {
  return value === '' || value === 'auto' || value !== value.trim() || value.startsWith('"') || value.endsWith('"')
}

/** 把 typed 动作编码成 `/company-settings ` 之后的参数串（解析的逆）。 */
export function encodeSettingsCommand(command: SettingsCommand): string {
  switch (command.kind) {
    case 'show': return 'show'
    case 'reset': return 'reset'
    case 'pulse': return command.enabled ? 'pulse on' : 'pulse off'
    case 'set': {
      if (command.value === null) return `set ${command.field} auto`
      return `set ${command.field} ${needsQuotes(command.value) ? JSON.stringify(command.value) : command.value}`
    }
  }
}

/** 解析 `/company-settings ` 之后的参数串（编码的逆；非法输入给结构化错误码，文案归 handler）。 */
export function decodeSettingsCommand(rawInput: string): ParsedSettingsCommand {
  const trimmed = rawInput.trim()
  if (trimmed === '') return { kind: 'show' }
  const head = trimmed.split(/\s+/, 1).join('')
  if (head === 'show') return trimmed === 'show' ? { kind: 'show' } : { kind: 'error', code: 'usage' }
  if (head === 'reset') return trimmed === 'reset' ? { kind: 'reset' } : { kind: 'error', code: 'usage' }
  if (head === 'pulse') {
    const rest = trimmed.slice(head.length).trim()
    if (rest === 'on') return { kind: 'pulse', enabled: true }
    if (rest === 'off') return { kind: 'pulse', enabled: false }
    return { kind: 'error', code: 'pulse-usage' }
  }
  if (head !== 'set') return { kind: 'error', code: 'usage' }
  // `set wiki` 的值是**原始剩余字符串**（wiki 可以带连续空格）；不要 split 后再 join 折叠（BUG-084）。
  const rest = trimmed.slice(head.length).trim()
  const matched = /^(\S+)\s+([\s\S]+)$/.exec(rest)
  if (matched === null) return { kind: 'error', code: 'usage' }
  const field = matched.slice(1, 2).join('')
  if (!isStartupField(field)) {
    return { kind: 'error', code: 'unknown-field', field }
  }
  const raw = matched.slice(2, 3).join('').trim()
  // BUG-1051：宿主侧同样拒绝 \r/\n/\0 控制字符穿透 startup.json。
  if (/[\r\n\u0000]/.test(raw)) return { kind: 'error', code: 'usage' }
  // BUG-1240：双引号包住的 auto 是字面目录名（不是清空哨兵）——client 对字面 auto 会发 "auto"。
  // 2026-12-28：引号值改为 JSON 字符串编码（对称往返；字面 '"auto"' 不再被剥成 'auto'）。
  let value: string | null
  if (raw === 'auto') value = null
  else if (raw.length >= 2 && raw.startsWith('"') && raw.endsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(raw)
      value = typeof parsed === 'string' ? parsed : raw
    } catch { value = raw }
  } else value = raw
  // JSON 解码后仍不得带控制字符（编码只是引号形式，不能绕过 BUG-1051）。
  if (/[\r\n\u0000]/.test(value ?? '')) return { kind: 'error', code: 'usage' }
  return { kind: 'set', field, value }
}
