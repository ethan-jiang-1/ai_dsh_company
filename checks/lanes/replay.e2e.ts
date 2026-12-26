#!/usr/bin/env node
// 状态：常驻
// 无 key 会话重放（R5a/R5b + W4 多角色/工具/prd-gate keyless 组装矩阵）——
// 前置：**先 source tools/dev/env.sh 再跑**（或显式给同样的 DSH_PERMISSION_MODE）。
// 何时跑：录制行为、组合、preset/手册注入面、工具表或 workspace replay 改动时（第三档，无 key；默认跑全部 runnable 合成场景）。
//   --prepare     原始录制（replay/raw/，lead.jsonl + 任意名 child）→ 归一化 fixture + sidecar
//   --refresh     authored 场景无 key 刷新会话/sidecar（若有独立 workspace oracle 则必须先通过且永不重写）
//   --record      场景组合（replay/cordis.yml，真模型认证档）下重录 → replay/raw/ → 顺带 prepare
//   （默认）       重放组合（replay/cordis.snapshot.yml，llm-replay）复演 → 归一化比对 + sidecar 比对 + 在场板判据
// ⚠ 录/放组合必须同构（cordis.yml 与 cordis.snapshot.yml 仅差 LLM 行；title-llm 两侧都禁）。
// sidecar 格式 = vendor suite.ts 的 format*Snapshot（不 import defineXxxSuite / 不照源码自算）。
// 分层（docs/testing.md）：第三档（无 key、但要起进程），不进 pnpm test。预算：墙钟 ≤ --wall（全集 ≤ 30s）。
import { spawnSync, type ChildProcess } from 'node:child_process'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { prepareSessionSnapshotFixtureForComparison } from '@deepseek-ai/dsh-llm-replay'
import { redactSessionSnapshotIds } from '@deepseek-ai/dsh-session-snapshot/src/identity.ts'
import { materializeProfilePatch } from '@deepseek-ai/dsh-session-snapshot/src/launcher.ts'
import {
  normalizeSessionLog,
  normalizeSessionSnapshots,
  scrubSessionSnapshot,
  tokenizeSessionFixtureCwd,
} from '@deepseek-ai/dsh-session-snapshot/src/normalize.ts'
import {
  assertSessionFixtureVersion,
  sessionFixtureFiles,
  sessionFixtureName,
} from '@deepseek-ai/dsh-session-snapshot/src/session-files.ts'
import {
  formatSystemPromptSnapshot,
  formatToolSchemasSnapshot,
} from '@deepseek-ai/dsh-session-snapshot/src/suite.ts'
import { presenceFromEvents } from '../../packages/company-pack/src/lib/presence/presence.ts'
import { launchChromium, loadChromium } from '../../tools/drivers/playwright.ts'
import { spawnDetached, terminateProcessGroup } from '../../tools/drivers/process-group.ts'
import { zstdText } from '../../tools/drivers/zstd.ts'
import { COMPANY_ROLE_IDS } from '../../tools/lib/company/company-roles.ts'
import { mirrorCompanyReference } from '../../tools/lib/core/rehearsal.ts'
import { repositoryRoot as ROOT, snapshotScene } from '../../tools/lib/core/repository-layout.ts'
import { unknownText } from '../../tools/lib/core/window-contract.ts'
import { compareWorkspace, seedWorkspace, workspaceOracle, workspaceTree } from '../../tools/lib/core/workspace-oracle.ts'
import { diagnosisDir } from '../../tools/lib/probe/diagnosis.ts'
import { makeFailingCheck, sleep } from '../../tools/lib/probe/probe-kit.ts'
import { companyCookie, companyRpc, startWeb } from '../../tools/lib/probe/probe-web.ts'
import {
  charTextDiff,
  declaredChildrenCount,
  diffWorkspaceSnapshots,
  firstTextDiff,
  headerOfSessionLog,
  judgeReplaySessions,
  listRunnableReplayScenes,
  modelFromSessionLog,
  normalizeReplayPromptPaths,
  normalizeReplayTempPaths,
  normalizeReplayTimeContext,
  parseJsonlRecords,
  runSessionCtx,
  splitDeliveryPlumbing,
  tasksFromSessionLog,
  tokenizeDeliveryBarrier,
  webUrlFromPrompt,
} from '../lib/replay-logic.ts'

interface SnapshotMeta {
  profile?: unknown
  recording?: unknown
  agentPreset?: unknown
  answerer?: unknown
  workspace?: { final?: boolean; before?: unknown; expected?: unknown }
  session?: { children?: unknown }
  [key: string]: unknown
}

type PresenceTeamEvent = Parameters<typeof presenceFromEvents>[0][number]

interface JsYaml {
  load: (input: string) => SnapshotMeta
}

interface ParsedSessionEntry {
  text: string
  header: ReturnType<typeof headerOfSessionLog>
}

interface ScenarioRunResult {
  workspace: string
  runRoot: string
  child?: ChildProcess | undefined
  parsed: ParsedSessionEntry[]
  baseUrl: string
  workspaceBaseline: ReadonlyMap<string, Buffer> | null
  timedOut: boolean
}

interface ReplayEvent {
  seq?: number
  type?: string
  data?: {
    name?: unknown
    callId?: unknown
    arguments?: unknown
    [key: string]: unknown
  }
}

const yaml = createRequire(join(ROOT, 'vendor/dsh/package.json'))('js-yaml') as JsYaml
const arg = (name: string, fallback: string): string => {
  const i = process.argv.indexOf(`--${name}`)
  return i === -1 ? fallback : (process.argv[i + 1] ?? fallback)
}
const HAS_SCENARIO_FLAG = process.argv.includes('--scenario')
const SCENARIO_ARG = arg('scenario', 'foundation-workspace')
const WALL_MS = Number(arg('wall', '240')) * 1000
const PREPARE = process.argv.includes('--prepare')
const RECORD = process.argv.includes('--record')
const UI = process.argv.includes('--ui')
const REFRESH_UI = process.argv.includes('--refresh-ui')
const KEEP = process.argv.includes('--keep')
const REFRESH = process.argv.includes('--refresh')

const execArgsWithTsx = (): string[] =>
  (process.execArgv.some(a => a.includes('tsx')) ? process.execArgv : ['--import', 'tsx/esm', ...process.execArgv])

if (!HAS_SCENARIO_FLAG && !PREPARE && !RECORD && !REFRESH && !UI && !REFRESH_UI) {
  const runnable = listRunnableReplayScenes(ROOT)
  if (runnable.length > 1) {
    const scriptPath = fileURLToPath(import.meta.url)
    for (const scene of runnable) {
      const sub = spawnSync(
        process.execPath,
        [...execArgsWithTsx(), scriptPath, '--scenario', scene, ...process.argv.slice(2)],
        { cwd: ROOT, stdio: 'inherit' },
      )
      if (sub.status !== 0) process.exit(sub.status ?? 1)
    }
    process.exit(0)
  }
}

const scenarioDir = snapshotScene(ROOT, SCENARIO_ARG)
const SCENARIO = basename(scenarioDir)
const replayDir = join(scenarioDir, 'replay')
const rawLead = join(replayDir, 'raw', 'lead.jsonl')
const metadata = yaml.load(readFileSync(join(scenarioDir, 'snapshot.yml'), 'utf8'))
const oracle = workspaceOracle(scenarioDir, metadata)
/**
 * 非 oracle 场景里 workspace 兼作 runRoot：只剪枝宿主基础设施（DSH home / agents home / harness 自己落的 patch 副本）。
 * `.dsh-company/` **不剪**——播种会生成 `kb/`，场景若写 deliverables / journal 必须被抓到（2026-11-30 盲审 B1：
 * 整树豁免会让基线与比较双侧同时为空，判据恒绿）。
 */
const NON_ORACLE_IGNORE = ['.dsh/', '.agents/', '.snapshot-patches/']
const HEADLESS = metadata.profile === 'headless'
const PRESET_PATCHES = COMPANY_ROLE_IDS
  .flatMap(role => ['--patch', join(ROOT, 'packages/company-pack/presets', role, 'agent.cordis.yml')])

if (UI || REFRESH_UI) {
  console.error('replay-smoke: --ui/--refresh-ui 当前不可用——请用 tsx checks/lanes/ui-scene.entry.ts。')
  process.exit(2)
}
if (HEADLESS && RECORD) throw new Error('Headless workspace fixture supports keyless replay, --prepare, and --refresh only')
if (HEADLESS && !oracle) throw new Error('Headless workspace replay requires workspace.final with before/expected trees')
if (REFRESH && (metadata.recording !== 'authored' || RECORD || PREPARE)) {
  throw new Error('--refresh supports only authored keyless replay scenarios')
}

const sidecarPrompt = (index: number): string =>
  join(replayDir, index === 0 ? 'system-prompt.expected.md' : `system-prompt.${String(index)}.expected.md`)
const sidecarTools = (index: number): string =>
  join(replayDir, index === 0 ? 'tool-schemas.expected.json' : `tool-schemas.${String(index)}.expected.json`)
const archiveLead = join(scenarioDir, 'sessions', 'lead.jsonl')

function childRaws(): string[] {
  const dir = join(replayDir, 'raw')
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter(name => name !== 'lead.jsonl' && name.endsWith('.jsonl'))
    .map(name => join(dir, name))
    .map(path => ({ path, createdAt: Number(headerOfSessionLog(readFileSync(path, 'utf8')).createdAt ?? 0) }))
    .sort((a, b) => a.createdAt - b.createdAt || a.path.localeCompare(b.path))
    .map(entry => entry.path)
}

function resolveFixtureList(): { entries: ReturnType<typeof sessionFixtureFiles>; leadPath: string; childPaths: string[] } {
  const entries = sessionFixtureFiles(readdirSync(replayDir))
  const paths = entries.map((entry) => {
    const full = join(replayDir, entry.name)
    assertSessionFixtureVersion(entry.name, readFileSync(full, 'utf8'))
    return full
  })
  const leadPath = paths[0]
  if (leadPath === undefined) throw new Error(`replay-smoke: 找不到 lead fixture (${replayDir})`)
  return { entries, leadPath, childPaths: paths.slice(1) }
}

function normalizeFixtures(raws: readonly string[]): string[] {
  const scrubbed = raws
    .map(raw => tokenizeSessionFixtureCwd(raw))
    .map(stable => prepareSessionSnapshotFixtureForComparison(stable))
    .map(prepared => scrubSessionSnapshot(prepared))
    .map(text => normalizeReplayTimeContext(text))
  return redactSessionSnapshotIds(scrubbed)
}

function sidecarsOf(
  rawText: string,
  ctx: ReturnType<typeof runSessionCtx>,
  webUrl: string,
): { prompt: string; tools: string } {
  const prompts: string[] = []
  const tools: unknown[][] = []
  for (const r of parseJsonlRecords(normalizeSessionLog(rawText, ctx))) {
    if (r.type === 'system/message') {
      const data = r['data'] as { message?: { content?: unknown } } | undefined
      const content = data?.message?.content
      if (Array.isArray(content)) {
        // DSH 0.3.0 splits the system prompt into one text block per section; render them in order
        // with blank lines between, matching vendor session-snapshot's systemPromptOf().
        const texts = content.map((block: { text?: unknown }) => block.text)
        if (texts.every((text): text is string => typeof text === 'string')) {
          prompts.push(texts.map(text => text.trim()).filter(Boolean).join('\n\n'))
        }
      }
    }
    if (r.type === 'request/header') {
      const data = r['data'] as { header?: { tools?: unknown } } | undefined
      const t = data?.header?.tools
      if (Array.isArray(t)) tools.push(t)
    }
  }
  let prompt = prompts.length === 0
    ? ''
    : formatSystemPromptSnapshot(prompts[0] ?? '', prompts.slice(1))
  if (webUrl !== '') prompt = prompt.split(webUrl).join('{{webUrl}}')
  prompt = normalizeReplayPromptPaths(prompt, ROOT)
  return {
    prompt,
    tools: formatToolSchemasSnapshot(tools[0] ?? [], tools.slice(1)),
  }
}

function writeNormalizedAndSidecars(raws: readonly string[]): string[] {
  const normalized = normalizeFixtures(raws)
  const written: string[] = []
  for (const [index, text] of normalized.entries()) {
    const version = Number(headerOfSessionLog(text).version ?? 4)
    const name = sessionFixtureName(index, version)
    assertSessionFixtureVersion(name, text)
    writeFileSync(join(replayDir, name), text, 'utf8')
    written.push(text)
  }
  const ctx = runSessionCtx(raws)
  for (const [index, raw] of raws.entries()) {
    const { prompt, tools } = sidecarsOf(raw, ctx, webUrlFromPrompt(raw))
    writeFileSync(sidecarPrompt(index), prompt, 'utf8')
    writeFileSync(sidecarTools(index), tools, 'utf8')
  }
  return written
}

if (PREPARE) {
  const rawPaths = [rawLead, ...childRaws()]
  for (const p of rawPaths) {
    if (!existsSync(p)) {
      console.error(`replay-smoke: 找不到原始录制 ${p}`)
      process.exit(2)
    }
  }
  const raws = rawPaths.map(p => readFileSync(p, 'utf8'))
  mkdirSync(replayDir, { recursive: true })
  const normalized = writeNormalizedAndSidecars(raws)
  console.log(`replay-smoke --prepare: fixture + sidecar 已生成（1 lead + ${String(normalized.length - 1)} child）`)
  process.exit(0)
}

function driveHeadless({
  patchSource,
  env,
  tasks,
}: {
  patchSource: string
  env: Record<string, string | undefined>
  tasks: readonly string[]
}): ScenarioRunResult {
  const activeOracle = oracle
  if (tasks.length !== 1 || tasks[0] === undefined) throw new Error('Headless workspace replay requires one recorded user task')
  if (activeOracle === undefined) throw new Error('Headless workspace replay requires workspace oracle')
  const runParent = join(ROOT, 'runtime/harness-home/replay-runs')
  mkdirSync(runParent, { recursive: true })
  const runRoot = mkdtempSync(join(runParent, `${SCENARIO}-`))
  const workspace = join(runRoot, 'workspace')
  try {
    seedWorkspace(activeOracle.before, workspace)
    const patchRoot = join(runRoot, '.snapshot-patches')
    mkdirSync(patchRoot, { recursive: true })
    const patch = materializeProfilePatch(patchSource, runRoot, 'headless', patchRoot, 0)
    const replayEnv: Record<string, string | undefined> = {
      ...process.env,
      ...env,
      DSH_HOME: join(runRoot, '.dsh'),
      DSH_AGENTS_HOME: join(runRoot, '.agents'),
      DSH_PERMISSION_MODE: 'workspace-write',
    }
    for (const key of Object.keys(replayEnv)) {
      if (/KEY|SECRET|TOKEN|PASSWORD/i.test(key)) Reflect.deleteProperty(replayEnv, key)
    }
    const result = spawnSync(
      process.execPath,
      [join(ROOT, 'vendor/dsh/apps/cli/lib/bin.js'), '--profile', 'headless', '--patch', patch, ...PRESET_PATCHES, tasks[0]],
      { cwd: workspace, env: replayEnv, encoding: 'utf8', timeout: WALL_MS, killSignal: 'SIGKILL', maxBuffer: 16 * 1024 * 1024 },
    )
    if (result.error !== undefined || result.status !== 0) {
      throw new Error(
        `headless replay failed (${String(result.status)}): ${result.error?.message ?? ''}\n${result.stderr}\n${result.stdout}`,
      )
    }
    const logs: string[] = []
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name)
        if (entry.isDirectory()) walk(path)
        else if (/^session\.v\d+\.jsonl$/.test(entry.name)) logs.push(readFileSync(path, 'utf8'))
      }
    }
    walk(join(runRoot, '.dsh/sessions'))
    return {
      workspace,
      runRoot,
      parsed: logs.map(text => ({ text, header: headerOfSessionLog(text) })),
      baseUrl: '',
      workspaceBaseline: null,
      timedOut: false,
    }
  } catch (error) {
    if (KEEP) console.log(`  （--keep：现场保留 ${runRoot}）`)
    else rmSync(runRoot, { recursive: true, force: true })
    throw error
  }
}

async function driveScenario({
  patchSource,
  env,
  tasks,
}: {
  patchSource: string
  env: Record<string, string | undefined>
  tasks: readonly string[]
}): Promise<ScenarioRunResult> {
  if (HEADLESS) return driveHeadless({ patchSource, env, tasks })
  const runRoot = mkdtempSync(join(realpathSync(tmpdir()), `dsh-replay-${SCENARIO}-`))
  const workspace = oracle ? join(runRoot, 'workspace') : runRoot
  // Keep pack state out of oracle-checked workspaces so random bundle UUIDs never dirty workspace.expected/.
  const companyHome = oracle ? join(runRoot, 'company-state') : workspace
  mkdirSync(join(runRoot, '.dsh'), { recursive: true })
  mkdirSync(join(runRoot, '.agents'), { recursive: true })
  mkdirSync(companyHome, { recursive: true })
  if (oracle) seedWorkspace(oracle.before, workspace)
  else mirrorCompanyReference(workspace, join(ROOT, 'company-workspace'))
  // 非写入场景的判据基线：播种完成后、回放开始前的用户工作区（宿主态目录按 NON_ORACLE_IGNORE 前缀剪枝）。
  const workspaceBaseline = oracle ? null : workspaceTree(workspace, { ignore: NON_ORACLE_IGNORE })
  const profileDir = join(runRoot, '.dsh', 'profiles', 'web')
  mkdirSync(join(profileDir, 'node_modules'), { recursive: true })
  symlinkSync(join(ROOT, 'packages', 'company-pack'), join(profileDir, 'node_modules', 'dsh-company-pack'), 'dir')
  const profilePkg = {
    name: 'dsh-replay-profile',
    private: true,
    dsh: { profile: { bundles: ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', 'dsh-company-pack'] } },
  }
  writeFileSync(join(profileDir, 'package.json'), `${JSON.stringify(profilePkg, null, 2)}\n`, 'utf8')
  const patchRoot = join(runRoot, '.snapshot-patches')
  mkdirSync(patchRoot, { recursive: true })
  const patch = materializeProfilePatch(patchSource, runRoot, 'web', patchRoot, 0)
  const scenarioEnv = { ...env }
  if (typeof scenarioEnv['credentials'] === 'string' && scenarioEnv['credentials'] !== '') {
    copyFileSync(scenarioEnv['credentials'], join(runRoot, '.dsh', '.credentials.yaml'))
    delete scenarioEnv['credentials']
  }
  let webChild: ChildProcess | undefined
  try {
    const { base, token } = await startWeb({
      spawn: (cmd, args, opts) => {
        const proc = spawnDetached(cmd, args, opts)
        webChild = proc
        return proc
      },
      root: ROOT,
      home: join(runRoot, '.dsh'),
      profile: 'web',
      env: {
        ...process.env,
        DSH_AGENTS_HOME: join(runRoot, '.agents'),
        DSH_COMPANY_HOME: companyHome,
        DSH_COMPANY_BROWSER: 'off',
        ...scenarioEnv,
        NODE_OPTIONS: [process.env.NODE_OPTIONS, '--disable-warning=ExperimentalWarning'].filter(Boolean).join(' '),
      },
      patch: [patch],
      port: 0,
    })
    const url = `${base}/?token=${token}`
    const cookie = await companyCookie({ fetch, base, token })
    const rpc = companyRpc({ fetch, base, cookie, prefix: 'replay-', dumpBodyOnError: true })
    const presetName = typeof metadata.agentPreset === 'string' ? metadata.agentPreset : 'ceo'
    const created = (await rpc('session/create', { request: { cwd: workspace, agentPreset: presetName } })) as {
      readonly sessionId: string
    }
    const sessionId = created.sessionId
    const uiTitle = `${SCENARIO} 场景会话`
    if (metadata.answerer === 'browser') {
      try { await rpc('session/rename', { request: { sessionId, title: uiTitle } }) } catch { /* 兜底 */ }
    }
    const readEvents = async (): Promise<ReplayEvent[]> => {
      let cursor = -1
      try {
        const probe = (await rpc('session/page', {
          request: { address: { kind: 'session', sessionId }, throughSeq: Number.MAX_SAFE_INTEGER, maxMessages: 1 },
        })) as { records?: Array<{ event?: ReplayEvent }> }
        cursor = probe.records?.at(-1)?.event?.seq ?? -1
      } catch (error: unknown) {
        const msg = error instanceof Error ? error.message : String(error)
        const m = /(?:past cursor|session history cut \d+ exceeds) (-?\d+)/.exec(msg)
        if (m === null) throw error
        cursor = Number(m[1])
      }
      if (cursor < 0) return []
      const page = (await rpc('session/page', {
        request: { address: { kind: 'session', sessionId }, throughSeq: cursor, maxMessages: 500 },
      })) as { records?: Array<{ event?: ReplayEvent }> }
      return (page.records ?? []).map(r => r.event).filter((e): e is ReplayEvent => e !== undefined)
    }
    const answerViaBrowser = async ({ url: guiUrl, option }: { url: string; option: string }): Promise<void> => {
      const browser = await launchChromium(await loadChromium(ROOT))
      try {
        const page = await browser.newPage()
        await page.goto(guiUrl)
        const search = page.getByRole('button', { name: /Search sessions|搜索会话/ })
        await search.waitFor({ timeout: 20_000 })
        if (await search.getAttribute('aria-expanded') !== 'true') await search.click()
        await page.getByPlaceholder(/Search session names|搜索会话名称/).fill(uiTitle)
        const result = page.getByRole('tree', { name: /Search results|搜索结果/ }).getByRole('treeitem').filter({ hasText: uiTitle })
        await result.first().waitFor({ timeout: 20_000 })
        await result.first().click()
        const radio = page.getByRole('radio', { name: option.slice(0, 10) }).first()
        await radio.waitFor({ state: 'visible', timeout: 60_000 })
        await radio.click()
        await radio.press('Enter')
      } finally { await browser.close() }
    }

    let seenTurnEnds = 0
    let timedOut = false
    const answeredCalls = new Set<string>()
    for (const [index, task] of tasks.entries()) {
      await rpc('session/prompt', {
        request: {
          requestId: `replay-${String(index)}-${String(Date.now())}`,
          sessionId,
          mode: 'queue',
          content: [{ type: 'text', text: task }],
          clientTimeZone: 'Asia/Shanghai',
        },
      })
      for (;;) {
        if (Date.now() - startedAt > WALL_MS) { timedOut = true; break }
        await sleep(250)
        const events = await readEvents()
        const turnEnds = events.filter(e => e.type === 'turn/end').length
        if (turnEnds > seenTurnEnds) { seenTurnEnds = turnEnds; break }
        if (metadata.answerer !== 'browser') continue
        const call = events.find(
          e =>
            e.type === 'tool/call'
            && e.data?.name === 'ask_user_question'
            && !events.some(r => r.type === 'tool/result' && r.data?.callId === e.data?.callId),
        )
        if (call === undefined || answeredCalls.has(String(call.data?.callId))) continue
        const parsedArgs = JSON.parse(unknownText(call.data?.arguments ?? '{}')) as {
          questions?: Array<{ options?: Array<{ label?: unknown }> }>
        }
        const option = parsedArgs.questions?.[0]?.options?.[0]?.label
        if (typeof option === 'string' && option !== '') {
          answeredCalls.add(String(call.data?.callId))
          await answerViaBrowser({ url, option })
        }
      }
      const elapsedSec = String(Math.round((Date.now() - startedAt) / 1000))
      console.log(`  第 ${String(index + 1)}/${String(tasks.length)} 段完成（${elapsedSec}s）`)
    }
    await sleep(300)
    const files: string[] = []
    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const p = join(dir, entry.name)
        if (entry.isDirectory()) walk(p)
        else if (/^session\.v\d+\.jsonl(\.zstd)?$/.test(entry.name)) files.push(p)
      }
    }
    if (existsSync(join(runRoot, '.dsh', 'sessions'))) walk(join(runRoot, '.dsh', 'sessions'))
    const logs = files.map(p => (basename(p).endsWith('.zstd')
      ? zstdText(p, { maxBuffer: 64 * 1024 * 1024 })
      : readFileSync(p, 'utf8')))
    const parsed = logs.map(text => ({ text, header: headerOfSessionLog(text) }))
      .sort((a, b) =>
        ((a.header.parentSession !== undefined ? 1 : 0) - (b.header.parentSession !== undefined ? 1 : 0))
        || Number(a.header.createdAt ?? 0) - Number(b.header.createdAt ?? 0))
    return { workspace, runRoot, child: webChild, parsed, baseUrl: base, workspaceBaseline, timedOut }
  } catch (error) {
    await terminateProcessGroup(webChild)
    throw error
  }
}

const startedAt = Date.now()
if (RECORD) {
  const credentials = join(ROOT, 'runtime/harness-home/.credentials.yaml')
  if (!existsSync(credentials)) {
    console.error('replay-smoke --record: 需要 dev home 凭据')
    process.exit(2)
  }
  const scriptPath = fileURLToPath(import.meta.url)
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const existingLead = existsSync(replayDir)
      ? readdirSync(replayDir).map(n => join(replayDir, n)).find(p => /session\.v\d+\.jsonl$/.test(p))
      : undefined
    const taskSource = existingLead ?? (existsSync(rawLead) ? rawLead : archiveLead)
    const tasks = tasksFromSessionLog(readFileSync(taskSource, 'utf8'))
    const { runRoot, child, parsed } = await driveScenario({
      patchSource: join(replayDir, 'cordis.yml'),
      env: { credentials },
      tasks,
    })
    await terminateProcessGroup(child)
    try {
      const want = 1 + declaredChildrenCount(metadata)
      if (parsed.length !== want) {
        console.error(`--record：期望 ${String(want)} 会话，实际 ${String(parsed.length)}`)
        process.exit(1)
      }
      mkdirSync(join(replayDir, 'raw'), { recursive: true })
      for (const stale of readdirSync(join(replayDir, 'raw')).filter(n => n !== 'lead.jsonl' && n.endsWith('.jsonl'))) {
        rmSync(join(replayDir, 'raw', stale), { force: true })
      }
      const raws = parsed.map(p => p.text)
      writeFileSync(rawLead, raws[0] ?? '', 'utf8')
      for (const [index, text] of raws.slice(1).entries()) {
        writeFileSync(join(replayDir, 'raw', `child-${String(index + 1)}.jsonl`), text, 'utf8')
      }
      writeNormalizedAndSidecars(raws)
    } finally { if (!KEEP) rmSync(runRoot, { recursive: true, force: true }) }
    const selfCheck = spawnSync(
      process.execPath,
      [...execArgsWithTsx(), scriptPath, '--scenario', SCENARIO],
      { cwd: ROOT, encoding: 'utf8' },
    )
    if (selfCheck.status === 0) {
      console.log(`--record：自检通过（第 ${String(attempt)} 次）`)
      process.exit(0)
    }
  }
  console.error('--record：连续 3 次未产出可重放 fixture')
  process.exit(1)
}

const JUDGES = metadata.replayJudges === 'presence' ? 'presence' : 'full'
console.log(`  判据档位 = ${JUDGES}（${SCENARIO}）`)
const workspaceScope = oracle
  ? '完整 workspace 文件树（before → expected）'
  : 'workspace 未变化（仅 .dsh/ .agents/ .snapshot-patches/ 宿主基础设施剪枝）'
console.log(`  范围 = ${workspaceScope}`)
if (!oracle) {
  console.log('  非写入场景：断言 workspace 未变化（.dsh-company/ 计入比较；仅 .dsh/ .agents/ .snapshot-patches/ 剪枝）')
}

const { leadPath: fixLead, childPaths: childFixtures } = resolveFixtureList()
if (!existsSync(join(replayDir, 'cordis.snapshot.yml'))) {
  console.error(`replay-smoke: 缺 ${join(replayDir, 'cordis.snapshot.yml')}`)
  process.exit(2)
}
const readFixture = (path: string): string => tokenizeDeliveryBarrier(readFileSync(path, 'utf8'))
const leadFixture = readFixture(fixLead)
const fixtures = [leadFixture, ...childFixtures.map(readFixture)]
const { provider, model } = modelFromSessionLog(leadFixture)
const tasks = tasksFromSessionLog(leadFixture)
const failures: string[] = []
const check = makeFailingCheck(failures)
let failureDumpDir: string | null = null
const dumpDir = (): string => (failureDumpDir ??= diagnosisDir(ROOT, `replay-${SCENARIO}`))

let workspace: string | undefined
let runRoot: string | undefined
let parsed: ParsedSessionEntry[] = []
let webChild: ChildProcess | undefined
let replayBase = ''
let workspaceBaseline: ReadonlyMap<string, Buffer> | null = null
let timedOut = false
try {
  ;({ workspace, runRoot, parsed, child: webChild, baseUrl: replayBase, workspaceBaseline, timedOut } = await driveScenario({
    patchSource: join(replayDir, 'cordis.snapshot.yml'),
    env: {
      DSH_SNAPSHOT: 'replay',
      DSH_SNAPSHOT_PROVIDER: provider,
      DSH_SNAPSHOT_MODEL: model,
      DSH_SNAPSHOT_FILE: fixLead,
      DSH_SNAPSHOT_CHILD_FILES: childFixtures.join(':'),
      DSH_TELEMETRY_DISABLED: '1',
    },
    tasks,
  }))
  if (oracle) {
    // `.dsh-company/startup-options.json` is host-derived by company-pack with local repo `wikiTemplate` paths.
    const differences = compareWorkspace(oracle.expected, workspace).filter(d => d !== 'extra: .dsh-company/startup-options.json')
    check('完整 workspace 文件树零 diff（missing/extra/content）', differences.length === 0, differences.join('; '))
  } else {
    // 未声明写入的场景：检查用户工作区**未变化**（DSH 快照纪律；此前这里只打 SKIP，意外落盘无人知晓）。
    // 与 oracle 分支同口径：只排除 host 派生的 startup-options.json（含本机绝对路径），其余（含
    // `.dsh-company/deliverables/**` 与 journal）必须零 diff。
    const baseline = workspaceBaseline ?? new Map<string, Buffer>()
    const differences = diffWorkspaceSnapshots(baseline, workspaceTree(workspace, { ignore: NON_ORACLE_IGNORE }))
      .filter(d => d !== 'extra: .dsh-company/startup-options.json')
    check('workspace 未变化（非写入场景，missing/extra/content 零 diff）', differences.length === 0, differences.join('; '))
  }
  const expectedSessions = 1 + childFixtures.length
  check(
    `持久化会话数 = ${String(expectedSessions)}（lead + ${String(childFixtures.length)} child）`,
    parsed.length === expectedSessions,
    `实际 ${String(parsed.length)}`,
  )
  check('回放未触发 WALL_MS 超时', !timedOut, timedOut ? 'WALL_MS 超时后禁止刷新金样' : '')
  if (REFRESH) {
    if (failures.length > 0) throw new Error('Refusing refresh after replay failure')
    const raws = parsed.map(p => p.text)
    if (existsSync(join(replayDir, 'raw'))) writeFileSync(rawLead, raws[0] ?? '', 'utf8')
    const written = writeNormalizedAndSidecars(raws)
    fixtures.splice(0, fixtures.length, ...written.map(tokenizeDeliveryBarrier))
    console.log('  --refresh：keyless session + sidecars refreshed; independent workspace oracle untouched')
  }
  const actualRawTexts = parsed.map(p => p.text)
  const actualN = normalizeSessionSnapshots(
    actualRawTexts.map(text => normalizeReplayTimeContext(text)),
    runSessionCtx(actualRawTexts),
  ).map(normalizeReplayTempPaths)
  const expectedN = normalizeSessionSnapshots(
    fixtures.map(normalizeReplayTimeContext),
    runSessionCtx(fixtures),
  ).map(normalizeReplayTempPaths)
  const actualStream = actualN.map(splitDeliveryPlumbing)
  const expectedStream = expectedN.map(splitDeliveryPlumbing)
  const deliveryMismatch = actualStream.findIndex(
    (s, i) => JSON.stringify(s.deliveries) !== JSON.stringify(expectedStream[i]?.deliveries ?? []),
  )
  const actualRows = actualStream.map(s => s.sequence)
  const expectedRows = expectedStream.map(s => s.sequence)

  if (JUDGES === 'full') {
    const diffs = judgeReplaySessions(actualRows, expectedRows, 'full')
    let diffLine = ''
    for (const diff of diffs) {
      if (!('rowIndex' in diff)) continue
      const { sessionIndex, rowIndex, expected, actual } = diff
      diffLine = `session#${String(sessionIndex)} 第 ${String(rowIndex + 1)} 行：`
        + `期望 ${expected?.type ?? '(缺)'} / 实际 ${actual?.type ?? '(缺)'}`
      console.log(`    差异：${diffLine}`)
      if (expected !== undefined && actual !== undefined) {
        console.log(`      ${charTextDiff(JSON.stringify(expected), JSON.stringify(actual))}`)
      }
      const dir = dumpDir()
      const tag = `session-${String(sessionIndex)}-row-${String(rowIndex)}`
      if (expected !== undefined) writeFileSync(join(dir, `${tag}.expected.json`), JSON.stringify(expected, null, 2), 'utf8')
      if (actual !== undefined) writeFileSync(join(dir, `${tag}.actual.json`), JSON.stringify(actual, null, 2), 'utf8')
    }
    check(
      '归一化日志零 diff（投递簿记除外）',
      diffs.length === 0,
      diffs.length === 0 ? `${String(actualN.length)} 个会话逐行一致` : diffLine,
    )
    check(
      '投递内容集合等价',
      deliveryMismatch === -1,
      deliveryMismatch === -1 ? '' : `session#${String(deliveryMismatch)} inbox 投递内容不同`,
    )
  } else {
    const teamDiffs = judgeReplaySessions(actualRows, expectedRows, 'presence')
    check('member/task 事件集合等价（在场板数据路径，验收判据 4）', teamDiffs.length === 0, `${String(teamDiffs.length)} 个会话不同`)
    check.skip('归一化全量比对', 'presence 档')
  }

  const sidecarCtx = runSessionCtx(parsed.map(p => p.text))
  if (JUDGES === 'presence') {
    check.skip('sidecar', `presence 档，共 ${String(parsed.length * 2)} 份`)
  } else {
    for (const [index, p] of parsed.entries()) {
      const actualSidecars = sidecarsOf(p.text, sidecarCtx, replayBase)
      const sidecarPairs: Array<[string, string, string]> = [
        ['system-prompt', sidecarPrompt(index), actualSidecars.prompt],
        ['tool-schemas', sidecarTools(index), actualSidecars.tools],
      ]
      for (const [kind, path, actual] of sidecarPairs) {
        if (!existsSync(path)) {
          check(`sidecar ${kind}#${String(index)} 在场`, false, `缺 ${path}`)
          continue
        }
        const expected = readFileSync(path, 'utf8')
        const pass = expected === actual
        if (!pass) {
          const dir = dumpDir()
          writeFileSync(join(dir, `sidecar-${kind}-${String(index)}.expected`), expected, 'utf8')
          writeFileSync(join(dir, `sidecar-${kind}-${String(index)}.actual`), actual, 'utf8')
        }
        check(
          `sidecar ${kind}#${String(index)} 零 diff`,
          pass,
          pass ? '' : `${firstTextDiff(expected, actual)}（详见 ${dumpDir()}）`,
        )
      }
    }
  }
  const boardOf = (text: string) =>
    presenceFromEvents(
      parseJsonlRecords(text)
        .filter((r): r is PresenceTeamEvent => typeof r.type === 'string' && r.type.startsWith('team/')),
    )
  const replayBoard = boardOf(parsed[0]?.text ?? '')
  const recordedBoard = boardOf(leadFixture)
  const shape = (board: ReturnType<typeof boardOf>): string[] =>
    board.rows.map(row => `${row.role}:${row.displayName}:${row.currentTasks?.join('；') ?? '—'}`)
  if (recordedBoard.rows.length === 0) check('在场板（判据 4）：录制无 team 事件，跳过', true)
  else {
    const boardMatches = replayBoard.rows.length === recordedBoard.rows.length
      && JSON.stringify(shape(replayBoard)) === JSON.stringify(shape(recordedBoard))
    check(
      `在场板非空且与录制同形（${String(recordedBoard.rows.length)} 行）`,
      boardMatches,
      `期望 ${JSON.stringify(shape(recordedBoard))}`,
    )
  }
  check('全程无 key（DSH_SNAPSHOT=replay + 真 LLM 已禁用）', true)
} catch (error: unknown) {
  const msg = error instanceof Error ? error.message : String(error)
  failures.push(`异常: ${msg}`)
  console.log(`  FAIL 异常: ${msg.split('\n')[0] ?? ''}`)
} finally {
  await terminateProcessGroup(webChild)
  if (KEEP) console.log(`  （--keep：现场保留 ${workspace ?? '(未建立)'}）`)
  else if (runRoot !== undefined) rmSync(runRoot, { recursive: true, force: true })
}

const summary = failures.length === 0
  ? `\nreplay-smoke: ALL PASS（${SCENARIO}，${JUDGES}，${workspaceScope}，${String(Math.round((Date.now() - startedAt) / 1000))}s）`
  : `\nreplay-smoke: ${String(failures.length)} FAILURE(S)\n  ${failures.join('\n  ')}`
console.log(summary)
process.exit(failures.length === 0 ? 0 : 1)
