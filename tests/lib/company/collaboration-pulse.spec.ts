/**
 * 2B-4 collaboration pulse 纯解析契约：坏输入一律返回默认关闭快照，未知/非法席位行被丢弃。
 * 不证明：Hub 网络拉取与宿主写盘（见 `tests/host/company-node/hub-pulse-sync.spec.ts`）。
 */
import { describe, expect, it } from 'vitest'
import {
  EMPTY_COLLABORATION_PULSE,
  parseCollaborationPulse,
} from '../../../packages/company-pack/src/lib/company/collaboration-pulse.ts'

describe('collaboration-pulse parser (2B-4)', () => {
  it('returns the empty snapshot for absent, blank, malformed or wrong-shape input', () => {
    expect(parseCollaborationPulse(undefined)).toEqual(EMPTY_COLLABORATION_PULSE)
    expect(parseCollaborationPulse(null)).toEqual(EMPTY_COLLABORATION_PULSE)
    expect(parseCollaborationPulse('')).toEqual(EMPTY_COLLABORATION_PULSE)
    expect(parseCollaborationPulse('   ')).toEqual(EMPTY_COLLABORATION_PULSE)
    expect(parseCollaborationPulse('{')).toEqual(EMPTY_COLLABORATION_PULSE)
    expect(parseCollaborationPulse('[]')).toEqual(EMPTY_COLLABORATION_PULSE)
    expect(parseCollaborationPulse(JSON.stringify({ v: 2, enabled: true }))).toEqual(EMPTY_COLLABORATION_PULSE)
    expect(parseCollaborationPulse(JSON.stringify({ v: 1, enabled: 'yes' }))).toEqual(EMPTY_COLLABORATION_PULSE)
  })

  it('defaults optional fields and drops malformed seat rows', () => {
    const parsed = parseCollaborationPulse(JSON.stringify({
      v: 1,
      enabled: true,
      updatedAt: 123,
      finalDocs: -1,
      seats: [
        null,
        { seat: '', consults: 1, pending: 0 },
        { seat: 'cfo', consults: '1', pending: 0 },
        { seat: 'cfo', consults: 1, pending: -2 },
        { seat: '  cfo  ', consults: 3, pending: 2 },
      ],
    }))
    expect(parsed).toEqual({
      v: 1,
      enabled: true,
      updatedAt: '',
      finalDocs: 0,
      seats: [{ seat: 'cfo', consults: 3, pending: 2 }],
    })
    expect(parseCollaborationPulse(JSON.stringify({ v: 1, enabled: false, seats: 'nope' })).seats).toEqual([])
    expect(parseCollaborationPulse(JSON.stringify({
      v: 1,
      enabled: true,
      updatedAt: '2026-12-19T00:00:00.000Z',
      finalDocs: 4,
    }))).toEqual({
      v: 1,
      enabled: true,
      updatedAt: '2026-12-19T00:00:00.000Z',
      finalDocs: 4,
      seats: [],
    })
  })
})
