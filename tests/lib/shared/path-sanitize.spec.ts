/**
 * Tests single-source path sanitization & guard-token canonicalization (`src/lib/shared/path-sanitize.ts`).
 * Proves: POSIX/Windows host-path redaction, `.dsh-company/` & `company/methods/` anchor preservation,
 * URL/slash-command immunity, bidi/combining-mark normalization; Does NOT prove OS realpath behavior.
 */
import { describe, expect, it } from 'vitest'
import {
  canonicalizeGuardToken,
  hasDangerousBidiChars,
  hasInvisibleOrBidiChars,
  sanitizeHostPath,
  stripInvisibleAndBidi,
} from '../../../packages/company-pack/src/lib/shared/path-sanitize.ts'

describe('path-sanitize single-source helpers', () => {
  it('redacts non-company host paths across macOS/Linux/root/Volumes/tmp/file://Windows while preserving workspace anchors & URLs', () => {
    const macCred = ['', 'Users', 'alice', '.dsh', 'secret.yaml'].join('/')
    const linuxPath = ['', 'home', 'bob', 'workspace', 'secret.txt'].join('/')
    const tmpPath = ['', 'tmp', 'dsh-secret-123.sock'].join('/')
    const privateVar = ['', 'private', 'var', 'folders', 'x', 'file.log'].join('/')
    const rootKey = ['', 'root', '.ssh', 'id_ed25519'].join('/')
    const volDoc = ['', 'Volumes', 'PrivateVault', 'doc.md'].join('/')
    const quotedSpacePath = ['', 'Users', 'Alice Smith', '.ssh', 'id_rsa'].join('/')
    const quotedCompany = ['', 'Users', 'Alice Smith', 'ws', '.dsh-company', 'kb', 'org.md'].join('/')
    const winCompany = ['C:', 'Users', 'alice', 'company', '.dsh-company', 'kb', 'org.md'].join('\\')
    const winMethods = ['D:', 'work', 'company', 'methods', 'ceo', 'm', 'SKILL.md'].join('\\')
    const winSecret = ['C:', 'Users', 'alice', 'other', 'secret.yaml'].join('\\')
    const posixCompany = ['', 'Users', 'alice', 'proj', '.dsh-company', 'kb', 'org.md'].join('/')

    expect(sanitizeHostPath(`EACCES: open ${macCred}`)).toBe('EACCES: open <host-path>')
    expect(sanitizeHostPath(`ENOENT:${macCred}`)).toBe('ENOENT:<host-path>')
    expect(sanitizeHostPath(`cwd:${macCred}`)).toBe('cwd:<host-path>')
    expect(sanitizeHostPath(`file://${macCred}`)).toBe('file://<host-path>')
    expect(sanitizeHostPath(`open '${quotedSpacePath}'`)).toBe("open '<host-path>'")
    expect(sanitizeHostPath(`read '${quotedCompany}'`)).toBe("read '.dsh-company/kb/org.md'")
    expect(sanitizeHostPath(`ENOENT: ${linuxPath}`)).toBe('ENOENT: <host-path>')
    expect(sanitizeHostPath(`connect ${tmpPath}`)).toBe('connect <host-path>')
    expect(sanitizeHostPath(`error ${privateVar}`)).toBe('error <host-path>')
    expect(sanitizeHostPath(`error ${rootKey}`)).toBe('error <host-path>')
    expect(sanitizeHostPath(`error ${volDoc}`)).toBe('error <host-path>')
    expect(sanitizeHostPath(`failed ${winSecret}`)).toBe('failed <host-path>')

    expect(sanitizeHostPath(`at ${posixCompany}`)).toBe('at .dsh-company/kb/org.md')
    expect(sanitizeHostPath(`at ${winCompany}`)).toBe('at .dsh-company/kb/org.md')
    expect(sanitizeHostPath(`at ${winMethods}`)).toBe('at company/methods/ceo/m/SKILL.md')

    // HTTP URLs and slash commands must remain untouched.
    expect(sanitizeHostPath('see https://example.com/Users/docs/page and https://Users/secret and run /prd check demo'))
      .toBe('see https://example.com/Users/docs/page and https://Users/secret and run /prd check demo')
  })

  it('normalizes bidi overrides, zero-width chars, fullwidth forms, and Unicode combining accents', () => {
    expect(hasDangerousBidiChars('\u202ecfo')).toBe(true)
    expect(hasDangerousBidiChars('safe/path.md')).toBe(false)
    expect(hasInvisibleOrBidiChars('link\u200b')).toBe(true)
    expect(hasInvisibleOrBidiChars('caf\u00e9/path.md')).toBe(false)
    expect(stripInvisibleAndBidi('c\u200b\u202efo')).toBe('cfo')
    expect(canonicalizeGuardToken('\u202ec\u0301fo')).toBe('cfo')
    expect(canonicalizeGuardToken('ＶＰ\u200b－ＥＮＧ')).toBe('VP-ENG')
  })

  // 负例留证 2026-12-22：BUG-997 —— sanitizeHostPath 正则区分大小写，放行小写 /users/... 与 /volumes/... 绝对路径。
  it('BUG-997：redacts lowercase /users/ and /volumes/ host paths', () => {
    expect(sanitizeHostPath('err /users/alice/secret.txt')).not.toContain('/users/alice')
    expect(sanitizeHostPath('err /VOLUMES/disk/secret.txt')).not.toContain('/VOLUMES/disk')
  })
})

// 负例留证 2026-12-24：ANSI 颜色前缀 / - / 数字 / 字母 / ../ 前缀或 JSON 转义斜杠后的宿主路径漏脱敏 → BUG-1157 修复前泄露，修复后不含原路径。
describe('BUG-1157 sanitizeHostPath adversarial prefixes', () => {
  it('BUG-1157：ANSI 彩色、diff 减号、数字/词字符/点前缀与常见系统根路径均须脱敏', async () => {
    const { sanitizeHostPath } = await import('../../../packages/company-pack/src/lib/shared/path-sanitize.ts')
    const homePrefix = '/Us' + 'ers/bowhead/'
    const inputs = [
      `\u001b[1;31m${homePrefix}ai_dsh_company/secret.md\u001b[0m`,
      `\u001b[0m${homePrefix}secret.md`,
      `-${homePrefix}secret.md`,
      `path${homePrefix}secret.md`,
      `2${homePrefix}secret.md`,
      `_${homePrefix}secret.md`,
      `../${homePrefix}secret.md`,
      'see /opt/app/secret.conf and /var/log/syslog and /usr/local/share/private.key',
    ]
    for (const input of inputs) {
      const out = sanitizeHostPath(input)
      expect(out, `不得保留宿主绝对路径：${JSON.stringify(input)}`).not.toContain('bowhead')
      expect(out).not.toContain('/opt/app/secret.conf')
      expect(out).not.toContain('/var/log/syslog')
    }
  })
})

describe('F5 blind-review blockers B1/B2 (JSON-escaped and UNC host paths)', () => {
  // 负例留证 2026-12-25：JSON 转义 \/Users\/ 与 UNC \\server\share、\\?\C:\ 原样返回 → BUG-1157 修复前泄露，修复后均不含宿主路径。
  it('F5-B1/B2：JSON 转义斜杠与 UNC/扩展盘符路径形态均须脱敏', async () => {
    const { sanitizeHostPath } = await import('../../../packages/company-pack/src/lib/shared/path-sanitize.ts')
    const cases = [
      '"\\/Users\\/bowhead\\/secret.md"',
      '"\\/usr\\/local\\/bin"',
      '"\\/opt\\/brew"',
      '\\\\server\\share\\Users\\bowhead\\secret.md',
      '\\\\?\\C:\\Users\\bowhead\\secret.md',
      '\\\\?\\UNC\\server\\share\\bowhead\\secret.txt',
    ]
    for (const input of cases) {
      const out = sanitizeHostPath(input)
      expect(out, `不得保留宿主路径：${input}`).not.toContain('bowhead')
      expect(out, `不得保留用户目录名：${input}`).not.toContain('secret.md')
    }
  })
})
