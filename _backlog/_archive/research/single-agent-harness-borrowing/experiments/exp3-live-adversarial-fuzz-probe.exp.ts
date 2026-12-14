import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import { ToolCallId } from '../../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { mountAgentLoopTestDependencies } from '@deepseek-ai/dsh-agent-loop-testkit'
import { defineContentToolFixture, executeToolFixture } from '@deepseek-ai/dsh-tool-testkit'
import { redactHostPaths } from '../../../../packages/company-pack/src/host/fs/write-failure.ts'
import { registerWorkspaceFence } from '../../../../packages/company-pack/src/host/fs/workspace-fence.ts'
import { fenceVerdict, hostOwnedWorkspaceWrite } from '../../../../packages/company-pack/src/host/fs/workspace-fence-rules.ts'
import { registerPrdGate } from '../../../../packages/company-pack/src/host/commands/prd-gate.ts'
import {
  evaluateCompanyComplianceGuard,
  parseOrgRosterDirectReports,
} from '../../../../packages/company-pack/src/host/delegation/compliance-guards.ts'
import { registerSubagentRetry } from '../../../../packages/company-pack/src/host/delegation/subagent-retry.ts'
import { SUBAGENT_RETRY_SURFACE } from '../../../../packages/company-pack/src/lib/delegation/retry-policy.ts'
import { parseVerdictHeaderLine } from '../../../../packages/company-pack/src/lib/docs/verdict-hash.ts'
import {
  Context as MockCordisContext,
  createRealAgentHarness,
  emitAgentCreated,
} from '../../../../tests/support/cordis-agent-harness.ts'

const cleanupDirs: string[] = []
const disposers: Array<() => Promise<void> | void> = []

afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()?.()
  while (cleanupDirs.length > 0) {
    const dir = cleanupDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

function makeTempCompanyWs(): string {
  const dir = mkdtempSync(join(tmpdir(), 'exp3-fuzz-'))
  cleanupDirs.push(dir)
  mkdirSync(join(dir, '.dsh-company', 'kb'), { recursive: true })
  writeFileSync(join(dir, '.dsh-company', 'bundle.json'), '{"formatVersion":1}\n', 'utf8')
  writeFileSync(join(dir, '.dsh-company', 'kb', 'org.md'), '- CFO\n- VP-Eng\n', 'utf8')
  return dir
}

describe('EXP-3: live adversarial fuzz & leak probe on HEAD', () => {
  it('3a: redactHostPaths leaks non-.dsh-company host paths verbatim', () => {
    const macCred = ['', 'Users', 'alice', '.dsh', 'credentials.yaml'].join('/')
    const linuxPath = ['', 'home', 'bob', 'workspace', 'notes.md'].join('/')
    const tmpLeak = ['', 'tmp', 'dsh-secret-123.txt'].join('/')
    const winLeak = ['C:', 'Users', 'alice', 'company', '.dsh-company', 'kb', 'org.md'].join('\\')
    const companyPath = ['', 'Users', 'alice', 'proj', '.dsh-company', 'kb', 'org.md'].join('/')

    const samples = [
      { label: 'mac-dsh-cred', input: `EACCES: open ${macCred}`, out: redactHostPaths(`EACCES: open ${macCred}`) },
      { label: 'linux-home', input: `ENOENT: ${linuxPath}`, out: redactHostPaths(`ENOENT: ${linuxPath}`) },
      { label: 'tmp-file', input: `failed ${tmpLeak}`, out: redactHostPaths(`failed ${tmpLeak}`) },
      { label: 'win-backslash', input: `failed ${winLeak}`, out: redactHostPaths(`failed ${winLeak}`) },
      { label: 'company-ok', input: `error at ${companyPath}`, out: redactHostPaths(`error at ${companyPath}`) },
    ]

    const leakedNonCompany = samples.filter(s => s.label !== 'company-ok' && s.out.includes('alice') || s.out.includes('bob') || s.out.includes(tmpLeak))
    console.log('[EXP-3a]', JSON.stringify({ samples, leakedCount: leakedNonCompany.length }))
    expect(leakedNonCompany.length).toBeGreaterThanOrEqual(3)
    expect(samples.find(s => s.label === 'company-ok')?.out).toBe('error at .dsh-company/kb/org.md')
  })

  it('3b: subagent-retry under EN language leaks hardcoded Chinese and raw error.message', async () => {
    const leakHome = ['', 'Users', 'alice', '.dsh', 'secret.sock'].join('/')
    const host = new MockCordisContext()
    host.provide('subagents', {
      startActivation: async () => {
        throw new Error(`connect EACCES ${leakHome}`)
      },
    } as never)

    // Case 1: depth exceeded under English locale (vp-eng maxDepth is 3, so depth=3 => childDepth=4 > 3)
    const overDepth = createRealAgentHarness({ preset: 'vp-eng', delegationDepth: 3 })
    disposers.push(() => overDepth.disposeAgent(host), () => host.fiber.dispose())
    registerSubagentRetry(host, {
      surface: SUBAGENT_RETRY_SURFACE,
      language: { text: (_zh, en) => en },
    })
    await new Promise(r => setImmediate(r))
    emitAgentCreated(host, overDepth.agent)
    await new Promise(r => setImmediate(r))
    const signal = new AbortController().signal
    const depthTool = overDepth.tools.get('subagent_retry') as { execute: (a: unknown, e: unknown) => Promise<Record<string, unknown>> } | undefined
    const depthRes = await depthTool?.execute({ prompt: 'x', description: 'd', idempotent: true }, { agent: overDepth.agent, signal })

    // Case 2: start error leaking host path
    const normalDepth = createRealAgentHarness({ preset: 'vp-eng', delegationDepth: 0 })
    emitAgentCreated(host, normalDepth.agent)
    await new Promise(r => setImmediate(r))
    const startTool = normalDepth.tools.get('subagent_retry') as { execute: (a: unknown, e: unknown) => Promise<Record<string, unknown>> } | undefined
    const startRes = await startTool?.execute({ prompt: 'x', description: 'd', idempotent: true }, { agent: normalDepth.agent, signal })

    const depthDiag = String(depthRes?.diagnostic ?? '')
    const startDiag = String(startRes?.diagnostic ?? '')
    const depthLeaksCjk = /[\u3400-\u9fff]/u.test(depthDiag)
    const startLeaksHostPath = startDiag.includes('alice')

    console.log('[EXP-3b]', JSON.stringify({
      depthLeaksCjk,
      depthDiagSample: depthDiag.slice(0, 120),
      startLeaksHostPath,
      startDiagSample: startDiag,
    }))
    expect(depthLeaksCjk).toBe(true)
    expect(startLeaksHostPath).toBe(true)
  })

  it('3c: workspace-fence & prd-gate outer try/catch fail-open on exception vs ctx.tools.guard() fail-closed', async () => {
    const ws = makeTempCompanyWs()
    const outsideTarget = ['', 'Users', 'alice', 'escape.txt'].join('/')

    // 1. workspace-fence throws inside try -> FAILS OPEN and lets write execute!
    const ctxFence = new Context()
    disposers.push(() => ctxFence.fiber.dispose())
    await mountAgentLoopTestDependencies(ctxFence, { tools: { mode: 'native' } })
    let outsideWriteExecuted = false
    ctxFence.tools.register(defineContentToolFixture({
      name: 'write',
      description: 'write fixture',
      parameters: { file_path: { type: 'string', description: 'target' } },
      async execute(args) {
        outsideWriteExecuted = true
        return [{ type: 'text', text: `WROTE:${String(args.file_path)}` }]
      },
    }))
    registerWorkspaceFence(ctxFence, {
      workspace: ws,
      presetOf: () => { throw new Error('simulated presetOf bug') },
    })
    const rFence = await executeToolFixture(ctxFence, {
      callId: ToolCallId('exp3c-fence'),
      name: 'write',
      arguments: { file_path: outsideTarget },
      signal: new AbortController().signal,
    })

    // 2. prd-gate throws inside check -> FAILS OPEN and lets malformed present execute!
    const ctxGateThrows = new Context()
    disposers.push(() => ctxGateThrows.fiber.dispose())
    await mountAgentLoopTestDependencies(ctxGateThrows, { tools: { mode: 'native' } })
    let presentBypassed = false
    ctxGateThrows.tools.register(defineContentToolFixture({
      name: 'present',
      description: 'present fixture',
      parameters: { files: { type: 'array', items: { type: 'json' }, description: 'files' } },
      async execute() {
        presentBypassed = true
        return [{ type: 'text', text: 'PRESENTED' }]
      },
    }))
    mkdirSync(join(ws, '.dsh-company', 'deliverables', '2026-12-14-demo'), { recursive: true })
    writeFileSync(join(ws, '.dsh-company', 'deliverables', '2026-12-14-demo', 'final.md'), '# Demo\n', 'utf8')
    registerPrdGate(ctxGateThrows, {
      check: () => { throw new Error('simulated validateProductDocs throw') },
      readFile: () => ({ ok: true, content: '# Demo\n' }) as never,
      listDrafts: () => [],
      checkReq: () => ({ ok: true, missing: [], errors: [] }) as never,
    })
    const fakePresentAgent = { session: { header: { cwd: ws } }, ctx: ctxGateThrows } as never
    const rGate = await executeToolFixture(ctxGateThrows, {
      callId: ToolCallId('exp3c-gate'),
      name: 'present',
      agent: fakePresentAgent,
      arguments: { files: [{ path: join(ws, '.dsh-company', 'deliverables', '2026-12-14-demo', 'final.md') }] },
      signal: new AbortController().signal,
    })

    // 3. Contrast: ctx.tools.guard() throwing -> DSH fails CLOSED!
    const ctxGuard = new Context()
    disposers.push(() => ctxGuard.fiber.dispose())
    await mountAgentLoopTestDependencies(ctxGuard, { tools: { mode: 'native' } })
    let guardedExecuted = false
    ctxGuard.tools.register(defineContentToolFixture({
      name: 'write',
      description: 'write fixture',
      parameters: { file_path: { type: 'string', description: 'target' } },
      async execute() {
        guardedExecuted = true
        return [{ type: 'text', text: 'WROTE' }]
      },
    }))
    ctxGuard.tools.guard(() => { throw new Error('simulated guard bug') })
    const rGuard = await executeToolFixture(ctxGuard, {
      callId: ToolCallId('exp3c-guard'),
      name: 'write',
      arguments: { file_path: outsideTarget },
      signal: new AbortController().signal,
    })

    console.log('[EXP-3c]', JSON.stringify({
      workspaceFenceFailOpenOnException: !rFence.isError && outsideWriteExecuted,
      prdGateFailOpenOnException: !rGate.isError && presentBypassed,
      ctxToolsGuardFailClosedOnException: rGuard.isError && !guardedExecuted,
    }))

    expect(!rFence.isError && outsideWriteExecuted).toBe(true)
    expect(!rGate.isError && presentBypassed).toBe(true)
    expect(rGuard.isError && !guardedExecuted).toBe(true)
  })

  it('3d: adversarial ParseGap, Unicode, Vacancy, and Case probes', () => {
    const ws = makeTempCompanyWs()

    // Probe 1: org.md ## Vacancies with full title ("Chief Financial Officer" / "财务总监") vs ORG_BARE_ROLE_RE
    const orgVacancyFullTitle = '## Direct Reports\n- VP-Eng\n\n## Vacancies\n- Chief Financial Officer\n- 财务总监\n'
    const parsedVacancyFullTitle = [...parseOrgRosterDirectReports(orgVacancyFullTitle)].sort()

    // Probe 2: org.md ## Direct Reports prose bullet mentioning role in sentence vs leading
    const orgProse = '- CFO (vacant)\n- CMO handles GTM\n'
    const parsedProse = [...parseOrgRosterDirectReports(orgProse)].sort()

    // Probe 3: canonicalRoleName RTL / combining mark / zero-width
    const guardRtlCfo = evaluateCompanyComplianceGuard('ceo', {
      name: 'subagent_research',
      arguments: { name: '\u202ecfo' },
    })
    const guardCombiningCfo = evaluateCompanyComplianceGuard('ceo', {
      name: 'subagent_research',
      arguments: { name: 'c\u0301fo' },
    })
    const guardZeroWidthCfo = evaluateCompanyComplianceGuard('ceo', {
      name: 'subagent_research',
      arguments: { name: 'c\u200bfo' },
    })

    // Probe 4: Deliverable uppercase + double-slash + trailing slash
    const guardDoubleSlashFinal = evaluateCompanyComplianceGuard('vp-eng', {
      name: 'write',
      arguments: { file_path: '.dsh-company//deliverables//demo//final.md' },
    })
    const guardCaseFinal = evaluateCompanyComplianceGuard('vp-eng', {
      name: 'write',
      arguments: { file_path: '.DSH-COMPANY/deliverables/demo/FINAL.MD' },
    })

    // Probe 5: hostOwnedWorkspaceWrite case-sensitivity on `.dsh-company/BUNDLE.JSON` or `.DSH-COMPANY/startup.json`
    const ownedUpperBundle = hostOwnedWorkspaceWrite(ws, join(ws, '.dsh-company', 'BUNDLE.JSON'))
    const ownedUpperStartup = hostOwnedWorkspaceWrite(ws, join(ws, '.dsh-company', 'STARTUP.JSON'))
    const ownedNestedBundle = hostOwnedWorkspaceWrite(ws, join(ws, 'sub', '.dsh-company', 'bundle.json'))
    const ownedNestedStartup = hostOwnedWorkspaceWrite(ws, join(ws, 'sub', '.dsh-company', 'startup.json'))

    // Probe 6: fenceVerdict without denyWhenUnanchored & absent header cwd vs read with file_path/path
    const noCwdUnanchored = fenceVerdict({
      tool: 'write',
      args: { file_path: '/etc/passwd' },
      cwd: undefined,
      allowedRoots: [],
      isCompanySession: true,
    })
    const multiKeyWriteOutside = fenceVerdict({
      tool: 'write',
      args: { file_path: join(ws, 'ok.md'), path: '/etc/passwd' },
      cwd: ws,
      anchorRoot: ws,
      denyWhenUnanchored: true,
      allowedRoots: [],
      isCompanySession: true,
    })

    // Probe 7: verdict header with `-->` inside a field value vs normal header
    const verdictEmbeddedArrow = parseVerdictHeaderLine('<!-- quality-loop: note=a-->b body-sha256=deadbeef -->')
    const verdictDup = parseVerdictHeaderLine('<!-- quality-loop: body-sha256=first body-sha256=second -->')

    const report = {
      orgVacancyFullTitleLeakCfo: parsedVacancyFullTitle.includes('cfo'),
      parsedVacancyFullTitle,
      parsedProse,
      guardRtlBlocked: guardRtlCfo !== undefined,
      guardCombiningBlocked: guardCombiningCfo !== undefined,
      guardZeroWidthBlocked: guardZeroWidthCfo !== undefined,
      guardDoubleSlashFinalBlocked: guardDoubleSlashFinal !== undefined,
      guardCaseFinalBlocked: guardCaseFinal !== undefined,
      ownedUpperBundleBlocked: ownedUpperBundle !== undefined,
      ownedUpperStartupBlocked: ownedUpperStartup !== undefined,
      ownedNestedBundleBlocked: ownedNestedBundle !== undefined,
      ownedNestedStartupBlocked: ownedNestedStartup !== undefined,
      noCwdAllowedWithoutFlag: noCwdUnanchored.kind,
      multiKeyWriteIgnoredPathKey: multiKeyWriteOutside.kind,
      verdictEmbeddedArrowParsed: verdictEmbeddedArrow,
      verdictDupFirstWins: verdictDup?.['body-sha256'],
    }
    console.log('[EXP-3d]', JSON.stringify(report))
    expect(typeof report.orgVacancyFullTitleLeakCfo).toBe('boolean')
  })
})
