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
import { zstdCompressSync } from 'node:zlib'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.mjs'
import { startWeb } from '../../tools/lib/probe/probe-web.mjs'
import { requireDevHome } from '../../tools/lib/core/runtime-home.mjs'
import { diagnosisDir } from '../../tools/lib/probe/diagnosis.mjs'
import { launchChromium, loadChromium } from '../../tools/drivers/playwright.mjs'
import { buildGolden, compareGolden, firstTextDiff } from '../lib/ui-expected.mjs'
import { SLASH_COMMAND_CHECKLIST_STEPS } from '../../tools/lib/probe/probe-kit.mjs'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log('用法：node checks/lanes/ui-scene.entry.mjs [--isolated] [--expected|--refresh-expected] [--audit-layout] [--slash-check] [--steps <file>] [--lang zh|en] [--ask <prompt>] [--keep] [--evidence-shots <dir>]')
  process.exit(0)
}
const KEEP = args.includes('--keep')
const ISOLATED = args.includes('--isolated')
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
  if (AUDIT_LAYOUT || SLASH_CHECK) {
    // 为 --audit-layout / --slash-check 预置 2 条合规的 v4 活跃示范会话（含 @vp-eng / @cfo / REQ-001、长 URL 折行压测与第 2 会话 REQ-002），
    // 以及 15 份压测成品与台账条目（含日期前缀↔裸 slug 对账、旧版中文键 meta.md、超长 URL），
    // 让多视口几何防线、交互可达性与斜杠命令走查单在零 LLM 成本下命中真实高密度状态。
    const nowMs = Date.now()
    const bucket = (() => {
      let readable = ''
      let sepRun = false
      for (let i = 0; i < company.length; i++) {
        const code = company.charCodeAt(i)
        const ch = String.fromCharCode(code)
        if (ch === '/' || ch === '\\' || ch === ':') {
          if (!sepRun) readable += '-'
          sepRun = true
        } else if (ch !== '~' && /^[A-Za-z0-9._-]$/.test(ch)) {
          readable += ch
          sepRun = false
        } else {
          readable += `~${code.toString(16).toUpperCase().padStart(4, '0')}`
          sepRun = false
        }
      }
      return `--${(readable.replace(/^-+/, '') || 'root').slice(0, 251)}--`
    })()

    const writeSeededSession = ({ title, promptText, step1Text, finalText, timeOffsetMs }) => {
      const seededId = randomUUID()
      const baseMs = nowMs + timeOffsetMs
      const sessionDir = join(home, 'sessions', bucket, seededId)
      mkdirSync(sessionDir, { recursive: true })
      const lines = [
        { type: 'session', version: 4, id: seededId, createdAt: baseMs, cwd: company, isSeeded: false, delegationDepth: 0, agentPreset: 'ceo' },
        { type: 'agent-preset/selected', seq: 0, time: baseMs + 1, data: { agentPreset: 'ceo' } },
        { type: 'turn/start', seq: 1, time: baseMs + 2, data: { turn: 1 } },
        { type: 'user/message', seq: 2, time: baseMs + 3, data: { role: 'user', id: randomUUID(), source: { kind: 'user' }, content: [{ type: 'text', text: promptText }] }, surfaceOp: 'append' },
        { type: 'session/title', seq: 3, time: baseMs + 4, data: { title, messageSeqs: [2], source: { kind: 'fallback' } } },
        { type: 'step/start', seq: 4, time: baseMs + 5, data: { turn: 1, step: 1 } },
        {
          type: 'assistant/message', seq: 5, time: baseMs + 6,
          data: {
            turn: 1, step: 1,
            message: {
              role: 'assistant',
              id: randomUUID(),
              source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' },
              content: [
                { type: 'text', text: step1Text },
                { type: 'tool-call', id: 'call_seed_wait_1', name: 'wait_agent', arguments: '{"timeout_ms":30000}' },
                { type: 'tool-call', id: 'call_seed_msg_1', name: 'send_message', arguments: '{"agent":"vp-eng","message":"Evaluate REQ-001 architecture & delivery plan"}' },
                { type: 'tool-call', id: 'call_seed_spawn_1', name: 'spawn_teammate', arguments: '{"name":"vp-eng","description":"Historical replay card compatibility"}' },
              ],
            },
            stream: [],
          },
          surfaceOp: 'append',
        },
        { type: 'tool/call', seq: 6, time: baseMs + 7, data: { turn: 1, step: 1, callId: 'call_seed_wait_1', name: 'wait_agent', arguments: '{"timeout_ms":30000}' } },
        { type: 'tool/result', seq: 7, time: baseMs + 8, data: { turn: 1, step: 1, message: { role: 'tool', id: randomUUID(), source: { kind: 'tool', callId: 'call_seed_wait_1' }, toolCallId: 'call_seed_wait_1', isError: false, content: [{ type: 'text', text: 'vp-eng ready' }] } }, sourceEventSeqs: [6], surfaceOp: 'append' },
        { type: 'tool/call', seq: 8, time: baseMs + 9, data: { turn: 1, step: 1, callId: 'call_seed_msg_1', name: 'send_message', arguments: '{"agent":"vp-eng","message":"Evaluate REQ-001 architecture & delivery plan"}' } },
        { type: 'tool/result', seq: 9, time: baseMs + 10, data: { turn: 1, step: 1, message: { role: 'tool', id: randomUUID(), source: { kind: 'tool', callId: 'call_seed_msg_1' }, toolCallId: 'call_seed_msg_1', isError: false, content: [{ type: 'text', text: 'message delivered to vp-eng' }] } }, sourceEventSeqs: [8], surfaceOp: 'append' },
        { type: 'tool/call', seq: 10, time: baseMs + 11, data: { turn: 1, step: 1, callId: 'call_seed_spawn_1', name: 'spawn_teammate', arguments: '{"name":"vp-eng","description":"Historical replay card compatibility"}' } },
        { type: 'tool/result', seq: 11, time: baseMs + 12, data: { turn: 1, step: 1, message: { role: 'tool', id: randomUUID(), source: { kind: 'tool', callId: 'call_seed_spawn_1' }, toolCallId: 'call_seed_spawn_1', isError: false, content: [{ type: 'text', text: 'vp-eng joined team' }] } }, sourceEventSeqs: [10], surfaceOp: 'append' },
        { type: 'step/end', seq: 12, time: baseMs + 13, data: { turn: 1, step: 1 } },
        { type: 'step/start', seq: 13, time: baseMs + 14, data: { turn: 1, step: 2 } },
        { type: 'assistant/message', seq: 14, time: baseMs + 15, data: { turn: 1, step: 2, message: { role: 'assistant', id: randomUUID(), source: { kind: 'model', provider: 'deepseek-official', model: 'deepseek-flash' }, content: [{ type: 'text', text: finalText }] }, stream: [] }, surfaceOp: 'append' },
        { type: 'step/end', seq: 15, time: baseMs + 16, data: { turn: 1, step: 2 } },
        { type: 'turn/end', seq: 16, time: baseMs + 17, data: { turn: 1, reason: { kind: 'completed' } } },
      ]
      // DSH zstd 会话日志要求 frame 0 单独装 header 行（assertZstdHeaderFrame），后续帧装事件体。
      const headerFrame = zstdCompressSync(Buffer.from(`${JSON.stringify(lines[0])}\n`, 'utf8'))
      const bodyFrame = zstdCompressSync(Buffer.from(`${lines.slice(1).map(entry => JSON.stringify(entry)).join('\n')}\n`, 'utf8'))
      writeFileSync(join(sessionDir, 'session.v4.jsonl.zstd'), Buffer.concat([headerFrame, bodyFrame]))
      seededSessionIds.push(seededId)
    }

    const stressUrl = `https://stress.example.invalid/${'x'.repeat(120)}`
    writeSeededSession({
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
      timeOffsetMs: 0,
    })
    writeSeededSession({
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
      timeOffsetMs: 100,
    })

    // 15 份压测成品 + 台账对账样本（ArchiveHub / DeliverablesTab / HQ Ledger 实渲染）
    const kbDir = join(company, '.dsh-company/kb')
    const delivRoot = join(company, '.dsh-company/deliverables')
    mkdirSync(kbDir, { recursive: true })
    mkdirSync(delivRoot, { recursive: true })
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
        summary: '旧格式中文键兼容压力测试',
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

const verdictPath = join(tmpdir(), `ui-scene-verdict-${String(process.pid)}.json`)
let code = 1
let output = ''
let verdict = null
let hostLogProblems = []
let errorChainProblems = []
try {
  const wantVerdict = EXPECTED || REFRESH_EXPECTED || LANG === 'en'
  const result = await runProbe(wantVerdict ? verdictPath : undefined)
  code = result.code
  output = result.output
  if (wantVerdict) {
    try { verdict = JSON.parse(readFileSync(verdictPath, 'utf8')) } catch { verdict = null }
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
  const cjk = texts.filter(([, text]) => /[\u3400-\u9fff]/u.test(String(text ?? '')))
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
