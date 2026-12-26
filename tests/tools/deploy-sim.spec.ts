import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parse } from 'yaml'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import {
  DEFAULT_ISOLATED_SIM_PORT_BASE,
  DEFAULT_SHARED_SIM_PORT_BASE,
  MAX_SIM_IMAGE_BYTES,
  assertDistinctSeatVolumes,
  assertSafeCleanupTarget,
  buildDeploySimTraceManifest,
  buildIsolatedComposeEnv,
  deriveIsolatedSimNamespace,
  findConsultOnlyWriteViolations,
  findManifestNeutralityViolations,
  formatDeploySimSummary,
  formatImageByteSize,
  parseDeploySimArgs,
  parseDeploySimTraceManifest,
  simPortsFromBase,
  validateSeatCollaborationConfig,
  validateSimNonce,
} from '../../tools/lib/dev/deploy-sim.ts'

const API_KEY_LABEL = ['DEEP', 'SEEK_API_KEY'].join('')

describe('deploy-sim pure helpers', () => {
  it('parses deploy_sim CLI flags with isolated cold-start default, --shared-stack, --port-base, and --cleanup', () => {
    expect(parseDeploySimArgs(['--help']).help).toBe(true)
    expect(parseDeploySimArgs([])).toEqual({
      target: 'local-docker',
      listTargets: false,
      mode: 'isolated',
      seats: ['ceo', 'cfo', 'cmo'],
      envFile: 'runtime/deploy/s4-local.env',
      portBase: DEFAULT_ISOLATED_SIM_PORT_BASE,
      build: false,
      liveLlm: false,
      opsDrill: false,
      faultDrill: false,
      targetSeats: ['cfo', 'cmo'],
      help: false,
    })
    expect(parseDeploySimArgs(['--shared-stack'])).toEqual({
      target: 'local-docker',
      listTargets: false,
      mode: 'shared',
      seats: ['ceo', 'cfo', 'cmo'],
      envFile: 'runtime/deploy/s4-local.env',
      portBase: DEFAULT_SHARED_SIM_PORT_BASE,
      build: false,
      liveLlm: false,
      opsDrill: false,
      faultDrill: false,
      targetSeats: ['cfo', 'cmo'],
      help: false,
    })
    expect(parseDeploySimArgs([
      '--target', 'github-actions',
      '--isolated',
      '--port-base', '3380',
      '--seats', 'all',
      '--build',
      '--ops-drill',
      '--fault-drill',
      '--live-llm',
      '--target-seats', 'cfo,vp-eng',
      '--env', '/tmp/e.env',
      '--nonce', 'pev-20261226-ab12',
      '--manifest', 'runtime/tmp/pev-manifest.json',
    ])).toEqual({
      target: 'github-actions',
      listTargets: false,
      mode: 'isolated',
      seats: ['ceo', 'cfo', 'cmo', 'vp-eng', 'vp-sales', 'coo'],
      envFile: '/tmp/e.env',
      portBase: 3380,
      build: true,
      liveLlm: true,
      opsDrill: true,
      faultDrill: true,
      targetSeats: ['cfo', 'vp-eng'],
      nonce: 'pev-20261226-ab12',
      manifestPath: 'runtime/tmp/pev-manifest.json',
      help: false,
    })
    expect(parseDeploySimArgs(['--target', 'local-vm']).target).toBe('local-vm')
    expect(parseDeploySimArgs(['--list-targets']).listTargets).toBe(true)
    expect(parseDeploySimArgs(['--ops-drill']).seats).toEqual(['ceo', 'cfo', 'cmo', 'vp-eng', 'vp-sales', 'coo'])
    expect(parseDeploySimArgs(['--seats', 'ceo,cfo']).targetSeats).toEqual(['cfo'])
    expect(parseDeploySimArgs(['--cleanup', 'runtime/tmp/m.json'])).toEqual({
      target: 'local-docker',
      listTargets: false,
      mode: 'isolated',
      seats: ['ceo', 'cfo', 'cmo'],
      envFile: 'runtime/deploy/s4-local.env',
      portBase: DEFAULT_ISOLATED_SIM_PORT_BASE,
      build: false,
      liveLlm: false,
      opsDrill: false,
      faultDrill: false,
      targetSeats: ['cfo', 'cmo'],
      cleanupManifest: 'runtime/tmp/m.json',
      help: false,
    })
    expect(() => parseDeploySimArgs(['--target', 'bogus'])).toThrow(/unknown --target/u)
    expect(() => parseDeploySimArgs(['--list-targets', '--build'])).toThrow(/--list-targets cannot be combined/u)
    expect(() => parseDeploySimArgs(['--list-targets', '--cleanup', 'm.json'])).toThrow(/--list-targets cannot be combined/u)
    expect(() => parseDeploySimArgs(['--list-targets', '--target', 'local-docker'])).toThrow(/--list-targets cannot be combined/u)
    expect(() => parseDeploySimArgs(['--cleanup', 'm.json', '--target', 'local-docker'])).toThrow(/cannot be combined/u)
    expect(() => parseDeploySimArgs(['--isolated', '--shared-stack'])).toThrow(/mutually exclusive/u)
    expect(() => parseDeploySimArgs(['--shared-stack', '--port-base', '3380'])).toThrow(/only supported in isolated mode/u)
    expect(() => parseDeploySimArgs(['--shared-stack', '--ops-drill'])).toThrow(/only supported in isolated mode/u)
    expect(() => parseDeploySimArgs(['--shared-stack', '--fault-drill'])).toThrow(/only supported in isolated mode/u)
    expect(() => parseDeploySimArgs(['--ops-drill', '--seats', 'core'])).toThrow(/requires --seats all/u)
    expect(() => parseDeploySimArgs(['--fault-drill', '--seats', 'ceo,cfo'])).toThrow(/at least one consult-only seat/u)
    expect(() => parseDeploySimArgs(['--target-seats', 'ceo'])).toThrow(/cannot include "ceo"/u)
    expect(() => parseDeploySimArgs(['--target-seats', 'cfo,cfo'])).toThrow(/duplicate role/u)
    expect(() => parseDeploySimArgs(['--target-seats', 'vp-eng'])).toThrow(/not included in --seats/u)
    expect(() => parseDeploySimArgs(['--cleanup', 'm.json', '--ops-drill'])).toThrow(/cannot be combined/u)
    expect(() => parseDeploySimArgs(['--cleanup', 'm.json', '--fault-drill'])).toThrow(/cannot be combined/u)
    expect(() => parseDeploySimArgs(['--cleanup', 'm.json', '--target-seats', 'cfo'])).toThrow(/cannot be combined/u)
    expect(() => parseDeploySimArgs(['--cleanup', 'm.json', '--live-llm'])).toThrow(/cannot be combined/u)
    expect(() => parseDeploySimArgs(['--port-base', '80'])).toThrow(/invalid --port-base/u)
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

  it('derives bounded isolated namespaces, compose env overrides, and enforces safe cleanup targets', () => {
    const shortNs = deriveIsolatedSimNamespace('pev-20261226-ab12')
    expect(shortNs).toEqual({
      project: 'company-s4-sim-pev-20261226-ab12',
      prefix: 'company-s4-sim-pev-20261226-ab12',
      network: 'company-s4-sim-pev-20261226-ab12-net',
    })
    const longNonce = 'PEV_20261226_very_long_nonce_identifier_that_exceeds_limit_1'
    const longNs = deriveIsolatedSimNamespace(longNonce)
    expect(longNs.prefix.startsWith('company-s4-sim-')).toBe(true)
    expect(longNs.prefix.length).toBeLessThanOrEqual(39)
    expect(longNs.network).toBe(`${longNs.prefix}-net`)
    expect(assertSafeCleanupTarget({
      mode: 'isolated',
      composeProject: longNs.project,
      containerPrefix: longNs.prefix,
      networkName: longNs.network,
    })).toEqual(longNs)

    // Underscore, trailing dash, and uppercase letters get hash-disambiguated so distinct nonces never collide.
    expect(deriveIsolatedSimNamespace('abcd_').prefix).not.toBe(deriveIsolatedSimNamespace('abcd-').prefix)
    expect(deriveIsolatedSimNamespace('Pev-2026').prefix).not.toBe(deriveIsolatedSimNamespace('pev-2026').prefix)

    const env = buildIsolatedComposeEnv({ project: shortNs.project, prefix: shortNs.prefix, portBase: 3280 })
    expect(env.DSH_SIM_PROJECT).toBe(shortNs.project)
    expect(env.DSH_HUB_HOST_PORT).toBe('3280')
    expect(env.DSH_CEO_HOST_PORT).toBe('3281')
    expect(env.DSH_CEO_PUBLIC_URL).toBe('http://127.0.0.1:3281')
    expect(env.DSH_COO_HOST_PORT).toBe('3286')
    expect(env.DSH_COO_TRUSTED_HOSTS).toBe('127.0.0.1:3286,localhost:3286')

    expect(() => assertSafeCleanupTarget({
      mode: 'shared',
      composeProject: 'company-s4-sim-safe',
      containerPrefix: 'company-s4-sim-safe',
      networkName: 'company-s4-sim-safe-net',
    })).toThrow(/refusing --cleanup for mode=shared/u)
    expect(() => assertSafeCleanupTarget({
      mode: 'isolated',
      composeProject: 'company-s4-local',
      containerPrefix: 'company-s4-local',
      networkName: 'company-s4-local-net',
    })).toThrow(/unsafe composeProject/u)
    expect(() => assertSafeCleanupTarget({
      mode: 'isolated',
      composeProject: 'company-s4-sim-abc',
      containerPrefix: 'company-s4',
      networkName: 'company-s4-sim-abc-net',
    })).toThrow(/mismatched containerPrefix/u)
    expect(() => assertSafeCleanupTarget({
      mode: 'isolated',
      composeProject: 'company-s4-sim-abc',
      containerPrefix: 'company-s4-sim-abc',
      networkName: 'company-s4-net',
    })).toThrow(/unexpected networkName/u)
    expect(() => assertSafeCleanupTarget({
      mode: 'isolated',
      nonce: 'pev-20261226-ab12',
      composeProject: 'company-s4-sim-other',
      containerPrefix: 'company-s4-sim-other',
      networkName: 'company-s4-sim-other-net',
    })).toThrow(/does not match derived namespace/u)
  })

  it('validates P-E-V challenge nonce charset, leading char, and length fail-closed', () => {
    expect(validateSimNonce('pev_2026-12-26')).toBe('pev_2026-12-26')
    expect(() => validateSimNonce('-leading-dash')).toThrow(/invalid --nonce/u)
    expect(() => validateSimNonce('--flag-like')).toThrow(/invalid --nonce/u)
    expect(() => validateSimNonce('a;rm -rf /')).toThrow(/invalid --nonce/u)
    expect(() => validateSimNonce('../escape')).toThrow(/invalid --nonce/u)
    expect(() => validateSimNonce('a'.repeat(65))).toThrow(/invalid --nonce/u)
  })

  it('builds neutral v2 trace manifests, parses v1/v2, and detects neutrality violations', () => {
    const ns = deriveIsolatedSimNamespace('pev-20261226-demo')
    const ports = simPortsFromBase(3280)
    const hubWithExtra = Object.assign(
      {
        container: `${ns.prefix}-hub`,
        dbPath: '/data/hub.sqlite',
        noticeTag: 'sim-notice-pev-20261226-demo',
        threadKey: 'sim-thread-pev-20261226-demo',
        simSlug: 'sim-pev-20261226-demo',
      },
      { passed: true, verdict: 'PASS', summary: 'leaked conclusion' },
    )
    const liveLlmWithExtra = Object.assign(
      {
        ceoContainer: `${ns.prefix}-ceo`,
        ceoSessionId: 'session-1234',
        ceoSessionPath: '/data/home/sessions/--data-workspace--/session-1234/session.v4.jsonl.zstd',
        hubConsultId: 'consult_abcd',
        cfoContainer: `${ns.prefix}-cfo`,
        cfoDutySessionPath: '/data/home/sessions/--data-home-duty-workspace--/duty-xyz/session.v4.jsonl.zstd',
        cfoInboxPath: '/data/workspace/.dsh-company/collaboration-inbox.json',
      },
      { passed: true, verdict: 'PASS', token: 'secret-token' },
    )
    const manifest = buildDeploySimTraceManifest({
      mode: 'isolated',
      composeProject: ns.project,
      containerPrefix: ns.prefix,
      networkName: ns.network,
      ports: { hub: ports.hub, seats: { ceo: ports.seats.ceo, cfo: ports.seats.cfo } },
      nonce: 'pev-20261226-demo',
      startedAt: '2026-12-26T02:30:00.000Z',
      finishedAt: '2026-12-26T02:30:12.000Z',
      gitHead: '887a6810',
      gitDirty: false,
      gitDirtyCount: 0,
      imageTag: 'dsh-company-s4:local',
      imageId: 'sha256:4b66b2d76cf3',
      seats: ['ceo', 'cfo'],
      containers: [
        {
          name: `${ns.prefix}-hub`,
          role: 'hub',
          containerId: '2708f13de68a',
          ipAddress: '172.20.0.2',
          mounts: [{ name: `${ns.prefix}-hub-data`, destination: '/data' }],
        },
        {
          name: `${ns.prefix}-ceo`,
          role: 'ceo',
          containerId: '5dd1e2359555',
          ipAddress: '172.20.0.6',
          mounts: [
            { name: `${ns.prefix}-ceo-home`, destination: '/data/home' },
            { name: `${ns.prefix}-ceo-workspace`, destination: '/data/workspace' },
          ],
        },
      ],
      hub: hubWithExtra,
      liveLlm: liveLlmWithExtra,
    })
    expect(manifest.schemaVersion).toBe(2)
    expect(manifest.mode).toBe('isolated')
    expect(manifest.gitDirty).toBe(false)
    const serialized = JSON.stringify(manifest)
    expect(findManifestNeutralityViolations(serialized)).toEqual([])
    expect(parseDeploySimTraceManifest(serialized)).toEqual(manifest)

    // Neutrality checker rejects forbidden keys, verdict text, API key name, and sk- secret prefixes,
    // without false-positiving on normal words or exact validated coordinate fields (incl. liveLlm containers).
    expect(findManifestNeutralityViolations('{"note":"disk-1 task-2"}')).toEqual([])
    expect(findManifestNeutralityViolations('{"nonce":"BYPASS-01","hub":{"simSlug":"sim-BYPASS-01"}}')).toEqual([])
    expect(findManifestNeutralityViolations('{"nonce":"FAILover-1","hub":{"simSlug":"sim-FAILover-1"}}')).toEqual([])
    const skNonceManifest = JSON.stringify({
      ...manifest,
      nonce: 'pev-sk-01',
      composeProject: 'company-s4-sim-pev-sk-01',
      containerPrefix: 'company-s4-sim-pev-sk-01',
      networkName: 'company-s4-sim-pev-sk-01-net',
      containers: [{
        name: 'company-s4-sim-pev-sk-01-ceo',
        role: 'ceo',
        containerId: 'abc',
        ipAddress: '172.21.0.2',
        mounts: [{ name: 'company-s4-sim-pev-sk-01-ceo-home', destination: '/data/home' }],
      }],
      hub: {
        container: 'company-s4-sim-pev-sk-01-hub',
        dbPath: '/data/hub.sqlite',
        noticeTag: 'sim-notice-pev-sk-01',
        threadKey: 'sim-thread-pev-sk-01',
        simSlug: 'sim-pev-sk-01',
      },
      opsDrill: {
        anchorDocPath: '.dsh-company/deliverables/sim-pev-sk-01/drafts/ceo.md',
        tamperPath: '/data/workspace/.dsh-company/sim-ops-tamper-pev-sk-01.txt',
        rotatedRole: 'cfo',
        expectedMinSeatEpoch: 2,
        backupDirRemoved: 'runtime/tmp/sim-ops-backup-pev-sk-01',
      },
      faultDrill: {
        targetRole: 'cmo',
        targetContainer: 'company-s4-sim-pev-sk-01-cmo',
        offlineNoticeTag: 'sim-offline-notice-pev-sk-01',
        offlineThreadKey: 'sim-offline-thread-pev-sk-01',
        offlineConsultId: 'consult_off1',
        offlineDutySessionPath: '/data/home/sessions/--data-home-duty-workspace--/duty-off/session.v4.jsonl.zstd',
      },
      liveLlm: {
        ceoContainer: 'company-s4-sim-pev-sk-01-ceo',
        ceoSessionId: 'session-1',
        ceoSessionPath: '/data/home/sessions/--data-workspace--/session-1/session.v4.jsonl.zstd',
        cfoContainer: 'company-s4-sim-pev-sk-01-cfo',
        cfoInboxPath: '/data/workspace/.dsh-company/collaboration-inbox.json',
        targets: [
          {
            role: 'cfo',
            tier1Scope: 'draft',
            ceoSessionId: 'session-1',
            ceoSessionPath: '/data/home/sessions/--data-workspace--/session-1/session.v4.jsonl.zstd',
            hubConsultId: 'consult_cfo1',
            targetContainer: 'company-s4-sim-pev-sk-01-cfo',
            targetInboxPath: '/data/workspace/.dsh-company/collaboration-inbox.json',
          },
          {
            role: 'vp-eng',
            tier1Scope: 'consult-only',
            ceoSessionId: 'session-2',
            ceoSessionPath: '/data/home/sessions/--data-workspace--/session-2/session.v4.jsonl.zstd',
            hubConsultId: 'consult_eng1',
            targetContainer: 'company-s4-sim-pev-sk-01-vp-eng',
            targetInboxPath: '/data/workspace/.dsh-company/collaboration-inbox.json',
          },
        ],
      },
    })
    expect(findManifestNeutralityViolations(skNonceManifest)).toEqual([])
    const parsedOps = parseDeploySimTraceManifest(skNonceManifest)
    expect(parsedOps.opsDrill).toEqual({
      anchorDocPath: '.dsh-company/deliverables/sim-pev-sk-01/drafts/ceo.md',
      tamperPath: '/data/workspace/.dsh-company/sim-ops-tamper-pev-sk-01.txt',
      rotatedRole: 'cfo',
      expectedMinSeatEpoch: 2,
      backupDirRemoved: 'runtime/tmp/sim-ops-backup-pev-sk-01',
    })
    expect(parsedOps.faultDrill?.targetRole).toBe('cmo')
    expect(parsedOps.liveLlm?.targets).toHaveLength(2)
    expect(() => parseDeploySimTraceManifest(JSON.stringify({
      ...manifest,
      faultDrill: {
        targetRole: 'cfo',
        targetContainer: 'company-s4-sim-pev-20261226-ab12-cfo',
        offlineNoticeTag: 'sim-offline-notice-pev-20261226-ab12',
        offlineThreadKey: 'sim-offline-thread-pev-20261226-ab12',
      },
    }))).toThrow(/expected consult-only seat/u)
    expect(() => parseDeploySimTraceManifest(JSON.stringify({
      ...manifest,
      faultDrill: {
        targetRole: 'cmo',
        targetContainer: 'company-s4-sim-pev-20261226-ab12-cmo',
        offlineNoticeTag: 'sim-offline-notice-wrong',
        offlineThreadKey: 'sim-offline-thread-pev-20261226-ab12',
      },
    }))).toThrow(/offlineNoticeTag/u)
    expect(() => parseDeploySimTraceManifest(JSON.stringify({
      ...manifest,
      opsDrill: {
        anchorDocPath: '.dsh-company/deliverables/sim-pev-20261226-ab12/drafts/ceo.md',
        tamperPath: '/data/workspace/.dsh-company/sim-ops-tamper-pev-20261226-ab12.txt',
        rotatedRole: 'cfo',
        expectedMinSeatEpoch: 1,
        backupDirRemoved: 'runtime/tmp/sim-ops-backup-pev-20261226-ab12',
      },
    }))).toThrow(/expectedMinSeatEpoch/u)
    expect(() => parseDeploySimTraceManifest(JSON.stringify({
      ...manifest,
      opsDrill: {
        anchorDocPath: '.dsh-company/deliverables/sim-wrong/drafts/ceo.md',
        tamperPath: '/data/workspace/.dsh-company/sim-ops-tamper-pev-20261226-ab12.txt',
        rotatedRole: 'cfo',
        expectedMinSeatEpoch: 2,
        backupDirRemoved: 'runtime/tmp/sim-ops-backup-pev-20261226-ab12',
      },
    }))).toThrow(/anchorDocPath/u)
    // Real sk- secrets and verdict text MUST be rejected even inside coordinate fields.
    const fakeLongSecret = ['sk', '0123456789abcdef0123456789abcdef'].join('-')
    const fakeLiveSecret = ['sk', 'live-1234567890abcdef'].join('-')
    expect(findManifestNeutralityViolations(JSON.stringify({ nonce: fakeLongSecret })).length).toBeGreaterThan(0)
    expect(findManifestNeutralityViolations('{"nonce":"ab12","hub":{"threadKey":"VERDICT: PASS"}}').length).toBeGreaterThan(0)
    expect(findManifestNeutralityViolations('{"containers":[{"name":"VERDICT: FAIL"}]}').length).toBeGreaterThan(0)
    const badMount = JSON.stringify({ containers: [{ mounts: [{ name: fakeLiveSecret }] }] })
    expect(findManifestNeutralityViolations(badMount).length).toBeGreaterThan(0)
    expect(findManifestNeutralityViolations(`{"verdict":"PASS","x":"${API_KEY_LABEL}"}`).length).toBeGreaterThanOrEqual(2)
    expect(findManifestNeutralityViolations('{"hubToken":"abc"}').length).toBeGreaterThan(0)
    expect(findManifestNeutralityViolations('{"note":"FAIL"}').length).toBeGreaterThan(0)
    expect(findManifestNeutralityViolations('{"note":"sk-fake-secret"}').length).toBeGreaterThan(0)
    expect(findManifestNeutralityViolations('not json')).toEqual(['manifest is not valid JSON'])

    // v2 rejects inconsistent gitDirty vs gitDirtyCount and non-integer hub port.
    const inconsistentV2 = JSON.stringify({ ...manifest, gitDirty: false, gitDirtyCount: 5 })
    expect(() => parseDeploySimTraceManifest(inconsistentV2)).toThrow(/conflicts with gitDirtyCount/u)
    const floatHubPort = JSON.stringify({ ...manifest, ports: { ...manifest.ports, hub: 3280.5 } })
    expect(() => parseDeploySimTraceManifest(floatHubPort)).toThrow(/invalid port entry manifest\.ports\.hub/u)
    const badThreadKey = JSON.stringify({ ...manifest, hub: { ...manifest.hub, threadKey: fakeLongSecret } })
    expect(() => parseDeploySimTraceManifest(badThreadKey)).toThrow(/invalid manifest\.hub\.threadKey/u)

    // Backwards compatibility: schemaVersion 1 synthesizes shared-stack defaults, keeping gitDirty unknown (undefined).
    const v1 = parseDeploySimTraceManifest(JSON.stringify({
      schemaVersion: 1,
      nonce: 'pev-20261226-legacy',
      startedAt: '2026-12-26T02:30:00.000Z',
      finishedAt: '2026-12-26T02:30:04.000Z',
      gitHead: '887a6810',
      imageTag: 'dsh-company-s4:local',
      imageId: 'sha256:4b66b2d76cf3',
      seats: ['ceo', 'cfo'],
      containers: [],
      hub: {
        container: 'company-s4-hub',
        dbPath: '/data/hub.sqlite',
        noticeTag: 'sim-notice-pev-20261226-legacy',
        threadKey: 'sim-thread-pev-20261226-legacy',
        simSlug: 'sim-pev-20261226-legacy',
      },
    }))
    expect(v1.mode).toBe('shared')
    expect(v1.composeProject).toBe('company-s4-local')
    expect(v1.ports.hub).toBe(3180)
    expect(v1.ports.seats.ceo).toBe(3181)
    expect(v1.gitDirty).toBeUndefined()
    expect(v1.gitDirtyCount).toBeUndefined()
    expect(() => parseDeploySimTraceManifest('{"schemaVersion":99}')).toThrow(/unsupported manifest schemaVersion/u)
    expect(() => parseDeploySimTraceManifest(JSON.stringify({
      ...manifest,
      hub: { ...manifest.hub, simSlug: 'bad;rm -rf /' },
    }))).toThrow(/invalid manifest\.hub\.simSlug/u)
  })

  it('compose.isolated.yaml namespaces every service, volume, and network defined in compose.yaml', () => {
    const base = parse(readFileSync(join(ROOT, 'tools/deploy/compose.yaml'), 'utf8')) as {
      readonly services: Record<string, unknown>
      readonly volumes: Record<string, unknown>
      readonly networks: Record<string, unknown>
    }
    const iso = parse(readFileSync(join(ROOT, 'tools/sim/deploy/compose.isolated.yaml'), 'utf8')) as {
      readonly name?: string
      readonly services: Record<string, { readonly container_name?: string }>
      readonly volumes: Record<string, { readonly name?: string }>
      readonly networks: Record<string, { readonly name?: string }>
    }
    expect(iso.name).toContain('DSH_SIM_PROJECT')
    expect(Object.keys(iso.services).sort()).toEqual(Object.keys(base.services).sort())
    for (const [svc, cfg] of Object.entries(iso.services)) {
      expect(cfg.container_name, `service ${svc} missing DSH_SIM_PREFIX container_name`).toBe(`\${DSH_SIM_PREFIX:?set DSH_SIM_PREFIX}-${svc}`)
    }
    expect(Object.keys(iso.volumes).sort()).toEqual(Object.keys(base.volumes).sort())
    for (const [vol, cfg] of Object.entries(iso.volumes)) {
      expect(cfg.name, `volume ${vol} missing DSH_SIM_PREFIX name`).toBe(`\${DSH_SIM_PREFIX:?set DSH_SIM_PREFIX}-${vol}`)
    }
    expect(Object.keys(iso.networks).sort()).toEqual(Object.keys(base.networks).sort())
    expect(iso.networks.company?.name).toBe('${DSH_SIM_PREFIX:?set DSH_SIM_PREFIX}-net')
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

  it('formats runtime image byte sizes consistently against MAX_SIM_IMAGE_BYTES', () => {
    expect(MAX_SIM_IMAGE_BYTES).toBe(1_500_000_000)
    expect(formatImageByteSize(1_054_321_000)).toBe('1.05GB')
    expect(formatImageByteSize(1_000_000_000)).toBe('1.00GB')
    expect(formatImageByteSize(950_400_000)).toBe('950.4MB')
    expect(() => formatImageByteSize(0)).toThrow(/invalid image byte size/u)
    expect(() => formatImageByteSize(-1)).toThrow(/invalid image byte size/u)
    expect(() => formatImageByteSize(Number.NaN)).toThrow(/invalid image byte size/u)
  })

  it('detects consult-only B10 deliverable write violations in isolated and shared modes', () => {
    const startMs = Date.parse('2026-12-26T00:00:00.000Z')
    const endMs = Date.parse('2026-12-26T00:10:00.000Z')
    const preWindow = '2026-12-25T23:59:59.000Z'
    const inWindow = Date.parse('2026-12-26T00:05:00.000Z')

    expect(findConsultOnlyWriteViolations({
      mode: 'isolated',
      role: 'cmo',
      startMs,
      endMs,
      hubDocsOwnedByRole: [],
      dutyDeliverableFiles: [],
      workspaceDeliverableFiles: [],
    })).toEqual([])

    expect(findConsultOnlyWriteViolations({
      mode: 'isolated',
      role: 'vp-eng',
      startMs,
      endMs,
      hubDocsOwnedByRole: [{ path: '.dsh-company/deliverables/a.md', updatedAt: null }],
      dutyDeliverableFiles: ['/data/home/duty-workspace/.dsh-company/deliverables/d.md'],
      workspaceDeliverableFiles: ['/data/workspace/.dsh-company/deliverables/w.md'],
    })).toEqual([
      'vp-eng:hub-doc:.dsh-company/deliverables/a.md',
      'vp-eng:duty-file:/data/home/duty-workspace/.dsh-company/deliverables/d.md',
      'vp-eng:workspace-file:/data/workspace/.dsh-company/deliverables/w.md',
    ])

    expect(findConsultOnlyWriteViolations({
      mode: 'shared',
      role: 'cmo',
      startMs,
      endMs,
      hubDocsOwnedByRole: [
        { path: '.dsh-company/deliverables/old.md', updatedAt: preWindow },
        { path: '.dsh-company/deliverables/new.md', updatedAt: inWindow },
        { path: '.dsh-company/deliverables/null-ts.md', updatedAt: null },
      ],
      dutyDeliverableFiles: ['/data/home/duty-workspace/.dsh-company/deliverables/duty.md'],
      workspaceDeliverableFiles: ['/data/workspace/.dsh-company/deliverables/preexisting.md'],
    })).toEqual([
      'cmo:hub-doc:.dsh-company/deliverables/new.md',
      'cmo:duty-file:/data/home/duty-workspace/.dsh-company/deliverables/duty.md',
    ])
  })
})
