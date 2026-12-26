import { describe, expect, it } from 'vitest'
import {
  assertDistinctSeatVolumes,
  formatDeploySimSummary,
  parseDeploySimArgs,
  validateSeatCollaborationConfig,
} from '../../tools/lib/dev/deploy-sim.ts'

describe('deploy-sim pure helpers', () => {
  it('parses deploy_sim CLI flags and requires ceo + cfo for cross-seat proof', () => {
    expect(parseDeploySimArgs(['--help']).help).toBe(true)
    expect(parseDeploySimArgs([])).toEqual({
      seats: ['ceo', 'cfo', 'cmo'],
      envFile: 'runtime/deploy/s4-local.env',
      build: false,
      liveLlm: false,
      help: false,
    })
    expect(parseDeploySimArgs(['--seats', 'all', '--build', '--live-llm', '--env', '/tmp/e.env'])).toEqual({
      seats: ['ceo', 'cfo', 'cmo', 'vp-eng', 'vp-sales', 'coo'],
      envFile: '/tmp/e.env',
      build: true,
      liveLlm: true,
      help: false,
    })
    expect(() => parseDeploySimArgs(['--seats', 'ceo,cmo'])).toThrow(/must include both "ceo" and "cfo"/u)
    expect(() => parseDeploySimArgs(['--unknown'])).toThrow(/unknown argument/u)
    expect(() => parseDeploySimArgs(['--env'])).toThrow(/requires a non-empty value/u)
  })

  it('asserts every seat has distinct home and workspace volumes (fail-closed on sharing)', () => {
    expect(() => {
      assertDistinctSeatVolumes([
        { role: 'ceo', homeSource: 'company-s4-ceo-home', workspaceSource: 'company-s4-ceo-workspace' },
        { role: 'cfo', homeSource: 'company-s4-cfo-home', workspaceSource: 'company-s4-cfo-workspace' },
      ])
    }).not.toThrow()

    expect(() => {
      assertDistinctSeatVolumes([
        { role: 'ceo', homeSource: 'company-s4-ceo-home', workspaceSource: 'shared-ws' },
        { role: 'cfo', homeSource: 'company-s4-cfo-home', workspaceSource: 'shared-ws' },
      ])
    }).toThrow(/volume collision/u)

    expect(() => {
      assertDistinctSeatVolumes([
        { role: 'ceo', homeSource: '', workspaceSource: 'company-s4-ceo-workspace' },
        { role: 'cfo', homeSource: 'company-s4-cfo-home', workspaceSource: 'company-s4-cfo-workspace' },
      ])
    }).toThrow(/missing home volume/u)
  })

  it('validates each seat collaboration.json self/companyId/remote peers', () => {
    const valid = JSON.stringify({
      enabled: true,
      self: 'ceo',
      hub: { url: 'http://hub:3000', companyId: 'co-sim' },
      seats: { cfo: { mode: 'remote', node: 'cfo', url: 'http://cfo:3000' } },
    })
    expect(() => { validateSeatCollaborationConfig('ceo', valid, 'co-sim') }).not.toThrow()
    expect(() => { validateSeatCollaborationConfig('cfo', valid, 'co-sim') }).toThrow(/self=ceo/u)
    expect(() => { validateSeatCollaborationConfig('ceo', valid, 'other-co') }).toThrow(/companyId mismatch/u)

    const localPeer = JSON.stringify({
      enabled: true,
      self: 'ceo',
      hub: { url: 'http://hub:3000', companyId: 'co-sim' },
      seats: { cfo: { mode: 'local' } },
    })
    expect(() => { validateSeatCollaborationConfig('ceo', localPeer, 'co-sim') }).toThrow(/expected remote/u)
  })

  it('formats simulation suite summary table cleanly', () => {
    const text = formatDeploySimSummary([
      { name: '1. Runtime', passed: true, elapsedSec: 1.25, detail: '1.1 GB' },
      { name: '2. Isolation', passed: false, elapsedSec: 0.4, detail: 'leaked' },
    ])
    expect(text).toContain('PASS    1. Runtime')
    expect(text).toContain('FAIL    2. Isolation')
    expect(text).toContain('deploy_sim: 1/2 suites passed')
  })
})
