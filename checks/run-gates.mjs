#!/usr/bin/env node
// 状态：常驻
// 结构门禁 runner（装配入口；**清单唯一源 = checks/gates/ 目录**，每门禁一文件——AGENTS.md 与
// dev-loop 只留指针，不复述清单——复述必漂）。
// **本行不写类数与项数**：那是易腐常量，实测写"12 类 / 16 项"后加了 3 道门禁就立刻失真
// （D28：枚举型事实的家 = 实现自己）。要全表就跑一次看 PASS 行——「跑一次看 PASS 行即得全表」
// 的性质不因切分而变。
// 纪律：只报告实际跑过的检查（dev-loop §1）；结构门禁不证明运行行为（testing.md §1）。
// 切分（2026-10-14，兑现 2026-10-05 立的触发线「>800 行或 >30 个门禁时，切成 gates/*.mjs +
// 本文件做薄 runner」）：每道门禁 = checks/gates/<名>.mjs 一个文件，注释与判据逐字随门禁搬走
// （跨门禁共享的常量由后来的门禁 import 先到的门禁模块，如 pin 常量 = tools/lib/core/pin.mjs）；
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

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')

/** 冷启动前置：在加载依赖 vendor/dsh 解析器的门禁前给出可执行引导，避免裸 MODULE_NOT_FOUND。 */
export function verifyPreflightProblems(targetRoot) {
  const vendorPkg = join(targetRoot, 'vendor/dsh/package.json')
  if (!existsSync(vendorPkg)) {
    return ['缺少 vendor/dsh/package.json（子模块未初始化）：请先运行 git submodule update --init（详见 docs/guides/bootstrap.md）']
  }
  const canonicalRoot = realpathSync(targetRoot)
  const insideRoot = (candidate) => {
    try {
      const real = realpathSync(candidate)
      return real === canonicalRoot || real.startsWith(`${canonicalRoot}${sep}`)
    } catch {
      return false
    }
  }
  const hasPkg = (pkgPath, dep) => {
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
    return ['依赖未就绪（缺少 js-yaml / mdast 解析器）：请先运行 pnpm install && pnpm -C vendor/dsh install --frozen-lockfile --ignore-scripts（详见 docs/guides/bootstrap.md）']
  }
  return []
}

async function main() {
  const preflight = verifyPreflightProblems(root)
  if (preflight.length > 0) {
    for (const msg of preflight) console.error(`  FAIL verify-preflight: ${msg}`)
    console.error('\nverify: PREFLIGHT FAILED')
    process.exit(1)
  }

  const [
    mdUtf8, mdLinks, docBudget, handbookBudget, runBundleClean, noTrackedIgnored, trackedFileSize,
    gitignoreShape, companySkeleton, shippedLinks, baseClean, contentSingleHome, genericClean,
    contentManifest, productTypeSources, deliveryModeSources, methodContract, packContentPaths,
    rosterConsistency, testsLiterals, seedIntegrity, ledgerParticipation, docTaxonomy,
    snapshotsBudget, barePath, layoutBlock, retiredPath, navEnumeration, namingContract, navCountClaims,
    pinCurrency, scriptTriggers, scriptStatus, distManual, scriptPort, presets, presetRequiredConfig,
    vendorPin, packageManagerParity, packShape, releaseReady, distFreshness, uiGoldenFreshness,
    presetRowDeps, clientHalves, srcLayering, proposals, notesSupersession, notesTree, notesFormat,
    notesArchiveSeal, backlogLiveness, replaySceneLiveness, snapshotIndex, guardRedRecord, fixEvidence,
    specDuplicates, linkDebt, retiredClaims, commandRefs, readmeManualCommands, securityScan,
    trackedToken, trackedSecrets, trackedPortability, scriptIndex, devProductParity, surfaceCoverage,
    replayFixtureFreshness, gateWiring, companyRootCarriers, charterEntry,
  ] = await Promise.all([
    import('./gates/md-utf8.mjs'),
    import('./gates/md-links.mjs'),
    import('./gates/doc-budget.mjs'),
    import('./gates/handbook-budget.mjs'),
    import('./gates/run-bundle-clean.mjs'),
    import('./gates/no-tracked-ignored.mjs'),
    import('./gates/tracked-file-size.mjs'),
    import('./gates/gitignore-shape.mjs'),
    import('./gates/company-skeleton.mjs'),
    import('./gates/shipped-links.mjs'),
    import('./gates/base-clean.mjs'),
    import('./gates/content-single-home.mjs'),
    import('./gates/generic-clean.mjs'),
    import('./gates/content-manifest.mjs'),
    import('./gates/product-type-sources.mjs'),
    import('./gates/delivery-mode-sources.mjs'),
    import('./gates/method-contract.mjs'),
    import('./gates/pack-content-paths.mjs'),
    import('./gates/roster-consistency.mjs'),
    import('./gates/tests-literals.mjs'),
    import('./gates/seed-integrity.mjs'),
    import('./gates/ledger-participation.mjs'),
    import('./gates/doc-taxonomy.mjs'),
    import('./gates/snapshots-budget.mjs'),
    import('./gates/bare-path.mjs'),
    import('./gates/layout-block.mjs'),
    import('./gates/retired-path.mjs'),
    import('./gates/nav-enumeration.mjs'),
    import('./gates/naming-contract.mjs'),
    import('./gates/nav-count-claims.mjs'),
    import('./gates/pin-currency.mjs'),
    import('./gates/script-triggers.mjs'),
    import('./gates/script-status.mjs'),
    import('./gates/dist-manual.mjs'),
    import('./gates/script-port.mjs'),
    import('./gates/presets.mjs'),
    import('./gates/preset-required-config.mjs'),
    import('./gates/vendor-pin.mjs'),
    import('./gates/package-manager-parity.mjs'),
    import('./gates/pack-shape.mjs'),
    import('./gates/release-ready.mjs'),
    import('./gates/dist-freshness.mjs'),
    import('./gates/ui-expected-freshness.mjs'),
    import('./gates/preset-row-deps.mjs'),
    import('./gates/client-halves.mjs'),
    import('./gates/src-layering.mjs'),
    import('./gates/proposals.mjs'),
    import('./gates/notes-supersession.mjs'),
    import('./gates/notes-tree.mjs'),
    import('./gates/notes-format.mjs'),
    import('./gates/notes-archive-seal.mjs'),
    import('./gates/backlog-liveness.mjs'),
    import('./gates/replay-scene-liveness.mjs'),
    import('./gates/snapshot-index.mjs'),
    import('./gates/guard-red-record.mjs'),
    import('./gates/fix-evidence.mjs'),
    import('./gates/spec-duplicates.mjs'),
    import('./gates/link-debt.mjs'),
    import('./gates/retired-claims.mjs'),
    import('./gates/command-refs.mjs'),
    import('./gates/readme-manual-commands.mjs'),
    import('./gates/security-scan.mjs'),
    import('./gates/tracked-token.mjs'),
    import('./gates/tracked-secrets.mjs'),
    import('./gates/tracked-portability.mjs'),
    import('./gates/script-index.mjs'),
    import('./gates/dev-product-parity.mjs'),
    import('./gates/surface-coverage.mjs'),
    import('./gates/replay-fixture-freshness.mjs'),
    import('./gates/gate-wiring.mjs'),
    import('./gates/company-root-carriers.mjs'),
    import('./gates/charter-entry.mjs'),
  ])

  const failures = []
  const ok = (name) => console.log(`  PASS ${name}`)
  const fail = (name, detail) => { failures.push(`${name}: ${detail}`); console.log(`  FAIL ${name}: ${detail}`) }
  // ── 无对象 ≠ 通过（2026-10-27 R3-06）──────────────────────────────────────────────
  // 为什么：回放场景/UI 金样撤出产品仓后，`replay-fixture-freshness` 报「×0 场景 0 处一致」、
  //   `replay-ui-freshness` 在 0 个金样上 PASS——门禁把「没有对象」印成「检查通过」，读者无法区分。
  // 语义：`skip(name, reason)` = 该门禁**本该有对象**但盘上没有；输出独立一行，最终汇总单列，
  //   不混进 PASS。skip 清单必须与 `EXPECTED_SKIPS` 精确一致（新增一个 = 显式改这里），
  //   防止「静默全跳」变成新的假绿（testing.md §3.6 的零 skip 规矩由此适配）。
  const skips = []
  const skip = (name, reason) => { skips.push({ name, reason }); console.log(`  SKIP ${name}: ${reason}`) }
  const EXPECTED_SKIPS = new Set(['dist-freshness'])

  const ctx = { root, ok, fail, skip }
  mdUtf8.run(ctx)
  mdLinks.run(ctx)
  docBudget.run(ctx)
  handbookBudget.run(ctx)
  runBundleClean.run(ctx)
  noTrackedIgnored.run(ctx)
  trackedFileSize.run(ctx)
  gitignoreShape.run(ctx)
  companySkeleton.run(ctx)
  shippedLinks.run(ctx)
  baseClean.run(ctx)
  contentSingleHome.run(ctx)
  genericClean.run(ctx)
  contentManifest.run(ctx)
  productTypeSources.run(ctx)
  deliveryModeSources.run(ctx)
  methodContract.run(ctx)
  packContentPaths.run(ctx)
  rosterConsistency.run(ctx)
  testsLiterals.run(ctx)
  seedIntegrity.run(ctx)
  ledgerParticipation.run(ctx)
  docTaxonomy.run(ctx)
  charterEntry.run(ctx)
  snapshotsBudget.run(ctx)
  barePath.run(ctx)
  layoutBlock.run(ctx)
  retiredPath.run(ctx)
  navEnumeration.run(ctx)
  namingContract.run(ctx)
  navCountClaims.run(ctx)
  pinCurrency.run(ctx)
  scriptTriggers.run(ctx)
  scriptStatus.run(ctx)
  distManual.run(ctx)
  scriptPort.run(ctx)
  presets.run(ctx)
  presetRequiredConfig.run(ctx)
  vendorPin.run(ctx)
  packageManagerParity.run(ctx)
  packShape.run(ctx)
  releaseReady.run(ctx)
  distFreshness.run(ctx)
  uiGoldenFreshness.run(ctx)
  presetRowDeps.run(ctx)
  clientHalves.run(ctx)
  srcLayering.run(ctx)
  proposals.run(ctx)
  notesSupersession.run(ctx)
  notesTree.run(ctx)
  notesFormat.run(ctx)
  notesArchiveSeal.run(ctx)
  backlogLiveness.run(ctx)
  replaySceneLiveness.run(ctx)
  snapshotIndex.run(ctx)
  guardRedRecord.run(ctx)
  fixEvidence.run(ctx)
  specDuplicates.run(ctx)
  linkDebt.run(ctx)
  retiredClaims.run(ctx)
  commandRefs.run(ctx)
  readmeManualCommands.run(ctx)
  await securityScan.run(ctx)
  trackedToken.run(ctx)
  trackedSecrets.run(ctx)
  trackedPortability.run(ctx)
  scriptIndex.run(ctx)
  devProductParity.run(ctx)
  surfaceCoverage.run(ctx)
  replayFixtureFreshness.run(ctx)
  companyRootCarriers.run(ctx)
  gateWiring.run(ctx)

  const unexpected = skips.filter(entry => !EXPECTED_SKIPS.has(entry.name))
  for (const entry of unexpected) failures.push(`skip ${entry.name}: ${entry.reason}（不在 EXPECTED_SKIPS——新增跳过必须显式登记）`)
  const skippedNote = skips.length === 0 ? '' : `；${String(skips.length)} 门无对象（${skips.map(entry => entry.name).join(' / ')}）`
  console.log(failures.length === 0
    ? `\nverify: ALL PASS${skippedNote}`
    : `\nverify: ${String(failures.length)} FAILURE(S)`)
  process.exit(failures.length === 0 ? 0 : 1)
}

const entryArg = process.argv[1]
if (entryArg !== undefined && realpathSync(entryArg) === realpathSync(fileURLToPath(import.meta.url))) {
  await main()
}
