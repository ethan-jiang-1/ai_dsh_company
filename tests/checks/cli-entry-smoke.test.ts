// 状态：常驻
// 何时跑：改 probes/、tools/dev/ 或 ui-scene.entry.mjs CLI 入口后（`pnpm test:checks`，pre-push 也跑）；keyless，秒级。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/cli-entry-smoke.test.ts`
//
// 为什么在 tests/checks/：真进程执行 `--help` 需 `spawnSync`（`tests/**/*.spec.ts` 分层守卫禁起子进程）；
// 与 pre-push-surfaces.test.ts / notes-audit-cli.test.ts 同住 tests/checks/。
//
// 证明什么：
//   1. `probes/analyze/`、`probes/browser-visual/`、`tools/dev/` 与 `checks/lanes/ui-scene.entry.ts`
//      全量入口支持无副作用 `--help`（exit 0、输出含用法、stderr 零 ReferenceError/SyntaxError/TypeError）。
//   2. 解压会话日志的探针（explore-evidence-probe / ask-latency-probe）声明有界扫描上限（防老 home OOM）。
// 不证明什么：各工具的端到端网络/浏览器/真模型运行态行为。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { test } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

function collectEntries(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter(
      entry =>
        entry.isFile() &&
        ((entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts')) || entry.name === 'hooks-install.mjs'),
    )
    .map(entry => join(dir, entry.name))
    .sort()
}

const CLI_ENTRIES = [
  ...collectEntries(join(ROOT, 'probes/analyze')),
  ...collectEntries(join(ROOT, 'probes/browser-visual')),
  ...collectEntries(join(ROOT, 'tools/dev')),
  join(ROOT, 'checks/lanes/ui-scene.entry.ts'),
]

test('自动发现全量 probe 与 dev CLI 入口（fail-closed >= 15）', () => {
  assert.ok(CLI_ENTRIES.length >= 15, `expected >= 15 CLI entries, got ${String(CLI_ENTRIES.length)}`)
})

test('全量 probe 与 dev CLI 入口无副作用通过 --help（exit 0 + 用法输出 + 零顶层崩溃）', () => {
  const failures: string[] = []
  for (const file of CLI_ENTRIES) {
    const rel = relative(ROOT, file)
    const execArgs = file.endsWith('.ts') ? ['--import', 'tsx/esm', file, '--help'] : [file, '--help']
    const res = spawnSync(process.execPath, execArgs, {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 10_000,
    })
    const stdout = res.stdout.trim()
    const stderr = res.stderr.trim()
    if (res.status !== 0) {
      failures.push(`${rel}: exit=${String(res.status)} stderr=${stderr.slice(0, 180)}`)
      continue
    }
    if (stdout === '') {
      failures.push(`${rel}: --help produced empty stdout`)
    } else if (!/用法|usage|options|--[a-z]/i.test(stdout)) {
      failures.push(`${rel}: --help output does not look like usage text: ${stdout.slice(0, 120)}`)
    }
    if (/ReferenceError|SyntaxError|TypeError|Cannot find module/.test(stderr)) {
      failures.push(`${rel}: stderr error=${stderr.slice(0, 180)}`)
    }
  }
  assert.deepEqual(failures, [])
})

test('解压会话日志的探针均声明有界扫描上限（防老 home 全量解压 OOM）', () => {
  const scanners = [
    { file: 'probes/analyze/explore-evidence-probe.ts', pattern: /const\s+RECENT_CANDIDATES\s*=\s*(\d+)/, maxCap: 100 },
    { file: 'probes/analyze/ask-latency-probe.ts', pattern: /const\s+DEFAULT_MAX_LOGS\s*=\s*(\d+)/, maxCap: 500 },
  ]
  assert.ok(scanners.length >= 2)
  for (const item of scanners) {
    const text = readFileSync(join(ROOT, item.file), 'utf8')
    const match = item.pattern.exec(text)
    assert.ok(match !== null, `${item.file} missing bounded scan constant`)
    const cap = Number(match[1])
    assert.ok(cap > 0 && cap <= item.maxCap, `${item.file} cap ${String(cap)} out of (0, ${String(item.maxCap)}]`)
  }
})

interface AskLatencyParsed {
  readonly scannedLogs: number
  readonly totalLogs: number
  readonly truncated: boolean
  readonly limit: number
}

test('ask-latency-probe --limit 行为截断真实生效（5 份日志传 --limit 2 仅扫 2 份并标记 truncated）', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ask-latency-bound-'))
  try {
    for (let i = 0; i < 5; i += 1) {
      const sdir = join(dir, 'sessions', '--sample--', `sess-${String(i)}`)
      mkdirSync(sdir, { recursive: true })
      writeFileSync(
        join(sdir, 'session.v4.jsonl'),
        `${JSON.stringify({ type: 'session', version: 4, id: `sess-${String(i)}` })}\n`,
        'utf8',
      )
    }
    const res = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'probes/analyze/ask-latency-probe.ts'), '--home', dir, '--limit', '2', '--json'],
      { cwd: ROOT, encoding: 'utf8', timeout: 10_000 },
    )
    assert.equal(res.status, 0, res.stderr)
    const parsed = JSON.parse(res.stdout) as AskLatencyParsed
    assert.equal(parsed.scannedLogs, 2)
    assert.equal(parsed.totalLogs, 5)
    assert.equal(parsed.truncated, true)
    assert.equal(parsed.limit, 2)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('tools/dev/setup.ts --help 与 --check-types 哨兵校验可真进程闭环（脱敏自备夹具）', () => {
  const setupPath = join(ROOT, 'tools/dev/setup.ts')
  const help = spawnSync(process.execPath, ['--import', 'tsx/esm', setupPath, '--help'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 10_000,
  })
  assert.equal(help.status, 0, help.stderr)
  assert.match(help.stdout, /--check-types/)

  const dir = mkdtempSync(join(tmpdir(), 'setup-check-types-'))
  try {
    const vendor = join(dir, 'vendor/dsh')
    mkdirSync(join(vendor, 'node_modules'), { recursive: true })
    const sentinels = [
      'package.json',
      'packages/api/job-controller/lib/typert.remote-client.d.ts',
      'packages/boot/app-boot/lib/types/index.d.ts',
      'vendor/cordis/lib/types/index.d.ts',
      'vendor/loader/lib/types/index.d.ts',
      'packages/client/ui-renderer/lib/types/client/index.d.ts',
      'packages/client/ui-sidebar-right/lib/types/client/tab-registry.d.ts',
      'packages/test-support/client-runtime/lib/types/index.d.ts',
    ]
    const last = sentinels[sentinels.length - 1]
    assert.ok(last !== undefined)
    for (const rel of sentinels.slice(0, -1)) {
      const target = join(vendor, rel)
      mkdirSync(join(target, '..'), { recursive: true })
      writeFileSync(target, 'export {}\n', 'utf8')
    }
    const env = { ...process.env, DSH_SETUP_ROOT: dir }
    const red = spawnSync(process.execPath, ['--import', 'tsx/esm', setupPath, '--check-types'], {
      cwd: ROOT,
      env,
      encoding: 'utf8',
      timeout: 10_000,
    })
    assert.equal(red.status, 1)
    assert.match(red.stderr, /setup: 缺 .*vendor client-runtime types/)

    const lastTarget = join(vendor, last)
    mkdirSync(join(lastTarget, '..'), { recursive: true })
    writeFileSync(lastTarget, 'export {}\n', 'utf8')
    const green = spawnSync(process.execPath, ['--import', 'tsx/esm', setupPath, '--check-types'], {
      cwd: ROOT,
      env,
      encoding: 'utf8',
      timeout: 10_000,
    })
    assert.equal(green.status, 0, green.stderr)
    assert.match(green.stdout, /setup: vendor 类型产物齐全/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-13：Issue 1 —— 当 `setup.ts --check` 哨兵通过但 vendor 子包或当前平台 native `.node` 缺失时，必须 exit 1 Fail-Closed。
test('tools/dev/setup.ts --check 捕获 12 哨兵之外的包导出与 native bin 缺失（Issue 1）', () => {
  const setupPath = join(ROOT, 'tools/dev/setup.ts')
  const dir = mkdtempSync(join(tmpdir(), 'setup-check-all-'))
  try {
    const reqFiles = [
      'node_modules/typescript/bin/tsc',
      'node_modules/.bin/tsdown',
      'packages/company-pack/lib/index.js',
      'packages/company-pack/lib/client.js',
      'vendor/dsh/node_modules/.anchor',
      'vendor/dsh/node_modules/typescript/bin/tsc',
      'vendor/dsh/node_modules/.bin/tsdown',
      'vendor/dsh/packages/api/job-controller/lib/typert.remote-client.d.ts',
      'vendor/dsh/apps/cli/lib/bin.js',
      'vendor/dsh/packages/util/plugin-market-index/lib/index.js',
      'vendor/dsh/apps/web/dist/index.html',
      'vendor/dsh/.dsh-build/client-build-environment.json',
      'vendor/dsh/packages/util/flock/lib/index.js',
      'vendor/dsh/native/system/packages/host/bin/addon.node',
    ]
    for (const rel of reqFiles) {
      const target = join(dir, rel)
      mkdirSync(join(target, '..'), { recursive: true })
      writeFileSync(target, 'ok\n', 'utf8')
    }
    writeFileSync(join(dir, 'vendor/dsh/package.json'), JSON.stringify({ name: 'vendor-root' }), 'utf8')
    writeFileSync(
      join(dir, 'vendor/dsh/packages/util/flock/package.json'),
      JSON.stringify({ name: '@deepseek-ai/flock', main: './lib/index.js' }),
      'utf8',
    )
    writeFileSync(
      join(dir, 'vendor/dsh/native/system/packages/host/package.json'),
      JSON.stringify({ name: '@native/host', os: [process.platform], cpu: [process.arch] }),
      'utf8',
    )
    writeFileSync(join(dir, 'vendor/dsh/native/system/packages/host/prebuilds.json'), '{}', 'utf8')

    const env = { ...process.env, DSH_SETUP_ROOT: dir }
    const green = spawnSync(process.execPath, ['--import', 'tsx/esm', setupPath, '--check'], {
      cwd: ROOT,
      env,
      encoding: 'utf8',
      timeout: 10_000,
    })
    assert.equal(green.status, 0, green.stderr)
    assert.match(green.stdout, /vendor 全工作区 2 包/)

    rmSync(join(dir, 'vendor/dsh/packages/util/flock/lib/index.js'))
    const redPkg = spawnSync(process.execPath, ['--import', 'tsx/esm', setupPath, '--check'], {
      cwd: ROOT,
      env,
      encoding: 'utf8',
      timeout: 10_000,
    })
    assert.equal(redPkg.status, 1)
    assert.match(redPkg.stderr, /packages\/util\/flock/)

    writeFileSync(join(dir, 'vendor/dsh/packages/util/flock/lib/index.js'), 'ok\n', 'utf8')
    rmSync(join(dir, 'vendor/dsh/native/system/packages/host/bin/addon.node'))
    const redBin = spawnSync(process.execPath, ['--import', 'tsx/esm', setupPath, '--check'], {
      cwd: ROOT,
      env,
      encoding: 'utf8',
      timeout: 10_000,
    })
    assert.equal(redBin.status, 1)
    assert.match(redBin.stderr, /native-bin: bin\/\*\.node/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('tools/dev/typecheck.ts fail-closed：未知参数或零工程返回 exit 2（Issue 2）', () => {
  const script = join(ROOT, 'tools/dev/typecheck.ts')
  const empty = spawnSync(process.execPath, ['--import', 'tsx/esm', script], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 10_000,
  })
  assert.equal(empty.status, 2)
  assert.match(empty.stderr, /未指定任何/)

  const badArg = spawnSync(process.execPath, ['--import', 'tsx/esm', script, '--bogus'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 10_000,
  })
  assert.equal(badArg.status, 2)
  assert.match(badArg.stderr, /未知参数 --bogus/)
})

test('checks/lanes/ui-scene.entry.ts 拒绝 --expected 与预灌/审计参数混用（exit 2）', () => {
  const script = join(ROOT, 'checks/lanes/ui-scene.entry.ts')
  const badCombos = [
    ['--isolated', '--expected', '--audit-layout'],
    ['--isolated', '--expected', '--slash-check'],
    ['--isolated', '--expected', '--evidence-shots', '/tmp/shots'],
  ]
  for (const flags of badCombos) {
    const res = spawnSync(process.execPath, ['--import', 'tsx/esm', script, ...flags], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 10_000,
    })
    assert.equal(res.status, 2, `${flags.join(' ')} expected exit 2, got ${String(res.status)}`)
    assert.match(res.stderr, /金样是空壳档/)
  }
})
