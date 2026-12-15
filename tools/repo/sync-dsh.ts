#!/usr/bin/env node
// 状态：常驻
// 何时跑：升 pin 前/后的簿记核对（默认只读检查）；`--pin <tag>` 走完整程序（成本与合同唯一见 docs/contracts/release.md）。
// 认证档（不进 pnpm test）：检查模式只读；--pin 在验证候选后发布簿记/兼容矩阵。
// 失败恢复受控元数据和原 HEAD，不 reset/clean。依赖和 ignored 构建产物不在回滚范围。
// 人审证据只作声明校验，不声称脚本能语义审计流程合同。完整合同见 docs/contracts/release.md。
import { readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
import {
  plainNodeEnv,
  releaseProcesses,
  type ReleaseProcessJobOptions,
  type ReleaseProcessSupervisor,
} from '../drivers/release-process.ts'
import { pnpmIsolationEnv } from '../lib/core/dev-install.ts'
import { repositoryRoot as ROOT } from '../lib/core/repository-layout.ts'
import { requireDevHome } from '../lib/core/runtime-home.ts'
import { assertProcessReview, pinTransaction, replaceOne } from '../lib/release/pin-transaction.ts'

interface CompatTagsShape {
  dshReleases?: unknown
  [key: string]: unknown
}

interface ReviewEvidenceShape {
  readonly toSha?: unknown
  readonly reviewedBy?: unknown
  readonly reviewedAt?: unknown
}

const PIN_CHANNEL_PATTERN = /^dsh-v\d+\.\d+\.\d+(?:-rc\.\d+)?$/
const VENDOR = join(ROOT, 'vendor/dsh')
const args = process.argv.slice(2)
let processes: ReleaseProcessSupervisor | undefined
try {
  const pinAt = args.indexOf('--pin')
  const reviewAt = args.indexOf('--process-review')
  const stagedAt = args.indexOf('--staged')
  const staged = stagedAt >= 0
  const pin = pinAt < 0 ? undefined : args[pinAt + 1]
  if (args.length > 0 && (
    pinAt !== 0
    || reviewAt !== 2
    || (staged && stagedAt !== 4)
    || args.length !== (staged ? 5 : 4)
    || !/^[\w][\w.-]*$/.test(pin ?? '')
  )) {
    throw new Error('用法：sync-dsh.ts [--pin <tag> --process-review <repo-relative.json> [--staged]]')
  }
  if (pin !== undefined && !PIN_CHANNEL_PATTERN.test(pin)) {
    throw new Error(`升 pin 渠道只认 RC 或正式版（dsh-v<x.y.z>[-rc.<n>]）；alpha/beta 及非标准 tag 一律禁止：${pin}`)
  }
  const home = pin === undefined ? undefined : requireDevHome('sync-dsh')
  const homeEnv: NodeJS.ProcessEnv = home === undefined
    ? {}
    : {
      DSH_HOME: home,
      ...pnpmIsolationEnv({
        storeDir: join(ROOT, '.pnpm-store'),
        cacheDir: join(home, 'cache/pnpm'),
        npmCacheDir: join(home, 'tmp/npm-cache'),
        verifyDepsBeforeRun: false,
      }),
    }
  const env = plainNodeEnv({ ...process.env, ...homeEnv })
  const supervisor = releaseProcesses({ cwd: ROOT, env })
  processes = supervisor
  const run = (cmd: string, argv: readonly string[], options?: ReleaseProcessJobOptions): Promise<string> =>
    supervisor.run(cmd, argv, options)
  const gitVendor = async (argv: readonly string[]): Promise<string> => (await run('git', ['-C', VENDOR, ...argv])).trim()
  const verifyPath = join(ROOT, 'tools/lib/core/pin.ts')
  const agentsPath = join(ROOT, 'AGENTS.md')
  const compatPath = join(ROOT, 'tools/lib/core/compat-tags.json')
  const lockPath = join(ROOT, 'pnpm-lock.yaml')
  const verifyText = readFileSync(verifyPath, 'utf8')
  const agentsText = readFileSync(agentsPath, 'utf8')
  const compat = JSON.parse(readFileSync(compatPath, 'utf8')) as CompatTagsShape
  const v = {
    tag: /const expectedTag = '([^']+)'/.exec(verifyText)?.[1],
    sha: /const expectedSha = '([0-9a-f]{40})'/.exec(verifyText)?.[1],
  }
  const a = /当前钉住：tag `([^`]+)` = `([0-9a-f]{40})`/.exec(agentsText)
  const matrix = compat.dshReleases
  const head = await gitVendor(['rev-parse', 'HEAD'])
  const problems: string[] = []
  if (v.sha !== head) problems.push(`pin.ts SHA ${String(v.sha)} ≠ HEAD ${head}`)
  if (a?.[2] !== head) problems.push(`AGENTS.md SHA ${String(a?.[2])} ≠ HEAD ${head}`)
  if (v.tag === undefined || v.tag === '' || a?.[1] !== v.tag) problems.push('pin.ts 与 AGENTS.md tag 缺失或不一致')
  if (!Array.isArray(matrix) || !matrix.includes(v.tag)) problems.push(`兼容矩阵缺当前 tag ${String(v.tag)}`)
  if (problems.length > 0) throw new Error(`簿记漂移：\n  ${problems.join('\n  ')}`)
  if (pin === undefined) {
    console.log(
      `sync-dsh: 簿记一致（${String(v.tag)} @ ${head.slice(0, 8)}；`
      + `矩阵 ${String((matrix as unknown[]).length)} 列；未做流程语义审计）`,
    )
    console.log('sync-dsh: 升 pin 对齐复核清单 = vendor/dsh/packages/client/tsdown.client.ts（externals/CSS）与 snapshots/ 契约')
  } else {
    const dirtyVendor = await gitVendor(['status', '--porcelain'])
    if (dirtyVendor !== '') throw new Error(`vendor/dsh 工作树不干净：\n${dirtyVendor}`)
    const dirtyRepo = (await run('git', ['status', '--porcelain'])).trim()
    if (dirtyRepo !== '') throw new Error(`仓库工作树不干净；不覆盖用户改动：\n${dirtyRepo.slice(0, 500)}`)
    const reviewArg = args[reviewAt + 1]
    if (reviewArg === undefined || reviewArg === '') throw new Error('process-review 路径缺失')
    const reviewPath = realpathSync(resolve(ROOT, reviewArg))
    const reviewRel = relative(ROOT, reviewPath)
    if (isAbsolute(reviewRel) || reviewRel.startsWith('..')) throw new Error('process-review 必须在仓库内')
    await run('git', ['ls-files', '--error-unmatch', '--', reviewRel])
    const review = JSON.parse(readFileSync(reviewPath, 'utf8')) as ReviewEvidenceShape
    // Reject absent evidence before network or checkout; exact candidate SHA is checked below.
    assertProcessReview(review, head, typeof review.toSha === 'string' ? review.toSha : '')
    if (typeof review.toSha !== 'string' || !/^[0-9a-f]{40}$/.test(review.toSha)) {
      throw new Error('process-review toSha 必须为完整 SHA')
    }
    if (staged) {
      // 跨破坏性版本时旧树静态门禁（script-index/cordis-health）与候选适配互斥：经用户显式授权后，
      // 本旗标只跳过旧 pin 预检；干净双树、人审证据、候选 checkout/install/build/test/release-smoke
      // 与写入簿记后的最终 verify 全部保留。
      console.log('staged：跳过旧 pin verify（候选 checkout 后仍执行测试、release-smoke 与最终 verify）')
    } else {
      await run('pnpm', ['verify'])
    }
    console.log(`① fetch 候选 tag ${pin}（尚未写入兼容矩阵）`)
    await gitVendor(['fetch', '--tags', 'origin'])
    const newSha = await gitVendor(['rev-parse', '--verify', `refs/tags/${pin}^{commit}`])
    assertProcessReview(review, head, newSha)
    if (newSha === head) throw new Error('候选与当前 SHA 相同；未进行升 pin')
    console.log(
      `人审声明：${String(review.reviewedBy)} / ${String(review.reviewedAt)} / ${reviewRel}；`
      + '仅校验声明字段与 SHA，不是脚本语义审计',
    )
    const oldRef = await gitVendor(['rev-parse', '--abbrev-ref', 'HEAD'])
    const nextCompat = structuredClone(compat)
    nextCompat.dshReleases = [...new Set([...(matrix as unknown[]), pin])]
    const nextPinContent = replaceOne(
      replaceOne(verifyText, /const expectedTag = '[^']+'/, `const expectedTag = '${pin}'`),
      /const expectedSha = '[0-9a-f]{40}'/,
      `const expectedSha = '${newSha}'`,
    )
    const updates = [
      { path: verifyPath, content: nextPinContent },
      { path: agentsPath, content: replaceOne(agentsText, /当前钉住：tag `[^`]+` = `[0-9a-f]{40}`/, `当前钉住：tag \`${pin}\` = \`${newSha}\``) },
      { path: compatPath, content: `${JSON.stringify(nextCompat, null, 2)}\n` },
    ]
    let checkoutAttempted = false
    await pinTransaction({
      updates,
      observedPaths: [lockPath],
      publishBeforeValidate: staged,
      async validate({ observe }) {
        checkoutAttempted = true
        await gitVendor(['checkout', '--detach', newSha])
        console.log('② 安装候选依赖；候选 metadata 仍只在内存')
        try { await run('pnpm', ['install'], { timeoutMs: 180_000 }) } finally { observe(lockPath) }
        console.log('③ vendor 自有依赖（vendor lockfile，不沿用根 workspace 的解析漂移）')
        await run('pnpm', ['install', '--frozen-lockfile', '--ignore-scripts'], { cwd: VENDOR, timeoutMs: 180_000 })
        console.log('④ vendor 自有 build（确保新 pin 不借用旧产物）')
        await run('pnpm', ['run', 'build'], { cwd: VENDOR, timeoutMs: 600_000 })
        console.log('⑤ test + release-smoke（真实 built CLI / tarball 安装）')
        await run('pnpm', ['test'], { timeoutMs: 120_000 })
        const smokeOutput = await run(
          process.execPath,
          ['--import', 'tsx/esm', join(ROOT, 'checks/lanes/release.entry.ts')],
          { timeoutMs: 600_000, killGraceMs: 20_000 },
        )
        console.log(smokeOutput)
      },
      async verify() {
        console.log('⑥ 候选已通过：写入簿记/矩阵，再 verify；失败仍回滚')
        await run('pnpm', ['verify'])
      },
      async rollback() {
        if (!checkoutAttempted) return
        // A signal cancels the ordinary runner; recovery has its own bounded lifetime.
        await supervisor.close()
        const recovery = releaseProcesses({ cwd: ROOT, env })
        try {
          const current = (await recovery.run('git', ['-C', VENDOR, 'rev-parse', 'HEAD'])).trim()
          if (current !== newSha && current !== head) throw new Error(`vendor HEAD 已被另一个操作改变，保留 ${current}；请人工恢复`)
          const dirty = (await recovery.run('git', ['-C', VENDOR, 'status', '--porcelain'])).trim()
          if (dirty !== '') throw new Error(`vendor 有新改动，不覆盖：${dirty}`)
          await recovery.run('git', ['-C', VENDOR, 'checkout', oldRef === 'HEAD' ? head : oldRef])
          console.error('sync-dsh: 已恢复原 vendor HEAD 与受控元数据；依赖/ignored 产物未回滚，请按原 pin 重装/重建')
        } finally {
          await recovery.close()
        }
      },
    })
    console.log(
      `sync-dsh: 升 pin 验证完成 ${pin} @ ${newSha}；须以 DSH_ALLOW_VENDOR_PIN_BUMP=1`
      + ` 提交 vendor 指针、两处簿记、矩阵、lockfile 与人审证据 ${reviewRel}`,
    )
    console.log('sync-dsh: 请人工复核 vendor/dsh/packages/client/tsdown.client.ts 与 snapshots/ 对齐情况（见 docs/contracts/release.md）')
  }
} catch (error: unknown) {
  console.error(`sync-dsh: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
} finally {
  try {
    await processes?.close()
  } catch (error: unknown) {
    console.error(error)
    process.exitCode = 1
  }
}
