import { describe, expect, it } from 'vitest'
import {
  assertDistinctSeatVolumes,
  buildDeploySimTraceManifest,
  formatDeploySimSummary,
  parseDeploySimArgs,
  validateSeatCollaborationConfig,
  validateSimNonce,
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
    expect(parseDeploySimArgs([
      '--seats', 'all',
      '--build',
      '--live-llm',
      '--env', '/tmp/e.env',
      '--nonce', 'pev-20261226-ab12',
      '--manifest', 'runtime/tmp/pev-manifest.json',
    ])).toEqual({
      seats: ['ceo', 'cfo', 'cmo', 'vp-eng', 'vp-sales', 'coo'],
      envFile: '/tmp/e.env',
      build: true,
      liveLlm: true,
      nonce: 'pev-20261226-ab12',
      manifestPath: 'runtime/tmp/pev-manifest.json',
      help: false,
    })
    expect(() => parseDeploySimArgs(['--seats', 'ceo,cmo'])).toThrow(/must include both "ceo" and "cfo"/u)
    expect(() => parseDeploySimArgs(['--unknown'])).toThrow(/unknown argument/u)
    expect(() => parseDeploySimArgs(['--env'])).toThrow(/requires a non-empty value/u)
    expect(() => parseDeploySimArgs(['--nonce'])).toThrow(/requires a non-empty value/u)
    expect(() => parseDeploySimArgs(['--nonce', '--live-llm'])).toThrow(/requires a non-empty value/u)
    expect(() => parseDeploySimArgs(['--nonce', '-v-123'])).toThrow(/invalid --nonce/u)
    expect(() => parseDeploySimArgs(['--nonce', 'bad nonce!'])).toThrow(/invalid --nonce/u)
    expect(() => parseDeploySimArgs(['--nonce', 'ab'])).toThrow(/invalid --nonce/u)
    expect(() => parseDeploySimArgs(['--manifest'])).toThrow(/requires a non-empty value/u)
  })

  it('validates P-E-V challenge nonce charset, leading char, and length fail-closed', () => {
    expect(validateSimNonce('pev_2026-12-26')).toBe('pev_2026-12-26')
    expect(() => validateSimNonce('-leading-dash')).toThrow(/invalid --nonce/u)
    expect(() => validateSimNonce('--flag-like')).toThrow(/invalid --nonce/u)
    expect(() => validateSimNonce('a;rm -rf /')).toThrow(/invalid --nonce/u)
    expect(() => validateSimNonce('../escape')).toThrow(/invalid --nonce/u)
    expect(() => validateSimNonce('a'.repeat(65))).toThrow(/invalid --nonce/u)
  })

  it('builds a neutral coordinate-only trace manifest, whitelisting fields and rejecting invalid nonces', () => {
    const hubWithExtra = Object.assign(
      {
        container: 'company-s4-hub',
        dbPath: '/data/hub.sqlite',
        noticeTag: 'sim-notice-pev-20261226-demo',
        threadKey: 'sim-thread-pev-20261226-demo',
        simSlug: 'sim-pev-20261226-demo',
      },
      { passed: true, verdict: 'PASS', summary: 'leaked conclusion' },
    )
    const liveLlmWithExtra = Object.assign(
      {
        ceoContainer: 'company-s4-ceo',
        ceoSessionId: 'session-1234',
        ceoSessionPath: '/data/home/sessions/--data-workspace--/session-1234/session.v4.jsonl.zstd',
        hubConsultId: 'consult_abcd',
        cfoContainer: 'company-s4-cfo',
        cfoDutySessionPath: '/data/home/sessions/--data-home-duty-workspace--/duty-xyz/session.v4.jsonl.zstd',
        cfoInboxPath: '/data/workspace/.dsh-company/collaboration-inbox.json',
      },
      { passed: true, verdict: 'PASS', token: 'secret-token' },
    )
    const manifest = buildDeploySimTraceManifest({
      nonce: 'pev-20261226-demo',
      startedAt: '2026-12-26T02:30:00.000Z',
      finishedAt: '2026-12-26T02:30:12.000Z',
      gitHead: 'bc2671f2',
      imageTag: 'dsh-company-s4:local',
      imageId: 'sha256:4b66b2d76cf3',
      seats: ['ceo', 'cfo'],
      containers: [
        {
          name: 'company-s4-hub',
          role: 'hub',
          containerId: '2708f13de68a',
          ipAddress: '172.20.0.2',
          mounts: [{ name: 'company-s4-hub-data', destination: '/data' }],
        },
        {
          name: 'company-s4-ceo',
          role: 'ceo',
          containerId: '5dd1e2359555',
          ipAddress: '172.20.0.6',
          mounts: [
            { name: 'company-s4-ceo-home', destination: '/data/home' },
            { name: 'company-s4-ceo-workspace', destination: '/data/workspace' },
          ],
        },
      ],
      hub: hubWithExtra,
      liveLlm: liveLlmWithExtra,
    })
    expect(manifest.schemaVersion).toBe(1)
    expect(manifest.nonce).toBe('pev-20261226-demo')
    expect(manifest.liveLlm?.hubConsultId).toBe('consult_abcd')
    const serialized = JSON.stringify(manifest)
    expect(serialized).not.toContain('"passed"')
    expect(serialized).not.toContain('"verdict"')
    expect(serialized).not.toContain('"summary"')
    expect(serialized).not.toContain('PASS')
    expect(serialized).not.toContain('secret-token')

    const keylessManifest = buildDeploySimTraceManifest({
      nonce: 'pev-20261226-keyless',
      startedAt: '2026-12-26T02:30:00.000Z',
      finishedAt: '2026-12-26T02:30:04.000Z',
      gitHead: 'bc2671f2',
      imageTag: 'dsh-company-s4:local',
      imageId: 'sha256:4b66b2d76cf3',
      seats: ['ceo', 'cfo'],
      containers: [],
      hub: hubWithExtra,
    })
    expect('liveLlm' in keylessManifest).toBe(false)

    expect(() => buildDeploySimTraceManifest({
      nonce: '-bad-nonce',
      startedAt: '2026-12-26T02:30:00.000Z',
      finishedAt: '2026-12-26T02:30:04.000Z',
      gitHead: 'bc2671f2',
      imageTag: 'dsh-company-s4:local',
      imageId: 'sha256:4b66b2d76cf3',
      seats: ['ceo', 'cfo'],
      containers: [],
      hub: hubWithExtra,
    })).toThrow(/invalid --nonce/u)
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
