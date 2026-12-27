/** Unit tests for pure HQ derivation selectors in `hq-selectors.ts`. */
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { describe, expect, it } from 'vitest'
import { zh, type CompanyKey, type CompanyT } from '../../../packages/company-pack/src/client/locales.ts'
import {
  deriveActiveMainRootId,
  deriveActiveRulesSummary,
  deriveFormalSessionEntries,
  deriveHqPendingBounded,
  deriveMainViewCwd,
  derivePrimaryWorkspaceId,
  deriveRoleStatusMap,
  deriveSessionRowDisplayLabel,
} from '../../../packages/company-pack/src/client/ux/hq-selectors.ts'
import type { HqSessionSummaryRow } from '../../../packages/company-pack/src/client/ux/hq-state.ts'
import { asSessionId } from '../../support/dsh-contract-fixtures.ts'

const t: CompanyT = ((key: CompanyKey, params?: Record<string, string | number>) => {
  const tpl = zh[key]
  return params === undefined ? tpl : tpl.replace(/\{(\w+)\}/g, (_m, n: string) => String(params[n] ?? ''))
}) as CompanyT

function row(over: Omit<Partial<HqSessionSummaryRow>, 'id'> & { readonly id: string }): HqSessionSummaryRow {
  return {
    ...over,
    id: asSessionId(over.id),
  }
}

describe('hq-selectors pure derivations', () => {
  it('deriveActiveMainRootId & deriveMainViewCwd skip duty/workshop rows and resolve active mainView root', () => {
    const duty = row({ id: 'duty-ceo-1', cwd: '/ws-duty', retainedBy: { mainView: 1 } })
    const ws = row({ id: 'ws-1', cwd: '/ws-work', retainedBy: { mainView: 1 } })
    const root = row({ id: 's-root', cwd: '/ws-main', retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'ceo' } })
    const byId: Partial<Record<SessionId, HqSessionSummaryRow>> = {
      [duty.id]: duty,
      [ws.id]: ws,
      [root.id]: root,
      [asSessionId('s-empty')]: undefined,
    }
    const vals = [undefined, duty, ws, root]
    const known = new Set<string>(['ws-1'])
    expect(deriveActiveMainRootId(byId, vals, undefined, known)).toBe('s-root')
    expect(deriveMainViewCwd(byId, vals)).toBe('/ws-work')
    expect(deriveActiveMainRootId({}, [], undefined, known)).toBeUndefined()
    expect(deriveMainViewCwd({}, [undefined, row({ id: 's-no-mv', cwd: '/ws' })])).toBeUndefined()
  })

  it('deriveRoleStatusMap tracks running > active > ready and scopes subagents to primaryCwd', () => {
    const ceo = row({ id: 's-ceo', cwd: '/ws-1', running: false, projectionValues: { agentPreset: 'ceo' } })
    const other = row({ id: 's-other', cwd: '/ws-2', running: true, projectionValues: { agentPreset: 'cfo' } })
    const subRunning = row({
      id: 's-sub',
      parentSessionId: asSessionId('s-ceo'),
      origin: 'subagent',
      cwd: '/ws-1',
      running: true,
      projectionValues: { agentPreset: 'vp-eng' },
    })
    const subIdle = row({
      id: 's-sub-idle',
      parentSessionId: asSessionId('s-ceo'),
      origin: 'subagent',
      cwd: '/ws-1',
      running: false,
      projectionValues: { agentPreset: 'cmo' },
    })
    const archived = row({ id: 's-arch', cwd: '/ws-1', running: true, projectionValues: { agentPreset: 'coo' } })
    const subOther = row({
      id: 's-sub-other',
      parentSessionId: asSessionId('s-other'),
      origin: 'subagent',
      cwd: '/ws-2',
      running: true,
      projectionValues: { agentPreset: 'vp-sales' },
    })
    const byId: Partial<Record<SessionId, HqSessionSummaryRow>> = {
      [ceo.id]: ceo,
      [other.id]: other,
      [subRunning.id]: subRunning,
      [subIdle.id]: subIdle,
      [archived.id]: archived,
      [subOther.id]: subOther,
    }
    const status = deriveRoleStatusMap(
      byId,
      [undefined, ceo, other, subRunning, subIdle, archived, subOther],
      undefined,
      new Set(['s-arch']),
      new Set(),
      '/ws-1',
    )
    expect(status.get('ceo')).toBe('active')
    expect(status.get('vp-eng')).toBe('running')
    expect(status.get('cfo')).toBe('ready')
    expect(status.get('cmo')).toBe('ready')
    expect(status.get('coo')).toBe('ready')
    expect(status.get('vp-sales')).toBe('ready')
  })

  it('deriveActiveRulesSummary counts adopted, revoked, and open proposals by role', () => {
    const summary = deriveActiveRulesSummary([
      { id: 'r1', status: 'adopted', targetRole: 'ceo' },
      { id: 'r2', status: 'adopted', revokedAt: '2026-12-01', targetRole: 'ceo' },
      { id: 'r3', status: 'adopted', targetRole: 'unknown-role' },
      { id: 'r4', status: 'open', targetRole: 'cfo' },
      { id: 'r5', status: 'open', targetRole: 'ghost' },
      { id: 'r6', status: 'rejected', targetRole: 'cmo' },
    ])
    expect(summary.allActiveRules.map(r => r.id)).toEqual(['r1', 'r3'])
    expect(summary.activeRulesByRole.get('ceo')).toBe(1)
    expect(summary.openRuleProposalsCount).toBe(2)
    expect(summary.pendingByRole.get('cfo')).toBe(1)
    expect(deriveActiveRulesSummary(undefined).openRuleProposalsCount).toBe(0)
  })

  it('deriveFormalSessionEntries skips blank sessions and separates casual vs formal/running rows', () => {
    const blank = row({ id: 's-blank', blank: true })
    const casual = row({ id: 's-casual', running: false, projectionValues: { agentPreset: 'ceo' } })
    const running = row({ id: 's-run', running: true, projectionValues: { agentPreset: 'cfo' } })
    const delivered = row({
      id: 's-del',
      running: false,
      projectionValues: { companySessionPulse: { presentedCount: 1 } },
    })
    const res = deriveFormalSessionEntries([blank, casual, running, delivered], undefined)
    expect(res.hiddenCasual).toBe(1)
    expect(res.entries.map(e => e.item.id)).toEqual(['s-run', 's-del'])
  })

  it('deriveSessionRowDisplayLabel prefers durable title, filters workspace/id placeholders, and falls back by role', () => {
    const named = row({ id: 's-1', title: ' Q4 Launch ', cwd: '/ws/acme', projectionValues: { agentPreset: 'ceo' } })
    expect(deriveSessionRowDisplayLabel(named, undefined, t)).toEqual({ rolePreset: 'ceo', displayLabel: 'Q4 Launch' })

    const placeholder = row({ id: 's-2', displayTitle: 'acme', cwd: '/ws/acme', projectionValues: { agentPreset: 'cfo' } })
    expect(deriveSessionRowDisplayLabel(placeholder, undefined, t).displayLabel).toContain(zh['hq.sessionUnnamedRole'].split('{role}')[0]!)

    const fallbackTitle = row({ id: 's-3', displayTitle: 'Custom View', cwd: '/ws/acme' })
    expect(deriveSessionRowDisplayLabel(fallbackTitle, undefined, t)).toEqual({ rolePreset: null, displayLabel: 'Custom View' })

    const unnamed = row({ id: 's-4', displayTitle: 's-4', cwd: '/ws/acme' })
    expect(deriveSessionRowDisplayLabel(unnamed, undefined, t)).toEqual({ rolePreset: null, displayLabel: zh['hq.sessionUnnamed'] })
  })

  it('deriveHqPendingBounded & derivePrimaryWorkspaceId evaluate every boundary flag', () => {
    const clean = { candidatesCapped: 0, candidatesTotal: 0, asksCapped: 0, failed: 0, window: 'none' as const }
    expect(deriveHqPendingBounded(clean, false, false)).toBe(false)
    expect(deriveHqPendingBounded({ ...clean, candidatesCapped: 1, candidatesTotal: 25 }, false, false)).toBe(true)
    expect(deriveHqPendingBounded({ ...clean, asksCapped: 2 }, false, false)).toBe(true)
    expect(deriveHqPendingBounded({ ...clean, failed: 1 }, false, false)).toBe(true)
    expect(deriveHqPendingBounded({ ...clean, window: 'some' }, false, false)).toBe(true)
    expect(deriveHqPendingBounded({ ...clean, subagentsCapped: 3 }, false, false)).toBe(true)
    expect(deriveHqPendingBounded(clean, true, false)).toBe(true)
    expect(deriveHqPendingBounded(clean, false, true)).toBe(true)

    expect(derivePrimaryWorkspaceId(undefined, [])).toBeUndefined()
    expect(derivePrimaryWorkspaceId({ id: asSessionId('s-1') }, [{ workspaceId: 'ws-a', sessionIds: ['s-1'] }])).toBe('ws-a')
    expect(derivePrimaryWorkspaceId({ id: asSessionId('s-1') }, [{ workspaceId: 123, sessionIds: ['s-1'] }])).toBeUndefined()
  })
})
