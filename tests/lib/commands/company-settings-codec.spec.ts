import { describe, expect, it } from 'vitest'
import {
  decodeSettingsCommand,
  encodeSettingsCommand,
  type SettingsCommand,
} from '../../../packages/company-pack/src/lib/commands/company-settings-codec.ts'
import { STARTUP_FIELDS } from '../../../packages/company-pack/src/lib/startup/startup-settings.ts'

describe('company-settings codec (W4 typed symmetric encode/decode)', () => {
  it('encode → decode 往返保真：所有字段 × 引号/空白/auto/空串字面值', () => {
    const values = ['', 'auto', '"auto"', ' a ', 'x y', 'a"b', 'x\\', 'a  b', 'plain', '中文 路径', '-', 'a\tb']
    for (const field of STARTUP_FIELDS) {
      for (const value of values) {
        const command: SettingsCommand = { kind: 'set', field, value }
        expect(decodeSettingsCommand(encodeSettingsCommand(command)), `${field}=${JSON.stringify(value)}`).toEqual(command)
      }
    }
    const commands: SettingsCommand[] = [
      { kind: 'show' },
      { kind: 'reset' },
      { kind: 'pulse', enabled: true },
      { kind: 'pulse', enabled: false },
      { kind: 'set', field: 'wiki', value: null },
    ]
    for (const command of commands) expect(decodeSettingsCommand(encodeSettingsCommand(command))).toEqual(command)
  })

  it('随机属性：合法值往返恒等；含控制字符的值 encode 后 decode fail-closed', () => {
    let seed = 0x2f6e2b1
    const rand = (): number => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff
      return seed
    }
    const alphabet = ['a', 'b', ' ', '"', '\\', '\t', '中', '-', '0']
    for (let i = 0; i < 200; i += 1) {
      let value = ''
      const len = rand() % 12
      for (let j = 0; j < len; j += 1) value += alphabet[rand() % alphabet.length] ?? ''
      const command: SettingsCommand = { kind: 'set', field: 'wiki', value }
      expect(decodeSettingsCommand(encodeSettingsCommand(command))).toEqual(command)
    }
    for (const bad of ['a\nb', 'a\rb', 'a\u0000b']) {
      const decoded = decodeSettingsCommand(encodeSettingsCommand({ kind: 'set', field: 'wiki', value: bad }))
      expect(decoded.kind).toBe('error')
    }
    // malformed quoted JSON falls back to raw string; JSON-escaped newline still blocked
    expect(decodeSettingsCommand('set wiki "unclosed')).toEqual({ kind: 'set', field: 'wiki', value: '"unclosed' })
    expect(decodeSettingsCommand('set wiki "a"b"')).toEqual({ kind: 'set', field: 'wiki', value: '"a"b"' })
    expect(decodeSettingsCommand('set wiki "a\\nb"').kind).toBe('error')
  })
})
