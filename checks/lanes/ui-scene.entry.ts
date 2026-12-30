#!/usr/bin/env node
import { mergeEnViews } from '../../tools/lib/probe/browser-audit.ts'
// 状态：常驻
// ui-scene 冒烟：**自起观察窗** → 真浏览器跑完整公司页签扫（含浏览器错误环）→ 成功/失败都留证。
// 何时跑：client 面改动后、呈现给用户前、或用户报「页面某个面板不对」要复现时。
//   成本 keyless（boot ~10–30s + cdp-probe ~15s）；前置 = client/前端已构建 + dev 模式有 company profile
//   （`pnpm company` 首跑建）；无 `--isolated` 时自动切到 runtime/e2e/ 专用盘；`--isolated` 自建一次性临时 profile。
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
import { spawn, spawnSync, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  attachPageTripwires,
  attachRpcBudgetTracker,
  dismissOnboardingOverlays,
  pinBrowserClock,
  scanContainerClipping,
  scanHorizontalOverflow,
  scanVerticalScrollTraps,
  scanVisibleCompanyContrast,
  withPageStyle,
} from '../../tools/drivers/explore-session.ts'
import { launchChromium, loadChromium } from '../../tools/drivers/playwright.ts'
import type { PlaywrightBrowser, PlaywrightPage } from '../../tools/lib/probe/playwright-types.d.ts'
import {
  buildCeoDemoSessionSpec,
  buildSeededEscapeWorldSpecs,
  persistSeedSessions,
  type SeedSessionSpec,
} from '../../tools/drivers/seed-session.ts'
import { clientBundleProblem } from '../../tools/lib/core/client-bundle.ts'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
import { buildSeededCompanyKb } from '../../tools/lib/session/seeded-company-kb.ts'
import { activateE2eRuntime } from '../../tools/lib/core/e2e-runtime.ts'
import { unknownText } from '../../tools/lib/core/window-contract.ts'
import { diagnosisDir } from '../../tools/lib/probe/diagnosis.ts'
import { SLASH_COMMAND_CHECKLIST_STEPS } from '../../tools/lib/probe/probe-kit.ts'
import { buildUiSceneReceiptIdentity, redactReceiptUrl } from '../../tools/lib/probe/ui-scene-receipt.ts'
import { companyCookie, companyRpc, startWeb } from '../../tools/lib/probe/probe-web.ts'
import { buildGolden, compareGolden, firstTextDiff } from '../lib/ui-expected.ts'

interface UiProbeVerdict {
  catalog?: string[]
  tabTexts?: Record<string, unknown>
  hqTabTexts?: Record<string, unknown>
}

interface WsEndpoint {
  send: (msg: string | Buffer) => void
  onMessage: (cb: (msg: string | Buffer) => void) => void
  close: (opts: { code: number; reason: string }) => Promise<void>
}

interface WsClientRoute extends WsEndpoint {
  connectToServer: () => WsEndpoint
}

type SeedSpec = SeedSessionSpec

type SeededWorld = ReturnType<typeof buildSeededEscapeWorldSpecs>

const errorMessage = (error: unknown): string => (error instanceof Error ? error.message : String(error))

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log(
    '用法：tsx checks/lanes/ui-scene.entry.ts [--isolated] [--seeded] [--expected|--refresh-expected] '
    + '[--audit-layout] [--slash-check] [--steps <file>] [--lang zh|en] [--ask <prompt>] [--keep] '
    + '[--evidence-shots <dir>]',
  )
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
if ((AUDIT_LAYOUT || SLASH_CHECK || EVIDENCE_SHOTS !== undefined) && (EXPECTED || REFRESH_EXPECTED)) {
  console.error(
    'ui-scene-smoke: 金样是空壳档；--audit-layout/--slash-check/--evidence-shots 会预灌演示会话与 15 份压测成品，不能与 --expected/--refresh-expected 同跑（请分两条命令跑）。',
  )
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

const redact = (text: unknown): string => unknownText(text ?? '').replace(/([?&]token=)[^\s&"'<>]+/g, '$1<redacted>')

/** 隔离场景的临时根（runtime/tmp 下，gitignored；--keep 保留）。 */
let isolatedRoot: string | undefined
let isolatedEnv: Record<string, string | undefined> | undefined
let seededEscapeWorld: SeededWorld | null = null
/** 预置失败时先回收临时根再退出：否则失败的隔离盘会留在 runtime/tmp 里被其他门禁扫到。 */
const failSetup = (message: string): never => {
  console.error(message)
  if (isolatedRoot !== undefined) rmSync(isolatedRoot, { recursive: true, force: true })
  process.exit(2)
}
if (ISOLATED) {
  mkdirSync(join(ROOT, 'runtime/tmp'), { recursive: true })
  isolatedRoot = mkdtempSync(join(ROOT, 'runtime/tmp/ui-scene-'))
  const isoHome = join(isolatedRoot, 'home')
  const userHome = join(isolatedRoot, 'user')
  const company = join(isoHome, 'company-workspace')
  const cli = join(ROOT, 'vendor/dsh/apps/cli/lib/bin.js')
  if (!existsSync(cli)) {
    failSetup(`ui-scene-smoke: vendor CLI 未构建：${cli}（先按 docs/guides/bootstrap.md 构建）`)
  }
  // 真页面判据必须跑在**当前源码**构建出的字节上（BUG-296）：存在 ≠ 新鲜。
  const bundleProblem = clientBundleProblem(ROOT)
  if (bundleProblem !== undefined) failSetup(`ui-scene-smoke: ${bundleProblem.detail}`)
  mkdirSync(userHome, { recursive: true })
  mkdirSync(company, { recursive: true })
  const provisionEnv: Record<string, string | undefined> = {
    ...process.env,
    HOME: userHome,
    DSH_HOME: isoHome,
    DSH_COMPANY_BROWSER: 'off',
  }
  const errorHint = (text: string): string => {
    const lines = text.trim().split('\n')
    return lines.find(line => /Cannot find module|ENOENT|Error:/.test(line)) ?? lines[0] ?? ''
  }
  // 隔离 home 走产品同形路径：官方 web 模板建 profile → `plugin add <pack 目录>`（link）→ boot。
  // 不再依赖已删除的独立启动器；v3 起 content/ 由 host 首启自举，不复制骨架。
  const init = spawnSync(
    process.execPath,
    [cli, '--profile', 'company', '--from-default-profile', 'web', '--dump-default-config'],
    { cwd: ROOT, env: provisionEnv, encoding: 'utf8', timeout: 180_000 },
  )
  if (init.status !== 0) {
    failSetup(`ui-scene-smoke: 隔离 profile 初始化失败（exit ${String(init.status)}）：${errorHint(init.stderr)}`)
  }
  const added = spawnSync(
    process.execPath,
    [cli, 'plugin', '--profile', 'company', 'add', join(ROOT, 'packages/company-pack')],
    { cwd: ROOT, env: provisionEnv, encoding: 'utf8', timeout: 180_000 },
  )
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
  const seededSessionIds: string[] = []
  // BUG-634：`--evidence-shots` 在 cdp-probe 里隶属于布局审计流程（`auditLayout = flag('--audit-layout')
  // || evidenceShotsDir !== undefined`，截图取自审计各步），但本入口原先只在 `AUDIT_LAYOUT/SLASH_CHECK/SEEDED`
  // 时灌演示会话 ⇒ 截图档起在空壳盘上，审计的 `active-chat` 前置不成立。
  // 判据 = 谁会把 cdp-probe 的审计步骤跑起来，谁就得有可点的非空会话与成品/台账样本。
  // ⚠ 两处条件必须同源：外层（会不会写盘）与 `DEMO_SESSIONS`（写不写 demo 会话）。只改外层会得到
  // "有成品、无会话"的半空盘——审计仍在 `active-chat` 上红（2026-12-08 实测过一次）。
  const DEMO_SESSIONS = AUDIT_LAYOUT || SLASH_CHECK || EVIDENCE_SHOTS !== undefined
  if (DEMO_SESSIONS || SEEDED) {
    // 统一通过真 `JsonlSessionPersistence`（tools/drivers/seed-session.ts）落盘合规 v4 会话，
    // 消除手算 bucket 编码与手拼裸 zstd 帧导致的格式漂移。
    const nowMs = Date.now()
    const stressUrl = `https://stress.example.invalid/${'x'.repeat(120)}`
    const sessionSpecs: SeedSpec[] = []
    if (DEMO_SESSIONS) {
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
    await persistSeedSessions(join(isoHome, 'sessions'), sessionSpecs)

    // 15 份压测成品 + 台账对账样本（ArchiveHub / DeliverablesTab / HQ Ledger 实渲染）
    const kbDir = join(company, '.dsh-company/kb')
    const delivRoot = join(company, '.dsh-company/deliverables')
    mkdirSync(kbDir, { recursive: true })
    mkdirSync(delivRoot, { recursive: true })
    if (SEEDED) {
      // 旧版无 YAML frontmatter 中文键 company.md 兼容压测（BUG-592）+ >24 条政策红线（BUG-628）。
      // BUG-641：底牌按语言给——EN 档写英文底牌，否则 EN 实例的 HQ「底牌与规矩」满是中文种子数据，
      // EN parity 只能靠"不抓 HQ 文本"维持绿色（假绿）。zh 档保留中文键版（BUG-592 覆盖在 zh）。
      const kb = buildSeededCompanyKb(LANG === 'en' ? 'en' : 'zh')
      writeFileSync(join(kbDir, 'company.md'), kb.companyMd, 'utf8')
      writeFileSync(join(kbDir, 'policy-lines.md'), kb.policyLinesMd, 'utf8')
      const wipDir = join(delivRoot, '2026-12-05-wip-draft-only')
      mkdirSync(join(wipDir, 'drafts'), { recursive: true })
      writeFileSync(
        join(wipDir, 'meta.md'),
        'kickoff: 2026-12-05\nslug: wip-draft-only\ntype: decision\nsummary: WIP draft without final\n',
        'utf8',
      )
      writeFileSync(join(wipDir, 'drafts', '01-outline.md'), '# WIP Outline\n\nStill drafting.\n', 'utf8')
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
    const catalogEntries: Array<Record<string, unknown>> = []
    const ledgerRows: string[] = []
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
      const finalBody = item.slug === 'reconciliation-stress'
        ? [
          `# ${item.slug}`,
          '',
          item.summary,
          '',
          stressUrl,
          '',
          ...Array.from(
            { length: 70 },
            (_, idx) => `## Section ${String(idx + 1)}\n\nLong reconciliation finding row #${String(idx + 1)} `
                + 'verifying right-pane vertical scrollability (BUG-611).',
          ),
        ].join('\n')
        : `# ${item.slug}\n\n${item.summary}\n\n${stressUrl}\n`
      writeFileSync(join(itemDir, 'final.md'), finalBody, 'utf8')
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
  mkdirSync(join(isoHome, 'storages'), { recursive: true })
  writeFileSync(join(isoHome, 'storages/workspace.json'), `${JSON.stringify({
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
    writeFileSync(join(isoHome, 'cordis.patch.yml'), '- id: locale\n  config:\n    preference: en\n', 'utf8')
  }
  isolatedEnv = {
    ...process.env,
    DSH_HOME: isoHome,
    DSH_COMPANY_HOME: company,
    DSH_COMPANY_BOOTSTRAP: 'if-missing',
    DSH_COMPANY_BROWSER: 'off',
  }
  console.log(`ui-scene-smoke: 隔离场景 ${isolatedRoot}（官方模板 profile + pack link + 空公司盘；不读 dev home）`)
}

let home: string
if (isolatedEnv !== undefined && isolatedEnv['DSH_HOME'] !== undefined) {
  home = isolatedEnv['DSH_HOME']
} else {
  try {
    home = activateE2eRuntime(ROOT, 'ui-scene-smoke').home
  } catch (error: unknown) {
    console.error(errorMessage(error))
    process.exit(2)
  }
}

let webOutput = ''
let webChild: ChildProcess | undefined
const web = await startWeb({
  spawn: (cmd, argsList, opts) => {
    const proc = spawn(cmd, argsList, opts)
    webChild = proc
    return proc
  },
  root: ROOT,
  home,
  env: isolatedEnv ?? process.env,
  // 产品入口 = `dsh --profile company`；不传 profile 会 boot `web`，页面就没有公司页签。
  profile: 'company',
  port: 0,
  onOutput: (text) => { webOutput += text },
}).catch((error: unknown) => {
  const dir = diagnosisDir(ROOT, 'ui-scene-smoke')
  writeFileSync(join(dir, 'web.log'), redact(webOutput), 'utf8')
  console.error(
    `ui-scene-smoke: 起观察窗失败（${errorMessage(error)}）——先按 docs/guides/bootstrap.md 构建；web.log = ${join(dir, 'web.log')}`,
  )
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
function runProbe(jsonOut: string | undefined): Promise<{ code: number; output: string }> {
  return new Promise((resolveProbe) => {
    const child = spawn(process.execPath, [
      '--import', 'tsx/esm',
      join(ROOT, 'probes/browser-visual/cdp-probe.ts'), url, '--evidence',
      ...(jsonOut === undefined ? [] : ['--texts', '--json-out', jsonOut]),
      ...(ASK === undefined ? [] : ['--ask', ASK]),
      ...(effectiveStepsPath === undefined ? [] : ['--steps', effectiveStepsPath]),
      ...(AUDIT_LAYOUT ? ['--audit-layout'] : []),
      ...(EVIDENCE_SHOTS === undefined ? [] : ['--evidence-shots', EVIDENCE_SHOTS]),
      ...(LANG === 'zh' ? [] : ['--lang', LANG]),
    ], { cwd: ROOT, env: isolatedEnv ?? process.env, stdio: ['ignore', 'pipe', 'pipe'] })
    let output = ''
    const onData = (chunk: string | Buffer): void => {
      const text = String(chunk)
      output = `${output}${text}`.slice(-24_000)
      process.stderr.write(text)
    }
    child.stdout.on('data', onData)
    child.stderr.on('data', onData)
    child.on('exit', (exitCode) => { resolveProbe({ code: exitCode ?? 1, output }) })
    child.once('error', (error: Error) => { resolveProbe({ code: 1, output: String(error) }) })
  })
}

/**
 * SIGTERM 后等 web 子进程真正退出，再删隔离根。只发信号就立刻 rmSync 会与子进程写 home
 * 竞争（CI 2026-12-22 fresh-clone：`rmSync` 抛 ENOTEMPTY 在 ui-scene 清理处）。
 */
async function stopWeb(): Promise<void> {
  if (KEEP) return
  const child = webChild
  if (child === undefined || child.exitCode !== null || child.signalCode !== null) return
  await new Promise<void>((resolveStop) => {
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL') } catch { /* 已退出 */ }
      resolveStop()
    }, 5_000)
    child.once('exit', () => { clearTimeout(timer); resolveStop() })
    try { child.kill('SIGTERM') } catch { clearTimeout(timer); resolveStop() }
  })
}

/** 清理隔离根；子进程刚退出时文件系统可能仍短暂拒删，短重试几次。 */
async function removeIsolatedRoot(): Promise<void> {
  if (KEEP || isolatedRoot === undefined) return
  for (let attempt = 0; attempt < 20; attempt += 1) {
    try {
      rmSync(isolatedRoot, { recursive: true, force: true })
      return
    } catch (error: unknown) {
      if (attempt === 19) throw error
      await sleepMs(100)
    }
  }
}

const sleepMs = (ms: number): Promise<void> => new Promise(resolveWait => setTimeout(resolveWait, ms))
async function waitUntil(predicate: () => Promise<boolean> | boolean, timeoutMs: number, intervalMs = 150): Promise<boolean> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await predicate()) return true
    await sleepMs(intervalMs)
  }
  return await predicate()
}

/**
 * 点开种盘世界里的某张会话卡（BUG-643）。
 *
 * 为什么不是一句 `getByText(title).click()`：与 `--audit-layout` 合跑时入口会多写 2 张 demo 会话，
 * 侧栏列表变长、目标卡被虚拟化/滚出可视区 ⇒ 该文本根本不在 DOM 里，点击只能超时。
 * 这里先走侧栏的会话搜索框把目标筛出来（没有搜索框就退回直接点），再点、再清空搜索。
 * @param title - 会话标题（种盘世界给的语言化标题）。
 */
/** 展开侧栏里所有工作区分组及 overflow 折叠水位（虚拟化/水位裁剪时目标卡不可见的前置动作，BUG-643）。 */
async function expandSidebarWorkspaceGroups(page: PlaywrightPage): Promise<void> {
  await page.evaluate(() => {
    for (const row of document.querySelectorAll('[data-row-key^="workspace:"]')) {
      if (row.getAttribute('aria-expanded') === 'false' && row instanceof HTMLElement) row.click()
    }
  }).catch(() => {})
  await sleepMs(250)
  for (let round = 0; round < 6; round += 1) {
    const clicked = await page.evaluate(() => {
      let count = 0
      for (const btn of document.querySelectorAll('[data-row-key^="overflow:"][aria-expanded="false"]')) {
        if (btn instanceof HTMLElement) {
          btn.click()
          count += 1
        }
      }
      return count
    }).catch(() => 0)
    if (clicked === 0) break
    await sleepMs(150)
  }
}

/**
 * 在右栏切到指定公司 Hub 页签（`作战室` / `档案室`…），返回 hub 根节点是否出现。
 * 三种入口依次尝试：已在该 hub → 点 dockkit 页签 → 点 dockkit 「+」后点指南入口。
 * @param page - 已登录的 seeded 页。
 * @param hub - `data-company-hub` 值（`ops` / `archive`）。
 * @param labelPattern - 页签与指南入口的人类可读名（中英都要匹配）。
 * @returns hub 根节点是否在 4s 内出现。
 */
async function openRightHubTab(page: PlaywrightPage, hub: string, labelPattern: RegExp): Promise<boolean> {
  await page.evaluate((payload: { hub: string; source: string }) => {
    const rightRoot = document.querySelector('[data-sidebar-right-session]:not([hidden])') ?? document
    if (rightRoot.querySelector(`[data-company-hub="${payload.hub}"]`) !== null) return
    const label = new RegExp(payload.source, 'i')
    const dockTab = [...rightRoot.querySelectorAll('[data-dockkit-tab]')].find(el => label.test(el.textContent))
    if (dockTab instanceof HTMLElement) {
      dockTab.click()
      return
    }
    const addTabBtn = rightRoot.querySelector('[data-dockkit-add-tab]')
    if (addTabBtn instanceof HTMLElement) addTabBtn.click()
  }, { hub, source: labelPattern.source })
  await waitUntil(async () => {
    return await page.evaluate((payload: { hub: string; source: string }) => {
      const rightRoot = document.querySelector('[data-sidebar-right-session]:not([hidden])') ?? document
      if (rightRoot.querySelector(`[data-company-hub="${payload.hub}"]`) !== null) return true
      const label = new RegExp(payload.source, 'i')
      const guideBtn = [...rightRoot.querySelectorAll('button[class*="wk-guide-entry"]')].find(el => label.test(el.textContent))
      if (guideBtn instanceof HTMLElement) {
        guideBtn.click()
        return true
      }
      return false
    }, { hub, source: labelPattern.source })
  }, 4_000, 100)
  return await waitUntil(async () => (await page.locator(`[data-company-hub="${hub}"]`).count()) > 0, 5_000, 100)
}

async function clickSeededSession(page: PlaywrightPage, title: string): Promise<void> {
  await dismissOnboardingOverlays(page)
  const search = page.locator(
    'input[placeholder*="搜索会话"], input[placeholder*="Search session"], input[aria-label*="搜索会话"], input[aria-label*="Search sessions"]',
  ).first()
  const usedSearch = await search.count() > 0
  if (usedSearch) {
    await search.fill('').catch(() => {})
    await search.fill(title).catch(() => {})
    await sleepMs(300)
  }
  const resolveTarget = async () => {
    const item = page.locator('[role="treeitem"]').filter({ hasText: title }).first()
    return (await item.count()) > 0 ? item : page.getByText(title, { exact: false }).first()
  }
  const firstTarget = await resolveTarget()
  await firstTarget.waitFor({ state: 'visible', timeout: 8_000 }).catch(() => {})
  await dismissOnboardingOverlays(page)
  try {
    await firstTarget.click({ timeout: 8_000 })
  } catch {
    await dismissOnboardingOverlays(page)
    await sleepMs(250)
    const retryTarget = await resolveTarget()
    await retryTarget.waitFor({ state: 'visible', timeout: 8_000 }).catch(() => {})
    await retryTarget.click({ timeout: 8_000 })
  }
  if (usedSearch) await search.fill('').catch(() => {})
}

async function waitForErrorRing(currentPage: PlaywrightPage, marker: string): Promise<boolean> {
  return waitUntil(async () => {
    const ring = await currentPage.evaluate(() => {
      const hostWin = globalThis as typeof globalThis & {
        __DSH_COMPANY_ERRORS__?: { list?: () => Array<{ message?: unknown }> }
      }
      return hostWin.__DSH_COMPANY_ERRORS__?.list?.() ?? []
    })
    return ring.some((entry: { message?: unknown }) => String(entry.message).includes(marker))
  }, 3_000, 100)
}

async function cleanupProbeBrowser(
  browser: PlaywrightBrowser,
  page: PlaywrightPage | undefined,
  failures: readonly string[],
  diagName: string,
): Promise<void> {
  if (failures.length > 0 && page !== undefined) {
    const errDir = diagnosisDir(ROOT, diagName)
    await page.screenshot({ path: join(errDir, 'page.png'), fullPage: false }).catch(() => {})
    writeFileSync(join(errDir, 'body.txt'), await page.locator('body').innerText().catch(() => ''), 'utf8')
  }
  await browser.close().catch(() => {})
}

/**
 * 合并自 client-error-chain.entry.ts：在已启动的隔离 web 实例上实测
 * console.error → window.__DSH_COMPANY_ERRORS__ → /company-diagnostics client-error → company-client-errors.log。
 */
async function runClientErrorChainSubcheck(targetUrl: string, dshHome: string): Promise<string[]> {
  const failures: string[] = []
  const browser = await launchChromium(await loadChromium(ROOT))
  let page: Awaited<ReturnType<typeof browser.newPage>> | undefined
  try {
    page = await browser.newPage()
    const currentPage = page
    await currentPage.goto(targetUrl, { waitUntil: 'load', timeout: 60_000 })
    const composer = currentPage.locator('[data-composer-input][contenteditable="true"]').first()
    const continueBtn = currentPage.getByRole('button', { name: /^Continue$|^继续$/ }).first()
    await waitUntil(async () => (await composer.count()) > 0 || (await continueBtn.count()) > 0, 15_000, 150)
    for (let i = 0; i < 4; i++) {
      if (await continueBtn.count() === 0) break
      await continueBtn.click({ timeout: 2_000 }).catch(() => {})
      await sleepMs(150)
    }
    await waitUntil(async () => (await composer.count()) > 0, 10_000, 150)
    if (await composer.count() === 0) {
      const closeDialog = currentPage.locator('[role="dialog"] button[aria-label="Close"], [role="dialog"] button[aria-label="关闭"]').first()
      if (await closeDialog.count() > 0 && await closeDialog.isVisible().catch(() => false)) {
        await closeDialog.click({ timeout: 2_000 }).catch(() => {})
        await sleepMs(150)
      }
      const hqBack = currentPage.locator('[data-hq-back]').first()
      if (await hqBack.count() > 0 && await hqBack.isVisible().catch(() => false)) {
        await hqBack.click({ timeout: 2_000 }).catch(() => {})
        await waitUntil(async () => (await composer.count()) > 0, 10_000, 150)
      }
    }
    if (await composer.count() === 0) {
      failures.push('client-error-chain: 隔离页面没有 composer')
      return failures
    }

    const logPath = join(dshHome, 'logs/company-client-errors.log')
    const earlyMarker = `client-error-early-${String(Date.now())}`
    await currentPage.evaluate((m: string) => { console.error(m) }, earlyMarker)
    const earlyRingOk = await waitForErrorRing(currentPage, earlyMarker)
    if (!earlyRingOk) failures.push(`加载即报错未入 __DSH_COMPANY_ERRORS__ (${earlyMarker})`)

    if (!(await currentPage.title()).includes('】')) {
      await composer.focus()
      await currentPage.keyboard.type('hi', { delay: 10 })
      await currentPage.keyboard.press('Enter')
      const ready = await waitUntil(async () => (await currentPage.title()).includes('】'), 10_000, 150)
      if (!ready) failures.push(`会话未打开（当前 title=${await currentPage.title()}）`)
    }

    const earlyLogged = await waitUntil(
      () => existsSync(logPath) && readFileSync(logPath, 'utf8').includes(earlyMarker),
      10_000,
      150,
    )
    if (!earlyLogged) failures.push(`加载即报错未落盘 (${earlyMarker})`)

    const marker = `client-error-chain-${String(Date.now())}`
    await currentPage.evaluate((m: string) => { console.error(m) }, marker)
    const ringOk = await waitForErrorRing(currentPage, marker)
    if (!ringOk) failures.push(`会话内报错未入 __DSH_COMPANY_ERRORS__ (${marker})`)

    const logged = await waitUntil(
      () => existsSync(logPath) && readFileSync(logPath, 'utf8').includes(marker),
      10_000,
      150,
    )
    if (!logged) failures.push(`会话内报错未落盘 (${marker})`)
    if (failures.length === 0) {
      console.log('  PASS client-error-chain（早于首消息 + 会话内 console.error → 错误环 → company-client-errors.log）')
    }
  } catch (error: unknown) {
    failures.push(`client-error-chain 异常: ${errorMessage(error).slice(0, 240)}`)
  } finally {
    await cleanupProbeBrowser(browser, page, failures, 'ui-scene-error-chain')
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
 * 6. HQ 正常读取旧版无 frontmatter 中文键 `company.md` 并亮 Day 0 样例横幅（`BUG-592`）；
 * 7. 作战室「推门直聊 ↗」点开**必须有内容**（`BUG-668`：kind 被 extension 整体接管后 body 座位落空 ⇒ 空白页签）。
 */
async function runSeededPlaywrightSubcheck(
  targetUrl: string,
  world: SeededWorld,
  baseUrl: string,
  tokenStr: string,
): Promise<string[]> {
  const failures: string[] = []
  /** 跳过项（世界没有对应素材）：只打印原因，不判绿也不判红。 */
  const seededSkips: string[] = []
  // 先走真实 Host `session/projections` RPC 预热并落盘冷投影缓存（不激活 Agent），
  // 模拟真实用户昨日跑完关闭浏览器、今日冷启/reload 后由 `session/list` 直供 `byId[id].projectionValues` 的场景。
  const cookie = await companyCookie({ fetch, base: baseUrl, token: tokenStr, onEmptyCookie: 'throw' })
  const rpc = companyRpc({ fetch, base: baseUrl, cookie, prefix: 'seed-', dumpBodyOnError: true })
  const titleById = new Map<string, string>([
    [world.ids.interruptedCeoId, world.titles.interruptedCeo],
    [world.ids.forkId, world.titles.ordinaryFork],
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
  let page: Awaited<ReturnType<typeof browser.newPage>> | undefined
  let detachTripwires: (() => void) | undefined
  let rpcBudget: ReturnType<typeof attachRpcBudgetTracker> | undefined
  try {
    const seededPage = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page = seededPage
    await pinBrowserClock(seededPage, Date.now())
    const tripwireHandle = attachPageTripwires(seededPage)
    const { tripwires } = tripwireHandle
    detachTripwires = tripwireHandle.detach
    rpcBudget = attachRpcBudgetTracker(seededPage)

    const muxSockets: Array<{ client: WsEndpoint; server: WsEndpoint }> = []
    let readyFrames = 0
    await seededPage.routeWebSocket('**/api/remote.mux', (client: WsClientRoute) => {
      const server = client.connectToServer()
      muxSockets.push({ client, server })
      client.onMessage((msg: string | Buffer) => { server.send(msg) })
      server.onMessage((msg: string | Buffer) => {
        if (typeof msg === 'string') {
          try {
            const frame = JSON.parse(msg) as { type?: unknown; value?: { type?: unknown } }
            if (frame.type === 'item' && frame.value?.type === 'ready') readyFrames += 1
          } catch { /* ignore binary/partial */ }
        }
        client.send(msg)
      })
    })
    let navigations = 0
    let resetRpcBudgetOnReload = false
    seededPage.on('framenavigated', (frame: unknown) => {
      if (frame === seededPage.mainFrame()) {
        navigations += 1
        if (resetRpcBudgetOnReload) {
          resetRpcBudgetOnReload = false
          rpcBudget?.reset()
        }
      }
    })

    await seededPage.goto(targetUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 })
    const continueBtn = seededPage.getByRole('button', { name: /^Continue$|^继续$/ }).first()
    const workspaceRow = seededPage.locator('[data-row-key^="workspace:"]').first()
    const vpRow = seededPage.getByText(world.titles.vpEng, { exact: false }).first()
    await waitUntil(
      async () => (await workspaceRow.count()) > 0 || (await vpRow.count()) > 0 || (await continueBtn.count()) > 0,
      20_000,
      150,
    )
    await dismissOnboardingOverlays(seededPage)
    await waitUntil(async () => (await workspaceRow.count()) > 0 || (await vpRow.count()) > 0, 15_000, 150)

    // 0. 零上游首页蓝鲸画布泄漏（BUG-610 P0）+ 冷启 RPC 预算守卫（BUG-627）
    const whaleCount = await seededPage.locator('canvas[data-home-whale]').count()
    if (whaleCount > 0) failures.push(`seeded-home-whale(BUG-610): 发现 ${String(whaleCount)} 个 canvas[data-home-whale]`)

    // 真 `page.reload()` 冷读复验 + 关掉无凭据隔离盘弹出的 Get-started 遮罩 + Playwright `ariaSnapshot()` 稳态收敛
    resetRpcBudgetOnReload = true
    rpcBudget.reset()
    try {
      await seededPage.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 })
    } finally {
      resetRpcBudgetOnReload = false
    }
    await waitUntil(async () => (await workspaceRow.count()) > 0 || (await vpRow.count()) > 0, 15_000, 150)
    await dismissOnboardingOverlays(seededPage)
    let prevAria = ''
    const ariaStable = await waitUntil(async () => {
      await dismissOnboardingOverlays(seededPage)
      const snap = await seededPage.locator('body').ariaSnapshot()
      const ok = snap.length > 80 && snap === prevAria
      prevAria = snap
      return ok
    }, 8_000, 250)
    if (!ariaStable) failures.push('seeded-aria: reload 后页面 ariaSnapshot 未能在 8s 内收敛稳定')
    await dismissOnboardingOverlays(seededPage)
    const coldBudget = rpcBudget.evaluate({ maxTotal: 90, maxPerEndpoint: { default: 15, 'session/page': 32 } })
    if (!coldBudget.ok) {
      failures.push(
        `seeded-rpc-budget: reload 冷读 /api/* 请求超限（total=${String(coldBudget.total)}, `
        + `violations=${coldBudget.violations.join('; ')}, seq=${coldBudget.sequence.slice(0, 20).join(',')}）`,
      )
    }

    // 1. 冷启未点击会话前：先展开折叠工作区/overflow 水位（不打开任何会话），VP-Eng 单聊行在侧栏必须带角色徽标 [data-wk-role="vp-eng"]（BUG-581）
    await expandSidebarWorkspaceGroups(seededPage)
    const coldBadgeReady = await waitUntil(async () => {
      return await seededPage.evaluate((title: string) => {
        const rows = Array.from(document.querySelectorAll('[role="treeitem"], button, li'))
        const hit = rows.find(el => el.textContent.includes(title))
        return hit !== undefined && hit.querySelector('[data-wk-role="vp-eng"]') !== null
      }, world.titles.vpEng)
    }, 10_000, 150)
    if (!coldBadgeReady) {
      const dbg = await seededPage.evaluate((title: string) => {
        const rows = Array.from(document.querySelectorAll('[role="treeitem"], button, li'))
        const hit = rows.find(el => el.textContent.includes(title))
        return {
          titleHits: rows.filter(el => el.textContent.includes(title)).length,
          hit: hit === undefined ? null : hit.outerHTML.slice(0, 800),
          badges: document.querySelectorAll('[data-wk-role]').length,
          sample: rows.map(el => el.textContent.trim().slice(0, 70)).filter(t => t !== '').slice(0, 30),
        }
      }, world.titles.vpEng)
      console.log('DEBUG seeded-cold-badge', JSON.stringify(dbg).slice(0, 3000))
      failures.push(`seeded-cold-badge(BUG-581): 未打开冷会话「${world.titles.vpEng}」侧栏缺失 [data-wk-role="vp-eng"]`)
    }

    // 2. 点击已中断 CEO 历史会话：显式分别验证右栏收起态（HuddleRibbon 停表防暴走 BUG-583）与右栏展开态（1440px 顶栏角色标可见 BUG-588）
    const isRightSidebarOpen = (): Promise<boolean> => seededPage.evaluate(() =>
      document.querySelector('[data-sidebar-right-session]:not([hidden]) [data-sidebar-right-open]') !== null
      || (document.querySelector('[data-sidebar-right-session]') === null && document.querySelector('[data-sidebar-right-open]') !== null))
    const collapseRightBtn = seededPage.locator('button[aria-label="收起右侧边栏"], button[aria-label="Collapse right sidebar"]').first()
    const expandRightBtn = seededPage.locator('button[aria-label="打开右侧边栏"], button[aria-label="Open right sidebar"]').first()

    await dismissOnboardingOverlays(seededPage)
    // BUG-643：与 `--audit-layout` 合跑时入口会多写 demo 会话，工作区分组可能是收起态 ⇒ 目标卡片没渲染，
    // 直接点会 5s 超时。先展开侧栏与所有工作区分组（与探针 Phase B 前置卫生同形）。
    await expandSidebarWorkspaceGroups(seededPage)
    await clickSeededSession(seededPage, world.titles.interruptedCeo)
    const paneReady = await waitUntil(async () => {
      return await seededPage.locator('[data-conversation-content]').count() > 0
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
        const collapsedCheck = await seededPage.evaluate(() => {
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
          failures.push(
            `seeded-timer(BUG-583): 右栏收起态下已中断历史会话仍出现活跃/暴走计时器（${collapsedCheck.ribbonText.slice(0, 80)}）`,
          )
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
        const expandedCheck = await seededPage.evaluate(() => {
          const headerBadge = document.querySelector('[class*="wk-preset-header-label"]')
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
        const outOfBounds = expandedCheck.headerBadgeWidth <= 0
          || expandedCheck.headerBadgeLeft < -1
          || expandedCheck.headerBadgeRight > expandedCheck.viewportWidth + 1
        if (outOfBounds) {
          failures.push(`seeded-header-badge(BUG-588): 1440px 开右栏时顶栏角色标被压扁或越界（${JSON.stringify(expandedCheck)}）`)
        }
        if (expandedCheck.rightHasRunawayTimer) {
          failures.push('seeded-timer(BUG-583): 右栏展开态下已中断历史会话仍出现暴走计时器')
        }
      }

      // 2c. 窄容器（390px）与矮视口（1024x500）语义几何 + container-clip 守卫（BUG-615）
      if (await isRightSidebarOpen() && await collapseRightBtn.count() > 0) {
        await collapseRightBtn.click({ timeout: 3_000 }).catch(() => {})
        await waitUntil(async () => !(await isRightSidebarOpen()), 3_000, 100)
      }
      await seededPage.setViewportSize({ width: 1024, height: 500 })
      await sleepMs(200)
      const shortClip = await scanContainerClipping(seededPage)
      if (shortClip.clipped.length > 0) {
        failures.push(`seeded-short-clip(BUG-615): 1024x500 矮视口存在交互控件裁剪（${JSON.stringify(shortClip.clipped).slice(0, 200)}）`)
      }

      await seededPage.setViewportSize({ width: 390, height: 844 })
      await sleepMs(300)
      const narrowOverflow = await scanHorizontalOverflow(seededPage)
      const narrowClip = await scanContainerClipping(seededPage)
      const narrowGeom = await seededPage.evaluate(() => {
        const headerBadge = document.querySelector('[class*="wk-preset-header-label"]')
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
      if (narrowClip.clipped.length > 0) {
        failures.push(`seeded-narrow-clip(BUG-615): 390px 窄屏存在交互控件裁剪（${JSON.stringify(narrowClip.clipped).slice(0, 200)}）`)
      }
      if (narrowGeom.badgePresent && (narrowGeom.badgeLeft < -1 || narrowGeom.badgeHeight > 64)) {
        failures.push(`seeded-narrow-geometry: 390px 窄屏顶栏角色标左裁或竖排塌陷（${JSON.stringify(narrowGeom)}）`)
      }
      await seededPage.setViewportSize({ width: 1440, height: 900 })
      await sleepMs(200)

      // 2d. 点击已交付后追问遇阻 CEO 会话：验证 Turn 1 紧贴收口卡（BUG-599）、Turn 2 DelegationCard（BUG-616）、
      //     右栏收起态 HuddleRibbon（BUG-598）、指针态 hover 防粘连（BUG-614）、标题守卫（BUG-612）、
      //     右栏卷宗纵向滚动（BUG-611 + 内联 withPageStyle 负控）与亮/暗双主题泛化对比度（BUG-609）
      await dismissOnboardingOverlays(seededPage)
      // BUG-643：与 `--audit-layout` 合跑时入口会多写 demo 会话，工作区分组可能是收起态 ⇒ 目标卡片没渲染，
      // 直接点会 5s 超时。先展开侧栏与所有工作区分组（与探针 Phase B 前置卫生同形），再点。
      await seededPage.evaluate(() => {
        for (const row of document.querySelectorAll('[data-row-key^="workspace:"]')) {
          if (row.getAttribute('aria-expanded') === 'false' && row instanceof HTMLElement) row.click()
        }
      }).catch(() => {})
      await sleepMs(350)
      await clickSeededSession(seededPage, world.titles.deliveredBlocked)
      await seededPage.mouse.move(0, 0)
      await sleepMs(350)
      // Pointer-hover sticky guard (BUG-614): after clicking row and moving pointer away, rowActions must not stay visibly stuck
      const hoverLeak = await seededPage.evaluate((title: string) => {
        const row = [...document.querySelectorAll('[role="treeitem"]')].find(el => el.textContent.includes(title))
        if (!row) return null
        const actions = row.querySelector('[class*="rowActions"]')
        if (!actions) return null
        const acs = getComputedStyle(actions)
        const ar = actions.getBoundingClientRect()
        return acs.display !== 'none' && ar.width > 0 && Number(acs.opacity) > 0.5 && acs.pointerEvents !== 'none'
          ? { display: acs.display, width: Math.round(ar.width), opacity: acs.opacity, pointerEvents: acs.pointerEvents }
          : null
      }, world.titles.deliveredBlocked)
      if (hoverLeak !== null) {
        failures.push(`seeded-hover-sticky(BUG-614): 指针点击后移开，侧栏行 .rowActions 仍粘连可见（${JSON.stringify(hoverLeak)}）`)
      }

      if (await isRightSidebarOpen() && await collapseRightBtn.count() > 0) {
        await collapseRightBtn.click({ timeout: 3_000 }).catch(() => {})
        await waitUntil(async () => !(await isRightSidebarOpen()), 3_000, 100)
      }
      const deliveredReady = await waitUntil(async () => {
        return await seededPage.evaluate(() =>
          document.querySelector('[data-company-turn-tail][data-turn-tail-compact="true"]') !== null
          && document.querySelector('[data-company-huddle-ribbon]') !== null)
      }, 8_000, 150)
      if (!deliveredReady) {
        const diag = await seededPage.evaluate(() => ({
          turnTailCompact: document.querySelectorAll('[data-company-turn-tail][data-turn-tail-compact="true"]').length,
          turnTailAll: document.querySelectorAll('[data-company-turn-tail]').length,
          huddle: document.querySelector('[data-company-huddle-ribbon]')?.textContent ?? null,
          rightOpen: document.querySelector('[data-sidebar-right-session]:not([hidden]) [data-sidebar-right-open]') !== null,
          roleAttr: document.querySelector('[data-conversation-content]')?.getAttribute('data-company-role') ?? null,
        }))
        failures.push(`seeded-delivered-blocked(BUG-598/599): 已交付后遇阻现场缺少紧贴 TurnTail 或 HuddleRibbon（${JSON.stringify(diag)}）`)
      } else {
        const ribbonText = await seededPage.locator('[data-company-huddle-ribbon]').first().innerText().catch(() => '')
        if (/\d{3,}:\d{2}/.test(ribbonText)) {
          failures.push(`seeded-delivered-blocked(BUG-598): HuddleRibbon 出现暴走计时器（${ribbonText}）`)
        }
      }

      // BUG-616: Turn 2 DelegationCard must NOT render as green ok or leak raw 'started subagent'
      const delegationDom = await seededPage.evaluate(() => {
        const cards = [...document.querySelectorAll('[data-delegation-capsule]')].map(el => ({
          tool: el.getAttribute('data-tool') ?? '',
          state: el.getAttribute('data-state') ?? '',
          text: el.textContent,
        }))
        const bodyText = document.body.innerText || ''
        return { cards, leaksStartedSubagent: bodyText.includes('started subagent') }
      })
      if (delegationDom.leaksStartedSubagent) {
        failures.push('seeded-delegation(BUG-616): 对话流泄漏裸文 started subagent')
      }
      if (delegationDom.cards.filter((c: { tool: string }) => c.tool === 'vp_eng').length >= 2 && delegationDom.cards.at(-1)?.state === 'ok') {
        failures.push(`seeded-delegation(BUG-616): 遇阻续轮 DelegationCard 误标为 ok（${JSON.stringify(delegationDom.cards)}）`)
      }

      // BUG-612: title must reflect CEO role prefix
      const titleAfterClick = await seededPage.title()
      if (!(titleAfterClick.includes('【CEO】') || titleAfterClick.includes('CEO'))) {
        failures.push(`seeded-title(BUG-612): CEO 会话激活后窗口标题缺失角色前缀（title=${titleAfterClick}）`)
      }

      // BUG-611: Open right sidebar Archive tab -> click `reconciliation-stress` dossier (`openMotion` -> `.wk-resource-pane`)
      // with seeded >70-line final.md and prove real vertical scrollTop motion + inline overflow:hidden negative control
      if (!(await isRightSidebarOpen()) && await expandRightBtn.count() > 0) {
        await expandRightBtn.click({ timeout: 3_000 })
        await waitUntil(async () => await isRightSidebarOpen(), 5_000, 100)
      }
      await openRightHubTab(seededPage, 'archive', /档案室|Archives?/)
      const stressSlugBtn = seededPage
        .locator('[data-company-hub="archive"] button[class*="wk-deliverable-slug"]')
        .filter({ hasText: 'reconciliation-stress' })
        .first()
      if ((await stressSlugBtn.count()) > 0) {
        await stressSlugBtn.click({ timeout: 3_000 })
      }
      await waitUntil(async () => {
        const pane = seededPage.locator('[class*="wk-resource-pane"][data-motion-slug="reconciliation-stress"]').first()
        if ((await pane.count()) === 0) return false
        const text = await pane.innerText().catch(() => '')
        return text.includes('Section 70')
      }, 8_000, 100)
      const scrollAudit = await scanVerticalScrollTraps(seededPage)
      if (scrollAudit.traps.length > 0) {
        failures.push(`seeded-scroll-trap(BUG-611/613): 右栏/容器存在不可滚或顶裁陷阱（${JSON.stringify(scrollAudit.traps)}）`)
      }
      if (scrollAudit.scrollableVerifiedCount < 1) {
        failures.push(`seeded-scroll-unverified(BUG-611): 右栏未能打开可溢出内容验证真实 scrollTop 滚动（${JSON.stringify(scrollAudit)}）`)
      } else {
        const negScroll = await withPageStyle(
          seededPage,
          '[class*="wk-resource-pane"], [class*="wk-hub-body"], [class*="wk-guide-hub"] '
          + '{ overflow: hidden !important; max-height: 160px !important; }',
          () => scanVerticalScrollTraps(seededPage),
        )
        if (negScroll.traps.length === 0) {
          failures.push('seeded-scroll-neg-control(BUG-611): 注入 overflow:hidden 后 scroll-trap 探测未报红（假绿检测）')
        }
      }

      const contrastAudit = await scanVisibleCompanyContrast(seededPage, { themeName: 'light' })
      if (contrastAudit.checkedCount === 0 || contrastAudit.issues.length > 0) {
        failures.push(
          `seeded-contrast(BUG-609): 泛化可见对比度扫查异常（checked=${String(contrastAudit.checkedCount)}, `
          + `issues=${JSON.stringify(contrastAudit.issues).slice(0, 240)}）`,
        )
      }

      // Dark-theme contrast check (BUG-609) using exact cdp-probe theme switch
      await seededPage.evaluate(async () => {
        document.body.toggleAttribute('data-ds-dark-theme', true)
        document.documentElement.style.colorScheme = 'dark'
        document.documentElement.setAttribute('data-dsh-theme-source', 'dark')
        void document.body.offsetHeight
        await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() =>{  r() })))
      })
      await sleepMs(160)
      const darkContrast = await scanVisibleCompanyContrast(seededPage, { themeName: 'dark' })
      if (darkContrast.checkedCount === 0 || darkContrast.issues.length > 0) {
        failures.push(
          `seeded-dark-contrast(BUG-609): 暗色主题泛化可见对比度扫查异常（checked=${String(darkContrast.checkedCount)}, `
          + `issues=${JSON.stringify(darkContrast.issues).slice(0, 240)}）`,
        )
      }
      await seededPage.evaluate(async () => {
        document.body.toggleAttribute('data-ds-dark-theme', false)
        document.documentElement.style.colorScheme = 'light'
        document.documentElement.setAttribute('data-dsh-theme-source', 'light')
        void document.body.offsetHeight
        await new Promise<void>(r => requestAnimationFrame(() => requestAnimationFrame(() =>{  r() })))
      })
      await sleepMs(120)
    }

    // 2c. 推门直聊活体验收（BUG-668）：作战室 continuable 席位点开必须**有内容**。
    // 断言口径 = 用户可见结果（新页签内出现 composer 可打字 + 不是「无法查看」占位），不绑定 vendor 内部结构
    // （`[data-sidebar-chat]` 只作可选佐证）；席位不存在时**跳过并写明原因**，不判绿（防假绿）。
    if (!(await isRightSidebarOpen()) && await expandRightBtn.count() > 0) {
      await expandRightBtn.click({ timeout: 3_000 })
      await waitUntil(async () => await isRightSidebarOpen(), 5_000, 100)
    }
    const opsReady = await openRightHubTab(seededPage, 'ops', /作战室|War Room/)
    if (!opsReady) {
      seededSkips.push('seeded-knock(BUG-668): 右栏未能打开作战室，跳过推门直聊（不判绿）')
    } else {
      const seatOpened = await seededPage.evaluate(() => {
        const btn = document.querySelector('[data-company-hub="ops"] [data-ops-seat-open]')
        if (btn instanceof HTMLElement) {
          btn.click()
          return true
        }
        return false
      })
      if (!seatOpened) {
        seededSkips.push('seeded-knock(BUG-668): 本世界无 continuable 席位，跳过推门直聊（不判绿）')
      } else {
        const chatOpened = await waitUntil(async () => {
          return await seededPage.evaluate(() => {
            const rightRoot = document.querySelector('[data-sidebar-right-session]:not([hidden])') ?? document
            const composer = rightRoot.querySelector('[data-conversation-region="composer"]')
            const text = rightRoot.textContent ?? ''
            const placeholder = /无法查看|Nothing can view|cannot view this/i.test(text)
            return composer !== null && !placeholder
          })
        }, 8_000, 120)
        if (!chatOpened) {
          failures.push('seeded-knock(BUG-668): 推门直聊点开后右栏无 composer 或落「无法查看」占位（页签空白 = body 未挂载）')
        }
      }
    }

    // 3. 点击非公司 standard 会话：零 [data-company-role] 泄漏（BUG-587）、不劫持指南（BUG-593）、快捷键隔离（BUG-618）、
    //    且 TeamToolCard wait_agent 超时不标 completed / lead 不误映射为 CEO（BUG-617）
    await dismissOnboardingOverlays(seededPage)
    const standardRow = seededPage.getByText(world.titles.standard, { exact: false }).first()
    await standardRow.click({ timeout: 5_000 })
    await sleepMs(400)
    await seededPage.keyboard.press('Alt+Shift+1').catch(() => {})
    await sleepMs(200)
    const stdLeak = await seededPage.evaluate(() => {
      const panes = Array.from(document.querySelectorAll('[data-conversation-content]'))
      const activeMarked = panes.some(p => p.getAttribute('data-company-role') !== null)
      const guideHijacked = document.querySelector('[data-company-guide]') !== null
      const mainText = document.querySelector('[data-conversation-content]')?.textContent ?? ''
      const mappedLeadToCeo = mainText.includes('→ CEO')
      const markedTimeoutCompleted = mainText.includes('waitTimedOut')
        || (mainText.includes('等待') && mainText.includes('已完成') && !mainText.includes('超时'))
      return { activeMarked, guideHijacked, mappedLeadToCeo, markedTimeoutCompleted }
    })
    if (stdLeak.activeMarked) failures.push('seeded-standard-css(BUG-587/618): 非公司 standard 会话面板仍残留 data-company-role')
    if (stdLeak.guideHijacked) failures.push('seeded-standard-guide(BUG-593/618): 非公司 standard 会话被劫持渲染了 [data-company-guide]')
    if (stdLeak.mappedLeadToCeo) failures.push('seeded-standard-teamcard(BUG-617): standard 会话把 lead 误翻译为 CEO')
    if (stdLeak.markedTimeoutCompleted) failures.push('seeded-standard-wait-timeout(BUG-617): standard 会话把 wait_agent 超时误标为已完成')

    // 4. 打开 HQ 核对旧版无 frontmatter 中文键 company.md 解析、Day 0 出厂示例横幅（BUG-592）、英文品牌本地化（BUG-608）与政策条数不截断（BUG-628）
    if (LANG === 'en') {
      const brandText = await seededPage.locator('[class*="wk-sidebar-brand-name"]').first().innerText().catch(() => '')
      if (!brandText.includes('DSH Dream Team') || brandText.includes('DSH 梦之队')) {
        failures.push(`seeded-en-brand(BUG-608): 英文界面侧栏品牌词标未本地化或泄漏中文（${brandText}）`)
      }
    }
    const hqBtn = seededPage.getByRole('button', { name: /梦之队总部|Dream Team HQ/i }).first()
    if (await hqBtn.count() > 0) {
      await hqBtn.click({ timeout: 5_000 })
      const day0BannerOk = await waitUntil(async () => {
        const text = await seededPage.locator('body').innerText()
        return text.includes('出厂示例') || text.includes('Factory sample')
      }, 10_000, 150)
      if (!day0BannerOk) failures.push('seeded-day0-banner(BUG-592): HQ 未亮起 Day 0 出厂示例横幅')
      const charterTab = seededPage.getByRole('button', { name: /^(底牌与红线|Charter & Redlines)$/i }).first()
      await waitUntil(async () => (await charterTab.count()) > 0, 8_000, 150)
      if (await charterTab.count() > 0) {
        await charterTab.click({ timeout: 5_000 })
      }
      // BUG-641：底牌种子数据按语言给（EN 档写英文 company.md / policy-lines.md），断言随语言走。
      const sampleCompany = LANG === 'en' ? 'Dream Team (sample)' : '梦之队（样例）'
      const lastRedline = LANG === 'en' ? 'Red line 24' : '红线 24'
      const charterOk = await waitUntil(async () => {
        const text = await seededPage.locator('body').innerText()
        const hasSampleTag = LANG === 'en' ? text.includes('Sample') : text.includes('出厂示例')
        const hasTruncBanner = await seededPage.locator('[data-hq-policy-truncated]').count() > 0
        return text.includes(sampleCompany)
          && text.includes(lastRedline)
          && hasTruncBanner
          && hasSampleTag
          && !text.includes('暂未读到公司底牌文件')
      }, 10_000, 150)
      if (!charterOk) failures.push('seeded-legacy-charter(BUG-592/628): HQ 未能从旧版 company.md 读出底牌或漏读 >24 条政策红线')
      // BUG-641：EN 清洁度需要 HQ 文本（此前默认档不抓 HQ，EN 实例的「底牌与规矩」满屏中文也能全绿）。
      if (LANG === 'en') {
        // 2026-12-09：HQ 页签名随「要务 / 决策与成品」改名（见 CHANGELOG-of-UI: hq-tab-vocabulary Note），
        // 且找不到页签不再静默 continue——否则改名后 EN 清洁度会悄悄少抓两个 HQ 视图而全绿（BUG-641 回退）。
        for (const space of ['Dream Team HQ', 'Archive', 'Company Roles', 'Charter & Redlines']) {
          const inSpace = seededPage.getByRole('button', { name: new RegExp('^' + space.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') }).first()
          if (await inSpace.count() === 0) {
            failures.push(`seeded-en-hq-entries(BUG-641): 找不到英文入口「${space}」`)
            continue
          }
          await inSpace.click({ timeout: 5_000 }).catch(() => {})
          await waitUntil(async () => {
            const heading = await seededPage.locator('[data-company-hq] h1').first().innerText().catch(() => '')
            return heading.trim() === space
          }, 5_000, 100)
          const text = await seededPage.locator('[data-company-hq]').first().innerText().catch(() => '')
          seededEnHqTexts[space] = text
        }
      }
    } else {
      failures.push('seeded-hq-entry: 侧栏找不到 HQ 入口按钮')
    }

    // 5. 返回 CEO 会话验证标题恢复（BUG-612）+ 受控 WebSocket `/api/remote.mux` 断连（1012）零导航自动重连自愈
    // BUG-642：与 `--audit-layout` 合跑时（审计先把页面留在 HQ/右栏态），侧栏行可能不可点——
    // 先退出面板、展开工作区分组再点，避免把"组合档的页面状态"误判成产品缺陷。
    await seededPage.keyboard.press('Escape').catch(() => {})
    // 侧栏可能整体收起（窄屏块/审计后），先点「展开侧边栏」再等行出现。
    if (await seededPage.locator('[data-row-key^="workspace:"]').count() === 0) {
      const expand = seededPage.getByRole('button', { name: /展开侧边栏|Open sidebar|侧边栏/i }).first()
      if (await expand.count() > 0) await expand.click({ timeout: 3_000 }).catch(() => {})
    }
    await waitUntil(async () => (await seededPage.locator('[data-row-key^="workspace:"]').count()) > 0, 8_000, 150)
    await seededPage.evaluate(() => {
      for (const row of document.querySelectorAll('[data-row-key^="workspace:"]')) {
        if (row.getAttribute('aria-expanded') === 'false' && row instanceof HTMLElement) row.click()
      }
    }).catch(() => {})
    await sleepMs(400)
    // 首选种盘里那张已交付后遇阻的会话卡；拿不到（例如审计档留下的列表状态）就退回任一会话行——
    // 本步只断言"返回会话后标题恢复角色前缀"，不依赖具体是哪张卡。
    await clickSeededSession(seededPage, world.titles.deliveredBlocked).catch(() => {})
    if (await seededPage.getByText(world.titles.deliveredBlocked, { exact: false }).count() === 0) {
      await seededPage.locator('[data-row-key^="session"]').first().click({ timeout: 8_000 }).catch(() => {})
    }
    const titleRestored = await waitUntil(async () => {
      const t = await seededPage.title()
      return t.includes('CEO')
    }, 5_000, 100)
    if (!titleRestored) {
      failures.push(`seeded-title-return(BUG-612): 从 HQ 返回 CEO 会话后标题未恢复角色前缀（title=${await seededPage.title()}）`)
    }

    const activeSock = muxSockets.at(-1)
    if (activeSock !== undefined) {
      tripwireHandle.allowConsoleTemporarily(/connection lost|gap repair|discontinuous/i)
      const navBefore = navigations
      const prevReady = readyFrames
      await Promise.all([
        activeSock.client.close({ code: 1012, reason: 'seeded-ws-drop-test' }).catch(() => {}),
        activeSock.server.close({ code: 1012, reason: 'seeded-ws-drop-test' }).catch(() => {}),
      ])
      const reconnected = await waitUntil(() => readyFrames > prevReady, 15_000, 150)
      if (!reconnected) {
        failures.push('seeded-ws-recovery: /api/remote.mux code 1012 断开后 15s 内未收到重连 ready 帧')
      }
      if (navigations !== navBefore) {
        failures.push(`seeded-ws-recovery: WebSocket 重连触发了整页导航（${String(navigations - navBefore)} 次）`)
      }
      const rootAlive = await seededPage.locator('[data-slot="root"]').evaluate((el: Element) => el.isConnected).catch(() => false)
      if (!rootAlive) {
        failures.push('seeded-ws-recovery: WebSocket 重连后 [data-slot="root"] 脱离 DOM')
      }
    } else {
      failures.push('seeded-ws-recovery: routeWebSocket 未捕获到 /api/remote.mux 连接')
    }

    if (tripwires.length > 0) {
      failures.push(`seeded-tripwire: 触发运行期异常/绊线（${tripwires.slice(0, 4).join(' | ')}）`)
    }
    for (const skip of seededSkips) console.log(`  SKIP ${skip}`)
    if (failures.length === 0) {
      console.log(
        `  PASS seeded-escape-world（reload 冷读 + RPC 预算=${String(coldBudget.total)} + ariaSnapshot `
        + '+ 纵滚/neg-control + 390/1024 裁剪 + hover 防粘 + 亮/暗对比度 + 卡片/Fork/政策28条 + 推门直聊 + WS断连零导航自愈）',
      )
    }
  } catch (error: unknown) {
    failures.push(`seeded-escape-world 异常: ${errorMessage(error).slice(0, 1200)}`)
  } finally {
    rpcBudget?.detach()
    detachTripwires?.()
    await cleanupProbeBrowser(browser, page, failures, 'ui-scene-seeded')
  }
  return failures
}

const verdictPath = join(tmpdir(), `ui-scene-verdict-${String(process.pid)}.json`)
let code = 1
let output = ''
let verdict: UiProbeVerdict | null = null
const hostLogProblems: string[] = []
let errorChainProblems: string[] = []
let seededProblems: string[] = []
/** BUG-641：EN 档的 HQ 四空间文本（EN 清洁度必须覆盖 HQ，此前只覆盖 2 个页签）。 */
const seededEnHqTexts: Record<string, string> = {}
try {
  const wantVerdict = EXPECTED || REFRESH_EXPECTED || LANG === 'en'
  const result = await runProbe(wantVerdict ? verdictPath : undefined)
  code = result.code
  output = result.output
  if (wantVerdict) {
    try { verdict = JSON.parse(readFileSync(verdictPath, 'utf8')) as UiProbeVerdict } catch { verdict = null }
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
          const entry = JSON.parse(line) as { level?: unknown; name?: unknown; message?: unknown } | null
          if (entry?.level === 'error') {
            hostLogProblems.push(`host error logged: ${unknownText(entry.name ?? '')} ${unknownText(entry.message ?? '').slice(0, 120)}`)
          }
        } catch {
          hostLogProblems.push(`corrupt JSON line in logs/company-host.log: ${line.slice(0, 80)}`)
        }
      }
    }
  }
} finally {
  await stopWeb()
  await removeIsolatedRoot()
  try { rmSync(verdictPath, { force: true }) } catch { /* 不存在 */ }
  writeFileSync(join(receiptDir, 'web.log'), redact(webOutput), 'utf8')
}

/** 场景回执（诊断区，供后续 agent 发现）；golden 结果必须在比对之后才算数。 */
function writeReceipt(extra: Record<string, unknown> = {}): void {
  const goldenMode = EXPECTED ? 'compare' : (REFRESH_EXPECTED ? 'refresh' : 'off')
  // 第三轮 E2E 工具复核：回执不再写带 token 的 URL，并补运行身份（argv / git sha / seed / steps 指纹）。
  let gitSha: string | null = null
  try {
    const rev = spawnSync('git', ['-C', ROOT, 'rev-parse', 'HEAD'], { encoding: 'utf8' })
    gitSha = rev.status === 0 ? (rev.stdout.trim() || null) : null
  } catch {
    // intentional-fallback: 不在 git 树里时只是缺身份字段，不阻断回执。
  }
  const stepsText = STEPS !== undefined && existsSync(STEPS) ? readFileSync(STEPS, 'utf8') : null
  const receipt = {
    scene: 'company-shell',
    mode: ISOLATED ? 'isolated' : 'e2e-home',
    goldenMode,
    goldenResult: 'not-run',
    url: redactReceiptUrl(url),
    probeExit: code,
    at: new Date().toISOString(),
    ...buildUiSceneReceiptIdentity({
      argv: args,
      gitSha,
      seed: SEEDED ? 'seeded' : 'empty',
      lang: LANG,
      stepsText,
    }),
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
  const golden = buildGolden({ catalog: verdict.catalog ?? [], tabTexts: verdict.tabTexts })
  mkdirSync(join(ROOT, 'snapshots/visual/company-shell'), { recursive: true })
  writeFileSync(EXPECTED_PATH, `${JSON.stringify(golden, null, 2)}\n`, 'utf8')
  writeReceipt({ goldenResult: 'refresh' })
  console.log(`ui-scene-smoke: 金样已更新 → ${EXPECTED_PATH}（${String(golden.catalog.length)} 个页签）`)
}

if (EXPECTED) {
  let golden: { catalog?: unknown; tabs?: Record<string, unknown> }
  try {
    golden = JSON.parse(readFileSync(EXPECTED_PATH, 'utf8')) as { catalog?: unknown; tabs?: Record<string, unknown> }
  } catch (error: unknown) {
    writeReceipt({ goldenResult: 'fail' })
    console.error(`ui-scene-smoke: 读不到金样 ${EXPECTED_PATH}（${errorMessage(error)}）——先跑 --isolated --refresh-expected。`)
    process.exit(1)
  }
  const { catalogProblems, tabProblems } = compareGolden(golden, {
    catalog: verdict?.catalog ?? [],
    tabTexts: verdict?.tabTexts ?? {},
  })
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
  const catalogList = Array.isArray(golden.catalog) ? golden.catalog : []
  console.log(`ui-scene-smoke: 金样一致（${String(catalogList.length)} 个页签）`)
} else if (!REFRESH_EXPECTED) {
  writeReceipt({ goldenResult: 'off' })
}

if (LANG === 'en') {
  // BUG-641：种盘 EN 档的 HQ 四空间由 seeded 子检查实测抓取（默认档不跑 layout audit，hqTabTexts 为空）。
  // BUG-655：两路 HQ 文本会重名，合并去重后再判——否则日志里的「N 个页签/HQ 视图」虚高。
  const texts = mergeEnViews(verdict?.tabTexts, verdict?.hqTabTexts, seededEnHqTexts)
  const cjk = texts.filter(([title, text]) => {
    const raw = unknownText(text ?? '')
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
