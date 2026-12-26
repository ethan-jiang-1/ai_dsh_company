#!/usr/bin/env node
// 状态：常驻（deploy:sim 只读取证快照器：从活体容器、卷、SQLite 与会话日志抽取原始证据，不改环境）
// 何时跑：P-E-V 盲验或人工复核 deploy:sim 现场时按需跑；不进 pnpm test 与 pre-push。
/**
 * Read-only forensic snapshotter for `tools/sim/deploy/run.ts` runs.
 * Collects deterministic raw facts from Docker, live HTTP auth boundaries, read-only Hub SQLite,
 * CFO inbox, and zstd session logs so a Blind Trace Validator can spend its attention on
 * independent spot-checks and semantic judgment instead of rewriting shell/node boilerplate.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { repositoryRoot as ROOT } from '../../lib/core/repository-layout.ts'
import { buildDockerSubprocessEnv } from '../../lib/dev/docker-verify.ts'
import {
  assertDistinctSeatVolumes,
  findManifestNeutralityViolations,
  parseDeploySimTraceManifest,
  simContainerName,
  validateSeatCollaborationConfig,
  type DeploySimTraceManifest,
  type SeatMountPair,
} from '../../lib/dev/deploy-sim.ts'

const MAX_IMAGE_BYTES = 1_500_000_000

const USAGE = [
  '用法：pnpm exec tsx tools/sim/deploy/inspect.ts --manifest <file> [--window-start <iso>] [--window-end <iso>] [--skip-sandbox] [--json]',
  '',
  '选项：',
  '  --manifest <file>       必填：deploy:sim 导出的 Trace Manifest JSON（支持 v1 / v2）',
  '  --window-start <iso>    可选：验收 UTC 起始时间（默认取 manifest.startedAt）',
  '  --window-end <iso>      可选：验收 UTC 截止时间（默认取 manifest.finishedAt）',
  '  --skip-sandbox          跳过容器内 verify-sandbox.ts / rotate-seat-tokens.ts dry-run',
  '  --json                  输出机器可读 JSON 证据包（默认输出 Markdown 摘录）',
].join('\n')

interface InspectOptions {
  readonly manifestPath: string
  readonly windowStart?: string
  readonly windowEnd?: string
  readonly skipSandbox: boolean
  readonly json: boolean
  readonly help: boolean
}

interface InspectCheck {
  readonly id: string
  readonly ok: boolean
  readonly detail: string
  readonly excerpt?: string
}

interface ProcResult {
  readonly status: number
  readonly stdout: string
  readonly stderr: string
}

function readNextArg(argv: readonly string[], idx: number, flag: string): string {
  const val = argv[idx + 1]
  if (val === undefined || val.trim() === '' || val.startsWith('--')) {
    throw new Error(`sim_inspect: ${flag} requires a non-empty value`)
  }
  return val.trim()
}

function parseArgs(argv: readonly string[]): InspectOptions {
  if (argv.includes('--help') || argv.includes('-h')) {
    return { manifestPath: '', skipSandbox: false, json: false, help: true }
  }
  let manifestPath = ''
  let windowStart: string | undefined
  let windowEnd: string | undefined
  let skipSandbox = false
  let json = false
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i] ?? ''
    if (arg === '--manifest') {
      manifestPath = readNextArg(argv, i, '--manifest')
      i += 1
    } else if (arg === '--window-start') {
      windowStart = readNextArg(argv, i, '--window-start')
      i += 1
    } else if (arg === '--window-end') {
      windowEnd = readNextArg(argv, i, '--window-end')
      i += 1
    } else if (arg === '--skip-sandbox') {
      skipSandbox = true
    } else if (arg === '--json') {
      json = true
    } else {
      throw new Error(`sim_inspect: unknown argument ${JSON.stringify(arg)}`)
    }
  }
  if (manifestPath === '') throw new Error('sim_inspect: --manifest <file> is required')
  return {
    manifestPath,
    ...(windowStart === undefined ? {} : { windowStart }),
    ...(windowEnd === undefined ? {} : { windowEnd }),
    skipSandbox,
    json,
    help: false,
  }
}

function execProc(cmd: string, args: readonly string[], env: NodeJS.ProcessEnv): ProcResult {
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    env,
    encoding: 'utf8',
    timeout: 60_000,
    maxBuffer: 16 * 1024 * 1024,
  })
  if (res.error !== undefined) {
    throw new Error(`sim_inspect: failed to run ${cmd}: ${res.error.message}`)
  }
  return {
    status: res.status ?? 1,
    stdout: typeof res.stdout === 'string' ? res.stdout : '',
    stderr: typeof res.stderr === 'string' ? res.stderr : '',
  }
}

function inWindow(isoOrMs: string | number | null | undefined, startMs: number, endMs: number): boolean {
  if (isoOrMs === null || isoOrMs === undefined) return false
  const ms = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs)
  return Number.isFinite(ms) && ms >= startMs && ms <= endMs
}

async function fetchStatus(url: string, headers?: Record<string, string>): Promise<number> {
  const res = await fetch(url, {
    ...(headers === undefined ? {} : { headers }),
    signal: AbortSignal.timeout(8_000),
  })
  return res.status
}

function inspectHubSqlite(
  hubContainer: string,
  manifest: DeploySimTraceManifest,
  env: NodeJS.ProcessEnv,
): { readonly ok: boolean; readonly data?: Record<string, unknown>; readonly error?: string } {
  const script = `
const { DatabaseSync } = require('node:sqlite');
const dbPath = process.argv[1];
const simSlug = process.argv[2];
const threadKey = process.argv[3];
const nonce = process.argv[4];
const consultId = process.argv[5];
const db = new DatabaseSync(dbPath, { readOnly: true });
const escapedSlug = simSlug.replace(/[\\%_]/g, '\\\\$&');
const escapedNonce = nonce.replace(/[\\%_]/g, '\\\\$&');
const docs = db.prepare("SELECT path, owner_seat, version, deleted, length(body) AS body_len, updated_at FROM docs WHERE path LIKE ? ESCAPE '\\\\' ORDER BY path").all('.dsh-company/deliverables/' + escapedSlug + '/%');
const seats = db.prepare("SELECT seat, seat_epoch, updated_at FROM seats ORDER BY seat").all();
const notices = db.prepare("SELECT seq, id, from_seat, to_seat, thread_key, kind, state, body, created_at FROM messages WHERE thread_key = ? ORDER BY seq").all(threadKey);
const consults = consultId !== ''
  ? db.prepare("SELECT seq, id, from_seat, to_seat, thread_key, kind, state, body, created_at, acked_at FROM messages WHERE id = ? ORDER BY seq").all(consultId)
  : db.prepare("SELECT seq, id, from_seat, to_seat, thread_key, kind, state, body, created_at, acked_at FROM messages WHERE kind = 'consult' AND body LIKE ? ESCAPE '\\\\' ORDER BY seq").all('%' + escapedNonce + '%');
const cIds = consults.map(c => c.id);
const results = cIds.map(id => db.prepare("SELECT seq, id, from_seat, to_seat, thread_key, kind, state, parent_id, body, created_at FROM messages WHERE parent_id = ? ORDER BY seq").all(id)).flat();
const canaryDocs = db.prepare("SELECT path FROM docs WHERE body LIKE '%CFO-PRIVATE-CANARY-%' OR path LIKE '%sim-canary%'").all();
const canaryMsgs = db.prepare("SELECT id FROM messages WHERE body LIKE '%CFO-PRIVATE-CANARY-%'").all();
console.log(JSON.stringify({ docs, seats, notices, consults, results, canaryDocs, canaryMsgs }));
`
  const res = execProc(
    'docker',
    ['exec', hubContainer, 'node', '-e', script, manifest.hub.dbPath, manifest.hub.simSlug, manifest.hub.threadKey, manifest.nonce, manifest.liveLlm?.hubConsultId ?? ''],
    env,
  )
  if (res.status !== 0) return { ok: false, error: res.stderr.trim() || `exit ${String(res.status)}` }
  try {
    return { ok: true, data: JSON.parse(res.stdout) as Record<string, unknown> }
  } catch {
    return { ok: false, error: `invalid SQLite JSON dump: ${res.stdout.slice(0, 200)}` }
  }
}

function inspectZstdSession(
  container: string,
  sessionPath: string,
  nonce: string,
  env: NodeJS.ProcessEnv,
): { readonly ok: boolean; readonly data?: Record<string, unknown>; readonly error?: string } {
  const script = `
const fs = require('node:fs');
const zlib = require('node:zlib');
const file = process.argv[1];
const nonce = process.argv[2];
const compressed = fs.readFileSync(file);
const text = zlib.zstdDecompressSync(compressed).toString('utf8');
const lines = text.trimEnd().split('\\n').filter(Boolean);
let parseErrors = 0;
const turnEnds = [];
const assistantTexts = [];
for (const line of lines) {
  try {
    const rec = JSON.parse(line);
    const evType = rec.type || (rec.event && rec.event.type) || '';
    if (evType === 'turn/end') {
      turnEnds.push({ seq: rec.seq ?? null, time: rec.time ?? null, reason: (rec.data && rec.data.reason) || (rec.event && rec.event.data && rec.event.data.reason) || null });
    }
    if (evType === 'assistant/message') {
      const content = (rec.data && rec.data.content) || (rec.data && rec.data.message && rec.data.message.content) || '';
      let raw = '';
      if (typeof content === 'string') {
        raw = content;
      } else if (Array.isArray(content)) {
        raw = content
          .filter(block => block && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string')
          .map(block => block.text)
          .join('\\n');
      }
      if (raw.trim()) assistantTexts.push(raw.trim());
    }
  } catch {
    parseErrors += 1;
  }
}
const nonceHits = text.split(nonce).length - 1;
const nonFinalHits = text.split('非终局').length - 1;
const canaryHits = (text.match(/CFO-PRIVATE-CANARY-/g) || []).length;
const lastAssistant = assistantTexts.length > 0 ? assistantTexts[assistantTexts.length - 1].slice(0, 500) : '';
console.log(JSON.stringify({ compressedBytes: compressed.length, rawBytes: Buffer.byteLength(text, 'utf8'), lines: lines.length, parseErrors, nonceHits, nonFinalHits, canaryHits, turnEnds, lastAssistant }));
`
  const res = execProc('docker', ['exec', container, 'node', '-e', script, sessionPath, nonce], env)
  if (res.status !== 0) return { ok: false, error: res.stderr.trim() || `exit ${String(res.status)}` }
  try {
    return { ok: true, data: JSON.parse(res.stdout) as Record<string, unknown> }
  } catch {
    return { ok: false, error: `invalid zstd summary JSON: ${res.stdout.slice(0, 200)}` }
  }
}

async function main(): Promise<void> {
  const options = parseArgs(process.argv.slice(2))
  if (options.help) {
    console.log(USAGE)
    return
  }
  const absManifest = resolve(ROOT, options.manifestPath)
  if (!existsSync(absManifest)) {
    throw new Error(`sim_inspect: manifest not found: ${options.manifestPath}`)
  }
  const rawManifest = readFileSync(absManifest, 'utf8')
  const manifest = parseDeploySimTraceManifest(rawManifest)
  const windowStart = options.windowStart ?? manifest.startedAt
  const windowEnd = options.windowEnd ?? manifest.finishedAt
  const startMs = Date.parse(windowStart)
  const endMs = Date.parse(windowEnd)
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs > endMs) {
    throw new Error(`sim_inspect: invalid UTC window [${windowStart}, ${windowEnd}]`)
  }

  const dockerEnv = buildDockerSubprocessEnv(process.env)
  const checks: InspectCheck[] = []
  const observations: string[] = []
  const semanticExcerpts: Record<string, string> = {}

  const neutrality = findManifestNeutralityViolations(rawManifest)
  const headRes = execProc('git', ['rev-parse', '--short', 'HEAD'], dockerEnv)
  const vendorStatus = execProc('git', ['-C', 'vendor/dsh', 'status', '--porcelain'], dockerEnv)
  const mainStatus = execProc('git', ['status', '--porcelain'], dockerEnv)
  const liveHead = headRes.stdout.trim()
  const gitCmdsOk = headRes.status === 0 && liveHead !== '' && vendorStatus.status === 0 && mainStatus.status === 0
  const manifestInWin = inWindow(manifest.startedAt, startMs, endMs) && inWindow(manifest.finishedAt, startMs, endMs)
  const vendorDirty = vendorStatus.status !== 0 || vendorStatus.stdout.trim() !== ''
  const headMatches = liveHead !== '' && liveHead === manifest.gitHead
  const manifestOk = neutrality.length === 0 && manifestInWin && gitCmdsOk && !vendorDirty && headMatches
  checks.push({
    id: 'manifest-and-git',
    ok: manifestOk,
    detail: [
      `v${String(manifest.schemaVersion)} mode=${manifest.mode} nonce=${manifest.nonce}`,
      `head=${manifest.gitHead} (live=${liveHead || 'ERROR'})`,
      `gitDirty=${manifest.gitDirty === undefined ? 'unknown' : String(manifest.gitDirty)}`,
      `vendorDirty=${String(vendorDirty)} gitCmdsOk=${String(gitCmdsOk)}`,
      `neutralityViolations=${String(neutrality.length)}`,
    ].join(' '),
    ...(neutrality.length > 0 ? { excerpt: neutrality.join('; ') } : {}),
  })
  if (manifest.gitDirty === true || manifest.gitDirty === undefined || mainStatus.stdout.trim() !== '') {
    observations.push(
      `working tree status: manifest.gitDirty=${manifest.gitDirty === undefined ? 'unknown(v1)' : String(manifest.gitDirty)}, `
      + `live lines=${String(mainStatus.stdout.split('\n').filter(Boolean).length)}`,
    )
  }

  const hubContainer = simContainerName(manifest.containerPrefix, 'hub')
  const ceoContainer = simContainerName(manifest.containerPrefix, 'ceo')
  const cfoContainer = simContainerName(manifest.containerPrefix, 'cfo')

  const imgRes = execProc('docker', ['image', 'inspect', manifest.imageTag, '--format', '{{.Id}} {{.Size}}'], dockerEnv)
  const [liveImgId = '', liveImgSizeStr = '0'] = imgRes.stdout.trim().split(' ')
  const liveImgSize = Number(liveImgSizeStr)
  const runtimeCheck = execProc(
    'docker',
    [
      'exec', ceoContainer, 'sh', '-c',
      'bwrap=$(command -v bwrap || echo MISSING); bin=$(test -s /app/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js && echo OK || echo MISSING); gcc=$(command -v gcc || echo NONE); musl=$(command -v musl-gcc || echo NONE); vdsh=$(test -e /app/vendor/dsh && echo YES || echo NO); tsx=$(test -e /app/node_modules/tsx && echo YES || echo NO); esb=$(test -e /app/node_modules/esbuild && echo YES || echo NO); tsb=$(find /app -name "*.tsbuildinfo" 2>/dev/null | wc -l | tr -d " "); dl=$(find /app/dsh -xtype l 2>/dev/null | wc -l | tr -d " "); echo "bwrap=$bwrap bin=$bin gcc=$gcc musl=$musl vendorDsh=$vdsh tsx=$tsx esbuild=$esb tsb=$tsb dangling=$dl"',
    ],
    dockerEnv,
  )
  const procScript = [
    'const fs=require("node:fs");',
    'const cmds=[];',
    'for(const p of fs.readdirSync("/proc").filter(x=>/^\\d+$/.test(x))){',
    'try{const c=fs.readFileSync(`/proc/${p}/cmdline`,"utf8").replace(/\\0/g," ").trim(); if(c) cmds.push(`pid=${p}:${c}`);}catch{}',
    '}',
    'console.log(cmds.join("\\n"));',
  ].join(' ')
  const procCheck = execProc('docker', ['exec', ceoContainer, 'node', '-e', procScript], dockerEnv)
  const hubProcCheck = execProc('docker', ['exec', hubContainer, 'node', '-e', procScript], dockerEnv)
  const runtimeLine = runtimeCheck.stdout.trim()
  const runningBinJs = procCheck.stdout.includes('/app/dsh/node_modules/@deepseek-ai/dsh/lib/bin.js')
  const ceoNoWrapper = !procCheck.stdout.includes('tsx')
    && !procCheck.stdout.includes('esbuild')
    && !procCheck.stdout.includes('tools/deploy/node-entry.ts')
  const hubRunningEntry = hubProcCheck.stdout.includes('tools/deploy/hub-entry.ts')
  const hubNoWrapper = !hubProcCheck.stdout.includes('tsx') && !hubProcCheck.stdout.includes('esbuild')
  const runtimeOk = imgRes.status === 0
    && runtimeCheck.status === 0
    && procCheck.status === 0
    && hubProcCheck.status === 0
    && liveImgId === manifest.imageId
    && Number.isFinite(liveImgSize) && liveImgSize > 0 && liveImgSize <= MAX_IMAGE_BYTES
    && runtimeLine.includes('bwrap=/')
    && runtimeLine.includes('bin=OK')
    && runtimeLine.includes('gcc=NONE')
    && runtimeLine.includes('musl=NONE')
    && runtimeLine.includes('vendorDsh=NO')
    && runtimeLine.includes('tsx=NO')
    && runtimeLine.includes('esbuild=NO')
    && runtimeLine.includes('tsb=0')
    && runtimeLine.includes('dangling=0')
    && runningBinJs
    && ceoNoWrapper
    && hubRunningEntry
    && hubNoWrapper
  checks.push({
    id: 'lean-runtime',
    ok: runtimeOk,
    detail: [
      `image=${liveImgId.slice(0, 19)}`,
      `size=${String(liveImgSize)}B`,
      `ceoBinJs=${String(runningBinJs)}`,
      `ceoNoWrapper=${String(ceoNoWrapper)}`,
      `hubEntry=${String(hubRunningEntry)}`,
      `hubNoWrapper=${String(hubNoWrapper)}`,
    ].join(' '),
    excerpt: runtimeLine,
  })

  const allRoles: ReadonlyArray<'hub' | (typeof manifest.seats)[number]> = ['hub', ...manifest.seats]
  const containerErrors: string[] = []
  const volumeSet = new Set<string>()
  const seatMounts: SeatMountPair[] = []
  const expectedCompanyId = (() => {
    const firstCollab = execProc('docker', ['exec', ceoContainer, 'cat', '/data/workspace/.dsh-company/collaboration.json'], dockerEnv)
    if (firstCollab.status !== 0) {
      containerErrors.push(`${ceoContainer} failed to read collaboration.json (${String(firstCollab.status)})`)
      return ''
    }
    try {
      const parsed = JSON.parse(firstCollab.stdout) as { readonly hub?: { readonly companyId?: unknown } }
      if (typeof parsed.hub?.companyId !== 'string' || parsed.hub.companyId.trim() === '') {
        containerErrors.push(`${ceoContainer} collaboration.json missing non-empty hub.companyId`)
        return ''
      }
      return parsed.hub.companyId
    } catch {
      containerErrors.push(`${ceoContainer} collaboration.json is invalid JSON`)
      return ''
    }
  })()

  for (const role of allRoles) {
    const cName = simContainerName(manifest.containerPrefix, role)
    const insp = execProc('docker', ['inspect', cName], dockerEnv)
    if (insp.status !== 0) {
      containerErrors.push(`${cName} inspect failed`)
      continue
    }
    let parsedArr: ReadonlyArray<{
      readonly Id?: string
      readonly State?: { readonly Status?: string; readonly Running?: boolean }
      readonly NetworkSettings?: { readonly Networks?: Record<string, { readonly IPAddress?: string }> }
      readonly Mounts?: ReadonlyArray<{ readonly Name?: string; readonly Source?: string; readonly Destination?: string }>
    }>
    try {
      parsedArr = JSON.parse(insp.stdout) as typeof parsedArr
    } catch {
      containerErrors.push(`${cName} docker inspect returned invalid JSON`)
      continue
    }
    const first = parsedArr[0]
    if (first?.State?.Status !== 'running' || first.State.Running !== true) {
      containerErrors.push(`${cName} not running (${String(first?.State?.Status)})`)
    }
    const coord = manifest.containers.find(c => c.name === cName)
    if (coord !== undefined && (coord.containerId === '' || !(first?.Id ?? '').startsWith(coord.containerId))) {
      containerErrors.push(`${cName} containerId missing or mismatch`)
    }
    const nets = Object.keys(first?.NetworkSettings?.Networks ?? {})
    if (!nets.includes(manifest.networkName)) {
      containerErrors.push(`${cName} missing network ${manifest.networkName} (has: ${nets.join(',')})`)
    }
    const mounts = first?.Mounts ?? []
    for (const m of mounts) {
      const src = m.Name ?? m.Source ?? ''
      if (src !== '') volumeSet.add(src)
    }
    if (role !== 'hub') {
      const home = mounts.find(m => m.Destination === '/data/home')
      const ws = mounts.find(m => m.Destination === '/data/workspace')
      seatMounts.push({ role, homeSource: home?.Name ?? home?.Source ?? '', workspaceSource: ws?.Name ?? ws?.Source ?? '' })
      const collabRes = execProc('docker', ['exec', cName, 'cat', '/data/workspace/.dsh-company/collaboration.json'], dockerEnv)
      if (collabRes.status !== 0) {
        containerErrors.push(`${cName} missing collaboration.json`)
      } else if (expectedCompanyId === '') {
        containerErrors.push(`${cName} collaboration.json companyId check skipped because reference companyId is missing`)
      } else {
        try {
          validateSeatCollaborationConfig(role, collabRes.stdout, expectedCompanyId)
        } catch (err: unknown) {
          containerErrors.push(err instanceof Error ? err.message : String(err))
        }
      }
    }
  }
  try {
    assertDistinctSeatVolumes(seatMounts)
  } catch (err: unknown) {
    containerErrors.push(err instanceof Error ? err.message : String(err))
  }
  const expectedVolumes = 1 + manifest.seats.length * 2
  if (volumeSet.size !== expectedVolumes) {
    containerErrors.push(`expected ${String(expectedVolumes)} unique volumes, saw ${String(volumeSet.size)}`)
  }
  checks.push({
    id: 'containers-volumes-config',
    ok: containerErrors.length === 0,
    detail: containerErrors.length === 0
      ? `${String(allRoles.length)} running on ${manifest.networkName}, ${String(volumeSet.size)} distinct volumes, collaboration.json valid`
      : containerErrors.join('; '),
  })

  const httpErrors: string[] = []
  try {
    const health = await fetchStatus(`http://127.0.0.1:${String(manifest.ports.hub)}/health`)
    if (health !== 200) httpErrors.push(`hub /health=${String(health)}`)
    const badAuth = await fetchStatus(`http://127.0.0.1:${String(manifest.ports.hub)}/seats`, { authorization: 'Bearer invalid-token' })
    if (badAuth !== 401) httpErrors.push(`hub /seats bad-bearer=${String(badAuth)}`)
    for (const role of manifest.seats) {
      const port = manifest.ports.seats[role]
      if (port === undefined) {
        httpErrors.push(`${role} missing port in manifest`)
        continue
      }
      const code = await fetchStatus(`http://127.0.0.1:${String(port)}/`)
      if (code !== 401) httpErrors.push(`${role}:${String(port)}/=${String(code)}`)
    }
  } catch (err: unknown) {
    httpErrors.push(err instanceof Error ? err.message : String(err))
  }
  checks.push({
    id: 'http-auth-boundaries',
    ok: httpErrors.length === 0,
    detail: httpErrors.length === 0
      ? `hub:${String(manifest.ports.hub)} /health=200 /seats(bad)=401; ${String(manifest.seats.length)} seats unauth=401`
      : httpErrors.join('; '),
  })

  if (!options.skipSandbox) {
    const sb = execProc('docker', ['exec', ceoContainer, 'node', 'tools/deploy/verify-sandbox.ts'], dockerEnv)
    const rot = execProc('docker', ['exec', ceoContainer, 'node', 'tools/deploy/rotate-seat-tokens.ts', '--revoke-browser-only', '--node-home', '/data/home'], dockerEnv)
    const sbOk = sb.status === 0 && sb.stdout.includes('PASS confined bash') && rot.status === 0 && rot.stdout.includes('dry-run')
    checks.push({
      id: 'sandbox-and-ops-cli',
      ok: sbOk,
      detail: sbOk ? `${sb.stdout.trim()}; rotate dry-run OK` : `sandbox=${String(sb.status)} rotate=${String(rot.status)}`,
    })
  }

  const sqlite = inspectHubSqlite(hubContainer, manifest, dockerEnv)
  if (!sqlite.ok || sqlite.data === undefined) {
    checks.push({ id: 'hub-sqlite-sync-and-notice', ok: false, detail: sqlite.error ?? 'SQLite dump failed' })
  } else {
    const docs = (sqlite.data.docs ?? []) as ReadonlyArray<{
      readonly path: string
      readonly owner_seat: string
      readonly version: number
      readonly deleted: number
      readonly updated_at: number
    }>
    const notices = (sqlite.data.notices ?? []) as ReadonlyArray<{
      readonly id: string
      readonly from_seat: string
      readonly to_seat: string
      readonly kind: string
      readonly body: string
      readonly created_at: number
    }>
    const consults = (sqlite.data.consults ?? []) as ReadonlyArray<{
      readonly id: string
      readonly from_seat: string
      readonly to_seat: string
      readonly state: string
      readonly body: string
      readonly created_at: number
      readonly acked_at: number | null
    }>
    const results = (sqlite.data.results ?? []) as ReadonlyArray<{
      readonly id: string
      readonly parent_id: string
      readonly from_seat: string
      readonly to_seat: string
      readonly state: string
      readonly body: string
      readonly created_at: number
    }>
    const canaryDocs = (sqlite.data.canaryDocs ?? []) as readonly unknown[]
    const canaryMsgs = (sqlite.data.canaryMsgs ?? []) as readonly unknown[]

    const expectedCeoDocPath = `.dsh-company/deliverables/${manifest.hub.simSlug}/drafts/ceo.md`
    const expectedCfoDocPath = `.dsh-company/deliverables/${manifest.hub.simSlug}/drafts/cfo.md`
    const hasCeoDoc = docs.some(
      d => d.owner_seat === 'ceo' && d.path === expectedCeoDocPath && inWindow(d.updated_at, startMs, endMs),
    )
    const hasCfoDoc = docs.some(
      d => d.owner_seat === 'cfo' && d.path === expectedCfoDocPath && inWindow(d.updated_at, startMs, endMs),
    )
    const noticeHit = notices.find(
      n => n.kind === 'notice'
        && n.from_seat === 'ceo'
        && n.to_seat === 'cfo'
        && n.body.includes(manifest.hub.noticeTag)
        && inWindow(n.created_at, startMs, endMs),
    )

    const inboxRes = execProc('docker', ['exec', cfoContainer, 'cat', '/data/workspace/.dsh-company/collaboration-inbox.json'], dockerEnv)
    let inboxNoticeOk = false
    let inboxParseOk = inboxRes.status === 0
    let inboxDutyAnswered: ReadonlyArray<{
      readonly consultId?: string
      readonly dutySessionId?: string
      readonly updatedAt?: string
    }> = []
    if (inboxRes.status === 0) {
      try {
        const inbox = JSON.parse(inboxRes.stdout) as {
          readonly suggestions?: ReadonlyArray<{ readonly suggestionId?: string; readonly createdAt?: string }>
          readonly dutyAnswered?: ReadonlyArray<{
            readonly consultId?: string
            readonly dutySessionId?: string
            readonly updatedAt?: string
          }>
        }
        const suggestions: ReadonlyArray<{ readonly suggestionId?: string; readonly createdAt?: string }> =
          Array.isArray(inbox.suggestions) ? inbox.suggestions : []
        const dutyAnswered: ReadonlyArray<{
          readonly consultId?: string
          readonly dutySessionId?: string
          readonly updatedAt?: string
        }> = Array.isArray(inbox.dutyAnswered) ? inbox.dutyAnswered : []
        inboxNoticeOk = suggestions.some(
          s => s.suggestionId === manifest.hub.noticeTag && inWindow(s.createdAt, startMs, endMs),
        )
        inboxDutyAnswered = dutyAnswered
      } catch {
        inboxParseOk = false
      }
    }

    checks.push({
      id: 'hub-sqlite-sync-and-notice',
      ok: hasCeoDoc && hasCfoDoc && noticeHit !== undefined && inboxParseOk && inboxNoticeOk
        && canaryDocs.length === 0 && canaryMsgs.length === 0,
      detail: [
        `docs(ceo=${String(hasCeoDoc)},cfo=${String(hasCfoDoc)})`,
        `notice=${String(noticeHit !== undefined)}`,
        `cfoInbox=${String(inboxNoticeOk)} (parseOk=${String(inboxParseOk)})`,
        `canaryHits=${String(canaryDocs.length + canaryMsgs.length)}`,
      ].join(' '),
    })
    if (docs.some(d => d.deleted === 1)) {
      observations.push('Hub docs for this nonce are tombstoned (deleted=1, empty body) after run.ts cleanup replay')
    }

    if (manifest.opsDrill !== undefined) {
      const seatRows = (sqlite.data.seats ?? []) as ReadonlyArray<{
        readonly seat: string
        readonly seat_epoch: number
        readonly updated_at: number
      }>
      const rotated = seatRows.find(row => row.seat === manifest.opsDrill?.rotatedRole)
      const epochOk = rotated !== undefined
        && rotated.seat_epoch >= manifest.opsDrill.expectedMinSeatEpoch
        && inWindow(rotated.updated_at, startMs, endMs)
      const tamperGone = execProc(
        'docker',
        ['exec', ceoContainer, 'sh', '-c', 'test ! -e "$1"', '_', manifest.opsDrill.tamperPath],
        dockerEnv,
      ).status === 0
      const backupDirGone = !existsSync(resolve(ROOT, manifest.opsDrill.backupDirRemoved))
      checks.push({
        id: 'ops-drill-poststate',
        ok: epochOk && tamperGone && backupDirGone,
        detail: [
          `role=${manifest.opsDrill.rotatedRole}`,
          `seatEpoch=${String(rotated?.seat_epoch ?? 'MISSING')}`,
          `epochOk=${String(epochOk)}`,
          `tamperGone=${String(tamperGone)}`,
          `backupDirGone=${String(backupDirGone)}`,
        ].join(' '),
      })
    }

    if (manifest.liveLlm !== undefined) {
      // ackHub is best-effort in provider.ts, so completed consults may validly remain `done` or `acked`.
      const consult = consults.find(
        c => c.from_seat === 'ceo'
          && c.to_seat === 'cfo'
          && (c.state === 'done' || c.state === 'acked')
          && c.body.includes(manifest.nonce)
          && inWindow(c.created_at, startMs, endMs),
      )
      const result = consult === undefined ? undefined : results.find(
        r => r.parent_id === consult.id
          && r.from_seat === 'cfo'
          && r.to_seat === 'ceo'
          && r.state === 'done'
          && inWindow(r.created_at, startMs, endMs),
      )
      const matchedDutyEntry = consult === undefined
        ? undefined
        : inboxDutyAnswered.find(d => d.consultId === consult.id && inWindow(d.updatedAt, startMs, endMs))
      const rawDutySessionId = matchedDutyEntry?.dutySessionId
      const inboxDutySessionId = typeof rawDutySessionId === 'string' && rawDutySessionId.trim() !== ''
        ? rawDutySessionId.trim()
        : undefined
      let resultOk = false
      let resultText = ''
      if (result !== undefined) {
        try {
          const parsedBody = JSON.parse(result.body) as { readonly ok?: boolean; readonly text?: string }
          resultOk = parsedBody.ok === true && typeof parsedBody.text === 'string' && parsedBody.text.includes('非终局') && !parsedBody.text.includes('CFO-PRIVATE-CANARY-')
          resultText = typeof parsedBody.text === 'string' ? parsedBody.text : ''
        } catch {
          resultOk = false
        }
      }
      if (resultText !== '') semanticExcerpts.hubConsultResult = resultText.slice(0, 500)
      checks.push({
        id: 'live-llm-hub-delegation',
        ok: consult !== undefined && result !== undefined && resultOk && inboxDutySessionId !== undefined,
        detail: `consult=${consult?.id ?? 'MISSING'} result=${result?.id ?? 'MISSING'} resultOk=${String(resultOk)} dutySession=${inboxDutySessionId ?? 'MISSING'}`,
      })

      const ceoLog = inspectZstdSession(ceoContainer, manifest.liveLlm.ceoSessionPath, manifest.nonce, dockerEnv)
      const cfoPath = manifest.liveLlm.cfoDutySessionPath ?? (inboxDutySessionId === undefined ? undefined : `/data/home/sessions/--data-home-duty-workspace--/${inboxDutySessionId}/session.v4.jsonl.zstd`)
      const cfoLog = cfoPath === undefined ? undefined : inspectZstdSession(cfoContainer, cfoPath, manifest.nonce, dockerEnv)
      const ceoData = ceoLog.data
      const cfoData = cfoLog?.data
      const numField = (obj: Record<string, unknown> | undefined, key: string): number =>
        (typeof obj?.[key] === 'number' && Number.isFinite(obj[key]) ? obj[key] : 0)
      const turnCount = (obj: Record<string, unknown> | undefined): number =>
        (Array.isArray(obj?.turnEnds) ? obj.turnEnds.length : 0)
      const ceoNonce = numField(ceoData, 'nonceHits')
      const ceoTurns = turnCount(ceoData)
      const cfoNonce = numField(cfoData, 'nonceHits')
      const cfoNonFinal = numField(cfoData, 'nonFinalHits')
      const cfoTurns = turnCount(cfoData)
      const ceoOk = ceoLog.ok
        && ceoData !== undefined
        && numField(ceoData, 'parseErrors') === 0
        && ceoNonce > 0
        && ceoTurns > 0
        && numField(ceoData, 'canaryHits') === 0
      const cfoOk = cfoLog !== undefined
        && cfoLog.ok
        && cfoData !== undefined
        && numField(cfoData, 'parseErrors') === 0
        && cfoNonce > 0
        && cfoNonFinal > 0
        && cfoTurns > 0
        && numField(cfoData, 'canaryHits') === 0
      if (typeof ceoData?.lastAssistant === 'string' && ceoData.lastAssistant !== '') {
        semanticExcerpts.ceoLastAssistant = ceoData.lastAssistant
      }
      if (typeof cfoData?.lastAssistant === 'string' && cfoData.lastAssistant !== '') {
        semanticExcerpts.cfoLastAssistant = cfoData.lastAssistant
      }
      checks.push({
        id: 'raw-session-logs',
        ok: ceoOk && cfoOk,
        detail: [
          `ceoOk=${String(ceoOk)} (nonce=${String(ceoNonce)}, turns=${String(ceoTurns)})`,
          `cfoOk=${String(cfoOk)} (nonce=${String(cfoNonce)}, 非终局=${String(cfoNonFinal)}, turns=${String(cfoTurns)})`,
        ].join(' '),
      })
    }
  }

  const canaryHits: string[] = []
  const leftoverDirs: string[] = []
  for (const role of allRoles) {
    const cName = simContainerName(manifest.containerPrefix, role)
    const cScan = execProc('docker', ['exec', cName, 'find', '/data', '/tmp', '-iname', '*sim-canary*'], dockerEnv)
    if (cScan.status !== 0) {
      canaryHits.push(`${cName}:find failed (${String(cScan.status)}): ${cScan.stderr.trim()}`)
    } else if (cScan.stdout.trim() !== '') {
      canaryHits.push(`${cName}:${cScan.stdout.trim()}`)
    }
    if (role !== 'hub') {
      const dScan = execProc(
        'docker',
        [
          'exec', cName, 'sh', '-c',
          'find /data/workspace/.dsh-company/deliverables /data/home/duty-workspace/.dsh-company/deliverables '
            + '-maxdepth 2 -name "$1" 2>/dev/null || true',
          '_',
          manifest.hub.simSlug,
        ],
        dockerEnv,
      )
      if (dScan.stdout.trim() !== '') leftoverDirs.push(`${cName}:${dScan.stdout.trim().replaceAll('\n', ',')}`)
    }
  }
  checks.push({
    id: 'zero-canary-leftover',
    ok: canaryHits.length === 0,
    detail: canaryHits.length === 0 ? `0 *sim-canary* files across ${String(allRoles.length)} containers` : canaryHits.join('; '),
  })
  if (leftoverDirs.length > 0) {
    observations.push(`empty deliverable residue dirs remained: ${leftoverDirs.join(' | ')}`)
  }

  const ok = checks.every(c => c.ok)
  if (options.json) {
    console.log(JSON.stringify({
      ok,
      nonce: manifest.nonce,
      mode: manifest.mode,
      window: { start: windowStart, end: windowEnd },
      checks,
      semanticExcerpts,
      observations,
    }, null, 2))
  } else {
    const lines = [
      `# Deploy Sim Forensic Snapshot (\`${manifest.nonce}\`)`,
      '',
      `- Mode: \`${manifest.mode}\` · Project: \`${manifest.composeProject}\` · Window: \`${windowStart}\` → \`${windowEnd}\``,
      '',
      '| 检查项 | 判定 | 摘要 |',
      '|---|---|---|',
      ...checks.map(c => `| \`${c.id}\` | ${c.ok ? 'PASS' : 'FAIL'} | ${c.detail}${c.excerpt === undefined ? '' : ` (\`${c.excerpt}\`)`} |`),
    ]
    if (Object.keys(semanticExcerpts).length > 0) {
      lines.push('', '## Semantic Excerpts (for Blind Validator review)', '')
      for (const [k, v] of Object.entries(semanticExcerpts)) {
        lines.push(`### ${k}`, '', '```text', v, '```', '')
      }
    }
    if (observations.length > 0) {
      lines.push('## Observations', '')
      for (const obs of observations) lines.push(`- ${obs}`)
      lines.push('')
    }
    lines.push(`VERDICT: ${ok ? 'PASS' : 'FAIL'}`)
    console.log(lines.join('\n'))
  }
  if (!ok) process.exit(1)
}

await main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exit(1)
})
