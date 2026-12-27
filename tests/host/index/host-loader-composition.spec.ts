/**
 * DSH 插件五台阶 · 台阶四 level 1：本仓 host 入口经**真 Loader** 读一份 test-only `cordis.yml` 启动。
 *
 * Proves:
 *  - `dsh-company-pack` host 入口在最小真组合（真 Tools / Approval / Commands / WorkspaceRegistry / Agent /
 *    SystemPrompt）下真的 boot 并激活公司贡献（工具行、命令行）——不是 `applyEntryPatches` 的 patch 代数；
 *  - import 面被白名单钉死：组合引用白名单外的包 → Loader boot 拒绝；
 *  - `handbookSkipPresets` 是真旋钮不是常量：同一 flag 经真 Loader boot 后，**注册面**（agent scope 里的
 *    `company:handbook` section）与**渲染面**（真 `SystemPrompt.assemble` 的渲染文本）同随；
 *  - 非法 config 在 apply 处 fail-loud，boot 永不到达运行态。
 *
 * Does NOT prove:
 *  - preset 级组合（`presets/<role>/agent.cordis.yml` 含 persona / skills / 工具行）能 boot——那是 level 2
 *    `checks/lanes/preset.entry.ts` 的子进程真 profile 证据；
 *  - 真 `agentPresets.composedPreset` 的 preset 挂载语义——preset id 来源是测试在真 Context 上 `provide` 的
 *    最小替身（DSH tool-todo 样板同款边界：只有 agent 包装与其 preset id 来源是替身，Loader / SystemPrompt /
 *    Tools / 本包 apply 全是发布代码）；
 *  - 真 DeepSeek API、浏览器、子进程。
 *
 * 样板 = vendor `packages/todo/tool-todo/tests/loader-composition.spec.ts`。
 */
// 负例留证 2026-11-30：① 把 registerHandbook 的 skip 改成忽略 options.skipPresets 的常量 ⇒ 「两脸同随」用例红；还原 ⇒ 绿。
//   ② 把白名单删掉 '@deepseek-ai/dsh-commands' ⇒ 「白名单外 import 拒绝」与「boot 激活」同时红；还原 ⇒ 绿。
// 负例留证 2026-12-04：撤掉 host index.ts api-session/added 的 ensureSecondaryWorkspaceCatalog 调用 ⇒ BUG-444 用例中次工作区 deliverables-index.json
// 仍缺失，红；接回后绿。BUG-444
// 负例留证 2026-12-04：① 若 index.ts 的 session/event 仍固定用 boot workspace 而忽略 session.header.cwd ⇒ 次工作区 deliverables/presented 事件被吞且
// catalog 不写入，BUG-466 红；② 若 api-session/added 与 workspaceRegistry 不给次工作区调用 startupWatch.sync ⇒ startup-options.json 缺失，BUG-471 红；
// 接通后皆绿。BUG-466 BUG-471
// 负例留证 2026-12-04：BUG-474/508/509 —— 次盘补建 catalog 不读 v3 ledgerForWorkspace、
// syncSecondaryCompanyWorkspace 不校验 bundle.json 损坏/高版本或 symlink、resolveEventWorkspace 不向祖先查找公司盘根 ⇒ 新增三组用例红；修复后绿。
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import Loader from '@deepseek-ai/cordis-plugin-loader'
import Include from '@deepseek-ai/cordis-plugin-include'
import { Context, FiberState } from '@deepseek-ai/cordis'
import AgentRegistry from '@deepseek-ai/dsh-agent'
import type { Agent } from '@deepseek-ai/dsh-agent'
import SystemPrompt, { renderPrompt } from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import * as NativeToolRegistry from '@deepseek-ai/dsh-tool-registry-native'
import UserApproval from '@deepseek-ai/dsh-user-approval'
import Commands from '@deepseek-ai/dsh-commands'
import WorkspaceRegistry from '@deepseek-ai/dsh-workspace'
import Storage from '@deepseek-ai/dsh-storage'
// function 插件（具名 inject/apply、无 default）：Loader 经 unwrapExports 吃 namespace，白名单也必须给 namespace。
import * as StorageDomain from '@deepseek-ai/dsh-storage-domain'
import * as StorageJson from '@deepseek-ai/dsh-storage-json'
import * as SessionPersistenceJsonl from '@deepseek-ai/dsh-session-persistence-jsonl'
import SessionProjectionRegistry from '@deepseek-ai/dsh-session-projection'
import PersistedSessionDataService from '@deepseek-ai/dsh-session-data-persisted'
import { SessionId } from '@deepseek-ai/dsh-session'
import { createUnpublishedSession, MemorySessionDataService, unsupportedInbox } from '@deepseek-ai/dsh-agent-loop-testkit'
import { afterEach, describe, expect, it } from 'vitest'
import * as companyPackHost from '../../../packages/company-pack/src/index.ts'
import { HANDBOOK_SECTION, readHandbook } from '../../../packages/company-pack/src/host/prompt/handbook.ts'
import { createTempEnv } from '../../support/temp-env.ts'
import { loadCordisYaml } from '../../../tools/lib/core/repo-markdown.ts'

const PACK = 'dsh-company-pack'
type TestSession = Awaited<ReturnType<typeof createUnpublishedSession>>
/**
 * 最小真组合：本包 `inject` 的四个服务 + 渲染两脸所需的 Agent / SystemPrompt，
 * 再加 `workspaceRegistry` 的真上游链（storage ← storage-domain ← session-persistence-jsonl）。
 * 白名单 = 这张表，多一个都拒；每多一行都是真依赖，不是凑数。
 */
const WHITELIST = new Map<string, unknown>([
  ['@deepseek-ai/dsh-agent', AgentRegistry],
  ['@deepseek-ai/dsh-system-prompt', SystemPrompt],
  ['@deepseek-ai/dsh-tools', ToolRuntime],
  ['@deepseek-ai/dsh-tool-registry-native', NativeToolRegistry],
  ['@deepseek-ai/dsh-user-approval', UserApproval],
  ['@deepseek-ai/dsh-commands', Commands],
  ['@deepseek-ai/dsh-storage', Storage],
  ['@deepseek-ai/dsh-storage-json', StorageJson],
  ['@deepseek-ai/dsh-storage-domain', StorageDomain],
  ['@deepseek-ai/dsh-session-persistence-jsonl', SessionPersistenceJsonl],
  ['@deepseek-ai/dsh-session-projection', SessionProjectionRegistry],
  ['@deepseek-ai/dsh-session-data-persisted', PersistedSessionDataService],
  ['@deepseek-ai/dsh-workspace', WorkspaceRegistry],
  [PACK, companyPackHost],
])

const contexts: Context[] = []
const sessionContexts: Context[] = []
const envs: Array<ReturnType<typeof createTempEnv>> = []

afterEach(async () => {
  // 一次用例可 boot 多次（两脸）：逐个卸载，不能只清最后一次。
  while (contexts.length > 0) await contexts.pop()?.fiber.dispose()
  while (envs.length > 0) envs.pop()?.cleanup()
  while (sessionContexts.length > 0) await sessionContexts.pop()?.fiber.dispose()
})

/**
 * Boot a test-only cordis.yml through the real Loader; every import resolves through the whitelist.
 * @param configLines - YAML lines nested under the pack entry's `config:` key (empty = no config block).
 * @param extraEntries - additional top-level YAML lines appended before the pack entry.
 * @returns the booted root context.
 */
/** 最近一次 boot 的临时环境（workspace/home 路径）。 */
function lastEnv(): ReturnType<typeof createTempEnv> {
  const env = envs.at(-1)
  if (env === undefined) throw new Error('no booted env')
  return env
}

async function boot(configLines: readonly string[] = [], extraEntries: readonly string[] = []): Promise<Context> {
  const env = createTempEnv('host-loader-composition-')
  envs.push(env)
  // 显式 workspace：否则 host 会按 process.cwd()（仓库根）落 `.dsh-company/`，污染工作树。
  mkdirSync(env.workspace, { recursive: true })
  env.set({ DSH_HOME: env.home, DSH_COMPANY_HOME: env.workspace })
  const configPath = join(env.dir, 'cordis.yml')
  writeFileSync(configPath, [
    "- name: '@deepseek-ai/dsh-agent'",
    "- name: '@deepseek-ai/dsh-system-prompt'",
    "- name: '@deepseek-ai/dsh-tools'",
    "- name: '@deepseek-ai/dsh-tool-registry-native'",
    "- name: '@deepseek-ai/dsh-session-projection'",
    "- name: '@deepseek-ai/dsh-session-data-persisted'",
    "- name: '@deepseek-ai/dsh-user-approval'",
    "- name: '@deepseek-ai/dsh-commands'",
    "- name: '@deepseek-ai/dsh-storage'",
    "- name: '@deepseek-ai/dsh-storage-json'",
    '  config:',
    `    root: ${JSON.stringify(join(env.home, 'storages'))}`,
    "- name: '@deepseek-ai/dsh-storage-domain'",
    '  config:',
    '    backend: json',
    "- name: '@deepseek-ai/dsh-session-persistence-jsonl'",
    '  config:',
    `    root: ${JSON.stringify(join(env.home, 'sessions'))}`,
    '    compression: none',
    "- name: '@deepseek-ai/dsh-workspace'",
    ...extraEntries,
    `- name: '${PACK}'`,
    ...(configLines.length > 0 ? ['  config:', ...configLines] : []),
    '',
  ].join('\n'))

  const ctx = new Context()
  contexts.push(ctx)
  ctx.baseUrl = pathToFileURL(env.dir).href + '/'
  await ctx.plugin(Loader)
  ctx.loader.builtins.include = Include
  Reflect.set(ctx.loader, 'internal', {
    version: 'v2',
    async import(specifier: string) {
      if (!WHITELIST.has(specifier)) throw new Error(`unexpected Loader import: ${specifier}`)
      return WHITELIST.get(specifier)
    },
  })
  await ctx.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
  await ctx.loader.await()
  for (const entry of ctx.loader.entries()) await entry.fiber?.await()
  // boot 成功 = 每个 entry 都真的起来了。vendor Loader 对 import 被拒的 entry 会静默留空（无 fiber），
  // 只 await 根部不报错——不逐个核对就等于「patch 合并成功」冒充「组合激活」。
  const notActive = [...ctx.loader.entries()].flatMap((entry) => {
    const name = (entry.options as { name?: string }).name ?? '?'
    if (entry.fiber === undefined) return [`${name}: import 未产生 fiber（被白名单拒绝或模块缺失）`]
    return entry.fiber.state === FiberState.ACTIVE ? [] : [`${name}: state=${String(entry.fiber.state)}`]
  })
  if (notActive.length > 0) throw new Error(`Loader 组合未完全激活：${notActive.join('；')}`)
  return ctx
}

async function emitParallel(ctx: Context, event: string, ...args: unknown[]): Promise<void> {
  await (Reflect.apply(Reflect.get(ctx, 'parallel'), ctx, [event, ...args]) as Promise<unknown>)
}

/** 真 Context 上 provide 最小 preset id 来源：`composedPreset(ctx)` 按 agent ctx 查表。 */
const presetByCtx = new WeakMap<object, string>()
function providePresetReader(ctx: Context): void {
  Reflect.apply(Reflect.get(ctx, 'provide'), ctx, ['agentPresets', {
    composedPreset(scope: Context): string | undefined { return presetByCtx.get(scope) },
  }])
}

/** 假 parent Agent：只有包装是替身，ctx 是真 Cordis scope、session 是真 Session（DSH tool-todo 样板同款边界）。 */
class LoaderTestAgent implements Agent {
  readonly id: ReturnType<typeof SessionId>
  readonly session: TestSession
  readonly options = {}
  readonly model = { current: () => undefined, select(): void {} }
  readonly inbox = unsupportedInbox()
  status = 'idle' as const
  constructor(readonly ctx: Context, id: string, session: TestSession) {
    this.id = SessionId(id)
    this.session = session
  }
  followup(): void {}
  steer(): void {}
  inject(): void {}
  send(): void {}
  cancel(): void {}
  async runMaintenance<T>(task: (signal: AbortSignal) => Promise<T>): Promise<T> { return task(new AbortController().signal) }
  async whenIdle(): Promise<void> {}
}

async function makeTestSession(rawId: string, cwd: string): Promise<TestSession> {
  const id = SessionId(rawId)
  const ctx = new Context()
  sessionContexts.push(ctx)
  await ctx.plugin(MemorySessionDataService)
  return createUnpublishedSession(ctx, { id, meta: cwd === '' ? {} : { cwd } })
}

async function registerAgent(ctx: Context, preset: string, id: string): Promise<Agent> {
  const scope = ctx.plugin(() => {})
  presetByCtx.set(scope.ctx, preset)
  const value = new LoaderTestAgent(scope.ctx, id, await makeTestSession(id, ''))
  await ctx.agents.register(value)
  return value
}

async function renderedFor(ctx: Context, agent: Agent): Promise<{ names: string[]; text: string }> {
  const assembly = await ctx.systemPrompt.assemble({ agent, scope: agent })
  return { names: assembly.sections.map(section => section.name), text: renderPrompt(assembly) }
}

/** 手动接住 boot 的拒绝并只比 message：Loader 的 Error 带 Context/fiber 字段，vitest pretty-format 打印会崩。 */
async function bootFailure(configLines: readonly string[] = [], extraEntries: readonly string[] = []): Promise<string> {
  const error = await boot(configLines, extraEntries).then(() => undefined, (reason: unknown) => reason as Error)
  expect(error).toBeInstanceOf(Error)
  return (error as Error).message
}

describe('dsh-company-pack host entry through the real Loader (台阶四 level 1)', () => {
  it('boots the minimal composition and activates company contributions', async () => {
    const ctx = await boot()
    providePresetReader(ctx)
    const toolNames = ctx.tools.getAll().map(schema => schema.name)
    expect(toolNames).toEqual(expect.arrayContaining(['request_signoff', 'cultivation_propose']))
    const agent = await registerAgent(ctx, 'ceo', 'ceo-contributions')
    expect(ctx.commands.list(agent).map(command => command.name)).toEqual(expect.arrayContaining(['deliverables', 'req']))
  }, 30_000)

  it('accepts the shipped cordis.patch.yml entry keys through the real Loader', async () => {
    // 真实 shipped patch 的入口（id / name / config 键）必须被本包接受：键名写错 ⇒ apply 前 fail-loud。
    // 边界：patch 的 `insert` / id 覆盖 / `!!js` 求值 / `disabled` 语义属于完整 bundle 组合，归 level 2
    // （`preset.entry.mjs` / `replay.e2e.mjs` 经真 `dsh` 起 profile），不在本用例范围。
    const patch = loadCordisYaml(readFileSync(new URL('../../../packages/company-pack/cordis.patch.yml', import.meta.url), 'utf8')) as Array<{ insert?: Array<{ id?: string; name?: string; config?: Record<string, unknown> }> }>
    const entry = patch.flatMap(line => line.insert ?? []).find(candidate => candidate.name === PACK)
    expect(entry, 'cordis.patch.yml 必须有一条 name = dsh-company-pack 的 insert 行').toBeDefined()
    expect(entry?.id).toBe('company-client')
    // shipped patch 目前只设 cultivationRoot（handbookSkipPresets 在注释里作部署覆盖示例）。
    expect(Object.keys(entry?.config ?? {}).sort()).toEqual(['cultivationRoot'])

    const methods = mkdtempSync(join(tmpdir(), 'company-methods-'))
    try {
      const ctx = await boot([
        `    cultivationRoot: ${JSON.stringify(methods)}`,
      ])
      // shipped 键被真 Loader 组合接受且插件激活（键名写错会在 apply 前 fail-loud，本用例即红）。
      expect(ctx.tools.getAll().map(schema => schema.name)).toContain('request_signoff')
    } finally {
      rmSync(methods, { recursive: true, force: true })
    }
  }, 30_000)

  it('rejects a composition that imports outside the whitelist', async () => {
    expect(await bootFailure([], ["- name: '@deepseek-ai/dsh-not-in-the-whitelist'"]))
      .toContain('@deepseek-ai/dsh-not-in-the-whitelist: import 未产生 fiber')
  }, 30_000)

  it('fails loading when handbookSkipPresets is not an array (apply rejects, boot never reaches running)', async () => {
    expect(await bootFailure(['    handbookSkipPresets: ceo'])).toContain('handbookSkipPresets 必须是非空字符串数组')
  }, 30_000)

  it('handbookSkipPresets is real configurability: registration and rendering faces both follow the flag', async () => {
    const contentDir = new URL('../../../packages/company-pack/content/', import.meta.url).pathname
    const handbookText = readHandbook(contentDir).text

    // Face A — omitted: CEO keeps the handbook (default set skips only non-role presets).
    const omitted = await boot()
    providePresetReader(omitted)
    const ceoDefault = await registerAgent(omitted, 'ceo', 'ceo-default')
    const a = await renderedFor(omitted, ceoDefault)
    expect(a.names).toContain(HANDBOOK_SECTION)
    expect(a.text).toContain(handbookText)

    // Face B — `handbookSkipPresets: ['ceo']`: the same CEO agent loses the section AND the rendered text.
    const skipped = await boot(['    handbookSkipPresets:', '      - ceo'])
    providePresetReader(skipped)
    const ceoSkipped = await registerAgent(skipped, 'ceo', 'ceo-skipped')
    const b = await renderedFor(skipped, ceoSkipped)
    expect(b.names).not.toContain(HANDBOOK_SECTION)
    expect(b.text).not.toContain(handbookText)

    // A non-listed role is untouched by the override: VP-Eng still gets the handbook in the same boot.
    const vpEng = await registerAgent(skipped, 'vp-eng', 'vp-eng-skipped-boot')
    const c = await renderedFor(skipped, vpEng)
    expect(c.names).toContain(HANDBOOK_SECTION)
    expect(c.text).toContain(handbookText)
  }, 60_000)

  it('BUG-444：次工作区已有 .dsh-company/kb 但缺 deliverables-index.json 时按需补建，纯非公司盘保持零写入', async () => {
    const ctx = await boot()
    const secondaryCompany = mkdtempSync(join(tmpdir(), 'company-secondary-'))
    const plainWorkspace = mkdtempSync(join(tmpdir(), 'plain-non-company-'))
    try {
      mkdirSync(join(secondaryCompany, '.dsh-company', 'kb'), { recursive: true })
      const catalogPath = join(secondaryCompany, '.dsh-company', 'kb', 'deliverables-index.json')
      expect(existsSync(catalogPath)).toBe(false)

      await emitParallel(ctx, 'api-session/added', {
        sessionId: SessionId('sess-secondary'),
        origin: 'human',
        cwd: secondaryCompany,
      })
      expect(existsSync(catalogPath)).toBe(true)

      await emitParallel(ctx, 'api-session/added', {
        sessionId: SessionId('sess-plain'),
        origin: 'human',
        cwd: plainWorkspace,
      })
      expect(existsSync(join(plainWorkspace, '.dsh-company'))).toBe(false)

      // sidechat 是派生子会话：不得替它初始化次公司盘
      const sideWorkspace = mkdtempSync(join(tmpdir(), 'company-side-secondary-'))
      try {
        mkdirSync(join(sideWorkspace, '.dsh-company', 'kb'), { recursive: true })
        await emitParallel(ctx, 'api-session/added', {
          sessionId: SessionId('sess-side'),
          origin: 'side',
          cwd: sideWorkspace,
        })
        expect(existsSync(join(sideWorkspace, '.dsh-company', 'kb', 'deliverables-index.json'))).toBe(false)
        expect(existsSync(join(sideWorkspace, '.dsh-company', 'startup-options.json'))).toBe(false)
      } finally {
        rmSync(sideWorkspace, { recursive: true, force: true })
      }
    } finally {
      rmSync(secondaryCompany, { recursive: true, force: true })
      rmSync(plainWorkspace, { recursive: true, force: true })
    }
  }, 30_000)

  it('BUG-466 & BUG-471：次工作区自动派生 startup-options.json，且 live deliverables/presented 按 session cwd 写各自账本与 catalog', async () => {
    const ctx = await boot()
    const secondaryCompany = mkdtempSync(join(tmpdir(), 'company-sec-live-'))
    const plainWorkspace = mkdtempSync(join(tmpdir(), 'plain-sec-live-'))
    try {
      const delivDir = join(secondaryCompany, '.dsh-company', 'deliverables', '2026-12-04-sec')
      mkdirSync(join(secondaryCompany, '.dsh-company', 'kb'), { recursive: true })
      mkdirSync(delivDir, { recursive: true })
      const finalRel = '.dsh-company/deliverables/2026-12-04-sec/final.md'
      writeFileSync(join(secondaryCompany, finalRel), '# Sec Deliverable\n')
      writeFileSync(join(delivDir, 'meta.md'), '# sec\n产品类型：business-software\n')

      // 触发次工作区会话加入：自动补齐 startup-options.json，且不污染纯普通目录（BUG-471）
      await emitParallel(ctx, 'api-session/added', {
        sessionId: SessionId('sess-sec-1'),
        origin: 'human',
        cwd: secondaryCompany,
      })
      expect(existsSync(join(secondaryCompany, '.dsh-company', 'startup-options.json'))).toBe(true)

      await emitParallel(ctx, 'api-session/added', {
        sessionId: SessionId('sess-plain-1'),
        origin: 'human',
        cwd: plainWorkspace,
      })
      expect(existsSync(join(plainWorkspace, '.dsh-company'))).toBe(false)

      // 在次工作区会话触发 live deliverables/presented 事件（BUG-466）
      const secSession = await makeTestSession('sess-sec-1', secondaryCompany)
      await emitParallel(ctx, 'session/event', secSession, {
        seq: 0,
        offset: 0,
        type: 'deliverables/presented',
        data: { files: [{ path: join(secondaryCompany, finalRel) }] },
      })
      const secCatalogPath = join(secondaryCompany, '.dsh-company', 'kb', 'deliverables-index.json')
      const deadline = Date.now() + 20_000
      let secPresented: boolean | null | undefined
      while (Date.now() < deadline) {
        const secCatalog = JSON.parse(readFileSync(secCatalogPath, 'utf8')) as {
          entries?: Array<{ path?: string; presented?: boolean | null }>
        }
        secPresented = secCatalog.entries?.find(i => i.path === finalRel)?.presented
        if (secPresented === true) break
        await new Promise(resolve => setTimeout(resolve, 25))
      }
      expect(secPresented).toBe(true)

      // 纯普通工作区触发 deliverables/presented 不得建 .dsh-company 目录
      const plainSession = await makeTestSession('sess-plain-1', plainWorkspace)
      await emitParallel(ctx, 'session/event', plainSession, {
        seq: 0,
        offset: 0,
        type: 'deliverables/presented',
        data: { files: [{ path: join(plainWorkspace, finalRel) }] },
      })
      await new Promise(resolve => setTimeout(resolve, 30))
      expect(existsSync(join(plainWorkspace, '.dsh-company'))).toBe(false)
    } finally {
      rmSync(secondaryCompany, { recursive: true, force: true })
      rmSync(plainWorkspace, { recursive: true, force: true })
    }
  }, 30_000)

  it('BUG-474：次工作区缺失 deliverables-index.json 补建时保留 DSH_HOME v3 账本中的 presented 标记', async () => {
    const ctx = await boot()
    const secondaryCompany = mkdtempSync(join(tmpdir(), 'company-sec-v3-'))
    try {
      const delivDir = join(secondaryCompany, '.dsh-company', 'deliverables', '2026-12-04-sec-v3')
      mkdirSync(join(secondaryCompany, '.dsh-company', 'kb'), { recursive: true })
      mkdirSync(delivDir, { recursive: true })
      const finalRel = '.dsh-company/deliverables/2026-12-04-sec-v3/final.md'
      writeFileSync(join(secondaryCompany, finalRel), '# V3 Deliverable\n')
      writeFileSync(join(delivDir, 'meta.md'), 'type: production\n')

      // 先在 v3 ledger 写入 presented: true，然后删掉 deliverables-index.json 模拟冷盘缺索引
      const secV3Session = await makeTestSession('sess-sec-v3', secondaryCompany)
      await emitParallel(ctx, 'session/event', secV3Session, {
        seq: 0,
        offset: 0,
        type: 'deliverables/presented',
        data: { files: [{ path: join(secondaryCompany, finalRel) }] },
      })
      const secCatalogPath = join(secondaryCompany, '.dsh-company', 'kb', 'deliverables-index.json')
      const deadline = Date.now() + 3_000
      while (Date.now() < deadline && !existsSync(secCatalogPath)) {
        await new Promise(resolve => setTimeout(resolve, 20))
      }
      rmSync(secCatalogPath, { force: true })
      expect(existsSync(secCatalogPath)).toBe(false)

      // 触发次盘同步补建 catalog：必须从 v3 ledgerForWorkspace 恢复 presented === true
      await emitParallel(ctx, 'api-session/added', {
        sessionId: SessionId('sess-sec-rehydrate'),
        origin: 'human',
        cwd: secondaryCompany,
      })
      expect(existsSync(secCatalogPath)).toBe(true)
      const rebuilt = JSON.parse(readFileSync(secCatalogPath, 'utf8')) as {
        entries?: Array<{ path?: string; presented?: boolean | null }>
      }
      expect(rebuilt.entries?.find(e => e.path === finalRel)?.presented).toBe(true)
    } finally {
      rmSync(secondaryCompany, { recursive: true, force: true })
    }
  }, 30_000)

  // 负例留证 2026-12-04：移除 syncSecondaryCompanyWorkspace 的 readBundleManifestState 守卫后，
  // corrupt/unsupported 次盘被写入 backfill/catalog/startup-options 触发本条红（BUG-508）
  it('BUG-508：次工作区 bundle.json 为 corrupt 或高版本 unsupported 时跳过只读，不写 backfill/catalog/startup-options', async () => {
    const ctx = await boot()
    const corruptWs = mkdtempSync(join(tmpdir(), 'company-sec-corrupt-'))
    const futureWs = mkdtempSync(join(tmpdir(), 'company-sec-future-'))
    try {
      mkdirSync(join(corruptWs, '.dsh-company', 'kb'), { recursive: true })
      writeFileSync(join(corruptWs, '.dsh-company', 'bundle.json'), '{bad json')

      mkdirSync(join(futureWs, '.dsh-company', 'kb'), { recursive: true })
      writeFileSync(join(futureWs, '.dsh-company', 'bundle.json'), JSON.stringify({ v: 99, id: 'future' }))

      await emitParallel(ctx, 'api-session/added', { sessionId: SessionId('s-corrupt'), origin: 'human', cwd: corruptWs })
      await emitParallel(ctx, 'api-session/added', { sessionId: SessionId('s-future'), origin: 'human', cwd: futureWs })

      for (const ws of [corruptWs, futureWs]) {
        expect(existsSync(join(ws, '.dsh-company', 'kb', 'deliverables-index.json'))).toBe(false)
        expect(existsSync(join(ws, '.dsh-company', 'startup-options.json'))).toBe(false)
        expect(existsSync(join(ws, '.dsh-company', 'kb', 'org.md'))).toBe(false)
      }
    } finally {
      rmSync(corruptWs, { recursive: true, force: true })
      rmSync(futureWs, { recursive: true, force: true })
    }
  }, 30_000)

  // 负例留证 2026-12-14：BUG-706 —— 事件锚点退回 findCompanyWorkspaceRoot(rawCwd) 时，子目录自造
  // `.dsh-company/kb` 会劫持真盘 presented：真盘 catalog 永远 null、自造盘收到派生写入（本用例红）。
  it('BUG-706：子目录自造 .dsh-company 不得劫持真盘的 presented 事件锚点', async () => {
    const ctx = await boot()
    const env = lastEnv()
    const ws = env.workspace
    const trap = join(ws, 'sub')
    try {
      mkdirSync(join(ws, '.dsh-company', 'deliverables', 'm706'), { recursive: true })
      mkdirSync(join(trap, '.dsh-company', 'kb'), { recursive: true })
      writeFileSync(join(ws, '.dsh-company', 'deliverables', 'm706', 'meta.md'), 'type: decision\n')
      const rel = '.dsh-company/deliverables/m706/final.md'
      writeFileSync(join(ws, rel), '# final by CEO\n')
      const session = await makeTestSession('sess-706-trap', trap)
      await emitParallel(ctx, 'session/event', session, {
        seq: 0,
        offset: 0,
        type: 'deliverables/presented',
        data: { files: [{ path: join(ws, rel) }] },
      })
      const realCatalog = join(ws, '.dsh-company', 'kb', 'deliverables-index.json')
      const deadline = Date.now() + 3_000
      let presented: boolean | null | undefined
      while (Date.now() < deadline) {
        if (existsSync(realCatalog)) {
          const parsed = JSON.parse(readFileSync(realCatalog, 'utf8')) as { entries?: Array<{ path?: string; presented?: boolean | null }> }
          presented = parsed.entries?.find(entry => entry.path === rel)?.presented
          if (presented === true) break
        }
        await new Promise(resolve => setTimeout(resolve, 25))
      }
      expect(presented).toBe(true)
      expect(existsSync(join(trap, '.dsh-company', 'kb', 'deliverables-index.json'))).toBe(false)
    } finally {
      rmSync(trap, { recursive: true, force: true })
    }
  }, 30_000)

  // 负例留证 2026-12-04：把 resolveEventWorkspace 改回仅精确匹配 cwd 而非向上定位 .dsh-company 祖先盘根，
  // 子目录 deliverables/presented 事件被静默丢弃使 secPresented 为 undefined 红（BUG-509）
  it('BUG-509：工作区子目录启动的会话触发 deliverables/presented 时归位到所属公司盘根落账', async () => {
    const ctx = await boot()
    const secondaryCompany = mkdtempSync(join(tmpdir(), 'company-sec-sub-'))
    try {
      const subCwd = join(secondaryCompany, 'packages', 'app')
      const delivDir = join(secondaryCompany, '.dsh-company', 'deliverables', '2026-12-04-sub')
      mkdirSync(subCwd, { recursive: true })
      mkdirSync(join(secondaryCompany, '.dsh-company', 'kb'), { recursive: true })
      mkdirSync(delivDir, { recursive: true })
      const finalRel = '.dsh-company/deliverables/2026-12-04-sub/final.md'
      writeFileSync(join(secondaryCompany, finalRel), '# Subdir Deliverable\n')
      writeFileSync(join(delivDir, 'meta.md'), 'type: production\n')

      const subSession = await makeTestSession('sess-sec-sub', subCwd)
      await emitParallel(ctx, 'session/event', subSession, {
        seq: 0,
        offset: 0,
        type: 'deliverables/presented',
        data: { files: [{ path: join(secondaryCompany, finalRel) }] },
      })

      const secCatalogPath = join(secondaryCompany, '.dsh-company', 'kb', 'deliverables-index.json')
      const deadline = Date.now() + 3_000
      let secPresented: boolean | null | undefined
      while (Date.now() < deadline) {
        if (existsSync(secCatalogPath)) {
          const secCatalog = JSON.parse(readFileSync(secCatalogPath, 'utf8')) as {
            entries?: Array<{ path?: string; presented?: boolean | null }>
          }
          secPresented = secCatalog.entries?.find(i => i.path === finalRel)?.presented
          if (secPresented === true) break
        }
        await new Promise(resolve => setTimeout(resolve, 25))
      }
      expect(secPresented).toBe(true)
    } finally {
      rmSync(secondaryCompany, { recursive: true, force: true })
    }
  }, 30_000)

  it('次工作区 bundle.json 为 corrupt 或高版本 v99 时，deliverables/presented 事件跳过落账与 catalog 写盘', async () => {
    const ctx = await boot()
    const corruptWs = mkdtempSync(join(tmpdir(), 'company-pres-corrupt-'))
    const v99Ws = mkdtempSync(join(tmpdir(), 'company-pres-v99-'))
    try {
      for (const [ws, content] of [
        [corruptWs, '{bad json'],
        [v99Ws, JSON.stringify({ v: 99, id: 'future' })],
      ] as const) {
        const delivDir = join(ws, '.dsh-company', 'deliverables', '2026-12-13-m')
        mkdirSync(join(ws, '.dsh-company', 'kb'), { recursive: true })
        mkdirSync(delivDir, { recursive: true })
        const finalRel = '.dsh-company/deliverables/2026-12-13-m/final.md'
        writeFileSync(join(ws, finalRel), '# Sec Deliverable\n')
        writeFileSync(join(ws, '.dsh-company', 'bundle.json'), content)

        const secSession = await makeTestSession(`sess-${ws.slice(-6)}`, ws)
        await emitParallel(ctx, 'session/event', secSession, {
          seq: 0,
          offset: 0,
          type: 'deliverables/presented',
          data: { files: [{ path: join(ws, finalRel) }] },
        })
      }
      await new Promise(resolve => setTimeout(resolve, 100))
      expect(existsSync(join(corruptWs, '.dsh-company', 'kb', 'deliverables-index.json'))).toBe(false)
      expect(existsSync(join(v99Ws, '.dsh-company', 'kb', 'deliverables-index.json'))).toBe(false)
    } finally {
      rmSync(corruptWs, { recursive: true, force: true })
      rmSync(v99Ws, { recursive: true, force: true })
    }
  }, 30_000)
})
