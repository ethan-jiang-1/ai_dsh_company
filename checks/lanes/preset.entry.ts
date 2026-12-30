#!/usr/bin/env node
// 状态：常驻
// preset 冒烟（上线前门禁）：boot 真 company profile，逐个 preset 建一次会话，断言挂载成功。
// 何时跑：**preset 改动的完成定义**：改 presets/**（persona/skills）或组合行后必跑（keyless 真挂载 ~30s）；
//        另含 S1 company-node 两节点 keyless 阶段（真实 dev:team + 共享脚本模型，约数秒）；
//        S1 实现决定 = notes/implemented/architecture/2026-12-18-company-node-duty-shell.md。
//
// 为什么必须有它（R1 实证）：preset 的失败发生在"**会话创建时挂载**"——Loader 用每行的 config
// 校验插件 schema，任一必填字段缺失就让整个 preset 挂载失败（agent-preset/invalid）。
// 而 roster 列表（agentPresets/list）只解析 YAML + 解析包名，`--dump-config` 只打印 profile 树，
// 两者都看不到 config 校验；**UI 还会把错误吞掉**（"新建会话点了没反应"）。
// 所以唯一能上线前抓住它的手段是：走真入口路径（web RPC session/create）挂一次。
//
// 前置：`source tools/dev/env.sh`（dev home 提供已装本 pack 的 company profile 与模型凭据），
//       client 面与前端 dist 已构建（guides/bootstrap）。车道自动切入 E2E 专用盘
//       runtime/e2e/{home,workspace}，不写 dev home，观察窗开着也可以跑；同 E2E home 的并发 writer 会 fail-closed。
//       排查时置 `DSH_LANE_SERVER_LOG=1` 可透传服务端日志。
// 用法：source tools/dev/env.sh && tsx checks/lanes/preset.entry.ts [--port 0] [--profile company]
import { spawnSync, type ChildProcess } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { COMPANY_ROLE_IDS, COMPANY_SUPPORT_PRESET_IDS } from '../../tools/lib/company/company-roles.ts'
import { activateE2eRuntime, E2E_WORKSPACE_REL } from '../../tools/lib/core/e2e-runtime.ts'
import { loadCordisYaml } from '../../tools/lib/core/repo-markdown.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { readFlagValue } from '../../tools/drivers/cli-args.ts'
import { spawnDetached, terminateProcessGroup } from '../../tools/drivers/process-group.ts'
import { readForeignWriterLease } from '../../tools/lib/core/dev-instance.ts'
import { unknownText } from '../../tools/lib/core/window-contract.ts'
import { companyCookie, companyRpc, startWeb } from '../../tools/lib/probe/probe-web.ts'
import { runCompanyNodeScenario } from './lib/company-node-scenario.ts'

interface BootEntry {
  id?: unknown
  inject?: unknown[]
}

interface RosterPreset {
  id?: unknown
  broken?: unknown
}

interface CreatedSession {
  id?: unknown
  sessionId?: unknown
  agentPreset?: unknown
}

interface InventoryEntry {
  entryId?: unknown
  moduleName?: unknown
  fiberPhase?: unknown
  diagnostic?: unknown
  enabled?: unknown
}

interface InventoryAgentPresetGroup {
  id?: unknown
  broken?: unknown
  rows?: Array<{ moduleName?: unknown; fiberPhase?: unknown }>
}

interface SchemaEntry {
  id?: unknown
  name?: unknown
  status?: unknown
  path?: unknown
}

interface SchemaDiagnostic {
  level?: unknown
  path?: unknown
  message?: unknown
}

interface SessionSummary {
  id?: unknown
  sessionId?: unknown
  projections?: { values?: { agentTeam?: { enabled?: unknown } } }
  projectionValues?: { agentTeam?: { enabled?: unknown } }
}

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error))

// 失败文案要能分清「连接级抖动」与「隔离断言失败」（BUG-667）：undici 的 `TypeError: fetch failed`
// 真正的原因在 `cause`（ECONNRESET / UND_ERR_SOCKET / socket hang up…）里，以前被 `.message` 吃掉，
// 于是「服务端提前关连接」与「组合泄漏了技能」落在同一条 FAIL 行上，读者会去查不存在的泄漏。
// 只加诊断后缀，不改判据与退出码。
/** 把任意 cause 变成能读的一行（不许落到 `[object Object]`；oxlint no-base-to-string）。 */
const describeCause = (cause: unknown): string => {
  if (typeof cause === 'string') return cause
  if (typeof cause === 'number' || typeof cause === 'boolean' || typeof cause === 'bigint') return String(cause)
  try {
    const text: unknown = JSON.stringify(cause)
    return typeof text === 'string' ? text : Object.prototype.toString.call(cause)
  } catch {
    return Object.prototype.toString.call(cause)
  }
}

const failureText = (error: unknown): string => {
  if (!(error instanceof Error)) return String(error)
  const cause = (error as { cause?: unknown }).cause
  if (cause === undefined) return error.message
  if (cause instanceof Error) {
    const code = (cause as { code?: unknown }).code
    return `${error.message}；cause=${cause.message}${typeof code === 'string' ? ` (${code})` : ''}`
  }
  return `${error.message}；cause=${describeCause(cause)}`
}

// 参数读取复用 `tools/drivers/cli-args.ts`（同一份 argv 语义；不再在车道里手抄第二份）。
const PORT = Number(readFlagValue(process.argv, '--port') ?? '0')
const PROFILE = readFlagValue(process.argv, '--profile') ?? 'company'
// E2E 专用盘（runtime/e2e/）：默认 cwd 在 E2E workspace，会话与测试产物不写进 dev home / 真盘；
// `--cwd` 可显式覆盖（确需指回真盘时）。
const CWD = resolve(readFlagValue(process.argv, '--cwd') ?? join(ROOT, E2E_WORKSPACE_REL))
const ROLES = COMPANY_ROLE_IDS
// 0.2.1：只读调研 worker（worker-researcher）也随包发布 ⇒ 它必须能真挂上（CEO 的 subagent_research 依赖它）。
// 它不是职能 ⇒ 只断言 roster/挂载，不断言 skills 面（它没有专属 skills）。
const SUPPORT_PRESETS = COMPANY_SUPPORT_PRESET_IDS
const OUR_PACKAGE = 'dsh-company-pack'

/** 该角色目录里实际存在的 skill（preset 约定：目录名 = skill 名）。
 *  外加**共享 skills**：`_shared/skills/`（product-definition）与
 *  `_shared/delegation/skills/`（delegation-policy）。断言口径 = 该 preset 在
 *  `agent.cordis.yml` 里**真声明了**对应根，而不是“目录存在就算”——否则一只
 *  共享目录会让没声明它的角色也进 expected，掩盖真泄漏；反之声明了却不建目录则仍是红。 */
const roleSkills = (role: string): string[] => {
  const presetDir = join(ROOT, 'packages/company-pack/presets', role)
  const own = readdirSync(join(presetDir, 'skills'), { withFileTypes: true })
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
  const yml = readFileSync(join(presetDir, 'agent.cordis.yml'), 'utf8')
  // 共享 skill 根 = 本包认可的「一处内容、多角色挂载」目录。新增一个共享根时**必须**在这里登记，
  // 否则「只看见自己的 skills」会把正当的共享 skill 报成组合泄漏（2026-11-12 wiki 协议 skill 首跑即红）。
  const sharedRoots: Array<[string, string]> = [
    ['presets/_shared/skills/', join(ROOT, 'packages/company-pack/presets/_shared/skills')],
    ['presets/_shared/quality-loop/skills/', join(ROOT, 'packages/company-pack/presets/_shared/quality-loop/skills')],
    ['presets/_shared/delegation/skills/', join(ROOT, 'packages/company-pack/presets/_shared/delegation/skills')],
    ['presets/_shared/wiki/skills/', join(ROOT, 'packages/company-pack/presets/_shared/wiki/skills')],
    ['presets/_shared/cultivation/skills/', join(ROOT, 'packages/company-pack/presets/_shared/cultivation/skills')],
    ['presets/_shared/onboarding/skills/', join(ROOT, 'packages/company-pack/presets/_shared/onboarding/skills')],
  ]
  const shared = sharedRoots.flatMap(([token, dir]) => (yml.includes(token)
    ? readdirSync(dir, { withFileTypes: true })
      .filter(entry => entry.isDirectory())
      .map(entry => entry.name)
    : []))
  return [...new Set([...own, ...shared])].sort()
}

/** 角色声明了共享 skills 目录（presets/_shared/skills 或 presets/_shared/quality-loop/skills）时，对应共享 skill 也算 expected。 */
const sharedSkills = (role: string): string[] => {
  const yml = readFileSync(join(ROOT, 'packages/company-pack/presets', role, 'agent.cordis.yml'), 'utf8')
  const roots: Array<[string, string]> = [
    ['presets/_shared/skills/', join(ROOT, 'packages/company-pack/presets/_shared/skills')],
    ['presets/_shared/quality-loop/skills/', join(ROOT, 'packages/company-pack/presets/_shared/quality-loop/skills')],
  ]
  const names = roots.flatMap(([token, dir]) => (yml.includes(token)
    ? readdirSync(dir, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && existsSync(join(dir, entry.name, 'SKILL.md')))
      .map(entry => entry.name)
    : []))
  return [...new Set(names)].sort()
}

/** 该角色公司级方法层里实际存在的 skill（M3 起；旧 profile 路径由 host 启动迁移，不再直接加载）。 */
const methodSkills = (role: string, homeDir: string): string[] => {
  const root = join(homeDir, 'company', 'methods', role)
  const names: string[] = []
  try {
    for (const entry of readdirSync(root, { withFileTypes: true })) {
      if (entry.isDirectory()) names.push(entry.name)
    }
  } catch { /* 目录缺席 = 没有方法 */ }
  return names
}

let home: string
try {
  home = activateE2eRuntime(ROOT, 'preset-smoke', process.argv.includes('--cwd') ? { workspace: CWD } : {}).home
} catch (error: unknown) {
  console.error(errorMessage(error))
  process.exit(2)
}
// BUG-667：本车道的前提是**独占** E2E home。另一个活着的 writer（并发的 E2E 车道）占着同一个 home 时，
// pack 会停写公司数据（它自己会打印「另一个 writer 正在使用这个 home」），
// 红的是环境而不是 preset。这里 fail-closed 并指名 pid。
// 注：ECONNRESET 另有一个已修的独立成因——skills/list 的 11 路并发复用了空闲 keep-alive
// 连接（见下方 companyRpc 的 connectionClose 注释）；两者不要混为一谈。
const foreignWriter = readForeignWriterLease(home)
if (foreignWriter !== null) {
  console.error(
    `preset-smoke: E2E home 已有另一个 writer（pid ${String(foreignWriter.pid)}，锁心跳 ${String(Math.round(foreignWriter.ageMs / 1000))} 秒前）——`
    + '本车道要求独占这个 E2E home（BUG-667）。\n'
    + '  观察窗用 dev home，与这里已隔离，不需要停；等并发的 E2E 车道结束后重跑即可。\n'
    + '  若确认是残留的 dsh 进程：结束该进程，或执行 pnpm e2e:clean --apply 后重建 E2E home。',
  )
  process.exit(2)
}


/**
 * 解析页面里的 `window.__DSH_BOOT__` 启动清单。
 * @returns 模块总数，以及"inject 依赖既非动态行、也非 shell baseline"的 `模块 → 依赖` 清单。
 */
async function moduleClosure(base: string, cookie: string): Promise<{ count: number; missing: string[] }> {
  const html = await (await fetch(`${base}/`, { headers: { cookie } })).text()
  const marker = html.indexOf('__DSH_BOOT__')
  if (marker === -1) throw new Error('页面里找不到 __DSH_BOOT__（前端未构建？）')
  const start = html.indexOf('{', marker)
  let depth = 0
  let end = -1
  for (let index = start; index < html.length; index++) {
    const char = html[index]
    if (char === '{') depth++
    else if (char === '}') {
      depth--
      if (depth === 0) { end = index + 1; break }
    }
  }
  const boot = JSON.parse(html.slice(start, end)) as { entries?: BootEntry[] }
  const entries = boot.entries ?? []
  const ids = new Set(entries.map(entry => String(entry.id)))
  // shell 预置 baseline（vendor `packages/client/web/src/platform.ts` 的 PLATFORM_MODULES）：
  // react / cordis / store / ui-slots / ui-primitives / ui-dockkit 等。它们不在 entries 里、
  // 也**不应该**在（baseline 对每个动态 bundle 隐式可用）。闭包世界 = 动态行 ∪ baseline。
  const platform = readFileSync(join(ROOT, 'vendor/dsh/packages/client/web/src/platform.ts'), 'utf8')
  const platformBlock = /export const PLATFORM_MODULES = \[([^\]]*)\]/s.exec(platform)?.[1] ?? ''
  const baseline = new Set([...platformBlock.matchAll(/'([^']+)'/g)].map(m => String(m[1])))
  const missing: string[] = []
  for (const entry of entries) {
    for (const dep of entry.inject ?? []) {
      const depId = String(dep)
      if (!ids.has(depId) && !baseline.has(depId)) missing.push(`${String(entry.id)} → ${depId}`)
    }
  }
  return { count: entries.length, missing }
}

const failures: string[] = []
const check = (label: string, fn: () => Promise<void> | void): Promise<void> => Promise.resolve().then(fn).then(
  () =>{  console.log(`  PASS ${label}`) },
  (error: unknown) => {
    const msg = errorMessage(error)
    failures.push(`${label}: ${msg}`)
    console.log(`  FAIL ${label}: ${msg}`)
  },
)

// 启动块收成 tools/lib/probe/probe-web.ts（2026-10-10 卡）：spawn/fetch 注入（tools/lib 是 keyless 纯逻辑缝）。
// 既有差异当参数保留：--port 走 PORT（默认 0）、空 cookie 即抛（onEmptyCookie: 'throw'）、rpcId 前缀
// `smoke-` + 失败回退转储响应体（dumpBodyOnError）；rpc/boot 失败文案统一为模块款（卡内接受的
// 文本统一：只进 FAIL 行的诊断后缀，判据标签与退出码不变）。
let webChild: ChildProcess | undefined
try {
  const { base, token } = await startWeb({
    spawn: (cmd, args, opts) => {
      const proc = spawnDetached(cmd, args, opts)
      webChild = proc
      return proc
    },
    // 诊断开关（BUG-667）：服务端 logger.warn（例如「响应头已发出后处理失败 ⇒ res.destroy()」）
    // 默认被 startWeb 吞进 banner 缓冲里，车道红时看不到服务端为什么断连接。置 1 即透传 stderr。
    ...(process.env.DSH_LANE_SERVER_LOG === '1'
      ? { onOutput: (text: string) => { process.stderr.write(text) } }
      : {}),
    root: ROOT,
    home,
    port: PORT,
    profile: PROFILE,
  })
  const cookie = await companyCookie({ fetch, base, token, onEmptyCookie: 'throw' })
  // 四参旧签名保留给下方既有调用点（base/cookie 已由工厂闭包持有），调用点一字不动。
  // 传输面：本车道在 `--dump-config-schema` 子进程（约 4.3s）之后马上并发 11 路 skills/list。
  // Node HTTP server 的 keepAliveTimeout 默认 5s，空闲连接会在并发读复用的瞬间被服务端关闭 →
  // 偶发 `fetch failed；cause=read ECONNRESET`（2026-12-18 master ci 与 12-21 weekly 都栽在
  // vp-eng 的这一读）。Connection: close 让每条请求走新连接，只改传输，不重试、不弱化断言。
  const rpcFactory = companyRpc({
    fetch, base, cookie, prefix: 'smoke-', dumpBodyOnError: true, connectionClose: true,
  })
  const rpc = (_b: string, _ck: string, endpoint: string, args: Record<string, unknown>): Promise<unknown> =>
    rpcFactory(endpoint, args)

  // ① roster：六个角色都在且零 broken（扫不到就不必谈挂载）
  //    `agentPresets/list` 无参数 → args 就是空对象；`session/create(request)` → args 是 { request }
  const roster = (await rpc(base, cookie, 'agentPresets/list', {})) as { presets?: RosterPreset[] }
  const presets = roster.presets ?? []
  for (const role of [...ROLES, ...SUPPORT_PRESETS]) {
    await check(`roster 含 ${role}`, () => {
      const row = presets.find(p => p.id === role)
      if (row === undefined) throw new Error(`roster 里没有 ${role}（共 ${String(presets.length)} 条）`)
      if (row.broken !== undefined) throw new Error(`preset 被标 broken：${unknownText(row.broken).slice(0, 160)}`)
    })
  }

  // ② 真入口：并发为全部 preset 建会话（BUG-407：6 角色 + 5 support 并发 3× 提速，按稳定顺序打印）——**这一步才会触发行 config 校验**
  const sessionIds = new Map<string, string>()
  const allPresets = [...ROLES, ...SUPPORT_PRESETS]
  const createResults = await Promise.all(allPresets.map(async (role) => {
    try {
      const created = (await rpc(base, cookie, 'session/create', { request: { cwd: CWD, agentPreset: role } })) as CreatedSession
      if (created.agentPreset !== role) throw new Error(`返回的 preset 不是 ${role}：${JSON.stringify(created)}`)
      const id = created.id ?? created.sessionId
      if (typeof id !== 'string') throw new Error(`session/create 没返回会话 id：${JSON.stringify(created).slice(0, 200)}`)
      return { role, ok: true as const, id }
    } catch (error: unknown) {
      return { role, ok: false as const, error }
    }
  }))
  for (const res of createResults) {
    if (res.ok) {
      sessionIds.set(res.role, res.id)
      console.log(`  PASS session/create 挂上 ${res.role}`)
    } else {
      const msg = errorMessage(res.error)
      failures.push(`session/create 挂上 ${res.role}: ${msg}`)
      console.log(`  FAIL session/create 挂上 ${res.role}: ${msg}`)
    }
  }

  // ②b 并发两会话：同一 profile/同一工作区同时创建，返回的 preset/id 不串。
  await check('并发两会话创建不串', async () => {
    const [a, b] = (await Promise.all([
      rpc(base, cookie, 'session/create', { request: { cwd: CWD, agentPreset: 'ceo' } }),
      rpc(base, cookie, 'session/create', { request: { cwd: CWD, agentPreset: 'vp-eng' } }),
    ])) as [CreatedSession, CreatedSession]
    if (a.agentPreset !== 'ceo' || b.agentPreset !== 'vp-eng') throw new Error(`preset 串了：${JSON.stringify({ a, b }).slice(0, 200)}`)
    const aid = a.id ?? a.sessionId
    const bid = b.id ?? b.sessionId
    if (typeof aid !== 'string' || typeof bid !== 'string' || aid === bid) {
      throw new Error(`会话 id 异常：${String(aid)} / ${String(bid)}`)
    }
  })

  await check('pluginInventory/list 全量 Loader fiber 与 agentPresets 组合零失败（DSH 0.3.0）', async () => {
    const inventory = (await rpc(base, cookie, 'pluginInventory/list', {})) as {
      entries?: InventoryEntry[]
      agentPresets?: InventoryAgentPresetGroup[]
    }
    const entries = inventory.entries ?? []
    // fail-closed：空 inventory 下「找不到 = 通过」是真空绿，必须先证明清单本身读到了东西。
    if (entries.length === 0) throw new Error('pluginInventory/list 返回空清单——无法判断健康度与组合状态，按失败处理')
    const failedEntries = entries.filter(entry => entry.fiberPhase === 'failed')
    if (failedEntries.length > 0) {
      const detail = failedEntries
        .map(e => `${String(e.entryId)}(${String(e.moduleName)}): ${unknownText(e.diagnostic ?? 'failed')}`)
        .join('；')
      throw new Error(`Loader 存在失败 fiber：${detail}`)
    }
    const ourEntries = entries.filter(entry => entry.moduleName === OUR_PACKAGE)
    if (ourEntries.length === 0 || ourEntries.some(entry => Boolean(entry.enabled) && entry.fiberPhase !== 'active')) {
      const phases = ourEntries.map(e => ({ id: e.entryId, enabled: e.enabled, phase: e.fiberPhase }))
      throw new Error(`本包 ${OUR_PACKAGE} 未处于 active 状态：${JSON.stringify(phases)}`)
    }
    const presetGroups = inventory.agentPresets ?? []
    if (presetGroups.length === 0) throw new Error('pluginInventory/list 缺少 agentPresets 组合清单（fail-closed）')
    const groupByPreset = new Map(presetGroups.map(group => [String(group.id), group]))
    for (const presetName of [...ROLES, ...SUPPORT_PRESETS]) {
      const group = groupByPreset.get(presetName)
      if (group === undefined) throw new Error(`pluginInventory/list.agentPresets 缺少预设 ${presetName}`)
      if (group.broken !== undefined) {
        throw new Error(`预设 ${presetName} 组合读取损坏（broken）：${unknownText(group.broken)}`)
      }
      const rows = Array.isArray(group.rows) ? group.rows : []
      if (rows.length === 0) {
        throw new Error(`预设 ${presetName} 组合行为空（fail-closed）`)
      }
      const badRows = rows.filter(row => row.fiberPhase === 'failed')
      if (badRows.length > 0) {
        throw new Error(`预设 ${presetName} 存在失败组合行：${badRows.map(r => `${String(r.moduleName)}(${String(r.fiberPhase)})`).join(', ')}`)
      }
    }
    // 会话检索组：2026-12-01 起**本部署不挂**（BUG-430）。
    for (const idPart of ['company-session-query-sqlite', 'company-tool-session-query', 'company-session-search']) {
      const rows = entries.filter(entry => String(entry.entryId).includes(idPart))
      if (rows.length !== 0) throw new Error(`${idPart} 又被挂回（${String(rows.length)} 行）：先解决 BUG-430 的根因`)
    }
    const toolRows = entries.filter(entry => entry.moduleName === '@deepseek-ai/dsh-tool-session-query')
    if (toolRows.length !== 0) throw new Error(`tool-session-query 仍在组合里（${String(toolRows.length)} 行）`)
    const old = join(home, 'profiles', PROFILE, 'session-search.db')
    if (existsSync(old)) throw new Error(`旧 profile 索引仍在：${old}`)
  })

  await check('--dump-config-schema 解析 profile 配置清单且零 error/unsupported 与异常诊断（DSH 0.3.0）', () => {
    const cli = join(ROOT, 'vendor/dsh/apps/cli/lib/bin.js')
    const out = spawnSync(process.execPath, [cli, '--profile', PROFILE, '--dump-config-schema'], {
      cwd: ROOT,
      env: { ...process.env, DSH_HOME: home },
      encoding: 'utf8',
      // 0.3.0 的完整 schema 已超过 1 MiB（实测约 1.08 MB）；默认 maxBuffer 会以 SIGTERM 杀掉子进程。
      maxBuffer: 16 * 1024 * 1024,
      timeout: 60_000,
    })
    if (out.status !== 0 && out.status !== 1) {
      throw new Error(
        `--dump-config-schema 异常退出（status=${String(out.status)} signal=${String(out.signal)}）：${out.stderr.slice(0, 240)}`,
      )
    }
    let parsed: { 'x-cordis'?: { entries?: unknown; diagnostics?: unknown } }
    try {
      parsed = JSON.parse(out.stdout || '') as { 'x-cordis'?: { entries?: unknown; diagnostics?: unknown } }
    } catch (error: unknown) {
      throw new Error(`--dump-config-schema 未输出有效 JSON（exit=${String(out.status)}）：${errorMessage(error)}`, { cause: error })
    }
    const xCordis = parsed['x-cordis']
    const schemaEntries = Array.isArray(xCordis?.entries) ? (xCordis.entries as SchemaEntry[]) : []
    if (schemaEntries.length === 0) throw new Error('--dump-config-schema 返回空 x-cordis.entries（fail-closed）')
    const ourSchema = schemaEntries.filter(entry => entry.name === OUR_PACKAGE)
    if (ourSchema.length === 0) throw new Error(`--dump-config-schema 未识别到本包 ${OUR_PACKAGE}`)
    const entryIds = new Set(schemaEntries.map(entry => String(entry.id)))
    for (const presetName of [...ROLES, ...SUPPORT_PRESETS]) {
      const expectedId = `preset-${presetName}`
      if (!entryIds.has(expectedId)) {
        throw new Error(`--dump-config-schema 缺少公司预设条目 ${expectedId}`)
      }
    }
    const broken = schemaEntries.filter(entry => entry.status === 'error' || entry.status === 'unsupported')
    if (broken.length > 0) {
      const badText = broken.map(e => `${String(e.id)}(${String(e.name)}):${String(e.status)}`).join(', ')
      throw new Error(`--dump-config-schema 存在损坏/不支持条目：${badText}`)
    }
    // 校验 x-cordis.diagnostics：DSH 0.3.0 的嵌套 carrier 固定报 `unrecognized Loader tree carrier`
    //（@deepseek-ai/dsh-agent-preset 的 upstream standard/ptc/minimal 与本包预设，以及上游 CUA 的
    // runtime-group 都如此）；除此之外任何 error 诊断必须拦截。
    const entryByPath = new Map(schemaEntries.map(entry => [entry.path, entry]))
    const diagnostics = Array.isArray(xCordis?.diagnostics) ? (xCordis.diagnostics as SchemaDiagnostic[]) : []
    const unexpectedErrors = diagnostics.filter((diag) => {
      if (diag.level !== 'error') return false
      const owner = diag.path === undefined ? undefined : entryByPath.get(diag.path)
      const knownCarrierOwner = owner?.name === '@deepseek-ai/dsh-agent-preset'
        || owner?.name === '@deepseek-ai/dsh-cua/runtime-group'
      const isKnownPresetCarrier = knownCarrierOwner
        && typeof diag.message === 'string'
        && diag.message.includes('unrecognized Loader tree carrier')
      return !isKnownPresetCarrier
    })
    if (unexpectedErrors.length > 0) {
      const diagText = unexpectedErrors.map(d => `${unknownText(d.path ?? '-')}:${String(d.message)}`).join('；')
      throw new Error(`--dump-config-schema 存在意外 error 诊断：${diagText}`)
    }
  })

  // ③ 角色 skills 硬隔离（真入口断言）：`skills/list` 是 session 寻址的冷读 Remote，
  //    按会话的 preset scope 解析注册表。期望集 = 包内 skills + **本角色方法层**
  //    （deployer 根；旧 profile 路径与 M3 后的 home 路径都收）——方法层是数据，不是组合泄漏；
  //    不把它算进 expected 会在 adopt 过的 home 里假红。`includeDefaultRoots` 默认 true 时，
  //    角色会话会额外看见项目根/用户级技能集（`~/.agents/skills` 等），本条仍抓这个泄漏。
  // support preset 目前没有 skills 目录；worker-researcher 只读由 spec 守，smoke 只证明能挂载。
  const skillBearing = [
    ...ROLES,
    ...SUPPORT_PRESETS.filter(preset => existsSync(join(ROOT, 'packages/company-pack/presets', preset, 'skills'))),
  ]
  if (skillBearing.length === 0) throw new Error('preset-smoke: skillBearing 为空——无法校验角色 skills 隔离（fail-closed）')
  const skillResults = await Promise.all(skillBearing.map(async (role) => {
    try {
      const sessionId = sessionIds.get(role)
      if (sessionId === undefined) throw new Error('没有会话 id（上一步未通过）')
      const value = (await rpc(base, cookie, 'skills/list', { request: { sessionId } })) as { skills?: Array<{ name?: unknown }> }
      const actual = (value.skills ?? []).map(skill => String(skill.name)).sort()
      const expected = [...new Set([...roleSkills(role), ...sharedSkills(role), ...methodSkills(role, home)])].sort()
      const extra = actual.filter(name => !expected.includes(name))
      const missing = expected.filter(name => !actual.includes(name))
      if (extra.length > 0) throw new Error(`看见了非本角色的 skill：${extra.join(', ')}`)
      if (missing.length > 0) throw new Error(`本角色 skill 缺席：${missing.join(', ')}`)
      return { role, ok: true as const }
    } catch (error: unknown) {
      return { role, ok: false as const, error }
    }
  }))
  for (const res of skillResults) {
    if (res.ok) console.log(`  PASS ${res.role} 只看见自己的 skills`)
    else {
      const msg = failureText(res.error)
      failures.push(`${res.role} 只看见自己的 skills: ${msg}`)
      console.log(`  FAIL ${res.role} 只看见自己的 skills: ${msg}`)
    }
  }

  // ③b 精准 Team 模式（D2-Host 真挂载断言）：6 高管根会话必须自动开启 agentTeam.enabled=true，
  //     5 个 support 根会话必须保持 enabled!==true（不向非高管泄漏共享任务板）。
  await check('6 高管根会话自动开启 Team，5 support 根会话保持关闭（D2-Host）', async () => {
    const listed = (await rpc(base, cookie, 'session/list', { _request: {} })) as {
      items?: SessionSummary[]
      sessions?: SessionSummary[]
    }
    const items = listed.items ?? listed.sessions ?? []
    const byId = new Map(items.map(s => [String(s.sessionId ?? s.id), s]))
    const teamOf = (summary: SessionSummary | undefined) =>
      summary?.projections?.values?.agentTeam ?? summary?.projectionValues?.agentTeam
    for (const role of ROLES) {
      const id = sessionIds.get(role)
      const summary = id === undefined ? undefined : byId.get(id)
      const team = teamOf(summary)
      if (team?.enabled !== true) {
        throw new Error(`高管 ${role} 会话未自动开启 agentTeam.enabled（actual=${JSON.stringify(team)}）`)
      }
    }
    for (const support of SUPPORT_PRESETS) {
      const id = sessionIds.get(support)
      const summary = id === undefined ? undefined : byId.get(id)
      const team = teamOf(summary)
      if (team?.enabled === true) throw new Error(`support ${support} 根会话误开了 agentTeam.enabled=true`)
    }
  })

  // ④ 浏览器模块闭包（lint 级）：每个 client 模块 `dsh.client.inject` 里的包名，应当是
  //    动态行（entries[].id）或 shell baseline 之一。⚠ inject 是 **informational only**
  //    （vendor packages/client/AGENTS.md）：不排序、不 gate 加载——这里抓的是"引用了
  //    不存在的包名"这类配置笔误，**不是可加载性判据**。client 入口真正的挂载失败
  //    **不静默**：BootPage 错误屏 + console `failed to apply loader entry`，由
  //    `checks/lanes/client-load.entry.ts` 抓。R1 的"官方 Team UI 挂不上"是误诊
  //    （postmortem 0003）。本包模块缺失 = FAIL；他人模块缺失 = WARN。
  const closure = await moduleClosure(base, cookie)
  const ours = closure.missing.filter(item => item.startsWith(OUR_PACKAGE))
  const foreign = closure.missing.filter(item => !item.startsWith(OUR_PACKAGE))
  const patchDoc = loadCordisYaml(readFileSync(join(ROOT, 'packages/company-pack/cordis.patch.yml'), 'utf8'))
  const patchRows = Array.isArray(patchDoc) ? (patchDoc as Array<{ disabled?: unknown; name?: unknown }>) : []
  const disabledTargets = new Set(
    patchRows
      .filter((row): row is { disabled: true; name: string } => row.disabled === true && typeof row.name === 'string')
      .map(row => row.name),
  )
  const expectedDisabledForeign = foreign.filter((item) => {
    const dep = item.split(' → ')[1]?.trim()
    return dep !== undefined && disabledTargets.has(dep)
  })
  const unexpectedForeign = foreign.filter(item => !expectedDisabledForeign.includes(item))
  await check(`client 模块闭包 lint（${String(closure.count)} 个模块，本包缺失 ${String(ours.length)}）`, () => {
    if (closure.count === 0) throw new Error('__DSH_BOOT__.entries 为空——无法校验 client 模块闭包（fail-closed）')
    if (ours.length > 0) throw new Error(`本包模块引用未知包名：${ours.join(', ')}`)
  })
  if (expectedDisabledForeign.length > 0) {
    console.log(
      '  INFO 预期裁减（cordis.patch.yml disabled）引起的上游非关键 inject 悬空（非故障）：'
      + expectedDisabledForeign.join(', '),
    )
  }
  if (unexpectedForeign.length > 0) {
    console.log(`  WARN 非本包模块 inject 引用未知包名（上游配置可疑）：${unexpectedForeign.join(', ')}`)
  }
} finally {
  await terminateProcessGroup(webChild)
}

if (PROFILE === 'company') {
  await check('S1 company-node 两节点 keyless（CEO→CFO duty、白名单/归属/标题）', async () => {
    const result = await runCompanyNodeScenario(ROOT)
    console.log(`    INFO base=${result.base} duty=${result.dutySessionId} title=${result.title}`)
  })
  await check('S2 company-hub 三节点 keyless（Hub claim/ack、docs 同步、If-Match 409）', async () => {
    const result = await runCompanyNodeScenario(ROOT, { hub: true })
    console.log(`    INFO base=${result.base} duty=${result.dutySessionId} title=${result.title}`)
  })
  await check('S3 company-owner-answer keyless（duty 待答→owner 作答→notice 回推）', async () => {
    const result = await runCompanyNodeScenario(ROOT, { hub: true, s3: true })
    console.log(`    INFO base=${result.base} duty=${result.dutySessionId} s3=${JSON.stringify(result.s3)}`)
  })
}

const summary = failures.length === 0
  ? `\npreset-smoke: ALL PASS（${String(ROLES.length)} 个角色 + ${String(SUPPORT_PRESETS.length)} 个非角色 preset 全部可挂载${PROFILE === 'company' ? ' + S1/S2/S3 keyless' : ''}）`
  : `\npreset-smoke: ${String(failures.length)} FAILURE(S)\n${failures.join('\n')}`
console.log(summary)
process.exit(failures.length === 0 ? 0 : 1)
