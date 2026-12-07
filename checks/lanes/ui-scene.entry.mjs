#!/usr/bin/env node
// 状态：常驻
// ui-scene 冒烟：**自起观察窗** → 真浏览器跑完整公司页签扫（含浏览器错误环）→ 成功/失败都留证。
// 何时跑：client 面改动后、呈现给用户前、或用户报「页面某个面板不对」要复现时。
//   成本 keyless（boot ~10–30s + cdp-probe ~15s）；前置 = client/前端已构建 + dev 模式有 company profile
//   （`pnpm company` 首跑建；`--isolated` 自建临时 profile，不依赖 dev home）。
//   `--keep` 保留实例与他人接着看；`--ask` 透传给 cdp-probe（真模型一次调用，会建测试会话）。
//   `--steps <file>` 透传给 cdp-probe（受控动作：clickText / waitText / expectText / typeText）。
//   `--lang en`（必须配 --isolated）：隔离 home 写 locale.preference=en，跑 9 页签并断言无中文残留；不与 zh 金样同跑。
//   `--isolated`：官方 web 模板建临时 `company` profile + `plugin add <pack 目录>`（link）再起
//   （不读 dev 盘，也不读用户 OS 默认 workspace；`.dsh-company/` 由 host 首启自举，文本确定）。
//   `--expected` / `--refresh-expected`：与 `snapshots/visual/company-shell/ui.expected.json` 比对/更新
//   （必须配 --isolated；金样只覆盖无会话的公司壳，会话数据面归 keyless 渲染 spec）。
//
// 为什么需要它（R3-04 + 六维 D5）：cdp-probe 只能在「你手动起好的实例 + 手抄 token URL」上跑；
//   replay --ui 的金样场景已随真实证据移出产品仓。本脚本把**起实例 + 断言 + 证据**收成一条命令；
//   断言本体复用 cdp-probe（页签清单从注册源解析、错误环、失败截图），不另写第二套。
//
// 退出码：0 = 页面断言（及金样）全绿；1 = 断言/金样失败；2 = 环境未就绪（未登录/构建缺失/参数不符）。
// 证据：failure → runtime/harness-home/diagnosis/cdp-probe-<ts>/；success 带 --evidence 同样落盘；
//   web stdout/stderr + 场景回执 → runtime/harness-home/diagnosis/ui-scene-smoke-<ts>/{web.log,scene.json}。
import { clientBundleProblem } from '../../tools/lib/core/client-bundle.mjs'
import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.mjs'
import { startWeb, companyCookie, companyRpc } from '../../tools/lib/probe/probe-web.mjs'
import { requireDevHome } from '../../tools/lib/core/runtime-home.mjs'
import { diagnosisDir } from '../../tools/lib/probe/diagnosis.mjs'
import { launchChromium, loadChromium } from '../../tools/drivers/playwright.mjs'
import { attachPageTripwires, dismissOnboardingOverlays, scanHorizontalOverflow, scanVisibleCompanyContrast } from '../../tools/drivers/explore-session.mjs'
import { buildCeoDemoSessionSpec, buildSeededEscapeWorldSpecs, persistSeedSessions } from '../../tools/drivers/seed-session.mjs'
import { buildGolden, compareGolden, firstTextDiff } from '../lib/ui-expected.mjs'
import { SLASH_COMMAND_CHECKLIST_STEPS } from '../../tools/lib/probe/probe-kit.mjs'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log('用法：node checks/lanes/ui-scene.entry.mjs [--isolated] [--seeded] [--expected|--refresh-expected] [--audit-layout] [--slash-check] [--steps <file>] [--lang zh|en] [--ask <prompt>] [--keep] [--evidence-shots <dir>]')
  process.exit(0)
}
const KEEP = args.includes('--keep')
const ISOLATED = args.includes('--isolated')
const SEEDED = args.includes('--seeded')
const EXPECTED = args.includes('--expected')
const REFRESH_EXPECTED = args.includes('--refresh-expected')
const AUDIT_LAYOUT = args.includes('--audit-layout')
const SLASH_CHECK = args.includes('--slash-check')
const evidenceShotsIndex = args.indexOf('--evidence-shots')
const EVIDENCE_SHOTS = evidenceShotsIndex === -1 ? undefined : args[evidenceShotsIndex + 1]
if (evidenceShotsIndex !== -1 && (EVIDENCE_SHOTS === undefined || EVIDENCE_SHOTS.startsWith('--'))) {
  console.error('ui-scene-smoke: --evidence-shots 需要一个目录路径')
  process.exit(2)
}
const langIndex = args.indexOf('--lang')
const LANG = langIndex === -1 ? 'zh' : (args[langIndex + 1] ?? '')
const askIndex = args.indexOf('--ask')
const ASK = askIndex === -1 ? undefined : (args[askIndex + 1] ?? '用一句话自报角色与职责。')
const stepsIndex = args.indexOf('--steps')
const STEPS = stepsIndex === -1 ? undefined : args[stepsIndex + 1]
if (stepsIndex !== -1 && (STEPS === undefined || STEPS.startsWith('--'))) {
  console.error('ui-scene-smoke: --steps 需要一个 JSON 文件路径')
  process.exit(2)
}
const EXPECTED_PATH = join(ROOT, 'snapshots/visual/company-shell/ui.expected.json')

if ((EXPECTED || REFRESH_EXPECTED) && !ISOLATED) {
  console.error('ui-scene-smoke: --expected/--refresh-expected 必须配 --isolated（隔离盘才能保证每页签文本确定）。')
  process.exit(2)
}
if (SEEDED && !ISOLATED) {
  console.error('ui-scene-smoke: --seeded 必须配 --isolated（冷灌满载世界只写入临时隔离盘，不污染 dev home）。')
  process.exit(2)
}
if (SEEDED && (EXPECTED || REFRESH_EXPECTED)) {
  console.error('ui-scene-smoke: 金样是空壳档；--seeded 满载世界不能与 --expected/--refresh-expected 同跑。')
  process.exit(2)
}
if (EXPECTED && REFRESH_EXPECTED) {
  console.error('ui-scene-smoke: --expected 与 --refresh-expected 只能二选一。')
  process.exit(2)
}
if (LANG !== 'zh' && LANG !== 'en') {
  console.error('ui-scene-smoke: --lang 只认 zh / en')
  process.exit(2)
}
if (LANG === 'en' && !ISOLATED) {
  console.error('ui-scene-smoke: --lang en 必须配 --isolated（英文页面检查不能污染日用 home）')
  process.exit(2)
}
if (LANG === 'en' && (EXPECTED || REFRESH_EXPECTED)) {
  console.error('ui-scene-smoke: 金样是 zh；--lang en 走独立「无中文残留」检查，不跑 --expected')
  process.exit(2)
}
if (SLASH_CHECK && STEPS !== undefined) {
  console.error('ui-scene-smoke: --slash-check 与 --steps 不能同时使用（避免静默忽略固定斜杠走查单）')
  process.exit(2)
}

const redact = text => String(text ?? '').replace(/([?&]token=)[^\s&"'<>]+/g, '$1<redacted>')

/** 隔离场景的临时根（runtime/tmp 下，gitignored；--keep 保留）。 */
let isolatedRoot
let isolatedEnv
let seededEscapeWorld = null
/** 预置失败时先回收临时根再退出：否则失败的隔离盘会留在 runtime/tmp 里被其他门禁扫到。 */
const failSetup = (message) => {
  console.error(message)
  if (isolatedRoot !== undefined) rmSync(isolatedRoot, { recursive: true, force: true })
  process.exit(2)
}
if (ISOLATED) {
  mkdirSync(join(ROOT, 'runtime/tmp'), { recursive: true })
  isolatedRoot = mkdtempSync(join(ROOT, 'runtime/tmp/ui-scene-'))
  const home = join(isolatedRoot, 'home')
  const userHome = join(isolatedRoot, 'user')
  const company = join(home, 'company-workspace')
  const cli = join(ROOT, 'vendor/dsh/apps/cli/lib/bin.js')
  if (!existsSync(cli)) {
    failSetup(`ui-scene-smoke: vendor CLI 未构建：${cli}（先按 docs/guides/bootstrap.md 构建）`)
  }
  // 真页面判据必须跑在**当前源码**构建出的字节上（BUG-296）：存在 ≠ 新鲜。
  const bundleProblem = clientBundleProblem(ROOT)
  if (bundleProblem !== undefined) failSetup(`ui-scene-smoke: ${bundleProblem.detail}`)
  mkdirSync(userHome, { recursive: true })
  mkdirSync(company, { recursive: true })
  const provisionEnv = { ...process.env, HOME: userHome, DSH_HOME: home, DSH_COMPANY_BROWSER: 'off' }
  const errorHint = (text) => {
    const lines = String(text ?? '').trim().split('\n')
    return lines.find(line => /Cannot find module|ENOENT|Error:/.test(line)) ?? lines[0] ?? ''
  }
  // 隔离 home 走产品同形路径：官方 web 模板建 profile → `plugin add <pack 目录>`（link）→ boot。
  // 不再依赖已删除的独立启动器；v3 起 content/ 由 host 首启自举，不复制骨架。
  const init = spawnSync(process.execPath, [
    cli, '--profile', 'company', '--from-default-profile', 'web', '--dump-default-config',
  ], { cwd: ROOT, env: provisionEnv, encoding: 'utf8', timeout: 180_000 })
  if (init.status !== 0) {
    failSetup(`ui-scene-smoke: 隔离 profile 初始化失败（exit ${String(init.status)}）：${errorHint(init.stderr)}`)
  }
  const added = spawnSync(process.execPath, [
    cli, 'plugin', '--profile', 'company', 'add', join(ROOT, 'packages/company-pack'),
  ], { cwd: ROOT, env: provisionEnv, encoding: 'utf8', timeout: 180_000 })
  if (added.status !== 0) {
    failSetup(`ui-scene-smoke: 隔离 profile 安装 pack 失败（exit ${String(added.status)}）：${errorHint(added.stderr)}`)
  }
  // 空公司盘也要有可读的 records 目录；否则培养面板把“目录缺失”渲染成“尚未读到”，不是空态。
  // 状态根 = `.dsh-company/`（v3）；host 首启按 if-missing 落其余骨架。
  mkdirSync(join(company, '.dsh-company/cultivation/records'), { recursive: true })
  // 真隔离：不读用户 OS Documents 下的默认 workspace（那是真人的盘，既会泄数据也会让金样漂）。
  // 预置 workspace registry，把 defaultWorkspaceId 指到隔离公司盘；app 首启就不会去建 OS 默认盘。
  const workspaceId = randomUUID()
  const now = new Date().toISOString()
  const seededSessionIds = []
  if (AUDIT_LAYOUT || SLASH_CHECK || SEEDED) {
    // 统一通过真 `JsonlSessionPersistence`（tools/drivers/seed-session.mjs）落盘合规 v4 会话，
    // 消除手算 bucket 编码与手拼裸 zstd 帧导致的格式漂移。
    const nowMs = Date.now()
    const stressUrl = `https://stress.example.invalid/${'x'.repeat(120)}`
    const sessionSpecs = []
    if (AUDIT_LAYOUT || SLASH_CHECK) {
      const demo1 = buildCeoDemoSessionSpec({
        cwd: company,
        title: LANG === 'en' ? 'Product Kickoff REQ-001' : '新产品立项动议 REQ-001',
        promptText: LANG === 'en'
          ? 'Please align @vp-eng and @cfo on REQ-001 product kickoff feasibility and margin floor.'
          : '请统筹 @vp-eng 与 @cfo 联合评估 REQ-001 新产品立项的技术边界与毛利底线。',
        step1Text: LANG === 'en'
          ? 'Delegating technical boundary review to VP-Eng and checking teammate readiness.'
          : '正在委派工程副总裁评估技术边界，并同步团队成员在场进度。',
        finalText: LANG === 'en'
          ? `VP-Eng confirmed 4-week delivery feasibility for REQ-001; ref=${stressUrl}`
          : `VP-Eng 已确认 REQ-001 核心架构可在 4 周内落地；压测参考=${stressUrl}`,
        baseMs: nowMs,
      })
      const demo2 = buildCeoDemoSessionSpec({
        cwd: company,
        title: LANG === 'en' ? 'Follow-up Architecture REQ-002' : '二期架构复核 REQ-002',
        promptText: LANG === 'en'
          ? 'Review REQ-002 follow-up risks with @coo and @cfo.'
          : '请协同角色 @coo 与 @cfo 复核 REQ-002 交付风险。',
        step1Text: LANG === 'en'
          ? 'Checking deliverable reconciliation across workspaces.'
          : '正在核对跨动议成品对账台账。',
        finalText: LANG === 'en'
          ? 'REQ-002 baseline checks queued.'
          : 'REQ-002 基线检查已入列。',
        baseMs: nowMs + 100,
      })
      sessionSpecs.push(demo1, demo2)
      seededSessionIds.push(demo1.header.id, demo2.header.id)
    }
    if (SEEDED) {
      seededEscapeWorld = buildSeededEscapeWorldSpecs({ cwd: company, lang: LANG, nowMs })
      sessionSpecs.push(...seededEscapeWorld.specs)
      seededSessionIds.push(...seededEscapeWorld.rootSessionIds)
    }
    await persistSeedSessions(join(home, 'sessions'), sessionSpecs)

    // 15 份压测成品 + 台账对账样本（ArchiveHub / DeliverablesTab / HQ Ledger 实渲染）
    const kbDir = join(company, '.dsh-company/kb')
    const delivRoot = join(company, '.dsh-company/deliverables')
    mkdirSync(kbDir, { recursive: true })
    mkdirSync(delivRoot, { recursive: true })
    if (SEEDED) {
      // 旧版无 YAML frontmatter 中文键 company.md 兼容压测（BUG-592）
      writeFileSync(join(kbDir, 'company.md'), [
        '# 公司身份（部署配置——出厂样例）',
        '',
        '公司名: 梦之队（样例）',
        '产品名：DSH 梦之队',
        '产品类型: business-software',
        '时区: Asia/Shanghai',
        '样例: true',
        '',
      ].join('\n'), 'utf8')
    }
    const stressDeliverables = [
      {
        dirName: '2026-12-01-reconciliation-stress',
        slug: 'reconciliation-stress',
        kickoff: '2026-12-01',
        type: 'decision',
        result: 'go',
        summary: 'Date-prefixed directory matched against bare ledger slug',
        legacyMeta: false,
      },
      {
        dirName: '2026-12-03-legacy-chinese-meta',
        slug: 'legacy-chinese-meta',
        kickoff: '2026-12-03',
        type: 'diagnostic',
        result: 'go',
        summary: LANG === 'en' ? 'Legacy Chinese-key compatibility stress test' : '旧格式中文键兼容压力测试',
        legacyMeta: true,
      },
      {
        dirName: '2026-12-04-overflow-url-stress',
        slug: 'overflow-url-stress',
        kickoff: '2026-12-04',
        type: 'decision',
        result: 'go',
        summary: `Unbreakable wrap check ${stressUrl}`,
        legacyMeta: false,
      },
      ...Array.from({ length: 12 }, (_, idx) => {
        const n = String(idx + 1).padStart(2, '0')
        return {
          dirName: `2026-12-02-motion-${n}`,
          slug: `motion-${n}`,
          kickoff: '2026-12-02',
          type: 'decision',
          result: 'go',
          summary: `Seeded deliverable stress item #${n}`,
          legacyMeta: false,
        }
      }),
    ]
    const catalogEntries = []
    const ledgerRows = []
    for (const item of stressDeliverables) {
      const itemDir = join(delivRoot, item.dirName)
      mkdirSync(itemDir, { recursive: true })
      const metaText = item.legacyMeta
        ? [
          `kickoff: ${item.kickoff}`,
          `slug: ${item.slug}`,
          '类型: diagnostic',
          '结果: go',
          `一句话结论: ${item.summary}`,
        ].join('\n')
        : [
          `kickoff: ${item.kickoff}`,
          `slug: ${item.slug}`,
          `type: ${item.type}`,
          `result: ${item.result}`,
          `summary: ${item.summary}`,
        ].join('\n')
      writeFileSync(join(itemDir, 'meta.md'), `${metaText}\n`, 'utf8')
      writeFileSync(join(itemDir, 'final.md'), `# ${item.slug}\n\n${item.summary}\n\n${stressUrl}\n`, 'utf8')
      catalogEntries.push({
        dir: `.dsh-company/deliverables/${item.dirName}`,
        path: `.dsh-company/deliverables/${item.dirName}/final.md`,
        root: '.dsh-company/deliverables',
        slug: item.slug,
        kickoff: item.kickoff,
        type: item.type,
        result: item.result,
        summary: item.summary,
        ledgered: true,
        presented: true,
        metaProblem: null,
      })
      ledgerRows.push(`| ${item.slug} | ${item.kickoff} | ${item.type} | ceo, vp-eng | 4m | ✅ | ${item.summary} |`)
    }
    writeFileSync(join(kbDir, 'deliverables-index.json'), `${JSON.stringify({
      schema: 1,
      generatedAt: now,
      entries: catalogEntries,
    }, null, 2)}\n`, 'utf8')
    writeFileSync(join(kbDir, 'motion-ledger.md'), [
      '# Motion Ledger',
      '',
      '| slug | date | type | participants | wallClock | deliverable | summary |',
      '|---|---|---|---|---|---|---|',
      ...ledgerRows,
      '',
    ].join('\n'), 'utf8')
  }
  mkdirSync(join(home, 'storages'), { recursive: true })
  writeFileSync(join(home, 'storages/workspace.json'), `${JSON.stringify({
    unit: { name: 'workspace', version: 2 },
    global: {
      initialized: true,
      workspaceIds: [workspaceId],
      archivedSessionIds: [],
      pinnedSessionIds: [],
      defaultWorkspaceId: workspaceId,
    },
    tables: {
      workspaces: {
        [workspaceId]: {
          path: company,
          title: 'company-workspace',
          sessionIds: seededSessionIds,
          createdAt: now,
          updatedAt: now,
        },
      },
    },
  }, null, 2)}\n`, 'utf8')
  // 不覆盖 HOME：真浏览器探针要按 homedir() 找 playwright 缓存；隔离只针对 DSH/公司状态。
  // English page check: Home user-settings override the bundle default zh.
  // The locale row is a per-home cordis.patch.yml layer; it does not change the committed pack.
  if (LANG === 'en') {
    writeFileSync(join(home, 'cordis.patch.yml'), '- id: locale\n  config:\n    preference: en\n', 'utf8')
  }
  isolatedEnv = {
    ...process.env,
    DSH_HOME: home,
    DSH_COMPANY_HOME: company,
    DSH_COMPANY_BOOTSTRAP: 'if-missing',
    DSH_COMPANY_BROWSER: 'off',
  }
  console.log(`ui-scene-smoke: 隔离场景 ${isolatedRoot}（官方模板 profile + pack link + 空公司盘；不读 dev home）`)
}

let home
if (ISOLATED) {
  home = isolatedEnv.DSH_HOME
} else {
  try {
    home = requireDevHome('ui-scene-smoke')
  } catch (error) {
    console.error(error.message)
    process.exit(2)
  }
}

let webOutput = ''
const web = await startWeb({
  spawn,
  root: ROOT,
  home,
  env: isolatedEnv ?? process.env,
  // 产品入口 = `dsh --profile company`；不传 profile 会 boot `web`，页面就没有公司页签。
  profile: 'company',
  port: 0,
  onOutput: text => { webOutput += text },
}).catch(error => {
  const dir = diagnosisDir(ROOT, 'ui-scene-smoke')
  writeFileSync(join(dir, 'web.log'), redact(webOutput), 'utf8')
  console.error(`ui-scene-smoke: 起观察窗失败（${String(error?.message ?? error)}）——先按 docs/guides/bootstrap.md 构建；web.log = ${join(dir, 'web.log')}`)
  process.exit(2)
})
const url = `${web.base}/?token=${web.token}`
console.log(`ui-scene-smoke: 实例 ${web.base}（home = ${home}）`)
if (KEEP) console.log(`ui-scene-smoke: --keep 实例 ${url}（token 在 URL 中；勿入 git）`)

const receiptDir = diagnosisDir(ROOT, 'ui-scene-smoke')
const effectiveStepsPath = (() => {
  if (STEPS !== undefined) return STEPS
  if (!SLASH_CHECK) return undefined
  const generated = join(receiptDir, 'slash-checklist.steps.json')
  writeFileSync(generated, `${JSON.stringify(SLASH_COMMAND_CHECKLIST_STEPS, null, 2)}\n`, 'utf8')
  return generated
})()

/** 跑 cdp-probe 子进程，逐行转发输出，返回 {code, output}。 */
function runProbe(jsonOut) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [
      join(ROOT, 'probes/browser-visual/cdp-probe.mjs'), url, '--evidence',
      ...(jsonOut === undefined ? [] : ['--texts', '--json-out', jsonOut]),
      ...(ASK === undefined ? [] : ['--ask', ASK]),
      ...(effectiveStepsPath === undefined ? [] : ['--steps', effectiveStepsPath]),
      ...(AUDIT_LAYOUT ? ['--audit-layout'] : []),
      ...(EVIDENCE_SHOTS === undefined ? [] : ['--evidence-shots', EVIDENCE_SHOTS]),
      ...(LANG === 'zh' ? [] : ['--lang', LANG]),
    ], { cwd: ROOT, env: isolatedEnv ?? process.env, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    const onData = (chunk) => {
      const text = String(chunk)
      output = `${output}${text}`.slice(-24_000)
      process.stderr.write(text)
    }
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    child.on('exit', code => { resolve({ code: code ?? 1, output }) })
    child.once('error', error => { resolve({ code: 1, output: String(error) }) })
  })
}

function stopWeb() {
  if (KEEP) return
  try { web.child.kill('SIGTERM') } catch { /* 已退出 */ }
}

const sleepMs = ms => new Promise(resolve => setTimeout(resolve, ms))
async function waitUntil(predicate, timeoutMs, intervalMs = 150) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await predicate()) return true
    await sleepMs(intervalMs)
  }
  return Boolean(await predicate())
}

/**
 * 合并自 client-error-chain.entry.mjs：在已启动的隔离 web 实例上实测
 * console.error → window.__DSH_COMPANY_ERRORS__ → /company-diagnostics client-error → company-client-errors.log。
 */
async function runClientErrorChainSubcheck(targetUrl, dshHome) {
  const failures = []
  const browser = await launchChromium(await loadChromium(ROOT))
  let page
  try {
    page = await browser.newPage()
    await page.goto(targetUrl, { waitUntil: 'load', timeout: 60_000 })
    const composer = page.locator('[data-composer-input][contenteditable="true"]').first()
    const continueBtn = page.getByRole('button', { name: /^Continue$|^继续$/ }).first()
    await waitUntil(async () => (await composer.count()) > 0 || (await continueBtn.count()) > 0, 15_000, 150)
    for (let i = 0; i < 4; i++) {
      if (await continueBtn.count() === 0) break
      await continueBtn.click({ timeout: 2_000 }).catch(() => {})
      await sleepMs(150)
    }
    await waitUntil(async () => (await composer.count()) > 0, 10_000, 150)
    if (await composer.count() === 0) {
      failures.push('client-error-chain: 隔离页面没有 composer')
      return failures
    }

    const logPath = join(dshHome, 'logs/company-client-errors.log')
    const earlyMarker = `client-error-early-${String(Date.now())}`
    await page.evaluate(m => console.error(m), earlyMarker)
    const earlyRingOk = await waitUntil(async () => {
      const ring = await page.evaluate(() => globalThis.__DSH_COMPANY_ERRORS__?.list?.() ?? [])
      return ring.some(entry => String(entry.message).includes(earlyMarker))
    }, 3_000, 100)
    if (!earlyRingOk) failures.push(`加载即报错未入 __DSH_COMPANY_ERRORS__ (${earlyMarker})`)

    if (!(await page.title()).includes('】')) {
      await composer.focus()
      await page.keyboard.type('hi', { delay: 10 })
      await page.keyboard.press('Enter')
      const ready = await waitUntil(async () => (await page.title()).includes('】'), 10_000, 150)
      if (!ready) failures.push(`会话未打开（当前 title=${await page.title()}）`)
    }

    const devDiagnosticsEnabled = process.env.DSH_COMPANY_DEV === '1' || process.env.DSH_COMPANY_DIAGNOSTICS === '1'
    if (devDiagnosticsEnabled) {
      const earlyLogged = await waitUntil(
        () => existsSync(logPath) && readFileSync(logPath, 'utf8').includes(earlyMarker),
        10_000,
        150,
      )
      if (!earlyLogged) failures.push(`加载即报错未落盘 (${earlyMarker})`)
    }

    const marker = `client-error-chain-${String(Date.now())}`
    await page.evaluate(m => console.error(m), marker)
    const ringOk = await waitUntil(async () => {
      const ring = await page.evaluate(() => globalThis.__DSH_COMPANY_ERRORS__?.list?.() ?? [])
      return ring.some(entry => String(entry.message).includes(marker))
    }, 3_000, 100)
    if (!ringOk) failures.push(`会话内报错未入 __DSH_COMPANY_ERRORS__ (${marker})`)

    if (devDiagnosticsEnabled) {
      const logged = await waitUntil(
        () => existsSync(logPath) && readFileSync(logPath, 'utf8').includes(marker),
        10_000,
        150,
      )
      if (!logged) failures.push(`会话内报错未落盘 (${marker})`)
    } else if (existsSync(logPath)) {
      failures.push(`生产模式未开启 dev 诊断开关但写出了 ${logPath}`)
    }
    if (failures.length === 0) {
      console.log(devDiagnosticsEnabled
        ? '  PASS client-error-chain（早于首消息 + 会话内 console.error → 错误环 → company-client-errors.log）'
        : '  PASS client-error-chain（早于首消息 + 会话内 console.error → 错误环；生产模式 /company-diagnostics dev-only 静默）')
    }
  } catch (error) {
    failures.push(`client-error-chain 异常: ${String(error?.message ?? error).slice(0, 240)}`)
  } finally {
    if (failures.length > 0 && page !== undefined) {
      const errDir = diagnosisDir(ROOT, 'ui-scene-error-chain')
      await page.screenshot({ path: join(errDir, 'page.png'), fullPage: false }).catch(() => {})
      writeFileSync(join(errDir, 'body.txt'), await page.locator('body').innerText().catch(() => ''), 'utf8')
    }
    await browser.close().catch(() => {})
  }
  return failures
}

/**
 * `--seeded` 冷灌满载世界 Playwright 真浏览器子检查（零 LLM Key，覆盖 reload 冷读 + ARIA 稳态 + 历史逃逸语义几何）：
 * 1. console.error / web boot: warning / connection lost / pageerror 零命中；
 * 2. 真实 `page.reload()` + Playwright `locator.ariaSnapshot()` 连续两次一致收敛；
 * 3. 未打开冷会话（`vp-eng`）侧栏即显 `[data-wk-role="vp-eng"]`（`BUG-581`）；
 * 4. 已中断历史 CEO 会话在右栏收起态停表零暴走计时器（`BUG-583`），在 `1440px` 右栏展开态顶栏角色标仍可见（`BUG-588`），
 *    并在 `390px` 窄屏下无横向溢出、无左裁切、无单字竖排塌陷；
 * 5. 非公司 `standard` 会话零 `[data-company-role]` 泄漏（`BUG-587`）且右栏不劫持原生指南（`BUG-593`）；
 * 6. HQ 正常读取旧版无 frontmatter 中文键 `company.md` 并亮 Day 0 样例横幅（`BUG-592`）。
 */
async function runSeededPlaywrightSubcheck(targetUrl, world, baseUrl, token) {
  const failures = []
  // 先走真实 Host `session/projections` RPC 预热并落盘冷投影缓存（不激活 Agent），
  // 模拟真实用户昨日跑完关闭浏览器、今日冷启/reload 后由 `session/list` 直供 `byId[id].projectionValues` 的场景。
  const cookie = await companyCookie({ fetch, base: baseUrl, token, onEmptyCookie: 'throw' })
  const rpc = companyRpc({ fetch, base: baseUrl, cookie, prefix: 'seed-', dumpBodyOnError: true })
  const titleById = new Map([
    [world.ids.interruptedCeoId, world.titles.interruptedCeo],
    [world.ids.deliveredBlockedId, world.titles.deliveredBlocked],
    [world.ids.vpEngId, world.titles.vpEng],
    [world.ids.standardId, world.titles.standard],
  ])
  for (const spec of world.specs) {
    const title = titleById.get(spec.header.id)
    if (title !== undefined) {
      await rpc('session/rename', { request: { sessionId: spec.header.id, title } })
    }
    await rpc('session/projections', { request: { sessionId: spec.header.id } })
  }
  const chromium = await loadChromium(ROOT)
  const browser = await launchChromium(chromium)
  let page
  let detachTripwires
  try {
    page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    const tripwireHandle = attachPageTripwires(page)
    const { tripwires } = tripwireHandle
    detachTripwires = tripwireHandle.detach

    await page.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    const continueBtn = page.getByRole('button', { name: /^Continue$|^继续$/ }).first()
    const vpRow = page.getByText(world.titles.vpEng, { exact: false }).first()
    await waitUntil(async () => (await vpRow.count()) > 0 || (await continueBtn.count()) > 0, 20_000, 150)
    await dismissOnboardingOverlays(page)
    await waitUntil(async () => (await vpRow.count()) > 0, 15_000, 150)

    // 真 `page.reload()` 冷读复验 + 关掉无凭据隔离盘弹出的 Get-started 遮罩 + Playwright `ariaSnapshot()` 稳态收敛
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 })
    await waitUntil(async () => (await vpRow.count()) > 0, 15_000, 150)
    await dismissOnboardingOverlays(page)
    let prevAria = ''
    const ariaStable = await waitUntil(async () => {
      await dismissOnboardingOverlays(page)
      const snap = await page.locator('body').ariaSnapshot()
      const ok = snap.length > 80 && snap === prevAria
      prevAria = snap
      return ok
    }, 8_000, 250)
    if (!ariaStable) failures.push('seeded-aria: reload 后页面 ariaSnapshot 未能在 8s 内收敛稳定')
    await dismissOnboardingOverlays(page)

    // 1. 冷启未点击会话前：VP-Eng 单聊行在侧栏必须带角色徽标 [data-wk-role="vp-eng"]（BUG-581）
    const coldBadgeReady = await waitUntil(async () => {
      return await page.evaluate((title) => {
        const rows = Array.from(document.querySelectorAll('[role="treeitem"], button, li'))
        const hit = rows.find(el => (el.textContent ?? '').includes(title))
        return hit !== undefined && hit.querySelector('[data-wk-role="vp-eng"]') !== null
      }, world.titles.vpEng)
    }, 10_000, 150)
    if (!coldBadgeReady) failures.push(`seeded-cold-badge(BUG-581): 未打开冷会话「${world.titles.vpEng}」侧栏缺失 [data-wk-role="vp-eng"]`)

    // 2. 点击已中断 CEO 历史会话：显式分别验证右栏收起态（HuddleRibbon 停表防暴走 BUG-583）与右栏展开态（1440px 顶栏角色标可见 BUG-588）
    const isRightSidebarOpen = () => page.evaluate(() =>
      document.querySelector('[data-sidebar-right-session]:not([hidden]) [data-sidebar-right-open]') !== null
      || (document.querySelector('[data-sidebar-right-session]') === null && document.querySelector('[data-sidebar-right-open]') !== null))
    const collapseRightBtn = page.locator('button[aria-label="收起右侧边栏"], button[aria-label="Collapse right sidebar"]').first()
    const expandRightBtn = page.locator('button[aria-label="打开右侧边栏"], button[aria-label="Open right sidebar"]').first()

    await dismissOnboardingOverlays(page)
    const interruptedRow = page.getByText(world.titles.interruptedCeo, { exact: false }).first()
    await interruptedRow.click({ timeout: 5_000 })
    const paneReady = await waitUntil(async () => {
      return await page.locator('[data-conversation-content]').count() > 0
    }, 10_000, 150)
    if (!paneReady) {
      failures.push('seeded-interrupted: 点击已中断历史 CEO 会话后主对话面板未出现')
    } else {
      await sleepMs(400)
      // 2a. 右栏收起态：强制确保右栏收起，避免 HuddleRibbon 因右栏展开而 return null 造成真空绿（BUG-583）
      if (await isRightSidebarOpen()) {
        if (await collapseRightBtn.count() > 0) {
          await collapseRightBtn.click({ timeout: 3_000 })
        }
      }
      const collapsedOk = await waitUntil(async () => !(await isRightSidebarOpen()), 5_000, 100)
      if (!collapsedOk) {
        failures.push('seeded-timer(BUG-583): 无法切至右栏收起态以实测 HuddleRibbon')
      } else {
        await sleepMs(250)
        const collapsedCheck = await page.evaluate(() => {
          const ribbon = document.querySelector('[data-company-huddle-ribbon]')
          const ribbonText = ribbon?.textContent ?? ''
          const elapsedEl = document.querySelector('[data-huddle-elapsed]')
          return {
            ribbonText,
            hasElapsed: elapsedEl !== null,
            hasRunawayTimer: /\d{3,}:\d{2}/.test(ribbonText),
          }
        })
        if (collapsedCheck.hasRunawayTimer || collapsedCheck.hasElapsed) {
          failures.push(`seeded-timer(BUG-583): 右栏收起态下已中断历史会话仍出现活跃/暴走计时器（${collapsedCheck.ribbonText.slice(0, 80)}）`)
        }
      }

      // 2b. 右栏展开态（1440px）：显式展开右栏，断言顶栏角色标可见不压扁（BUG-588）且右栏亦无暴走计时器
      if (!(await isRightSidebarOpen())) {
        if (await expandRightBtn.count() > 0) {
          await expandRightBtn.click({ timeout: 3_000 })
        }
      }
      const expandedOk = await waitUntil(async () => await isRightSidebarOpen(), 5_000, 100)
      if (!expandedOk) {
        failures.push('seeded-header-badge(BUG-588): 1440px 下无法展开右侧边栏以实测顶栏角色标')
      } else {
        await sleepMs(250)
        const expandedCheck = await page.evaluate(() => {
          const headerBadge = document.querySelector('.wk-preset-header-label')
          const headerRect = headerBadge?.getBoundingClientRect()
          const rightPane = document.querySelector('[data-sidebar-right-session]:not([hidden]) [data-sidebar-right-open]')
            ?? document.querySelector('[data-sidebar-right-open]')
          const rightText = rightPane?.textContent ?? ''
          return {
            headerBadgeWidth: headerRect ? Math.round(headerRect.width) : 0,
            headerBadgeLeft: headerRect ? Math.round(headerRect.left) : -999,
            headerBadgeRight: headerRect ? Math.round(headerRect.right) : 99999,
            viewportWidth: window.innerWidth,
            rightHasRunawayTimer: /\d{3,}:\d{2}/.test(rightText),
          }
        })
        if (expandedCheck.headerBadgeWidth <= 0 || expandedCheck.headerBadgeLeft < -1 || expandedCheck.headerBadgeRight > expandedCheck.viewportWidth + 1) {
          failures.push(`seeded-header-badge(BUG-588): 1440px 开右栏时顶栏角色标被压扁或越界（${JSON.stringify(expandedCheck)}）`)
        }
        if (expandedCheck.rightHasRunawayTimer) {
          failures.push('seeded-timer(BUG-583): 右栏展开态下已中断历史会话仍出现暴走计时器')
        }
      }

      // 2c. 窄容器（390px）语义几何守卫：收起右栏切 390px，复用 scanHorizontalOverflow 断言零横向溢出、顶栏角色标不左裁且不塌陷成单字竖排
      if (await isRightSidebarOpen() && await collapseRightBtn.count() > 0) {
        await collapseRightBtn.click({ timeout: 3_000 }).catch(() => {})
        await waitUntil(async () => !(await isRightSidebarOpen()), 3_000, 100)
      }
      await page.setViewportSize({ width: 390, height: 844 })
      await sleepMs(300)
      const narrowOverflow = await scanHorizontalOverflow(page)
      const narrowGeom = await page.evaluate(() => {
        const headerBadge = document.querySelector('.wk-preset-header-label')
        const rect = headerBadge?.getBoundingClientRect()
        return {
          badgePresent: rect !== undefined && rect.width > 0,
          badgeLeft: rect ? Math.round(rect.left) : 0,
          badgeHeight: rect ? Math.round(rect.height) : 0,
        }
      })
      if (narrowOverflow.docOverflowPx > 2) {
        failures.push(`seeded-narrow-overflow: 390px 窄屏存在横向溢出 ${String(narrowOverflow.docOverflowPx)}px`)
      }
      if (narrowGeom.badgePresent && (narrowGeom.badgeLeft < -1 || narrowGeom.badgeHeight > 64)) {
        failures.push(`seeded-narrow-geometry: 390px 窄屏顶栏角色标左裁或竖排塌陷（${JSON.stringify(narrowGeom)}）`)
      }
      await page.setViewportSize({ width: 1440, height: 900 })
      await sleepMs(200)

      // 2d. 点击已交付后追问遇阻 CEO 会话：验证 Turn 1 紧贴收口卡（BUG-599）、Turn 2 右栏收起态 HuddleRibbon（BUG-598）与泛化可见对比度扫查（BUG-609）
      await dismissOnboardingOverlays(page)
      const deliveredRow = page.getByText(world.titles.deliveredBlocked, { exact: false }).first()
      await deliveredRow.click({ timeout: 5_000 })
      await sleepMs(400)
      if (await isRightSidebarOpen() && await collapseRightBtn.count() > 0) {
        await collapseRightBtn.click({ timeout: 3_000 }).catch(() => {})
        await waitUntil(async () => !(await isRightSidebarOpen()), 3_000, 100)
      }
      const deliveredReady = await waitUntil(async () => {
        return await page.evaluate(() =>
          document.querySelector('[data-company-turn-tail][data-turn-tail-compact="true"]') !== null
          && document.querySelector('[data-company-huddle-ribbon]') !== null,
        )
      }, 8_000, 150)
      if (!deliveredReady) {
        const diag = await page.evaluate(() => ({
          turnTailCompact: document.querySelectorAll('[data-company-turn-tail][data-turn-tail-compact="true"]').length,
          turnTailAll: document.querySelectorAll('[data-company-turn-tail]').length,
          huddle: document.querySelector('[data-company-huddle-ribbon]')?.textContent ?? null,
          rightOpen: document.querySelector('[data-sidebar-right-session]:not([hidden]) [data-sidebar-right-open]') !== null,
          roleAttr: document.querySelector('[data-conversation-content]')?.getAttribute('data-company-role') ?? null,
        }))
        failures.push(`seeded-delivered-blocked(BUG-598/599): 已交付后遇阻现场缺少紧贴 TurnTail 或 HuddleRibbon（${JSON.stringify(diag)}）`)
      } else {
        const ribbonText = await page.locator('[data-company-huddle-ribbon]').first().innerText().catch(() => '')
        if (/\d{3,}:\d{2}/.test(ribbonText)) {
          failures.push(`seeded-delivered-blocked(BUG-598): HuddleRibbon 出现暴走计时器（${ribbonText}）`)
        }
      }
      const contrastAudit = await scanVisibleCompanyContrast(page, { themeName: 'light' })
      if ((contrastAudit?.checkedCount ?? 0) === 0 || (contrastAudit?.issues?.length ?? 0) > 0) {
        failures.push(`seeded-contrast(BUG-609): 泛化可见对比度扫查异常（checked=${String(contrastAudit?.checkedCount ?? 0)}, issues=${JSON.stringify(contrastAudit?.issues ?? []).slice(0, 240)}）`)
      }
    }

    // 3. 点击非公司 standard 会话：零 [data-company-role] 泄漏（BUG-587）且不劫持指南（BUG-593）
    await dismissOnboardingOverlays(page)
    const standardRow = page.getByText(world.titles.standard, { exact: false }).first()
    await standardRow.click({ timeout: 5_000 })
    await sleepMs(400)
    const stdLeak = await page.evaluate(() => {
      const panes = Array.from(document.querySelectorAll('[data-conversation-content]'))
      const activeMarked = panes.some(p => p.getAttribute('data-company-role') !== null)
      const guideHijacked = document.querySelector('[data-company-guide]') !== null
      return { activeMarked, guideHijacked }
    })
    if (stdLeak.activeMarked) failures.push('seeded-standard-css(BUG-587): 非公司 standard 会话面板仍残留 data-company-role')
    if (stdLeak.guideHijacked) failures.push('seeded-standard-guide(BUG-593): 非公司 standard 会话被劫持渲染了 [data-company-guide]')

    // 4. 打开 HQ 核对旧版无 frontmatter 中文键 company.md 解析、Day 0 出厂示例横幅（BUG-592）与英文品牌本地化（BUG-608）
    if (LANG === 'en') {
      const brandText = await page.locator('.wk-sidebar-brand-name').first().innerText().catch(() => '')
      if (!brandText.includes('DSH Dream Team') || brandText.includes('DSH 梦之队')) {
        failures.push(`seeded-en-brand(BUG-608): 英文界面侧栏品牌词标未本地化或泄漏中文（${brandText}）`)
      }
    }
    const hqBtn = page.getByRole('button', { name: /梦之队总部|Dream Team HQ/i }).first()
    if (await hqBtn.count() > 0) {
      await hqBtn.click({ timeout: 5_000 })
      const day0BannerOk = await waitUntil(async () => {
        const text = await page.locator('body').innerText()
        return text.includes('出厂示例') || text.includes('Factory sample')
      }, 10_000, 150)
      if (!day0BannerOk) failures.push('seeded-day0-banner(BUG-592): HQ 未亮起 Day 0 出厂示例横幅')
      const charterTab = page.getByRole('tab', { name: /底牌与规矩|Charter/i }).first()
      await waitUntil(async () => (await charterTab.count()) > 0, 8_000, 150)
      if (await charterTab.count() > 0) {
        await charterTab.click({ timeout: 5_000 })
      }
      const charterOk = await waitUntil(async () => {
        const text = await page.locator('body').innerText()
        const hasSampleTag = LANG === 'en' ? text.includes('Sample') : text.includes('出厂示例')
        return text.includes('梦之队（样例）')
          && hasSampleTag
          && !text.includes('暂未读到公司底牌文件')
      }, 10_000, 150)
      if (!charterOk) failures.push('seeded-legacy-charter(BUG-592): HQ 未能从旧版无 frontmatter 中文键 company.md 读出公司底牌与示例标识')
    } else {
      failures.push('seeded-hq-entry: 侧栏找不到 HQ 入口按钮')
    }

    if (tripwires.length > 0) {
      failures.push(`seeded-tripwire: 触发运行期异常/绊线（${tripwires.slice(0, 4).join(' | ')}）`)
    }
    if (failures.length === 0) {
      console.log('  PASS seeded-escape-world（reload 冷读 + ariaSnapshot 稳态 + 冷态徽标 + 右栏收起停表/展开顶栏 + 390px 几何 + 已交付后遇阻 + 泛化对比度 + standard 隔离 + Day 0 旧版底牌/英文词标）')
    }
  } catch (error) {
    failures.push(`seeded-escape-world 异常: ${String(error?.message ?? error).slice(0, 240)}`)
  } finally {
    detachTripwires?.()
    if (failures.length > 0 && page !== undefined) {
      const errDir = diagnosisDir(ROOT, 'ui-scene-seeded')
      await page.screenshot({ path: join(errDir, 'page.png'), fullPage: false }).catch(() => {})
      writeFileSync(join(errDir, 'body.txt'), await page.locator('body').innerText().catch(() => ''), 'utf8')
    }
    await browser.close().catch(() => {})
  }
  return failures
}

const verdictPath = join(tmpdir(), `ui-scene-verdict-${String(process.pid)}.json`)
let code = 1
let output = ''
let verdict = null
let hostLogProblems = []
let errorChainProblems = []
let seededProblems = []
try {
  const wantVerdict = EXPECTED || REFRESH_EXPECTED || LANG === 'en'
  const result = await runProbe(wantVerdict ? verdictPath : undefined)
  code = result.code
  output = result.output
  if (wantVerdict) {
    try { verdict = JSON.parse(readFileSync(verdictPath, 'utf8')) } catch { verdict = null }
  }
  if (ISOLATED && SEEDED && code === 0 && seededEscapeWorld !== null) {
    seededProblems = await runSeededPlaywrightSubcheck(url, seededEscapeWorld, web.base, web.token)
  }
  if (ISOLATED && code === 0 && !REFRESH_EXPECTED && LANG === 'zh') {
    errorChainProblems = await runClientErrorChainSubcheck(url, home)
  }
  // Host-side world-state verification (re-03 Ch.02): browser green ≠ host healthy.
  if (ISOLATED && code === 0) {
    const hostLogPath = join(home, 'logs', 'company-host.log')
    if (!existsSync(hostLogPath)) {
      hostLogProblems.push('missing logs/company-host.log on real isolated boot')
    } else {
      const rawHostLog = readFileSync(hostLogPath, 'utf8')
      if (/([?&]token=)(?!<redacted>)[^\s&"'<>]+/.test(rawHostLog)) {
        hostLogProblems.push('unredacted token= leaked into logs/company-host.log')
      }
      if (/(?:Bearer\s+(?!<redacted>)[A-Za-z0-9._~+/=-]{8,}|sk-[A-Za-z0-9_-]{8,})/.test(rawHostLog)) {
        hostLogProblems.push('unredacted bearer/sk secret leaked into logs/company-host.log')
      }
      for (const line of rawHostLog.split('\n').filter(l => l.trim() !== '')) {
        try {
          const entry = JSON.parse(line)
          if (entry?.level === 'error') {
            hostLogProblems.push(`host error logged: ${String(entry.name ?? '')} ${String(entry.message ?? '').slice(0, 120)}`)
          }
        } catch {
          hostLogProblems.push(`corrupt JSON line in logs/company-host.log: ${line.slice(0, 80)}`)
        }
      }
    }
  }
} finally {
  stopWeb()
  if (!KEEP && isolatedRoot !== undefined) rmSync(isolatedRoot, { recursive: true, force: true })
  try { rmSync(verdictPath, { force: true }) } catch { /* 不存在 */ }
  writeFileSync(join(receiptDir, 'web.log'), redact(webOutput), 'utf8')
}

/** 场景回执（诊断区，供后续 agent 发现）；golden 结果必须在比对之后才算数。 */
function writeReceipt(extra = {}) {
  const receipt = {
    scene: 'company-shell',
    mode: ISOLATED ? 'isolated' : 'dev-home',
    goldenMode: EXPECTED ? 'compare' : REFRESH_EXPECTED ? 'refresh' : 'off',
    goldenResult: 'not-run',
    url,
    probeExit: code,
    at: new Date().toISOString(),
    evidence: /证据目录 = (.+)/.exec(output)?.[1]?.trim() ?? null,
    webLog: join(receiptDir, 'web.log'),
    ...extra,
  }
  writeFileSync(join(receiptDir, 'scene.json'), JSON.stringify(receipt, null, 2), 'utf8')
  console.log(`ui-scene-smoke: 场景回执 = ${receiptDir}`)
}

if (code === 2) {
  writeReceipt()
  console.error('ui-scene-smoke: 环境未就绪（cdp-probe exit 2——未登录/未配凭据/构建缺失），不是页面断言失败。')
  process.exit(2)
}
if (code !== 0) {
  const evidence = /证据目录 = (.+)/.exec(output)?.[1]?.trim()
  writeReceipt()
  console.error(`ui-scene-smoke: FAIL（真实页面断言失败${evidence === undefined ? '' : `；证据 = ${evidence}`}）`)
  process.exit(1)
}
if (hostLogProblems.length > 0) {
  writeReceipt({ hostLogProblems })
  for (const problem of hostLogProblems) console.error(`  HOST LOG FAIL ${problem}`)
  console.error('ui-scene-smoke: FAIL（真实宿主 logs/company-host.log 世界状态校验失败）')
  process.exit(1)
}
if (errorChainProblems.length > 0) {
  writeReceipt({ errorChainProblems })
  for (const problem of errorChainProblems) console.error(`  ERROR CHAIN FAIL ${problem}`)
  console.error('ui-scene-smoke: FAIL（client-error-chain 子检查失败）')
  process.exit(1)
}
if (seededProblems.length > 0) {
  writeReceipt({ seededProblems })
  for (const problem of seededProblems) console.error(`  SEEDED FAIL ${problem}`)
  console.error('ui-scene-smoke: FAIL（seeded-escape-world 冷灌满载世界子检查失败）')
  process.exit(1)
}

if (REFRESH_EXPECTED) {
  if (verdict === null || typeof verdict.tabTexts !== 'object') {
    writeReceipt({ goldenResult: 'fail' })
    console.error('ui-scene-smoke: --refresh-expected 拿不到逐页签文本（cdp-probe verdict 缺 tabTexts）。')
    process.exit(1)
  }
  const golden = buildGolden({ catalog: verdict.catalog, tabTexts: verdict.tabTexts })
  mkdirSync(join(ROOT, 'snapshots/visual/company-shell'), { recursive: true })
  writeFileSync(EXPECTED_PATH, `${JSON.stringify(golden, null, 2)}\n`, 'utf8')
  writeReceipt({ goldenResult: 'refresh' })
  console.log(`ui-scene-smoke: 金样已更新 → ${EXPECTED_PATH}（${String(golden.catalog.length)} 个页签）`)
}

if (EXPECTED) {
  let golden
  try { golden = JSON.parse(readFileSync(EXPECTED_PATH, 'utf8')) } catch (error) {
    writeReceipt({ goldenResult: 'fail' })
    console.error(`ui-scene-smoke: 读不到金样 ${EXPECTED_PATH}（${String(error?.message ?? error)}）——先跑 --isolated --refresh-expected。`)
    process.exit(1)
  }
  const { catalogProblems, tabProblems } = compareGolden(golden, { catalog: verdict?.catalog ?? [], tabTexts: verdict?.tabTexts ?? {} })
  if (catalogProblems.length > 0 || tabProblems.length > 0) {
    for (const problem of catalogProblems) console.error(`  EXPECTED FAIL ${problem}`)
    for (const problem of tabProblems.slice(0, 9)) {
      const diff = firstTextDiff(problem.expected, problem.actual)
      console.error(`  EXPECTED FAIL 页签「${problem.tab}」第 ${String(diff.at)} 字符起不同：金样「${diff.expected}」/ 现在「${diff.actual}」`)
    }
    writeReceipt({
      goldenResult: 'fail',
      goldenProblems: {
        catalog: catalogProblems,
        tabs: tabProblems.map(problem => ({ tab: problem.tab, expected: problem.expected, actual: problem.actual })),
      },
    })
    console.error(`ui-scene-smoke: 金样比对失败；确认是有意改动后跑 --isolated --refresh-expected 更新（金样 = ${EXPECTED_PATH}）。`)
    process.exit(1)
  }
  writeReceipt({ goldenResult: 'pass' })
  console.log(`ui-scene-smoke: 金样一致（${String((golden.catalog ?? []).length)} 个页签）`)
} else if (!REFRESH_EXPECTED) {
  writeReceipt({ goldenResult: 'off' })
}

if (LANG === 'en') {
  const texts = [
    ...Object.entries(verdict?.tabTexts ?? {}).filter(([title]) => title !== '(attached)'),
    ...Object.entries(verdict?.hqTabTexts ?? {}).map(([title, text]) => [`HQ:${title}`, text]),
  ]
  const cjk = texts.filter(([title, text]) => {
    const raw = String(text ?? '')
    // --seeded 模式故意落盘旧版中文样例 kb/company.md；仅在 HQ 页签剔除这两处用户底牌字面量，保留其余所有 Chrome/文案的严检。
    const sanitized = SEEDED && title.startsWith('HQ:')
      ? raw.replace(/梦之队（样例）|DSH 梦之队/g, '')
      : raw
    return /[\u3400-\u9fff]/u.test(sanitized)
  })
  if (cjk.length > 0) {
    for (const [title] of cjk.slice(0, 9)) console.error(`  EN FAIL 页签「${title}」仍有中文`)
    writeReceipt({ englishResult: 'fail' })
    console.error('ui-scene-smoke: en 页面仍有中文残留')
    process.exit(1)
  }
  writeReceipt({ englishResult: 'pass' })
  console.log(`ui-scene-smoke: en 页面无中文残留（${String(texts.length)} 个页签/HQ 视图）`)
}

console.log('ui-scene-smoke: ALL PASS（自起实例 + 全部公司页签 + 浏览器错误环零命中）')
