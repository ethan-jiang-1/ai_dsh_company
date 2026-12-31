// 状态：常驻
// 结构门禁 runner（装配入口；**清单唯一源 = checks/gates/ 目录**，每门禁一文件——AGENTS.md 与
// dev-loop 只留指针，不复述清单——复述必漂）。
// **本行不写类数与项数**：那是易腐常量，实测写"12 类 / 16 项"后加了 3 道门禁就立刻失真
// （D28：枚举型事实的家 = 实现自己）。要全表就跑一次看 PASS 行——「跑一次看 PASS 行即得全表」
// 的性质不因切分而变。
// 纪律：只报告实际跑过的检查（dev-loop §1）；结构门禁不证明运行行为（testing.md §1）。
// 输出四行语义（2026-12-09 加 WARN；判据与理由住各门禁头注，这里只给读者地图）：
//   PASS = 该门自洽；FAIL = 有硬缺陷（exit 1）；SKIP = 本该有对象但盘上没有（须登记 EXPECTED_SKIPS）；
//   WARN = 自洽但交付/环境面有待办，**必进汇总行**——`ALL PASS` 不等于可以交付，点态权威 = `pnpm release --check`。
// 零裁决 = FAIL：每个被选中的 gate 至少须发一条 PASS/FAIL/SKIP/WARN；没有发任何一条的 gate
//   是空壳/早退（见 `GateSelectionResult.noVerdict`），不能以 `failures.length===0` 冒充全绿。
// 切分（2026-10-14，兑现 2026-10-05 立的触发线「>800 行或 >30 个门禁时，切成 gates/*.ts +
// 本文件做薄 runner」）：每道门禁 = checks/gates/<名>.ts 一个文件，注释与判据逐字随门禁搬走
// （跨门禁共享的常量由后来的门禁 import 先到的门禁模块，如 pin 常量 = tools/lib/core/pin.ts）；
// 本文件只按原分区顺序装配——import 与调用顺序 = 原单文件顺序，PASS 行顺序即证明。
// 历史墓碑（原 §2c-ter，随拆分并入本头注）：
// ── intents 行预算门禁——已随 intents.md 退役拆除（2026-10-04，D34，用户令）────
// 为什么拆：该文件是第三本账（内容 100% 派生自 Note 状态行，_backlog 章程反双记账同款病），
// 且违反上游 no-index 教义（vendor notes README："Do not add a centralized INDEX.md"）——两道规矩
// （行预算 + 窗口冻结）都是在给派生索引续命。退役 = 删掉活表；授权链线索住 Note 状态行。
// 2026-10-09 清扫再删掉月度冻结表（账本身）。依据 = cleanup-round Note 决定 ④。
import { existsSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { lowerProcessPriority } from '../tools/lib/core/cpu-budget.ts'
import { runWithGateCache } from './lib/gate-run-cache.ts'
import type { run as MdUtf8Run } from './gates/md-utf8.ts'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

// ── 单门重跑参数面（2026-12-08；§9 内环：门红了不该被逼全量重跑 56 门）────────────────
// 为什么：`pnpm verify` 是 56 门装配体，任一门红只能整跑；没有窄入口时实施者会退化到
//   「全量重跑 + 二分」或干脆跳过 verify。所有参数都必须 fail-closed：拼错/未知参数直接拒，
//   否则 `--only pack-files`（写成 check 名而非模块 id）会静默跑满 56 门，比不提供更误导。
// 边界：`--only` 的 id = `checks/gates/<id>.ts` 文件名（`--list` 列全），**不是** PASS/FAIL 行里的
//   check 名（一门可发多个 check：如 pack-shape → pack-bundle/pack-compat/pack-engines/pack-files）；
//   失败汇总会直接打印「pnpm verify --only <id>」复制即用。
export interface VerifyArgs {
  readonly only: ReadonlySet<string>
  readonly failFast: boolean
  readonly list: boolean
  readonly verbose: boolean
  readonly noCache: boolean
}

const VERIFY_USAGE = '可用参数：--only <门禁文件 id>（可重复/逗号分隔）、--fail-fast、--list、--verbose、--no-cache'

/** 解析 `pnpm verify` 参数；未知参数与空 `--only` 一律抛错（禁止静默忽略）。 */
export function parseVerifyArgs(argv: readonly string[]): VerifyArgs {
  const only = new Set<string>()
  let failFast = false
  let list = false
  let verbose = false
  let noCache = false
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index] ?? ''
    if (arg === '--list') {
      list = true
      continue
    }
    if (arg === '--fail-fast') {
      failFast = true
      continue
    }
    if (arg === '--verbose') {
      verbose = true
      continue
    }
    if (arg === '--no-cache') {
      noCache = true
      continue
    }
    if (arg === '--only') {
      const value = argv[index + 1]
      if (value === undefined || value.trim() === '' || value.startsWith('--')) {
        throw new Error(`--only 需要一个门禁 id。${VERIFY_USAGE}`)
      }
      if (addOnlyIds(only, value) === 0) throw new Error(`--only 后没有有效门禁 id（只给了分隔符）。${VERIFY_USAGE}`)
      index += 1
      continue
    }
    if (arg.startsWith('--only=')) {
      const value = arg.slice('--only='.length)
      if (value.trim() === '') throw new Error(`--only= 不能为空。${VERIFY_USAGE}`)
      if (addOnlyIds(only, value) === 0) throw new Error(`--only= 后没有有效门禁 id（只给了分隔符）。${VERIFY_USAGE}`)
      continue
    }
    throw new Error(`未知参数 ${arg}。${VERIFY_USAGE}`)
  }
  return { only, failFast, list, verbose, noCache }
}

/** 逗号分隔累加；返回真正加进去的条数（0 = 只见分隔符，调用方必须判错而不是静默跑满）。 */
function addOnlyIds(target: Set<string>, raw: string): number {
  let added = 0
  for (const piece of raw.split(',')) {
    const id = piece.trim()
    if (id === '') continue
    target.add(id)
    added += 1
  }
  return added
}

/** 冷启动前置：在加载依赖 vendor/dsh 解析器的门禁前给出可执行引导，避免裸 MODULE_NOT_FOUND。 */
export function verifyPreflightProblems(targetRoot: string): string[] {
  const vendorPkg = join(targetRoot, 'vendor/dsh/package.json')
  if (!existsSync(vendorPkg)) {
    return ['缺少 vendor/dsh/package.json（子模块未初始化）：请先运行 git submodule update --init（详见 docs/guides/bootstrap.md）']
  }
  const canonicalRoot = realpathSync(targetRoot)
  const insideRoot = (candidate: string): boolean => {
    try {
      const real = realpathSync(candidate)
      return real === canonicalRoot || real.startsWith(`${canonicalRoot}${sep}`)
    } catch {
      return false
    }
  }
  const hasPkg = (pkgPath: string, dep: string): boolean => {
    if (!existsSync(pkgPath)) return false
    try {
      return insideRoot(createRequire(pathToFileURL(pkgPath)).resolve(dep))
    } catch {
      return false
    }
  }
  const uiPkg = join(targetRoot, 'vendor/dsh/packages/client/ui-primitives/package.json')
  const parserDeps = ['mdast-util-from-markdown', 'mdast-util-gfm', 'micromark-extension-gfm']
  const hasParsers = parserDeps.every(dep => hasPkg(vendorPkg, dep) || hasPkg(uiPkg, dep))
  if (!hasPkg(vendorPkg, 'js-yaml') || !hasParsers) {
    return [
      '依赖未就绪（缺少 js-yaml / mdast 解析器）：请先运行 pnpm install && pnpm -C vendor/dsh install --frozen-lockfile --ignore-scripts（详见 docs/guides/bootstrap.md）',
    ]
  }
  return []
}

export interface GateSelectionResult {
  /** 实际跑过的门禁 id（--only 下即选中集；fail-fast 下是前缀）。 */
  readonly ran: readonly string[]
  /** 自己那轮里产出过 FAIL 的门禁 id（顺序 = 执行顺序）。 */
  readonly failed: readonly string[]
  /** 自己那轮没有产出任何 PASS/FAIL/SKIP/WARN 的门禁 id；它们也计入 failed。 */
  readonly noVerdict: readonly string[]
  readonly stoppedByFailFast: string | undefined
}

/**
 * 选中并逐个执行门禁（导出以便用 stub 测 `--fail-fast`，而不是只靠人肉验）。
 * 判定"这门失败了"用失败计数增量，不依赖任何共享可变状态；`Ctx` 泛型避免 runner import gate-local 类型。
 */
export async function runGateSelection<Ctx>(
  gates: ReadonlyArray<readonly [string, { run(ctx: Ctx): void | Promise<void> }]>,
  ctx: Ctx,
  options: { readonly only: ReadonlySet<string>; readonly failFast: boolean; readonly verdictCount: () => number },
  failureCount: () => number,
): Promise<GateSelectionResult> {
  const selected = options.only.size === 0 ? gates : gates.filter(([id]) => options.only.has(id))
  const ran: string[] = []
  const failed: string[] = []
  const noVerdict: string[] = []
  for (const [id, gate] of selected) {
    const before = failureCount()
    const beforeVerdicts = options.verdictCount()
    await gate.run(ctx)
    ran.push(id)
    const emittedNothing = options.verdictCount() === beforeVerdicts
    if (emittedNothing) noVerdict.push(id)
    if (failureCount() > before || emittedNothing) failed.push(id)
    if (options.failFast && failed.length > 0) return { ran, failed, noVerdict, stoppedByFailFast: id }
  }
  return { ran, failed, noVerdict, stoppedByFailFast: undefined }
}

export interface VerifyWarn {
  readonly name: string
  readonly detail: string
}

export interface VerifySummaryInput {
  readonly failures: readonly string[]
  readonly warns: readonly VerifyWarn[]
  readonly skips: ReadonlyArray<{ readonly name: string; readonly reason: string }>
  readonly scopeNote: string
  /** 失败时的单门复跑提示（由调用方从 `selection.failed` 生成，纯函数不碰 IO）。 */
  readonly rerunHints?: readonly string[]
}

export interface VerifySummaryOutput {
  /** 要打印的**完整**输出块（首行 → 复跑提示 → 警告明细）；调用方只许逐行 `console.log`。 */
  readonly lines: readonly string[]
  readonly failed: boolean
}

/**
 * 输出块唯一渲染函数（纯函数，供 `tests/checks/verify-cli.test.ts` 直接断言整段顺序）。
 * 三条不变量：① 有警告时汇总首行必须点名门禁（否则 `ALL PASS` 会被读成可交付）；
 * ② 警告明细必须排在**最后**（读者最后一眼落在缺口上）；③ 失败提示夹在两者之间，不与缺口抢位。
 */
export function formatVerifySummary(summary: VerifySummaryInput): VerifySummaryOutput {
  const skippedNote = summary.skips.length === 0
    ? ''
    : `；${String(summary.skips.length)} 门无对象（${summary.skips.map(entry => entry.name).join(' / ')}）`
  const warnNote = summary.warns.length === 0
    ? ''
    : `；⚠ ${String(summary.warns.length)} 条警告（${summary.warns.map(entry => entry.name).join(' / ')}）——不是通过，见末行`
  const head = summary.failures.length === 0
    ? `\nverify: ALL PASS${summary.scopeNote}${skippedNote}${warnNote}`
    : `\nverify: ${String(summary.failures.length)} FAILURE(S)${summary.scopeNote}${skippedNote}${warnNote}`
  const rerun = summary.failures.length === 0 || (summary.rerunHints ?? []).length === 0
    ? []
    : [`  单门复跑：${(summary.rerunHints ?? []).join(' / ')}`]
  return {
    lines: [head, ...rerun, ...summary.warns.map(entry => `  ⚠ ${entry.name}: ${entry.detail}`)],
    failed: summary.failures.length > 0,
  }
}

async function main(): Promise<void> {
  let args: VerifyArgs
  try {
    args = parseVerifyArgs(process.argv.slice(2))
  } catch (error: unknown) {
    console.error(`verify: ${error instanceof Error ? error.message : String(error)}`)
    process.exit(2)
    return
  }
  const preflight = verifyPreflightProblems(root)
  if (preflight.length > 0) {
    for (const msg of preflight) console.error(`  FAIL verify-preflight: ${msg}`)
    console.error('\nverify: PREFLIGHT FAILED')
    process.exit(1)
  }

  // 惰性装配表（R4-W1）：按 `--only` 仅动态加载选中门禁，避免单门重跑预载全部 56 门。
  // `gate-wiring` 门禁直接校验 `GATE_LOADERS` 每行 `['<id>', () => import('./gates/<id>.ts')]`
  // 与 `checks/gates/` 目录双向相等且 id 与 import 路径逐字同名。
  type GateRunContext = Parameters<typeof MdUtf8Run>[0]
  type GateModule = { run(ctx: GateRunContext): void | Promise<void> }
  const GATE_LOADERS: ReadonlyArray<readonly [string, () => Promise<GateModule>]> = [
    ['md-utf8', () => import('./gates/md-utf8.ts')],
    ['md-links', () => import('./gates/md-links.ts')],
    ['doc-budget', () => import('./gates/doc-budget.ts')],
    ['handbook-budget', () => import('./gates/handbook-budget.ts')],
    ['gitignore-shape', () => import('./gates/gitignore-shape.ts')],
    ['company-skeleton', () => import('./gates/company-skeleton.ts')],
    ['shipped-links', () => import('./gates/shipped-links.ts')],
    ['base-clean', () => import('./gates/base-clean.ts')],
    ['content-single-home', () => import('./gates/content-single-home.ts')],
    ['generic-clean', () => import('./gates/generic-clean.ts')],
    ['content-manifest', () => import('./gates/content-manifest.ts')],
    ['product-type-sources', () => import('./gates/product-type-sources.ts')],
    ['delivery-mode-sources', () => import('./gates/delivery-mode-sources.ts')],
    ['method-contract', () => import('./gates/method-contract.ts')],
    ['pack-content-paths', () => import('./gates/pack-content-paths.ts')],
    ['roster-consistency', () => import('./gates/roster-consistency.ts')],
    ['tests-literals', () => import('./gates/tests-literals.ts')],
    ['seed-integrity', () => import('./gates/seed-integrity.ts')],
    ['doc-taxonomy', () => import('./gates/doc-taxonomy.ts')],
    ['bare-path', () => import('./gates/bare-path.ts')],
    ['layout-block', () => import('./gates/layout-block.ts')],
    ['retired-path', () => import('./gates/retired-path.ts')],
    ['naming-contract', () => import('./gates/naming-contract.ts')],
    ['nav-count-claims', () => import('./gates/nav-count-claims.ts')],
    ['script-triggers', () => import('./gates/script-triggers.ts')],
    ['dist-manual', () => import('./gates/dist-manual.ts')],
    ['presets', () => import('./gates/presets.ts')],
    ['preset-required-config', () => import('./gates/preset-required-config.ts')],
    ['vendor-pin', () => import('./gates/vendor-pin.ts')],
    ['pack-shape', () => import('./gates/pack-shape.ts')],
    ['release-ready', () => import('./gates/release-ready.ts')],
    ['dist-freshness', () => import('./gates/dist-freshness.ts')],
    ['ui-expected-freshness', () => import('./gates/ui-expected-freshness.ts')],
    ['preset-row-deps', () => import('./gates/preset-row-deps.ts')],
    ['client-halves', () => import('./gates/client-halves.ts')],
    ['src-layering', () => import('./gates/src-layering.ts')],
    ['proposals', () => import('./gates/proposals.ts')],
    ['notes-supersession', () => import('./gates/notes-supersession.ts')],
    ['notes-tree', () => import('./gates/notes-tree.ts')],
    ['notes-format', () => import('./gates/notes-format.ts')],
    ['notes-archive-seal', () => import('./gates/notes-archive-seal.ts')],
    ['backlog-liveness', () => import('./gates/backlog-liveness.ts')],
    ['replay-scene-liveness', () => import('./gates/replay-scene-liveness.ts')],
    ['guard-red-record', () => import('./gates/guard-red-record.ts')],
    ['fix-evidence', () => import('./gates/fix-evidence.ts')],
    ['spec-duplicates', () => import('./gates/spec-duplicates.ts')],
    ['command-refs', () => import('./gates/command-refs.ts')],
    ['security-scan', () => import('./gates/security-scan.ts')],
    ['tracked-secrets', () => import('./gates/tracked-secrets.ts')],
    ['tracked-portability', () => import('./gates/tracked-portability.ts')],
    ['script-index', () => import('./gates/script-index.ts')],
    ['dev-product-parity', () => import('./gates/dev-product-parity.ts')],
    ['surface-coverage', () => import('./gates/surface-coverage.ts')],
    ['company-root-carriers', () => import('./gates/company-root-carriers.ts')],
    ['gate-wiring', () => import('./gates/gate-wiring.ts')],
    ['cordis-health', () => import('./gates/cordis-health.ts')],
  ]

  const gateIds = new Set(GATE_LOADERS.map(([id]) => id))
  const unknownIds = [...args.only].filter(id => !gateIds.has(id))
  if (unknownIds.length > 0) {
    console.error(`verify: 未知门禁 id ${unknownIds.join(', ')}（用 pnpm verify --list 查看可用 id）`)
    process.exit(2)
    return
  }
  if (args.list) {
    for (const [id] of GATE_LOADERS) console.log(id)
    return
  }
  lowerProcessPriority()

  const selectedLoaders = args.only.size === 0 ? GATE_LOADERS : GATE_LOADERS.filter(([id]) => args.only.has(id))
  const selected = await Promise.all(selectedLoaders.map(async ([id, load]) => [id, await load()] as const))

  const failures: string[] = []
  // 一个 gate 至少须发一条可读裁决（PASS/FAIL/SKIP/WARN）；否则它可能是空壳/早退，
  // 不能把 failures.length===0 误读成“全绿”。计数与输出函数放在同一处，避免第二本账。
  const verdicts = { count: 0 }
  const ok = (name: string): void => {
    verdicts.count += 1
    console.log(`  PASS ${name}`)
  }
  const fail = (name: string, detail: string): void => {
    verdicts.count += 1
    failures.push(`${name}: ${detail}`)
    console.log(`  FAIL ${name}: ${detail}`)
  }
  // ── 无对象 ≠ 通过（2026-10-27 R3-06）──────────────────────────────────────────────
  // 为什么：回放场景/UI 金样撤出产品仓后，`replay-fixture-freshness` 报「×0 场景 0 处一致」、
  //   `replay-ui-freshness` 在 0 个金样上 PASS——门禁把「没有对象」印成「检查通过」，读者无法区分。
  // 语义：`skip(name, reason)` = 该门禁**本该有对象**但盘上没有；输出独立一行，最终汇总单列，
  //   不混进 PASS。skip 清单必须与 `EXPECTED_SKIPS` 精确一致（新增一个 = 显式改这里），
  //   防止「静默全跳」变成新的假绿（testing.md §3.6 的零 skip 规矩由此适配）。
  const skips: Array<{ name: string; reason: string }> = []
  const skip = (name: string, reason: string): void => {
    verdicts.count += 1
    skips.push({ name, reason })
    console.log(`  SKIP ${name}: ${reason}`)
  }
  const EXPECTED_SKIPS = new Set(['dist-freshness', 'pack-closure'])
  // ── 警告通道（warn，2026-12-09）────────────────────────────────────────────────────
  // 为什么：判据写在各门禁 PASS 行里的 ⚠ 会被 56 行 PASS 淹掉——2026-12-09 L1 接手体检实测：
  //   同一棵树上 `verify: ALL PASS` 与 `release --check` 红同时成立，读者只看见前者，
  //   于是「verify 全绿」被读成「可以发版」。
  // 语义：warn = 门禁自身自洽，但**交付/环境面还有待办**（如 `_dist` 落后源码）。它不是通过，
  //   也不阻断 WIP（`_dist` gitignored、CI 无 `_dist`，硬红会把 pre-push 变成常年红）；
  //   点态发布权威仍是 `pnpm release --check`。与 skip 的区别：skip = 无对象，warn = 有对象但有缺口。
  // 纪律：警告必须出现在最终汇总行（`formatVerifySummary`），只印在中间行 = 等于没提示。
  const warns: Array<{ name: string; detail: string }> = []
  const warn = (name: string, detail: string): void => {
    verdicts.count += 1
    warns.push({ name, detail })
    console.log(`  WARN ${name}: ${detail}`)
  }

  const ctx = { root, ok, fail, skip, warn, verbose: args.verbose, noCache: args.noCache }
  const selection = await runWithGateCache(async () => {
    const securityEntry = selected.find(([id]) => id === 'security-scan')
    const overlapSecurity = !args.failFast && selected.length > 1 && securityEntry !== undefined
    if (!overlapSecurity) {
      return runGateSelection(selected, ctx, { ...args, verdictCount: () => verdicts.count }, () => failures.length)
    }
    const bufferedSec: Array<() => void> = []
    let secError: Error | undefined
    const secPromise = Promise.resolve(securityEntry[1].run({
      ...ctx,
      ok: (message: string) => { bufferedSec.push(() => { ok(message) }) },
      fail: (name: string, detail: string) => { bufferedSec.push(() => { fail(name, detail) }) },
      skip: (name: string, reason: string) => { bufferedSec.push(() => { skip(name, reason) }) },
      warn: (name: string, detail: string) => { bufferedSec.push(() => { warn(name, detail) }) },
    })).catch((err: unknown) => {
      secError = err instanceof Error ? err : new Error(String(err))
    })

    const effective = selected.map(([id, mod]): readonly [string, GateModule] => {
      if (id !== 'security-scan') return [id, mod]
      return ['security-scan', {
        async run() {
          await secPromise
          if (secError !== undefined) throw secError
          for (const emit of bufferedSec) emit()
        },
      }]
    })
    return runGateSelection(effective, ctx, { ...args, verdictCount: () => verdicts.count }, () => failures.length)
  })
  if (selection.stoppedByFailFast !== undefined) {
    console.log(`  --fail-fast：${selection.stoppedByFailFast} 失败即停（已跑 ${String(selection.ran.length)}/${String(selected.length)} 门）`)
  }
  const scopeNote = args.only.size === 0
    ? ''
    : `（--only ${String(selection.ran.length)}/${String(GATE_LOADERS.length)} 门：${[...args.only].join(',')}）`

  const unexpected = skips.filter(entry => !EXPECTED_SKIPS.has(entry.name))
  for (const entry of unexpected) {
    failures.push(`skip ${entry.name}: ${entry.reason}（不在 EXPECTED_SKIPS——新增跳过必须显式登记）`)
  }
  for (const id of selection.noVerdict) {
    const detail = `gate ${id}: 未产出任何 PASS/FAIL/SKIP/WARN（零裁决 gate 不得静默通过；`
      + `在 checks/gates/${id}.ts 的 run() 调 ok/fail 或删除该门）`
    failures.push(`gate-verdict: ${detail}`)
    console.log(`  FAIL gate-verdict: ${detail}`)
  }
  // 单门复跑提示（2026-12-08）：按「失败来自哪个门禁模块」给出复制即用的窄命令，
  // 而不是让实施者自己把 FAIL 行里的 check 名猜成模块 id（pack-files → pack-shape）。
  const summary = formatVerifySummary({
    failures,
    warns,
    skips,
    scopeNote,
    rerunHints: selection.failed.map(id => `pnpm verify --only ${id}`),
  })
  // 单一渲染点：输出块已按「首行 → 复跑 → 警告明细」排好序，这里只逐行打印。
  for (const line of summary.lines) console.log(line)
  process.exit(summary.failed ? 1 : 0)
}

const entryArg = process.argv[1]
if (entryArg !== undefined && realpathSync(entryArg) === realpathSync(fileURLToPath(import.meta.url))) {
  await main()
}
