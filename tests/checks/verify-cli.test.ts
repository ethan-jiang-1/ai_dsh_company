// 状态：常驻
// 何时跑：改 `checks/run-gates.ts` 的参数面（`--only` / `--fail-fast` / `--list` / `--verbose` / `--no-cache`）或发布前；keyless，秒级。
// 跑法：`pnpm test:checks`
//
// 为什么单列：参数面是「门红了不必全量重跑」的窄入口。静默忽略拼错参数比不提供更误导——
//   `pnpm verify --only pack-files`（写成 PASS 行里的 check 名而非模块 id）会变成跑满 58 门，
//   实施者以为在迭代窄面，实际每次都在全量。因此「未知参数 / 未知 id / 只给分隔符」必须 exit 2 并点名。
import { spawnSync } from 'node:child_process'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import { formatVerifySummary, parseVerifyArgs, runGateSelection } from '../../checks/run-gates.ts'

const ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..')
const RUNNER = join(ROOT, 'checks/run-gates.ts')

interface RunResult {
  readonly status: number | null
  readonly stdout: string
  readonly stderr: string
}

/** 真起一次 runner（参数面必须在真进程里验，单测覆盖不到 `pnpm` 传参与 exit code）。 */
function runRunner(args: readonly string[]): RunResult {
  const result = spawnSync(process.execPath, ['--import', 'tsx/esm', RUNNER, ...args], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
  })
  return { status: result.status, stdout: result.stdout, stderr: result.stderr }
}

test('parseVerifyArgs：--only 可重复/逗号分隔，未知参数、空值与只见分隔符一律抛错', () => {
  const args = parseVerifyArgs(['--only', 'pack-shape', '--only=doc-budget,notes-tree', '--fail-fast'])
  assert.deepEqual([...args.only].sort(), ['doc-budget', 'notes-tree', 'pack-shape'])
  assert.equal(args.failFast, true)
  assert.equal(args.list, false)
  assert.equal(args.verbose, false)
  assert.equal(args.noCache, false)

  const flags = parseVerifyArgs(['--verbose', '--no-cache'])
  assert.equal(flags.verbose, true)
  assert.equal(flags.noCache, true)
  assert.throws(() => parseVerifyArgs(['--bogus']), /未知参数 --bogus/)
  assert.throws(() => parseVerifyArgs(['--only']), /需要一个门禁 id/)
  assert.throws(() => parseVerifyArgs(['--only=']), /不能为空/)
  assert.throws(() => parseVerifyArgs(['--only', '--fail-fast']), /需要一个门禁 id/)
  // 只见分隔符：解析出 0 个 id 必须判错，否则 `--only ,` 会静默退回全量 58 门
  assert.throws(() => parseVerifyArgs(['--only', ',']), /没有有效门禁 id/)
  assert.throws(() => parseVerifyArgs(['--only=, ,']), /没有有效门禁 id/)
})

test('formatVerifySummary：警告必须进汇总行并排在末行（ALL PASS 不许被读成可交付）', () => {
  const clean = formatVerifySummary({ failures: [], warns: [], skips: [], scopeNote: '' })
  assert.equal(clean.failed, false)
  assert.deepEqual(clean.lines, ['\nverify: ALL PASS'])

  // 整段顺序断言：首行点名门禁 → 复跑提示（仅失败时）→ 警告明细压轴。
  const warned = formatVerifySummary({
    failures: [],
    warns: [{ name: 'dist-freshness', detail: 'RELEASE NOT READY：_dist 产物落后（pipelineFingerprint …）' }],
    skips: [],
    scopeNote: '（--only 1/58 门：dist-freshness）',
    rerunHints: ['pnpm verify --only dist-freshness'],
  })
  assert.equal(warned.failed, false)
  assert.deepEqual(warned.lines, [
    '\nverify: ALL PASS（--only 1/58 门：dist-freshness）；⚠ 1 条警告（dist-freshness）——不是通过，见末行',
    '  ⚠ dist-freshness: RELEASE NOT READY：_dist 产物落后（pipelineFingerprint …）',
  ])

  // 失败 + 警告同场：警告仍压轴，复跑提示夹在中间（盲审 S3：这条组合以前没钉子）。
  const both = formatVerifySummary({
    failures: ['x: y'],
    warns: [{ name: 'dist-freshness', detail: 'RELEASE NOT READY' }],
    skips: [{ name: 'pack-closure', reason: '无 packed 产物' }],
    scopeNote: '',
    rerunHints: ['pnpm verify --only pack-shape'],
  })
  assert.equal(both.failed, true)
  assert.deepEqual(both.lines, [
    '\nverify: 1 FAILURE(S)；1 门无对象（pack-closure）；⚠ 1 条警告（dist-freshness）——不是通过，见末行',
    '  单门复跑：pnpm verify --only pack-shape',
    '  ⚠ dist-freshness: RELEASE NOT READY',
  ])
})

test('--list：与 checks/gates/ 目录逐项一致（不是手抄清单）', () => {
  const listed = runRunner(['--list'])
  assert.equal(listed.status, 0, listed.stderr)
  const ids = listed.stdout.trim().split('\n').filter(line => line !== '')
  const onDisk = readdirSync(join(ROOT, 'checks/gates'), { withFileTypes: true })
    .filter(entry => entry.isFile() && entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts'))
    .map(entry => entry.name.replace(/\.ts$/, ''))
    .sort()
  assert.deepEqual([...ids].sort(), onDisk, '--list 必须等于 gates/ 全量（多一个=接线谎言，少一个=静默哑弹）')
})

test('--list 与 --only 同用：未知 id 仍然 exit 2（--list 不许绕过 id 校验）', () => {
  const mixed = runRunner(['--list', '--only', 'nope'])
  assert.equal(mixed.status, 2)
  assert.match(mixed.stderr, /未知门禁 id nope/)
})

test('GATE_MODULES 表：每个 id 绑定到同名门禁模块（防换绑后 --only 静默跑错门）', () => {
  const source = readFileSync(RUNNER, 'utf8')
  const destructured = /const \[\n([\s\S]*?)\n {2}\] = await Promise\.all\(\[/.exec(source)?.[1]
    ?.split(',')
    .map(name => name.trim())
    .filter(name => name !== '') ?? []
  const imported = [...source.matchAll(/import\('\.\/gates\/([\w.-]+)\.ts'\)/g)].map(match => match[1])
  const rows = [...source.matchAll(/^\s*\['([a-z0-9-]+)', ([A-Za-z0-9_]+)\],$/gm)]
    .map(match => [match[1] ?? '', match[2] ?? ''] as const)
    .filter(([id, variable]) => id !== '' && variable !== '')
  assert.ok(destructured.length > 0 && imported.length > 0 && rows.length > 0, '从 run-gates.ts 解析装配表失败（结构变了就更新本测试）')
  assert.equal(rows.length, imported.length, '装配表项数必须等于 import 数')
  for (const [id, variable] of rows) {
    const index = destructured.indexOf(variable)
    assert.ok(index >= 0, `装配表引用的变量 ${variable} 不在 import 解构列表`)
    const actual = imported[index] ?? '<缺失>'
    assert.equal(actual, id, `装配表 ['${id}', ${variable}] 与 import 顺序错位：解构 #${String(index)} 实际是 ${actual}`)
  }
})

test('单门重跑：--only 只跑一门，且汇总标注范围', () => {
  const single = runRunner(['--only', 'gate-wiring'])
  assert.equal(single.status, 0, single.stdout + single.stderr)
  assert.match(single.stdout, /PASS gate-wiring/)
  assert.match(single.stdout, /verify: ALL PASS（--only 1\/\d+ 门：gate-wiring）/)
})

test('runGateSelection：--fail-fast 在该门失败后停，不把后续门算进来', async () => {
  interface StubContext {
    readonly ok: (name: string) => void
    readonly fail: (name: string, detail: string) => void
  }
  const calls: string[] = []
  let failures = 0
  let verdicts = 0
  const ctx: StubContext = {
    ok: () => { verdicts += 1 },
    fail: () => { failures += 1; verdicts += 1 },
  }
  const gates: ReadonlyArray<readonly [string, { run(context: StubContext): void }]> = [
    ['ok-gate', { run: (context) => { calls.push('ok-gate'); context.ok('ok-gate') } }],
    ['bad-gate', { run: (context) => { calls.push('bad-gate'); context.fail('bad', 'boom') } }],
    ['never-gate', { run: () => { calls.push('never-gate') } }],
  ]
  const stopped = await runGateSelection(gates, ctx, {
    only: new Set<string>(), failFast: true, verdictCount: () => verdicts,
  }, () => failures)
  assert.deepEqual(calls, ['ok-gate', 'bad-gate'])
  assert.deepEqual([...stopped.ran], ['ok-gate', 'bad-gate'])
  assert.deepEqual([...stopped.failed], ['bad-gate'])
  assert.deepEqual([...stopped.noVerdict], [])
  assert.equal(stopped.stoppedByFailFast, 'bad-gate')

  calls.length = 0
  const full = await runGateSelection(gates, ctx, {
    only: new Set<string>(), failFast: false, verdictCount: () => verdicts,
  }, () => failures)
  assert.deepEqual(calls, ['ok-gate', 'bad-gate', 'never-gate'])
  assert.deepEqual([...full.failed], ['bad-gate', 'never-gate'])
  assert.deepEqual([...full.noVerdict], ['never-gate'])
  assert.equal(full.stoppedByFailFast, undefined)
})

test('runGateSelection：零裁决 gate 必须记入 failed，不得被当成全绿', async () => {
  const failures = 0
  const verdicts = 0
  const selection = await runGateSelection(
    [['silent-noop', { run() {} }]],
    {},
    { only: new Set<string>(), failFast: false, verdictCount: () => verdicts },
    () => failures,
  )
  assert.deepEqual([...selection.ran], ['silent-noop'])
  assert.deepEqual([...selection.noVerdict], ['silent-noop'])
  assert.deepEqual([...selection.failed], ['silent-noop'])
  assert.equal(failures, 0, 'runner 不能伪造 fail 计数；主流程会把 noVerdict 合成失败')
  assert.equal(verdicts, 0)
})

test('run-gates.ts 的两次 runGateSelection 都必须接入 verdictCount/noVerdict 守卫', () => {
  const source = readFileSync(RUNNER, 'utf8')
  assert.equal([...source.matchAll(/verdictCount:\s*\(\)\s*=>\s*verdicts\.count/g)].length, 2,
    '两个 runGateSelection 调用点都必须接 verdictCount；只接一处会让另一条路径重新静默')
  assert.match(source, /selection\.noVerdict/)
  assert.match(source, /未产出任何 PASS\/FAIL\/SKIP\/WARN/)
})

test('fail-closed：未知参数与未知 id 退出 2，绝不静默跑满', () => {
  const badArg = runRunner(['--bogus'])
  assert.equal(badArg.status, 2)
  assert.match(badArg.stderr, /未知参数 --bogus/)

  const badId = runRunner(['--only', 'nope'])
  assert.equal(badId.status, 2)
  assert.match(badId.stderr, /未知门禁 id nope/)
  assert.equal(badId.stdout.includes('verify: ALL PASS'), false)
})

test('archive-cache --no-cache 与默认模式输出等价；bare-path 默认收起观察清单、--verbose 展开（Issue 2）', () => {
  const bareDefault = runRunner(['--only', 'bare-path'])
  assert.equal(bareDefault.status, 0, bareDefault.stderr)
  assert.match(bareDefault.stdout, /PASS bare-path .*--verbose 展开/)
  assert.equal(bareDefault.stdout.includes('  观察项 '), false)

  const bareVerbose = runRunner(['--only', 'bare-path', '--verbose'])
  assert.equal(bareVerbose.status, 0, bareVerbose.stderr)
  assert.match(bareVerbose.stdout, /PASS bare-path/)
  assert.match(bareVerbose.stdout, /观察项 \d+ 条/)

  const uncached = runRunner(['--only', 'fix-evidence,backlog-liveness', '--no-cache'])
  assert.equal(uncached.status, 0, uncached.stderr)
  const cached = runRunner(['--only', 'fix-evidence,backlog-liveness'])
  assert.equal(cached.status, 0, cached.stderr)
  const extractPass = (stdout: string) => stdout.split('\n').filter(line => /^\s+PASS /.test(line))
  assert.deepEqual(extractPass(cached.stdout), extractPass(uncached.stdout))
})
