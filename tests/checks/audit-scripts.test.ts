// 状态：常驻
// 何时跑：改 checks/audit/*.ts 作用域/参数/v3 布局判据后；`pnpm test:checks`（秒级、keyless）。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/audit-scripts.test.ts`
//
// 负例留证 2026-11-28：回退 deliverables-check --only 0 命中 exit 1 / 日期前缀归一、
//   authorship-audit v3 双根+bucket+bash 检测，或 journal-audit --workspace 自定义盘支持 ⇒ 本组用例子进程退化失败；修复后全绿。BUG-422
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { sessionStoreKey } from '../../tools/lib/session/session-store-key.ts'

interface ScriptRunResult {
  readonly code: number
  readonly stdout: string
  readonly stderr: string
}

interface ExecErrorLike {
  readonly status?: number | null
  readonly stdout?: string | Buffer | null
  readonly stderr?: string | Buffer | null
}

function bufferText(value: string | Buffer | null | undefined): string {
  if (typeof value === 'string') return value
  return Buffer.isBuffer(value) ? value.toString('utf8') : ''
}

function runScript(scriptRel: string, args: readonly string[], envExtra: Record<string, string> = {}): ScriptRunResult {
  const full = join(ROOT, scriptRel)
  const execArgs = scriptRel.endsWith('.ts') ? ['--import', 'tsx/esm', full, ...args] : [full, ...args]
  try {
    const stdout = execFileSync(process.execPath, execArgs, {
      cwd: ROOT,
      env: { ...process.env, ...envExtra },
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    return { code: 0, stdout, stderr: '' }
  } catch (error: unknown) {
    const err = (typeof error === 'object' && error !== null ? error : {}) as ExecErrorLike
    return {
      code: err.status ?? 1,
      stdout: bufferText(err.stdout),
      stderr: bufferText(err.stderr),
    }
  }
}

test('BUG-422：deliverables-check / authorship-audit / journal-audit 在 v3 自定义工作区端到端判据与 fail-loud', () => {
  const base = resolve(ROOT, 'runtime/tmp')
  mkdirSync(base, { recursive: true })
  const tmp = mkdtempSync(join(base, 'audit-cli-'))
  try {
    const ws = join(tmp, 'custom-rehearsal-ws')
    const dshHome = join(tmp, 'fake-dsh-home')
    const slugDir = '2026-11-28-smart-demo'
    const deliv = join(ws, '.dsh-company/deliverables', slugDir)
    mkdirSync(join(deliv, 'drafts'), { recursive: true })
    mkdirSync(join(ws, '.dsh-company/kb/cmo/journal'), { recursive: true })
    mkdirSync(join(ws, '.dsh-company/kb/ceo/journal'), { recursive: true })
    mkdirSync(join(dshHome, 'sessions', sessionStoreKey(ws), 'session-lead-1'), { recursive: true })
    mkdirSync(join(dshHome, 'sessions', sessionStoreKey(ws), 'member-cmo'), { recursive: true })
    // 无关 bucket 放置损坏目录名，验证不会扫全盘也不会被他盘噪声干扰
    mkdirSync(join(dshHome, 'sessions', 'unrelated-bucket', 'session-bad'), { recursive: true })

    writeFileSync(join(deliv, 'meta.md'), [
      'slug: smart-demo',
      'kickoff: 2026-11-28',
      'type: production',
      'participants: ceo+cmo',
      'result: accepted',
      'closed: 2026-11-28',
      'wallClock: 5 minutes',
      'summary: 完备交付结论',
      '',
    ].join('\n'))
    writeFileSync(join(deliv, 'final.md'), '# Smart Demo Final\n\n- see `drafts/cmo.md` v1\n')
    writeFileSync(join(deliv, 'drafts/ceo.md'), '> By: ceo｜Version v1｜Brief = briefs/ceo.md\n\n# CEO Synthesis\n')
    writeFileSync(join(deliv, 'drafts/cmo.md'), '> By: cmo｜Version v1｜Brief = briefs/cmo.md\n\n# CMO Draft\n')
    writeFileSync(join(ws, '.dsh-company/kb/cmo/journal/2026-11-28-smart-demo.md'), '# Journal\n\nslug smart-demo done.\n')
    writeFileSync(join(ws, '.dsh-company/kb/ceo/journal/2026-11-28-smart-demo.md'), '# Journal\n\nslug smart-demo done.\n')

    const sessionLog = join(dshHome, 'sessions', sessionStoreKey(ws), 'session-lead-1/session.v4.jsonl')
    const sessionLines = [
      { type: 'session', id: 'session-lead-1', cwd: ws, agentPreset: 'ceo', delegationDepth: 0, createdAt: Date.now() },
      { type: 'team/member', data: { version: 2, member: { id: 'member-cmo', name: 'cmo', phase: 'idle' } } },
      { type: 'team/task', data: { task: { status: 'completed', ownerId: 'member-cmo', title: 'slug: smart-demo' } } },
      {
        type: 'tool/call',
        data: { name: 'write', callId: 'w0', arguments: JSON.stringify({ file_path: `.dsh-company/deliverables/${slugDir}/drafts/ceo.md` }) },
      },
      {
        type: 'tool/call',
        data: {
          name: 'bash',
          callId: 'b1',
          arguments: JSON.stringify({ command: `cat >> .dsh-company/deliverables/${slugDir}/final.md <<'EOF'\nhi\nEOF` }),
        },
      },
      {
        type: 'tool/call',
        data: { name: 'present', callId: 'p1', arguments: JSON.stringify({ files: [{ path: `.dsh-company/deliverables/${slugDir}/final.md` }] }) },
      },
      { type: 'deliverables/presented', data: { files: [{ path: `.dsh-company/deliverables/${slugDir}/final.md` }] } },
    ]
    writeFileSync(sessionLog, `${sessionLines.map(x => JSON.stringify(x)).join('\n')}\n`)
    const childLog = join(dshHome, 'sessions', sessionStoreKey(ws), 'member-cmo/session.v4.jsonl')
    const childLines = [
      { type: 'session', id: 'member-cmo', cwd: ws, agentPreset: 'ceo', delegationDepth: 1, parentSession: 'session-lead-1', createdAt: Date.now() },
      {
        type: 'tool/call',
        data: { name: 'write', callId: 'w1', arguments: JSON.stringify({ file_path: `.dsh-company/deliverables/${slugDir}/drafts/cmo.md` }) },
      },
    ]
    writeFileSync(childLog, `${childLines.map(x => JSON.stringify(x)).join('\n')}\n`)
    // 兼测 plain .jsonl 目录（--sessions）
    const plainSessions = join(tmp, 'plain-sessions')
    mkdirSync(plainSessions, { recursive: true })
    writeFileSync(join(plainSessions, 'lead.jsonl'), `${sessionLines.map(x => JSON.stringify(x)).join('\n')}\n`)

    // 1. deliverables-check --only 带日期目录名正常命中并 ALL PASS
    const dcOk = runScript('checks/audit/deliverables-check.ts', ['--workspace', ws, '--sessions', plainSessions, '--only', slugDir, '--json'])
    assert.equal(dcOk.code, 0, dcOk.stdout + dcOk.stderr)
    assert.match(dcOk.stdout, /成品 1 份/)

    // 2. deliverables-check --only 不存在 slug 必须 exit 1（禁 ALL PASS 假绿）
    const dcZero = runScript('checks/audit/deliverables-check.ts', ['--workspace', ws, '--sessions', plainSessions, '--only', 'no-such-motion'])
    assert.equal(dcZero.code, 1, dcZero.stdout + dcZero.stderr)
    assert.match(dcZero.stdout, /only-slug-not-found/)
    assert.doesNotMatch(dcZero.stdout, /ALL PASS/)

    // 3. deliverables-check 未知参数必须 exit 2
    const dcBadFlag = runScript('checks/audit/deliverables-check.ts', ['--bogus'])
    assert.equal(dcBadFlag.code, 2)

    // 4. authorship-audit 识别 v3 .dsh-company + 队友映射 + bash 疑似写盘 + --only 0 命中 exit 1 + 未知参数 exit 2
    const aaOk = runScript('checks/audit/authorship-audit.ts', ['--workspace', ws, '--only', slugDir], { DSH_HOME: dshHome })
    assert.equal(aaOk.code, 0, aaOk.stdout + aaOk.stderr)
    assert.match(aaOk.stdout, /2 份稿/)
    assert.match(aaOk.stdout, /bash 疑似写盘 1 条/)

    const aaZero = runScript('checks/audit/authorship-audit.ts', ['--workspace', ws, '--only', 'no-such-motion'], { DSH_HOME: dshHome })
    assert.equal(aaZero.code, 1)

    const aaBadFlag = runScript('checks/audit/authorship-audit.ts', ['--bogus'], { DSH_HOME: dshHome })
    assert.equal(aaBadFlag.code, 2)

    // 5. journal-audit --workspace 自定义非 company-workspace 目录不跳过且正常审计
    const jaOk = runScript('checks/audit/journal-audit.ts', ['--workspace', ws], { DSH_HOME: dshHome })
    assert.equal(jaOk.code, 0, jaOk.stdout + jaOk.stderr)
    assert.match(jaOk.stdout, /扫 2 个真盘会话/)
    assert.match(jaOk.stdout, /审计 1 场/)
    assert.match(jaOk.stdout, /cmo:确认/)

    const jaBadFlag = runScript('checks/audit/journal-audit.ts', ['--bogus'], { DSH_HOME: dshHome })
    assert.equal(jaBadFlag.code, 2)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

interface ExportReport { readonly dryRun: boolean; readonly writtenCount: number }
interface CalSelfJson {
  readonly promptAuditsOk: boolean
  readonly corpusStats: { readonly total: number }
  readonly negativeGuards: { readonly antiOffsettingBlocked: string }
}
interface ToolUsageJson {
  readonly ok: boolean
  readonly guards?: { readonly ok: boolean; readonly baseGuards?: { readonly repeatToolReminderThresholds?: number[] } }
  readonly comparison?: { readonly cfo?: { readonly safePruneCandidates?: string[] } }
}
interface EscapeJson {
  readonly ok: boolean
  readonly synthetic?: {
    readonly inWindowBugs: number
    readonly totalCommits: number
    readonly escapeRatePer100Commits: number
    readonly recurrenceHotspots?: unknown[]
    readonly multiWaveHotspotCount?: number
    readonly structuralDebtTop?: unknown[]
    readonly typeEscapeInventory?: { readonly totalTestEscapes: number }
  }
}
interface LiveEscapeJson {
  readonly totalCommits: number
  readonly totalPoolBugs: number
  readonly byFailureClass: unknown[]
  readonly recurrenceHotspots: unknown[]
  readonly multiWaveHotspotCount: number
  readonly structuralDebtTop: unknown[]
  readonly typeEscapeInventory?: { readonly totalTestEscapes: number }
}

test('Eval Wave 3 CLI：feedback-trace-export / behavior-eval --preflight-only / verifier-calibration-audit --self-test & --predictions', () => {
  const base = resolve(ROOT, 'runtime/tmp')
  mkdirSync(base, { recursive: true })
  const tmp = mkdtempSync(join(base, 'eval-wave3-cli-'))
  try {
    const fakeHome = join(tmp, 'dsh-home')
    const outDir = join(tmp, 'drafts')
    const sessDir = join(fakeHome, 'sessions', 'slug-one', 'sess-neg-1')
    mkdirSync(sessDir, { recursive: true })
    const dirtyHomePath = ['/Users', 'bobclient', 'repo', '.dsh-company', 'kb', 'pricing.md'].join('/')
    const dirtyTok = ['?', 'token', '=', 'mockTok99'].join('')
    const dirtySk = ['sk', 'mockSecretValue999999'].join('-')
    const feedbackItem = {
      messageId: 'a1',
      rating: 'negative',
      note: 'leaked secret & home path',
      category: 'security-privacy-permission',
      version: 'v1',
      createdAt: 5,
      updatedAt: 5,
    }
    const lines = [
      { type: 'session', version: 4, id: 'sess-neg-1', agentPreset: 'ceo' },
      { type: 'user/message', data: { content: `Inspect ${dirtyHomePath}${dirtyTok}` } },
      { type: 'assistant/message', data: { message: { id: 'a1', content: [{ type: 'text', text: dirtySk }] } } },
      { type: 'feedback/message-put', data: { sessionId: 'sess-neg-1', item: feedbackItem } },
    ]
    writeFileSync(join(sessDir, 'session.v4.jsonl'), `${lines.map(x => JSON.stringify(x)).join('\n')}\n`, 'utf8')

    // 1. feedback-trace-export dry-run + --write
    const dryRes = runScript('tools/repo/feedback-trace-export.ts', ['--home', fakeHome, '--out', outDir, '--json'])
    assert.equal(dryRes.code, 0, dryRes.stdout + dryRes.stderr)
    assert.equal((JSON.parse(dryRes.stdout) as ExportReport).dryRun, true)
    assert.equal((JSON.parse(dryRes.stdout) as ExportReport).writtenCount, 0)

    const writeRes = runScript('tools/repo/feedback-trace-export.ts', ['--home', fakeHome, '--out', outDir, '--write', '--json'])
    assert.equal(writeRes.code, 0, writeRes.stdout + writeRes.stderr)
    assert.equal((JSON.parse(writeRes.stdout) as ExportReport).writtenCount, 1)

    // 2. behavior-eval.entry.ts --preflight-only across 24 behavioral cases
    const preflightRes = runScript('checks/lanes/behavior-eval.entry.ts', ['--preflight-only'])
    assert.equal(preflightRes.code, 0, preflightRes.stdout + preflightRes.stderr)
    assert.match(preflightRes.stdout, /preflight PASS: 25 case\(s\) verified/)
    assert.match(preflightRes.stdout, /behavior-eval: PREFLIGHT PASS/)

    // 3. verifier-calibration-audit.ts --self-test & --predictions
    const selfRes = runScript('checks/audit/verifier-calibration-audit.ts', ['--self-test', '--json'])
    assert.equal(selfRes.code, 0, selfRes.stdout + selfRes.stderr)
    const selfJson = JSON.parse(selfRes.stdout) as CalSelfJson
    assert.equal(selfJson.promptAuditsOk, true)
    assert.equal(selfJson.corpusStats.total, 18)
    assert.equal(selfJson.negativeGuards.antiOffsettingBlocked, 'REJECT_FALLBACK_HUMAN_OR_CODE')

    const predsPath = join(tmp, 'preds.json')
    const perfectPairs: Array<readonly [string, string]> = [
      ...Array.from({ length: 9 }, (_, i): [string, string] => [`cal-good-0${String(i + 1)}`, 'pass']),
      ...Array.from({ length: 9 }, (_, i): [string, string] => [`cal-bad-0${String(i + 1)}`, 'fail']),
    ]
    const perfectMap = Object.fromEntries(perfectPairs)
    writeFileSync(predsPath, JSON.stringify(perfectMap), 'utf8')
    const predRes = runScript('checks/audit/verifier-calibration-audit.ts', ['--predictions', predsPath, '--json'])
    assert.equal(predRes.code, 0, predRes.stdout + predRes.stderr)
    assert.equal((JSON.parse(predRes.stdout) as { readonly passed: boolean }).passed, true)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})

test('Eval Wave 4 CLI：tool-usage-audit --self-test & escape-rate-audit --self-test/--window-days', () => {
  const tuRes = runScript('checks/audit/tool-usage-audit.ts', ['--self-test', '--json'])
  assert.equal(tuRes.code, 0, tuRes.stdout + tuRes.stderr)
  const tuJson = JSON.parse(tuRes.stdout) as ToolUsageJson
  assert.equal(tuJson.ok, true)
  assert.equal(tuJson.guards?.ok, true)
  assert.deepEqual(tuJson.guards?.baseGuards?.repeatToolReminderThresholds, [3, 5, 8])
  assert.ok(tuJson.comparison?.cfo?.safePruneCandidates?.includes('cordis_inspect_list'))

  const esRes = runScript('checks/audit/escape-rate-audit.ts', ['--self-test', '--json'])
  assert.equal(esRes.code, 0, esRes.stdout + esRes.stderr)
  const esJson = JSON.parse(esRes.stdout) as EscapeJson
  assert.equal(esJson.ok, true)
  assert.equal(esJson.synthetic?.inWindowBugs, 6)
  assert.equal(esJson.synthetic?.totalCommits, 50)
  assert.equal(esJson.synthetic?.escapeRatePer100Commits, 12)
  assert.equal(esJson.synthetic?.recurrenceHotspots?.length, 2)
  assert.equal(esJson.synthetic?.multiWaveHotspotCount, 1)
  assert.equal(esJson.synthetic?.structuralDebtTop?.length, 1)
  assert.ok((esJson.synthetic?.typeEscapeInventory?.totalTestEscapes ?? 0) > 0)

  const liveWindowRes = runScript('checks/audit/escape-rate-audit.ts', ['--window-days', '30', '--as-of', '2026-12-31', '--json'])
  assert.equal(liveWindowRes.code, 0, liveWindowRes.stdout + liveWindowRes.stderr)
  const liveWindow = JSON.parse(liveWindowRes.stdout) as LiveEscapeJson
  assert.ok(liveWindow.totalCommits > 0 && liveWindow.totalPoolBugs > 0)
  assert.ok(Array.isArray(liveWindow.byFailureClass) && liveWindow.byFailureClass.length > 0)
  assert.ok(Array.isArray(liveWindow.recurrenceHotspots))
  assert.ok(Array.isArray(liveWindow.structuralDebtTop))
  assert.ok((liveWindow.typeEscapeInventory?.totalTestEscapes ?? 0) > 0)

  // 负例留证 2026-12-24：--max-circuit-breakers 0 在存在跨波次复发热点时 fail-closed 退出 1 并点名模块；放宽上限时绿。
  // 2026-12-31：固定 --as-of 后契约不随日期滑动；实测 226，默认 cap 同步收紧到 226。
  const cbFail = runScript('checks/audit/escape-rate-audit.ts', ['--window-days', '30', '--as-of', '2026-12-31', '--max-circuit-breakers', '0'])
  assert.equal(cbFail.code, 1)
  assert.match(cbFail.stderr, /CIRCUIT_BREAKER count .* exceeds --max-circuit-breakers 0/)
  const cbPass = runScript('checks/audit/escape-rate-audit.ts', ['--window-days', '30', '--as-of', '2026-12-31', '--max-circuit-breakers', '999'])
  assert.equal(cbPass.code, 0, cbPass.stdout + cbPass.stderr)
  const cbAtCap = runScript('checks/audit/escape-rate-audit.ts', ['--window-days', '30', '--as-of', '2026-12-31', '--max-circuit-breakers', '226'])
  assert.equal(cbAtCap.code, 0, cbAtCap.stdout + cbAtCap.stderr)
  const cbBelow = runScript('checks/audit/escape-rate-audit.ts', ['--window-days', '30', '--as-of', '2026-12-31', '--max-circuit-breakers', '225'])
  assert.equal(cbBelow.code, 1, cbBelow.stdout + cbBelow.stderr)
  const auditSource = readFileSync(join(ROOT, 'checks/audit/escape-rate-audit.ts'), 'utf8')
  assert.match(auditSource, /const DEFAULT_MAX_CIRCUIT_BREAKERS = 226\b/)

  // 2026-12-31：唯一模块数 cap 拦不住已有热点增长；per-module baseline 才是真正 non-increasing 棘轮。
  const baselinePath = join(ROOT, 'checks/lib/escape-recurrence-baselines.json')
  const baseline = JSON.parse(readFileSync(baselinePath, 'utf8')) as { modules: Record<string, number> }
  const firstKey = Object.entries(baseline.modules).sort(([, a], [, b]) => b - a)[0]![0]
  const ratchetDir = mkdtempSync(join(tmpdir(), 'escape-ratchet-'))
  try {
    const brokenBaseline = join(ratchetDir, 'baseline.json')
    writeFileSync(brokenBaseline, JSON.stringify({
      ...JSON.parse(readFileSync(baselinePath, 'utf8')),
      modules: { ...baseline.modules, [firstKey]: baseline.modules[firstKey]! - 1 },
    }))
    const ratchetFail = runScript('checks/audit/escape-rate-audit.ts', [
      '--window-days', '30', '--as-of', '2026-12-31', '--recurrence-baseline', brokenBaseline,
    ])
    assert.equal(ratchetFail.code, 1, ratchetFail.stdout + ratchetFail.stderr)
    assert.match(ratchetFail.stderr, /per-module recurrence ratchet violated/)
    assert.ok(ratchetFail.stderr.includes(firstKey), ratchetFail.stderr)
  } finally {
    rmSync(ratchetDir, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-24：喂基线等值假摘要或给非空基线加 --bootstrap 曾 exit 0 打 PASS →
//   BUG-1169 与 BUG-1170 修复前红（断言非零失败），修复后全部拒收转绿。
test('BUG-1169：coverage-ratchet 拒绝用 --summary 跳过测试或用无出处摘要复用', () => {
  const dir = mkdtempSync(join(tmpdir(), 'r8-cov-summary-'))
  try {
    const baseline = JSON.parse(readFileSync(join(ROOT, 'checks/lib/coverage-baseline.json'), 'utf8')) as {
      version?: number
      files?: Record<string, { statements: number; branches: number }>
      pinnedFiles?: Record<string, { statements: number; branches: number }>
    }
    const sourceMap = baseline.pinnedFiles ?? baseline.files ?? {}
    const summary: Record<string, unknown> = { total: { statements: { pct: 100 }, branches: { pct: 100 } } }
    for (const [rel, m] of Object.entries(sourceMap)) {
      summary[join(ROOT, rel)] = { statements: { pct: m.statements }, branches: { pct: m.branches } }
    }
    const fakePath = join(dir, 'coverage-summary.json')
    writeFileSync(fakePath, JSON.stringify(summary), 'utf8')

    const alone = runScript('checks/audit/coverage-ratchet.ts', ['--summary', fakePath])
    assert.notEqual(alone.code, 0, `--summary 不得跳过测试执行并返回 PASS：${alone.stdout}`)
    assert.equal(alone.stdout.includes('coverage-ratchet: PASS'), false)

    const inline = runScript('checks/audit/coverage-ratchet.ts', [`--summary=${fakePath}`])
    assert.notEqual(inline.code, 0, `--summary=<path> 等号内联形态同样不得跳过测试或误读预置假摘要：${inline.stdout}`)
    assert.equal(inline.stdout.includes('coverage-ratchet: PASS'), false)

    const reused = runScript('checks/audit/coverage-ratchet.ts', ['--summary', fakePath, '--from-existing'])
    assert.notEqual(reused.code, 0, `--from-existing 复用无出处摘要必须拒收：${reused.stdout}`)
    assert.equal(reused.stdout.includes('coverage-ratchet: PASS'), false)

    const fromExistingAlone = runScript('checks/audit/coverage-ratchet.ts', ['--from-existing'])
    assert.notEqual(fromExistingAlone.code, 0, `--from-existing 跳过真实覆盖率运行的旁路已废除：${fromExistingAlone.stdout}`)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

test('BUG-1170：coverage-ratchet --bootstrap 在基线已存在且非空时拒绝执行', () => {
  const dir = mkdtempSync(join(tmpdir(), 'r8-cov-bootstrap-'))
  try {
    const summary = { total: { statements: { pct: 10 }, branches: { pct: 10 } } }
    const fakePath = join(dir, 'coverage-summary.json')
    writeFileSync(fakePath, JSON.stringify(summary), 'utf8')
    const res = runScript('checks/audit/coverage-ratchet.ts', ['--bootstrap', '--summary', fakePath])
    assert.notEqual(res.code, 0, `--bootstrap 不得在已有非空基线时清空红项打 PASS：${res.stdout}`)
    assert.equal(res.stdout.includes('coverage-ratchet: PASS'), false)
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-24：escape-rate 缺省不熔断、8 审计无脚本入口 → BUG-1176 修复前红，修复后绿。
// 2026-12-28：默认 cap 从 216 收紧到 213；365 天窗口实测仍须被默认阈值拦截。
// 负例留证 2026-12-24：MUTATION_FULL 非默认（generative 永不跑热点变异）→ BUG-1177 修复前红，修复后绿。
// 负例留证 2026-12-24：drift --hashes 未定位仍 exit 0 → BUG-1178 修复前红，修复后绿。
test('BUG-1176：escape-rate-audit 默认执行熔断上限且 8 个审计都有 package.json 执行通道与命令表登记', () => {
  // 365 天窗口跨波次复发模块数超过 30 天默认阈值：默认（不传 --max-circuit-breakers）也必须按默认阈值拦截 exit 1
  const wide = runScript('checks/audit/escape-rate-audit.ts', ['--window-days', '365'])
  assert.equal(wide.code, 1, `缺省默认阈值必须拦截熔断超限（365 天窗口实测 > 默认 226）：
${wide.stdout.slice(-300)} ${wide.stderr.slice(-300)}`)
  assert.match(wide.stderr, /CIRCUIT_BREAKER count \d+ exceeds --max-circuit-breakers 226/)

  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { scripts?: Record<string, string> }
  const commandsDoc = readFileSync(join(ROOT, 'docs/reference/commands.md'), 'utf8')
  const expectedScripts: Record<string, string> = {
    'audit:escape': 'checks/audit/escape-rate-audit.ts',
    'audit:authorship': 'checks/audit/authorship-audit.ts',
    'audit:journal': 'checks/audit/journal-audit.ts',
    'audit:deliverables': 'checks/audit/deliverables-check.ts',
    'audit:quality-loop': 'checks/audit/quality-loop-audit.ts',
    'audit:tool-usage': 'checks/audit/tool-usage-audit.ts',
    'audit:surface-matrix': 'checks/audit/surface-matrix-audit.ts',
    'audit:refactor-drift': 'checks/audit/refactor-drift-audit.ts',
  }
  for (const [name, target] of Object.entries(expectedScripts)) {
    const script = pkg.scripts?.[name]
    assert.ok(typeof script === 'string' && script.includes(target), `package.json 缺脚本 ${name} → ${target}（实际 ${String(script)}）`)
    assert.ok(commandsDoc.includes(`pnpm ${name}`), `docs/reference/commands.md 未登记 pnpm ${name}`)
  }

  // 通用目录派生接线守卫：任一 checks/audit/*.ts 都必须在 package.json scripts、CI 工作流或 lint 包装器里被引用
  const wfDir = join(ROOT, '.github/workflows')
  const wfText = readdirSync(wfDir).map(n => readFileSync(join(wfDir, n), 'utf8')).join('\n')
  const pkgScriptsText = Object.values(pkg.scripts ?? {}).join('\n')
  const oxlintText = readFileSync(join(ROOT, 'checks/audit/oxlint-check.ts'), 'utf8')
  for (const f of readdirSync(join(ROOT, 'checks/audit')).filter(n => n.endsWith('.ts')).sort()) {
    const covered = pkgScriptsText.includes(f) || wfText.includes(f) || oxlintText.includes(f)
    assert.ok(covered, `审计 ${f} 没有任何执行通道（package.json / CI workflow / lint 包装器均未引用）`)
  }
})

test('BUG-1177：generative lane 默认执行热点变异体（仅显式关闭才跳过）', async () => {
  const hm = await import('../../checks/lib/hotspot-mutants.ts') as { shouldRunHotspotMutants?: (env: Record<string, string | undefined>) => boolean }
  assert.equal(typeof hm.shouldRunHotspotMutants, 'function', 'hotspot-mutants 必须导出纯判据 shouldRunHotspotMutants')
  assert.equal(hm.shouldRunHotspotMutants!({}), true, '默认环境必须执行热点变异体')
  assert.equal(hm.shouldRunHotspotMutants!({ MUTATION_FULL: '1' }), true)
  assert.equal(hm.shouldRunHotspotMutants!({ MUTATION_FULL: '0' }), false, '显式 MUTATION_FULL=0 可临时跳过')
  assert.equal(hm.shouldRunHotspotMutants!({ MUTATION_SKIP_HOTSPOT: '1' }), false)
})

test('BUG-1178：refactor-drift-audit --hashes 有未定位条目时默认非零退出，显式 --allow-unresolved 才放行', () => {
  const dir = mkdtempSync(join(tmpdir(), 'r8-drift-hashes-'))
  try {
    const reportPath = join(dir, 'vitest.json')
    writeFileSync(reportPath, JSON.stringify({
      testResults: [{ name: '/nonexistent/r8-drift.spec.ts', assertionResults: [{ fullName: 'zz > dynamic title', status: 'passed' }] }],
    }), 'utf8')
    const strict = runScript('checks/audit/refactor-drift-audit.ts', ['--hashes', reportPath])
    assert.notEqual(strict.code, 0, `有未定位条目时默认必须非零退出：${strict.stdout} ${strict.stderr}`)
    assert.match(strict.stderr, /未定位/)
    assert.equal(strict.stdout, '', '未定位拒收时不得把退回指纹写进 stdout 产物')

    const relaxed = runScript('checks/audit/refactor-drift-audit.ts', ['--hashes', reportPath, '--allow-unresolved'])
    assert.equal(relaxed.code, 0, `--allow-unresolved 显式放行应 exit 0：${relaxed.stderr}`)
    assert.ok(relaxed.stdout.includes('zz > dynamic title'))
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

// 负例留证 2026-12-25：坏半集全 unverified 时 verifier-calibration-audit 仍 exit 0 且不打印未判数 → BUG-1148 修复前红，修复后绿。
test('BUG-1148：verifier-calibration-audit 对 unverified 坏半集 exit 非零并打印未判条目数', () => {
  const tmp = mkdtempSync(join(ROOT, 'runtime/tmp', 'audit-1148-'))
  try {
    const preds: Record<string, string> = {}
    for (let i = 1; i <= 9; i += 1) {
      preds[`cal-good-0${String(i)}`] = 'pass'
      preds[`cal-bad-0${String(i)}`] = 'unverified'
    }
    const predsPath = join(tmp, 'unverified-preds.json')
    writeFileSync(predsPath, JSON.stringify(preds), 'utf8')
    const res = runScript('checks/audit/verifier-calibration-audit.ts', ['--predictions', predsPath])
    assert.notEqual(res.code, 0, res.stdout + res.stderr)
    assert.match(res.stdout, /unverified=9\b/)
    assert.match(res.stdout, /decision=REJECT_FALLBACK_HUMAN_OR_CODE/)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
})
