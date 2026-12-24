/**
 * 开发态单实例账本、沙箱判活纯判据与 live 现场诊断格式化的 keyless 单测。
 *
 * 证明：lsof/ps 解析、PID 复用防误杀判据、token/密钥脱敏、实例复用条件与 live 报告渲染
 * 在无进程/无网络下全部成立，且 lsof 降级时显式告警而非谎报无锁冲突。
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  buildInstanceLaunchConfig,
  buildInstanceRecord,
  classifyHomeArgInCommand,
  devInstanceLedgerPath,
  evaluateDshOpenNames,
  extractExpectedPort,
  extractLauncherPatchPaths,
  formatLiveProbeText,
  instanceReusable,
  isPermissionError,
  matchesDshCommandLine,
  normalizeLaunchConfig,
  openNamesTouchForeignDshLock,
  openNamesTouchHome,
  parseExplicitPort,
  parseFlagValue,
  parseListeningPortsByPid,
  parseLsofFieldNames,
  readForeignWriterLease,
  readHomeInstanceLedgers,
  redactDiagText,
  resolvePhysicalPath,
  resolveWorkspaceArg,
  windowStatePath,
} from '../../tools/lib/core/dev-instance.ts'

describe('dev-instance 纯判据与 live 诊断格式化', () => {
  it('redactDiagText 脱敏 token URL、Bearer、sk- 与凭据键值', () => {
    const raw = [
      'http://127.0.0.1:51234/?token=secret123&foo=1',
      'Authorization: Bearer abcdefgh123456',
      `key=${['sk-proj-', '1234567890abcdef'].join('')}`,
      'api_key=my_secret_val password=hunter2',
      '{"api_key":"json_secret_1","password": "json_pw_2","client_secret":"json_sec_3","other":"keep_ok"}',
      "{'secret':'single_quoted_4'}",
    ].join(' | ')
    const redacted = redactDiagText(raw)
    expect(redacted).not.toContain('secret123')
    expect(redacted).not.toContain('abcdefgh123456')
    expect(redacted).not.toContain('1234567890abcdef')
    expect(redacted).not.toContain('my_secret_val')
    expect(redacted).not.toContain('hunter2')
    expect(redacted).not.toContain('json_secret_1')
    expect(redacted).not.toContain('json_pw_2')
    expect(redacted).not.toContain('json_sec_3')
    expect(redacted).not.toContain('single_quoted_4')
    expect(redacted).toContain('"other":"keep_ok"')
    expect(redacted).toContain('?token=<redacted>')
    expect(redacted).toContain('Bearer <redacted>')
    expect(redacted).toContain('sk-<redacted>')
    expect(redactDiagText(null)).toBe('')
  })

  it('isPermissionError 识别 EPERM / EACCES / Seatbelt ps 权限错误，排除 ENOENT/ESRCH', () => {
    expect(isPermissionError({ code: 'EPERM' })).toBe(true)
    expect(isPermissionError({ code: 'EACCES' })).toBe(true)
    expect(isPermissionError({ status: 1, message: 'Command failed: /bin/ps', stderr: 'Operation not permitted' })).toBe(true)
    expect(isPermissionError({ code: 'ESRCH', message: 'No such process' })).toBe(false)
    expect(isPermissionError(null)).toBe(false)
  })

  it('matchesDshCommandLine 识别 DSH CLI/Web/company.{mjs,ts} 进程并拒绝无关命令', () => {
    expect(matchesDshCommandLine('node vendor/dsh/apps/cli/lib/bin.js --profile company --port 0')).toBe(true)
    expect(matchesDshCommandLine('node tools/dev/company.mjs --no-open')).toBe(true)
    expect(matchesDshCommandLine('tsx tools/dev/company.ts --no-open')).toBe(true)
    expect(matchesDshCommandLine('/usr/local/bin/dsh web --port 3080')).toBe(true)
    expect(matchesDshCommandLine('node /other-app/bin.js --port 8080')).toBe(false)
    expect(matchesDshCommandLine('vitest run tests/tools/dev-instance.spec.ts')).toBe(false)
    expect(matchesDshCommandLine(undefined)).toBe(false)

    expect(classifyHomeArgInCommand('tsx tools/dev/company.ts --home /tmp/home-a', '/tmp/home-a')).toBe('match')
    expect(classifyHomeArgInCommand('tsx tools/dev/company.ts --home=/tmp/home-b', '/tmp/home-a')).toBe('mismatch')
    expect(classifyHomeArgInCommand('node vendor/dsh/apps/cli/lib/bin.js --profile company', '/tmp/home-a')).toBe('none')

    expect(openNamesTouchHome(['/tmp/home-a/sessions/w1/s1/session.lock'], '/tmp/home-a')).toBe(true)
    expect(openNamesTouchHome('not-array', '/tmp/home-a')).toBe(false)
    expect(openNamesTouchHome(['relative-sock'], '/tmp/home-a')).toBe(false)
    expect(openNamesTouchForeignDshLock(['/tmp/home-b/company-pack.lock'], '/tmp/home-a')).toBe(true)
    expect(openNamesTouchForeignDshLock(['/tmp/home-a/company-pack.lock'], '/tmp/home-a')).toBe(false)
    expect(openNamesTouchForeignDshLock(['relative-sock'], '/tmp/home-a')).toBe(false)
    expect(openNamesTouchForeignDshLock(null, '/tmp/home-a')).toBe(false)
    expect(classifyHomeArgInCommand('node foo', '')).toBe('none')
    expect(resolvePhysicalPath(tmpdir())).toMatch(/^\//)
  })

  it('parseLsofFieldNames 与 parseListeningPortsByPid 正确解析多 PID 文件与监听端口', () => {
    const raw = [
      'p1234',
      'n/repo/runtime/harness-home/sessions/b1/sess-1/session.lock',
      'n127.0.0.1:59251',
      'p5678',
      'n[::1]:3080',
      'n127.0.0.1:3080',
      'n/tmp/other',
    ].join('\n')
    const names = parseLsofFieldNames(raw)
    expect(names.get(1234)?.has('/repo/runtime/harness-home/sessions/b1/sess-1/session.lock')).toBe(true)
    expect(names.get(5678)?.size).toBe(3)

    const ports = parseListeningPortsByPid(raw)
    expect(ports.get(1234)).toEqual([59251])
    expect(ports.get(5678)).toEqual([3080])
    expect(parseLsofFieldNames(null).size).toBe(0)
  })

  it('evaluateDshOpenNames 在 EPERM 回退时核对端口与 home/DSH 句柄并拒无关进程', () => {
    expect(extractExpectedPort('http://127.0.0.1:59251/?token=abc')).toBe(59251)
    expect(extractExpectedPort('not-a-url')).toBeUndefined()

    expect(evaluateDshOpenNames(
      ['/tmp/home-a/sessions/b1/s1/session.lock'],
      [59251],
      { home: '/tmp/home-a', url: 'http://127.0.0.1:59251/?token=t' },
    )).toBe(true)

    // 端口不匹配时（PID 被其它服务复用）必须拒绝
    expect(evaluateDshOpenNames(
      ['/tmp/home-a/sessions/b1/s1/session.lock'],
      [40000],
      { home: '/tmp/home-a', url: 'http://127.0.0.1:59251/?token=t' },
    )).toBe(false)

    // 无 home/url 时，仅靠普通进程打开普通文件必须拒绝（防误杀）
    expect(evaluateDshOpenNames(['/usr/lib/libc.dylib'], [9000], {})).toBe(false)

    // 无 home/url 但确有 vendor/dsh + TCP 监听端口时通过
    expect(evaluateDshOpenNames(['/repo/vendor/dsh/apps/cli/lib/bin.js'], [59251], {})).toBe(true)

    // 非绝对路径名（如 socket 地址）不得按 cwd 误判为 touchesHome
    expect(evaluateDshOpenNames(['127.0.0.1:59251'], [59251], { home: process.cwd() })).toBe(false)
  })

  it('instanceReusable、buildInstanceRecord 与 readHomeInstanceLedgers 覆盖复用/失效与双账本路径', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dev-instance-ledger-'))
    try {
      const home = join(dir, 'home')
      const winPath = windowStatePath(home)
      const instPath = devInstanceLedgerPath(home, 'company')
      mkdirSync(join(home, 'tmp', 'window'), { recursive: true })
      mkdirSync(join(home, 'tmp', 'dev-instances'), { recursive: true })

      const rec = buildInstanceRecord({
        repoRoot: dir,
        pluginName: 'dsh-company-pack',
        profile: 'company',
        home,
        url: 'http://127.0.0.1:55555/?token=tok',
        pid: 4242,
        startedAt: '2026-12-05T08:00:00.000Z',
      })
      expect(rec.port).toBe(55555)
      expect(rec.pid).toBe(4242)

      writeFileSync(winPath, JSON.stringify(rec), 'utf8')
      writeFileSync(instPath, JSON.stringify({ ...rec, pid: 4243 }), 'utf8')
      const ledgers = readHomeInstanceLedgers(home)
      expect(ledgers.map(l => l.source)).toEqual(['tmp/window/last.json', expect.stringMatching(/^tmp\/dev-instances\/instance-company-/)])

      expect(instanceReusable({ home, entry: rec, pidAliveFn: pid => pid === 4242 }).reusable).toBe(true)
      expect(instanceReusable({ home, entry: rec, pidAliveFn: () => false }).reusable).toBe(false)
      expect(instanceReusable({
        home,
        entry: rec,
        pidAliveFn: () => true,
        newestArtifactMtimeMs: Date.parse('2026-12-05T08:01:00.000Z'),
      }).reusable).toBe(false)
      expect(instanceReusable({
        home,
        profile: 'other',
        entry: { ...rec, home: '/tmp/other', url: 'http://example.com', startedAt: 'bad' },
        pidAliveFn: () => false,
      }).reasons.length).toBeGreaterThanOrEqual(4)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-09：BUG-667 —— 把「另一个 writer 占着 dev home」当环境噪声重跑掉，preset 车道就在
  // `vp-sales`/`cmo` 上随机红在 `fetch failed；cause=read ECONNRESET`（两个车道共用 home 时 2/2 复现）。
  // 判据先红：让 readForeignWriterLease 对任意锁都返回 null ⇒ 本用例红；判据落地后绿。
  // 真正把它变成可执行前置的是 checks/lanes/preset.entry.ts 的入口 fail-closed（exit 2 并指名 pid）。
  it('readForeignWriterLease 只认「schema=1 ∧ pid 存活 ∧ 心跳未过期 ∧ 非本进程」的 writer（BUG-667）', () => {
    const home = mkdtempSync(join(tmpdir(), 'dev-instance-lease-'))
    const leasePath = join(home, 'company-pack.lock')
    const writeLease = (payload: string): void => { writeFileSync(leasePath, payload) }
    const holder = (pid: number): string => JSON.stringify({ schema: 1, pid, token: 'tok', startedAt: '2026-12-09T00:00:00.000Z' })
    try {
      // 锁缺席 / 畸形 / 版本不符：都不算 writer（fail-open 采样，接管判断归 pack 的 lease）
      expect(readForeignWriterLease(home)).toBeNull()
      writeLease('{')
      expect(readForeignWriterLease(home)).toBeNull()
      writeLease('42')
      expect(readForeignWriterLease(home)).toBeNull()
      writeLease(JSON.stringify({ schema: 1, pid: 0, token: 'tok', startedAt: 'x' }))
      expect(readForeignWriterLease(home)).toBeNull()
      writeLease(JSON.stringify({ schema: 2, pid: 1, token: 'tok', startedAt: 'x' }))
      expect(readForeignWriterLease(home)).toBeNull()
      // pid 1 必然存活（EPERM 也算活）→ 认作 foreign writer
      writeLease(holder(1))
      const fresh = readForeignWriterLease(home)
      expect(fresh?.pid).toBe(1)
      expect(fresh?.ageMs ?? -1).toBeGreaterThanOrEqual(0)
      // 本进程自己的 pid 不算
      writeLease(holder(process.pid))
      expect(readForeignWriterLease(home)).toBeNull()
      // 心跳过期（>120s）视为 PID 复用留下的旧锁，不算 writer
      writeLease(holder(1))
      expect(readForeignWriterLease(home, Date.now() + 10 * 60_000)).toBeNull()
      // 死 pid：正整数但不存在的 pid 不认（取一个明显不会存在的号段）
      writeLease(holder(4_000_000))
      expect(readForeignWriterLease(home)).toBeNull()
      // 空 home 不做任何推断
      expect(readForeignWriterLease('')).toBeNull()
    } finally {
      rmSync(home, { recursive: true, force: true })
    }
  })

  it('formatLiveProbeText 输出幽灵进程、LOCK CONTENTION、黑匣子与 lsof 降级警告', () => {
    const text = formatLiveProbeText({
      profile: 'company',
      home: '/tmp/dev-home',
      lease: { state: 'held', pid: 1001 },
      lsofAvailable: true,
      ledger: { source: 'tmp/window/last.json', pid: 1001, alive: true, url: 'http://127.0.0.1:5000/?token=<redacted>' },
      orphanDshHolders: [{ pid: 9999, ports: [5001], lockedSessions: [{ sessionId: 'sess-1' }] }],
      liveHolders: [
        { role: 'current', pid: 1001, ports: [5000], lockedSessions: [] },
        { role: 'orphan-dsh', pid: 9999, ports: [5001], lockedSessions: [{ sessionId: 'sess-1' }] },
      ],
      lockedSessions: [
        { sessionId: 'sess-1', preset: 'ceo', contentionRisk: true, title: '主理人', turns: 3, lockHolders: [{ pid: 9999, role: 'orphan-dsh' }] },
      ],
      recentSessions: [
        { sessionId: 'sess-1', preset: 'ceo', mtimeMs: 1_764_920_000_000, turns: 3, logBytes: 512, title: '主理人', lastHumanText: '你好' },
      ],
      liveBlackbox: {
        ok: true,
        snapshot: {
          pid: 1001,
          loaderSummary: {
            total: 2,
            active: 1,
            failed: 1,
            pending: 0,
            issues: [{ phase: 'failed', entryId: 'e1', moduleName: 'dsh-company-pack', missing: ['svcA'] }],
          },
          clientEvents: [{ kind: 'ui-alert', ts: '2026-12-05T08:00:00Z', sessionId: 'sess-1', message: '当前会话已被占用' }],
          hostLogs: [{ level: 'warn', ts: '2026-12-05T08:00:01Z', name: 'session', message: 'writer-held' }],
        },
      },
      liveInventory: {
        ok: true,
        activeEntries: 1,
        totalEntries: 2,
        failedCount: 1,
        pendingCount: 0,
        presetCount: 11,
        brokenPresetCount: 1,
        issues: [{ phase: 'failed', entryId: 'e1', moduleName: 'm1', diagnostic: 'missing service' }],
      },
      companyHostLogTail: [{ ts: '2026-12-05T08:00:02Z', level: 'warn', name: 'company:lease', message: 'held' }],
      companyClientErrorsTail: [{ at: '2026-12-05T08:00:03Z', entry: { kind: 'error', message: 'boom' } }],
      webLogTail: ['company(dev): ready ?token=abc'],
      startupLogTail: { file: 'startup-1.log', mtimeMs: 1_764_920_000_000, lines: ['boot warn'] },
      scopeVisibilityHints: ['Hint: check Cordis service scope'],
    })
    expect(text).toContain('ORPHAN DSH PROCESSES DETECTED')
    expect(text).toContain('[LOCK CONTENTION]')
    expect(text).toContain('当前会话已被占用')
    expect(text).toContain('?token=<redacted>')
    expect(text).toContain('loader=1/2 active (1 failed, 0 pending)')
    expect(text).toContain('Plugin Inventory: entries=1/2 active')
    expect(text).toContain('Latest CLI startup diagnostic (startup-1.log')
    expect(text).toContain('Service Scope Visibility Hints (1)')

    const degraded = formatLiveProbeText({
      profile: 'company',
      home: '/tmp/dev-home',
      lsofAvailable: false,
      lsofError: 'Operation not permitted',
      ledger: null,
      orphanDshHolders: [],
      liveHolders: [],
      lockedSessions: [],
      recentSessions: [],
      liveBlackbox: { ok: false, reason: 'no live recorded instance' },
      liveInventory: { ok: false, reason: 'http 500' },
      blackboxLogTail: [{ source: 'client', kind: 'http-error', ts: '2026-12-05T08:00:00Z', message: 'HTTP 409' }],
    })
    expect(degraded).toContain('lsof DEGRADED')
    expect(degraded).toContain('unknown: lsof unavailable')
    expect(degraded).toContain('HTTP 409')
    expect(degraded).toContain('Plugin Inventory: unavailable (http 500)')
  })

  // 负例留证 2026-12-11：移除 expectedLaunchConfig 或 overlay mtime 校验任一分支，下列双向互补用例即红。
  it('launchConfig 解析、规范化与双向串用隔离判据（debug/diag/mode/workspace/overlays/mtime/旧账本）', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dev-instance-launch-'))
    try {
      const wsDefault = join(dir, 'company-workspace')
      const wsOther = join(dir, 'other-workspace')
      const diagOverlay = join(dir, 'dev-diag.overlay.yml')
      const debugOverlay = join(dir, 'debug.overlay.yml')
      const customOverlay = join(dir, 'custom.overlay.yml')
      mkdirSync(wsDefault, { recursive: true })
      mkdirSync(wsOther, { recursive: true })
      writeFileSync(diagOverlay, '- insert: []\n', 'utf8')
      writeFileSync(debugOverlay, '- insert: []\n', 'utf8')
      writeFileSync(customOverlay, '- insert: []\n', 'utf8')

      expect(parseFlagValue(['--port', '--link', '--home=h1', '--home', 'h2'], '--home')).toBe('h2')
      expect(parseFlagValue(['--port', '--link'], '--port')).toBeUndefined()
      expect(parseExplicitPort([])).toBeUndefined()
      expect(parseExplicitPort(['--port', '0'])).toBeUndefined()
      expect(parseExplicitPort(['--port=abc'])).toBeUndefined()
      expect(parseExplicitPort(['--port=4567'])).toBe(4567)
      expect(resolveWorkspaceArg(['--workspace', 'other-workspace'], wsDefault, dir)).toBe(resolvePhysicalPath(wsOther))
      expect(resolveWorkspaceArg([], wsDefault, dir)).toBe(resolvePhysicalPath(wsDefault))
      expect(extractLauncherPatchPaths(['--patch', diagOverlay, `--patch=${customOverlay}`, '--patch', ''])).toEqual([
        diagOverlay,
        customOverlay,
      ])

      const baseLaunch = buildInstanceLaunchConfig({
        mode: 'tarball',
        launcherArgs: ['--patch', diagOverlay, `--patch=${customOverlay}`, '--patch', diagOverlay],
        workspace: wsDefault,
        passthroughArgs: ['--port', '0'],
        debug: false,
        diag: true,
      })
      expect(baseLaunch.overlays).toEqual([resolvePhysicalPath(customOverlay), resolvePhysicalPath(diagOverlay)].sort())
      expect(baseLaunch.explicitPort).toBeUndefined()

      const startedMs = Date.now() + 5_000
      const startedAt = new Date(startedMs).toISOString()
      const rec = buildInstanceRecord({
        repoRoot: dir,
        home: join(dir, 'home'),
        url: 'http://127.0.0.1:51001/?token=t',
        pid: 1001,
        startedAt,
        launchConfig: baseLaunch,
      })
      const baseInput = {
        home: join(dir, 'home'),
        entry: rec,
        pidAliveFn: (pid: unknown) => pid === 1001,
        overlayMtimeFn: () => startedMs - 1_000,
      }

      // 同参（不同 overlay 顺序 + 未归一化路径 + 真实盘面 overlay mtimeFn）命中热复用
      const pastStartedMs = Date.now() + 10_000
      const pastRec = buildInstanceRecord({
        repoRoot: dir,
        home: join(dir, 'home'),
        url: 'http://127.0.0.1:51001/?token=t',
        pid: 1001,
        startedAt: new Date(pastStartedMs).toISOString(),
        launchConfig: baseLaunch,
      })
      expect(instanceReusable({
        home: join(dir, 'home'),
        entry: pastRec,
        pidAliveFn: pid => pid === 1001,
        expectedLaunchConfig: normalizeLaunchConfig({
          ...baseLaunch,
          overlays: [customOverlay, diagOverlay],
          workspace: wsDefault,
        }),
      }).reusable).toBe(true)

      // 双向拒绝矩阵
      const debugConfig = buildInstanceLaunchConfig({
        mode: 'tarball',
        launcherArgs: ['--patch', diagOverlay, '--patch', debugOverlay],
        workspace: wsDefault,
        debug: true,
        diag: true,
      })
      const debugRec = buildInstanceRecord({
        repoRoot: dir,
        home: join(dir, 'home'),
        url: 'http://127.0.0.1:51002/?token=t',
        pid: 1002,
        startedAt,
        launchConfig: debugConfig,
      })
      // debug -> normal
      const debugToNormal = instanceReusable({
        home: join(dir, 'home'),
        entry: debugRec,
        pidAliveFn: pid => pid === 1002,
        expectedLaunchConfig: { ...baseLaunch, overlays: [diagOverlay] },
        overlayMtimeFn: () => startedMs - 1_000,
      })
      expect(debugToNormal.reusable).toBe(false)
      expect(debugToNormal.reasons.some(r => r.includes('launch debug mismatch'))).toBe(true)

      // normal -> debug
      const normalToDebug = instanceReusable({
        ...baseInput,
        expectedLaunchConfig: debugConfig,
      })
      expect(normalToDebug.reusable).toBe(false)
      expect(normalToDebug.reasons.some(r => r.includes('launch debug mismatch'))).toBe(true)

      // diag -> no-diag
      expect(instanceReusable({
        ...baseInput,
        expectedLaunchConfig: { ...baseLaunch, diag: false, overlays: [customOverlay] },
      }).reasons.some(r => r.includes('launch diag mismatch'))).toBe(true)

      // tarball -> link
      expect(instanceReusable({
        ...baseInput,
        expectedLaunchConfig: { ...baseLaunch, mode: 'link' },
      }).reasons.some(r => r.includes('launch mode mismatch'))).toBe(true)

      // workspace 切换
      expect(instanceReusable({
        ...baseInput,
        expectedLaunchConfig: { ...baseLaunch, workspace: wsOther },
      }).reasons.some(r => r.includes('launch workspace mismatch'))).toBe(true)

      // explicitPort 变更
      expect(instanceReusable({
        ...baseInput,
        expectedLaunchConfig: { ...baseLaunch, explicitPort: 4567 },
      }).reasons.some(r => r.includes('launch port mismatch'))).toBe(true)

      // overlays 变更
      expect(instanceReusable({
        ...baseInput,
        expectedLaunchConfig: { ...baseLaunch, overlays: [diagOverlay] },
      }).reasons.some(r => r.includes('launch overlays mismatch'))).toBe(true)

      // overlay mtime 晚于 startedAt & overlay 缺失
      expect(instanceReusable({
        ...baseInput,
        expectedLaunchConfig: baseLaunch,
        overlayMtimeFn: p => (p === resolvePhysicalPath(customOverlay) ? startedMs + 1_000 : startedMs - 1_000),
      }).reasons.some(r => r.includes('overlay changed after instance started'))).toBe(true)
      expect(instanceReusable({
        ...baseInput,
        expectedLaunchConfig: baseLaunch,
        overlayMtimeFn: () => undefined,
      }).reasons.some(r => r.includes('overlay missing'))).toBe(true)

      // 旧格式账本（缺 launchConfig 或畸形 launchConfig）：默认普通启动兼容复用，非默认参数拒绝
      const legacyRec = buildInstanceRecord({
        repoRoot: dir,
        home: join(dir, 'home'),
        url: 'http://127.0.0.1:51003/?token=t',
        pid: 1003,
        startedAt,
      })
      const legacyDefault = {
        mode: 'tarball' as const,
        debug: false,
        diag: true,
        overlays: [diagOverlay],
        workspace: wsDefault,
      }
      expect(instanceReusable({
        home: join(dir, 'home'),
        entry: legacyRec,
        pidAliveFn: pid => pid === 1003,
        expectedLaunchConfig: legacyDefault,
        overlayMtimeFn: () => startedMs - 1_000,
      }).reusable).toBe(true)

      for (const nonDefault of [
        { ...legacyDefault, debug: true },
        { ...legacyDefault, diag: false, overlays: [] },
        { ...legacyDefault, mode: 'link' as const },
        { ...legacyDefault, explicitPort: 4567 },
        { ...legacyDefault, overlays: [diagOverlay, customOverlay] },
        { ...legacyDefault, workspace: wsOther },
      ]) {
        expect(instanceReusable({
          home: join(dir, 'home'),
          entry: legacyRec,
          pidAliveFn: pid => pid === 1003,
          expectedLaunchConfig: nonDefault,
          overlayMtimeFn: () => startedMs - 1_000,
        }).reusable).toBe(false)
      }
      // 畸形 launchConfig（存在但损坏）即使默认启动也必须拒绝复用
      for (const badShape of [
        { mode: 'bad' },
        { mode: 'tarball', debug: 'yes', diag: true, overlays: [], workspace: wsDefault },
        { mode: 'tarball', debug: false, diag: true, overlays: [], workspace: '' },
        { mode: 'tarball', debug: false, diag: true, overlays: [123], workspace: wsDefault },
        { mode: 'tarball', debug: false, diag: true, overlays: [], workspace: wsDefault, explicitPort: 0 },
      ]) {
        const badRes = instanceReusable({
          home: join(dir, 'home'),
          entry: { ...legacyRec, launchConfig: badShape },
          pidAliveFn: pid => pid === 1003,
          expectedLaunchConfig: legacyDefault,
          overlayMtimeFn: () => startedMs - 1_000,
        })
        expect(badRes.reusable).toBe(false)
        expect(badRes.reasons).toContain('recorded launchConfig is malformed')
      }
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-23：BUG-1130 —— redactDiagText 漏脱敏 *_TOKEN=、access_token= 与 JSON token 键。
  it('BUG-1130：redactDiagText 脱敏 *_TOKEN=、access_token=、JSON hubToken 与异种引号口令', () => {
    const raw = [
      'COMPANY_HUB_TOKEN=abc123456789',
      '{"access_token":"xyz987654","hubToken":"deadbeef12","apiKey":"a\'b","other":"keep_ok"}',
      'password="it\'s-a-secret"',
      "password='say \"hi\" secret'",
      '?TOKEN=qTok99',
    ].join(' ')
    const redacted = redactDiagText(raw)
    for (const secret of ['abc123456789', 'xyz987654', 'deadbeef12', "a'b", "it's-a-secret", 'say "hi" secret', 'qTok99']) {
      expect(redacted).not.toContain(secret)
    }
    expect(redacted).toContain('"other":"keep_ok"')
  })
})

