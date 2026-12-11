/**
 * dim7 守卫：`_digested`（仓外审计资料）的基线口径在入口与外部索引之间必须一致。
 *
 * 为什么：AGENTS.md 曾写「`_digested` 审计基线同 pin」，而 docs/reference/external.md 写「基线可能落后当前钉住一代」，
 * 两处互相矛盾，升 pin 时 agent 会信错一方。本用例锁定：入口不得宣称与 pin 同步，且必须指向外部索引与 vendor 为准。
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const ROOT = join(import.meta.dirname, '../../..')
const agents = readFileSync(join(ROOT, 'AGENTS.md'), 'utf8')
const external = readFileSync(join(ROOT, 'docs/reference/external.md'), 'utf8')

describe('_digested 基线口径（入口 ↔ 外部索引）', () => {
  it('AGENTS.md 不得把 _digested 写成「同 pin」（它是仓外资料，不随 pin 同步）', () => {
    expect(agents).not.toMatch(/_digested[^\n]*同 pin/)
  })

  it('AGENTS.md 指向外部索引并声明 vendor 为准', () => {
    const line = agents.split('\n').find(l => l.includes('_digested')) ?? ''
    expect(line).toContain('external.md')
    expect(line).toMatch(/vendor\/dsh/)
  })

  it('external.md 与 AGENTS.md 对基线可能落后的说法一致，且不得写同 pin', () => {
    expect(external).toMatch(/基线可能落后/)
    expect(external).not.toMatch(/_digested[^\n]*同 pin/)
  })
})
