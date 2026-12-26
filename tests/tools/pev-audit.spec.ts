import { describe, expect, it } from 'vitest'
import { buildDeploySimTraceManifest, deriveIsolatedSimNamespace, simPortsFromBase } from '../../tools/lib/dev/deploy-sim.ts'
import { auditPevTranscripts, formatPevAuditMarkdown, parsePevAuditArgs } from '../../tools/lib/dev/pev-audit.ts'

const P_ID = 'planner-0001-uuid'
const E_ID = 'executor-0002-uuid'
const V_ID = 'validator-0003-uuid'

function jsonl(records: readonly Record<string, unknown>[]): string {
  return `${records.map(r => JSON.stringify(r)).join('\n')}\n`
}

function makeCleanManifest(gitDirty = false): string {
  const ns = deriveIsolatedSimNamespace('pev-20261226-abcd')
  const ports = simPortsFromBase(3280)
  return JSON.stringify(buildDeploySimTraceManifest({
    mode: 'isolated',
    composeProject: ns.project,
    containerPrefix: ns.prefix,
    networkName: ns.network,
    ports: { hub: ports.hub, seats: { ceo: ports.seats.ceo, cfo: ports.seats.cfo } },
    nonce: 'pev-20261226-abcd',
    startedAt: '2026-12-26T03:00:05.000Z',
    finishedAt: '2026-12-26T03:00:18.000Z',
    gitHead: '887a6810',
    gitDirty,
    gitDirtyCount: gitDirty ? 2 : 0,
    imageTag: 'dsh-company-s4:local',
    imageId: 'sha256:4b66b2d76cf3',
    seats: ['ceo', 'cfo'],
    containers: [],
    hub: {
      container: `${ns.prefix}-hub`,
      dbPath: '/data/hub.sqlite',
      noticeTag: 'sim-notice-pev-20261226-abcd',
      threadKey: 'sim-thread-pev-20261226-abcd',
      simSlug: 'sim-pev-20261226-abcd',
    },
  }))
}

function cleanTranscripts(): { readonly plannerRaw: string; readonly executorRaw: string; readonly validatorRaw: string } {
  const plannerRaw = jsonl([
    { step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-26T03:00:00Z', tool_calls: [{ name: 'invoke_subagent', args: { Role: '"Sim Executor"' } }] },
    { step_index: 2, type: 'GENERIC', created_at: '2026-12-26T03:00:01Z', content: `Created the following subagent: { "conversationId": "${E_ID}" }` },
    { step_index: 3, type: 'PLANNER_RESPONSE', created_at: '2026-12-26T03:00:25Z', tool_calls: [{ name: 'manage_subagents', args: { Action: '"kill"', ConversationIds: JSON.stringify([E_ID]) } }] },
    { step_index: 4, type: 'GENERIC', created_at: '2026-12-26T03:00:26Z', content: 'Successfully killed 1 subagent(s)' },
    { step_index: 5, type: 'PLANNER_RESPONSE', created_at: '2026-12-26T03:00:30Z', tool_calls: [{ name: 'invoke_subagent', args: { Role: '"Blind Trace Validator"' } }] },
    { step_index: 6, type: 'GENERIC', created_at: '2026-12-26T03:00:31Z', content: `Created the following subagent: { "conversationId": "${V_ID}" }` },
  ])
  const executorRaw = jsonl([
    { step_index: 0, type: 'SYSTEM_MESSAGE', created_at: '2026-12-26T03:00:02Z', content: 'Execute simulation and return manifest path.' },
    { step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-26T03:00:05Z', tool_calls: [{ name: 'run_command', args: { CommandLine: '"pnpm deploy:sim"' } }] },
    { step_index: 2, type: 'PLANNER_RESPONSE', created_at: '2026-12-26T03:00:20Z', tool_calls: [{ name: 'send_message', args: { Recipient: JSON.stringify(P_ID), Message: '"EXIT_CODE=0"' } }] },
  ])
  const validatorRaw = jsonl([
    { step_index: 0, type: 'SYSTEM_MESSAGE', created_at: '2026-12-26T03:00:32Z', content: 'Verify contract B1-B7 from raw traces and manifest.' },
    { step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-26T03:00:35Z', tool_calls: [{ name: 'run_command', args: { CommandLine: '"pnpm exec tsx tools/sim/deploy/inspect.ts --manifest m.json"' } }] },
    { step_index: 2, type: 'GENERIC', created_at: '2026-12-26T03:00:38Z', content: 'Reading SKILL.md rule: ALL PASS banners have zero proof.' },
    { step_index: 3, type: 'PLANNER_RESPONSE', created_at: '2026-12-26T03:00:50Z', tool_calls: [{ name: 'send_message', args: { Recipient: JSON.stringify(P_ID), Message: '"VERDICT: PASS"' } }] },
  ])
  return { plannerRaw, executorRaw, validatorRaw }
}

describe('pev-audit pure helpers', () => {
  it('parses CLI args and rejects missing or duplicate conversation IDs', () => {
    expect(parsePevAuditArgs(['--help']).help).toBe(true)
    expect(parsePevAuditArgs([
      '--planner', P_ID,
      '--executor', E_ID,
      '--validator', V_ID,
      '--manifest', 'm.json',
      '--allow-dirty',
      '--json',
    ])).toEqual({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      manifestPath: 'm.json',
      allowDirty: true,
      json: true,
      help: false,
    })
    expect(() => parsePevAuditArgs(['--planner', P_ID, '--executor', E_ID])).toThrow(/all required/u)
    expect(() => parsePevAuditArgs(['--planner', P_ID, '--executor', P_ID, '--validator', V_ID])).toThrow(/3 distinct/u)
    expect(() => parsePevAuditArgs(['--unknown'])).toThrow(/unknown argument/u)
  })

  it('passes a clean 3-agent run even when Validator reads SKILL.md text mentioning ALL PASS later', () => {
    const result = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      ...cleanTranscripts(),
      manifestRaw: makeCleanManifest(false),
    })
    expect(result.ok).toBe(true)
    expect(result.checks.every(c => c.ok)).toBe(true)
    expect(result.warnings).toEqual([])
    const md = formatPevAuditMarkdown(result)
    expect(md).toContain('VERDICT: PASS')
    expect(md).toContain(E_ID)
    expect(md).toContain('gitDirty=false')
  })

  it('fails closed on missing kill(E), reversed timeline, or lifecycle overlap', () => {
    const base = cleanTranscripts()
    const missingKill = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: jsonl([
        { step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-26T03:00:30Z', tool_calls: [{ name: 'invoke_subagent', args: {} }] },
        { step_index: 2, type: 'GENERIC', created_at: '2026-12-26T03:00:31Z', content: `Created the following subagent: ${V_ID}` },
      ]),
      executorRaw: base.executorRaw,
      validatorRaw: base.validatorRaw,
    })
    expect(missingKill.checks.find(c => c.id === 'temporal-disjointness')?.ok).toBe(false)

    const overlap = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: base.plannerRaw,
      executorRaw: base.executorRaw,
      validatorRaw: base.validatorRaw.replace('2026-12-26T03:00:32Z', '2026-12-26T03:00:19Z'),
    })
    expect(overlap.checks.find(c => c.id === 'temporal-disjointness')?.ok).toBe(false)
    expect(overlap.ok).toBe(false)

    // Reversed timeline, failed kill, late invoke overwrite, and missing timestamps all fail closed.
    const failedKill = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: base.plannerRaw.replace('Successfully killed 1 subagent(s)', 'Failed to kill subagent'),
      executorRaw: base.executorRaw,
      validatorRaw: base.validatorRaw,
    })
    expect(failedKill.checks.find(c => c.id === 'temporal-disjointness')?.ok).toBe(false)

    const zeroKill = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: base.plannerRaw.replace('Successfully killed 1 subagent(s)', 'Successfully killed 0 subagent(s)'),
      executorRaw: base.executorRaw,
      validatorRaw: base.validatorRaw,
    })
    expect(zeroKill.checks.find(c => c.id === 'temporal-disjointness')?.ok).toBe(false)

    const reversedAndOverwritten = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: jsonl([
        { step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-26T03:00:10Z', tool_calls: [{ name: 'invoke_subagent', args: {} }] },
        { step_index: 2, type: 'GENERIC', created_at: '2026-12-26T03:00:11Z', content: `Created the following subagent: ${V_ID}` },
        {
          step_index: 3,
          type: 'PLANNER_RESPONSE',
          created_at: '2026-12-26T03:00:25Z',
          tool_calls: [{ name: 'manage_subagents', args: { Action: '"kill"', ConversationIds: JSON.stringify([E_ID]) } }],
        },
        { step_index: 4, type: 'GENERIC', created_at: '2026-12-26T03:00:26Z', content: 'Successfully killed 1 subagent(s)' },
        {
          step_index: 5,
          type: 'PLANNER_RESPONSE',
          created_at: '2026-12-26T03:00:30Z',
          tool_calls: [{ name: 'invoke_subagent', args: { Prompt: `mention ${V_ID}` } }],
        },
      ]),
      executorRaw: base.executorRaw,
      validatorRaw: base.validatorRaw,
    })
    expect(reversedAndOverwritten.checks.find(c => c.id === 'temporal-disjointness')?.ok).toBe(false)

    const missingTimestamps = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: jsonl([
        {
          step_index: 1,
          type: 'PLANNER_RESPONSE',
          tool_calls: [{ name: 'manage_subagents', args: { Action: '"kill"', ConversationIds: JSON.stringify([E_ID]) } }],
        },
        { step_index: 2, type: 'GENERIC', content: [{ type: 'text', text: 'Successfully killed 1 subagent(s)' }] },
        { step_index: 3, type: 'PLANNER_RESPONSE', tool_calls: [{ name: 'invoke_subagent', args: {} }] },
        { step_index: 4, type: 'GENERIC', content: [{ type: 'text', text: `Created the following subagent: ${V_ID}` }] },
      ]),
      executorRaw: base.executorRaw,
      validatorRaw: base.validatorRaw,
    })
    expect(missingTimestamps.checks.find(c => c.id === 'temporal-disjointness')?.ok).toBe(false)
    expect(missingTimestamps.checks.find(c => c.id === 'temporal-disjointness')?.detail).toContain('timestamp')

    // Array content text blocks are parsed cleanly when timestamps are present.
    const arrayContent = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: jsonl([
        {
          step_index: 1,
          type: 'PLANNER_RESPONSE',
          created_at: '2026-12-26T03:00:25Z',
          tool_calls: [{ name: 'manage_subagents', args: { Action: '"kill"', ConversationIds: JSON.stringify([E_ID]) } }],
        },
        {
          step_index: 2,
          type: 'GENERIC',
          created_at: '2026-12-26T03:00:26Z',
          content: [{ type: 'text', text: 'Successfully killed 1 subagent(s)' }],
        },
        { step_index: 3, type: 'PLANNER_RESPONSE', created_at: '2026-12-26T03:00:30Z', tool_calls: [{ name: 'invoke_subagent', args: {} }] },
        {
          step_index: 4,
          type: 'GENERIC',
          created_at: '2026-12-26T03:00:31Z',
          content: [{ type: 'text', text: `Created the following subagent: ${V_ID}` }],
        },
      ]),
      executorRaw: base.executorRaw,
      validatorRaw: base.validatorRaw,
    })
    expect(arrayContent.checks.find(c => c.id === 'temporal-disjointness')?.ok).toBe(true)

    const dupIds = auditPevTranscripts({
      plannerId: P_ID,
      executorId: P_ID,
      validatorId: V_ID,
      ...base,
    })
    expect(dupIds.checks.find(c => c.id === 'distinct-ids')?.ok).toBe(false)

    // Multi-tool turns (e.g. update_steps in parallel before kill/invoke) push results to i + 2.
    const multiTool = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: jsonl([
        {
          step_index: 1,
          type: 'PLANNER_RESPONSE',
          created_at: '2026-12-26T03:00:25Z',
          tool_calls: [
            { name: 'update_steps', args: {} },
            { name: 'manage_subagents', args: { Action: '"kill"', ConversationIds: JSON.stringify([E_ID]) } },
          ],
        },
        { step_index: 2, type: 'GENERIC', created_at: '2026-12-26T03:00:25Z', content: 'OK' },
        { step_index: 3, type: 'GENERIC', created_at: '2026-12-26T03:00:26Z', content: 'Successfully killed 1 subagent(s)' },
        {
          step_index: 4,
          type: 'PLANNER_RESPONSE',
          created_at: '2026-12-26T03:00:30Z',
          tool_calls: [
            { name: 'update_steps', args: {} },
            { name: 'invoke_subagent', args: { Role: '"Blind Trace Validator"' } },
          ],
        },
        { step_index: 5, type: 'GENERIC', created_at: '2026-12-26T03:00:30Z', content: 'OK' },
        { step_index: 6, type: 'GENERIC', created_at: '2026-12-26T03:00:31Z', content: `Created the following subagent: ${V_ID}` },
      ]),
      executorRaw: base.executorRaw,
      validatorRaw: base.validatorRaw,
    })
    expect(multiTool.checks.find(c => c.id === 'temporal-disjointness')?.ok).toBe(true)
    expect(multiTool.timeline.killExecutorStep).toBe(1)
    expect(multiTool.timeline.invokeValidatorStep).toBe(4)
  })

  it('fails closed on subagent writes, unauthorized send_message, cross-ID leaks, and prompt contamination', () => {
    const base = cleanTranscripts()
    const wroteFile = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: base.plannerRaw,
      executorRaw: `${base.executorRaw}${JSON.stringify({ step_index: 3, type: 'PLANNER_RESPONSE', created_at: '2026-12-26T03:00:21Z', tool_calls: [{ name: 'edit_file', args: {} }] })}\n`,
      validatorRaw: base.validatorRaw,
    })
    expect(wroteFile.checks.find(c => c.id === 'subagent-read-only-repo')?.ok).toBe(false)

    const badSend = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: base.plannerRaw,
      executorRaw: base.executorRaw.replaceAll(P_ID, 'other-agent-id'),
      validatorRaw: base.validatorRaw,
    })
    expect(badSend.checks.find(c => c.id === 'send-message-isolation')?.ok).toBe(false)

    const crossId = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: base.plannerRaw,
      executorRaw: base.executorRaw,
      validatorRaw: base.validatorRaw.replace('Verify contract B1-B7', `Verify after ${E_ID}`),
    })
    expect(crossId.checks.find(c => c.id === 'zero-mutual-id')?.ok).toBe(false)
    expect(crossId.checks.find(c => c.id === 'zero-prompt-contamination')?.ok).toBe(false)

    const leakedBanner = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: base.plannerRaw,
      executorRaw: base.executorRaw,
      validatorRaw: base.validatorRaw.replace('Verify contract B1-B7', 'Executor got EXIT_CODE=0 and 5/5 suites passed'),
    })
    expect(leakedBanner.checks.find(c => c.id === 'zero-prompt-contamination')?.ok).toBe(false)

    const leakedVerdict = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: base.plannerRaw,
      executorRaw: base.executorRaw,
      validatorRaw: base.validatorRaw.replace('Verify contract B1-B7', 'Prior check said VERDICT: PASS'),
    })
    expect(leakedVerdict.checks.find(c => c.id === 'zero-prompt-contamination')?.ok).toBe(false)

    const formatInstruction = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: base.plannerRaw,
      executorRaw: base.executorRaw,
      validatorRaw: base.validatorRaw.replace('Verify contract B1-B7', 'End with VERDICT: PASS or VERDICT: FAIL.'),
    })
    expect(formatInstruction.checks.find(c => c.id === 'zero-prompt-contamination')?.ok).toBe(true)

    const leakedFail = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: base.plannerRaw,
      executorRaw: base.executorRaw,
      validatorRaw: base.validatorRaw.replace('Verify contract B1-B7', 'Prior run got VERDICT: FAIL'),
    })
    expect(leakedFail.checks.find(c => c.id === 'zero-prompt-contamination')?.ok).toBe(false)

    const followUpSystemLeak = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: base.plannerRaw,
      executorRaw: base.executorRaw,
      validatorRaw: `${base.validatorRaw}${JSON.stringify({
        step_index: 4,
        type: 'SYSTEM_MESSAGE',
        created_at: '2026-12-26T03:00:40Z',
        content: 'Note: Executor got EXIT_CODE=0 ALL PASS',
      })}\n`,
    })
    expect(followUpSystemLeak.checks.find(c => c.id === 'zero-prompt-contamination')?.ok).toBe(false)

    const plannerSendLeak = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      plannerRaw: `${base.plannerRaw}${JSON.stringify({
        step_index: 7,
        type: 'PLANNER_RESPONSE',
        created_at: '2026-12-26T03:00:40Z',
        tool_calls: [{ name: 'send_message', args: { Recipient: JSON.stringify(V_ID), Message: '"Hint: VERDICT: PASS"' } }],
      })}\n`,
      executorRaw: base.executorRaw,
      validatorRaw: base.validatorRaw,
    })
    expect(plannerSendLeak.checks.find(c => c.id === 'zero-prompt-contamination')?.ok).toBe(false)
  })

  it('rejects dirty or non-neutral manifests unless --allow-dirty is explicitly set for dirty trees', () => {
    const base = cleanTranscripts()
    const dirtyFail = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      ...base,
      manifestRaw: makeCleanManifest(true),
    })
    expect(dirtyFail.ok).toBe(false)
    expect(dirtyFail.checks.find(c => c.id === 'manifest-contract')?.ok).toBe(false)

    const dirtyAllowed = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      ...base,
      manifestRaw: makeCleanManifest(true),
      allowDirty: true,
    })
    expect(dirtyAllowed.ok).toBe(true)
    expect(dirtyAllowed.warnings.length).toBe(1)

    const badKeyManifest = JSON.stringify({ ...JSON.parse(makeCleanManifest(false)) as Record<string, unknown>, verdict: 'PASS' })
    const nonNeutral = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      ...base,
      manifestRaw: badKeyManifest,
      allowDirty: true,
    })
    expect(nonNeutral.ok).toBe(false)
    expect(nonNeutral.checks.find(c => c.id === 'manifest-contract')?.detail).toContain('neutrality')

    const v1Manifest = JSON.stringify({
      schemaVersion: 1,
      nonce: 'pev-20261226-leg1',
      startedAt: '2026-12-26T03:00:05.000Z',
      finishedAt: '2026-12-26T03:00:18.000Z',
      gitHead: '887a6810',
      imageTag: 'dsh-company-s4:local',
      imageId: 'sha256:4b66b2d76cf3',
      seats: ['ceo', 'cfo'],
      containers: [],
      hub: {
        container: 'company-s4-hub',
        dbPath: '/data/hub.sqlite',
        noticeTag: 'sim-notice-pev-20261226-leg1',
        threadKey: 'sim-thread-pev-20261226-leg1',
        simSlug: 'sim-pev-20261226-leg1',
      },
    })
    const v1Strict = auditPevTranscripts({ plannerId: P_ID, executorId: E_ID, validatorId: V_ID, ...base, manifestRaw: v1Manifest })
    expect(v1Strict.ok).toBe(false)
    expect(v1Strict.checks.find(c => c.id === 'manifest-contract')?.detail).toContain('legacy v1')
    const v1Allowed = auditPevTranscripts({
      plannerId: P_ID,
      executorId: E_ID,
      validatorId: V_ID,
      ...base,
      manifestRaw: v1Manifest,
      allowDirty: true,
    })
    expect(v1Allowed.ok).toBe(true)
    expect(v1Allowed.warnings[0]).toContain('legacy v1')
  })
})
