// 负例留证 2026-12-24：空骨架/裸空根让门禁返回 ok(×0)、2MB 跳过密钥、豁免 snapshots/、场景空目录 ×0、script-triggers 读安装树
//   → BUG-1171、BUG-1172、BUG-1173、BUG-1174、BUG-1180 在修复前红，修复后全绿。
// 负例留证 2026-12-23：移除任一 CLI 的 exitOnUnknownFlags 校验、让空根目录门禁调用 ok()、
// 或将失败 git / 损坏 zstd 改回 fail-open exit 0 ⇒ 对应元探针用例立即转红；恢复后全绿。
// 状态：常驻
// 何时跑：改 `checks/audit/*.ts`、`checks/gates/*.ts`、`checks/pre-push-surfaces.ts` 或 `tools/drivers/cli-args.ts` 后；`pnpm test:checks`。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/meta-gate-fail-closed.test.ts`
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { sessionStoreKey } from '../../tools/lib/session/session-store-key.ts'
import { run as runMdUtf8 } from '../../checks/gates/md-utf8.ts'
import { run as runClientHalves } from '../../checks/gates/client-halves.ts'
import { run as runCompanyRootCarriers } from '../../checks/gates/company-root-carriers.ts'
import { run as runSecurityScan } from '../../checks/gates/security-scan.ts'
import { run as runTrackedSecrets } from '../../checks/gates/tracked-secrets.ts'
import { run as runVendorPin } from '../../checks/gates/vendor-pin.ts'
import { run as runRetiredPath } from '../../checks/gates/retired-path.ts'
import { run as runTrackedPortability } from '../../checks/gates/tracked-portability.ts'
import { run as runScriptTriggers } from '../../checks/gates/script-triggers.ts'
import { run as runReplayLiveness } from '../../checks/gates/replay-scene-liveness.ts'

const tempDirs: string[] = []
afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

function makeTemp(prefix = 'meta-gate-fc-'): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

function writeRel(root: string, rel: string, content: string | Buffer): void {
  const abs = join(root, rel)
  mkdirSync(dirname(abs), { recursive: true })
  writeFileSync(abs, content)
}

function initGit(root: string): void {
  spawnSync('git', ['init', '-q'], { cwd: root })
  spawnSync('git', ['config', 'user.email', 'test@example.invalid'], { cwd: root })
  spawnSync('git', ['config', 'user.name', 'Test'], { cwd: root })
}

const AUDIT_SCRIPTS = readdirSync(join(ROOT, 'checks', 'audit'))
  .filter(name => name.endsWith('.ts'))
  .sort()
  .map(name => `checks/audit/${name}`)

const ALL_GATE_AND_AUDIT_CLIS = [
  ...AUDIT_SCRIPTS,
  'checks/run-gates.ts',
  'checks/pre-push-surfaces.ts',
  'checks/lib/ci-security-gates/run-gates.ts',
]

describe('meta-gate fail-closed probes', () => {
  it('discovers all 12 audit scripts plus 3 gate runners (anti-vacuum guard)', () => {
    expect(AUDIT_SCRIPTS.length).toBeGreaterThanOrEqual(12)
    expect(ALL_GATE_AND_AUDIT_CLIS).toContain('checks/audit/coverage-ratchet.ts')
    expect(ALL_GATE_AND_AUDIT_CLIS).toContain('checks/audit/surface-matrix-audit.ts')
    expect(ALL_GATE_AND_AUDIT_CLIS).toContain('checks/audit/verifier-calibration-audit.ts')
    expect(ALL_GATE_AND_AUDIT_CLIS).toContain('checks/audit/quality-loop-audit.ts')
    expect(ALL_GATE_AND_AUDIT_CLIS).toContain('checks/audit/refactor-drift-audit.ts')
    expect(ALL_GATE_AND_AUDIT_CLIS).toContain('checks/pre-push-surfaces.ts')
  })

  it.each(ALL_GATE_AND_AUDIT_CLIS)('unknown flag exits non-zero fail-closed: %s', (relScript) => {
    const res = spawnSync(process.execPath, ['--import', 'tsx/esm', join(ROOT, relScript), '--unknown-flag-zz-probe'], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 15_000,
    })
    assert.notEqual(res.status, null, `${relScript} timed out or crashed on unknown flag`)
    assert.notEqual(res.status, 0, `${relScript} must reject --unknown-flag-zz-probe (stdout=${res.stdout})`)
    assert.ok((res.stderr + res.stdout).trim().length > 0, `${relScript} must emit diagnostic output`)
  })

  it('quality-loop-audit and verifier-calibration-audit reject unknown flag even with --self-test', () => {
    for (const rel of ['checks/audit/quality-loop-audit.ts', 'checks/audit/verifier-calibration-audit.ts']) {
      const res = spawnSync(
        process.execPath,
        ['--import', 'tsx/esm', join(ROOT, rel), '--self-test', '--unknown-flag-zz-probe'],
        { cwd: ROOT, encoding: 'utf8', timeout: 15_000 },
      )
      assert.equal(res.status, 2, `${rel} --self-test must exit 2 on unknown flag, got ${String(res.status)}`)
    }
  })

  it('--help exits 0 with usage without running audits, and coverage-ratchet validates --rename= inline form', () => {
    for (const rel of [
      'checks/audit/coverage-ratchet.ts',
      'checks/audit/surface-matrix-audit.ts',
      'checks/pre-push-surfaces.ts',
      'checks/audit/quality-loop-audit.ts',
    ]) {
      const res = spawnSync(
        process.execPath,
        ['--import', 'tsx/esm', join(ROOT, rel), '--help'],
        { cwd: ROOT, encoding: 'utf8', timeout: 10_000 },
      )
      assert.equal(res.status, 0, `${rel} --help must exit 0, got ${String(res.status)} stderr=${res.stderr}`)
      assert.ok(res.stdout.includes('用法'), `${rel} --help must print usage text`)
    }
    const badRename = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'checks/audit/coverage-ratchet.ts'), '--rename=badformat'],
      { cwd: ROOT, encoding: 'utf8', timeout: 10_000 },
    )
    assert.equal(badRename.status, 2, `expected exit 2 on --rename=badformat, got ${String(badRename.status)}`)
    assert.ok(badRename.stderr.includes('old=new'))
  })

  it('failing git PATH shim (exit 128) causes vendor-pin, tracked-secrets, and retired-path to fail closed', () => {
    const dir = makeTemp('meta-gate-git-')
    const repoRoot = makeTemp('meta-gate-retired-')
    initGit(repoRoot)
    writeRel(repoRoot, 'zz.sh', 'node checks/nonexistent-retired-probe.ts\n')

    const binDir = join(dir, 'bin')
    mkdirSync(binDir, { recursive: true })
    const fakeGit = join(binDir, 'git')
    writeFileSync(fakeGit, '#!/bin/sh\necho "fatal: simulated git failure" >&2\nexit 128\n')
    chmodSync(fakeGit, 0o755)
    const prevPath = process.env.PATH
    process.env.PATH = `${binDir}:${prevPath ?? ''}`
    try {
      const vpFails: string[] = []
      const vpOks: string[] = []
      runVendorPin({
        root: ROOT,
        ok: (m) => { vpOks.push(m) },
        fail: (_n, d) => { vpFails.push(d) },
        warn: () => {},
        skip: () => {},
      })
      assert.ok(vpFails.length > 0, 'vendor-pin must fail when git exits 128')

      const tsFails: string[] = []
      const tsOks: string[] = []
      runTrackedSecrets({
        root: ROOT,
        ok: (m) => { tsOks.push(m) },
        fail: (_n, d) => { tsFails.push(d) },
        warn: () => {},
        skip: () => {},
      })
      assert.ok(tsFails.length > 0 && tsOks.length === 0, 'tracked-secrets must fail closed when git exits 128')

      const rpFails: string[] = []
      const rpOks: string[] = []
      runRetiredPath({
        root: repoRoot,
        ok: (m) => { rpOks.push(m) },
        fail: (_n, d) => { rpFails.push(d) },
        warn: () => {},
        skip: () => {},
      })
      assert.ok(rpFails.length > 0 && rpOks.length === 0, 'retired-path must fail closed when git exits 128')
    } finally {
      process.env.PATH = prevPath
    }
  })

  it('empty temp root fails closed on md-utf8, client-halves, company-root-carriers, and security-scan', async () => {
    const empty = makeTemp('meta-gate-empty-')
    const checkSync = (label: string, fn: (ctx: Parameters<typeof runMdUtf8>[0]) => void): void => {
      const oks: string[] = []
      const fails: string[] = []
      fn({ root: empty, ok: (m) => { oks.push(m) }, fail: (_n, d) => { fails.push(d) }, warn: () => {}, skip: () => {} })
      assert.ok(fails.length > 0 && oks.length === 0, `${label} must fail closed on empty root`)
    }
    checkSync('md-utf8', runMdUtf8)
    checkSync('client-halves', runClientHalves)
    checkSync('company-root-carriers', runCompanyRootCarriers)

    const secOks: string[] = []
    const secFails: string[] = []
    await runSecurityScan({
      root: empty,
      ok: (m) => { secOks.push(m) },
      fail: (_n, d) => { secFails.push(d) },
      warn: () => {},
      skip: () => {},
    })
    assert.ok(secFails.length > 0 && secOks.length === 0, 'security-scan must fail closed on empty root')
  })

  it('corrupt .jsonl.zstd fails closed in both authorship-audit and quality-loop-audit', () => {
    const root = makeTemp('meta-gate-zstd-')
    const bucket = sessionStoreKey(root)
    writeRel(root, `sessions/${bucket}/s1/session.jsonl.zstd`, Buffer.from([0x28, 0xb5, 0x2f, 0xfd, 0xca, 0xfe]))
    writeRel(
      root,
      '.dsh-company/deliverables/d1/quality-loop/verdict-r1.md',
      '---\nround: 1\nverdict: PASS\nsession: s1\nproducer: s1\n---\n# r1\n',
    )
    for (const rel of ['checks/audit/authorship-audit.ts', 'checks/audit/quality-loop-audit.ts']) {
      const res = spawnSync(
        process.execPath,
        ['--import', 'tsx/esm', join(ROOT, rel), '--workspace', root],
        { cwd: ROOT, encoding: 'utf8', env: { ...process.env, DSH_HOME: root }, timeout: 15_000 },
      )
      assert.equal(res.status, 1, `${rel} must exit 1 on corrupt zstd, got ${String(res.status)} stderr=${res.stderr}`)
    }
  })

  it('external symlink to secret-bearing file is detected by tracked-secrets (no silent skip)', () => {
    const outer = makeTemp('meta-gate-outer-')
    const repo = makeTemp('meta-gate-repo-')
    initGit(repo)
    const fakeSecretVal = ['8pQ3', 'wN7m', 'K2xR', '5vL9', 'tB4c', 'Z6fH'].join('')
    const externalSecret = join(outer, 'ext.env')
    writeFileSync(externalSecret, `${['API', 'KEY'].join('_')}="${fakeSecretVal}"\n`)
    symlinkSync(externalSecret, join(repo, 'linked.env'))
    const fails: string[] = []
    const oks: string[] = []
    runTrackedSecrets({
      root: repo,
      ok: (m) => { oks.push(m) },
      fail: (_n, d) => { fails.push(d) },
      warn: () => {},
      skip: () => {},
    })
    assert.ok(fails.length > 0 && !oks.some(m => m.startsWith('tracked-secrets')), 'tracked-secrets must flag external symlink pointing to secret')
    assert.ok(fails.join('\n').includes('linked.env'))
  })
})

describe('BUG-1171/1172/1173/1174/1180 meta fail-closed matrix', () => {
  it('BUG-1171：目录派生全部 58 道门禁在裸空根（git init 空提交）上严禁纯 PASS 假绿', async () => {
    const gateFiles = readdirSync(join(ROOT, 'checks/gates'))
      .filter(name => name.endsWith('.ts') && !name.endsWith('.d.ts'))
      .sort()
    expect(gateFiles.length).toBeGreaterThanOrEqual(50)
    const empty = makeTemp('meta-all-gates-empty-')
    initGit(empty)
    const offenders: string[] = []
    for (const name of gateFiles) {
      const mod = await import(`../../checks/gates/${name}`) as {
        run: (ctx: Record<string, unknown>) => void | Promise<void>
      }
      const counts = { ok: 0, fail: 0, skip: 0, threw: false }
      try {
        await mod.run({
          root: empty,
          ok: () => { counts.ok += 1 },
          fail: () => { counts.fail += 1 },
          skip: () => { counts.skip += 1 },
          warn: () => {},
          noCache: true,
        })
      } catch {
        counts.threw = true
      }
      const pureGreen = !counts.threw && counts.ok > 0 && counts.fail === 0 && counts.skip === 0
      if (pureGreen) offenders.push(name)
    }
    expect(offenders, `以下门禁在空根上纯 ok 假绿：${offenders.join('、')}`).toEqual([])
  })

  it('BUG-1171：空骨架目录树上 9 道零扫描门禁必须 fail（proposals 与 naming-contract 按合同允许空队列）', async () => {
    const root = makeTemp('meta-skel-gates-')
    for (const d of [
      'packages/company-pack/src/host', 'packages/company-pack/src/client', 'packages/company-pack/src/lib',
      'packages/company-pack/content', '_backlog/_archive/fixed_bugs', 'notes/proposed', 'notes/implemented',
      'tests', 'checks/gates', 'checks/lanes', 'checks/audit', 'probes', 'docs', 'tools', 'snapshots',
    ]) mkdirSync(join(root, d), { recursive: true })
    initGit(root)
    execFileSync('git', ['commit', '-qm', 'empty skeleton', '--allow-empty'], { cwd: root })

    const ids = [
      'tracked-secrets', 'src-layering', 'fix-evidence', 'guard-red-record', 'bare-path',
      'md-links', 'pack-content-paths', 'spec-duplicates', 'tests-literals',
    ]
    for (const id of ids) {
      const mod = await import(`../../checks/gates/${id}.ts`) as {
        run: (ctx: Record<string, unknown>) => void
      }
      const oks: string[] = []
      const fails: string[] = []
      mod.run({
        root,
        ok: (m: string) => { oks.push(m) },
        fail: (n: string) => { fails.push(n) },
        warn: () => {},
        skip: () => {},
      })
      expect(fails.length > 0 || oks.length === 0, `${id} 在零扫描骨架树上不得纯 ok（oks=${oks.join(' | ')}）`).toBe(true)
      expect(oks.length, `${id} 在零扫描骨架树上不得报 PASS：${oks.join(' | ')}`).toBe(0)
    }
  })

  it('BUG-1174：replay-scene-liveness 在场景目录存在但零场景时 fail 而非 ok(×0)', () => {
    const root = makeTemp('meta-replay-zero-')
    writeRel(root, 'snapshots/replay/.keep', '')
    writeRel(root, 'packages/company-pack/content/AGENTS.md', '# handbook\n')
    writeRel(root, 'snapshots/README.md', '# snapshots\n')
    const oks: string[] = []
    const fails: string[] = []
    runReplayLiveness({
      root,
      ok: (m) => { if (m.startsWith('replay-scene-liveness')) oks.push(m) },
      fail: (n, d) => { if (n === 'replay-scene-liveness') fails.push(d) },
      warn: () => {},
      skip: () => {},
    })
    assert.ok(fails.length > 0 && oks.length === 0, `零场景目录不得 PASS：oks=${oks.join('|')} fails=${fails.join('|')}`)
  })

  it('BUG-1180：script-triggers 按 ctx.root 现场扫描，空目录不得沿用安装树快照报 ok', () => {
    const empty = makeTemp('meta-script-trig-')
    const trigOks: string[] = []
    const trigFails: string[] = []
    runScriptTriggers({
      root: empty,
      ok: (m) => { if (m.startsWith('script-triggers')) trigOks.push(m) },
      fail: (n, d) => { if (n === 'script-triggers') trigFails.push(d) },
      warn: () => {},
    })
    assert.ok(trigFails.length > 0 && trigOks.length === 0, `空根不得报 script-triggers ok：${trigOks.join('|')}`)

    // 自定义根里放一份缺「何时跑」的脚本 → 必须点名该脚本而非读安装树
    writeRel(empty, 'probes/bad-probe.ts', '// 状态：常驻\nexport const x = 1\n')
    const missingTrigFails: string[] = []
    runScriptTriggers({
      root: empty,
      ok: () => {},
      fail: (n, d) => { if (n === 'script-triggers') missingTrigFails.push(d) },
      warn: () => {},
    })
    assert.ok(missingTrigFails.some(d => d.includes('bad-probe.ts')), `必须按被检根点名缺头注脚本：${missingTrigFails.join('|')}`)
  })

  it('BUG-1172：tracked-secrets / tracked-token 不得对 >2MB 文件静默跳过凭据扫描', () => {
    const root = makeTemp('meta-big-secret-')
    initGit(root)
    const pad = 'a'.repeat(2.4 * 1024 * 1024)
    const secretValue = ['01234567', '89abcdef', '01234567', '89abcdef'].join('')
    writeRel(root, 'big-config.ts', `const DSH_HUB_TOKEN_CEO='${secretValue}'\n${pad}\n`)
    const oks: string[] = []
    const fails: string[] = []
    runTrackedSecrets({
      root,
      ok: (m) => { oks.push(m) },
      fail: (n, d) => { fails.push(`${n}: ${d}`) },
      warn: () => {},
    })
    assert.ok(fails.some(f => f.startsWith('tracked-secrets')), `>2MB 文件里的硬编码凭据必须被检出：oks=${oks.join('|')}`)
  })

  it('BUG-1173：tracked-portability 不再整树豁免 snapshots/ 且零扫描 fail-closed', () => {
    const root = makeTemp('meta-portability-snap-')
    initGit(root)
    writeRel(root, '.gitattributes', '* text=auto eol=lf\n')
    const homeLike = '/Us' + 'ers/someone/realhome/'
    writeRel(root, 'snapshots/replay/scene/leak.md', `path ${homeLike}\n`)
    execFileSync('git', ['add', '-f', '-A'], { cwd: root })
    execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'snap'], { cwd: root })
    const fails: string[] = []
    const oks: string[] = []
    runTrackedPortability({
      root,
      ok: (m) => { oks.push(m) },
      fail: (n, d) => { fails.push(`${n}: ${d}`) },
      warn: (n, d) => { fails.push(`WARN ${n}: ${d}`) },
    })
    const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' })
    assert.ok(fails.some(f => f.includes('leak.md')), `snapshots/ 内绝对 home 路径必须被检出：fails=${fails.join('|')} oks=${oks.join('|')} tracked=${tracked.trim()}`)
  })
})
