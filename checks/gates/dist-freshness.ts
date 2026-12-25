// 状态：常驻（门禁模块，由 run-gates.ts 装配；跑法 = pnpm verify）
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { releasePipelineFingerprint, sourceFingerprint } from '../../tools/lib/core/pack-source.ts'
import { errorMessage, unknownText } from '../../tools/lib/core/window-contract.ts'
import type { GateContext } from './lib/worktree-files.ts'

// ── 3b. 交付产物新鲜度（dist-freshness，2026-10-27 立，六维提分 D4）───────────────
// 为什么：2026-10-27 收口时 `_dist` 三处不一致——tarball 0.3.14（20:30 生成）、
//   `release-manifest.json` 记 0.3.10、`package.json` 0.3.14，`pnpm release --check` 直接红；
//   而 verify 全绿（没有任何门禁看交付面）。这类「交付物与版本记录漂移」正是 D4 的腐化形态。
// 规则：`_dist/release-manifest.json` 在场时校验（版本 == package、artifact sha 与 tgz 一致、
//   manual sha 一致）；**不在场 → SKIP**（`_dist` 整树 gitignored，CI/fresh clone 常态）。
// 边界：证明「记录与产物自洽」+「产物包含源码声明的全部 patch」（2026-11-10 补：stale tarball
//   自身 10 条 patch 全在，但比源码少 quality-loop 两档——只看产物内部会假绿，必须 source→artifact）；
//   产物与**当前源码/发布管线**不同代时发 **WARN**（2026-12-09 从 PASS 行里的 ⚠ 升级：
//   PASS 行里的警示会被其余 71 行淹掉，实测同一棵树上 `verify` 全绿与 `release --check` 红并存）。
//   两条轴都要判：`sourceFingerprint`（包源）与 `pipelineFingerprint`（sanitizer/export-dist/手册模板/
//   市场索引）——只判源码轴会让「只改发布管线」的暖树继续全绿，与 `release --check` 的判据分叉。
//   **字段缺失 = 无法判定**（不是同代）：旧记录/手改 manifest 一律进 WARN，绝不印「同代」的绿。
//   仍不判红：`_dist/` gitignored、CI 无 `_dist`，硬红会把每次源码 WIP 的 pre-push 变成常年红
//   （否决理由见 notes/implemented/process/2026-12-03-twelve-dim-drift-prevention.md 备选方案）。
//   发版硬阻断仍归 `release --check`（点态：只对 --stamp 的 commit 成立）。
// 负例留证 2026-10-27：把 manifest 的 version 临时改回 0.3.10 → 红（见下方 fail 文案）；删 manifest → SKIP。
// 负例留证 2026-11-10：`_dist/0.9.0.tgz` 与源码 12 条 patch 对照 → 红（缺 quality-loop-producer/verifier）。
// 负例留证 2026-12-09（真树 + 夹具两路）：源码改动后 `_dist` 未重打的暖树跑 `--only dist-freshness`
//   → `WARN dist-freshness: RELEASE NOT READY：…（sourceFingerprint …≠…）…`，`release --prepare` 后无警告；
//   夹具三路（`tests/checks/gates-negative.test.ts`）：缺 `sourceFingerprint` / 缺 `pipelineFingerprint` /
//   管线指纹漂移都必须 WARN（**不得**印「同代」），宿主无 `warn` 接口时同条件判红。
interface DistManifestShape {
  readonly version?: unknown
  readonly sourceFingerprint?: unknown
  readonly pipelineFingerprint?: unknown
  readonly artifact?: {
    readonly file?: unknown
    readonly sha256?: unknown
    readonly manual?: unknown
    readonly manualSha256?: unknown
  } | null
}

interface PackBundleShape {
  readonly version?: unknown
  readonly dsh?: { readonly bundle?: { readonly patch?: unknown } }
}

// 负例留证 2026-12-25：tarball 在场而 `_dist/release-manifest.json` 被删/未生成 → 旧逻辑 skip 成绿；
//   现在必须 FAIL 并指向 `pnpm release --prepare`（fresh clone 只有 tracked 安装手册 → 仍 skip，不得误杀 CI）。
export function run({ root, ok, fail, skip, warn }: GateContext): void {
  const manifestPath = join(root, '_dist', 'release-manifest.json')
  if (!existsSync(manifestPath)) {
    const distDir = join(root, '_dist')
    const localArtifacts = existsSync(distDir)
      ? readdirSync(distDir).filter(name => /\.tgz(?:\.sha256)?$/.test(name))
      : []
    if (localArtifacts.length > 0) {
      fail(
        'dist-freshness',
        `_dist 有发布物（${localArtifacts.join('、')}）但缺 release-manifest.json——这是 partial 状态，不能 skip；`
        + '先跑 `pnpm release --prepare --force` 重新生成 manifest 与 tarball'
        + '（或删掉同版 tgz 后跑 `pnpm release --prepare`；`--verify` 只读 manifest，不能补建）。'
        + 'fresh clone 只带 tracked 安装手册、没有 tgz，仍按未发布准备 skip。',
      )
      return
    }
    skip?.('dist-freshness', '无 _dist/release-manifest.json（未做发布准备；CI/fresh clone 常态）')
    return
  }
  let manifest: DistManifestShape
  try {
    manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as DistManifestShape
  } catch (error: unknown) {
    fail('dist-freshness', `${manifestPath} 不可解析：${errorMessage(error)}（特殊：手改坏了交付记录）`)
    return
  }
  const pack = JSON.parse(readFileSync(join(root, 'packages/company-pack/package.json'), 'utf8')) as PackBundleShape
  const packVersion = unknownText(pack.version)
  const problems: string[] = []
  if (manifest.version !== packVersion) {
    problems.push(`manifest 版本 ${unknownText(manifest.version)} ≠ package ${packVersion}（改了内容没 bump/没重跑 --prepare，或交付记录过期）`)
  }
  const artifact = manifest.artifact ?? {}
  const tgzName = typeof artifact.file === 'string' ? artifact.file : ''
  const tgzPath = join(root, '_dist', tgzName)
  if (tgzName === '' || !existsSync(tgzPath)) {
    problems.push(`manifest 指的 tarball 不在盘上：${tgzName === '' ? '(缺 artifact.file)' : tgzName}——重跑 release --prepare`)
  } else {
    const actual = createHash('sha256').update(readFileSync(tgzPath)).digest('hex')
    if (artifact.sha256 !== actual) {
      problems.push(
        `${tgzName} 的 sha256 与 manifest 不一致（${unknownText(artifact.sha256).slice(0, 8)}… vs ${actual.slice(0, 8)}…）`
        + '——产物被替换或记录过期',
      )
    }
    try {
      const sourcePatch = pack.dsh?.bundle?.patch
      const artifactManifest = JSON.parse(
        execFileSync('tar', ['-xzOf', tgzPath, 'package/package.json'], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }),
      ) as PackBundleShape
      const artifactPatch = artifactManifest.dsh?.bundle?.patch ?? []
      if (!Array.isArray(sourcePatch)) {
        problems.push('源码 package.json 缺 dsh.bundle.patch 数组')
      } else {
        if (JSON.stringify(sourcePatch) !== JSON.stringify(artifactPatch)) {
          problems.push(
            `tarball 的 dsh.bundle.patch 与源码不一致（源码 ${String(sourcePatch.length)} 条`
            + ` / 产物 ${Array.isArray(artifactPatch) ? String(artifactPatch.length) : '?'} 条）——重跑 release --prepare`,
          )
        }
        const entries = new Set(execFileSync('tar', ['-tzf', tgzPath], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }).split('\n'))
        const missing = sourcePatch
          .filter((rel): rel is string => typeof rel === 'string')
          .filter(rel => !entries.has(`package/${rel.replace(/^\.\//, '')}`))
        if (missing.length > 0) problems.push(`tarball 缺源码声明的 patch：${missing.join('、')}`)
      }
    } catch (error: unknown) {
      problems.push(`tarball 的 patch 清单不可核（${errorMessage(error)}）`)
    }
  }
  const manualName = typeof artifact.manual === 'string' ? artifact.manual : ''
  const manualSha = typeof artifact.manualSha256 === 'string' ? artifact.manualSha256 : ''
  // BUG-923：manual 与 manualSha256 必须成对出现——任一在场就要求两者齐备并校验（缺字段 = 无法判定，不是同代）。
  if (manualName !== '' || manualSha !== '') {
    if (manualName === '' || manualSha === '') {
      problems.push('manifest 的 artifact.manual 与 manualSha256 必须成对出现（缺字段 = 无法判定，不是同代）')
    } else {
      const manualPath = join(root, '_dist', manualName)
      if (!existsSync(manualPath)) problems.push(`manifest 指的手册不在盘上：${manualName}`)
      else {
        const actual = createHash('sha256').update(readFileSync(manualPath)).digest('hex')
        if (manualSha !== actual) problems.push(`${manualName} 的 sha256 与 manifest 不一致——手册与 tarball 不同代`)
      }
    }
  }
  if (problems.length > 0) {
    fail('dist-freshness', problems.join('；'))
    return
  }
  // 两道指纹都判（2026-12-09 盲审 B2）：`release --check` 的漂移判据是**两条轴**——包源与发布管线
  // （sanitizer/export-dist/手册模板/市场索引）。只看源码轴会让「只改了发布管线」的暖树继续全绿，
  // 而这正是本门禁要消灭的「verify 绿、release 红」同型病。缺字段 = **无法判定**，不是同代。
  const manifestFp = typeof manifest.sourceFingerprint === 'string' ? manifest.sourceFingerprint : undefined
  const manifestPipeline = typeof manifest.pipelineFingerprint === 'string' ? manifest.pipelineFingerprint : undefined
  const headFp = sourceFingerprint(join(root, 'packages/company-pack'))
  const headPipeline = releasePipelineFingerprint(root)
  const drift: string[] = []
  if (manifestFp === undefined) drift.push('manifest 缺 sourceFingerprint（旧记录或手改）——无法判定是否同代')
  else if (manifestFp !== headFp) drift.push(`sourceFingerprint ${manifestFp.slice(0, 8)}≠当前源码 ${headFp.slice(0, 8)}`)
  if (manifestPipeline === undefined) drift.push('manifest 缺 pipelineFingerprint（旧记录或手改）——无法判定发布管线是否同代')
  else if (manifestPipeline !== headPipeline) {
    drift.push(`pipelineFingerprint ${manifestPipeline.slice(0, 8)}≠当前发布管线 ${headPipeline.slice(0, 8)}`)
  }
  if (drift.length === 0) {
    ok(`dist-freshness（${packVersion}；${manualName === '' ? '无手册记录' : 'tarball/manual sha 与 manifest 一致'}；与当前源码+发布管线同代；可发布性看 release --check）`)
    return
  }
  const detail = `RELEASE NOT READY：_dist 产物落后（${drift.join('；')}）`
    + '——发版前跑 pnpm release --prepare；点态权威 = pnpm release --check'
  // 一条门禁只发一种行（盲审 S1）：先 PASS 后 FAIL 会自相矛盾，grep `PASS dist-freshness` 的日志会被骗。
  if (warn === undefined) {
    // 接口缺席 = 警示无处可见。宁可红，也不能让「_dist 已过期」变成一行绿。
    fail('dist-freshness', detail)
    return
  }
  warn('dist-freshness', detail)
}
