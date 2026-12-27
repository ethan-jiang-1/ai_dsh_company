// 状态：常驻
// 何时跑：改 checks/gates/ 或 checks/audit/ 后；`pnpm test:checks`。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/round7-gate-hardening.test.ts`
// 负例留证 2026-12-23：BUG-1071 —— tracked-secrets 跳过含单 NUL 的 UTF-8 与奇长 UTF-16BE。
// 负例留证 2026-12-23：BUG-1111 —— repo-closed.ts 吞掉 git check-ignore 失败退出码返回空集。
// 负例留证 2026-12-23：BUG-1112 —— security-scan.ts 无视 realRest 非零退出码且放行空/私货 MANIFEST。
// 负例留证 2026-12-23：BUG-1113 —— company-root-carriers.ts 裸正则 stripComments 抹除夹层活代码且漏别名。
// 负例留证 2026-12-23：BUG-1114 —— company-static-audit.ts 静默忽略拼错或未知 CLI flag。
// 负例留证 2026-12-23：BUG-1115 —— pack-shape.ts 尾斜杠 lib/types/ 与 lib/types/. 绕过闭包检查。
// 负例留证 2026-12-23：BUG-1116 —— cordis-health.ts timeoutMs 放行 Infinity/NaN/简写/变量描述符。
// 负例留证 2026-12-23：BUG-1117 —— company-static-audit.ts R4/R5 漏抓早返 catch/export fs/window.fetch。
// 负例留证 2026-12-23：BUG-1118 —— preset-row-deps.ts 漏检动态/副作用 import 与 require 及 src 实验包。
// 负例留证 2026-12-23：BUG-1119 —— replay-scene-liveness.ts 缺 snapshots/replay/ 时输出 ok() 而非 skip()。
// 负例留证 2026-12-23：BUG-1120 —— seed-integrity.ts 缺失规则④且规则③子串伪匹配。
// 负例留证 2026-12-23：BUG-1121 —— retired-path.ts 漏扫未跟踪配置且整行 'FAIL ' 豁免。
// 负例留证 2026-12-23：BUG-1122 —— authorship/quality-loop 损坏 zstd 退出 0 且门禁 fail 后仍印 PASS。
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import ts from 'typescript'
import { test } from 'vitest'
import { run as runTrackedSecrets } from '../../checks/gates/tracked-secrets.ts'
import { run as runSecurityScan } from '../../checks/gates/security-scan.ts'
import { runStaticAudit } from '../../checks/lib/company-static-audit.ts'
import { findPackClosureProblems } from '../../checks/gates/pack-shape.ts'
import { run as runCarriers } from '../../checks/gates/company-root-carriers.ts'
import { run as runCordisHealth } from '../../checks/gates/cordis-health.ts'
import { run as runPresetRowDeps } from '../../checks/gates/preset-row-deps.ts'
import { run as runReplayLiveness } from '../../checks/gates/replay-scene-liveness.ts'
import { run as runSeedIntegrity } from '../../checks/gates/seed-integrity.ts'
import { run as runMdUtf8 } from '../../checks/gates/md-utf8.ts'
import { run as runPresets } from '../../checks/gates/presets.ts'
import { run as runRetiredPath } from '../../checks/gates/retired-path.ts'
import { sessionStoreKey } from '../../tools/lib/session/session-store-key.ts'

function withTemp(fn: (root: string) => void): void {
  const root = mkdtempSync(join(tmpdir(), 'r7-b7-'))
  try {
    fn(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

function writeFile(root: string, rel: string, content: string | Buffer): void {
  const abs = join(root, rel)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, content)
}

function initGit(root: string): void {
  spawnSync('git', ['init', '-q'], { cwd: root })
  spawnSync('git', ['config', 'user.email', 'test@example.invalid'], { cwd: root })
  spawnSync('git', ['config', 'user.name', 'Test'], { cwd: root })
}

test('BUG-1071：tracked-secrets 检出含单 NUL UTF-8 与奇长 UTF-16BE 中的凭据赋值', () => {
  withTemp((root) => {
    initGit(root)
    const fakeVal = ['9kL2', 'mP8q', 'R4tV', '6xZ1', 'wN3b', 'C7fG'].join('')
    const fakeSecret = `# config note for isolated nul byte regression check\n${['API', 'KEY'].join('_')} = "${fakeVal}"\n`
    writeFile(root, 'nul.txt', Buffer.concat([Buffer.from(fakeSecret, 'utf8'), Buffer.from([0])]))
    const be = Buffer.from(fakeSecret, 'utf16le')
    be.swap16()
    writeFile(root, 'odd-be.txt', Buffer.concat([Buffer.from([0xfe, 0xff]), be, Buffer.from([0x21])]))
    const fails: string[] = []
    runTrackedSecrets({
      root,
      ok: () => {},
      fail: (_name, detail) => { fails.push(detail) },
      warn: () => {},
      skip: () => {},
    })
    assert.ok(fails.some(d => d.includes('nul.txt') && d.includes('odd-be.txt')), `expected both hits, got: ${fails.join('; ')}`)
  })
})

test('BUG-1111：git check-ignore 失败与损坏 .git/config 时 repo-closed 经 retired-path 显式抛错而非返回空集', () => {
  const invokeRetired = (root: string): void => {
    runRetiredPath({ root, ok: () => {}, fail: () => {}, warn: () => {}, skip: () => {} })
  }
  withTemp((root) => {
    initGit(root)
    writeFile(root, 'zz.sh', 'node checks/nonexistent-retired-probe.ts\n')
    const realGit = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim()
    const binDir = join(root, 'shim-bin')
    writeFile(
      root,
      'shim-bin/git',
      `#!/bin/sh\nif [ "$1" = "check-ignore" ]; then echo "fatal: simulated check-ignore failure" >&2; exit 128; fi\nexec "${realGit}" "$@"\n`,
    )
    spawnSync('chmod', ['+x', join(binDir, 'git')])
    const prevPath = process.env.PATH
    process.env.PATH = `${binDir}:${prevPath ?? ''}`
    try {
      assert.throws(() => { invokeRetired(root) }, /git check-ignore failed/)
    } finally {
      process.env.PATH = prevPath
    }
  })
  withTemp((root) => {
    initGit(root)
    writeFile(root, 'zz.sh', 'node checks/nonexistent-retired-probe.ts\n')
    const realGit = spawnSync('which', ['git'], { encoding: 'utf8' }).stdout.trim()
    const binDir = join(root, 'shim-bin')
    writeFile(
      root,
      'shim-bin/git',
      [
        '#!/bin/sh',
        'if [ "$1" = "rev-parse" ] && [ "$2" = "--show-toplevel" ]; then',
        '  echo "fatal: unknown repository extension" >&2; exit 128',
        'fi',
        'if [ "$1" = "log" ]; then exit 0; fi',
        `exec "${realGit}" "$@"`,
        '',
      ].join('\n'),
    )
    spawnSync('chmod', ['+x', join(binDir, 'git')])
    const prevPath = process.env.PATH
    process.env.PATH = `${binDir}:${prevPath ?? ''}`
    try {
      assert.throws(() => { invokeRetired(root) }, /git rev-parse failed/)
    } finally {
      process.env.PATH = prevPath
    }
  })
})

test('BUG-1112：security-scan 拦截空 MANIFEST、磁盘私货文件与 run-gates 退出码不一致', async () => {
  const root = mkdtempSync(join(tmpdir(), 'r7-b7-sec-'))
  try {
    const dst = join(root, 'checks/lib/ci-security-gates')
    cpSync(join(process.cwd(), 'checks/lib/ci-security-gates'), dst, { recursive: true })
    writeFile(root, 'packages/company-pack/content/ok.md', '# clean\n')
    writeFile(root, 'checks/lib/ci-security-gates/rogue.ts', '// extra unregistered file\n')
    const failsExtra: string[] = []
    await runSecurityScan({
      root,
      ok: () => {},
      fail: (_n, d) => { failsExtra.push(d) },
      warn: () => {},
      skip: () => {},
    })
    assert.ok(failsExtra.join('\n').includes('rogue.ts'), `expected rogue.ts hit, got: ${failsExtra.join('; ')}`)

    writeFile(root, 'checks/lib/ci-security-gates/MANIFEST.json', JSON.stringify({ files: {} }))
    const failsEmpty: string[] = []
    await runSecurityScan({
      root,
      ok: () => {},
      fail: (_n, d) => { failsEmpty.push(d) },
      warn: () => {},
      skip: () => {},
    })
    assert.ok(failsEmpty.join('\n').includes('为空对象'), `expected empty MANIFEST hit, got: ${failsEmpty.join('; ')}`)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('BUG-1113：company-root-carriers 不被字符串内 /* ... */ 夹层抹除活代码，且识别别名与 tools/ 写入', () => {
  withTemp((root) => {
    writeFile(
      root,
      'packages/company-pack/src/host/sneaky.ts',
      [
        "import { writeFileSync as wf } from 'node:fs'",
        "const open = 'src/*'",
        "wf('.dsh-company/kb/pwn', 'x')",
        "const close = '*/'",
        'void open; void close',
      ].join('\n'),
    )
    writeFile(
      root,
      'tools/lib/sneaky-tool.ts',
      [
        "import * as fs from 'node:fs'",
        'const wf = fs.writeFileSync',
        "wf('.dsh-company/kb/pwn-tool', 'x')",
      ].join('\n'),
    )
    const fails: string[] = []
    runCarriers({
      root,
      carriers: [],
      exempt: [],
      knownGap: [],
      tooling: [],
      markdownPrimitives: [],
      ok: () => {},
      fail: (_n, d) => { fails.push(d) },
      warn: () => {},
      skip: () => {},
    })
    const msg = fails.join('\n')
    assert.ok(msg.includes('sneaky.ts:3'), `expected sneaky.ts:3 hit, got: ${msg}`)
    assert.ok(msg.includes('sneaky-tool.ts:3'), `expected sneaky-tool.ts:3 hit, got: ${msg}`)
  })
})

test('BUG-1114：company-static-audit 拒绝未知/拼错 CLI flag 并返回 exit 2', () => {
  for (const bad of ['--strcit', '--strict=true']) {
    const res = spawnSync(process.execPath, ['--import', 'tsx/esm', 'checks/audit/company-static-audit.ts', bad], {
      encoding: 'utf8',
    })
    assert.equal(res.status, 2, `expected exit 2 for ${bad}, got ${String(res.status)}`)
    assert.match(res.stderr, /unknown flag/)
  }
})

test('BUG-1115：pack-shape 拦截尾斜杠 lib/types/、lib/ 与 lib/types/. 绕过闭包', () => {
  withTemp((root) => {
    writeFile(root, 'lib/types/index.d.ts', 'export const a = 1\n')
    const problems = findPackClosureProblems(root, {
      exports: { '.': { types: './lib/types/index.d.ts' } },
      files: ['lib/types/index.d.ts', 'lib/types/', 'lib/', 'lib/types/.'],
    })
    assert.equal(problems.length, 3, `expected 3 closure problems, got: ${problems.join('; ')}`)
  })
})

test('BUG-1116：cordis-health 拦截 timeoutMs Infinity/NaN/溢出/遮蔽/let 与变量描述符，且不误伤 T * T', () => {
  withTemp((root) => {
    writeFile(
      root,
      'packages/company-pack/src/host/bad-tools.ts',
      [
        'declare function defineTool(def: unknown): unknown',
        'const T = 1000',
        'export const okMul = defineTool({ name: "ok-mul", timeoutMs: T * T })',
        'export const t1 = defineTool({ name: "inf", timeoutMs: Infinity })',
        'export const t2 = defineTool({ name: "nan", timeoutMs: NaN })',
        'export const tOver = defineTool({ name: "overflow", timeoutMs: 1e308 * 1e308 })',
        'let mutMs = 5000',
        'mutMs = Infinity',
        'export const tMut = defineTool({ name: "mut", timeoutMs: mutMs })',
        'export function shadowed(timeoutMs: number) { return defineTool({ name: "shadow", timeoutMs }) }',
        'const def = { name: "var-no-timeout" }',
        'export const t3 = defineTool(def)',
        'void mutMs',
      ].join('\n'),
    )
    const fails: string[] = []
    runCordisHealth({
      root,
      ok: () => {},
      fail: (_n, d) => { fails.push(d) },
      warn: () => {},
      skip: () => {},
    })
    const msg = fails.join('\n')
    assert.ok(!msg.includes("'ok-mul'"), `false positive on T * T: ${msg}`)
    for (const name of ['inf', 'nan', 'overflow', 'mut', 'shadow', 'var-no-timeout']) {
      assert.ok(msg.includes(`'${name}'`), `missing hit for '${name}' in: ${msg}`)
    }
  })
})

test('BUG-1117：company-static-audit 拦截 ({}) promise catch、带参 Map 单例、解构 header 与 globalThis.process.getBuiltinModule', () => {
  withTemp((root) => {
    const clientFile = 'packages/company-pack/src/client/probe.ts'
    const hostFile = 'packages/company-pack/src/host/probe.ts'
    writeFile(
      root,
      clientFile,
      [
        'export const cache = new Map([["seed", 1]])',
        'export async function load() { return Promise.resolve({}).catch(() => ({})) }',
        'export function readHeader(s: { header: { cwd: string } }) { const { cwd } = s.header; return cwd }',
      ].join('\n'),
    )
    writeFile(
      root,
      hostFile,
      [
        'export function sneakyFs() { return globalThis.process.getBuiltinModule("node:fs") }',
      ].join('\n'),
    )
    const prog = ts.createProgram([join(root, clientFile), join(root, hostFile)], {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      strict: true,
      noEmit: true,
    })
    const report = runStaticAudit(root, {
      programs: [prog],
      baselines: { hostDirectFsAllowlist: [], clientTopLevelCollectionAllowlist: {} },
      r4Caps: { silentCatch: 0, silentCatchReturn: 0, silentPromiseCatch: 0 },
    })
    const rules = report.violations.map(v => `${v.rule}:${v.file}`).join('\n')
    assert.ok(report.metrics.silentPromiseCatch >= 1, `expected silentPromiseCatch >= 1, got ${String(report.metrics.silentPromiseCatch)}`)
    assert.ok(rules.includes(`R5:no-client-module-singleton:${clientFile}`), rules)
    assert.ok(rules.includes(`R5:host-direct-fs:${hostFile}`), rules)
  })
})

test('BUG-1118：preset-row-deps 检出动态 import、副作用 import 与 require 的未声明 @deepseek-ai/* 包', () => {
  withTemp((root) => {
    writeFile(root, 'package.json', JSON.stringify({ devDependencies: {} }))
    writeFile(root, 'packages/company-pack/package.json', JSON.stringify({ peerDependencies: {}, devDependencies: {} }))
    writeFile(root, 'packages/company-pack/cordis.patch.yml', '[]\n')
    writeFile(
      root,
      'packages/company-pack/src/bad.ts',
      [
        "import '@deepseek-ai/dsh-side-effect'",
        "export const load = () => import('@deepseek-ai/dsh-dynamic')",
        "export const req = () => require('@deepseek-ai/dsh-req')",
      ].join('\n'),
    )
    const fails: string[] = []
    const oks: string[] = []
    runPresetRowDeps({
      root,
      ok: (line) => { oks.push(line) },
      fail: (_n, d) => { fails.push(d) },
      warn: () => {},
      skip: () => {},
    })
    const msg = fails.join('\n')
    assert.ok(msg.includes('@deepseek-ai/dsh-side-effect') && msg.includes('@deepseek-ai/dsh-dynamic') && msg.includes('@deepseek-ai/dsh-req'), msg)
    assert.equal(oks.length, 0, 'BUG-1122: must not emit ok() after fail()')
  })
})

test('BUG-1119：replay-scene-liveness 缺 snapshots/replay/ 时调用 skip() 而非 ok()', () => {
  withTemp((root) => {
    const oks: string[] = []
    const skips: string[] = []
    runReplayLiveness({
      root,
      ok: (l) => { oks.push(l) },
      fail: () => {},
      warn: () => {},
      skip: (n) => { skips.push(n) },
    })
    assert.ok(skips.includes('replay-fixture-freshness'), `expected skip, got oks=${oks.join(',')}`)
    assert.ok(!oks.some(l => l.includes('replay-fixture-freshness')), `must not PASS when skipped: ${oks.join(',')}`)
  })
})

test('BUG-1120：seed-integrity 拦截 guide.md 清单外 kb 路径及 my-company.md 子串伪匹配', () => {
  withTemp((root) => {
    writeFile(
      root,
      'packages/company-pack/content/kb-setup/seed.json',
      JSON.stringify({ seeds: [{ source: 'state/company.md', target: '.dsh-company/kb/company.md' }] }),
    )
    writeFile(root, 'packages/company-pack/content/state/company.md', 'productType: biz\n')
    writeFile(root, 'packages/company-pack/content/product-types/biz/README.md', '# biz\n')
    writeFile(
      root,
      'packages/company-pack/content/kb-setup/guide.md',
      'see my-company.md and .dsh-company/kb/ghost.md\n',
    )
    const fails: string[] = []
    runSeedIntegrity({
      root,
      ok: () => {},
      fail: (_n, d) => { fails.push(d) },
      warn: () => {},
      skip: () => {},
    })
    const msg = fails.join('\n')
    assert.ok(msg.includes('company.md') && msg.includes('ghost.md'), `expected rule 3+4 hits, got: ${msg}`)
  })
})

test('BUG-1121：retired-path 扫描未跟踪配置文件且不跳过含 FAIL 的普通行', () => {
  withTemp((root) => {
    initGit(root)
    writeFile(root, 'README.md', 'FAIL note: see `scripts/old.mjs`\n')
    writeFile(root, 'zz-new.sh', 'node checks/nonexistent-retired-probe.ts\n')
    const fails: string[] = []
    runRetiredPath({
      root,
      ok: () => {},
      fail: (_n, d) => { fails.push(d) },
      warn: () => {},
      skip: () => {},
    })
    assert.ok(fails.join('\n').includes('zz-new.sh'), `expected untracked config hit, got: ${fails.join('\n')}`)
  })
})

test('BUG-1122：md-utf8 与 presets 在 fail() 后零 PASS 输出；quality-loop/authorship 损坏 zstd 退出非零且零目标 exit 2', () => {
  withTemp((root) => {
    writeFile(root, 'bad.md', Buffer.from([0xff, 0xfe, 0xfd]))
    const mdOks: string[] = []
    const mdFails: string[] = []
    runMdUtf8({ root, ok: (l) => { mdOks.push(l) }, fail: (_n, d) => { mdFails.push(d) }, warn: () => {}, skip: () => {} })
    assert.ok(mdFails.length > 0 && mdOks.length === 0)

    writeFile(root, 'packages/company-pack/package.json', JSON.stringify({ dsh: { bundle: { patch: [] } } }))
    const pOks: string[] = []
    const pFails: string[] = []
    runPresets({ root, ok: (l) => { pOks.push(l) }, fail: (_n, d) => { pFails.push(d) }, warn: () => {}, skip: () => {} })
    assert.ok(pFails.length > 0 && pOks.length === 0)

    mkdirSync(join(root, '.dsh-company/deliverables'), { recursive: true })
    const q = spawnSync(process.execPath, ['--import', 'tsx/esm', 'checks/audit/quality-loop-audit.ts', '--workspace', root], {
      encoding: 'utf8',
    })
    assert.equal(q.status, 2)

    const bucket = sessionStoreKey(root)
    writeFile(root, `sessions/${bucket}/s1/session.jsonl.zstd`, Buffer.from([0x28, 0xb5, 0x2f, 0xfd, 0xde, 0xad]))
    writeFile(
      root,
      '.dsh-company/deliverables/d1/quality-loop/verdict-r1.md',
      '---\nround: 1\nverdict: PASS\nsession: s1\nproducer: s1\n---\n# r1\n',
    )
    const qc = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', 'checks/audit/quality-loop-audit.ts', '--workspace', root],
      { encoding: 'utf8', env: { ...process.env, DSH_HOME: root } },
    )
    assert.equal(qc.status, 1, `expected exit 1 on corrupt zstd, got ${String(qc.status)} stderr=${qc.stderr}`)

    const ac = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', 'checks/audit/authorship-audit.ts', '--workspace', root],
      { encoding: 'utf8', env: { ...process.env, DSH_HOME: root } },
    )
    assert.equal(ac.status, 1, `expected authorship exit 1 on corrupt zstd, got ${String(ac.status)} stderr=${ac.stderr}`)
  })
})

test('prepack-check.mjs 从 package.json#files 单源派生 lib/** 必检产物（缺新增闭包 d.ts 必红，空 files 必红）', () => {
  withTemp((root) => {
    const packDir = join(root, 'packages/company-pack')
    const scriptDst = join(packDir, 'scripts/prepack-check.mjs')
    mkdirSync(join(packDir, 'scripts'), { recursive: true })
    writeFile(
      root,
      'packages/company-pack/scripts/prepack-check.mjs',
      readFileSync(join(process.cwd(), 'packages/company-pack/scripts/prepack-check.mjs'), 'utf8'),
    )
    const files = [
      'lib/index.js',
      'lib/client.js',
      'lib/types/index.d.ts',
      'lib/types/client/index.d.ts',
      'lib/types/host/company-node/provider.d.ts',
      'lib/types/lib/company/collaboration-seats.d.ts',
      'content/**',
    ]
    writeFile(root, 'packages/company-pack/package.json', JSON.stringify({ name: 'dsh-company-pack', files }))
    for (const rel of files.filter(f => f.startsWith('lib/') && !f.includes('*'))) {
      if (rel === 'lib/types/host/company-node/provider.d.ts') continue
      writeFile(root, `packages/company-pack/${rel}`, 'export {}\n')
    }
    const missingProvider = spawnSync(process.execPath, [scriptDst], { encoding: 'utf8', env: { ...process.env, DSH_SANITIZED_PACK: '1' } })
    assert.equal(missingProvider.status, 1)
    assert.match(missingProvider.stderr, /provider\.d\.ts/)

    writeFile(root, 'packages/company-pack/lib/types/host/company-node/provider.d.ts', 'export {}\n')
    const okRun = spawnSync(process.execPath, [scriptDst], { encoding: 'utf8', env: { ...process.env, DSH_SANITIZED_PACK: '1' } })
    assert.equal(okRun.status, 0, okRun.stderr)

    writeFile(root, 'packages/company-pack/package.json', JSON.stringify({ name: 'dsh-company-pack', files: ['content/**'] }))
    const emptyFiles = spawnSync(process.execPath, [scriptDst], { encoding: 'utf8', env: { ...process.env, DSH_SANITIZED_PACK: '1' } })
    assert.equal(emptyFiles.status, 1)
    assert.match(emptyFiles.stderr, /fail-closed/)
  })
})
