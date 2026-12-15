/**
 * Host Seven-Dimensional Orthogonal World Matrix (`shape: generator`, keyless, <3s).
 *
 * Boots REAL `@deepseek-ai/cordis` + REAL upstream DSH services (`SystemPrompt`, `ToolRuntime`,
 * `CommandRegistry`, `JsonlSessionPersistence`, `SessionStore`, `SessionProjectionRegistry`) on
 * isolated temporary dual company workspaces (`ws-boot` & `ws-secondary`, zero writes to repo
 * `company-workspace/`), and exercises all 6 orthogonal environment/lifecycle dimensions in one
 * unified matrix (zero `as never`, zero `as unknown as`, zero `as any`):
 *
 * - D1: Non-company `standard` session isolation (0 company prompt sections, 0 tool-diet denial,
 *       0 `.dsh-company/` auto-creation, fail-open on workspace-fence/compliance-guards/prd-gate).
 * - D2: Dual company workspaces (`ws-boot` vs `ws-secondary`): slash commands (`/req`, `/prd`,
 *       `/delivery`, `/deliverables`, `/company-settings`) and subdirectory `deliverables/presented`
 *       events anchor strictly to `ws-secondary`, with zero pollution of `ws-boot`.
 * - D3: Multi-topology (`root` + `subagent` + `fork(inheritedEventCount > 0)` + `archived`):
 *       `companySessionPulse` skips inherited fork prefix (`BUG-526`), tracks root/subagent
 *       delegations cleanly, and `workspace_doors` excludes `archivedSessionIds` (`BUG-475`).
 * - D4: Live hot-switching on the SAME agent (`agentPresets.select(ceo → worker-researcher →
 *       vp-eng → standard)` via `tools/change` + `working_directory` `cd subdir` / `cd outside`):
 *       verifies live recomposition of `handbook`, `startup-prompt`, `tool-diet`, `compliance-guards`,
 *       and `workspace-fence` (`BUG-523`, `BUG-527`).
 * - D5: Physical filesystem adversaries: real `symlinkSync` dir escape & file alias to `final.md`,
 *       APFS/cross-FS case variants (`FINAL.md` / `Drafts/MRD.md`), symlinked workspace alias root,
 *       and corrupt `bundle.json` / lost lease blocking `assertCompanyWritesAllowed()` (`BUG-467`,
 *       `BUG-528`, `BUG-529`, `BUG-530`, `BUG-536`).
 * - D6: Abnormal boundary inputs: `null`/non-object JSON ledger in `checkRequirements` & `prd-gate`
 *       (`BUG-543`), timed `ask_user_question` (`{ pending: true }`) surviving `tool/result` until
 *       `user-question-reply` (`BUG-433`), and background `workflow` surviving `turn/end` until
 *       `tool-workflow/run-end` (`BUG-456`, `BUG-525`).
 * - D7: Real `ToolRuntime` zero-override `registerWorkspaceFence(ctx)` + `registerComplianceGuards(ctx)`:
 *       read-only pack allowlist (`content/` + `presets/`), read-only root mutation blocking, and `apply_patch` containment.
 */
// 负例留证 2026-12-05：临时把 `handbook.ts` `isCompanyPreset` 放宽为放行 `standard` ⇒ D1 矩阵断言立红（`company:handbook` 泄漏到 standard 会话）；
// 临时去掉 `workspace-fence.ts` `working_directory` 越界拒绝 ⇒ D4 `cd outside` 断言立红；
// 临时去掉 `compliance-guards.ts` `toLowerCase()` ⇒ D5 `FINAL.md` 大小写绕过断言立红；恢复后全绿。
// BUG-470 BUG-523 BUG-527 BUG-528 BUG-529 BUG-536 BUG-543
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context, Service } from '@deepseek-ai/cordis'
import { createScope, scopeOf } from '@deepseek-ai/dsh-scope'
import { createMessage, ToolCallId, type ToolResultMessage, type UserMessage } from '../../../vendor/dsh/packages/llm/llm/src/index.ts'
import { buildForkSeed, SessionId, SessionLogOffset, type Session } from '@deepseek-ai/dsh-session'
import SessionStore from '@deepseek-ai/dsh-session-store'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import { createLiveSession } from '@deepseek-ai/dsh-agent-loop-testkit'
import SessionProjectionRegistry from '../../../vendor/dsh/packages/session/session-projection/src/index.ts'
import * as JsonlSessionPersistence from '../../../vendor/dsh/packages/session/session-persistence-jsonl/src/index.ts'
import type { Agent, Inbox } from '../../../vendor/dsh/packages/core/agent/src/index.ts'
import { SystemPrompt } from '../../../vendor/dsh/packages/core/system-prompt/src/index.ts'
import { ToolRuntime } from '../../../vendor/dsh/packages/core/tools/src/index.ts'
import * as NativeToolRegistry from '../../../vendor/dsh/packages/core/tool-registry-native/src/index.ts'
import type {} from '../../../vendor/dsh/packages/deliverables/tool-present/src/types.ts'
import { CommandId, CommandRuntime } from '../../../vendor/dsh/packages/interaction/commands/src/index.ts'
import type {} from '../../../vendor/dsh/packages/interaction/user-questions/src/index.ts'
import { apply } from '../../../packages/company-pack/src/index.ts'
import { applyBootstrap, planBootstrap } from '../../../packages/company-pack/src/host/run-bundle/bootstrap.ts'
import { registerHandbook } from '../../../packages/company-pack/src/host/prompt/handbook.ts'
import { registerStartupSettings } from '../../../packages/company-pack/src/host/startup/startup-prompt.ts'
import { registerWorkflowContract } from '../../../packages/company-pack/src/host/prompt/contracts.ts'
import { registerDelegationContracts } from '../../../packages/company-pack/src/host/prompt/delegation-contracts.ts'
import { registerRoleToolDiet } from '../../../packages/company-pack/src/host/delegation/tool-diet.ts'
import { registerComplianceGuards } from '../../../packages/company-pack/src/host/delegation/compliance-guards.ts'
import { registerTeamSeatGuard } from '../../../packages/company-pack/src/host/delegation/team-seat-guard.ts'
import { registerWorkspaceFence } from '../../../packages/company-pack/src/host/fs/workspace-fence.ts'
import { registerPrdGate } from '../../../packages/company-pack/src/host/commands/prd-gate.ts'
import {
  COMPANY_SESSION_PULSE_KEY,
  registerCompanySessionPulse,
  type CompanySessionPulseView,
} from '../../../packages/company-pack/src/host/delegation/company-session-pulse.ts'
import { canonicalPath, findCompanyWorkspaceRoot } from '../../../packages/company-pack/src/host/run-bundle/paths.ts'
import { assertCompanyWritesAllowed, CompanyWriteBlockedError, unblockCompanyWrites } from '../../../packages/company-pack/src/host/run-bundle/write-gate.ts'
import { checkRequirements } from '../../../packages/company-pack/src/lib/docs/requirements-check.ts'
import { pendingQuestions } from '../../../packages/company-pack/src/lib/presence/attention.ts'
import { RUN_BUNDLE_PATHS } from '../../../packages/company-pack/src/lib/shared/run-bundle-paths.ts'
import { createTempEnv, type TempEnv } from '../../support/temp-env.ts'

const CONTENT_DIR = fileURLToPath(new URL('../../../packages/company-pack/content/', import.meta.url))
const PACK_ROOT = fileURLToPath(new URL('../../../packages/company-pack/', import.meta.url))

const tempRoots: string[] = []
const tempEnvs: TempEnv[] = []
const activeContexts: Context[] = []

afterEach(async () => {
  while (activeContexts.length > 0) {
    const ctx = activeContexts.pop()!
    await ctx.fiber.dispose()
  }
  unblockCompanyWrites()
  while (tempEnvs.length > 0) {
    tempEnvs.pop()!.cleanup()
  }
  while (tempRoots.length > 0) {
    rmSync(tempRoots.pop()!, { recursive: true, force: true })
  }
})

function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempRoots.push(dir)
  return dir
}

function initCompanyWorkspace(dir: string): string {
  mkdirSync(dir, { recursive: true })
  applyBootstrap(planBootstrap(CONTENT_DIR, dir))
  return realpathSync(dir)
}

function writeDeliverableMotion(workspace: string, slug: string, opts: {
  readonly includeMrd?: boolean
  readonly includeStrs?: boolean
  readonly includePrd?: boolean
  readonly includeFinal?: boolean
} = {}): string {
  const dir = join(workspace, RUN_BUNDLE_PATHS.deliverables, slug)
  const drafts = join(dir, 'drafts')
  mkdirSync(drafts, { recursive: true })
  writeFileSync(join(dir, 'meta.md'), [
    `slug: ${slug}`,
    'type: product-definition',
    'productType: business-software',
    'deliveryMode: productized',
    'kickoff: 2026-12-05',
    'numbering: identity',
    'result: go',
    '',
  ].join('\n'))
  if (opts.includeMrd) {
    writeFileSync(join(drafts, 'mrd.md'), [
      '---',
      'layer: MRD',
      'definition: json-ledger',
      '---',
      '',
      '```json',
      JSON.stringify({
        mrd: {
          version: '0.1',
          status: 'draft',
          opportunities: [{
            id: 'MR-001',
            title: 'Core Requirement',
            segment: 'Enterprise',
            pain: 'Manual verification gaps',
            evidence: [{ kind: 'fact', source: 'Customer interview' }],
            recommendation: 'go',
          }],
        },
      }),
      '```',
      '',
    ].join('\n'))
  }
  if (opts.includeStrs) {
    writeFileSync(join(drafts, 'strs.md'), [
      '---',
      'layer: StRS',
      'definition: headings',
      '---',
      '',
      '### REQ-001 Stakeholder Need',
      '',
      '- status: draft',
      '- traces: [MR-001]',
      '',
    ].join('\n'))
  }
  if (opts.includePrd) {
    writeFileSync(join(drafts, 'prd.md'), [
      '---',
      'layer: PRD',
      'definition: headings',
      '---',
      '',
      '# PRD',
      '',
      '## Slices',
      '',
      '| slice | Goal | Requirements (explicit ids) | Exit condition |',
      '|---|---|---|---|',
      '| S1 | Core loop | REQ-002 | green |',
      '',
      '## Requirements (definition point)',
      '',
      '### REQ-002 Core Capability',
      '',
      '- userStory: As a user I want reliable execution',
      '- acceptance:',
      '  - AC-002-1',
      '    - given: valid workspace',
      '    - when: user runs check',
      '    - then: passes',
      '- source: [MR-001]',
      '- traces: [REQ-001]',
      '- slice: S1',
      '- type: functional',
      '- priority: P0',
      '- status: draft',
      '- verification: test',
      '- dependsOn: []',
      '- openQuestions: []',
      '- changeLog: []',
      '',
    ].join('\n'))
  }
  if (opts.includeFinal) {
    writeFileSync(join(dir, 'final.md'), '# Final Deliverable\n\nSummary.\n')
  }
  return dir
}

/** Real Cordis agent scope carrying mutable preset & live workingDirectory for hot-switch tests. */
interface MutableAgentWorld {
  readonly agent: Agent
  setPreset(next: string | undefined): void
  setCwd(next: string): void
}

function createEmptyInbox(): Inbox {
  return {
    nextTurn: [],
    nextStep: [],
    clear() {},
    append() {},
    prepend() {},
    remove() { return false },
    replace() { return false },
    splice() { return [] },
  }
}

class MutableAgentPresetsService extends Service {
  private current: string | undefined
  constructor(ctx: Context, initial: string | undefined) {
    super(ctx, 'agentPresets')
    this.current = initial
  }
  composedPreset(): string | undefined {
    return this.current
  }
  setPreset(next: string | undefined): void {
    this.current = next
  }
}

class MutableWorkingDirectoryService extends Service {
  private current: string
  constructor(ctx: Context, initial: string) {
    super(ctx, 'workingDirectory')
    this.current = initial
  }
  get(): string {
    return this.current
  }
  async ensure(): Promise<string> {
    return this.current
  }
  setCwd(next: string): void {
    this.current = next
  }
}

class TestApprovalService extends Service {
  constructor(ctx: Context) {
    super(ctx, 'approval')
  }
  async request(): Promise<'approved' | 'rejected'> {
    return 'rejected'
  }
}

class TestWorkspaceRegistryService extends Service {
  readonly archivedSessionIds: SessionId[]
  private readonly items: Array<{ readonly id: string; readonly path: string }> = []
  constructor(ctx: Context, archived: readonly SessionId[] = []) {
    super(ctx, 'workspaceRegistry')
    this.archivedSessionIds = [...archived]
  }
  async create(path: string): Promise<{ readonly id: string; readonly path: string }> {
    const existing = this.items.find(item => item.path === path)
    if (existing !== undefined) return existing
    const created = { id: `ws-${String(this.items.length + 1)}`, path }
    this.items.push(created)
    return created
  }
  list(): readonly { readonly id: string; readonly path: string }[] {
    return this.items
  }
  get(id: string): { readonly id: string; readonly path: string } | undefined {
    return this.items.find(item => item.id === id)
  }
}

async function bootHostWorld(opts: {
  readonly bootWorkspace: string
  readonly archivedSessionIds?: readonly SessionId[]
  readonly bootstrapEnv?: 'on' | 'off'
}) {
  const root = makeTempDir('host-world-home-')
  const env = createTempEnv('host-world-env-')
  tempEnvs.push(env)
  const sessionsRoot = join(root, 'sessions')
  mkdirSync(sessionsRoot, { recursive: true })
  env.set({
    DSH_HOME: env.home,
    DSH_COMPANY_HOME: opts.bootWorkspace,
    DSH_COMPANY_BOOTSTRAP: opts.bootstrapEnv ?? 'off',
    DSH_COMPANY_REBIND: undefined,
  })
  mkdirSync(env.home, { recursive: true })

  const ctx = new Context()
  activeContexts.push(ctx)

  ctx.plugin(SystemPrompt, { includeHarnessIdentity: false, includeRuntimeContext: false })
  ctx.plugin(ToolRuntime)
  ctx.plugin(NativeToolRegistry)
  ctx.plugin(CommandRuntime)
  ctx.plugin(JsonlSessionPersistence, { root: sessionsRoot })
  ctx.plugin(SessionStore)
  ctx.plugin(PersistedSessionDataService)
  ctx.plugin(SessionProjectionRegistry)
  ctx.plugin(TestApprovalService)
  ctx.plugin(TestWorkspaceRegistryService, opts.archivedSessionIds ?? [])

  await new Promise<void>((resolve) => { setImmediate(resolve) })

  // Register standard probe tools on real ToolRuntime so `tools/pre-execute`, `tools.guard()`, and `tools.restrict()` run end-to-end
  const probeToolNames = [
    'read',
    'read_image',
    'glob',
    'grep',
    'write',
    'edit',
    'apply_patch',
    'delete',
    'working_directory',
    'present',
    'spawn_teammate',
    'create_goal',
    'send_to_subagent',
    'web_search',
  ] as const
  for (const name of probeToolNames) {
    ctx.tools.register({
      name,
      description: `Probe tool ${name}`,
      parameters: { type: 'object', properties: {} },
      output: {
        schema: {
          type: 'object',
          properties: { ok: { type: 'boolean' }, tool: { type: 'string' } },
          required: ['ok', 'tool'],
          additionalProperties: false,
        },
        render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
      },
      execute: async () => ({ ok: true, tool: name }),
    })
  }

  return { ctx, env, sessionsRoot }
}

async function createWorldAgent(
  hostCtx: Context,
  session: Session,
  opts: { readonly preset: string | undefined; readonly cwd: string },
): Promise<MutableAgentWorld> {
  const mutableAgent: {
    readonly id: SessionId
    readonly status: 'idle' | 'running'
    ctx: Context
    readonly session: Session
    readonly options: Record<string, unknown>
    readonly model: Agent['model']
    readonly inbox: Inbox
    cancel: Agent['cancel']
    whenIdle: Agent['whenIdle']
    runMaintenance: Agent['runMaintenance']
    send: Agent['send']
    followup: Agent['followup']
    steer: Agent['steer']
    inject: Agent['inject']
  } = {
    id: session.id,
    status: 'idle',
    ctx: hostCtx,
    session,
    options: {},
    model: { current: () => undefined, select() {} },
    inbox: createEmptyInbox(),
    cancel() {},
    async whenIdle() {},
    async runMaintenance(task) { return task(new AbortController().signal) },
    send() {},
    followup() {},
    steer() {},
    inject() {},
  }
  // Bind Cordis scope directly to the `agent` object so `ToolRuntime` layers (`tools.guard` / `tools.restrict`)
  // and `SystemPrompt` layers resolve identically when `ctx.tools.execute({ agent })` runs.
  const scoped = createScope(hostCtx, mutableAgent)
  const agentCtx = scoped.ctx.isolate('agentPresets').isolate('workingDirectory')
  mutableAgent.ctx = agentCtx
  let presetSvc!: MutableAgentPresetsService
  let cwdSvc!: MutableWorkingDirectoryService

  agentCtx.plugin({
    name: 'test-mutable-presets',
    apply(c) {
      presetSvc = new MutableAgentPresetsService(c, opts.preset)
      cwdSvc = new MutableWorkingDirectoryService(c, opts.cwd)
    },
  })
  await waitTick()

  const agent: Agent = mutableAgent

  // Trigger real Cordis `agent/created` event so `injectEachAgent` attaches after services are active
  await hostCtx.serial('agent/created', { agent, source: 'startup' })
  await waitTick()

  return {
    agent,
    setPreset(next) {
      presetSvc.setPreset(next)
      hostCtx.emit('tools/change')
    },
    setCwd(next) {
      cwdSvc.setCwd(next)
    },
  }
}

async function execRealTool(
  ctx: Context,
  worldAgent: MutableAgentWorld,
  name: string,
  args: Record<string, unknown>,
) {
  const batch = await ctx.tools.execute({
    calls: [{
      type: 'tool-call',
      id: ToolCallId(`call-${name}-${String(Date.now())}-${String(Math.random()).slice(2, 6)}`),
      name,
      arguments: JSON.stringify(args),
    }],
    agent: worldAgent.agent,
    signal: new AbortController().signal,
  })
  return batch.results[0]!.result
}

function readPulse(ctx: Context, session: Session): CompanySessionPulseView | undefined {
  const values = ctx.sessionProjections.getProjections(session, [COMPANY_SESSION_PULSE_KEY]).values as Readonly<Record<string, unknown>>
  return values[COMPANY_SESSION_PULSE_KEY] as CompanySessionPulseView | undefined
}

async function waitTick(): Promise<void> {
  await new Promise<void>((resolve) => { setImmediate(resolve) })
}

describe('Host Seven-Dimensional Orthogonal World Matrix (D1–D7)', () => {
  it('D1 非公司 standard 会话：零公司提示词注入、零工具饮食拦截、零 .dsh-company 自动创建且读写围栏 fail-open', async () => {
    const bootWs = initCompanyWorkspace(makeTempDir('world-d1-boot-'))
    const plainDir = realpathSync(makeTempDir('world-d1-plain-'))
    const outsideDir = realpathSync(makeTempDir('world-d1-outside-'))
    writeFileSync(join(outsideDir, 'notes.md'), 'outside-note')

    const { ctx } = await bootHostWorld({ bootWorkspace: bootWs })
    registerHandbook(ctx, CONTENT_DIR)
    registerStartupSettings(ctx, CONTENT_DIR)
    registerWorkflowContract(ctx, CONTENT_DIR)
    registerDelegationContracts(ctx, CONTENT_DIR)
    registerRoleToolDiet(ctx)
    registerComplianceGuards(ctx)
    registerTeamSeatGuard(ctx)
    registerWorkspaceFence(ctx, { contentDir: CONTENT_DIR, packRoot: PACK_ROOT })
    registerPrdGate(ctx)
    await waitTick()

    const session = await createLiveSession(ctx, { id: SessionId('d1-standard'),
      meta: { cwd: plainDir, agentPreset: 'standard' },
    })
    const worldAgent = await createWorldAgent(ctx, session, { preset: 'standard', cwd: plainDir })
    await waitTick()

    // 1. Zero company prompt sections injected into standard session
    const scopeKey = scopeOf(worldAgent.agent.ctx)!
    const assembly = await ctx.systemPrompt.assemble({ scope: scopeKey })
    const companySections = assembly.sections.filter(s => s.name.startsWith('company:'))
    expect(companySections).toEqual([])

    // 2. Zero tool-diet restrictions applied to standard session
    const visibleToolNames = ctx.tools.getAll(scopeKey).map(s => s.name)
    expect(visibleToolNames).toContain('create_goal')
    expect(visibleToolNames).toContain('present')

    // 3. Zero `.dsh-company/` silently created in plain non-company workspace
    expect(existsSync(join(plainDir, RUN_BUNDLE_PATHS.root))).toBe(false)

    // 4. Workspace fence & compliance guards stay fail-open for standard session
    const readOutside = await execRealTool(ctx, worldAgent, 'read', { file_path: join(outsideDir, 'notes.md') })
    expect(readOutside.isError).toBe(false)
    const writeFinal = await execRealTool(ctx, worldAgent, 'write', {
      file_path: join(plainDir, RUN_BUNDLE_PATHS.deliverables, 'm1', 'final.md'),
      content: 'ok',
    })
    expect(writeFinal.isError).toBe(false)
    const patchOutside = await execRealTool(ctx, worldAgent, 'apply_patch', {
      input: `*** Begin Patch\n*** Add File: ${join(outsideDir, 'std-ok.md')}\n+ok\n*** End Patch`,
    })
    expect(patchOutside.isError).toBe(false)
  })

  it('D2 双工作区隔离（ws-boot vs ws-secondary）：次盘斜杠命令与子目录 present 锚定次盘，零污染 ws-boot', async () => {
    const bootWs = initCompanyWorkspace(makeTempDir('world-d2-boot-'))
    const secondaryWs = initCompanyWorkspace(makeTempDir('world-d2-secondary-'))
    writeDeliverableMotion(bootWs, 'boot-motion', { includeMrd: true, includeStrs: true, includePrd: true, includeFinal: true })
    writeDeliverableMotion(secondaryWs, 'sec-motion', { includeMrd: true, includeStrs: true, includePrd: true, includeFinal: true })

    const { ctx } = await bootHostWorld({ bootWorkspace: bootWs })
    await apply(ctx, {})
    await waitTick()

    const secSession = await createLiveSession(ctx, { id: SessionId('d2-sec-session'),
      meta: { cwd: secondaryWs, agentPreset: 'ceo' },
    })
    const secAgent = await createWorldAgent(ctx, secSession, { preset: 'ceo', cwd: secondaryWs })
    await waitTick()

    // Slash commands `/req check`, `/prd check`, `/delivery check`, `/deliverables`, `/company-settings` all resolve against secondaryWs
    const runCommand = async (name: string, rawInput: string) => {
      const def = ctx.commands.find(secAgent.agent, name)
      expect(def, `command /${name} must be registered`).toBeDefined()
      return def!.handler({
        commandId: CommandId(`cmd-${name}`),
        rawInput,
        agent: secAgent.agent,
        signal: new AbortController().signal,
        attachments: [],
      })
    }

    const reqRes = await runCommand('req', ' check sec-motion')
    expect(reqRes.kind).toBe('success')
    expect(reqRes.text).toContain('sec-motion')

    const prdRes = await runCommand('prd', ' check sec-motion')
    expect(prdRes.kind).toBe('success')
    expect(prdRes.text).toContain('sec-motion')

    const deliveryRes = await runCommand('delivery', ' check sec-motion')
    expect(deliveryRes.kind).toBe('success')
    expect(deliveryRes.text).toContain('sec-motion')

    const cultRes = await runCommand('cultivation', ' suggest cfo Keep secondary workspace isolated :: Verify secondary workspace margin floor')
    expect(cultRes.kind).toBe('success')
    const secCultDir = join(secondaryWs, RUN_BUNDLE_PATHS.records)
    const bootCultDir = join(bootWs, RUN_BUNDLE_PATHS.records)
    const secRecords = existsSync(secCultDir) ? readdirSync(secCultDir).filter(f => f.endsWith('.md')) : []
    const bootRecords = existsSync(bootCultDir) ? readdirSync(bootCultDir).filter(f => f.endsWith('.md')) : []
    expect(secRecords.length).toBeGreaterThanOrEqual(1)
    expect(bootRecords).toEqual([])

    const delivRes = await runCommand('deliverables', ` audit ${RUN_BUNDLE_PATHS.deliverables}/sec-motion/final.md true`)
    expect(delivRes.kind).toBe('success')
    expect(delivRes.text).toContain('sec-motion')
    expect(delivRes.text).not.toContain('boot-motion')

    const settingsRes = await runCommand('company-settings', ' set deliveryMode project-services')
    expect(settingsRes.kind).toBe('success')
    expect(existsSync(join(secondaryWs, RUN_BUNDLE_PATHS.startup))).toBe(true)
    expect(existsSync(join(bootWs, RUN_BUNDLE_PATHS.startup))).toBe(false)

    // Subdirectory `deliverables/presented` event anchors strictly to secondaryWs ledger/catalog (BUG-509), zero writes to bootWs
    const secSubdir = join(secondaryWs, 'packages', 'sub-app')
    mkdirSync(secSubdir, { recursive: true })
    expect(findCompanyWorkspaceRoot(secSubdir, false)).toBe(canonicalPath(secondaryWs))
    const secSubSession = await createLiveSession(ctx, { id: SessionId('d2-sec-subdir'),
      meta: { cwd: secSubdir, agentPreset: 'ceo' },
    })
    const presentedEvent = secSubSession.append('deliverables/presented', {
      turn: 1,
      callId: ToolCallId('d2-pres-1'),
      files: [{ path: join(secondaryWs, RUN_BUNDLE_PATHS.deliverables, 'sec-motion', 'final.md') }],
    })
    ;(ctx as { emit(event: string, ...args: unknown[]): void }).emit('session/event', secSubSession, presentedEvent)
    await new Promise<void>((resolve) => { setTimeout(resolve, 60) })

    const secCatalogPath = join(secondaryWs, RUN_BUNDLE_PATHS.catalog)
    expect(existsSync(secCatalogPath)).toBe(true)
    const secCatalog = JSON.parse(readFileSync(secCatalogPath, 'utf8')) as { entries?: Array<{ slug?: string; presented?: boolean }> }
    expect(secCatalog.entries?.some(e => e.slug === 'sec-motion' && e.presented === true)).toBe(true)
    expect(secCatalog.entries?.some(e => e.slug === 'boot-motion')).toBe(false)
    const bootCatalogPath = join(bootWs, RUN_BUNDLE_PATHS.catalog)
    if (existsSync(bootCatalogPath)) {
      expect(readFileSync(bootCatalogPath, 'utf8')).not.toContain('sec-motion')
    }
  })

  it('D3 多拓扑（root + subagent + fork + archived）：pulse 跳过 fork 继承前缀、追踪子代理且 workspace_doors 过滤归档会话', async () => {
    const bootWs = initCompanyWorkspace(makeTempDir('world-d3-boot-'))
    const archivedId = SessionId('d3-archived-session')
    const { ctx } = await bootHostWorld({ bootWorkspace: bootWs, archivedSessionIds: [archivedId] })
    await apply(ctx, {})
    await waitTick()

    const root = await createLiveSession(ctx, { id: SessionId('d3-root'), meta: { cwd: bootWs, agentPreset: 'ceo' } })
    const sub = await createLiveSession(ctx, { id: SessionId('d3-sub'),
      meta: { cwd: bootWs, agentPreset: 'vp-eng', parentSession: root.id, origin: 'subagent' },
    })
    await createLiveSession(ctx, { id: archivedId, meta: { cwd: bootWs, agentPreset: 'cfo' } })

    // Root has open ask_user_question + delegation before fork
    root.append('tool/call', {
      turn: 1,
      step: 1,
      callId: ToolCallId('d3-root-ask'),
      name: 'ask_user_question',
      arguments: JSON.stringify({ questions: [{ id: 'q1', question: 'Confirm launch?' }] }),
    })
    root.append('tool/call', {
      turn: 1,
      step: 2,
      callId: ToolCallId('d3-root-del'),
      name: 'vp_eng',
      arguments: JSON.stringify({ prompt: 'Review architecture' }),
    })
    const rootEvents = root.snapshotEvents()
    const rootCut = rootEvents.at(-1)?.seq
    expect(rootCut).toBeDefined()
    const forked = await createLiveSession(ctx, {
      id: SessionId('d3-fork'),
      seed: buildForkSeed(rootEvents, rootCut!),
      inheritedEventCount: SessionLogOffset((rootCut ?? 0) + 1),
      meta: { isSeeded: true, ...(root.header.cwd === undefined ? {} : { cwd: root.header.cwd }) },
    })
    expect(forked.inheritedEventCount).toBeGreaterThan(0)

    const pulseOf = (s: Session): CompanySessionPulseView | undefined => readPulse(ctx, s)

    expect(pulseOf(root)?.pendingSignoffs).toBe(1)
    expect(pulseOf(root)?.activeDelegations).toBe(1)
    // Fork skips inherited prefix (BUG-526)
    expect(pulseOf(forked)?.pendingSignoffs).toBe(0)
    expect(pulseOf(forked)?.activeDelegations).toBe(0)
    expect(pulseOf(forked)?.delegationCount).toBe(0)

    // Subagent records its own signoff cleanly
    sub.append('tool/call', {
      turn: 1,
      step: 1,
      callId: ToolCallId('d3-sub-ask'),
      name: 'ask_user_question',
      arguments: JSON.stringify({ questions: [{ id: 'q2', question: 'Confirm API?' }] }),
    })
    expect(pulseOf(sub)?.pendingSignoffs).toBe(1)

    // `workspace_doors` populates live door facts via `api-session/added`, positively includes active CEO, and filters out archived
    // CFO (BUG-475)
    const emitDoor = ctx as { emit(event: string, payload: unknown): void }
    emitDoor.emit('api-session/added', {
      sessionId: root.id,
      cwd: bootWs,
      running: true,
      projections: { values: { agentPreset: 'ceo' } },
    })
    emitDoor.emit('api-session/added', {
      sessionId: archivedId,
      cwd: bootWs,
      running: false,
      projections: { values: { agentPreset: 'cfo' } },
    })
    const rootAgent = await createWorldAgent(ctx, root, { preset: 'ceo', cwd: bootWs })
    await waitTick()
    const doorsRes = await execRealTool(ctx, rootAgent, 'workspace_doors', {})
    expect(doorsRes.isError).toBe(false)
    const doorsText = doorsRes.content.map(c => (c.type === 'text' ? c.text : '')).join('\n')
    const doorsJson = JSON.parse(doorsText) as { rows?: Array<{ preset?: string; sessionCount?: number }> }
    expect(doorsJson.rows?.some(r => r.preset === 'ceo' && r.sessionCount === 1)).toBe(true)
    expect(doorsJson.rows?.some(r => r.preset === 'cfo')).toBe(false)
  })

  it('D4 运行期连续热切换：同一会话 ceo → worker-researcher → vp-eng → standard + working_directory cd 越界阻断', async () => {
    const bootWs = initCompanyWorkspace(makeTempDir('world-d4-boot-'))
    const subdir = join(bootWs, 'nested', 'work')
    const outsideDir = realpathSync(makeTempDir('world-d4-outside-'))
    mkdirSync(subdir, { recursive: true })
    writeFileSync(join(outsideDir, 'secret.txt'), 'secret')

    const { ctx } = await bootHostWorld({ bootWorkspace: bootWs })
    registerHandbook(ctx, CONTENT_DIR)
    registerStartupSettings(ctx, CONTENT_DIR)
    registerRoleToolDiet(ctx)
    registerComplianceGuards(ctx)
    registerWorkspaceFence(ctx, { contentDir: CONTENT_DIR, packRoot: PACK_ROOT })
    await waitTick()

    const session = await createLiveSession(ctx, { id: SessionId('d4-hot-switch'),
      meta: { cwd: bootWs, agentPreset: 'ceo' },
    })
    const worldAgent = await createWorldAgent(ctx, session, { preset: 'ceo', cwd: bootWs })
    await waitTick()

    // Phase 1: ceo → has company:handbook, allowed to write final.md, denied `working_directory` escape outside bootWs
    const scopeKey = scopeOf(worldAgent.agent.ctx)!
    const ceoSections = (await ctx.systemPrompt.assemble({ scope: scopeKey })).sections.map(s => s.name)
    expect(ceoSections).toContain('company:handbook')
    const cdOutside = await execRealTool(ctx, worldAgent, 'working_directory', { cd: outsideDir })
    expect(cdOutside.isError).toBe(true)
    const cdSubdir = await execRealTool(ctx, worldAgent, 'working_directory', { cd: subdir })
    expect(cdSubdir.isError).toBe(false)

    // Phase 2: hot-switch to worker-researcher → handbook removed, support tool diet applied (create_goal & present denied)
    worldAgent.setPreset('worker-researcher')
    await waitTick()
    const workerSections = (await ctx.systemPrompt.assemble({ scope: scopeKey })).sections.map(s => s.name)
    expect(workerSections).not.toContain('company:handbook')
    const workerTools = ctx.tools.getAll(scopeKey).map(s => s.name)
    expect(workerTools).not.toContain('create_goal')
    expect(workerTools).not.toContain('present')

    // Phase 3: hot-switch to vp-eng + live cd into subdir → handbook restored, compliance guard denies writing final.md via
    // relative path from subdir
    worldAgent.setPreset('vp-eng')
    worldAgent.setCwd(subdir)
    await waitTick()
    const vpSections = (await ctx.systemPrompt.assemble({ scope: scopeKey })).sections.map(s => s.name)
    expect(vpSections).toContain('company:handbook')
    const vpTools = ctx.tools.getAll(scopeKey).map(s => s.name)
    expect(vpTools).not.toContain('create_goal')
    const vpWriteFinal = await execRealTool(ctx, worldAgent, 'write', {
      file_path: `../../${RUN_BUNDLE_PATHS.deliverables}/m1/final.md`,
      content: 'unauthorized final.md',
    })
    expect(vpWriteFinal.isError).toBe(true)

    // Phase 4: hot-switch to standard → all company sections, tool-diet denials, and compliance guards vanish live
    worldAgent.setPreset('standard')
    await waitTick()
    const stdSections = (await ctx.systemPrompt.assemble({ scope: scopeKey })).sections.map(s => s.name)
    expect(stdSections.filter(n => n.startsWith('company:'))).toEqual([])
    const stdTools = ctx.tools.getAll(scopeKey).map(s => s.name)
    expect(stdTools).toContain('create_goal')
    expect(stdTools).toContain('present')
    const stdWriteFinal = await execRealTool(ctx, worldAgent, 'write', {
      file_path: `../../${RUN_BUNDLE_PATHS.deliverables}/m1/final.md`,
      content: 'standard ok',
    })
    expect(stdWriteFinal.isError).toBe(false)
  })

  it('D5 物理文件系统对抗：symlink 穿出/指向 final.md、大小写变体、别名根与损坏 bundle.json 停写闸', async () => {
    const parentDir = realpathSync(makeTempDir('world-d5-parent-'))
    const bootWs = initCompanyWorkspace(join(parentDir, 'real-ws'))
    const outsideDir = join(parentDir, 'outside')
    mkdirSync(outsideDir, { recursive: true })
    writeFileSync(join(outsideDir, 'leak.md'), 'top-secret')

    // Create real symlinks: dir escape, file alias to final.md, and symlinked workspace root alias
    const escapeLink = join(bootWs, 'escape-dir')
    symlinkSync(outsideDir, escapeLink, 'dir')

    const motionDir = writeDeliverableMotion(bootWs, 'm-sym', { includeMrd: true, includeFinal: true })
    const finalAlias = join(bootWs, 'innocent-alias.md')
    symlinkSync(join(motionDir, 'final.md'), finalAlias, 'file')

    const wsAlias = join(parentDir, 'ws-alias')
    symlinkSync(bootWs, wsAlias, 'dir')

    const { ctx } = await bootHostWorld({ bootWorkspace: bootWs })
    registerWorkspaceFence(ctx, { contentDir: CONTENT_DIR, packRoot: PACK_ROOT })
    registerComplianceGuards(ctx)
    registerPrdGate(ctx)
    await waitTick()

    const vpSession = await createLiveSession(ctx, { id: SessionId('d5-vp'), meta: { cwd: bootWs, agentPreset: 'vp-eng' } })
    const vpAgent = await createWorldAgent(ctx, vpSession, { preset: 'vp-eng', cwd: bootWs })
    await waitTick()

    // 1. Symlink directory escape blocked by workspace-fence
    const readEscape = await execRealTool(ctx, vpAgent, 'read', { file_path: join(escapeLink, 'leak.md') })
    expect(readEscape.isError).toBe(true)

    // 2. File symlink pointing to final.md blocked by compliance-guards (BUG-536)
    const writeViaSymlink = await execRealTool(ctx, vpAgent, 'write', {
      file_path: finalAlias,
      content: 'sneaky overwrite',
    })
    expect(writeViaSymlink.isError).toBe(true)

    // 3. Case variants (FINAL.md / Drafts/PRD.md without MRD) blocked identically across APFS & Linux (BUG-467)
    const writeUpperFinal = await execRealTool(ctx, vpAgent, 'write', {
      file_path: join(motionDir, 'FINAL.md'),
      content: 'uppercase bypass',
    })
    expect(writeUpperFinal.isError).toBe(true)

    const noMrdMotion = writeDeliverableMotion(bootWs, 'm-nomrd')
    const writeUpperPrd = await execRealTool(ctx, vpAgent, 'write', {
      file_path: join(noMrdMotion, 'Drafts', 'PRD.md'),
      content: 'prd without mrd',
    })
    expect(writeUpperPrd.isError).toBe(true)

    // 4. Symlinked workspace root alias resolves canonically inside bootWs (BUG-530, not false-rejected)
    expect(canonicalPath(wsAlias)).toBe(canonicalPath(bootWs))
    const readInsideAlias = await execRealTool(ctx, vpAgent, 'read', {
      file_path: join(wsAlias, RUN_BUNDLE_PATHS.deliverables, 'm-sym', 'meta.md'),
    })
    expect(readInsideAlias.isError).toBe(false)

    // 5. Corrupt bundle.json activates write-gate -> assertCompanyWritesAllowed() throws (BUG-529)
    const corruptWs = makeTempDir('world-d5-corrupt-')
    mkdirSync(join(corruptWs, RUN_BUNDLE_PATHS.root), { recursive: true })
    writeFileSync(join(corruptWs, RUN_BUNDLE_PATHS.root, 'bundle.json'), '{not-valid-json')
    const { ctx: corruptCtx } = await bootHostWorld({ bootWorkspace: corruptWs })
    await apply(corruptCtx, {})
    await waitTick()
    expect(() =>{  assertCompanyWritesAllowed('en') }).toThrow(CompanyWriteBlockedError)
    await corruptCtx.fiber.dispose()
    activeContexts.pop()
    unblockCompanyWrites()

    // 6. Contended/lost writer lease (live foreign PID) also activates write-gate -> assertCompanyWritesAllowed() throws (BUG-477 /
    // BUG-529)
    const leaseWs = initCompanyWorkspace(makeTempDir('world-d5-lease-'))
    const { ctx: leaseCtx, env: leaseEnv } = await bootHostWorld({ bootWorkspace: leaseWs })
    writeFileSync(
      join(leaseEnv.home, 'company-pack.lock'),
      `${JSON.stringify({ schema: 1, pid: process.ppid, token: 'foreign-writer-token', startedAt: new Date().toISOString() }, null, 2)}\n`,
    )
    await apply(leaseCtx, {})
    await waitTick()
    expect(() =>{  assertCompanyWritesAllowed('en') }).toThrow(CompanyWriteBlockedError)
  })

  it('D6 异常边界输入：null/非对象 JSON 台账 fail-closed（含 prd-gate 阻断 present）、timed 问询 pending:true 跨结果保活、后台 workflow 跨 turn/end 保活', async () => {
    const bootWs = initCompanyWorkspace(makeTempDir('world-d6-boot-'))
    const { ctx } = await bootHostWorld({ bootWorkspace: bootWs })
    registerCompanySessionPulse(ctx)
    registerPrdGate(ctx)
    await waitTick()

    // 1. null / array / scalar JSON ledger never crashes checkRequirements AND prd-gate denies `present` fail-closed (BUG-543)
    for (const rawJson of ['null', '[]', '"oops"', '123', '{invalid']) {
      const check = checkRequirements({
        meta: { rel: 'meta.md', text: 'slug: d6-bad-json\nkickoff: 2026-12-05\nnumbering: identity\n' },
        docs: [
          {
            rel: 'drafts/mrd.md',
            text: `---\nlayer: MRD\ndefinition: json-ledger\n---\n\n\`\`\`json\n${rawJson}\n\`\`\`\n`,
          },
        ],
      })
      expect(check.ok).toBe(false)
      expect(check.errors.length).toBeGreaterThan(0)
    }

    const badJsonMotionDir = writeDeliverableMotion(bootWs, 'd6-null-mrd', { includeStrs: true, includePrd: true, includeFinal: true })
    writeFileSync(
      join(badJsonMotionDir, 'drafts', 'mrd.md'),
      '---\nlayer: MRD\ndefinition: json-ledger\n---\n\n```json\nnull\n```\n',
    )
    const gateSession = await createLiveSession(ctx, { id: SessionId('d6-gate-session'), meta: { cwd: bootWs, agentPreset: 'ceo' } })
    const gateAgent = await createWorldAgent(ctx, gateSession, { preset: 'ceo', cwd: bootWs })
    const presentDenied = await execRealTool(ctx, gateAgent, 'present', {
      files: [{ path: join(badJsonMotionDir, 'final.md') }],
    })
    expect(presentDenied.isError).toBe(true)

    // 2. Timed ask_user_question (`pending: true`) stays pending across tool/result and settles on user-question-reply (BUG-433)
    const session = await createLiveSession(ctx, { id: SessionId('d6-session'), meta: { cwd: bootWs, agentPreset: 'ceo' } })
    const askId = ToolCallId('d6-ask-1')
    session.append('tool/call', {
      turn: 1,
      step: 1,
      callId: askId,
      name: 'ask_user_question',
      arguments: JSON.stringify({ questions: [{ id: 'q1', question: 'Proceed?' }] }),
    })
    const pendingMsg: ToolResultMessage = createMessage({
      role: 'tool',
      source: { kind: 'tool', callId: askId },
      toolCallId: askId,
      isError: false,
      content: [{ type: 'text', text: JSON.stringify({ pending: true }) }],
    })
    session.append('tool/result', { turn: 1, step: 1, message: pendingMsg }, { surfaceOp: 'append' })

    const pulseOf = () => readPulse(ctx, session)
    expect(pendingQuestions(session.snapshotEvents(), String(session.id))).toHaveLength(1)
    expect(pulseOf()?.pendingSignoffs).toBe(1)

    const replyMsg: UserMessage = createMessage({
      role: 'user',
      source: { kind: 'user-question-reply', callId: askId, outcome: 'answered' },
      content: [{ type: 'text', text: JSON.stringify({ answers: [{ id: 'q1', selected: ['Yes'] }] }) }],
    })
    session.append('user/message', replyMsg, { surfaceOp: 'append' })
    expect(pendingQuestions(session.snapshotEvents(), String(session.id))).toHaveLength(0)
    expect(pulseOf()?.pendingSignoffs).toBe(0)

    // 3. Background workflow survives `turn/end` and clears only on `tool-workflow/run-end` (BUG-456, BUG-525)
    const wfCallId = ToolCallId('d6-wf-1')
    session.append('tool/call', {
      turn: 2,
      step: 1,
      callId: wfCallId,
      name: 'workflow',
      arguments: JSON.stringify({ background: true, script: 'parallel()' }),
    })
    ;(session as { append(type: string, data: unknown): unknown }).append('tool-workflow/run-start', { runId: 'wf-run-99' })
    const wfResultMsg: ToolResultMessage = createMessage({
      role: 'tool',
      source: { kind: 'tool', callId: wfCallId },
      toolCallId: wfCallId,
      isError: false,
      content: [{ type: 'text', text: JSON.stringify({ kind: 'background', runId: 'wf-run-99' }) }],
    })
    session.append('tool/result', { turn: 2, step: 1, message: wfResultMsg }, { surfaceOp: 'append' })
    session.append('turn/end', { turn: 2, reason: { kind: 'completed' } })

    // Still active after turn/end!
    expect(pulseOf()?.activeDelegations).toBeGreaterThanOrEqual(1)

    // Terminates cleanly on tool-workflow/run-end
    ;(session as { append(type: string, data: unknown): unknown }).append('tool-workflow/run-end', { runId: 'wf-run-99', status: 'completed' })
    expect(pulseOf()?.activeDelegations).toBe(0)
  })

  it('D7 真 ToolRuntime 零覆盖默认围栏：pack 只收 content/presets、只读根禁 write/edit/apply_patch、跨盘补丁拦截', async () => {
    const parentDir = realpathSync(makeTempDir('world-d7-parent-'))
    const bootWs = initCompanyWorkspace(join(parentDir, 'ws'))
    const outsideDir = join(parentDir, 'outside')
    const extWiki = join(parentDir, 'ext-wiki')
    mkdirSync(outsideDir, { recursive: true })
    mkdirSync(extWiki, { recursive: true })
    writeFileSync(join(outsideDir, 'secret.md'), 'top-secret')
    writeFileSync(join(extWiki, 'index.md'), '# External Wiki\n')
    writeFileSync(join(bootWs, '.dsh-company/startup.json'), JSON.stringify({ v: 1, productType: null, deliveryMode: null, wiki: extWiki }))

    const { ctx, env } = await bootHostWorld({ bootWorkspace: bootWs })
    const dshHome = env.home
    mkdirSync(join(dshHome, 'attachments'), { recursive: true })
    mkdirSync(join(dshHome, 'company/methods/ceo/m1'), { recursive: true })
    writeFileSync(join(dshHome, 'company/methods/ceo/m1/SKILL.md'), '# Method\n')
    // 零覆盖挂载真实生产默认 `registerWorkspaceFence(ctx)` 与 `registerComplianceGuards(ctx)`
    registerWorkspaceFence(ctx)
    registerComplianceGuards(ctx)
    await waitTick()

    const session = await createLiveSession(ctx, { id: SessionId('d7-vp-eng'), meta: { cwd: bootWs, agentPreset: 'vp-eng' } })
    const vpAgent = await createWorldAgent(ctx, session, { preset: 'vp-eng', cwd: bootWs })
    await waitTick()

    // 1. `packRoot` 收窄到 `content/` 与 `presets/`：源码/清单/构建目录拒绝，手册/技能/方法/附件/wiki 只读放行
    expect((await execRealTool(ctx, vpAgent, 'grep', { pattern: 'cultivation', path: PACK_ROOT })).isError).toBe(true)
    expect((await execRealTool(ctx, vpAgent, 'grep', { pattern: 'hq.panel', path: join(PACK_ROOT, 'src/client/locales.ts') })).isError).toBe(true)
    expect((await execRealTool(ctx, vpAgent, 'read', { file_path: join(PACK_ROOT, 'package.json') })).isError).toBe(true)
    expect((await execRealTool(ctx, vpAgent, 'glob', { pattern: '*.js', path: join(PACK_ROOT, 'lib') })).isError).toBe(true)
    expect((await execRealTool(ctx, vpAgent, 'read', { file_path: join(CONTENT_DIR, 'AGENTS.md') })).isError).toBe(false)
    expect((await execRealTool(ctx, vpAgent, 'read', { file_path: join(PACK_ROOT, 'presets/ceo/skills/assembling-the-team/SKILL.md') })).isError).toBe(false)
    expect((await execRealTool(ctx, vpAgent, 'read', { file_path: join(dshHome, 'company/methods/ceo/m1/SKILL.md') })).isError).toBe(false)
    expect((await execRealTool(ctx, vpAgent, 'read', { file_path: join(extWiki, 'index.md') })).isError).toBe(false)
    expect((await execRealTool(ctx, vpAgent, 'read_image', { file_path: join(dshHome, 'attachments/a.png') })).isError).toBe(false)

    // 2. 读写分流：全部只读白名单根（content/presets/methods/wiki/attachments）拒绝 write/edit
    expect((await execRealTool(ctx, vpAgent, 'write', { file_path: join(CONTENT_DIR, 'AGENTS.md'), content: 'x' })).isError).toBe(true)
    expect((await execRealTool(ctx, vpAgent, 'edit', { file_path: join(PACK_ROOT, 'presets/ceo/skills/assembling-the-team/SKILL.md'), old_string: 'a', new_string: 'b' })).isError).toBe(true)
    expect((await execRealTool(ctx, vpAgent, 'write', { file_path: join(dshHome, 'company/methods/ceo/m1/SKILL.md'), content: 'x' })).isError).toBe(true)
    expect((await execRealTool(ctx, vpAgent, 'edit', { file_path: join(extWiki, 'index.md'), old_string: 'a', new_string: 'b' })).isError).toBe(true)
    expect((await execRealTool(ctx, vpAgent, 'write', { file_path: join(dshHome, 'attachments/a.png'), content: 'x' })).isError).toBe(true)

    // 3. `apply_patch` 过真实 ToolRuntime：合法盘内放行；跨盘/写只读白名单/违反 compliance-guards 全部拒绝
    expect((await execRealTool(ctx, vpAgent, 'apply_patch', {
      input: '*** Begin Patch\n*** Add File: docs/in-ws.md\n+ok\n*** End Patch',
    })).isError).toBe(false)
    expect((await execRealTool(ctx, vpAgent, 'apply_patch', {
      input: `*** Begin Patch\n*** Update File: ${join(outsideDir, 'secret.md')}\n@@\n-a\n+b\n*** End Patch`,
    })).isError).toBe(true)
    expect((await execRealTool(ctx, vpAgent, 'apply_patch', {
      input: `*** Begin Patch\n*** Update File: docs/in-ws.md\n*** Move to: ${join(dshHome, 'company/methods/ceo/m1/SKILL.md')}\n@@\n-a\n+b\n*** End Patch`,
    })).isError).toBe(true)
    expect((await execRealTool(ctx, vpAgent, 'apply_patch', {
      input: '*** Begin Patch\n*** Add File: .dsh-company/deliverables/d7-m/drafts/prd.md\n+# PRD\n*** End Patch',
    })).isError).toBe(true)
  })
})
