// 负例留证 2026-12-19：若 deriveRoleInterfaceCardFromRecords 未过滤 revoked/open/未勾选标题，
// 或 parseRoleInterfaceCard 容忍非整数计数/越界字段，下列断言即红。
/**
 * 证明什么：`kb/<role>/interface.md` 公开名片的纯派生、渲染与往返解析契约（计数只含未撤回已采纳规矩、
 * 仅收录本人显式勾选 `publicTitle: true` 的标题、绝不混入未勾选标题/正文/work/journal/验证结果）。
 * 不证明什么：host 写盘与 Hub 同步（见 `tests/host/cultivation/` 与 `checks/lanes/preset.entry.ts`）。
 */
import { describe, expect, it } from 'vitest'
import {
  deriveRoleInterfaceCardFromRecords,
  parseRoleInterfaceCard,
  renderRoleInterfaceCard,
} from '../../../packages/company-pack/src/lib/company/role-interface-card.ts'
import type { CultivationRecord, CultivationRecordBase } from '../../../packages/company-pack/src/lib/cultivation/cultivation-record.ts'

type RecOverrides = Partial<CultivationRecordBase> & { readonly id: string } & (
  | { readonly status?: 'adopted'; readonly methodSlug?: string; readonly verification?: 'pending' | 'pass' | 'fail'; readonly revokedAt?: string; readonly publicTitle?: boolean }
  | { readonly status: 'open' }
  | { readonly status: 'rejected'; readonly reason?: string }
)

function rec(overrides: RecOverrides): CultivationRecord {
  const base: CultivationRecordBase = {
    id: overrides.id,
    kind: overrides.kind ?? 'correction',
    targetRole: overrides.targetRole ?? 'cfo',
    proposerRole: overrides.proposerRole ?? 'cfo',
    proposerKind: overrides.proposerKind ?? 'human',
    source: overrides.source ?? 'src',
    expectation: overrides.expectation ?? 'default expectation',
    body: overrides.body ?? 'SECRET-BODY-DO-NOT-LEAK',
    work: overrides.work ?? 'SECRET-WORK-DO-NOT-LEAK',
    title: overrides.title ?? 'SECRET-TITLE',
  }
  if (overrides.status === 'open') return { ...base, status: 'open' }
  if (overrides.status === 'rejected') {
    return { ...base, status: 'rejected', ...(overrides.reason === undefined ? {} : { reason: overrides.reason }) }
  }
  return {
    ...base,
    status: 'adopted',
    methodSlug: overrides.methodSlug ?? `method-${overrides.id}`,
    verification: overrides.verification ?? 'pass',
    ...(overrides.revokedAt === undefined ? {} : { revokedAt: overrides.revokedAt }),
    ...(overrides.publicTitle === undefined ? {} : { publicTitle: overrides.publicTitle }),
  }
}

describe('role-interface-card (2B-1)', () => {
  it('derives adopted count and only explicitly opted-in public titles without leaking private fields', () => {
    const records: CultivationRecord[] = [
      rec({ id: '1', expectation: 'Always state gross margin floor assumptions', publicTitle: true }),
      rec({ id: '2', expectation: 'SECRET-UNCHECKED-RULE-TITLE', publicTitle: false }),
      rec({ id: '3', expectation: 'SECRET-DEFAULT-RULE-TITLE' }),
      rec({ id: '4', expectation: 'REVOKED-RULE', publicTitle: true, revokedAt: '2026-12-19T00:00:00.000Z' }),
      rec({ id: '5', expectation: 'OPEN-RULE', status: 'open' }),
      rec({ id: '6', expectation: 'OTHER-ROLE-RULE', targetRole: 'cmo', publicTitle: true }),
    ]
    const card = deriveRoleInterfaceCardFromRecords('cfo', records)
    expect(card).toEqual({
      role: 'cfo',
      adoptedRules: 3,
      publicTitles: ['Always state gross margin floor assumptions'],
    })
    const rendered = renderRoleInterfaceCard(card)
    expect(rendered).toContain('adoptedRules: 3')
    expect(rendered).toContain('Always state gross margin floor assumptions')
    expect(rendered).not.toContain('SECRET-UNCHECKED-RULE-TITLE')
    expect(rendered).not.toContain('SECRET-DEFAULT-RULE-TITLE')
    expect(rendered).not.toContain('SECRET-BODY-DO-NOT-LEAK')
    expect(rendered).not.toContain('SECRET-WORK-DO-NOT-LEAK')
    expect(rendered).not.toContain('REVOKED-RULE')
    expect(rendered).not.toContain('OPEN-RULE')
    expect(rendered).not.toContain('OTHER-ROLE-RULE')
    expect(rendered).not.toContain('verification')
    expect(rendered).not.toContain('journal')

    const parsed = parseRoleInterfaceCard(rendered)
    expect(parsed).toEqual(card)
  })

  it('returns null for missing, empty, or malformed interface.md payloads', () => {
    expect(parseRoleInterfaceCard(undefined)).toBeNull()
    expect(parseRoleInterfaceCard('')).toBeNull()
    expect(parseRoleInterfaceCard('# Interface without card fields\n')).toBeNull()
    expect(parseRoleInterfaceCard('---\nrole: cfo\nadoptedRules: -1\n---\n')).toBeNull()
    expect(parseRoleInterfaceCard('---\nrole: ghost\nadoptedRules: 1\n---\n')).toBeNull()
    expect(parseRoleInterfaceCard('---\nrole: cfo\nadoptedRules: abc\n---\n')).toBeNull()
  })

  it('sanitizes multiline expectations into single-line bullet items on round-trip', () => {
    const rendered = renderRoleInterfaceCard({
      role: 'ceo',
      adoptedRules: 1,
      publicTitles: ['Line one\nLine two\r\nLine three'],
    })
    expect(parseRoleInterfaceCard(rendered)).toEqual({
      role: 'ceo',
      adoptedRules: 1,
      publicTitles: ['Line one Line two Line three'],
    })
  })

  it('preserves publicTitlesCapped across derive, render, and parse when exceeding 100 public titles', () => {
    const records: CultivationRecord[] = Array.from({ length: 105 }, (_, i) =>
      rec({ id: `r-${String(i)}`, expectation: `Rule ${String(i)}`, publicTitle: true }))
    const derived = deriveRoleInterfaceCardFromRecords('cfo', records)
    expect(derived.publicTitles).toHaveLength(100)
    expect(derived.publicTitlesCapped).toBe(5)
    expect(derived.adoptedRules).toBe(105)

    const rendered = renderRoleInterfaceCard(derived)
    expect(rendered).toContain('publicTitlesCapped: 5')
    expect(parseRoleInterfaceCard(rendered)).toEqual(derived)

    expect(parseRoleInterfaceCard('---\nrole: cfo\nadoptedRules: 105\npublicTitlesCapped: -1\n---\n')).toBeNull()
    expect(parseRoleInterfaceCard('---\nrole: cfo\nadoptedRules: 105\npublicTitlesCapped: abc\n---\n')).toBeNull()
    const titles105 = Array.from({ length: 105 }, (_, i) => `Title ${String(i)}`)
    for (const badPrior of [Number.NaN, Number.POSITIVE_INFINITY]) {
      const sanitized = renderRoleInterfaceCard({ role: 'cfo', adoptedRules: 105, publicTitles: titles105, publicTitlesCapped: badPrior })
      expect(sanitized).toContain('publicTitlesCapped: 5')
      expect(parseRoleInterfaceCard(sanitized)?.publicTitlesCapped).toBe(5)
    }
  })
})
