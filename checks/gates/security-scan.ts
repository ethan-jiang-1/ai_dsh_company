// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { gatePoolWorkerBudget, runWithConcurrency } from '../../tools/lib/core/cpu-budget.ts'
import { errorMessage } from '../../tools/lib/core/window-contract.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── ai-coding-security：AI 写码安全闸门挂载门（security-scan，2026-10-15 立）──────────────
// 负例留证 2026-10-15（实跑，造红→还原→绿）：在扫描面内落一份私钥形状文件
//   （`company-workspace/…/home/.ssh/agent-prod.key`，body = 合成串非真钥）→
//   `FAIL security-scan: a2 …`（a1 亦报 BLOCK）→ 移除 → 绿。两侧各证一支分支真的会红。
//
// 本门禁在 `pnpm verify` 热路径只执行两件事：
//   ① **真扫**：用定案参数组扫 `packages/company-pack/content/`，逐道给结论；
//   ② **指纹**：挂载副本与冻结清单（MANIFEST.json）严格双向比对——防"挂的是旧副本 / 被就地改过 / 塞私货"。
// 44 支 synthetic fixture 判别力自测已于 2026-12-27（S3）迁至 `tests/checks/security-scan-fixtures.test.ts`
// （改 `checks/**` 非 `.md` 即由 `asset-lanes.ts` 路由到 `pnpm test:checks` 执行）。
//
// ⚠ 射程（与挂载件 README「恒过与误漏申报」同读，不许单独引用本门禁）：
//   a2 是字符串/熵分类器、b2 是字符串分类器、b1 是静态文本判定、b3 是**事后**判定器 ⇒ 只
//   **提高成本 + 留痕**，**不宣称防住** M1/K5；三类已知漏检（低熵长密码 / 无头 base64 私钥体 /
//   变量拆分命令名）随件走，不得写成"已覆盖"。本门禁不判个人账号面，也不替人做风险接受（归 CEO）。
//
// 判据是**逐道**的、写死在下方 DECISIONS；**不读聚合总码**。
// 跨仓 tracked 文本的 token URL 窄扫与硬编码凭据赋值窄扫均归 `checks/gates/tracked-secrets.ts`。
const GATES_REL = 'checks/lib/ci-security-gates'
const POLICIES = ['--sources-policy=report', '--fixture-policy=report']
const THRESHOLDS = ['--entropy=3.5', '--minlen=16']
const SCAN_REL = 'packages/company-pack/content'

const GATE_IDS = ['a1', 'a2', 'b1', 'b2', 'b3'] as const
type GateId = (typeof GATE_IDS)[number]

/** accept = 本通道下可接受的码（不属于 accept 也不属于 block ⇒ BROKEN，红）；block = 应拦提交的码。 */
const DECISIONS: Record<GateId, { accept: number[]; block: number[] }> = {
  a1: { accept: [0, 3], block: [2] },
  a2: { accept: [0, 3], block: [2] },
  b1: { accept: [0, 3], block: [2] },
  b2: { accept: [0, 3], block: [2] },
  b3: { accept: [0, 3], block: [2] },
}

interface CallOutcome {
  status: number | null
  stdout: string
  stderr: string
}

type NamedTask = { readonly kind: 'realA1' | 'realRest'; readonly args: string[] }

interface SecurityManifest {
  files?: Record<string, string>
}

/** 与 `git hash-object --no-filters` 等价的原始字节 blob SHA-1（零子进程开销，BUG-407）。 */
function gitBlobSha1(filePath: string): string {
  const buf = readFileSync(filePath)
  return createHash('sha1').update(`blob ${String(buf.length)}\0`).update(buf).digest('hex')
}

function callNode(root: string, args: readonly string[]): Promise<CallOutcome> {
  return new Promise((resolve) => {
    execFile(process.execPath, [...args], { encoding: 'utf8', cwd: root, maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
      const status = error === null ? 0 : (typeof code === 'number' ? code : null)
      resolve({ status, stdout, stderr })
    })
  })
}

export async function run(ctx: GateContext): Promise<void> {
  try {
    await scan(ctx)
  } catch (e) {
    // 抛异常 = 中断整个 runner，后面所有门禁一行都不出（doc-budget 2026-10-09 教训）⇒ 自己接住。
    ctx.fail('security-scan', `内部异常（已 fail-closed，其余门禁照跑）：${errorMessage(e)}`)
  }
}

async function scan({ root, ok, fail }: GateContext): Promise<void> {
  const gates = join(root, GATES_REL)
  const entry = join(gates, 'run-gates.ts')
  const target = join(root, SCAN_REL)
  const problems: string[] = []
  if (!existsSync(entry)) { fail('security-scan', `${GATES_REL}/run-gates.ts 缺失——挂载件与门禁模块必须同 diff 落地`); return }
  if (!existsSync(target)) { fail('security-scan', `扫描面 ${SCAN_REL}/ 不存在（不静默扫空：检出必须带公司盘）`); return }
  const call = (args: readonly string[]): Promise<CallOutcome> => callNode(root, args)
  const gate = (n: string): string => join(gates, n)

  // ① 真扫：受 cpu-budget 约束的有界并发执行 realA1 与 realRest（44 支 fixture 自测见 tests/checks/security-scan-fixtures.test.ts）。
  const tasks: NamedTask[] = [
    { kind: 'realA1', args: [gate('g-a1-cred-reach.ts'), `--target=${target}`, '--max-reachable=0'] },
    { kind: 'realRest', args: [entry, `--target=${target}`, '--only=a2,b1,b2,b3', ...POLICIES, ...THRESHOLDS] },
  ]
  const outcomes = await runWithConcurrency(tasks, gatePoolWorkerBudget(), task => call(task.args))
  const a1 = outcomes[0]
  const rest = outcomes[1]

  if (!rest || rest.status === null) {
    problems.push('真扫：run-gates.ts 异常终止（status=null，拒绝折算为通过）')
  }
  const per: Partial<Record<GateId, number>> = {}
  const perSummary = [...(rest?.stdout ?? '').matchAll(/^SUMMARY .*per_gate=(\S+)/gm)].pop()?.[1] ?? ''
  for (const kv of perSummary.split(',')) {
    const [k, v] = kv.split(':')
    if (k && GATE_IDS.includes(k as GateId)) per[k as GateId] = Number(v)
  }
  if (!a1 || a1.status === null) {
    problems.push('真扫：g-a1-cred-reach.ts 异常终止（status=null，拒绝折算成 3）')
  } else {
    per.a1 = a1.status
  }
  const nonA1 = GATE_IDS.filter(g => g !== 'a1')
  const expectedRestStatus = nonA1.some(g => per[g] !== undefined && DECISIONS[g].block.includes(per[g]))
    ? 2
    : nonA1.some(g => per[g] === 3)
      ? 3
      : 0
  if (rest && rest.status !== null && rest.status !== expectedRestStatus) {
    problems.push(`真扫：run-gates.ts 退出码（status=${String(rest.status)}）与逐门汇总期望（${String(expectedRestStatus)}）不一致`)
  }

  // ② 挂载副本指纹（防"挂的是旧副本/被就地改过/塞私货"；原生 blob SHA-1 替代 34 次 git hash-object 子进程）
  let fingerprint = '未核'
  const manifestPath = join(gates, 'MANIFEST.json')
  if (!existsSync(manifestPath)) {
    problems.push(`缺 ${GATES_REL}/MANIFEST.json——冻结清单是"不留两个真相源"的机械判据，必须随件落地`)
  } else {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as SecurityManifest
    const manifestFiles = manifest.files ?? {}
    const manifestKeys = Object.keys(manifestFiles)
    // BUG-1112：MANIFEST 不得为空对象，且挂载目录全部文件（除 MANIFEST.json 本身）必须与清单严格双向一致。
    const walkDisk = (dir: string, prefix = ''): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const rel = prefix === '' ? entry.name : `${prefix}/${entry.name}`
      const full = join(dir, entry.name)
      if (entry.isDirectory()) return walkDisk(full, rel)
      if (rel === 'MANIFEST.json') return []
      return [rel]
    })
    const onDisk = walkDisk(gates).sort()
    const extras = onDisk.filter(rel => !Object.hasOwn(manifestFiles, rel))
    const drift = Object.entries(manifestFiles).filter(([rel, sha]) => {
      const full = join(gates, rel)
      return !existsSync(full) || gitBlobSha1(full) !== sha
    }).map(([rel]) => rel)
    if (manifestKeys.length === 0) {
      problems.push('挂载清单 MANIFEST.json 的 files 为空对象——拒绝零文件假绿')
    } else if (drift.length > 0 || extras.length > 0) {
      if (drift.length > 0) {
        problems.push(`挂载件与冻结清单漂移（改闸门必须同 diff 抬 MANIFEST 并留痕）：${drift.join(', ')}`)
      }
      if (extras.length > 0) {
        problems.push(`挂载目录含未登记额外文件（严禁绕过清单塞私货）：${extras.join(', ')}`)
      }
    } else {
      fingerprint = `${String(manifestKeys.length)} 件 = 冻结副本`
    }
  }

  // 出口：逐道判定（不读总码）
  const blocked: string[] = []
  for (const g of GATE_IDS) {
    const d = DECISIONS[g]
    const c = per[g]
    if (c === undefined) { problems.push(`未取得 ${g} 读数`); continue }
    if (d.block.includes(c)) blocked.push(`${g}=${String(c)}`)
    else if (!d.accept.includes(c)) {
      problems.push(`读数异常：${g} 退出码 ${String(c)} 不在 accept=${JSON.stringify(d.accept)} 也不在 block=${JSON.stringify(d.block)}`)
    }
  }
  const scannedCount = [...(rest?.stdout ?? '').matchAll(/scanned=(\d+)/g)].pop()?.[1] ?? '-'
  const gateSummary = GATE_IDS.map(g => `${g}:${per[g] !== undefined ? String(per[g]) : '-'}`).join(',')
  const scanLine = `${SCAN_REL} scanned=${scannedCount} 逐道=${gateSummary}`
  const rel = relative(root, gates)
  if (problems.length || blocked.length) {
    for (const p of problems) fail('security-scan', p)
    if (blocked.length) fail('security-scan', `拦提交：${blocked.join(', ')}（真扫 = ${scanLine}；判据逐道，不读总码）`)
    return
  }
  ok(`security-scan（指纹 ${fingerprint}、真扫无拦项：${scanLine}；3 = 覆盖度如实，不等于通过；fixture 自测见 tests/checks/security-scan-fixtures.test.ts）[件 = ${rel}/]`)
}
