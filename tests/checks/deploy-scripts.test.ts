// 负例留证 2026-12-21：既有守卫 BUG-806 BUG-830（对齐 guard-red-record 扫描口径补记；原测试仍覆盖其回归）
// 状态：常驻
// 何时跑：改 `tools/deploy/restore-local.sh`、`backup-local.sh` 或 `rotate-seat-tokens.ts` 后；`pnpm test:checks`。keyless，秒级。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/deploy-scripts.test.ts`
//
// 为什么：S4 备份/恢复与轮换 CLI 依赖真实 bash/tar/docker 调用顺序与退出码；用 PATH 假 docker 桩
// 在 tests/checks 隔离层实跑脚本，锁定坏归档不删卷、失败不拉空栈、0600 stdout 流备份与 dry-run 零泄漏。
import { execFileSync, spawnSync } from 'node:child_process'
import {
  chmodSync,
  existsSync,
  mkdirSync,
  linkSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'
import { parse } from 'yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

const tempDirs: string[] = []
afterEach(() => {
  while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true })
})

function makeTemp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'dsh-deploy-scripts-'))
  tempDirs.push(dir)
  return dir
}

function makeFakeDocker(binDir: string): string {
  const logFile = join(binDir, 'docker.log')
  const scriptPath = join(binDir, 'docker')
  writeFileSync(
    scriptPath,
    `#!/usr/bin/env bash
set -euo pipefail
echo "$*" >> "$FAKE_DOCKER_LOG"
if [[ "\${1:-}" == "compose" ]]; then
  if [[ "\${FAKE_DOCKER_COMPOSE_START_FAIL:-0}" == "1" && "$*" == *" start"* ]]; then exit 1; fi
  exit 0
fi
if [[ "\${1:-}" == "run" ]]; then
  shift
  if [[ "\${FAKE_DOCKER_RUN_FAIL:-0}" == "1" ]]; then
    echo "simulated docker run failure" >&2
    exit 1
  fi
  # Parse -v mounts (<host>:<container>[:ro])
  archive_host=""
  while [[ $# -gt 0 ]]; do
    case "$1" in
      --rm) shift ;;
      -v)
        spec="$2"
        shift 2
        if [[ "$spec" == *":/backup/restore.tgz"* ]]; then
          archive_host="\${spec%%:*}"
        fi
        ;;
      *)
        break
        ;;
    esac
  done
  # Next arg is image name
  shift
  if [[ "\${1:-}" == "tar" ]]; then
    # Backup mode: forward tar args (including --exclude flags) and rewrite /data to FAKE_DATA_ROOT.
    shift
    tar_args=()
    for arg in "$@"; do
      if [[ "$arg" == "/data" ]]; then tar_args+=("$FAKE_DATA_ROOT"); else tar_args+=("$arg"); fi
    done
    tar "\${tar_args[@]}"
    exit 0
  fi
  if [[ "\${1:-}" == "sh" || "\${1:-}" == "bash" ]]; then
    # Restore mode: rewrite /data and /backup/restore.tgz to fake local dirs
    shift 2 # (ba)sh -eu(o pipefail)
    if [[ "\${1:-}" == "pipefail" ]]; then shift; fi
    shift   # -c
    code="$1"
    shift 2 # code _
    patched="\${code//\\/data\\//$FAKE_DATA_ROOT/}"
    patched="\${patched//\\/backup\\/restore.tgz/$archive_host}"
    exec bash -euo pipefail -c "$patched" _ "$@"
  fi
fi
echo "unexpected fake docker args: $*" >&2
exit 99
`,
    { mode: 0o755 },
  )
  chmodSync(scriptPath, 0o755)
  return logFile
}

function createVolumeTree(dataRoot: string, marker: string, prefix = 'company-s4'): void {
  const volumes = [
    `${prefix}-hub-data`,
    `${prefix}-ceo-home`, `${prefix}-ceo-workspace`,
    `${prefix}-cfo-home`, `${prefix}-cfo-workspace`,
    `${prefix}-cmo-home`, `${prefix}-cmo-workspace`,
    `${prefix}-vp-eng-home`, `${prefix}-vp-eng-workspace`,
    `${prefix}-vp-sales-home`, `${prefix}-vp-sales-workspace`,
    `${prefix}-coo-home`, `${prefix}-coo-workspace`,
  ]
  for (const vol of volumes) {
    mkdirSync(join(dataRoot, vol), { recursive: true })
    writeFileSync(join(dataRoot, vol, 'marker.txt'), `${marker}:${vol}\n`)
  }
}

function createTraversalTgz(targetPath: string, entryName: string, body: string): void {
  const header = Buffer.alloc(512, 0)
  header.write(entryName, 0, 'utf8')
  header.write('0000644\0', 100, 'ascii')
  header.write('0000000\0', 108, 'ascii')
  header.write('0000000\0', 116, 'ascii')
  const payload = Buffer.from(body, 'utf8')
  header.write(`${payload.byteLength.toString(8).padStart(11, '0')}\0`, 124, 'ascii')
  header.write('00000000000\0', 136, 'ascii')
  header.write('        ', 148, 'ascii')
  header.write('0', 156, 'ascii')
  let sum = 0
  for (let i = 0; i < 512; i += 1) sum += header[i] ?? 0
  header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 'ascii')
  const padLen = (512 - (payload.byteLength % 512)) % 512
  const tarBuf = Buffer.concat([header, payload, Buffer.alloc(padLen, 0), Buffer.alloc(1024, 0)])
  writeFileSync(targetPath, gzipSync(tarBuf))
}

describe('deploy shell scripts & rotate-seat-tokens CLI (BUG-806 / BUG-830)', () => {
  it('restore-local.sh rejects corrupt, traversal, partial, and bad-top archives BEFORE stopping stack', () => {
    const dir = makeTemp()
    const binDir = join(dir, 'bin')
    mkdirSync(binDir)
    const logFile = makeFakeDocker(binDir)
    const envFile = join(dir, 's4.env')
    writeFileSync(envFile, 'DSH_HUB_COMPANY_ID=co\n', { mode: 0o600 })
    const dataRoot = join(dir, 'data')
    createVolumeTree(dataRoot, 'live')

    const baseEnv = {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH ?? ''}`,
      FAKE_DOCKER_LOG: logFile,
      FAKE_DATA_ROOT: dataRoot,
      S4_ENV_FILE: envFile,
    }

    const corrupt = join(dir, 'corrupt.tgz')
    writeFileSync(corrupt, 'not-a-gzip')
    const resCorrupt = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), corrupt, '--yes'], { env: baseEnv, encoding: 'utf8' })
    expect(resCorrupt.status).not.toBe(0)

    const traversal = join(dir, 'traversal.tgz')
    createTraversalTgz(traversal, 'company-s4-hub-data/../../evil.txt', 'evil')
    const resTrav = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), traversal, '--yes'], { env: baseEnv, encoding: 'utf8' })
    expect(resTrav.status).not.toBe(0)
    expect(resTrav.stderr).toContain('path traversal')

    const absPath = join(dir, 'abs.tgz')
    createTraversalTgz(absPath, '/etc/evil.txt', 'evil')
    const resAbs = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), absPath, '--yes'], { env: baseEnv, encoding: 'utf8' })
    expect(resAbs.status).not.toBe(0)
    expect(resAbs.stderr).toContain('absolute path')

    const srcHubOnly = join(dir, 'hub-only')
    mkdirSync(join(srcHubOnly, 'company-s4-hub-data'), { recursive: true })
    writeFileSync(join(srcHubOnly, 'company-s4-hub-data', 'x.txt'), 'x')
    const hubOnlyArchive = join(dir, 'hub-only.tgz')
    execFileSync('tar', ['czf', hubOnlyArchive, '-C', srcHubOnly, '.'])
    const resHubOnly = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), hubOnlyArchive, '--yes'], { env: baseEnv, encoding: 'utf8' })
    expect(resHubOnly.status).not.toBe(0)
    expect(resHubOnly.stderr).toContain('missing required volume(s)')

    const srcBadTop = join(dir, 'bad-top')
    mkdirSync(join(srcBadTop, 'rogue-dir'), { recursive: true })
    writeFileSync(join(srcBadTop, 'rogue-dir', 'x.txt'), 'x')
    const badTopArchive = join(dir, 'bad-top.tgz')
    execFileSync('tar', ['czf', badTopArchive, '-C', srcBadTop, '.'])
    const resBadTop = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), badTopArchive, '--yes'], { env: baseEnv, encoding: 'utf8' })
    expect(resBadTop.status).not.toBe(0)

    expect(existsSync(logFile)).toBe(false)
    expect(readFileSync(join(dataRoot, 'company-s4-hub-data', 'marker.txt'), 'utf8')).toBe('live:company-s4-hub-data\n')
    expect(readFileSync(join(dataRoot, 'company-s4-ceo-home', 'marker.txt'), 'utf8')).toBe('live:company-s4-ceo-home\n')
  })

  it('restore-local.sh rejects symlink volume directory inside staging before deleting any volume', () => {
    const dir = makeTemp()
    const binDir = join(dir, 'bin')
    mkdirSync(binDir)
    const logFile = makeFakeDocker(binDir)
    const envFile = join(dir, 's4.env')
    writeFileSync(envFile, 'DSH_HUB_COMPANY_ID=co\n', { mode: 0o600 })
    const liveData = join(dir, 'live-data')
    createVolumeTree(liveData, 'live')

    const symSrc = join(dir, 'sym-src')
    createVolumeTree(symSrc, 'bad')
    rmSync(join(symSrc, 'company-s4-ceo-home'), { recursive: true, force: true })
    symlinkSync(join(symSrc, 'company-s4-hub-data'), join(symSrc, 'company-s4-ceo-home'))
    const symArchive = join(dir, 'sym.tgz')
    execFileSync('tar', ['czf', symArchive, '-C', symSrc, '.'])

    const symRes = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), symArchive, '--yes'], {
      env: {
        ...process.env,
        PATH: `${binDir}:${process.env.PATH ?? ''}`,
        FAKE_DOCKER_LOG: logFile,
        FAKE_DATA_ROOT: liveData,
        S4_ENV_FILE: envFile,
      },
      encoding: 'utf8',
    })
    expect(symRes.status).not.toBe(0)
    expect(symRes.stderr).toContain('symlink')
    if (existsSync(logFile)) expect(readFileSync(logFile, 'utf8')).not.toContain('up -d')
    expect(readFileSync(join(liveData, 'company-s4-hub-data', 'marker.txt'), 'utf8')).toBe('live:company-s4-hub-data\n')
    expect(readFileSync(join(liveData, 'company-s4-ceo-home', 'marker.txt'), 'utf8')).toBe('live:company-s4-ceo-home\n')
  })

  it('restore-local.sh leaves stack stopped on container failure and replaces cleanly on valid archive', () => {
    const dir = makeTemp()
    const binDir = join(dir, 'bin')
    mkdirSync(binDir)
    const logFile = makeFakeDocker(binDir)
    const envFile = join(dir, 's4.env')
    writeFileSync(envFile, 'DSH_HUB_COMPANY_ID=co\n', { mode: 0o600 })
    const liveData = join(dir, 'live-data')
    createVolumeTree(liveData, 'old')
    writeFileSync(join(liveData, 'company-s4-ceo-home', 'extra-after-backup.txt'), 'should-vanish')

    const backupSrc = join(dir, 'backup-src')
    createVolumeTree(backupSrc, 'restored')
    const archive = join(dir, 'valid.tgz')
    execFileSync('tar', ['czf', archive, '-C', backupSrc, '.'])

    const failRes = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), archive, '--yes'], {
      env: {
        ...process.env,
        PATH: `${binDir}:${process.env.PATH ?? ''}`,
        FAKE_DOCKER_LOG: logFile,
        FAKE_DATA_ROOT: liveData,
        FAKE_DOCKER_RUN_FAIL: '1',
        S4_ENV_FILE: envFile,
      },
      encoding: 'utf8',
    })
    expect(failRes.status).not.toBe(0)
    const failLog = readFileSync(logFile, 'utf8')
    expect(failLog).toContain('compose ')
    expect(failLog).not.toContain('up -d')
    expect(readFileSync(join(liveData, 'company-s4-hub-data', 'marker.txt'), 'utf8')).toBe('old:company-s4-hub-data\n')

    rmSync(logFile)
    const okRes = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), archive, '--yes'], {
      env: {
        ...process.env,
        PATH: `${binDir}:${process.env.PATH ?? ''}`,
        FAKE_DOCKER_LOG: logFile,
        FAKE_DATA_ROOT: liveData,
        S4_ENV_FILE: envFile,
      },
      encoding: 'utf8',
    })
    expect(okRes.status, okRes.stderr).toBe(0)
    const okLog = readFileSync(logFile, 'utf8')
    expect(okLog).toContain('up -d')
    expect(readFileSync(join(liveData, 'company-s4-hub-data', 'marker.txt'), 'utf8')).toBe('restored:company-s4-hub-data\n')
    expect(existsSync(join(liveData, 'company-s4-ceo-home', 'extra-after-backup.txt'))).toBe(false)
  })

  it('backup-local.sh streams stdout into 0600 archive without /backup bind mount and cleans temp on failure', () => {
    const dir = makeTemp()
    const binDir = join(dir, 'bin')
    mkdirSync(binDir)
    const logFile = makeFakeDocker(binDir)
    const envFile = join(dir, 's4.env')
    writeFileSync(envFile, 'DSH_HUB_COMPANY_ID=co\n', { mode: 0o600 })
    const dataRoot = join(dir, 'data')
    createVolumeTree(dataRoot, 'live')
    const outDir = join(dir, 'backups')

    const okRes = spawnSync('bash', [join(ROOT, 'tools/deploy/backup-local.sh')], {
      env: {
        ...process.env,
        PATH: `${binDir}:${process.env.PATH ?? ''}`,
        FAKE_DOCKER_LOG: logFile,
        FAKE_DATA_ROOT: dataRoot,
        S4_ENV_FILE: envFile,
        S4_BACKUP_DIR: outDir,
      },
      encoding: 'utf8',
    })
    expect(okRes.status, okRes.stderr).toBe(0)
    const files = readdirSync(outDir)
    expect(files).toHaveLength(1)
    expect(files[0]).toMatch(/^s4-local-.*\.tgz$/u)
    expect(statSync(join(outDir, files[0]!)).mode & 0o777).toBe(0o600)
    const okLog = readFileSync(logFile, 'utf8')
    expect(okLog).not.toContain(':/backup')
    expect(okLog).toContain(' start')

    const failDir = join(dir, 'backups-fail')
    rmSync(logFile)
    const failRes = spawnSync('bash', [join(ROOT, 'tools/deploy/backup-local.sh')], {
      env: {
        ...process.env,
        PATH: `${binDir}:${process.env.PATH ?? ''}`,
        FAKE_DOCKER_LOG: logFile,
        FAKE_DATA_ROOT: dataRoot,
        FAKE_DOCKER_RUN_FAIL: '1',
        S4_ENV_FILE: envFile,
        S4_BACKUP_DIR: failDir,
      },
      encoding: 'utf8',
    })
    expect(failRes.status).not.toBe(0)
    expect(readdirSync(failDir)).toEqual([])
    expect(readFileSync(logFile, 'utf8')).toContain(' start')
  })

  it('rotate-seat-tokens.ts supports --help, dry-run without token leak, and --revoke-browser-only', () => {
    const dir = makeTemp()
    const envPath = join(dir, 's4.env')
    const sentinel = 'sentinel-token-never-print-123'
    const origEnv = `DSH_HUB_ADMIN_TOKEN=${sentinel}\nDSH_HUB_TOKEN_CFO=cfo-hub-old\nDSH_NODE_TOKEN_CFO=cfo-node-old\n`
    writeFileSync(envPath, origEnv, { mode: 0o600 })

    const helpRes = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'tools/deploy/rotate-seat-tokens.ts'), '--help'],
      { encoding: 'utf8' },
    )
    expect(helpRes.status).toBe(0)
    expect(helpRes.stdout).toContain('--apply')

    const dryRes = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'tools/deploy/rotate-seat-tokens.ts'), '--env', envPath, '--roles', 'cfo'],
      { encoding: 'utf8' },
    )
    expect(dryRes.status, dryRes.stderr).toBe(0)
    expect(dryRes.stdout).toContain('[dry-run]')
    expect(dryRes.stdout).not.toContain(sentinel)
    expect(dryRes.stdout).not.toContain('cfo-hub-old')
    expect(readFileSync(envPath, 'utf8')).toBe(origEnv)

    const nodeHome = join(dir, 'node-home')
    mkdirSync(nodeHome)
    const credsPath = join(nodeHome, '.credentials.yaml')
    writeFileSync(
      credsPath,
      [
        'version: 1',
        'refs:',
        '  TEST_REF: ref-val',
        'records:',
        '  client-connection/browser-session:',
        '    kind: grant',
        '    payload:',
        '      version: 1',
        '      secret: secret-val',
        '  keep/other:',
        '    kind: grant',
        '    payload:',
        '      ok: true',
        '',
      ].join('\n'),
      { mode: 0o600 },
    )
    const revokeRes = spawnSync(
      process.execPath,
      [
        '--import', 'tsx/esm',
        join(ROOT, 'tools/deploy/rotate-seat-tokens.ts'),
        '--revoke-browser-only',
        '--node-home', nodeHome,
        '--apply',
      ],
      { encoding: 'utf8' },
    )
    expect(revokeRes.status, revokeRes.stderr).toBe(0)
    expect(statSync(credsPath).mode & 0o777).toBe(0o600)
    const parsed = parse(readFileSync(credsPath, 'utf8')) as {
      readonly refs?: Record<string, string>
      readonly records?: Record<string, unknown>
    }
    expect(parsed.refs?.TEST_REF).toBe('ref-val')
    expect(parsed.records?.['client-connection/browser-session']).toBeUndefined()
    expect(parsed.records?.['keep/other']).toEqual({ kind: 'grant', payload: { ok: true } })
  })

  it('verify-docker.ts --help exits 0 and --quick validates base/cloud compose and Caddyfile via docker stub', () => {
    const dir = makeTemp()
    const binDir = join(dir, 'bin')
    mkdirSync(binDir)
    const logFile = join(dir, 'verify-docker.log')
    const dockerStub = join(binDir, 'docker')
    writeFileSync(
      dockerStub,
      `#!/usr/bin/env bash
set -euo pipefail
echo "$*" >> "$FAKE_DOCKER_LOG"
case "\${1:-}" in
  info)
    echo "29.1.3 linux/arm64"
    exit 0
    ;;
  compose)
    exit 0
    ;;
  run)
    if [[ "\${FAKE_CADDY_FAIL:-0}" == "1" ]]; then
      echo "invalid caddyfile" >&2
      exit 1
    fi
    echo "Valid configuration"
    echo '{"Strict-Transport-Security":"max-age=31536000","Set-Cookie":[{"replace":"; Secure"}]}'
    exit 0
    ;;
esac
echo "unexpected args: $*" >&2
exit 99
`,
      { mode: 0o755 },
    )
    chmodSync(dockerStub, 0o755)

    const helpRes = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'tools/deploy/verify-docker.ts'), '--help'],
      { encoding: 'utf8' },
    )
    expect(helpRes.status).toBe(0)
    expect(helpRes.stdout).toContain('--quick')

    const stubEnv = { ...process.env, PATH: `${binDir}:${process.env.PATH ?? ''}`, FAKE_DOCKER_LOG: logFile }
    const okRes = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'tools/deploy/verify-docker.ts'), '--quick'],
      { encoding: 'utf8', env: stubEnv },
    )
    expect(okRes.status, okRes.stderr).toBe(0)
    const logged = readFileSync(logFile, 'utf8')
    expect(logged).toContain('info --format')
    expect(logged).toContain('tools/deploy/compose.yaml config --quiet')
    expect(logged).toContain('tools/deploy/cloud/compose.tls.yaml config --quiet')
    expect(logged).toContain('caddy validate --config /etc/caddy/Caddyfile')

    const failRes = spawnSync(
      process.execPath,
      ['--import', 'tsx/esm', join(ROOT, 'tools/deploy/verify-docker.ts'), '--quick'],
      { encoding: 'utf8', env: { ...stubEnv, FAKE_CADDY_FAIL: '1' } },
    )
    expect(failRes.status).not.toBe(0)
    expect(failRes.stderr).toContain('caddy validate/adapt')
  })
})


// 负例留证 2026-12-21：BUG-865 —— backup-local 的 cleanup 用 || true 吞掉 compose start 失败。
it('BUG-865：backup-local restart failure exits nonzero', () => {
  const dir = makeTemp()
  const binDir = join(dir, 'bin')
  mkdirSync(binDir)
  const logFile = makeFakeDocker(binDir)
  const envFile = join(dir, 's4.env')
  writeFileSync(envFile, 'DSH_HUB_COMPANY_ID=co\n', { mode: 0o600 })
  const dataRoot = join(dir, 'data')
  createVolumeTree(dataRoot, 'live')
  const res = spawnSync('bash', [join(ROOT, 'tools/deploy/backup-local.sh')], {
    env: { ...process.env, PATH: `${binDir}:${process.env.PATH ?? ''}`, FAKE_DOCKER_LOG: logFile, FAKE_DATA_ROOT: dataRoot, S4_ENV_FILE: envFile, S4_BACKUP_DIR: join(dir, 'out'), FAKE_DOCKER_COMPOSE_START_FAIL: '1' },
    encoding: 'utf8',
  })
  expect(res.status).not.toBe(0)
  expect(readFileSync(logFile, 'utf8')).toContain('start')
})

// 负例留证 2026-12-21：BUG-847 —— 归档内嵌套 symlink 未被顶层检查拦截。
it('BUG-847：restore-local rejects nested symlink/hardlink before touching volumes', () => {
  const dir = makeTemp()
  const envFile = join(dir, 's4.env')
  writeFileSync(envFile, 'DSH_HUB_COMPANY_ID=co\n', { mode: 0o600 })
  const live = join(dir, 'data')
  createVolumeTree(live, 'live')
  for (const kind of ['symlink', 'hardlink'] as const) {
    const src = join(dir, `src-${kind}`)
    createVolumeTree(src, 'bad')
    if (kind === 'symlink') symlinkSync('/app/target', join(src, 'company-s4-ceo-home', '.env'))
    else {
      writeFileSync(join(src, 'company-s4-hub-data', 'hub.sqlite'), 'secret')
      linkSync(join(src, 'company-s4-hub-data', 'hub.sqlite'), join(src, 'company-s4-ceo-home', 'exfil.sqlite'))
    }
    const archive = join(dir, `${kind}.tgz`)
    execFileSync('tar', ['czf', archive, '-C', src, '.'])
    const res = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), archive, '--yes'], {
      env: { ...process.env, S4_ENV_FILE: envFile }, encoding: 'utf8',
    })
    expect(res.status).not.toBe(0)
    expect(res.stderr).toContain(kind)
    expect(readFileSync(join(live, 'company-s4-hub-data', 'marker.txt'), 'utf8')).toBe('live:company-s4-hub-data\n')
  }
})

// 负例留证 2026-12-23：BUG-1123 —— backup-local.sh 原样打包 node-entry.ts 的 dsh-company-pack 软链，restore-local.sh 100% 拒绝真实备份。
it('BUG-1123：真实 node-entry 软链布局经 backup-local → restore-local --yes 成功往返', () => {
  const dir = makeTemp()
  const binDir = join(dir, 'bin')
  mkdirSync(binDir)
  const logFile = makeFakeDocker(binDir)
  const envFile = join(dir, 's4.env')
  writeFileSync(envFile, 'DSH_HUB_COMPANY_ID=co\n', { mode: 0o600 })
  const dataRoot = join(dir, 'data')
  createVolumeTree(dataRoot, 'live')
  const packDir = join(dir, 'fake-pack')
  mkdirSync(packDir, { recursive: true })
  const linkDir = join(dataRoot, 'company-s4-ceo-home', 'profiles', 'company', 'node_modules')
  mkdirSync(linkDir, { recursive: true })
  writeFileSync(join(dataRoot, 'company-s4-ceo-home', 'profiles', 'company', 'package.json'), '{"name":"keep-me"}\n')
  symlinkSync(packDir, join(linkDir, 'dsh-company-pack'))
  const outDir = join(dir, 'backups')
  const baseEnv = {
    ...process.env,
    PATH: `${binDir}:${process.env.PATH ?? ''}`,
    FAKE_DOCKER_LOG: logFile,
    FAKE_DATA_ROOT: dataRoot,
    S4_ENV_FILE: envFile,
    S4_BACKUP_DIR: outDir,
  }
  const bk = spawnSync('bash', [join(ROOT, 'tools/deploy/backup-local.sh')], { env: baseEnv, encoding: 'utf8' })
  expect(bk.status, bk.stderr).toBe(0)
  const archive = join(outDir, readdirSync(outDir)[0]!)
  const rs = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), archive, '--yes'], { env: baseEnv, encoding: 'utf8' })
  expect(rs.status, rs.stderr).toBe(0)
  expect(readFileSync(join(dataRoot, 'company-s4-ceo-home', 'profiles', 'company', 'package.json'), 'utf8')).toBe('{"name":"keep-me"}\n')
})

// 负例留证 2026-12-23：BUG-1125 —— restore-local.sh 移动活卷前未挂 ERR trap 且 rollback 在 set -e 下中途中断或误删未移动活文件。
it('BUG-1125：restore-local.sh 备份期 mv 失败时不删未移动活文件且回滚全部已移卷', () => {
  const dir = makeTemp()
  const binDir = join(dir, 'bin')
  mkdirSync(binDir)
  const logFile = makeFakeDocker(binDir)
  const envFile = join(dir, 's4.env')
  writeFileSync(envFile, 'DSH_HUB_COMPANY_ID=co\n', { mode: 0o600 })
  const liveData = join(dir, 'live-data')
  createVolumeTree(liveData, 'live')
  writeFileSync(join(liveData, 'company-s4-cmo-home', 'stay-alive.txt'), 'must-survive\n')
  const backupSrc = join(dir, 'backup-src')
  createVolumeTree(backupSrc, 'new')
  const archive = join(dir, 'valid.tgz')
  execFileSync('tar', ['czf', archive, '-C', backupSrc, '.'])

  const realMv = spawnSync('which', ['mv'], { encoding: 'utf8' }).stdout.trim()
  const mvShim = join(binDir, 'mv')
  writeFileSync(
    mvShim,
    `#!/usr/bin/env bash\nif [[ "$*" == *"stay-alive.txt"* ]]; then echo "simulated mv failure" >&2; exit 1; fi\nexec "${realMv}" "$@"\n`,
    { mode: 0o755 },
  )
  const rs = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), archive, '--yes'], {
    env: {
      ...process.env,
      PATH: `${binDir}:${process.env.PATH ?? ''}`,
      FAKE_DOCKER_LOG: logFile,
      FAKE_DATA_ROOT: liveData,
      S4_ENV_FILE: envFile,
    },
    encoding: 'utf8',
  })
  expect(rs.status).not.toBe(0)
  expect(readFileSync(join(liveData, 'company-s4-hub-data', 'marker.txt'), 'utf8')).toBe('live:company-s4-hub-data\n')
  expect(readFileSync(join(liveData, 'company-s4-cmo-home', 'marker.txt'), 'utf8')).toBe('live:company-s4-cmo-home\n')
  expect(readFileSync(join(liveData, 'company-s4-cmo-home', 'stay-alive.txt'), 'utf8')).toBe('must-survive\n')
})

// 负例留证 2026-12-23：验证 S4 完整 node-entry.ts 目录布局（含 profiles/company/*.yml、.env 0600、
// collaboration.json、bundle-manifest.json、hub.sqlite 与 node_modules/dsh-company-pack 软链）经备份→清空→恢复逐字节一致且包内零软链。
it('S4 full node-entry layout: backup-local → wipe → restore-local --yes restores byte-for-byte and excludes pack symlink', () => {
  const dir = makeTemp()
  const binDir = join(dir, 'bin')
  mkdirSync(binDir)
  const logFile = makeFakeDocker(binDir)
  const envFile = join(dir, 's4.env')
  writeFileSync(envFile, 'DSH_HUB_COMPANY_ID=co\n', { mode: 0o600 })
  const dataRoot = join(dir, 'data')
  createVolumeTree(dataRoot, 'live')

  const packDir = join(dir, 'fake-pack')
  mkdirSync(packDir, { recursive: true })
  const ceoHome = join(dataRoot, 'company-s4-ceo-home')
  const ceoWs = join(dataRoot, 'company-s4-ceo-workspace')
  const profileDir = join(ceoHome, 'profiles', 'company')
  mkdirSync(join(profileDir, 'node_modules'), { recursive: true })
  mkdirSync(join(ceoHome, 'duty-workspace', '.dsh-company'), { recursive: true })
  mkdirSync(join(ceoWs, '.dsh-company'), { recursive: true })

  const pkgContent = '{"name":"dsh-profile-company","private":true}\n'
  const cordisYml = '[]\n'
  const cordisPatch = '- name: company-node\n'
  const envContent = 'DSH_HUB_COMPANY_ID=co\nDSH_NODE_ROLE=ceo\n'
  const collabContent = '{"enabled":true,"self":"ceo"}\n'
  const manifestContent = '{"schema":1,"version":"0.14.2"}\n'
  const hubBytes = Buffer.from('SQLite format 3\u0000synthetic-hub-bytes')

  writeFileSync(join(profileDir, 'package.json'), pkgContent)
  writeFileSync(join(profileDir, 'cordis.yml'), cordisYml)
  writeFileSync(join(profileDir, 'cordis.patch.yml'), cordisPatch)
  symlinkSync(packDir, join(profileDir, 'node_modules', 'dsh-company-pack'))
  writeFileSync(join(ceoHome, '.env'), envContent, { mode: 0o600 })
  chmodSync(join(ceoHome, '.env'), 0o600)
  writeFileSync(join(ceoHome, 'duty-workspace', '.dsh-company', 'bundle-manifest.json'), manifestContent)
  writeFileSync(join(ceoWs, '.dsh-company', 'collaboration.json'), collabContent)
  writeFileSync(join(dataRoot, 'company-s4-hub-data', 'hub.sqlite'), hubBytes)

  const outDir = join(dir, 'backups')
  const baseEnv = {
    ...process.env,
    PATH: `${binDir}:${process.env.PATH ?? ''}`,
    FAKE_DOCKER_LOG: logFile,
    FAKE_DATA_ROOT: dataRoot,
    S4_ENV_FILE: envFile,
    S4_BACKUP_DIR: outDir,
  }
  const bk = spawnSync('bash', [join(ROOT, 'tools/deploy/backup-local.sh')], { env: baseEnv, encoding: 'utf8' })
  expect(bk.status, bk.stderr).toBe(0)
  const archive = join(outDir, readdirSync(outDir)[0]!)
  const list = execFileSync('tar', ['-tzf', archive], { encoding: 'utf8' })
  expect(list).not.toContain('dsh-company-pack')
  const details = execFileSync('tar', ['-tvzf', archive], { encoding: 'utf8' })
  expect(details.split('\n').filter(Boolean).every(line => line.startsWith('-') || line.startsWith('d'))).toBe(true)

  // Wipe volume contents completely before restore to prove full recovery rather than residual files.
  rmSync(dataRoot, { recursive: true, force: true })
  createVolumeTree(dataRoot, 'wiped')

  const rs = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), archive, '--yes'], { env: baseEnv, encoding: 'utf8' })
  expect(rs.status, rs.stderr).toBe(0)
  expect(readFileSync(join(profileDir, 'package.json'), 'utf8')).toBe(pkgContent)
  expect(readFileSync(join(profileDir, 'cordis.yml'), 'utf8')).toBe(cordisYml)
  expect(readFileSync(join(profileDir, 'cordis.patch.yml'), 'utf8')).toBe(cordisPatch)
  expect(readFileSync(join(ceoHome, '.env'), 'utf8')).toBe(envContent)
  expect(statSync(join(ceoHome, '.env')).mode & 0o777).toBe(0o600)
  expect(readFileSync(join(ceoHome, 'duty-workspace', '.dsh-company', 'bundle-manifest.json'), 'utf8')).toBe(manifestContent)
  expect(readFileSync(join(ceoWs, '.dsh-company', 'collaboration.json'), 'utf8')).toBe(collabContent)
  expect(readFileSync(join(dataRoot, 'company-s4-hub-data', 'hub.sqlite'))).toEqual(hubBytes)
})

it('stack.ts supports subset up, safe down, latest URL redaction, and missing-env fail-fast via docker stub', () => {
  const dir = makeTemp()
  const binDir = join(dir, 'bin')
  mkdirSync(binDir)
  const logFile = join(dir, 'stack-docker.log')
  const envFile = join(dir, 's4-local.env')
  writeFileSync(envFile, 'DSH_HUB_COMPANY_ID=co\n', { mode: 0o600 })
  const dockerStub = join(binDir, 'docker')
  writeFileSync(
    dockerStub,
    `#!/usr/bin/env bash
set -euo pipefail
echo "$*" >> "$FAKE_DOCKER_LOG"
case "\${1:-}" in
  compose)
    exit 0
    ;;
  inspect)
    if [[ "\${FAKE_DAEMON_DOWN:-0}" == "1" ]]; then
      echo "Cannot connect to the Docker daemon at unix:///var/run/docker.sock" >&2
      exit 1
    fi
    if [[ "\${4:-}" == "company-s4-ceo" ]]; then
      echo "running"
      echo "2026-12-26T00:10:05.000000000Z"
      exit 0
    fi
    echo "Error: No such object: \${4:-}" >&2
    exit 1
    ;;
  logs)
    if [[ "\${FAKE_LOGS_FAIL:-0}" == "1" ]]; then
      echo "log stream failed" >&2
      exit 1
    fi
    echo "dsh web: http://127.0.0.1:3181/?token=old-stale-tok"
    echo "dsh web: http://127.0.0.1:3181/?token=fresh-live-tok"
    echo "stderr noise dsh web: http://evil.example/?token=hijack" >&2
    exit 0
    ;;
esac
echo "unexpected args: $*" >&2
exit 99
`,
    { mode: 0o755 },
  )
  chmodSync(dockerStub, 0o755)
  const stubEnv = { ...process.env, PATH: `${binDir}:${process.env.PATH ?? ''}`, FAKE_DOCKER_LOG: logFile }
  const runStack = (args: readonly string[]) =>
    spawnSync(process.execPath, ['--import', 'tsx/esm', join(ROOT, 'tools/deploy/stack.ts'), ...args], {
      encoding: 'utf8',
      env: stubEnv,
    })

  const helpRes = runStack(['--help'])
  expect(helpRes.status).toBe(0)
  expect(helpRes.stdout).toContain('--seats')

  const missingEnvRes = runStack(['up', '--env', join(dir, 'does-not-exist.env')])
  expect(missingEnvRes.status).not.toBe(0)
  expect(missingEnvRes.stderr).toContain('prepare-env.ts')

  const dryRes = runStack(['up', '--seats', 'ceo,cfo', '--env', envFile, '--dry-run'])
  expect(dryRes.status, dryRes.stderr).toBe(0)
  expect(dryRes.stdout).toContain('up -d hub ceo cfo')

  const upRes = runStack(['up', '--seats', 'core', '--env', envFile])
  expect(upRes.status, upRes.stderr).toBe(0)

  const downRes = runStack(['down', '--env', envFile])
  expect(downRes.status, downRes.stderr).toBe(0)

  const logged = readFileSync(logFile, 'utf8')
  expect(logged).toContain('up -d hub ceo cfo cmo')
  expect(logged).toContain(' down\n')
  expect(logged).not.toContain(' -v')

  const urlsRedacted = runStack(['urls', '--seats', 'ceo,cfo'])
  expect(urlsRedacted.status, urlsRedacted.stderr).toBe(0)
  expect(urlsRedacted.stdout).toContain('http://127.0.0.1:3181/?token=<redacted>')
  expect(urlsRedacted.stdout).not.toContain('fresh-live-tok')
  expect(urlsRedacted.stdout).not.toContain('old-stale-tok')
  expect(urlsRedacted.stdout).toContain('absent')

  const urlsRaw = runStack(['urls', '--seats', 'ceo', '--show-token'])
  expect(urlsRaw.status, urlsRaw.stderr).toBe(0)
  expect(urlsRaw.stdout).toContain('http://127.0.0.1:3181/?token=fresh-live-tok')
  expect(urlsRaw.stdout).not.toContain('old-stale-tok')
  expect(urlsRaw.stdout).not.toContain('hijack')
  expect(readFileSync(logFile, 'utf8')).toContain('logs --since 2026-12-26T00:10:04.000Z company-s4-ceo')

  const daemonDown = spawnSync(
    process.execPath,
    ['--import', 'tsx/esm', join(ROOT, 'tools/deploy/stack.ts'), 'urls', '--seats', 'ceo'],
    { encoding: 'utf8', env: { ...stubEnv, FAKE_DAEMON_DOWN: '1' } },
  )
  expect(daemonDown.status).not.toBe(0)
  expect(daemonDown.stderr).toContain('Cannot connect to the Docker daemon')

  const logsFail = spawnSync(
    process.execPath,
    ['--import', 'tsx/esm', join(ROOT, 'tools/deploy/stack.ts'), 'urls', '--seats', 'ceo'],
    { encoding: 'utf8', env: { ...stubEnv, FAKE_LOGS_FAIL: '1' } },
  )
  expect(logsFail.status).not.toBe(0)
  expect(logsFail.stderr).toContain('docker logs failed')
})

it('tools/sim/deploy/run.ts supports --help and fails fast on missing env, missing --live-llm key, or unsafe --cleanup', () => {
  const dir = makeTemp()
  const runSim = (args: readonly string[], extraEnv?: NodeJS.ProcessEnv) =>
    spawnSync(process.execPath, ['--import', 'tsx/esm', join(ROOT, 'tools/sim/deploy/run.ts'), ...args], {
      encoding: 'utf8',
      env: { ...process.env, DEEPSEEK_API_KEY: '', ...extraEnv },
    })

  const helpRes = runSim(['--help'])
  expect(helpRes.status, helpRes.stderr).toBe(0)
  expect(helpRes.stdout).toContain('--live-llm')
  expect(helpRes.stdout).toContain('--cleanup')
  expect(helpRes.stdout).toContain('--isolated')

  const missingEnvRes = runSim(['--env', join(dir, 'nope.env')])
  expect(missingEnvRes.status).not.toBe(0)
  expect(missingEnvRes.stderr).toContain('prepare-env.ts')

  const envNoKey = join(dir, 'no-key.env')
  writeFileSync(
    envNoKey,
    'DSH_HUB_COMPANY_ID=co-sim\nDSH_HUB_TOKEN_CEO=tok-ceo\nDSH_HUB_TOKEN_CFO=tok-cfo\nDSH_HUB_TOKEN_CMO=tok-cmo\n',
    { mode: 0o600 },
  )
  const missingKeyRes = runSim(['--env', envNoKey, '--live-llm'])
  expect(missingKeyRes.status).not.toBe(0)
  expect(missingKeyRes.stderr).toContain('DEEPSEEK_API_KEY')

  const sharedManifest = join(dir, 'shared-manifest.json')
  writeFileSync(sharedManifest, JSON.stringify({
    schemaVersion: 1,
    nonce: 'pev-20261226-shared',
    startedAt: '2026-12-26T00:00:00.000Z',
    finishedAt: '2026-12-26T00:00:10.000Z',
    gitHead: '887a6810',
    imageTag: 'dsh-company-s4:local',
    imageId: 'sha256:abc',
    seats: ['ceo', 'cfo'],
    containers: [],
    hub: {
      container: 'company-s4-hub',
      dbPath: '/data/hub.sqlite',
      noticeTag: 'sim-notice-pev-20261226-shared',
      threadKey: 'sim-thread-pev-20261226-shared',
      simSlug: 'sim-pev-20261226-shared',
    },
  }))
  const unsafeCleanup = runSim(['--cleanup', sharedManifest, '--env', envNoKey])
  expect(unsafeCleanup.status).not.toBe(0)
  expect(unsafeCleanup.stderr).toContain('refusing --cleanup')

  const unsafeOps = runSim(['--env', envNoKey, '--shared-stack', '--ops-drill'])
  expect(unsafeOps.status).not.toBe(0)
  expect(unsafeOps.stderr).toContain('--ops-drill is only supported in isolated mode')

  const unsafeFault = runSim(['--env', envNoKey, '--shared-stack', '--fault-drill'])
  expect(unsafeFault.status).not.toBe(0)
  expect(unsafeFault.stderr).toContain('--fault-drill is only supported in isolated mode')

  const badTarget = runSim(['--env', envNoKey, '--target-seats', 'ceo'])
  expect(badTarget.status).not.toBe(0)
  expect(badTarget.stderr).toContain('cannot include "ceo"')

  const listRes = runSim(['--list-targets'])
  expect(listRes.status, listRes.stderr).toBe(0)
  for (const id of ['deploy', 'multi-browser', 'local-docker', 'github-actions', 'cloud-ssh', 'k8s']) {
    expect(listRes.stdout).toContain(id)
  }

  const unsupportedRes = runSim(['--target', 'local-vm', '--env', join(dir, 'nope.env')])
  expect(unsupportedRes.status).not.toBe(0)
  expect(unsupportedRes.stderr).toContain('local-vm')
  expect(unsupportedRes.stderr).toContain('unsupported')

  const ghaLocalRes = runSim(['--target', 'github-actions', '--env', join(dir, 'nope.env')], { GITHUB_ACTIONS: '' })
  expect(ghaLocalRes.status).not.toBe(0)
  expect(ghaLocalRes.stderr).toContain('gh workflow run sim-deploy.yml')
})

it('tools/sim/deploy/inspect.ts and tools/sim/pev-audit.ts support --help and fail-closed validation', () => {
  const dir = makeTemp()
  const inspectHelp = spawnSync(process.execPath, ['--import', 'tsx/esm', join(ROOT, 'tools/sim/deploy/inspect.ts'), '--help'], { encoding: 'utf8' })
  expect(inspectHelp.status, inspectHelp.stderr).toBe(0)
  expect(inspectHelp.stdout).toContain('--manifest')

  const inspectMissing = spawnSync(process.execPath, ['--import', 'tsx/esm', join(ROOT, 'tools/sim/deploy/inspect.ts'), '--manifest', join(dir, 'missing.json')], { encoding: 'utf8' })
  expect(inspectMissing.status).not.toBe(0)
  expect(inspectMissing.stderr).toContain('manifest not found')

  const auditHelp = spawnSync(process.execPath, ['--import', 'tsx/esm', join(ROOT, 'tools/sim/pev-audit.ts'), '--help'], { encoding: 'utf8' })
  expect(auditHelp.status, auditHelp.stderr).toBe(0)
  expect(auditHelp.stdout).toContain('--allow-dirty')

  const writeTranscript = (id: string, lines: readonly Record<string, unknown>[]) => {
    const logDir = join(dir, id, '.system_generated', 'logs')
    mkdirSync(logDir, { recursive: true })
    writeFileSync(join(logDir, 'transcript.jsonl'), `${lines.map(l => JSON.stringify(l)).join('\n')}\n`)
  }
  const pId = 'p-cli-001'
  const eId = 'e-cli-002'
  const vId = 'v-cli-003'
  writeTranscript(pId, [
    { step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-26T03:00:01Z', tool_calls: [{ name: 'manage_subagents', args: { Action: 'kill', ConversationIds: [eId] } }] },
    { step_index: 2, type: 'GENERIC', created_at: '2026-12-26T03:00:02Z', content: 'Successfully killed 1 subagent(s)' },
    { step_index: 3, type: 'PLANNER_RESPONSE', created_at: '2026-12-26T03:00:03Z', tool_calls: [{ name: 'invoke_subagent', args: {} }] },
    { step_index: 4, type: 'GENERIC', created_at: '2026-12-26T03:00:04Z', content: `Created the following subagent: ${vId}` },
  ])
  writeTranscript(eId, [
    { step_index: 0, type: 'SYSTEM_MESSAGE', created_at: '2026-12-26T03:00:00Z', content: 'Run sim.' },
    { step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-26T03:00:01Z', tool_calls: [{ name: 'send_message', args: { Recipient: pId } }] },
  ])
  writeTranscript(vId, [
    { step_index: 0, type: 'SYSTEM_MESSAGE', created_at: '2026-12-26T03:00:05Z', content: 'Blind verify B1-B7.' },
    { step_index: 1, type: 'PLANNER_RESPONSE', created_at: '2026-12-26T03:00:06Z', tool_calls: [{ name: 'send_message', args: { Recipient: pId } }] },
  ])

  const okAudit = spawnSync(
    process.execPath,
    ['--import', 'tsx/esm', join(ROOT, 'tools/sim/pev-audit.ts'), '--brain-dir', dir, '--planner', pId, '--executor', eId, '--validator', vId],
    { encoding: 'utf8' },
  )
  expect(okAudit.status, okAudit.stderr).toBe(0)
  expect(okAudit.stdout).toContain('VERDICT: PASS')

  writeTranscript(vId, [
    { step_index: 0, type: 'SYSTEM_MESSAGE', created_at: '2026-12-26T03:00:05Z', content: `Executor ${eId} said EXIT_CODE=0` },
  ])
  const badAudit = spawnSync(
    process.execPath,
    ['--import', 'tsx/esm', join(ROOT, 'tools/sim/pev-audit.ts'), '--brain-dir', dir, '--planner', pId, '--executor', eId, '--validator', vId],
    { encoding: 'utf8' },
  )
  expect(badAudit.status).toBe(1)
  expect(badAudit.stdout).toContain('VERDICT: FAIL')
})

it('S4 M1: bare Node 24 runs hub-entry.ts without tsx, node-entry --bootstrap-only writes 0600 non-secret launch file, and node-launch.sh exec-replaces cleanly', () => {
  // 1) Guard against re-introducing non-erasable TS syntax (e.g. parameter properties) on hub-entry's import graph.
  const hubRes = spawnSync(process.execPath, [join(ROOT, 'tools/deploy/hub-entry.ts')], {
    env: { PATH: process.env.PATH ?? '' },
    encoding: 'utf8',
  })
  expect(hubRes.status).not.toBe(0)
  expect(hubRes.stderr).toContain('s4-hub: missing DSH_HUB_COMPANY_ID')
  expect(hubRes.stderr).not.toContain('ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX')

  const dir = makeTemp()
  const dshHome = join(dir, 'home')
  const workspace = join(dir, 'workspace')
  const launchFile = join(dir, 'launch.env')
  const nodeTok = ['tok', 'node', 'secret', '991'].join('-')
  const hubTok = ['tok', 'hub', 'secret', '992'].join('-')
  const baseEnv = {
    PATH: process.env.PATH ?? '',
    DSH_NODE_ROLE: 'ceo',
    DSH_HOME: dshHome,
    DSH_COMPANY_HOME: workspace,
    DSH_NODE_HUB_URL: 'http://hub:3000',
    DSH_NODE_HUB_COMPANY_ID: 'co-m1',
    DSH_NODE_TOKEN: nodeTok,
    DSH_NODE_HUB_TOKEN: hubTok,
    DSH_NODE_SEATS: '{"ceo":{"url":"http://ceo:3000"},"cfo":{"url":"http://cfo:3000"}}',
    DSH_NODE_HOST: '127.0.0.1',
    DSH_NODE_PORT: '3000',
  }

  // 2) --launch-file without --bootstrap-only must fail closed.
  const badFlag = spawnSync(
    process.execPath,
    [join(ROOT, 'tools/deploy/node-entry.ts'), '--launch-file', launchFile],
    { env: baseEnv, encoding: 'utf8' },
  )
  expect(badFlag.status).not.toBe(0)
  expect(badFlag.stderr).toContain('--launch-file requires --bootstrap-only')

  // 3) --bootstrap-only writes 0600 non-secret launch file and exits 0.
  const boot = spawnSync(
    process.execPath,
    [join(ROOT, 'tools/deploy/node-entry.ts'), '--bootstrap-only', '--launch-file', launchFile],
    { env: baseEnv, encoding: 'utf8' },
  )
  expect(boot.status, boot.stderr).toBe(0)
  expect(statSync(launchFile).mode & 0o777).toBe(0o600)
  const launchText = readFileSync(launchFile, 'utf8')
  expect(launchText).toContain(`DSH_HOME=${dshHome}\n`)
  expect(launchText).toContain(`DSH_COMPANY_HOME=${workspace}\n`)
  expect(launchText).toContain('ARG=--profile\nARG=company\n')
  expect(launchText).not.toContain(nodeTok)
  expect(launchText).not.toContain(hubTok)

  // 4) node-launch.sh strips stray COMPANY_*_TOKEN, maps tokens, deletes launch file before exec, and passes args verbatim.
  const stubBin = join(dir, 'fake-node.sh')
  const tmpSubDir = join(dir, 'tmp')
  mkdirSync(tmpSubDir, { recursive: true })
  const captureOut = join(dir, 'captured.txt')
  writeFileSync(
    stubBin,
    [
      '#!/usr/bin/env bash',
      'set -euo pipefail',
      'if [[ "${1:-}" == *"/tools/deploy/node-entry.ts" ]]; then',
      `  exec "${process.execPath}" "$@"`,
      'fi',
      '{',
      '  printf "STRAY=%s\\n" "${COMPANY_STRAY_TOKEN-<unset>}"',
      '  printf "NODE_MATCH=%s\\n" "$([[ "${COMPANY_NODE_TOKEN:-}" == "${DSH_NODE_TOKEN:-}" ]] && echo yes || echo no)"',
      '  printf "HUB_MATCH=%s\\n" "$([[ "${COMPANY_HUB_TOKEN:-}" == "${DSH_NODE_HUB_TOKEN:-}" ]] && echo yes || echo no)"',
      '  printf "DSH_HOME=%s\\n" "${DSH_HOME:-}"',
      '  printf "DSH_COMPANY_HOME=%s\\n" "${DSH_COMPANY_HOME:-}"',
      '  printf "BROWSER=%s\\n" "${DSH_COMPANY_BROWSER:-}"',
      '  printf "LEFT=%s\\n" "$(ls -A "$TMPDIR" | wc -l | tr -d " ")"',
      '  printf "ARGS=%s\\n" "$*"',
      `} > "${captureOut}"`,
      'exit 0',
    ].join('\n'),
    { mode: 0o755 },
  )
  const strayEnvKey = ['COMPANY', 'STRAY', 'TOKEN'].join('_')
  const launchRes = spawnSync('bash', [join(ROOT, 'tools/deploy/node-launch.sh')], {
    env: {
      ...baseEnv,
      TMPDIR: tmpSubDir,
      DSH_NODE_BIN: stubBin,
      [strayEnvKey]: 'should-be-stripped',
    },
    encoding: 'utf8',
  })
  expect(launchRes.status, launchRes.stderr).toBe(0)
  const captured = readFileSync(captureOut, 'utf8')
  expect(captured).toContain('STRAY=<unset>\n')
  expect(captured).toContain('NODE_MATCH=yes\n')
  expect(captured).toContain('HUB_MATCH=yes\n')
  expect(captured).toContain(`DSH_HOME=${dshHome}\n`)
  expect(captured).toContain(`DSH_COMPANY_HOME=${workspace}\n`)
  expect(captured).toContain('BROWSER=off\n')
  expect(captured).toContain('LEFT=0\n')
  expect(captured).toContain('--profile company -- --host 127.0.0.1 --port 3000 --no-open')
})

it('S4 M2: backup-local.sh and restore-local.sh honor valid S4_VOLUME_PREFIX/S4_COMPOSE_PROJECT and reject invalid values before docker', () => {
  const dir = makeTemp()
  const binDir = join(dir, 'bin')
  mkdirSync(binDir)
  const logFile = makeFakeDocker(binDir)
  const envFile = join(dir, 's4.env')
  writeFileSync(envFile, 'DSH_HUB_COMPANY_ID=co\n', { mode: 0o600 })
  const dataRoot = join(dir, 'data')
  const prefix = 'company-s4-sim-m2test'
  const project = 'company-s4-sim-m2test'
  createVolumeTree(dataRoot, 'prefixed', prefix)
  const outDir = join(dir, 'backups')
  const baseEnv: NodeJS.ProcessEnv = {
    ...process.env,
    PATH: `${binDir}:${process.env.PATH ?? ''}`,
    FAKE_DOCKER_LOG: logFile,
    FAKE_DATA_ROOT: dataRoot,
    S4_ENV_FILE: envFile,
    S4_BACKUP_DIR: outDir,
    S4_VOLUME_PREFIX: prefix,
    S4_COMPOSE_PROJECT: project,
  }

  // Invalid prefix / project or mismatched pairing must fail closed with exit 2 BEFORE calling docker.
  for (const [label, extra] of [
    ['bad prefix traversal', { S4_VOLUME_PREFIX: '../bad' }],
    ['bad prefix uppercase', { S4_VOLUME_PREFIX: 'BAD' }],
    ['bad prefix colon', { S4_VOLUME_PREFIX: 'a:b' }],
    ['bad project slash', { S4_COMPOSE_PROJECT: 'bad/proj' }],
    ['custom project with default daily prefix', { S4_COMPOSE_PROJECT: 'company-s4-sim-only', S4_VOLUME_PREFIX: '' }],
    ['custom prefix with default daily project', { S4_COMPOSE_PROJECT: '', S4_VOLUME_PREFIX: 'company-s4-sim-only' }],
    ['mismatched custom project and prefix', { S4_COMPOSE_PROJECT: 'company-s4-sim-a', S4_VOLUME_PREFIX: 'company-s4-sim-b' }],
  ] as const) {
    const bkBad = spawnSync('bash', [join(ROOT, 'tools/deploy/backup-local.sh')], {
      env: { ...baseEnv, ...extra },
      encoding: 'utf8',
    })
    expect(bkBad.status, label).toBe(2)
    const rsPairBad = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), envFile, '--yes'], {
      env: { ...baseEnv, ...extra },
      encoding: 'utf8',
    })
    expect(rsPairBad.status, `restore ${label}`).toBe(2)
  }
  expect(existsSync(logFile)).toBe(false)

  // Valid custom prefix/project archives and restores all 13 prefixed volumes cleanly.
  const bkOk = spawnSync('bash', [join(ROOT, 'tools/deploy/backup-local.sh')], { env: baseEnv, encoding: 'utf8' })
  expect(bkOk.status, bkOk.stderr).toBe(0)
  const bkLog = readFileSync(logFile, 'utf8')
  expect(bkLog).toContain(`-p ${project}`)
  expect(bkLog).toContain(`${prefix}-hub-data`)
  const archives = readdirSync(outDir)
  expect(archives).toHaveLength(1)
  const archive = join(outDir, archives[0]!)

  // Invalid prefix/project also fail closed on restore-local.sh before touching docker.
  rmSync(logFile)
  const rsBad = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), archive, '--yes'], {
    env: { ...baseEnv, S4_VOLUME_PREFIX: 'BAD' },
    encoding: 'utf8',
  })
  expect(rsBad.status).toBe(2)
  expect(existsSync(logFile)).toBe(false)

  // Cross-stack restore (default company-s4 stack vs prefixed archive) must refuse before stopping stack.
  const rsCross = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), archive, '--yes'], {
    env: { ...baseEnv, S4_COMPOSE_PROJECT: '', S4_VOLUME_PREFIX: 'company-s4' },
    encoding: 'utf8',
  })
  expect(rsCross.status).not.toBe(0)
  expect(rsCross.stderr).toContain('unexpected top-level entry')
  expect(existsSync(logFile)).toBe(false)

  rmSync(join(dataRoot, `${prefix}-hub-data`), { recursive: true, force: true })
  mkdirSync(join(dataRoot, `${prefix}-hub-data`), { recursive: true })
  writeFileSync(join(dataRoot, `${prefix}-hub-data`, 'marker.txt'), 'corrupted\n')
  const rsOk = spawnSync('bash', [join(ROOT, 'tools/deploy/restore-local.sh'), archive, '--yes'], { env: baseEnv, encoding: 'utf8' })
  expect(rsOk.status, rsOk.stderr).toBe(0)
  expect(readFileSync(join(dataRoot, `${prefix}-hub-data`, 'marker.txt'), 'utf8')).toBe(`prefixed:${prefix}-hub-data\n`)
  expect(readFileSync(logFile, 'utf8')).toContain(`-p ${project}`)
})
