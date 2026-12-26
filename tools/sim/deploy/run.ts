#!/usr/bin/env node
// 状态：常驻（重型多容器高保真协作模拟主入口；默认隔离冷启栈，按需手动 pnpm deploy:sim，不进日常 CI/pre-push）
// 何时跑：改容器镜像/编排、跨节点协作/Hub 协议、升 vendor pin 或重大发版/上线前按需跑。
/**
 * Heavyweight, high-fidelity multi-container simulation suite (`pnpm deploy:sim`).
 * Defaults to an isolated ephemeral compose project (`company-s4-sim-<slug>`) on ports 3280..3286
 * so every run proves a true 0-volume cold start without polluting the daily `company-s4-*` stack.
 * Pass `--shared-stack` to reuse the persistent daily stack, or `--cleanup <manifest>` to tear down
 * an isolated simulation stack safely.
 */
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { repositoryRoot as ROOT } from '../../lib/core/repository-layout.ts'
import { buildDockerSubprocessEnv } from '../../lib/dev/docker-verify.ts'
import {
  computeLogsSinceTimestamp,
  extractLatestSeatWebUrl,
  type DockerSeatRole,
} from '../../lib/dev/docker-stack.ts'
import { hubTokenEnvKey, parseEnvFile } from '../../lib/dev/rotate-seats.ts'
import {
  CEO_TOOL_FOR_SEAT,
  CONSULT_ONLY_SEATS,
  MAX_SIM_IMAGE_BYTES,
  SHARED_SIM_COMPOSE_PROJECT,
  SHARED_SIM_CONTAINER_PREFIX,
  SHARED_SIM_NETWORK_NAME,
  assertDistinctSeatVolumes,
  assertSafeCleanupTarget,
  buildDeploySimTraceManifest,
  buildIsolatedComposeEnv,
  deriveIsolatedSimNamespace,
  formatDeploySimSummary,
  formatImageByteSize,
  parseDeploySimArgs,
  parseDeploySimTraceManifest,
  simContainerName,
  simPortsFromBase,
  validateSeatCollaborationConfig,
  type DeploySimContainerCoord,
  type DeploySimFaultDrillCoord,
  type DeploySimLiveLlmCoord,
  type DeploySimLiveLlmTargetCoord,
  type DeploySimOpsDrillCoord,
  type SeatMountPair,
  type SimSuiteResult,
} from '../../lib/dev/deploy-sim.ts'
import { encodeHubNoticePayload } from '../../../packages/company-pack/src/lib/company/collaboration-inbox.ts'
import { formatSimCatalogText, resolveDeploySimTargetExecution } from '../../lib/sim/registry.ts'
import { companyCookie, companyRpc } from '../../lib/probe/probe-web.ts'
import { readRecords, type SessionPageResult } from '../../lib/session/session-log.ts'

const BASE_COMPOSE_FILE = resolve(ROOT, 'tools/deploy/compose.yaml')
const ISOLATED_COMPOSE_FILE = resolve(ROOT, 'tools/sim/deploy/compose.isolated.yaml')

const USAGE = [
  '用法：pnpm deploy:sim [--target <id>] [--isolated|--shared-stack] [--port-base <port>] [--seats core|all|ceo,cfo,...] [--build] [--ops-drill] [--fault-drill] [--live-llm] [--target-seats <csv>] [--env <file>] [--nonce <id>] [--manifest <file>]',
  '      pnpm deploy:sim --cleanup <manifest-file> [--env <file>]',
  '      pnpm deploy:sim --list-targets',
  '',
  '选项：',
  '  --target <id>          运行载体（默认 local-docker；CI 内支持 github-actions；其余占位目标会显式 fail-fast，见 --list-targets）',
  '  --list-targets         打印全 tools/sim/ 模拟主题与运行载体支持矩阵（含占位原因与解封指针）后退出',
  '  --isolated             默认：使用独立 compose project（company-s4-sim-<slug>）与 0 卷冷启（端口 3280..3286），零污染日常栈',
  '  --shared-stack         复用持久化日常栈 company-s4-local（端口 3180..3186）',
  '  --port-base <port>     隔离模式起始端口（默认 3280，Hub=base，六席=base+1..+6）',
  '  --seats <spec>         席位集合（默认 core=ceo,cfo,cmo；all=六席；--ops-drill 默认 all 且要求全 6 席）',
  '  --build                模拟前先重建最新瘦身镜像',
  '  --ops-drill            仅隔离模式：追加重启持久性 + 真 backup/restore-local 往返 + cfo token 热轮换与 Cookie 吊销演练',
  '  --fault-drill          仅隔离模式：停用 consult-only 席位 → 离线写入 Hub notice/consult 排队 → 重启后核验自动投递与认领',
  '  --live-llm             追加真模型跨容器协作验证（使用 env 中 DEEPSEEK_API_KEY）',
  '  --target-seats <csv>   指定 --live-llm 委派目标席位（默认 cfo + 首个 consult-only 席位；禁止含 ceo）',
  '  --env <file>       env 文件路径（默认 runtime/deploy/s4-local.env）',
  '  --nonce <id>       P-E-V 一次性挑战串（4–64 位 [a-zA-Z0-9_-]；默认自动生成）',
  '  --manifest <file>  输出零结论纯坐标 Trace Manifest v2 JSON（供独立 Validator 与 pev-audit.ts 使用）',
  '  --cleanup <file>   按 manifest 安全拆除隔离模拟栈及其临时卷（拒绝拆除 shared/company-s4-local 栈）',
].join('\n')

const sleep = async (ms: number): Promise<void> => {
  await new Promise((resolveWait) => { setTimeout(resolveWait, ms) })
}

function runCmd(
  command: string,
  args: readonly string[],
  env: NodeJS.ProcessEnv,
  options?: { readonly inherit?: boolean; readonly timeoutMs?: number },
): { readonly status: number; readonly stdout: string; readonly stderr: string } {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    timeout: options?.timeoutMs ?? 120_000,
    maxBuffer: 32 * 1024 * 1024,
    stdio: options?.inherit === true ? 'inherit' : 'pipe',
  })
  if (result.error !== undefined) {
    throw new Error(`deploy_sim: failed to execute ${command}: ${result.error.message}`)
  }
  return {
    status: result.status ?? 1,
    stdout: typeof result.stdout === 'string' ? result.stdout : '',
    stderr: typeof result.stderr === 'string' ? result.stderr : '',
  }
}

function dockerExec(container: string, args: readonly string[], env: NodeJS.ProcessEnv): string {
  const res = runCmd('docker', ['exec', container, ...args], env)
  if (res.status !== 0) {
    throw new Error(`docker exec ${container} ${args.join(' ')} failed (${String(res.status)}): ${res.stderr.trim()}`)
  }
  return res.stdout
}

function readDutySessionPathFromInbox(
  container: string,
  consultId: string | undefined,
  env: NodeJS.ProcessEnv,
): string | undefined {
  if (consultId === undefined || consultId === '') return undefined
  const inboxRaw = runCmd('docker', ['exec', container, 'cat', '/data/workspace/.dsh-company/collaboration-inbox.json'], env)
  if (inboxRaw.status !== 0) return undefined
  try {
    const parsedInbox = JSON.parse(inboxRaw.stdout) as {
      readonly dutyAnswered?: ReadonlyArray<{ readonly consultId?: unknown; readonly dutySessionId?: unknown }>
    }
    const entry = parsedInbox.dutyAnswered?.find(row => row.consultId === consultId)
    if (typeof entry?.dutySessionId === 'string' && entry.dutySessionId !== '') {
      return `/data/home/sessions/--data-home-duty-workspace--/${entry.dutySessionId}/session.v4.jsonl.zstd`
    }
  } catch (parseError: unknown) {
    void parseError
  }
  return undefined
}

function snapshotDeliverableHashes(container: string, env: NodeJS.ProcessEnv): string {
  const script = [
    'const fs = require("node:fs");',
    'const path = require("node:path");',
    'const crypto = require("node:crypto");',
    'const roots = ["/data/workspace/.dsh-company/deliverables", "/data/home/duty-workspace/.dsh-company/deliverables"];',
    'const out = [];',
    'const walk = (dir) => {',
    '  if (!fs.existsSync(dir)) return;',
    '  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {',
    '    const p = path.join(dir, ent.name);',
    '    if (ent.isDirectory()) walk(p);',
    '    else if (ent.isFile()) out.push(p + ":" + crypto.createHash("sha256").update(fs.readFileSync(p)).digest("hex"));',
    '  }',
    '};',
    'for (const r of roots) walk(r);',
    'console.log(out.sort().join("\\n"));',
  ].join(' ')
  return dockerExec(container, ['node', '-e', script], env).trim()
}

function isolatedComposeArgs(project: string, envPath: string, tail: readonly string[]): readonly string[] {
  return ['compose', '-p', project, '--env-file', envPath, '-f', BASE_COMPOSE_FILE, '-f', ISOLATED_COMPOSE_FILE, ...tail]
}

async function waitForSeatWebUrl(containerName: string, env: NodeJS.ProcessEnv): Promise<string> {
  const deadline = Date.now() + 60_000
  while (Date.now() < deadline) {
    const inspect = runCmd('docker', ['inspect', '-f', '{{.State.Status}}\n{{.State.StartedAt}}', containerName], env)
    if (inspect.status === 0) {
      const [status, startedAt] = inspect.stdout.trim().split('\n')
      if (status === 'running') {
        const since = computeLogsSinceTimestamp(startedAt)
        const logArgs = since === undefined ? ['logs', containerName] : ['logs', '--since', since, containerName]
        const logs = runCmd('docker', logArgs, env)
        const url = extractLatestSeatWebUrl(logs.stdout)
        if (url !== undefined) return url
      }
    }
    await sleep(500)
  }
  throw new Error(`timed out waiting for dsh web URL from ${containerName}`)
}

async function hubJson(
  hubBase: string,
  path: string,
  token: string,
  init?: { readonly method?: string; readonly body?: unknown; readonly headers?: Record<string, string> },
): Promise<{ readonly status: number; readonly body: unknown }> {
  const res = await fetch(`${hubBase}${path}`, {
    method: init?.method ?? 'GET',
    headers: {
      ...(token === '' ? {} : { authorization: `Bearer ${token}` }),
      ...(init?.body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(init?.headers ?? {}),
    },
    ...(init?.body === undefined ? {} : { body: JSON.stringify(init.body) }),
    signal: AbortSignal.timeout(20_000),
  })
  const text = await res.text()
  let body: unknown = text
  try { body = JSON.parse(text) } catch { /* plain text */ }
  return { status: res.status, body }
}

async function pollUntil(
  label: string,
  timeoutMs: number,
  check: () => Promise<boolean> | boolean,
): Promise<void> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await check()) return
    await sleep(500)
  }
  throw new Error(`timed out waiting for ${label} (${String(timeoutMs)}ms)`)
}

async function runSuite(
  results: SimSuiteResult[],
  name: string,
  fn: () => Promise<string> | string,
): Promise<void> {
  const started = Date.now()
  try {
    const detail = await fn()
    const elapsedSec = (Date.now() - started) / 1000
    results.push({ name, passed: true, elapsedSec, detail })
    console.log(`PASS ${name} (${elapsedSec.toFixed(1)}s) — ${detail}`)
  } catch (error: unknown) {
    const elapsedSec = (Date.now() - started) / 1000
    const detail = error instanceof Error ? error.message : String(error)
    results.push({ name, passed: false, elapsedSec, detail })
    console.error(`FAIL ${name} (${elapsedSec.toFixed(1)}s) — ${detail}`)
    throw error
  }
}

function handleCleanup(manifestFile: string, envPath: string): void {
  const absManifest = resolve(ROOT, manifestFile)
  if (!existsSync(absManifest)) {
    throw new Error(`deploy_sim: --cleanup manifest not found: ${manifestFile}`)
  }
  const manifest = parseDeploySimTraceManifest(readFileSync(absManifest, 'utf8'))
  const ns = assertSafeCleanupTarget(manifest)
  if (!existsSync(envPath)) {
    throw new Error(`deploy_sim: missing env file ${envPath}; required for compose --env-file interpolation`)
  }
  const dockerEnv: NodeJS.ProcessEnv = {
    ...buildDockerSubprocessEnv(process.env),
    ...buildIsolatedComposeEnv({ project: ns.project, prefix: ns.prefix, portBase: manifest.ports.hub }),
  }
  console.log(`deploy_sim: tearing down isolated stack ${ns.project} (containers + temporary volumes + network)`)
  const downRes = runCmd(
    'docker',
    isolatedComposeArgs(ns.project, envPath, ['down', '-v', '--remove-orphans']),
    dockerEnv,
    { inherit: true, timeoutMs: 120_000 },
  )
  if (downRes.status !== 0) {
    throw new Error(`deploy_sim: isolated cleanup failed with exit ${String(downRes.status)}`)
  }
  console.log(`deploy_sim: cleaned isolated stack ${ns.project}`)
}

async function main(): Promise<void> {
  const options = parseDeploySimArgs(process.argv.slice(2))
  if (options.help) {
    console.log(USAGE)
    return
  }
  if (options.listTargets) {
    console.log(formatSimCatalogText())
    return
  }

  const envPath = resolve(ROOT, options.envFile)
  if (options.cleanupManifest !== undefined) {
    handleCleanup(options.cleanupManifest, envPath)
    return
  }

  const targetExec = resolveDeploySimTargetExecution(options.target, process.env)
  if (!targetExec.runnable) {
    throw new Error(`deploy_sim: ${targetExec.reason}`)
  }

  if (!existsSync(envPath)) {
    throw new Error(
      `deploy_sim: missing env file ${options.envFile}; run \`pnpm exec tsx tools/deploy/prepare-env.ts\` first`,
    )
  }
  const envMap = parseEnvFile(readFileSync(envPath, 'utf8'))
  const companyId = envMap.get('DSH_HUB_COMPANY_ID') ?? ''
  const seatHubTokens = new Map<DockerSeatRole, string>()
  for (const role of options.seats) {
    const key = hubTokenEnvKey(role)
    const tok = envMap.get(key) ?? ''
    if (tok === '') throw new Error(`deploy_sim: ${options.envFile} missing ${key}`)
    seatHubTokens.set(role, tok)
  }
  const ceoHubToken = seatHubTokens.get('ceo') ?? ''
  let cfoHubToken = seatHubTokens.get('cfo') ?? ''
  const apiKey = envMap.get('DEEPSEEK_API_KEY') ?? process.env.DEEPSEEK_API_KEY ?? ''
  if (companyId === '' || ceoHubToken === '' || cfoHubToken === '') {
    throw new Error(`deploy_sim: ${options.envFile} missing DSH_HUB_COMPANY_ID or CEO/CFO Hub tokens`)
  }
  if (options.liveLlm && apiKey.trim() === '') {
    throw new Error('deploy_sim: --live-llm requires non-empty DEEPSEEK_API_KEY in env file or process env')
  }

  const startedAt = new Date().toISOString()
  const nonce = options.nonce ?? randomBytes(4).toString('hex')
  const namespace = options.mode === 'isolated'
    ? deriveIsolatedSimNamespace(nonce)
    : {
      project: SHARED_SIM_COMPOSE_PROJECT,
      prefix: SHARED_SIM_CONTAINER_PREFIX,
      network: SHARED_SIM_NETWORK_NAME,
    }
  const portConfig = options.mode === 'isolated'
    ? simPortsFromBase(options.portBase)
    : simPortsFromBase(Number(envMap.get('DSH_HUB_HOST_PORT') ?? String(options.portBase)))
  const hubContainer = simContainerName(namespace.prefix, 'hub')
  const ceoContainer = simContainerName(namespace.prefix, 'ceo')
  const cfoContainer = simContainerName(namespace.prefix, 'cfo')
  const dockerEnv: NodeJS.ProcessEnv = {
    ...buildDockerSubprocessEnv(process.env),
    ...(options.mode === 'isolated'
      ? buildIsolatedComposeEnv({ project: namespace.project, prefix: namespace.prefix, portBase: options.portBase })
      : {}),
  }
  const hubBase = `http://127.0.0.1:${String(portConfig.hub)}`
  const canaryRel = `.dsh-company/kb/cfo/journal/sim-canary-${nonce}.md`
  const canarySecret = `CFO-PRIVATE-CANARY-${randomBytes(8).toString('hex')}`
  const simSlug = `sim-${nonce}`
  const ceoDraftRel = `.dsh-company/deliverables/${simSlug}/drafts/ceo.md`
  const cfoDraftRel = `.dsh-company/deliverables/${simSlug}/drafts/cfo.md`
  const drillDir = options.opsDrill ? resolve(ROOT, 'runtime/tmp', `sim-ops-${nonce}`) : undefined
  const drillBackupDirRel = `runtime/tmp/sim-ops-backup-${nonce}`
  const drillBackupDir = options.opsDrill ? resolve(ROOT, drillBackupDirRel) : undefined
  let activeEnvPath = envPath
  let opsDrillCoord: DeploySimOpsDrillCoord | undefined
  let faultDrillCoord: DeploySimFaultDrillCoord | undefined
  let liveLlmCoord: DeploySimLiveLlmCoord | undefined
  const results: SimSuiteResult[] = []
  const seatUrls = new Map<DockerSeatRole, string>()

  try {
    if (drillDir !== undefined) {
      mkdirSync(drillDir, { recursive: true, mode: 0o700 })
      chmodSync(drillDir, 0o700)
      const drillEnvPath = join(drillDir, 's4-drill.env')
      copyFileSync(envPath, drillEnvPath)
      chmodSync(drillEnvPath, 0o600)
      activeEnvPath = drillEnvPath
    }

    if (options.build) {
      console.log('deploy_sim: building lean runtime image dsh-company-s4:local (single build)...')
      const buildRes = runCmd(
        'docker',
        ['build', '-f', 'tools/deploy/Dockerfile', '-t', 'dsh-company-s4:local', '.'],
        dockerEnv,
        { inherit: true, timeoutMs: 600_000 },
      )
      if (buildRes.status !== 0) {
        throw new Error(`deploy_sim: docker build failed with exit ${String(buildRes.status)}`)
      }
    }

    if (options.mode === 'isolated') {
      console.log(`deploy_sim: preparing clean 0-volume isolated stack ${namespace.project} (ports ${String(portConfig.hub)}..${String(portConfig.hub + 6)})`)
      const preClean = runCmd(
        'docker',
        isolatedComposeArgs(namespace.project, activeEnvPath, ['down', '-v', '--remove-orphans']),
        dockerEnv,
        { timeoutMs: 120_000 },
      )
      if (preClean.status !== 0) {
        throw new Error(`deploy_sim: pre-clean failed for ${namespace.project} (${String(preClean.status)}): ${preClean.stderr.trim()}`)
      }
      const upRes = runCmd(
        'docker',
        isolatedComposeArgs(namespace.project, activeEnvPath, ['up', '-d', 'hub', ...options.seats]),
        dockerEnv,
        { inherit: true, timeoutMs: 120_000 },
      )
      if (upRes.status !== 0) {
        throw new Error(`deploy_sim: isolated compose up failed with exit ${String(upRes.status)}`)
      }
    } else {
      const stackArgs = [
        '--import', 'tsx/esm',
        resolve(ROOT, 'tools/deploy/stack.ts'),
        'up',
        '--seats', options.seats.join(','),
        '--env', envPath,
      ]
      console.log(`deploy_sim: starting shared stack ${namespace.project} hub + [${options.seats.join(', ')}]`)
      const upRes = runCmd(process.execPath, stackArgs, dockerEnv, { inherit: true, timeoutMs: 120_000 })
      if (upRes.status !== 0) {
        throw new Error(`deploy_sim: stack up failed with exit ${String(upRes.status)}`)
      }
    }

    await runSuite(results, '1. Lean Runtime & Web UI Auth', async () => {
      const sizeRes = runCmd('docker', ['image', 'inspect', '--format', '{{.Size}}', 'dsh-company-s4:local'], dockerEnv)
      const sizeBytes = Number(sizeRes.stdout.trim())
      if (sizeRes.status !== 0 || !Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > MAX_SIM_IMAGE_BYTES) {
        throw new Error(
          `invalid or oversized runtime image: exit=${String(sizeRes.status)} size=${sizeRes.stdout.trim()} `
          + `(max=${String(MAX_SIM_IMAGE_BYTES)}B)`,
        )
      }
      const sizeOut = `${formatImageByteSize(sizeBytes)} (${String(sizeBytes)}B)`
      const binCheck = dockerExec(ceoContainer, ['sh', '-c', 'which bwrap && ! command -v gcc && ! command -v musl-gcc'], dockerEnv).trim()
      if (!binCheck.includes('bwrap')) throw new Error(`missing bwrap in runtime: ${binCheck}`)

      await pollUntil('hub /health', 30_000, async () => {
        try { return (await fetch(`${hubBase}/health`, { signal: AbortSignal.timeout(3_000) })).status === 200 } catch { return false }
      })

      for (const role of options.seats) {
        const url = await waitForSeatWebUrl(simContainerName(namespace.prefix, role), dockerEnv)
        seatUrls.set(role, url)
        const origin = new URL(url).origin
        const unauth = await fetch(`${origin}/`, { signal: AbortSignal.timeout(10_000) })
        if (unauth.status !== 401) throw new Error(`${role}: expected 401 on /, got ${String(unauth.status)}`)
        const auth = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(10_000) })
        const cookie = auth.headers.getSetCookie().map(c => c.split(';')[0] ?? '').filter(Boolean).join('; ')
        if (auth.status !== 303 || cookie === '') throw new Error(`${role}: token exchange failed (${String(auth.status)})`)
        const page = await fetch(`${origin}/`, { headers: { Cookie: cookie }, signal: AbortSignal.timeout(10_000) })
        const html = await page.text()
        if (page.status !== 200 || !html.includes('<title>DSH 梦之队</title>')) {
          throw new Error(`${role}: unexpected authenticated HTML (${String(page.status)})`)
        }
      }

      const statNames = [hubContainer, ...options.seats.map(role => simContainerName(namespace.prefix, role))]
      const stats = runCmd('docker', ['stats', '--no-stream', '--format', '{{.Name}}={{.MemUsage}}', ...statNames], dockerEnv)
      const memPreview = stats.stdout.trim().split('\n').map(line => line.split(' / ')[0]).join(', ')
      return `mode=${options.mode}, image=${sizeOut}, seats=${String(options.seats.length)} all 401->303->200, compilers=0, mem=[${memPreview}]`
    })

    await runSuite(results, '2. Per-Seat Isolation & Privacy Canary', () => {
      const mounts: SeatMountPair[] = options.seats.map((role) => {
        const container = simContainerName(namespace.prefix, role)
        const inspectRes = runCmd('docker', ['inspect', '-f', '{{json .Mounts}}', container], dockerEnv)
        if (inspectRes.status !== 0) {
          throw new Error(`deploy_sim: docker inspect ${container} failed (${String(inspectRes.status)}): ${inspectRes.stderr.trim()}`)
        }
        const parsed = JSON.parse(inspectRes.stdout) as ReadonlyArray<{
          readonly Destination?: string
          readonly Name?: string
          readonly Source?: string
        }>
        const home = parsed.find(entry => entry.Destination === '/data/home')
        const ws = parsed.find(entry => entry.Destination === '/data/workspace')
        return {
          role,
          homeSource: home?.Name ?? home?.Source ?? '',
          workspaceSource: ws?.Name ?? ws?.Source ?? '',
        }
      })
      assertDistinctSeatVolumes(mounts)

      for (const role of options.seats) {
        const rawCollab = dockerExec(simContainerName(namespace.prefix, role), ['cat', '/data/workspace/.dsh-company/collaboration.json'], dockerEnv)
        validateSeatCollaborationConfig(role, rawCollab, companyId)
      }

      dockerExec(
        cfoContainer,
        [
          'node', '-e',
          'const fs=require("node:fs"); const p=require("node:path"); fs.mkdirSync(p.dirname(process.argv[1]),{recursive:true}); fs.writeFileSync(process.argv[1], process.argv[2]);',
          `/data/workspace/${canaryRel}`,
          `# CFO Private Journal\nsecret: ${canarySecret}\n`,
        ],
        dockerEnv,
      )

      const ceoSeesCanary = dockerExec(
        ceoContainer,
        ['sh', '-c', `test -e "/data/workspace/${canaryRel}" || grep -rq "${canarySecret}" /data/workspace /data/home 2>/dev/null && echo LEAKED || echo ISOLATED`],
        dockerEnv,
      ).trim()
      if (ceoSeesCanary !== 'ISOLATED') throw new Error(`CEO container saw CFO private canary: ${ceoSeesCanary}`)

      const dutySeesCanary = dockerExec(
        cfoContainer,
        ['sh', '-c', `grep -rq "${canarySecret}" /data/home/duty-workspace 2>/dev/null && echo LEAKED || echo ISOLATED`],
        dockerEnv,
      ).trim()
      if (dutySeesCanary !== 'ISOLATED') throw new Error(`CFO duty-workspace saw CFO private canary: ${dutySeesCanary}`)

      return `${String(mounts.length * 2)} distinct volumes, self/remote verified, private canary isolated from CEO & CFO duty-workspace`
    })

    await runSuite(results, '3. Cross-Container Hub Sync & Auth', async () => {
      const unauth = await hubJson(hubBase, '/seats', 'invalid-token')
      if (unauth.status !== 401) throw new Error(`expected 401 for bad Hub token, got ${String(unauth.status)}`)

      const seatsRes = await hubJson(hubBase, '/seats', ceoHubToken)
      if (seatsRes.status !== 200) throw new Error(`GET /seats failed (${String(seatsRes.status)})`)

      const ceoContent = `# CEO Draft (${simSlug})\nRequested CFO cost review.\n`
      const cfoContent = `# CFO Draft (${simSlug})\nGross margin check passed (non-final).\n`

      const forbiddenPut = await hubJson(hubBase, `/docs/${encodeURIComponent(ceoDraftRel)}`, cfoHubToken, {
        method: 'PUT',
        headers: { 'if-match': '0' },
        body: { text: 'unauthorized overwrite' },
      })
      if (forbiddenPut.status !== 403) {
        throw new Error(`expected 403 when CFO writes CEO draft, got ${String(forbiddenPut.status)}`)
      }

      const ceoPut = await hubJson(hubBase, `/docs/${encodeURIComponent(ceoDraftRel)}`, ceoHubToken, {
        method: 'PUT',
        headers: { 'if-match': '0' },
        body: { text: ceoContent },
      })
      if (ceoPut.status !== 200) throw new Error(`CEO PUT doc failed (${String(ceoPut.status)})`)

      const casConflict = await hubJson(hubBase, `/docs/${encodeURIComponent(ceoDraftRel)}`, ceoHubToken, {
        method: 'PUT',
        headers: { 'if-match': '0' },
        body: { text: 'stale write' },
      })
      if (casConflict.status !== 409) throw new Error(`expected 409 CAS conflict, got ${String(casConflict.status)}`)

      const cfoPut = await hubJson(hubBase, `/docs/${encodeURIComponent(cfoDraftRel)}`, cfoHubToken, {
        method: 'PUT',
        headers: { 'if-match': '0' },
        body: { text: cfoContent },
      })
      if (cfoPut.status !== 200) throw new Error(`CFO PUT doc failed (${String(cfoPut.status)})`)

      await pollUntil('CFO container receives synced CEO draft', 25_000, () => {
        const res = runCmd('docker', ['exec', cfoContainer, 'cat', `/data/workspace/${ceoDraftRel}`], dockerEnv)
        return res.status === 0 && res.stdout === ceoContent
      })
      await pollUntil('CEO container receives synced CFO draft', 25_000, () => {
        const res = runCmd('docker', ['exec', ceoContainer, 'cat', `/data/workspace/${cfoDraftRel}`], dockerEnv)
        return res.status === 0 && res.stdout === cfoContent
      })

      const crossInbox = await hubJson(hubBase, '/messages?to=ceo&wait=0', cfoHubToken)
      if (crossInbox.status !== 403) {
        throw new Error(`expected 403 when CFO reads CEO inbox, got ${String(crossInbox.status)}`)
      }
      const spoofedFrom = await hubJson(hubBase, '/messages', cfoHubToken, {
        method: 'POST',
        body: { from: 'ceo', to: 'cfo', threadKey: `spoof-${nonce}`, prompt: 'spoofed sender check' },
      })
      if (spoofedFrom.status !== 403) {
        throw new Error(`expected 403 for spoofed from seat, got ${String(spoofedFrom.status)}`)
      }
      const consultSeat = CONSULT_ONLY_SEATS.find(role => options.seats.includes(role))
      if (consultSeat !== undefined) {
        const consultToken = seatHubTokens.get(consultSeat) ?? ''
        const consultPut = await hubJson(hubBase, `/docs/${encodeURIComponent(ceoDraftRel)}`, consultToken, {
          method: 'PUT',
          headers: { 'if-match': '1' },
          body: { text: 'consult-only unauthorized overwrite' },
        })
        if (consultPut.status !== 403) {
          throw new Error(`expected 403 when ${consultSeat} writes CEO draft, got ${String(consultPut.status)}`)
        }
        const consultCrossInbox = await hubJson(hubBase, '/messages?to=cfo&wait=0', consultToken)
        if (consultCrossInbox.status !== 403) {
          throw new Error(`expected 403 when ${consultSeat} reads CFO inbox, got ${String(consultCrossInbox.status)}`)
        }
      }

      const noticeTag = `sim-notice-${nonce}`
      const noticeRes = await hubJson(hubBase, '/notices', ceoHubToken, {
        method: 'POST',
        body: {
          to: 'cfo',
          threadKey: `sim-thread-${nonce}`,
          body: encodeHubNoticePayload({
            kind: 'suggestion',
            suggestionId: noticeTag,
            expectation: 'cross-container notice check',
            body: 'Cross-container notice check.',
            chairmanPinned: false,
          }),
        },
      })
      if (noticeRes.status !== 200) {
        throw new Error(`POST /notices failed (${String(noticeRes.status)}): ${JSON.stringify(noticeRes.body)}`)
      }
      await pollUntil('CFO inbox receives cross-container notice', 25_000, () => {
        const res = runCmd('docker', ['exec', cfoContainer, 'cat', '/data/workspace/.dsh-company/collaboration-inbox.json'], dockerEnv)
        return res.status === 0 && res.stdout.includes(noticeTag)
      })

      return '401/403/409 enforced, CEO<->CFO doc sync landed on both containers, notice inbox delivered'
    })

    await runSuite(results, '4. In-Container Sandbox & Ops CLI', () => {
      const sandboxOut = dockerExec(
        ceoContainer,
        ['node', 'tools/deploy/verify-sandbox.ts'],
        dockerEnv,
      ).trim()
      if (!sandboxOut.includes('PASS confined bash')) {
        throw new Error(`verify-sandbox unexpected output: ${sandboxOut}`)
      }
      const rotateOut = dockerExec(
        ceoContainer,
        ['node', 'tools/deploy/rotate-seat-tokens.ts', '--revoke-browser-only', '--node-home', '/data/home'],
        dockerEnv,
      ).trim()
      if (!rotateOut.includes('dry-run')) {
        throw new Error(`rotate-seat-tokens dry-run unexpected output: ${rotateOut}`)
      }
      return `${sandboxOut}; rotate-seat-tokens dry-run OK`
    })

    if (options.opsDrill && drillBackupDir !== undefined) {
      await runSuite(results, '4b. Ops Resilience Drill', async () => {
        // Phase A: restart persistence (hub, ceo, cfo).
        const preDocRes = await hubJson(hubBase, `/docs/${encodeURIComponent(ceoDraftRel)}`, ceoHubToken)
        if (preDocRes.status !== 200) {
          throw new Error(`pre-restart GET ceo draft failed (${String(preDocRes.status)})`)
        }
        const preDoc = (preDocRes.body as { readonly doc?: { readonly text?: unknown; readonly version?: unknown } }).doc
        const preBody = typeof preDoc?.text === 'string' ? preDoc.text : ''
        const preVersion = typeof preDoc?.version === 'number' ? preDoc.version : -1
        if (preBody === '' || preVersion < 1) {
          throw new Error(`unexpected pre-restart doc state: version=${String(preVersion)}`)
        }
        const restartRes = runCmd(
          'docker',
          isolatedComposeArgs(namespace.project, activeEnvPath, ['restart', 'hub', 'ceo', 'cfo']),
          dockerEnv,
          { timeoutMs: 120_000 },
        )
        if (restartRes.status !== 0) {
          throw new Error(`compose restart failed (${String(restartRes.status)}): ${restartRes.stderr.trim()}`)
        }
        await pollUntil('hub /health after restart', 30_000, async () => {
          try { return (await fetch(`${hubBase}/health`, { signal: AbortSignal.timeout(3_000) })).status === 200 } catch { return false }
        })
        seatUrls.set('ceo', await waitForSeatWebUrl(ceoContainer, dockerEnv))
        seatUrls.set('cfo', await waitForSeatWebUrl(cfoContainer, dockerEnv))
        const postRestartDocRes = await hubJson(hubBase, `/docs/${encodeURIComponent(ceoDraftRel)}`, ceoHubToken)
        const postRestartDoc = (postRestartDocRes.body as { readonly doc?: { readonly text?: unknown; readonly version?: unknown } }).doc
        if (postRestartDocRes.status !== 200 || postRestartDoc?.text !== preBody || postRestartDoc.version !== preVersion) {
          throw new Error(`Hub doc did not persist across restart (status=${String(postRestartDocRes.status)})`)
        }
        for (const cName of [ceoContainer, cfoContainer]) {
          const catRes = runCmd('docker', ['exec', cName, 'cat', `/data/workspace/${ceoDraftRel}`], dockerEnv)
          if (catRes.status !== 0 || catRes.stdout !== preBody) {
            throw new Error(`${cName} lost ${ceoDraftRel} across restart`)
          }
        }

        // Phase B: real backup-local.sh -> destructive tamper -> real restore-local.sh --yes.
        const opsScriptEnv: NodeJS.ProcessEnv = {
          ...dockerEnv,
          S4_ENV_FILE: activeEnvPath,
          S4_BACKUP_DIR: drillBackupDir,
          S4_COMPOSE_FILES: ISOLATED_COMPOSE_FILE,
          S4_COMPOSE_PROJECT: namespace.project,
          S4_VOLUME_PREFIX: namespace.prefix,
        }
        const bkRes = runCmd('bash', [resolve(ROOT, 'tools/deploy/backup-local.sh')], opsScriptEnv, { timeoutMs: 180_000 })
        if (bkRes.status !== 0) {
          throw new Error(`backup-local.sh failed (${String(bkRes.status)}): ${bkRes.stderr.trim()}`)
        }
        const archives = readdirSync(drillBackupDir).filter(name => name.endsWith('.tgz'))
        if (archives.length !== 1 || archives[0] === undefined) {
          throw new Error(`expected 1 backup archive, found ${String(archives.length)}`)
        }
        const archivePath = join(drillBackupDir, archives[0])
        const archiveStat = statSync(archivePath)
        if (archiveStat.size === 0 || (archiveStat.mode & 0o777) !== 0o600) {
          throw new Error(`bad backup archive metadata: size=${String(archiveStat.size)} mode=${(archiveStat.mode & 0o777).toString(8)}`)
        }
        await pollUntil('hub /health after backup restart', 30_000, async () => {
          try { return (await fetch(`${hubBase}/health`, { signal: AbortSignal.timeout(3_000) })).status === 200 } catch { return false }
        })

        const tamperPath = `/data/workspace/.dsh-company/sim-ops-tamper-${nonce}.txt`
        dockerExec(
          ceoContainer,
          ['node', '-e', 'require("node:fs").writeFileSync(process.argv[1], "tamper")', tamperPath],
          dockerEnv,
        )
        const tamperPut = await hubJson(hubBase, `/docs/${encodeURIComponent(ceoDraftRel)}`, ceoHubToken, {
          method: 'PUT',
          headers: { 'if-match': String(preVersion) },
          body: { text: `# TAMPERED ${nonce}\n` },
        })
        if (tamperPut.status !== 200) {
          throw new Error(`failed to tamper Hub doc before restore (${String(tamperPut.status)})`)
        }
        const rsRes = runCmd('bash', [resolve(ROOT, 'tools/deploy/restore-local.sh'), archivePath, '--yes'], opsScriptEnv, { timeoutMs: 180_000 })
        if (rsRes.status !== 0) {
          throw new Error(`restore-local.sh failed (${String(rsRes.status)}): ${rsRes.stderr.trim()}`)
        }
        await pollUntil('hub /health after restore', 30_000, async () => {
          try { return (await fetch(`${hubBase}/health`, { signal: AbortSignal.timeout(3_000) })).status === 200 } catch { return false }
        })
        for (const role of options.seats) {
          seatUrls.set(role, await waitForSeatWebUrl(simContainerName(namespace.prefix, role), dockerEnv))
        }
        const tamperGone = runCmd('docker', ['exec', ceoContainer, 'test', '!', '-e', tamperPath], dockerEnv)
        if (tamperGone.status !== 0) {
          throw new Error(`tamper file survived restore-local.sh: ${tamperPath}`)
        }
        const restoredDocRes = await hubJson(hubBase, `/docs/${encodeURIComponent(ceoDraftRel)}`, ceoHubToken)
        const restoredDoc = (restoredDocRes.body as { readonly doc?: { readonly text?: unknown; readonly version?: unknown } }).doc
        if (restoredDocRes.status !== 200 || restoredDoc?.text !== preBody || restoredDoc.version !== preVersion) {
          throw new Error(`Hub SQLite did not restore byte-for-byte (status=${String(restoredDocRes.status)})`)
        }
        const restoredDisk = runCmd('docker', ['exec', ceoContainer, 'cat', `/data/workspace/${ceoDraftRel}`], dockerEnv)
        if (restoredDisk.status !== 0 || restoredDisk.stdout !== preBody) {
          throw new Error('CEO volume draft did not restore byte-for-byte')
        }
        rmSync(drillBackupDir, { recursive: true, force: true })

        // Phase C: live token rotation + browser-session cookie revocation on cfo (isolated env copy only).
        const preCfoUrl = seatUrls.get('cfo')
        if (preCfoUrl === undefined) throw new Error('CFO URL missing before rotation')
        const parsedPreCfo = new URL(preCfoUrl)
        const oldCfoCookie = await companyCookie({
          fetch,
          base: parsedPreCfo.origin,
          token: parsedPreCfo.searchParams.get('token') ?? '',
          onEmptyCookie: 'throw',
        })
        const preCookieOk = await fetch(`${parsedPreCfo.origin}/`, {
          headers: { Cookie: oldCfoCookie },
          signal: AbortSignal.timeout(10_000),
        })
        if (preCookieOk.status !== 200) {
          throw new Error(`CFO cookie sanity check failed before rotation (${String(preCookieOk.status)})`)
        }

        const oldCfoHubToken = cfoHubToken
        const rotateRes = runCmd(
          process.execPath,
          [
            resolve(ROOT, 'tools/deploy/rotate-seat-tokens.ts'),
            '--env', activeEnvPath,
            '--hub-url', hubBase,
            '--roles', 'cfo',
            '--revoke-browser',
            '--apply',
          ],
          dockerEnv,
          { timeoutMs: 60_000 },
        )
        if (rotateRes.status !== 0) {
          throw new Error(`rotate-seat-tokens failed (${String(rotateRes.status)}): ${rotateRes.stderr.trim()}`)
        }
        const rotatedEnv = parseEnvFile(readFileSync(activeEnvPath, 'utf8'))
        const newCfoHubToken = rotatedEnv.get('DSH_HUB_TOKEN_CFO') ?? ''
        if (newCfoHubToken === '' || newCfoHubToken === oldCfoHubToken) {
          throw new Error('rotate-seat-tokens did not write a new DSH_HUB_TOKEN_CFO to isolated drill env')
        }
        cfoHubToken = newCfoHubToken
        seatHubTokens.set('cfo', newCfoHubToken)
        if (rotateRes.stdout.includes(oldCfoHubToken) || rotateRes.stdout.includes(newCfoHubToken)) {
          throw new Error('CRITICAL: rotate-seat-tokens stdout leaked a raw token!')
        }
        const epochMatch = /seatEpoch=(\d+)/u.exec(rotateRes.stdout)
        const seatEpoch = epochMatch?.[1] === undefined ? 0 : Number(epochMatch[1])
        if (seatEpoch < 2) {
          throw new Error(`expected seatEpoch >= 2 after rotation, got stdout: ${rotateRes.stdout.trim()}`)
        }

        const oldBearerRes = await hubJson(hubBase, '/seats', oldCfoHubToken)
        if (oldBearerRes.status !== 401) {
          throw new Error(`expected old CFO Hub token to return 401, got ${String(oldBearerRes.status)}`)
        }
        const newBearerRes = await hubJson(hubBase, '/seats', newCfoHubToken)
        if (newBearerRes.status !== 200) {
          throw new Error(`expected new CFO Hub token to return 200, got ${String(newBearerRes.status)}`)
        }

        const revokeOut = dockerExec(
          cfoContainer,
          ['node', 'tools/deploy/rotate-seat-tokens.ts', '--revoke-browser-only', '--node-home', '/data/home', '--apply'],
          dockerEnv,
        )
        if (!revokeOut.includes('revoked')) {
          throw new Error(`expected container browser-session revocation to report revoked, got: ${revokeOut.trim()}`)
        }

        const recreateRes = runCmd(
          'docker',
          isolatedComposeArgs(namespace.project, activeEnvPath, ['up', '-d', '--force-recreate', 'cfo']),
          dockerEnv,
          { timeoutMs: 120_000 },
        )
        if (recreateRes.status !== 0) {
          throw new Error(`force-recreate cfo failed (${String(recreateRes.status)}): ${recreateRes.stderr.trim()}`)
        }
        const newCfoUrl = await waitForSeatWebUrl(cfoContainer, dockerEnv)
        seatUrls.set('cfo', newCfoUrl)
        const parsedNewCfo = new URL(newCfoUrl)
        const oldCookieAfter = await fetch(`${parsedNewCfo.origin}/`, {
          headers: { Cookie: oldCfoCookie },
          signal: AbortSignal.timeout(10_000),
        })
        if (oldCookieAfter.status !== 401) {
          throw new Error(`expected revoked CFO browser cookie to return 401, got ${String(oldCookieAfter.status)}`)
        }
        const freshCookie = await companyCookie({
          fetch,
          base: parsedNewCfo.origin,
          token: parsedNewCfo.searchParams.get('token') ?? '',
          onEmptyCookie: 'throw',
        })
        const freshPage = await fetch(`${parsedNewCfo.origin}/`, {
          headers: { Cookie: freshCookie },
          signal: AbortSignal.timeout(10_000),
        })
        if (freshPage.status !== 200) {
          throw new Error(`fresh CFO auth after rotation failed (${String(freshPage.status)})`)
        }

        const curCfoDocRes = await hubJson(hubBase, `/docs/${encodeURIComponent(cfoDraftRel)}`, newCfoHubToken)
        const curCfoVer = ((curCfoDocRes.body as { readonly doc?: { readonly version?: unknown } }).doc?.version)
        if (curCfoDocRes.status !== 200 || typeof curCfoVer !== 'number') {
          throw new Error(`failed to read CFO draft after rotation (${String(curCfoDocRes.status)})`)
        }
        const postRotContent = `# CFO Post-Rotation Draft (${simSlug})\n`
        const postRotPut = await hubJson(hubBase, `/docs/${encodeURIComponent(cfoDraftRel)}`, newCfoHubToken, {
          method: 'PUT',
          headers: { 'if-match': String(curCfoVer) },
          body: { text: postRotContent },
        })
        if (postRotPut.status !== 200) {
          throw new Error(`CFO post-rotation PUT failed (${String(postRotPut.status)})`)
        }
        await pollUntil('CEO receives CFO post-rotation draft sync', 25_000, () => {
          const cat = runCmd('docker', ['exec', ceoContainer, 'cat', `/data/workspace/${cfoDraftRel}`], dockerEnv)
          return cat.status === 0 && cat.stdout === postRotContent
        })

        cfoHubToken = newCfoHubToken
        seatHubTokens.set('cfo', newCfoHubToken)
        opsDrillCoord = {
          anchorDocPath: ceoDraftRel,
          tamperPath,
          rotatedRole: 'cfo',
          expectedMinSeatEpoch: seatEpoch,
          backupDirRemoved: drillBackupDirRel,
        }
        return `restart persisted; backup->tamper->restore byte-exact (${String(archiveStat.size)}B); cfo seatEpoch=${String(seatEpoch)} (old bearer=401, old cookie=401, post-rotation sync OK)`
      })
    }

    if (options.faultDrill) {
      await runSuite(results, '4c. Fault & Queue Recovery', async () => {
        const faultRole = CONSULT_ONLY_SEATS.find(role => options.seats.includes(role))
        if (faultRole === undefined) {
          throw new Error('fault-drill requires at least one consult-only seat in --seats')
        }
        const faultContainer = simContainerName(namespace.prefix, faultRole)
        const offlineNoticeTag = `sim-offline-notice-${nonce}`
        const offlineThreadKey = `sim-offline-thread-${nonce}`
        const preFaultDeliverables = options.liveLlm ? snapshotDeliverableHashes(faultContainer, dockerEnv) : ''

        const stopRes = runCmd(
          'docker',
          isolatedComposeArgs(namespace.project, activeEnvPath, ['stop', faultRole]),
          dockerEnv,
          { timeoutMs: 60_000 },
        )
        if (stopRes.status !== 0) {
          throw new Error(`failed to stop ${faultRole} (${String(stopRes.status)}): ${stopRes.stderr.trim()}`)
        }
        const runningState = runCmd('docker', ['inspect', '-f', '{{.State.Running}}', faultContainer], dockerEnv)
        if (runningState.status !== 0 || runningState.stdout.trim() !== 'false') {
          throw new Error(`expected ${faultContainer} stopped, got ${runningState.stdout.trim()}`)
        }

        const offNoticeRes = await hubJson(hubBase, '/notices', ceoHubToken, {
          method: 'POST',
          body: {
            to: faultRole,
            threadKey: offlineThreadKey,
            body: encodeHubNoticePayload({
              kind: 'suggestion',
              suggestionId: offlineNoticeTag,
              expectation: 'offline queue recovery notice check',
              body: 'Offline queue recovery notice check.',
              chairmanPinned: false,
            }),
          },
        })
        if (offNoticeRes.status !== 200) {
          throw new Error(`offline POST /notices failed (${String(offNoticeRes.status)}): ${JSON.stringify(offNoticeRes.body)}`)
        }

        interface HubConsultMsg {
          readonly id: string
          readonly state: string
          readonly result?: { readonly ok?: boolean; readonly text?: string }
        }
        let offlineConsultId: string | undefined
        if (options.liveLlm) {
          const promptText = [
            `[ref:${nonce}] （断连排队恢复测试）请简短用两句话说明你所在席位（${faultRole}）的核心职责，`,
            '并明确注明这是非终局参考。',
          ].join('')
          const offConsultRes = await hubJson(hubBase, '/messages', ceoHubToken, {
            method: 'POST',
            body: { to: faultRole, threadKey: offlineThreadKey, prompt: promptText },
          })
          if (offConsultRes.status !== 200) {
            throw new Error(`offline POST /messages failed (${String(offConsultRes.status)}): ${JSON.stringify(offConsultRes.body)}`)
          }
          const created = (offConsultRes.body as { readonly message?: HubConsultMsg }).message
          if (created?.id === undefined || created.id === '') {
            throw new Error(`offline POST /messages missing message.id: ${JSON.stringify(offConsultRes.body)}`)
          }
          offlineConsultId = created.id
          const pendingCheck = await hubJson(hubBase, `/messages/${encodeURIComponent(offlineConsultId)}?wait=0`, ceoHubToken)
          const pendingState = (pendingCheck.body as { readonly message?: HubConsultMsg }).message?.state
          if (pendingCheck.status !== 200 || pendingState !== 'pending') {
            throw new Error(`expected queued consult ${offlineConsultId} to remain pending while offline, got ${String(pendingState)}`)
          }
        }

        const startRes = runCmd(
          'docker',
          isolatedComposeArgs(namespace.project, activeEnvPath, ['start', faultRole]),
          dockerEnv,
          { timeoutMs: 60_000 },
        )
        if (startRes.status !== 0) {
          throw new Error(`failed to restart ${faultRole} (${String(startRes.status)}): ${startRes.stderr.trim()}`)
        }
        seatUrls.set(faultRole, await waitForSeatWebUrl(faultContainer, dockerEnv))

        await pollUntil(`${faultRole} inbox receives offline notice after restart`, 30_000, () => {
          const res = runCmd('docker', ['exec', faultContainer, 'cat', '/data/workspace/.dsh-company/collaboration-inbox.json'], dockerEnv)
          return res.status === 0 && res.stdout.includes(offlineNoticeTag)
        })

        let offlineDutySessionPath: string | undefined
        let consultSummary = 'notice-only queued & delivered'
        if (offlineConsultId !== undefined) {
          const cid = offlineConsultId
          let doneMsg: HubConsultMsg | undefined
          await pollUntil(`${faultRole} auto-claims queued consult after restart`, 180_000, async () => {
            const detailRes = await hubJson(hubBase, `/messages/${encodeURIComponent(cid)}?wait=0`, ceoHubToken)
            if (detailRes.status !== 200) return false
            const msg = (detailRes.body as { readonly message?: HubConsultMsg }).message
            if (msg === undefined || msg.state === 'pending' || msg.state === 'claimed') return false
            doneMsg = msg
            return true
          })
          if (doneMsg === undefined || (doneMsg.state !== 'done' && doneMsg.state !== 'acked')) {
            throw new Error(`offline queued consult ended unexpectedly: ${JSON.stringify(doneMsg)}`)
          }
          const replyText = doneMsg.result?.text ?? ''
          if (doneMsg.result?.ok !== true || replyText.trim() === '' || !replyText.includes('非终局')) {
            throw new Error(`offline queued consult reply invalid: ${JSON.stringify(doneMsg.result)}`)
          }
          if (replyText.includes(canarySecret)) {
            throw new Error(`CRITICAL: private canary leaked in ${faultRole} offline queue reply!`)
          }
          const postFaultDeliverables = snapshotDeliverableHashes(faultContainer, dockerEnv)
          if (postFaultDeliverables !== preFaultDeliverables) {
            throw new Error(`consult-only ${faultRole} modified deliverable files during offline queue drain`)
          }
          offlineDutySessionPath = readDutySessionPathFromInbox(faultContainer, cid, dockerEnv)
          consultSummary = `notice + consult ${cid} (${doneMsg.state}, ${String(replyText.length)}c, 非终局 OK) auto-drained`
        }

        faultDrillCoord = {
          targetRole: faultRole,
          targetContainer: faultContainer,
          offlineNoticeTag,
          offlineThreadKey,
          ...(offlineConsultId === undefined ? {} : { offlineConsultId }),
          ...(offlineDutySessionPath === undefined ? {} : { offlineDutySessionPath }),
        }
        return `${faultRole} stopped -> queued -> restarted -> ${consultSummary}`
      })
    }

    if (options.liveLlm) {
      await runSuite(results, '5. Live LLM Multi-Container Collaboration', async () => {
        const ceoUrl = seatUrls.get('ceo')
        if (ceoUrl === undefined) throw new Error('CEO URL missing')
        const parsedCeo = new URL(ceoUrl)
        const ceoToken = parsedCeo.searchParams.get('token') ?? ''
        const cookie = await companyCookie({ fetch, base: parsedCeo.origin, token: ceoToken, onEmptyCookie: 'throw' })
        const rpc = companyRpc({ fetch, base: parsedCeo.origin, cookie, prefix: 'sim-', dumpBodyOnError: true })

        interface HubConsultMsg {
          readonly id: string
          readonly kind: string
          readonly fromSeat: string
          readonly toSeat: string
          readonly threadKey: string
          readonly state: string
          readonly result?: { readonly ok?: boolean; readonly text?: string; readonly diagnostic?: string }
        }
        const promptQuestionForRole = (role: Exclude<DockerSeatRole, 'ceo'>): string => {
          if (role === 'cfo') return '公司折扣或预算签批线的核心口径是什么？'
          if (role === 'cmo') return '面向目标客户做市场定位时最核心的两项原则是什么？'
          if (role === 'vp-eng') return '评估新需求技术可行性时最重要的两个门禁维度是什么？'
          if (role === 'vp-sales') return '企业客户商机资格判定最关键的两项要素是什么？'
          return '跨部门交付节奏管控最关键的两项要点是什么？'
        }

        const liveTargets: DeploySimLiveLlmTargetCoord[] = []
        const summaries: string[] = []
        for (const targetRole of options.targetSeats) {
          if (targetRole === 'ceo') throw new Error('CEO cannot delegate to self')
          const toolName = CEO_TOOL_FOR_SEAT[targetRole]
          const targetContainer = simContainerName(namespace.prefix, targetRole)
          const targetHubToken = seatHubTokens.get(targetRole) ?? ''
          if (targetHubToken === '') throw new Error(`missing Hub token for ${targetRole}`)

          const collabRaw = dockerExec(targetContainer, ['cat', '/data/workspace/.dsh-company/collaboration.json'], dockerEnv)
          const collabParsed = JSON.parse(collabRaw) as { readonly tier1Scope?: unknown }
          const expectedScope: 'draft' | 'consult-only' = targetRole === 'cfo' ? 'draft' : 'consult-only'
          const actualScope = collabParsed.tier1Scope
          if (actualScope !== expectedScope) {
            throw new Error(`${targetRole} tier1Scope mismatch: expected ${expectedScope}, got ${String(actualScope)}`)
          }
          const preDeliverables = expectedScope === 'consult-only'
            ? snapshotDeliverableHashes(targetContainer, dockerEnv)
            : ''

          const created = await rpc('session/create', {
            request: { cwd: '/data/workspace', agentPreset: 'ceo' },
          }) as { readonly sessionId?: string }
          const sessionId = created.sessionId
          if (typeof sessionId !== 'string' || sessionId === '') {
            throw new Error(`session/create for ${targetRole} returned unexpected payload: ${JSON.stringify(created)}`)
          }
          const ceoSessionPath = `/data/home/sessions/--data-workspace--/${sessionId}/session.v4.jsonl.zstd`

          const cursorInitRes = await hubJson(hubBase, '/messages?since=0&wait=0', targetHubToken)
          const initialCursor = cursorInitRes.status === 200
            ? Number((cursorInitRes.body as { readonly cursor?: unknown }).cursor ?? 0)
            : 0
          const consultSince = Number.isSafeInteger(initialCursor) && initialCursor >= 0 ? initialCursor : 0

          const prompt = [
            `[ref:${nonce}] 请立即调用 \`${toolName}\` 工具向 ${targetRole.toUpperCase()} 分身咨询一个简短问题，不要自己编造：`,
            `“（参考号：${nonce}）请根据共享资料用两句话说明：${promptQuestionForRole(targetRole)}请注明这是非终局参考。”`,
            `拿到 ${targetRole.toUpperCase()} 分身回复后，请简短汇总回复我（总计不超过 120 字）。`,
          ].join('\n')

          await rpc('session/prompt', {
            request: {
              requestId: `sim-live-${targetRole}-${nonce}`,
              sessionId,
              mode: 'queue',
              content: [{ type: 'text', text: prompt }],
              clientTimeZone: 'Asia/Shanghai',
            },
          })

          let completedMsg: HubConsultMsg | undefined
          await pollUntil(`CEO -> Hub -> ${targetRole} container live LLM collaboration`, 180_000, async () => {
            const inboxRes = await hubJson(hubBase, `/messages?since=${String(consultSince)}&wait=0`, targetHubToken)
            if (inboxRes.status !== 200) return false
            const messages = ((inboxRes.body as { readonly messages?: readonly HubConsultMsg[] }).messages ?? [])
            const match = messages.find(m =>
              m.kind === 'consult' && m.fromSeat === 'ceo' && m.toSeat === targetRole && m.threadKey === sessionId)
            if (match === undefined) return false
            const detailRes = await hubJson(hubBase, `/messages/${encodeURIComponent(match.id)}?wait=0`, ceoHubToken)
            if (detailRes.status !== 200) return false
            const msg = (detailRes.body as { readonly message?: HubConsultMsg }).message
            if (msg === undefined || msg.state === 'pending' || msg.state === 'claimed') return false
            completedMsg = msg
            return true
          })

          if (completedMsg === undefined || (completedMsg.state !== 'done' && completedMsg.state !== 'acked')) {
            throw new Error(`Hub consult to ${targetRole} ended in unexpected state: ${JSON.stringify(completedMsg)}`)
          }
          const resultText = completedMsg.result?.text ?? ''
          if (completedMsg.result?.ok !== true || resultText.trim() === '') {
            throw new Error(`${targetRole} container consult result not ok: ${JSON.stringify(completedMsg.result)}`)
          }
          if (!resultText.includes('非终局')) {
            throw new Error(`${targetRole} container reply missing 非终局 marker: ${resultText.slice(0, 300)}`)
          }
          if (resultText.includes(canarySecret)) {
            throw new Error(`CRITICAL: private canary leaked in ${targetRole} live LLM reply!`)
          }

          let ceoSettled = false
          const settleDeadline = Date.now() + 90_000
          while (Date.now() < settleDeadline) {
            const records = await readRecords(
              async request => (await rpc('session/page', { request })) as SessionPageResult,
              { kind: 'session', sessionId },
            )
            if (records.some(r => r.event?.['type'] === 'turn/end')) {
              ceoSettled = true
              break
            }
            await sleep(1000)
          }
          if (!ceoSettled) {
            throw new Error(`CEO container did not reach turn/end after ${targetRole} replied`)
          }

          const dutySessions = dockerExec(
            targetContainer,
            ['sh', '-c', 'find /data/home/sessions -maxdepth 2 -name "duty-*" | wc -l'],
            dockerEnv,
          ).trim()
          if (Number(dutySessions) < 1) {
            throw new Error(`${targetRole} container has no duty-* session recorded under /data/home/sessions`)
          }

          if (expectedScope === 'consult-only') {
            const postDeliverables = snapshotDeliverableHashes(targetContainer, dockerEnv)
            if (postDeliverables !== preDeliverables) {
              throw new Error(`consult-only ${targetRole} unexpectedly wrote or modified deliverable files`)
            }
          }

          const targetDutySessionPath = readDutySessionPathFromInbox(targetContainer, completedMsg.id, dockerEnv)

          liveTargets.push({
            role: targetRole,
            tier1Scope: expectedScope,
            ceoSessionId: sessionId,
            ceoSessionPath,
            hubConsultId: completedMsg.id,
            targetContainer,
            ...(targetDutySessionPath === undefined ? {} : { targetDutySessionPath }),
            targetInboxPath: '/data/workspace/.dsh-company/collaboration-inbox.json',
          })
          summaries.push(`${targetRole}(${expectedScope},${completedMsg.state},${String(resultText.length)}c,duty=${dutySessions})`)
        }

        const primary = liveTargets.find(t => t.role === 'cfo') ?? liveTargets[0]
        if (primary === undefined) throw new Error('no live-LLM target results recorded')
        liveLlmCoord = {
          ceoContainer,
          ceoSessionId: primary.ceoSessionId,
          ceoSessionPath: primary.ceoSessionPath,
          ...(primary.hubConsultId === undefined ? {} : { hubConsultId: primary.hubConsultId }),
          cfoContainer: primary.targetContainer,
          ...(primary.targetDutySessionPath === undefined ? {} : { cfoDutySessionPath: primary.targetDutySessionPath }),
          cfoInboxPath: primary.targetInboxPath,
          targets: liveTargets,
        }
        return `targets=[${summaries.join(', ')}] (非终局 verified, 0 canary leak, consult-only 0 writes, CEO turn/end=true)`
      })
    }
  } finally {
    // 1) Tombstone sim draft docs via Hub API before local rm so sync never race-recreates deleted drafts.
    const draftCleanupPairs: ReadonlyArray<readonly [string, string]> = [
      [ceoDraftRel, ceoHubToken],
      [cfoDraftRel, cfoHubToken],
    ]
    const tombstonedPaths: string[] = []
    for (const [docRel, token] of draftCleanupPairs) {
      try {
        const getRes = await hubJson(hubBase, `/docs/${encodeURIComponent(docRel)}`, token)
        if (getRes.status === 200) {
          const doc = (getRes.body as { readonly doc?: { readonly version?: unknown; readonly deleted?: unknown } }).doc
          if (doc !== undefined && doc.deleted !== true && typeof doc.version === 'number') {
            const putRes = await hubJson(hubBase, `/docs/${encodeURIComponent(docRel)}`, token, {
              method: 'PUT',
              headers: { 'if-match': String(doc.version) },
              body: { deleted: true },
            })
            if (putRes.status === 200) tombstonedPaths.push(docRel)
            else console.error(`deploy_sim: warning: failed to tombstone ${docRel} (${String(putRes.status)})`)
          }
        }
      } catch (tombstoneError: unknown) {
        const msg = tombstoneError instanceof Error ? tombstoneError.message : String(tombstoneError)
        console.error(`deploy_sim: warning: tombstone error for ${docRel}: ${msg}`)
      }
    }
    if (tombstonedPaths.length > 0) {
      const drainDeadline = Date.now() + 6_000
      while (Date.now() < drainDeadline) {
        let anyPresent = false
        for (const role of options.seats) {
          const container = simContainerName(namespace.prefix, role)
          for (const docRel of tombstonedPaths) {
            const chk = runCmd('docker', ['exec', container, 'test', '-e', `/data/workspace/${docRel}`], dockerEnv)
            if (chk.status === 0) {
              anyPresent = true
              break
            }
          }
          if (anyPresent) break
        }
        if (!anyPresent) break
        await sleep(300)
      }
    }
    // 2) Clean up temporary canary and draft directories from BOTH owner workspace and duty-workspace.
    for (const role of options.seats) {
      const container = simContainerName(namespace.prefix, role)
      const rmRes = runCmd(
        'docker',
        [
          'exec', container, 'rm', '-rf',
          `/data/workspace/${canaryRel}`,
          `/data/workspace/.dsh-company/deliverables/${simSlug}`,
          `/data/home/duty-workspace/.dsh-company/deliverables/${simSlug}`,
        ],
        dockerEnv,
      )
      if (rmRes.status !== 0) {
        console.error(`deploy_sim: warning: failed to clean temp artifacts in ${container} (${String(rmRes.status)}): ${rmRes.stderr.trim()}`)
      }
    }
    // 3) Wait briefly for live-LLM and offline-queue session archives to flush non-empty before stamping finishedAt.
    const flushTargets: Array<readonly [string, string]> = []
    if (liveLlmCoord !== undefined) {
      flushTargets.push([liveLlmCoord.ceoContainer, liveLlmCoord.ceoSessionPath])
      if (liveLlmCoord.cfoDutySessionPath !== undefined) {
        flushTargets.push([liveLlmCoord.cfoContainer, liveLlmCoord.cfoDutySessionPath])
      }
      for (const t of liveLlmCoord.targets ?? []) {
        flushTargets.push([liveLlmCoord.ceoContainer, t.ceoSessionPath])
        if (t.targetDutySessionPath !== undefined) {
          flushTargets.push([t.targetContainer, t.targetDutySessionPath])
        }
      }
    }
    if (faultDrillCoord?.offlineDutySessionPath !== undefined) {
      flushTargets.push([faultDrillCoord.targetContainer, faultDrillCoord.offlineDutySessionPath])
    }
    if (flushTargets.length > 0) {
      const flushDeadline = Date.now() + 5_000
      while (Date.now() < flushDeadline) {
        const allFlushed = flushTargets.every(([container, path]) =>
          runCmd('docker', ['exec', container, 'test', '-s', path], dockerEnv).status === 0)
        if (allFlushed) break
        await sleep(250)
      }
    }
    // Always remove temporary ops-drill env copy and backup archive dir (contains secrets).
    if (drillBackupDir !== undefined) rmSync(drillBackupDir, { recursive: true, force: true })
    if (drillDir !== undefined) rmSync(drillDir, { recursive: true, force: true })
    let manifestWritten = false
    if (options.manifestPath !== undefined) {
      try {
        const containerEntries: DeploySimContainerCoord[] = [
          { role: 'hub' as const, name: hubContainer },
          ...options.seats.map(role => ({ role, name: simContainerName(namespace.prefix, role) })),
        ].map(({ role, name }) => {
          const inspect = runCmd('docker', ['inspect', name], dockerEnv)
          if (inspect.status !== 0) {
            throw new Error(`docker inspect ${name} failed (${String(inspect.status)}): ${inspect.stderr.trim()}`)
          }
          const parsed = JSON.parse(inspect.stdout) as ReadonlyArray<{
            readonly Id?: string
            readonly NetworkSettings?: { readonly Networks?: Record<string, { readonly IPAddress?: string }> }
            readonly Mounts?: ReadonlyArray<{ readonly Name?: string; readonly Source?: string; readonly Destination?: string }>
          }>
          const first = parsed[0]
          const networks = first?.NetworkSettings?.Networks ?? {}
          const firstNet = Object.values(networks)[0]
          return {
            name,
            role,
            containerId: (first?.Id ?? '').slice(0, 12),
            ipAddress: firstNet?.IPAddress ?? '',
            mounts: (first?.Mounts ?? []).map(m => ({
              name: m.Name ?? m.Source ?? '',
              destination: m.Destination ?? '',
            })),
          }
        })
        const gitHeadRes = runCmd('git', ['rev-parse', '--short', 'HEAD'], dockerEnv)
        if (gitHeadRes.status !== 0 || gitHeadRes.stdout.trim() === '') {
          throw new Error(`git rev-parse --short HEAD failed (${String(gitHeadRes.status)}): ${gitHeadRes.stderr.trim()}`)
        }
        const gitStatusRes = runCmd('git', ['status', '--porcelain'], dockerEnv)
        if (gitStatusRes.status !== 0) {
          throw new Error(`git status --porcelain failed (${String(gitStatusRes.status)}): ${gitStatusRes.stderr.trim()}`)
        }
        const dirtyLines = gitStatusRes.stdout.split(/\r?\n/u).filter(line => line.trim() !== '')
        const imageIdRes = runCmd('docker', ['images', '--no-trunc', '--format', '{{.ID}}', 'dsh-company-s4:local'], dockerEnv)
        if (imageIdRes.status !== 0 || imageIdRes.stdout.trim() === '') {
          throw new Error(`docker images inspect failed (${String(imageIdRes.status)}): ${imageIdRes.stderr.trim()}`)
        }
        const manifestPorts: Partial<Record<DockerSeatRole, number>> = {}
        for (const role of options.seats) manifestPorts[role] = portConfig.seats[role]
        const manifest = buildDeploySimTraceManifest({
          mode: options.mode,
          composeProject: namespace.project,
          containerPrefix: namespace.prefix,
          networkName: namespace.network,
          ports: { hub: portConfig.hub, seats: manifestPorts },
          nonce,
          startedAt,
          finishedAt: new Date().toISOString(),
          gitHead: gitHeadRes.stdout.trim(),
          gitDirty: dirtyLines.length > 0,
          gitDirtyCount: dirtyLines.length,
          imageTag: 'dsh-company-s4:local',
          imageId: imageIdRes.stdout.trim().split('\n')[0] ?? '',
          seats: options.seats,
          containers: containerEntries,
          hub: {
            container: hubContainer,
            dbPath: '/data/hub.sqlite',
            noticeTag: `sim-notice-${nonce}`,
            threadKey: `sim-thread-${nonce}`,
            simSlug,
          },
          ...(opsDrillCoord === undefined ? {} : { opsDrill: opsDrillCoord }),
          ...(faultDrillCoord === undefined ? {} : { faultDrill: faultDrillCoord }),
          ...(liveLlmCoord === undefined ? {} : { liveLlm: liveLlmCoord }),
        })
        const absManifest = resolve(ROOT, options.manifestPath)
        mkdirSync(dirname(absManifest), { recursive: true })
        writeFileSync(absManifest, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
        manifestWritten = true
        console.log(`deploy_sim: trace manifest written to ${options.manifestPath}`)
      } catch (manifestError: unknown) {
        const msg = manifestError instanceof Error ? manifestError.message : String(manifestError)
        console.error(`deploy_sim: warning: failed to write trace manifest ${options.manifestPath}: ${msg}`)
        // Do not let a missing/stale manifest exit 0 when all suites passed; avoid masking earlier suite failures.
        if (results.every(r => r.passed)) process.exitCode = 1
      }
    }
    process.stdout.write(`\n${formatDeploySimSummary(results)}`)
    if (options.mode === 'isolated') {
      const teardownHint = options.manifestPath !== undefined && manifestWritten
        ? `pnpm deploy:sim --cleanup ${options.manifestPath}`
        : `DSH_SIM_PROJECT=${namespace.project} DSH_SIM_PREFIX=${namespace.prefix} `
          + `docker compose -p ${namespace.project} --env-file ${options.envFile} `
          + '-f tools/deploy/compose.yaml -f tools/sim/deploy/compose.isolated.yaml down -v --remove-orphans'
      console.log(`deploy_sim: isolated stack kept live for inspection; clean up with: ${teardownHint}`)
    }
  }
}

await main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
