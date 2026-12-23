// 负例留证 2026-12-23：BUG-1124 —— sessionStoreKey 影子实现与 vendor/dsh projectKey 严重漂移（中文/空格/~/连续分隔符/251 截断）。
/**
 * session-store 键派生（唯一家）的 keyless 差分判据：直接对照 vendor/dsh projectKey。
 */
import { describe, expect, it } from 'vitest'
import { projectKey } from '../../vendor/dsh/packages/session/session-persistence-jsonl/src/format.ts'
import { sessionStoreKey } from '../../tools/lib/session/session-store-key.ts'

describe('BUG-1124：sessionStoreKey 与 vendor projectKey 差分等价矩阵', () => {
  const cases = [
    '/opt/dev/company-workspace',
    '/opt/dev/工作区/ws',
    'runtime/rehearsal-workspace',
    'runtime/ws/',
    '/a//b',
    '/opt/a b/c~1',
    'C:\\Users\\dev\\proj',
    '///',
    `/opt/${'a'.repeat(300)}/ws`,
    '/opt/lone-\ud800-surrogate',
  ]
  for (const cwd of cases) {
    it(`等价：${JSON.stringify(cwd.slice(0, 40))}`, () => {
      expect(sessionStoreKey(cwd)).toBe(projectKey(cwd))
    })
  }
  it('空字符串同样抛错', () => {
    expect(() => sessionStoreKey('')).toThrow()
    expect(() => projectKey('')).toThrow()
  })
})
