/**
 * 值班会话身份 / generation / 标题（S1）：
 * 证明：ID 由 self/from/threadKey 确定性派生并带 duty- 前缀与 generation；归档当前
 *       generation 时返回 archived-rotated 并只推进指针，不重投旧答复；标题可辨席位与请求方。
 * 不证明：workspaceRegistry 的真实归档写入、storageDomain 跨重启指针（值班外壳/真实车道另证）。
 */
import { describe, expect, it } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session'
import { isDutySessionId } from '../../../packages/company-pack/src/lib/company/duty-session.ts'
import {
  DutyGenerationBook,
  dutySessionId,
  dutySessionTitle,
  dutyWorkspaceTitle,
  dutyThreadBase,
  type DutyThreadIdentity,
} from '../../../packages/company-pack/src/host/company-node/duty-sessions.ts'

const identity: DutyThreadIdentity = {
  self: 'cfo',
  from: 'ceo',
  threadKey: 'session-1234567890',
}

describe('Scenario: duty 会话 ID 与归档 generation 轮转', () => {
  it('Given 同一线程身份，When 两次派生，Then ID 稳定、带 duty- 前缀与 generation', () => {
    const base = dutyThreadBase(identity)
    const first = dutySessionId(identity, 1)
    const second = dutySessionId(identity, 1)
    expect(first).toBe(second)
    expect(String(first)).toBe(`duty-${base}-g1`)
    expect(isDutySessionId(first)).toBe(true)
    expect(String(dutySessionId(identity, 2))).toContain('-g2')
  })

  it('Given 没有归档，When plan，Then 初始 ready g1 且后续不推进', () => {
    const archived: SessionId[] = []
    const book = new DutyGenerationBook(() => archived)
    const first = book.plan(identity)
    expect(first).toMatchObject({ kind: 'ready', generation: 1 })
    expect(String(first.id)).toContain('-g1')
    expect(book.plan(identity)).toMatchObject({ kind: 'ready', generation: 1 })
  })

  it('Given 当前 generation 被归档，When plan，Then 本次 archived-rotated、下次 ready 新 generation', () => {
    const archived: SessionId[] = []
    const book = new DutyGenerationBook(() => archived)
    const first = book.plan(identity)
    archived.push(first.id)
    const rotated = book.plan(identity)
    expect(rotated).toMatchObject({ kind: 'archived-rotated', generation: 2 })
    const next = book.plan(identity)
    expect(next).toMatchObject({ kind: 'ready', generation: 2 })
    expect(String(next.id)).toBe(String(rotated.id))
  })

  it('Given 已有归档 g1，When 新书 plan，Then 从 g2 开始而不是复用 g1', () => {
    const archived = [SessionId(String(dutySessionId(identity, 1)))]
    const book = new DutyGenerationBook(() => archived)
    const plan = book.plan(identity)
    expect(plan).toMatchObject({ kind: 'ready', generation: 2 })
  })
})

describe('Scenario: 值班标题', () => {
  it('Given CFO 值班、CEO 请求、线程 session-1234567890，Then 标题带值班/席位/请求方/短线程', () => {
    expect(dutySessionTitle(identity)).toBe('值班 · CFO · CEO · 12345678')
  })

  it('Given CFO 值班投影盘，Then workspace 标题可辨而非目录 basename', () => {
    expect(dutyWorkspaceTitle('cfo')).toBe('值班 · CFO')
  })
})

describe('duty title / generation 边界', () => {
  it('non-role self/from fall back to raw ids in title and workspace title', () => {
    expect(dutySessionTitle({ self: 'ghost', from: 'nope', threadKey: 't' })).toContain('ghost')
    expect(dutyWorkspaceTitle('ghost')).toContain('ghost')
  })

  it('ignores unrelated archived ids while still finding the highest duty generation', () => {
    const base = dutyThreadBase(identity)
    const archived = [
      SessionId('other-session'),
      SessionId(`duty-${base}-g1`),
      SessionId(`duty-${base}-g3`),
      SessionId(`duty-${base}-g2`),
    ]
    const book = new DutyGenerationBook(() => archived)
    expect(book.plan(identity)).toMatchObject({ kind: 'ready', generation: 4 })
  })
})

// 负例留证 2026-12-22：BUG-977 & BUG-973 —— plan() 仅 +1 落入已归档 g2；peek() 不修改内部指针。
describe('BUG-977 & BUG-973：DutyGenerationBook 跳越全部归档代次与只读 peek', () => {
  it('BUG-977：g1/g2 均已归档时 plan() 直接轮转至 g3 而非 g2，且 peek() 不吞 archived-rotated', () => {
    const base = dutyThreadBase(identity)
    const archived: SessionId[] = [SessionId(`duty-${base}-g1`)]
    const book = new DutyGenerationBook(() => archived)
    expect(book.plan(identity)).toMatchObject({ kind: 'ready', generation: 2 })
    // 外部同时归档了 g2 与 g3
    archived.push(SessionId(`duty-${base}-g2`), SessionId(`duty-${base}-g3`))
    expect(book.peek(identity)).toMatchObject({ generation: 2 })
    const rotated = book.plan(identity)
    expect(rotated).toMatchObject({ kind: 'archived-rotated', generation: 4 })
  })
})
