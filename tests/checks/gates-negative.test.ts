// 状态：常驻
// 何时跑：改 `checks/gates/` 的判据、或发布前；keyless，秒级。
// 跑法：`pnpm exec vitest run --config vitest.checks.config.ts tests/checks/gates-negative.test.ts`
//
// 为什么在 checks 而在 tests/repo 外：门禁读的是根驱动面（checks/gates），tests/*.spec.ts 的 layering 守卫
// 禁止 import checks 驱动；负例要复制 content/presets 再跑门禁，属于入口级检查。
//
// gate → 破坏方式 → 期望消息：
//   method-contract       project-economics 的 `适用交付模式 = nope`          → 没有交付模式包
//   pack-content-paths    AGENTS 加 `` `content/nope.md` ``                    → 死指针
//   content-single-home   删 policy-lines 的“服务信用”行                     → 缺政策线
//   content-manifest      company/ 加一份未登记 .md                           → 未登记的 content 文件
//   content-manifest      content/ 下放 symlink 文件                          → 出现 symlink
//   content-manifest      删 content/templates/ 整目录                        → 必需目录缺内容
//   content-manifest      inventory 里塞重复项                                → inventory 重复
//   base-clean            charter 加“公司财务 agent 案（date-pending）”           → 含部署个案语言
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync, type SpawnSyncReturns } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import * as baseClean from '../../checks/gates/base-clean.ts'
import * as barePath from '../../checks/gates/bare-path.ts'
import * as contentManifest from '../../checks/gates/content-manifest.ts'
import * as contentSingleHome from '../../checks/gates/content-single-home.ts'
import * as methodContract from '../../checks/gates/method-contract.ts'
import * as packContentPaths from '../../checks/gates/pack-content-paths.ts'
import * as navCountClaims from '../../checks/gates/nav-count-claims.ts'
import * as mdLinks from '../../checks/gates/md-links.ts'
import * as mdUtf8 from '../../checks/gates/md-utf8.ts'
import * as clientHalves from '../../checks/gates/client-halves.ts'
import * as companySkeleton from '../../checks/gates/company-skeleton.ts'
import * as docTaxonomy from '../../checks/gates/doc-taxonomy.ts'
import * as docBudget from '../../checks/gates/doc-budget.ts'
import * as layoutBlock from '../../checks/gates/layout-block.ts'
import * as retiredPath from '../../checks/gates/retired-path.ts'
import * as commandRefs from '../../checks/gates/command-refs.ts'
import * as scriptIndex from '../../checks/gates/script-index.ts'
import * as devProductParity from '../../checks/gates/dev-product-parity.ts'
import * as packShape from '../../checks/gates/pack-shape.ts'
import * as presetRowDeps from '../../checks/gates/preset-row-deps.ts'
import * as handbookBudget from '../../checks/gates/handbook-budget.ts'
import * as releaseReady from '../../checks/gates/release-ready.ts'
import * as gateWiring from '../../checks/gates/gate-wiring.ts'
import * as distFreshness from '../../checks/gates/dist-freshness.ts'
import * as gitignoreShape from '../../checks/gates/gitignore-shape.ts'
import * as vendorPin from '../../checks/gates/vendor-pin.ts'
import { expectedSha } from '../../tools/lib/core/pin.ts'
import * as srcLayering from '../../checks/gates/src-layering.ts'
import * as backlogLivenessGate from '../../checks/gates/backlog-liveness.ts'
import * as trackedSecretsGate from '../../checks/gates/tracked-secrets.ts'
import * as presetRequiredConfigGate from '../../checks/gates/preset-required-config.ts'
import * as specDuplicates from '../../checks/gates/spec-duplicates.ts'
import { verifyPreflightProblems } from '../../checks/run-gates.ts'
import { releasePipelineFingerprint, sourceFingerprint } from '../../tools/lib/core/pack-source.ts'
import { mutateFile } from '../support/mutation.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))

interface GateModule {
  readonly run: (ctx: {
    root: string
    ok: (msg: string) => void
    fail: (name: string, msg: string) => void
    skip: (msg: string) => void
    warn?: (name: string, msg: string) => void
    budgets?: Array<[string, number]>
    checkSkills?: boolean
    skillCap?: number
    verbose?: boolean
    noCache?: boolean
  }) => void
}

function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'gates-negative-'))
  cpSync(join(ROOT, 'packages/company-pack/content'), join(root, 'packages/company-pack/content'), { recursive: true })
  cpSync(join(ROOT, 'packages/company-pack/presets'), join(root, 'packages/company-pack/presets'), { recursive: true })
  return root
}

function run(gate: GateModule, root: string, extra: { verbose?: boolean; noCache?: boolean } = {}): string[] {
  const messages: string[] = []
  gate.run({
    root,
    ...extra,
    ok: (msg: string) => messages.push(`OK ${msg}`),
    fail: (name: string, msg: string) => messages.push(`FAIL ${name}: ${msg}`),
    skip: (msg: string) => messages.push(`SKIP ${msg}`),
    warn: (name: string, msg: string) => messages.push(`WARN ${name}: ${msg}`),
  })
  return messages
}

/** 旧宿主：不提供 `warn` 接口。门禁必须 fail-closed，不得把缺口吞成绿。 */
function runWithoutWarn(gate: GateModule, root: string): string[] {
  const messages: string[] = []
  gate.run({
    root,
    ok: (msg: string) => messages.push(`OK ${msg}`),
    fail: (name: string, msg: string) => messages.push(`FAIL ${name}: ${msg}`),
    skip: (msg: string) => messages.push(`SKIP ${msg}`),
  })
  return messages
}

function assertFail(label: string, messages: readonly string[], needle: string): void {
  const passed = messages.some(msg => msg.startsWith('FAIL') && msg.includes(needle))
  assert.ok(passed, `${label}: expected FAIL containing ${JSON.stringify(needle)}, got:\n${messages.slice(0, 5).join('\n')}`)
}

function mutateOrFail(label: string, path: string, transform: (text: string) => string): void {
  assert.ok(mutateFile(path, transform), `${label}（mutation 没命中：输入已改名/改形，先更新夹具）`)
}

test('method-contract：未知交付模式 → 红', () => {
  const root = makeRoot()
  try {
    const path = join(root, 'packages/company-pack/presets/cfo/skills/project-economics/SKILL.md')
    mutateOrFail('method-contract：未知交付模式', path, text => text.replace(
      'applicable delivery modes = project-services',
      'applicable delivery modes = nope',
    ))
    assertFail('method-contract：未知交付模式 → 红', run(methodContract, root), '没有交付模式包')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('company-skeleton：仓根 .dsh-company → 红；移走 → 绿', () => {
  const root = makeRoot()
  try {
    writeFileSync(join(root, 'packages/company-pack/package.json'), JSON.stringify({ files: ['content/**'] }))
    assert.ok(
      !run(companySkeleton, root).some(message => message.startsWith('FAIL')),
      `干净 fixture 不应红：${run(companySkeleton, root).join(' | ')}`,
    )
    mkdirSync(join(root, '.dsh-company'), { recursive: true })
    assertFail('company-skeleton：仓根 .dsh-company → 红', run(companySkeleton, root), '仓根 .dsh-company 存在')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('pack-content-paths：content/nope.md → 红', () => {
  const root = makeRoot()
  try {
    const path = join(root, 'packages/company-pack/content/AGENTS.md')
    writeFileSync(path, `${readFileSync(path, 'utf8')}\n死指针：\`content/nope.md\`\n`)
    assertFail('pack-content-paths：content/nope.md → 红', run(packContentPaths, root), '死指针')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('content-single-home：删 Service credit 与 notes/ 泄漏检测（含 YAML 注释豁免）', () => {
  const rootPolicy = makeRoot()
  try {
    const path = join(rootPolicy, 'packages/company-pack/content/company/policy-lines.md')
    mutateOrFail('content-single-home：删 Service credit', path, text => text.replace(/^- \*\*Service credit\*\*.*$/m, ''))
    assertFail('content-single-home：删 Service credit → 红', run(contentSingleHome, rootPolicy), '缺政策线「Service credit」')
  } finally { rmSync(rootPolicy, { recursive: true, force: true }) }

  const rootContent = makeRoot()
  try {
    const path = join(rootContent, 'packages/company-pack/content/zz-note-leak.md')
    writeFileSync(path, '# leak\n\nnotes/implemented/process/2026-11-30-x.md\n')
    assertFail('content-single-home：content 写 notes/ 指针 → 红', run(contentSingleHome, rootContent), '维护指针出现在模型可见面')
  } finally { rmSync(rootContent, { recursive: true, force: true }) }

  const rootSkill = makeRoot()
  try {
    const path = join(rootSkill, 'packages/company-pack/presets/cfo/skills/project-economics/SKILL.md')
    writeFileSync(path, `${readFileSync(path, 'utf8')}\nAgent Note: x\n`)
    assertFail('content-single-home：SKILL.md 写 Agent Note → 红', run(contentSingleHome, rootSkill), '维护指针出现在模型可见面')
  } finally { rmSync(rootSkill, { recursive: true, force: true }) }

  const rootPrefix = makeRoot()
  try {
    const dir = join(rootPrefix, 'packages/company-pack/presets/zz-test')
    mkdirSync(dir, { recursive: true })
    const path = join(dir, 'agent.cordis.yml')
    writeFileSync(path, [
      '- insert:',
      '    - id: preset-zz',
      "      name: '@deepseek-ai/dsh-agent-preset'",
      '      config:',
      '        id: zz',
      '        name: ZZ',
      '        plugins:',
      '          - id: persona',
      "            name: '@deepseek-ai/dsh-persona'",
      '            config:',
      '              prefix: |-',
      '                notes/implemented/process/2026-11-30-x.md',
      '',
    ].join('\n'))
    assertFail('content-single-home：persona prefix 写 notes/ → 红', run(contentSingleHome, rootPrefix), '维护指针出现在模型可见面')
  } finally { rmSync(rootPrefix, { recursive: true, force: true }) }

  const rootYamlComment = makeRoot()
  try {
    const dir = join(rootYamlComment, 'packages/company-pack/presets/zz-test')
    mkdirSync(dir, { recursive: true })
    const path = join(dir, 'agent.cordis.yml')
    writeFileSync(path, [
      '- insert:',
      '    - id: preset-zz',
      "      name: '@deepseek-ai/dsh-agent-preset'",
      '      config:',
      '        id: zz',
      '        name: ZZ',
      '        plugins:',
      '          - id: persona',
      "            name: '@deepseek-ai/dsh-persona'",
      '            config:',
      '              prefix: |-',
      '                You are a hand.',
      '        # 历史决策 Note = notes/implemented/process/2026-11-30-x.md',
      '',
    ].join('\n'))
    const out = run(contentSingleHome, rootYamlComment)
    assert.ok(!out.some(line => line.includes('维护指针出现在模型可见面')), 'YAML 注释被误判为泄漏')
  } finally { rmSync(rootYamlComment, { recursive: true, force: true }) }
})

test('content-manifest：未登记文件 / symlink / inventory 重复 / 删必需目录 → 均红', () => {
  const r1 = makeRoot()
  try {
    writeFileSync(join(r1, 'packages/company-pack/content/company/zz-unlisted.md'), '# 未登记\n')
    assertFail('content-manifest：未登记文件 → 红', run(contentManifest, r1), '未登记的 content 文件')
  } finally { rmSync(r1, { recursive: true, force: true }) }

  // BUG-266：symlink 文件此前 entry.isFile() 为 false，整条被静默跳过 → gate 绿。
  const r2 = makeRoot()
  try {
    symlinkSync(join(r2, 'packages/company-pack/content/AGENTS.md'), join(r2, 'packages/company-pack/content/company/zz-link.md'))
    assertFail('content-manifest：symlink 文件 → 红', run(contentManifest, r2), '出现 symlink')
  } finally { rmSync(r2, { recursive: true, force: true }) }

  // BUG-274：gate 用 Set 收敛重复项（不判重复），checker 判 —— 同一清单两门结论相反。
  const r3 = makeRoot()
  try {
    const path = join(r3, 'packages/company-pack/content/manifest.json')
    const manifest = JSON.parse(readFileSync(path, 'utf8')) as { inventory: string[] }
    const first = manifest.inventory[0]
    assert.ok(first !== undefined)
    manifest.inventory = [...manifest.inventory, first]
    writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`)
    assertFail('content-manifest：inventory 重复项 → 红', run(contentManifest, r3), 'inventory 重复')
  } finally { rmSync(r3, { recursive: true, force: true }) }

  // BUG-273：必需目录此前只用于「未登记 .md」扫描，目录缺失走 continue → gate 绿。
  const r4 = makeRoot()
  try {
    rmSync(join(r4, 'packages/company-pack/content/templates'), { recursive: true, force: true })
    assertFail('content-manifest：删必需目录 → 红', run(contentManifest, r4), '必需目录缺内容')
  } finally { rmSync(r4, { recursive: true, force: true }) }
})

test('base-clean：部署个案语言 → 红', () => {
  const root = makeRoot()
  try {
    const path = join(root, 'packages/company-pack/content/charters/cfo.md')
    mutateOrFail('base-clean：部署个案语言', path, text => text.replace(
      '## Historical minutes',
      '- 公司财务 agent 案（date-pending）。\n\n## Historical minutes',
    ))
    assertFail('base-clean：部署个案语言 → 红', run(baseClean, root), '含部署个案语言')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('nav-count-claims：括号/相邻裸篇数、preset 计数红；历史叙事豁免绿', () => {
  // nav-count-claims 文档篇数类（2026-11-16 扩）：红方向 = 括号裸篇数库存注解（真实病灶形状）；
  // 豁免方向 = 本篇/一篇/四篇/历史叙事（篇后散文）仍绿。门属导航面中风险，conformance 住本测试；
  // 分支级定向 mutation 套件（gate-mutation.test.ts）scope 仍是七个高风险门，不含本门。
  const root = makeRoot()
  try {
    mkdirSync(join(root, 'docs/guides'), { recursive: true })
    const path = join(root, 'docs/guides/zz-doc-count.md')
    writeFileSync(path, '# x\n\n- `notes/`（332 篇）与 `_backlog/`（597 篇）是决策记忆。\n')
    assertFail('nav-count-claims：括号裸篇数（分支①）→ 红', run({ run: navCountClaims.runNavCountClaims }, root), '文档篇数计数声明')
    // 盲审 S1：分支②（库存目录相邻裸篇数）独立红夹具——只坏分支②而①仍在时也必须红。
    writeFileSync(path, '# x\n\nnotes/ 现有 335 篇，持续增长。\n')
    assertFail('nav-count-claims：库存目录相邻裸篇数（分支②）→ 红', run({ run: navCountClaims.runNavCountClaims }, root), '文档篇数计数声明')
    // 2026-11-25：preset 计数类（第 12 个 preset 进仓当天即过期）。
    writeFileSync(path, '# x\n\n## 名册\n\n公司有 6 个 preset，六公司角色各一行。\n')
    assertFail('nav-count-claims：preset 计数（6 个 preset）→ 红', run({ run: navCountClaims.runNavCountClaims }, root), 'preset 计数声明')
    // 盲审 S2：豁免夹具补齐注释清单（长篇/八篇/两篇），与真盘 13 行绿双兜。
    writeFileSync(path, '# x\n\n本篇管环境。各追加一篇。四篇理由 Note。八篇制度。两篇 PDF。长篇失控。（46 篇 journal 已于昔日迁移）。\n')
    const msgs = run({ run: navCountClaims.runNavCountClaims }, root)
    assert.ok(!msgs.some(m => m.startsWith('FAIL')), `nav-count-claims 豁免绿失败：${msgs.join('\n')}`)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('md-links：repo 外目标与 gitignored 目标红；仓库内链接绿', () => {
  // md-links repo-closed 判据（2026-11-25 立）：clean-clone 等价。三类夹具，三个方向都跑。
  const root = mkdtempSync(join(tmpdir(), 'gates-mdlinks-'))
  try {
    mkdirSync(join(root, 'docs'), { recursive: true })
    mkdirSync(join(root, 'lib'), { recursive: true })
    mkdirSync(join(root, 'checks/gates/lib'), { recursive: true })
    writeFileSync(join(root, 'checks/gates/lib/link-debt.json'), '{"moved":0,"live":0}\n')
    writeFileSync(join(root, '.gitignore'), 'lib/\n')
    writeFileSync(join(root, 'lib/out.js'), 'x\n')
    spawnSync('git', ['init', '-q'], { cwd: root })
    writeFileSync(join(root, 'docs/ok.md'), '# ok\n\n[内链](./also.md)\n')
    writeFileSync(join(root, 'docs/also.md'), '# also\n')
    writeFileSync(join(root, 'docs/outside.md'), '# x\n\n[外链](../../outside.md)\n')
    writeFileSync(join(root, 'docs/ignored.md'), '# x\n\n[产物](../lib/out.js)\n')
    assertFail('md-links：相对链接逃出仓库根 → 红', run(mdLinks, root), 'repo 外目标')
    assertFail('md-links：gitignored 产物目标 → 红', run(mdLinks, root), 'gitignored 目标')
    rmSync(join(root, 'docs/outside.md'))
    rmSync(join(root, 'docs/ignored.md'))
    const green = run(mdLinks, root)
    assert.ok(!green.some(m => m.startsWith('FAIL')), `md-links 绿夹具失败：${green.join('\n')}`)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('doc-taxonomy：三分区与反引号绿；_backlog 链 / 超深 / 子 README / 未知 tier 红', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-taxonomy-'))
  try {
    mkdirSync(join(root, 'docs/contracts'), { recursive: true })
    mkdirSync(join(root, '_backlog'), { recursive: true })
    writeFileSync(join(root, '_backlog/README.md'), '# backlog\n')
    writeFileSync(join(root, 'docs/AGENTS.md'), '# AGENTS\n\n| 层 | 目录 | Job | **不属于这层** |\n|---|---|---|---|')
    writeFileSync(join(root, 'docs/README.md'), '# docs\n\n[AGENTS](./AGENTS.md)\n[contracts/](./contracts/)\n\n纯说明可用 `_backlog/` 反引号。\n')
    writeFileSync(join(root, 'docs/contracts/host-and-lib.md'), '# host\n')
    const green = run(docTaxonomy, root)
    assert.ok(!green.some(m => m.startsWith('FAIL')), `doc-taxonomy 绿失败：${green.join('\n')}`)

    writeFileSync(join(root, 'docs/contracts/bad-link.md'), '# bad\n\n[探索](../../_backlog/README.md)\n')
    assertFail('doc-taxonomy：docs/ 出现 _backlog Markdown 链接 → 红', run(docTaxonomy, root), '禁止 docs/ 链接 _backlog/')
    rmSync(join(root, 'docs/contracts/bad-link.md'))

    mkdirSync(join(root, 'docs/contracts/sub'), { recursive: true })
    writeFileSync(join(root, 'docs/contracts/sub/deep.md'), '# deep\n')
    assertFail('doc-taxonomy：分区下超深（深度 >2）→ 红', run(docTaxonomy, root), '超过最大深度 2')
    rmSync(join(root, 'docs/contracts/sub'), { recursive: true, force: true })

    writeFileSync(join(root, 'docs/contracts/README.md'), '# sub readme\n')
    assertFail('doc-taxonomy：分区内建子 README.md → 红', run(docTaxonomy, root), '分区目录禁止子 README.md')
    rmSync(join(root, 'docs/contracts/README.md'))

    mkdirSync(join(root, 'docs/zz-tier'), { recursive: true })
    writeFileSync(join(root, 'docs/zz-tier/zz.md'), '# stray\n')
    assertFail('doc-taxonomy：未知 tier 目录 → 红', run(docTaxonomy, root), '不在 tier 目录')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

function runDocBudget(opts: {
  root: string
  budgets: Array<[string, number]>
  checkSkills?: boolean
  skillCap?: number
  checkActiveIndexes?: boolean
  activeIndexCap?: number
  withWarn?: boolean
}): string[] {
  const { withWarn = true, ...ctx } = opts
  const msgs: string[] = []
  docBudget.run({
    ...ctx,
    ok: (m: string) => msgs.push(`OK ${m}`),
    fail: (n: string, m: string) => msgs.push(`FAIL ${n}: ${m}`),
    ...(withWarn ? { warn: (n: string, m: string) => msgs.push(`WARN ${n}: ${m}`) } : {}),
  })
  return msgs
}

test('doc-budget：字节窗口 / 反向棘轮 / 单行墙 / 表格代码豁免 / 开发 skill 预算', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-docbudget-'))
  try {
    mkdirSync(join(root, 'docs'), { recursive: true })
    writeFileSync(join(root, 'docs/ok.md'), `${'a'.repeat(85)}\n`)
    const okMsgs = runDocBudget({ root, budgets: [['docs/ok.md', 100]] })
    assert.ok(okMsgs.every(m => !m.startsWith('FAIL')))

    assertFail('doc-budget：字节超上限 → 红', runDocBudget({ root, budgets: [['docs/ok.md', 80]] }), '超上限')
    const slackMsgs = runDocBudget({ root, budgets: [['docs/ok.md', 200]] })
    assert.ok(
      slackMsgs.some(m => m.startsWith('WARN doc-budget:') && m.includes('空置 >20%')) && slackMsgs.every(m => !m.startsWith('FAIL')),
      `空置 >20% 应报非阻塞 WARN：${slackMsgs.join('\n')}`,
    )
    assertFail('doc-budget：warn 缺席时空置 >20% → 红（fail-closed）', runDocBudget({ root, budgets: [['docs/ok.md', 200]], withWarn: false }), '空置 >20%')
    assertFail('doc-budget：docs >95% headroom 仍红', runDocBudget({ root, budgets: [['docs/ok.md', 88]] }), 'headroom <5%')
    assertFail('doc-budget：缺失文件报缺失不崩 → 红', runDocBudget({ root, budgets: [['docs/zz-missing.md', 100]] }), '不在盘上')

    writeFileSync(join(root, 'docs/wall.md'), `${'字'.repeat(360)}\n`)
    assertFail('doc-budget：单行正文 >350 字符压缩墙 → 红', runDocBudget({ root, budgets: [['docs/wall.md', 2000]] }), '单行正文 360 字符超上限')

    writeFileSync(join(root, 'docs/table.md'), `| c |\n|---|\n| ${'字'.repeat(380)} |\n\`\`\`txt\n${'x'.repeat(380)}\n\`\`\`\n`)
    const tblBytes = Buffer.byteLength(readFileSync(join(root, 'docs/table.md'), 'utf8'), 'utf8')
    const tblMsgs = runDocBudget({ root, budgets: [['docs/table.md', Math.ceil(tblBytes / 0.88)]] })
    assert.ok(tblMsgs.every(m => !m.startsWith('FAIL')))

    // 开发 skill 字节上限（2026-12-07）：合法绿、超上限红、目录缺失/空目录 fail-closed。
    assertFail(
      'doc-budget：缺 .agents/skills 报缺失不崩 → 红',
      runDocBudget({ root, budgets: [], checkSkills: true, skillCap: 200 }),
      '.agents/skills 不在盘上',
    )

    mkdirSync(join(root, '.agents/skills'), { recursive: true })
    assertFail(
      'doc-budget：空 .agents/skills 不假绿 → 红',
      runDocBudget({ root, budgets: [], checkSkills: true, skillCap: 200 }),
      '未扫到任何 SKILL.md',
    )

    mkdirSync(join(root, '.agents/skills/demo'), { recursive: true })
    writeFileSync(join(root, '.agents/skills/demo/SKILL.md'), 'a'.repeat(120))
    const okSkillMsgs = runDocBudget({ root, budgets: [], checkSkills: true, skillCap: 200 })
    assert.ok(okSkillMsgs.some(m => m.startsWith('OK doc-budget .agents/skills')) && okSkillMsgs.every(m => !m.startsWith('FAIL')))

    writeFileSync(join(root, '.agents/skills/demo/SKILL.md'), 'a'.repeat(250))
    assertFail(
      'doc-budget：开发 skill 超上限 → 红',
      runDocBudget({ root, budgets: [], checkSkills: true, skillCap: 200 }),
      '超开发 skill 上限',
    )

    // 活跃队列索引只设上限不设 SLACK_FLOOR（2026-12-13）：空/短队列绿，缺失红，超上限红。
    assertFail(
      'doc-budget：缺 _backlog 活跃索引 → 红',
      runDocBudget({ root, budgets: [], checkActiveIndexes: true, activeIndexCap: 200 }),
      '不在盘上',
    )
    mkdirSync(join(root, '_backlog/issues'), { recursive: true })
    mkdirSync(join(root, '_backlog/bugs'), { recursive: true })
    writeFileSync(join(root, '_backlog/issues/README.md'), '# issues\n')
    writeFileSync(join(root, '_backlog/bugs/README.md'), '# bugs\n')
    assertFail(
      'doc-budget：缺 _backlog/research/README.md → 红',
      runDocBudget({ root, budgets: [], checkActiveIndexes: true, activeIndexCap: 200 }),
      '_backlog/research/README.md 不在盘上',
    )

    mkdirSync(join(root, '_backlog/research'), { recursive: true })
    writeFileSync(join(root, '_backlog/research/README.md'), '# research\n')
    const emptyActiveMsgs = runDocBudget({ root, budgets: [], checkActiveIndexes: true, activeIndexCap: 200 })
    assert.ok(
      emptyActiveMsgs.some(m => m.startsWith('OK doc-budget active-indexes ×3')) && emptyActiveMsgs.every(m => !m.startsWith('FAIL')),
      `空活跃队列不应触 SLACK_FLOOR 假红：${emptyActiveMsgs.join('\n')}`,
    )

    writeFileSync(join(root, '_backlog/issues/README.md'), `# issues\n${'x'.repeat(250)}\n`)
    assertFail(
      'doc-budget：活跃 issues 索引超上限 → 红',
      runDocBudget({ root, budgets: [], checkActiveIndexes: true, activeIndexCap: 200 }),
      '超活跃索引上限',
    )
    writeFileSync(join(root, '_backlog/issues/README.md'), '# issues\n')
    writeFileSync(join(root, '_backlog/research/README.md'), `# research\n${'x'.repeat(250)}\n`)
    assertFail(
      'doc-budget：活跃 research 索引超上限 → 红',
      runDocBudget({ root, budgets: [], checkActiveIndexes: true, activeIndexCap: 200 }),
      '超活跃索引上限',
    )
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('layout-block：布局表存在性绿；死路径与缺 ## 布局节（×0 防空转）红', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-layout-'))
  try {
    spawnSync('git', ['init', '-q'], { cwd: root })
    mkdirSync(join(root, 'docs'), { recursive: true })
    mkdirSync(join(root, '.agents/skills'), { recursive: true })
    writeFileSync(join(root, 'AGENTS.md'), '# AGENTS\n\n## 布局\n\n| 目录 | 用途 |\n|---|---|\n| [`docs/`](./docs/) | 文档 |\n')
    assert.ok(run(layoutBlock, root).every(m => !m.startsWith('FAIL')))

    writeFileSync(join(root, 'AGENTS.md'), '# AGENTS\n\n## 布局\n\n| 目录 | 用途 |\n|---|---|\n| [`docs/no-such-file.md`](./docs/no-such-file.md) | 死路径 |\n')
    assertFail('layout-block：布局表死路径 → 红', run(layoutBlock, root), '不存在')

    writeFileSync(join(root, 'AGENTS.md'), '# AGENTS\n\n## 命令表\n\n```sh\ntools/dev/setup.ts\n```\n')
    assertFail('layout-block：无 ## 布局节（×0 防空转）→ 红', run(layoutBlock, root), '未解析到任何布局路径')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('layout-block：根部未登记目录 → 红（反向准入）；登记后绿；ignored 目录豁免', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-layout-root-'))
  try {
    spawnSync('git', ['init', '-q'], { cwd: root })
    mkdirSync(join(root, 'docs'), { recursive: true })
    mkdirSync(join(root, 'weird'), { recursive: true })
    mkdirSync(join(root, 'ignored'), { recursive: true })
    writeFileSync(join(root, '.gitignore'), 'ignored/\n')
    writeFileSync(join(root, 'weird/a.md'), 'x\n')
    writeFileSync(join(root, 'ignored/b.md'), 'x\n')
    const layout = (rows: string): string => `# AGENTS\n\n## 布局\n\n| 目录 | 用途 |\n|---|---|\n${rows}`
    writeFileSync(join(root, 'AGENTS.md'), layout('| [`docs/`](./docs/) | 文档 |\n'))

    const unregistered = run(layoutBlock, root)
    assertFail('layout-block：根部未登记目录 → 红', unregistered, '未登记目录')
    assert.ok(
      unregistered.some(m => m.includes('weird/（1 项，例 weird/a.md）')),
      `失败信息须点名目录与样例文件，实际：${unregistered.join(' / ')}`,
    )
    assert.ok(
      unregistered.every(m => !m.includes('ignored/')),
      'ignored 根部目录（不进 git 的面）不参与准入校验',
    )

    writeFileSync(join(root, 'AGENTS.md'), layout('| [`docs/`](./docs/) | 文档 |\n| [`weird/`](./weird/) | 实验 |\n'))
    assert.ok(run(layoutBlock, root).every(m => !m.startsWith('FAIL')), '登记后 → 绿')

    // 根级 gitlink（新子模块）也算根部目录：`ls-files -co` 里它可能没有 `/`，只按含 `/` 判目录会漏掉。
    mkdirSync(join(root, 'addon'), { recursive: true })
    const staged = spawnSync(
      'git',
      ['update-index', '--add', '--cacheinfo', '160000,0123456789abcdef0123456789abcdef01234567,addon'],
      { cwd: root },
    )
    assert.equal(staged.status, 0, `git update-index 失败：${String(staged.stderr)}`)
    assertFail('layout-block：根级 gitlink（子模块）未登记 → 红', run(layoutBlock, root), 'addon/')
    writeFileSync(
      join(root, 'AGENTS.md'),
      layout('| [`docs/`](./docs/) | 文档 |\n| [`weird/`](./weird/) | 实验 |\n| [`addon/`](./addon/) | 子模块 |\n'),
    )
    assert.ok(run(layoutBlock, root).every(m => !m.startsWith('FAIL')), '登记 gitlink 后 → 绿')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('dev-product-parity：退役词目标 docs/guides/orient.md 缺失 → fail-closed 红', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-parity-'))
  try {
    mkdirSync(join(root, 'docs/guides'), { recursive: true })
    mkdirSync(join(root, 'docs/reference'), { recursive: true })
    mkdirSync(join(root, 'tools/dev'), { recursive: true })
    mkdirSync(join(root, 'tools/lib/core'), { recursive: true })
    mkdirSync(join(root, 'packages/company-pack'), { recursive: true })
    mkdirSync(join(root, '_dist'), { recursive: true })
    cpSync(join(ROOT, 'docs/guides/run-ops.md'), join(root, 'docs/guides/run-ops.md'))
    cpSync(join(ROOT, 'tools/dev/company.ts'), join(root, 'tools/dev/company.ts'))
    cpSync(join(ROOT, 'tools/lib/core/dev-install.ts'), join(root, 'tools/lib/core/dev-install.ts'))
    cpSync(join(ROOT, 'docs/guides/dev-product-parity.md'), join(root, 'docs/guides/dev-product-parity.md'))
    cpSync(join(ROOT, 'docs/guides/bootstrap.md'), join(root, 'docs/guides/bootstrap.md'))
    cpSync(join(ROOT, 'README.md'), join(root, 'README.md'))
    cpSync(join(ROOT, 'packages/company-pack/README.md'), join(root, 'packages/company-pack/README.md'))
    cpSync(join(ROOT, '_dist/安装手册.md'), join(root, '_dist/安装手册.md'))
    cpSync(join(ROOT, 'docs/reference/external.md'), join(root, 'docs/reference/external.md'))
    // 故意缺失 docs/guides/orient.md
    assertFail('dev-product-parity：退役词目标 docs/guides/orient.md 缺失 → fail-closed 红', run(devProductParity, root), '退役词校验目标缺失：docs/guides/orient.md')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('command-refs：双向对齐绿；漏记 / 幽灵脚本 / 表格误登非本仓脚本 → 红', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-cmdrefs-'))
  try {
    mkdirSync(join(root, 'docs/reference'), { recursive: true })
    writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: { verify: 'echo ok', test: 'echo ok' } }))
    writeFileSync(join(root, 'docs/reference/commands.md'), '# 命令\n\n| 命令 | 用途 |\n|---|---|\n| `pnpm verify` | 门禁 |\n| `pnpm test` | 测试 |\n')
    assert.ok(run(commandRefs, root).every(m => !m.startsWith('FAIL')))

    writeFileSync(join(root, 'docs/reference/commands.md'), '# 命令\n\n| 命令 | 用途 |\n|---|---|\n| `pnpm verify` | 门禁 |\n')
    assertFail('command-refs：commands.md 漏记 package.json 脚本 → 红', run(commandRefs, root), '未登记在 docs/reference/commands.md：test')

    writeFileSync(
      join(root, 'docs/reference/commands.md'),
      '# 命令\n\n| 命令 | 用途 |\n|---|---|\n| `pnpm verify` | 门禁 |\n| `pnpm test` | 测试 |\n| `pnpm ghost-cmd` | 幽灵 |\n',
    )
    assertFail('command-refs：commands.md 引用不存在的脚本 → 红', run(commandRefs, root), 'pnpm ghost-cmd 不是本仓脚本')

    writeFileSync(
      join(root, 'docs/reference/commands.md'),
      '# 命令\n\n| 命令 | 用途 |\n|---|---|\n| `pnpm verify` | 门禁 |\n| `pnpm test` | 测试 |\n| `pnpm build` | 非本仓上游脚本 |\n| `pnpm pack` | pnpm 内建 |\n',
    )
    assertFail(
      'command-refs：commands.md 表格误登内建/上游脚本（绕过反向白名单）→ 红',
      run(commandRefs, root),
      '表格登记了非本仓 package.json 脚本：pnpm build',
    )
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('script-index：package-catalog.generated.md 过期 → 红', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-catalog-'))
  try {
    cpSync(join(ROOT, 'checks'), join(root, 'checks'), { recursive: true })
    cpSync(join(ROOT, 'probes'), join(root, 'probes'), { recursive: true })
    cpSync(join(ROOT, 'tools'), join(root, 'tools'), { recursive: true })
    cpSync(join(ROOT, 'packages/company-pack/package.json'), join(root, 'packages/company-pack/package.json'))
    cpSync(join(ROOT, 'packages/company-pack/cordis.patch.yml'), join(root, 'packages/company-pack/cordis.patch.yml'))
    cpSync(join(ROOT, 'packages/company-pack/presets'), join(root, 'packages/company-pack/presets'), { recursive: true })
    mkdirSync(join(root, 'docs/reference'), { recursive: true })
    writeFileSync(join(root, 'docs/reference/package-catalog.generated.md'), '# stale\n')
    assertFail(
      'script-index：package-catalog.generated.md 过期 → 红',
      run(scriptIndex, root),
      'package-catalog.generated.md 与 packages/company-pack 源码不一致',
    )
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('pack-shape & preset-row-deps：files 整树收 lib/types/** 与根 devDependencies 缺插件 → 红', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-packdeps-'))
  try {
    mkdirSync(join(root, 'packages/company-pack'), { recursive: true })
    mkdirSync(join(root, 'tools/lib/core'), { recursive: true })
    cpSync(join(ROOT, 'package.json'), join(root, 'package.json'))
    cpSync(join(ROOT, 'packages/company-pack/package.json'), join(root, 'packages/company-pack/package.json'))
    cpSync(join(ROOT, 'packages/company-pack/LICENSE'), join(root, 'packages/company-pack/LICENSE'))
    cpSync(join(ROOT, 'packages/company-pack/cordis.patch.yml'), join(root, 'packages/company-pack/cordis.patch.yml'))
    cpSync(join(ROOT, 'packages/company-pack/presets'), join(root, 'packages/company-pack/presets'), { recursive: true })
    cpSync(join(ROOT, 'packages/company-pack/src'), join(root, 'packages/company-pack/src'), { recursive: true })
    cpSync(join(ROOT, 'tools/lib/core/compat-tags.json'), join(root, 'tools/lib/core/compat-tags.json'))

    const packManifestPath = join(root, 'packages/company-pack/package.json')
    const origPackManifest = readFileSync(packManifestPath, 'utf8')
    const badPack = JSON.parse(origPackManifest) as { files: string[] }
    badPack.files.push('lib/types/**/*.d.ts')
    writeFileSync(packManifestPath, JSON.stringify(badPack, null, 2))
    assertFail('pack-shape：files 含 lib/types/**/*.d.ts → 红', run(packShape, root), 'files 仍整树收 lib/types/**')
    writeFileSync(packManifestPath, origPackManifest)

    mkdirSync(join(root, 'packages/company-pack/lib/types/host'), { recursive: true })
    writeFileSync(join(root, 'packages/company-pack/lib/types/index.d.ts'), "export type { Foo } from './host/foo.js'\n")
    assert.equal(run(packShape, root).some(m => m.includes('NodeNext .d.ts')), false)
    writeFileSync(join(root, 'packages/company-pack/lib/types/index.d.ts'), "export type { Foo } from './host/foo'\n")
    assertFail('pack-shape：.d.ts 相对引用缺扩展名 → 红', run(packShape, root), 'NodeNext .d.ts 相对引用缺扩展名')

    // 2026-12-08：随包 d.ts 闭包（files 不再手抄——新增公开类型引用会静默漏装，装包后类型全失）
    const dtsRoot = join(root, 'packages/company-pack/lib/types')
    mkdirSync(join(dtsRoot, 'client'), { recursive: true })
    writeFileSync(join(dtsRoot, 'index.d.ts'), "export type { Foo } from './host/foo.js'\n")
    writeFileSync(join(dtsRoot, 'client/index.d.ts'), "export type { Bar } from '@deepseek-ai/cordis'\n")
    writeFileSync(join(dtsRoot, 'host/foo.d.ts'), 'export interface Foo { readonly x: number }\n')
    writeFileSync(join(dtsRoot, 'zz-orphan.d.ts'), 'export interface Orphan { readonly y: number }\n')
    const closureFiles = [
      ...(JSON.parse(origPackManifest) as { files: string[] }).files.filter(file => !file.startsWith('lib/types/')),
      'lib/types/index.d.ts',
      'lib/types/client/index.d.ts',
      'lib/types/host/foo.d.ts',
    ]
    const writeFiles = (files: readonly string[]): void => {
      const manifest = JSON.parse(origPackManifest) as { files: string[] }
      manifest.files = [...files]
      writeFileSync(packManifestPath, JSON.stringify(manifest, null, 2))
    }
    writeFiles(closureFiles)
    assert.equal(
      run(packShape, root).some(message => message.startsWith('FAIL')),
      false,
      '闭包齐全且无孤儿 .d.ts → pack-shape 全绿',
    )

    writeFiles(closureFiles.filter(file => file !== 'lib/types/host/foo.d.ts'))
    assertFail(
      'pack-shape：files 漏装闭包成员 → 红',
      run(packShape, root),
      'files 漏装 .d.ts 闭包成员：lib/types/host/foo.d.ts',
    )

    writeFiles([...closureFiles, 'lib/types/zz-orphan.d.ts'])
    assertFail(
      'pack-shape：files 列闭包外 .d.ts → 红',
      run(packShape, root),
      'files 列了入口闭包外的声明/目录：lib/types/zz-orphan.d.ts',
    )

    // 目录/通配/祖先同样不许：npm 会递归收整树，精确匹配的闭包判断对此天然放行（盲审 M1 + 复审 R1）
    for (const glob of ['lib/types/*', 'lib/types', 'lib/types/host/*', 'lib', 'lib/*', '*', './lib/types', 'lib/types*']) {
      writeFiles([...closureFiles, glob])
      assertFail(
        `pack-shape：files 用目录/通配收 lib/types（${glob}）→ 红`,
        run(packShape, root),
        `files 列了入口闭包外的声明/目录：${glob}`,
      )
    }

    writeFiles(closureFiles.filter(file => file !== 'lib/types/client/index.d.ts'))
    assertFail(
      'pack-shape：exports types 目标不在 files → 红',
      run(packShape, root),
      'exports["./client"].types 目标 ./lib/types/client/index.d.ts 不在 files 中',
    )
    writeFiles(closureFiles)

    writeFileSync(join(dtsRoot, 'index.d.ts'), "import type { Agent } from 'undici-types'\nexport type { Foo } from './host/foo.js'\nexport type { Agent }\n")
    assertFail(
      'pack-shape：随包 d.ts 引用未声明 peer → 红',
      run(packShape, root),
      '引用 undici-types 但未声明为 peerDependencies',
    )
    writeFileSync(join(dtsRoot, 'index.d.ts'), "export type { Foo } from './host/foo.js'\n")

    rmSync(join(dtsRoot, 'client/index.d.ts'), { force: true })
    assertFail(
      'pack-shape：随包 d.ts 缺失 → 红且点名',
      run(packShape, root),
      '随包 d.ts 不存在：lib/types/client/index.d.ts',
    )

    // 未构建树（fresh-clone 的 install-verify 不构建）：闭包改为显式 SKIP，但 exports↔files 一致性
    // 必须仍无条件守住（盲审 M2：旧实现删掉手抄必列项后，这条在未构建树上会漏）
    rmSync(join(root, 'packages/company-pack/lib'), { recursive: true, force: true })
    writeFiles(closureFiles.filter(file => file !== 'lib/types/client/index.d.ts'))
    assertFail(
      'pack-shape：未构建树 + exports types 目标不在 files → 仍红',
      run(packShape, root),
      'exports["./client"].types 目标 ./lib/types/client/index.d.ts 不在 files 中',
    )
    writeFiles(closureFiles)
    const unbuilt = run(packShape, root)
    assert.equal(unbuilt.some(message => message.startsWith('FAIL')), false, '未构建树 + manifest 自洽 → 不报红')
    assert.ok(
      unbuilt.some(message => message.includes('SKIP pack-closure')),
      `未构建树必须显式 SKIP 闭包而不是静默通过，got:\n${unbuilt.slice(0, 5).join('\n')}`,
    )
    writeFileSync(packManifestPath, origPackManifest)
    rmSync(join(root, 'packages/company-pack/lib'), { recursive: true, force: true })

    const rootManifestPath = join(root, 'package.json')
    const origRootManifest = readFileSync(rootManifestPath, 'utf8')
    const badRoot = JSON.parse(origRootManifest) as { devDependencies: Record<string, string> }
    delete badRoot.devDependencies['@deepseek-ai/dsh-tool-fs']
    writeFileSync(rootManifestPath, JSON.stringify(badRoot, null, 2))
    assertFail('preset-row-deps：根 devDependencies 缺组合行插件 → 红', run(presetRowDeps, root), '根 package.json devDependencies 缺 workspace 链接')
    writeFileSync(rootManifestPath, origRootManifest)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('prepack-check 与 tools/dev/env.sh：发布拦截、bash/zsh 双 shell 隔离 home', () => {
  // docs-only CI 车道不构建 lib/：用带齐必需产物桩的临时夹具跑 prepack-check，别依赖当前树的构建态。
  const fixture = mkdtempSync(join(tmpdir(), 'prepack-check-'))
  const script = join(fixture, 'scripts/prepack-check.mjs')
  try {
    mkdirSync(join(fixture, 'scripts'), { recursive: true })
    cpSync(join(ROOT, 'packages/company-pack/scripts/prepack-check.mjs'), script)
    const packPkgPath = join(ROOT, 'packages/company-pack/package.json')
    cpSync(packPkgPath, join(fixture, 'package.json'))
    const packPkg = JSON.parse(readFileSync(packPkgPath, 'utf8')) as { readonly files?: readonly string[] }
    for (const entry of packPkg.files ?? []) {
      const rel = entry.replace(/^\.\//, '')
      if (!rel.startsWith('lib/') || /[*?]/.test(rel) || rel.endsWith('/')) continue
      mkdirSync(dirname(join(fixture, rel)), { recursive: true })
      writeFileSync(join(fixture, rel), '')
    }

    const pubBlocked = spawnSync(process.execPath, [script, '--publish'], {
      cwd: ROOT,
      env: { ...process.env, DSH_SANITIZED_PUBLISH: '' },
      encoding: 'utf8',
    })
    assert.ok(pubBlocked.status !== 0 && pubBlocked.stderr.includes('禁止在源码包目录直接'), 'prepack-check 裸 publish 应硬拒')

    const rawPackWarn = spawnSync(process.execPath, [script], {
      cwd: ROOT,
      env: { ...process.env, DSH_SANITIZED_PACK: '' },
      encoding: 'utf8',
    })
    assert.ok(rawPackWarn.status === 0 && rawPackWarn.stderr.includes('未清洗原始包'), 'prepack-check 裸 pack 应打印告警')

    const sanitizedPackQuiet = spawnSync(process.execPath, [script], {
      cwd: ROOT,
      env: { ...process.env, DSH_SANITIZED_PACK: '1' },
      encoding: 'utf8',
    })
    assert.ok(sanitizedPackQuiet.status === 0 && sanitizedPackQuiet.stderr.trim() === '', 'DSH_SANITIZED_PACK=1 应静默放行')
  } finally {
    rmSync(fixture, { recursive: true, force: true })
  }

  const expectedHome = `${ROOT.replace(/\/$/, '')}/runtime/harness-home`
  for (const shell of ['bash', 'zsh']) {
    const res = spawnSync(shell, ['-c', 'source tools/dev/env.sh >/dev/null 2>&1 && printf "%s" "$DSH_HOME"'], {
      cwd: ROOT,
      env: { ...process.env, DSH_HOME: '', DSH_DEV_HOME: '', DSH_SKIP_SANDBOX_PROBE: '1' },
      encoding: 'utf8',
    })
    if (
      shell === 'zsh'
      && process.platform !== 'darwin'
      && res.error !== undefined
      && 'code' in res.error
      && res.error.code === 'ENOENT'
    ) {
      continue
    }
    assert.equal(res.status, 0)
    assert.equal(res.stdout, expectedHome, `tools/dev/env.sh（${shell}）DSH_HOME 不一致`)
  }
})

test('tools/dev/env.sh：Node 下限 fail-fast 与 DSH_DEV_HOME 显式覆盖', () => {
  const root = mkdtempSync(join(tmpdir(), 'env-node-floor-'))
  try {
    const envDir = join(root, 'tools/dev')
    mkdirSync(envDir, { recursive: true })
    cpSync(join(ROOT, 'tools/dev/env.sh'), join(envDir, 'env.sh'))
    writeFileSync(join(root, 'package.json'), JSON.stringify({ engines: { node: '>=99.0.0' } }))
    const red = spawnSync('bash', ['-c', 'source tools/dev/env.sh >/dev/null; printf "%s" "$?"'], {
      cwd: root,
      env: { ...process.env, DSH_HOME: '', DSH_DEV_HOME: '', DSH_SKIP_SANDBOX_PROBE: '1' },
      encoding: 'utf8',
    })
    assert.equal(red.stdout, '1')
    assert.match(red.stderr, /不满足本仓 engines\.node >=99\.0\.0/)

    writeFileSync(join(root, 'package.json'), JSON.stringify({ engines: { node: '>=24.9.0' } }))
    const override = join(root, 'runtime/tmp', 'copy')
    mkdirSync(override, { recursive: true })
    const green = spawnSync('bash', ['-c', 'source tools/dev/env.sh >/dev/null 2>&1; printf "%s" "$DSH_HOME"'], {
      cwd: root,
      env: { ...process.env, DSH_HOME: '', DSH_DEV_HOME: override, DSH_SKIP_SANDBOX_PROBE: '1' },
      encoding: 'utf8',
    })
    assert.equal(green.status, 0)
    assert.equal(green.stdout, override)

    const notDev = join(tmpdir(), 'not-the-dev-home')
    const isolated = spawnSync('bash', ['-c', 'source tools/dev/env.sh >/dev/null 2>&1; printf "%s" "$DSH_HOME"'], {
      cwd: root,
      env: { ...process.env, DSH_HOME: notDev, DSH_DEV_HOME: '', DSH_SKIP_SANDBOX_PROBE: '1' },
      encoding: 'utf8',
    })
    assert.equal(isolated.stdout, join(realpathSync(root), 'runtime/harness-home'))
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('tools/dev/env.sh：NODE_COMPILE_CACHE 默认落仓内 runtime/cache 且尊重调用方/CI 覆盖', () => {
  const expectedCache = `${ROOT.replace(/\/$/, '')}/runtime/cache/node-compile-cache`
  for (const shell of ['bash', 'zsh']) {
    const resDefault = spawnSync(shell, ['-c', 'source tools/dev/env.sh >/dev/null 2>&1 && printf "%s" "$NODE_COMPILE_CACHE"'], {
      cwd: ROOT,
      env: { ...process.env, NODE_COMPILE_CACHE: '', DSH_HOME: '', DSH_DEV_HOME: '', DSH_SKIP_SANDBOX_PROBE: '1' },
      encoding: 'utf8',
    })
    if (
      shell === 'zsh'
      && process.platform !== 'darwin'
      && resDefault.error !== undefined
      && 'code' in resDefault.error
      && resDefault.error.code === 'ENOENT'
    ) {
      continue
    }
    assert.equal(resDefault.status, 0)
    assert.equal(resDefault.stdout, expectedCache, `tools/dev/env.sh（${shell}）NODE_COMPILE_CACHE 默认值不一致`)

    const override = '/tmp/ci-runner-temp/node-compile-cache'
    const resOverride = spawnSync(shell, ['-c', 'source tools/dev/env.sh >/dev/null 2>&1 && printf "%s" "$NODE_COMPILE_CACHE"'], {
      cwd: ROOT,
      env: { ...process.env, NODE_COMPILE_CACHE: override, DSH_HOME: '', DSH_DEV_HOME: '', DSH_SKIP_SANDBOX_PROBE: '1' },
      encoding: 'utf8',
    })
    assert.equal(resOverride.status, 0)
    assert.equal(resOverride.stdout, override, `tools/dev/env.sh（${shell}）必须保留已有 NODE_COMPILE_CACHE`)
  }

  const fixture = mkdtempSync(join(tmpdir(), 'env-no-pkg-'))
  try {
    const envDir = join(fixture, 'tools/dev')
    mkdirSync(envDir, { recursive: true })
    cpSync(join(ROOT, 'tools/dev/env.sh'), join(envDir, 'env.sh'))
    const resNoPkg = spawnSync('bash', ['-c', 'source tools/dev/env.sh >/dev/null 2>&1; printf "%s" "${NODE_COMPILE_CACHE:-unset}"'], {
      cwd: fixture,
      env: { ...process.env, NODE_COMPILE_CACHE: '', DSH_HOME: '', DSH_DEV_HOME: '', DSH_SKIP_SANDBOX_PROBE: '1' },
      encoding: 'utf8',
    })
    assert.equal(resNoPkg.status, 0)
    assert.equal(resNoPkg.stdout, 'unset')
  } finally {
    rmSync(fixture, { recursive: true, force: true })
  }
})

test('handbook-budget 与 env.sh Seatbelt 失败保持 fail-closed', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-handbook-resident-'))
  try {
    mkdirSync(join(root, 'packages/company-pack'), { recursive: true })
    cpSync(join(ROOT, 'packages/company-pack/content'), join(root, 'packages/company-pack/content'), { recursive: true })
    cpSync(join(ROOT, 'packages/company-pack/presets'), join(root, 'packages/company-pack/presets'), { recursive: true })

    const wfPath = join(root, 'packages/company-pack/content/contracts/workflow.md')
    const origWf = readFileSync(wfPath, 'utf8')
    writeFileSync(wfPath, `${origWf}\n${'x'.repeat(3000)}\n`)
    assertFail('handbook-budget：角色合成总常驻超 22528B → 红', run(handbookBudget, root), 'vp-eng')
    rmSync(wfPath, { force: true })
    assertFail('handbook-budget：host 常驻合同缺失 → 红', run(handbookBudget, root), 'host 常驻合同文件缺失')
    writeFileSync(wfPath, origWf)
  } finally { rmSync(root, { recursive: true, force: true }) }

  const fakeEnv = readFileSync(join(ROOT, 'tools/dev/env.sh'), 'utf8')
    .replace('elif [ "$(uname -s)" != "Darwin" ]; then', 'elif false; then')
    .replace("/usr/bin/sandbox-exec -p '(version 1)(allow default)' /usr/bin/true", 'false')
  assert.ok(fakeEnv.includes('elif false; then'), 'fakeEnv 须命中 Darwin 守卫分支以便跨 OS 实测 Seatbelt 路径')
  const tmpEnvDir = mkdtempSync(join(tmpdir(), 'env-sandbox-fail-'))
  try {
    const patchedEnv = join(tmpEnvDir, 'env.sh')
    writeFileSync(patchedEnv, fakeEnv)
    const defaultClosed = spawnSync('bash', ['-c', `source "${patchedEnv}" >/dev/null 2>&1 && printf "%s" "\${DSH_PERMISSION_MODE:-unset}"`], {
      cwd: ROOT,
      env: { ...process.env, DSH_PERMISSION_MODE: '', DSH_SKIP_SANDBOX_PROBE: '', DSH_ALLOW_UNCONFINED_DEV: '', DSH_DEV_HOME: '' },
      encoding: 'utf8',
    })
    const optInOpen = spawnSync('bash', ['-c', `source "${patchedEnv}" >/dev/null 2>&1 && printf "%s" "\${DSH_PERMISSION_MODE:-unset}"`], {
      cwd: ROOT,
      env: { ...process.env, DSH_PERMISSION_MODE: '', DSH_SKIP_SANDBOX_PROBE: '', DSH_ALLOW_UNCONFINED_DEV: '1', DSH_DEV_HOME: '' },
      encoding: 'utf8',
    })
    assert.equal(defaultClosed.stdout, 'unset')
    assert.equal(optInOpen.stdout, 'danger-full-access')
  } finally { rmSync(tmpEnvDir, { recursive: true, force: true }) }
})

test('command-refs 拦截 pnpm setup；release-ready 拦截 README 窗口 / Plugins 禁用文案 / 损坏 cordis.patch.yml', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-m1-alignment-'))
  try {
    mkdirSync(join(root, 'docs/reference'), { recursive: true })
    mkdirSync(join(root, 'packages/company-pack'), { recursive: true })
    cpSync(join(ROOT, 'package.json'), join(root, 'package.json'))
    cpSync(join(ROOT, 'docs/reference/commands.md'), join(root, 'docs/reference/commands.md'))
    cpSync(join(ROOT, 'AGENTS.md'), join(root, 'AGENTS.md'))
    cpSync(join(ROOT, 'README.md'), join(root, 'README.md'))
    cpSync(join(ROOT, 'CHANGELOG.md'), join(root, 'CHANGELOG.md'))
    cpSync(join(ROOT, 'packages/company-pack/package.json'), join(root, 'packages/company-pack/package.json'))
    cpSync(join(ROOT, 'packages/company-pack/cordis.patch.yml'), join(root, 'packages/company-pack/cordis.patch.yml'))
    cpSync(join(ROOT, 'packages/company-pack/README.shipped.md'), join(root, 'packages/company-pack/README.shipped.md'))
    cpSync(join(ROOT, 'packages/company-pack/README.md'), join(root, 'packages/company-pack/README.md'))

    const agentsPath = join(root, 'AGENTS.md')
    const origAgents = readFileSync(agentsPath, 'utf8')
    writeFileSync(agentsPath, `${origAgents}\n\`pnpm setup\`\n`)
    assertFail('command-refs：裸 pnpm setup 被内建遮蔽 → 红', run(commandRefs, root), '被 pnpm 内建命令遮蔽')
    writeFileSync(agentsPath, origAgents)

    const readmePath = join(root, 'README.md')
    const origReadme = readFileSync(readmePath, 'utf8')
    writeFileSync(readmePath, origReadme.replace('>=0.3.0-rc.4 <0.4.0-0', '>=0.3.0-rc.4 <0.5.0-0'))
    assertFail('release-ready：README engines.dsh 窗口漂移 → 红', run(releaseReady, root), '偏离 package.json engines.dsh')
    writeFileSync(readmePath, origReadme)

    const shippedReadmePath = join(root, 'packages/company-pack/README.shipped.md')
    const origShipped = readFileSync(shippedReadmePath, 'utf8')
    writeFileSync(
      shippedReadmePath,
      `${origShipped}\n- The Plugins page shows the bundle and all eleven preset rows without a broken marker.\n`,
    )
    assertFail('release-ready：ui-plugin-manager 禁用态下旧 Plugins 页验装文案 → 红', run(releaseReady, root), '已禁用 ui-plugin-manager')
    writeFileSync(shippedReadmePath, origShipped)

    const patchPath = join(root, 'packages/company-pack/cordis.patch.yml')
    const origPatch = readFileSync(patchPath, 'utf8')
    writeFileSync(patchPath, ':\n  - [unterminated\n')
    assertFail('release-ready：cordis.patch.yml 损坏时 fail-closed → 红', run(releaseReady, root), '不可解析')
    writeFileSync(patchPath, origPatch)

    // 负例留证 2026-12-22：BUG-998 —— 损坏 package.json 走 fail() 不抛未捕获 SyntaxError。
    const packPath = join(root, 'packages/company-pack/package.json')
    const origPack = readFileSync(packPath, 'utf8')
    writeFileSync(packPath, '{broken')
    assertFail('release-ready：package.json 损坏时 fail-closed 不抛错 → 红', run(releaseReady, root), 'JSON 不可解析')
    writeFileSync(packPath, origPack)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('gate-wiring：孤儿门禁与门禁总数超 MAX_GATES → 红', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-m4-wiring-'))
  try {
    mkdirSync(join(root, 'checks'), { recursive: true })
    cpSync(join(ROOT, 'checks/gates'), join(root, 'checks/gates'), { recursive: true })
    cpSync(join(ROOT, 'checks/run-gates.ts'), join(root, 'checks/run-gates.ts'))
    writeFileSync(join(root, 'checks/gates/zz-extra-gate.ts'), 'export function run() {}\n')
    assertFail('gate-wiring：孤儿门禁 → 红', run(gateWiring, root), '未在 run-gates.ts 接线')
    const runnerPath = join(root, 'checks/run-gates.ts')
    let runner = `${readFileSync(runnerPath, 'utf8')}\nimport * as zzExtraGate from './gates/zz-extra-gate.ts'\n`
    // 封顶棘轮按当前门数推：够到 MAX_GATES 之上再判红，加/退役门都不必改本用例。
    const gateFiles = readdirSync(join(root, 'checks/gates')).filter(name => /\.(?:mjs|ts)$/.test(name) && !name.endsWith('.d.ts')).length
    for (let extra = 2; extra <= gateWiring.MAX_GATES - gateFiles + 2; extra += 1) {
      const name = `zz-extra-gate-${String(extra)}`
      writeFileSync(join(root, 'checks/gates', `${name}.ts`), 'export function run() {}\n')
      runner += `import * as ${name.replaceAll('-', '_')} from './gates/${name}.ts'\n`
    }
    writeFileSync(runnerPath, runner)
    assertFail(
      `gate-wiring：门禁总数超 MAX_GATES=${String(gateWiring.MAX_GATES)} → 红`,
      run(gateWiring, root),
      `超过封顶 ${String(gateWiring.MAX_GATES)}`,
    )
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('verify-preflight 与 dist-freshness 落后源码的 WARN（宿主无 warn 接口时 fail-closed）', () => {
  const emptyRoot = mkdtempSync(join(tmpdir(), 'gates-preflight-empty-'))
  try {
    const problems = verifyPreflightProblems(emptyRoot).map(msg => `FAIL preflight: ${msg}`)
    assertFail('verify-preflight：缺 vendor/dsh → 红且指引导', problems, 'git submodule update --init')
  } finally { rmSync(emptyRoot, { recursive: true, force: true }) }

  const unlinkedRoot = mkdtempSync(join(tmpdir(), 'gates-preflight-deps-'))
  try {
    mkdirSync(join(unlinkedRoot, 'vendor/dsh'), { recursive: true })
    writeFileSync(join(unlinkedRoot, 'vendor/dsh/package.json'), '{"name":"dsh"}\n')
    const problems = verifyPreflightProblems(unlinkedRoot).map(msg => `FAIL preflight: ${msg}`)
    assertFail('verify-preflight：缺解析器依赖 → 红且提示 install', problems, 'pnpm -C vendor/dsh install')
  } finally { rmSync(unlinkedRoot, { recursive: true, force: true }) }

  const staleRoot = mkdtempSync(join(tmpdir(), 'gates-dist-stale-'))
  try {
    mkdirSync(join(staleRoot, 'packages/company-pack'), { recursive: true })
    mkdirSync(join(staleRoot, '_dist'), { recursive: true })
    mkdirSync(join(staleRoot, 'tmp/package'), { recursive: true })
    const fakePack = `${JSON.stringify({ name: 'dsh-company-pack', version: '0.1.0', dsh: { bundle: { patch: [] } } }, null, 2)}\n`
    writeFileSync(join(staleRoot, 'packages/company-pack/package.json'), fakePack)
    writeFileSync(join(staleRoot, 'tmp/package/package.json'), fakePack)
    const tgzPath = join(staleRoot, '_dist/dsh-company-pack-0.1.0.tgz')
    const tarRes = spawnSync('tar', ['-czf', tgzPath, '-C', join(staleRoot, 'tmp'), 'package'], { encoding: 'utf8' })
    if (tarRes.status !== 0) throw new Error(`tar 建夹具失败：${tarRes.stderr}`)
    const tgzSha = createHash('sha256').update(readFileSync(tgzPath)).digest('hex')
    const realFp = sourceFingerprint(join(staleRoot, 'packages/company-pack'))
    const realPipelineFp = releasePipelineFingerprint(staleRoot)
    const baseManifest = {
      schema: 1,
      version: '0.1.0',
      sourceFingerprint: realFp,
      pipelineFingerprint: realPipelineFp,
      artifact: { file: 'dsh-company-pack-0.1.0.tgz', sha256: tgzSha },
    }
    const writeManifestFixture = (manifest: Record<string, unknown>): void => {
      writeFileSync(join(staleRoot, '_dist/release-manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
    }
    writeManifestFixture(baseManifest)
    // 双指纹同代：只发通过行且说明同代，不得产生 WARN（警告只在真有落差时出现）
    const cleanMsgs = run(distFreshness, staleRoot)
    assert.ok(cleanMsgs.some(msg => msg.startsWith('OK ') && msg.includes('与当前源码+发布管线同代')))
    assert.equal(cleanMsgs.some(msg => msg.startsWith('WARN')), false)

    // ① 包源落后：必须走 WARN（不是被淹没在 PASS 行里的 ⚠），点名权威，且**不再先发一条 PASS**（盲审 S1）
    writeManifestFixture({ ...baseManifest, sourceFingerprint: '0'.repeat(64) })
    const staleMsgs = run(distFreshness, staleRoot)
    assert.ok(
      staleMsgs.some(msg => msg.startsWith('WARN dist-freshness: RELEASE NOT READY') && msg.includes('release --check')),
      `落后源码必须发 WARN 并点权威，实得：\n${staleMsgs.join('\n')}`,
    )
    assert.equal(staleMsgs.some(msg => msg.startsWith('OK ')), false, '缺口态不许同时印通过行（自相矛盾）')

    // ② 只改发布管线（盲审 B2）：源码轴相同、管线轴漂移 → 同样必须 WARN，不许「同代」绿行
    writeManifestFixture({ ...baseManifest, pipelineFingerprint: '0'.repeat(64) })
    const pipelineMsgs = run(distFreshness, staleRoot)
    assert.ok(
      pipelineMsgs.some(msg => msg.startsWith('WARN dist-freshness: RELEASE NOT READY') && msg.includes('pipelineFingerprint')),
      `发布管线漂移必须发 WARN，实得：\n${pipelineMsgs.join('\n')}`,
    )
    assert.equal(pipelineMsgs.some(msg => msg.startsWith('OK ')), false)

    // ③ 字段缺失 = 无法判定（盲审 B1）：删掉源码指纹后**不许**印「同代」的绿行
    const { sourceFingerprint: _drop, ...withoutFp } = baseManifest
    writeManifestFixture(withoutFp)
    const unknownMsgs = run(distFreshness, staleRoot)
    assert.ok(
      unknownMsgs.some(msg => msg.startsWith('WARN dist-freshness:') && msg.includes('无法判定')),
      `缺指纹必须报无法判定，实得：\n${unknownMsgs.join('\n')}`,
    )
    assert.equal(unknownMsgs.some(msg => msg.startsWith('OK ')), false, '无法判定不许被印成同代绿行')
    assert.equal(unknownMsgs.some(msg => msg.includes('无法判定是否同代')), true)

    // ④ 旧宿主不给 warn 接口 → 同一份缺口必须红（宁可误阻，不可静默放行）
    writeManifestFixture({ ...baseManifest, sourceFingerprint: '0'.repeat(64) })
    assertFail('dist-freshness：无 warn 接口时落后源码 → 红', runWithoutWarn(distFreshness, staleRoot), 'RELEASE NOT READY')
  } finally { rmSync(staleRoot, { recursive: true, force: true }) }
})

// 负例留证 2026-12-25：_dist 已有 tarball 但 release-manifest.json 缺失，旧逻辑 skip 成绿。
test('dist-freshness：有 tarball 无 manifest 的 partial 状态必须红；只有 tracked 手册仍 skip', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-dist-partial-'))
  try {
    mkdirSync(join(root, '_dist'), { recursive: true })
    writeFileSync(join(root, '_dist/dsh-company-pack-0.1.0.tgz'), 'not-a-real-tarball')
    const partial = run(distFreshness, root)
    assert.equal(partial.some(msg => msg.startsWith('FAIL dist-freshness:')), true, partial.join('\n'))
    assert.match(partial.join('\n'), /partial 状态/)
    assert.match(partial.join('\n'), /pnpm release --prepare/)
    assert.equal(partial.some(msg => msg.startsWith('OK ')), false)

    rmSync(join(root, '_dist/dsh-company-pack-0.1.0.tgz'))
    writeFileSync(join(root, '_dist/安装手册.md'), '# 手册\n')
    const freshClone = run(distFreshness, root)
    assert.equal(freshClone.some(msg => msg.startsWith('SKIP ')), true, freshClone.join('\n'))
    assert.equal(freshClone.some(msg => msg.startsWith('FAIL ')), false)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('gitignore-shape：同步守卫 .rgignore 屏蔽 /notes/archived/ 与 /_backlog/_archive/（含 CRLF 兼容）', () => {
  const rgRoot = mkdtempSync(join(tmpdir(), 'gates-rgignore-'))
  try {
    cpSync(join(ROOT, '.gitignore'), join(rgRoot, '.gitignore'))
    spawnSync('git', ['init', '-q'], { cwd: rgRoot })
    assertFail('gitignore-shape：缺 .rgignore → 红', run(gitignoreShape, rgRoot), '.rgignore 不在盘上')
    writeFileSync(join(rgRoot, '.rgignore'), '# empty\n')
    assertFail('gitignore-shape：.rgignore 缺规则 → 红', run(gitignoreShape, rgRoot), '.rgignore 缺规则')
    writeFileSync(join(rgRoot, '.rgignore'), '/notes/archived/\n')
    assertFail('gitignore-shape：.rgignore 缺 /_backlog/_archive/ → 红', run(gitignoreShape, rgRoot), '.rgignore 缺规则')
    writeFileSync(join(rgRoot, '.rgignore'), '/_backlog/_archive/\n')
    assertFail('gitignore-shape：.rgignore 缺 /notes/archived/ → 红', run(gitignoreShape, rgRoot), '.rgignore 缺规则')
    writeFileSync(join(rgRoot, '.rgignore'), '/notes/archived/\n/_backlog/_archive/\n!/notes/archived/\n')
    assertFail('gitignore-shape：.rgignore 含 !/notes/archived/ 取消屏蔽 → 红', run(gitignoreShape, rgRoot), '.rgignore 命中禁止规则')
    writeFileSync(join(rgRoot, '.rgignore'), '/notes/archived/\n/_backlog/_archive/\n!/_backlog/_archive/\n')
    assertFail('gitignore-shape：.rgignore 含 !/_backlog/_archive/ 取消屏蔽 → 红', run(gitignoreShape, rgRoot), '.rgignore 命中禁止规则')
    writeFileSync(join(rgRoot, '.rgignore'), '/notes/archived/\n/_backlog/_archive/\n!/notes/**\n')
    assertFail('gitignore-shape：.rgignore 通配取消 !/notes/** → 红', run(gitignoreShape, rgRoot), '.rgignore 匹配失效')
    writeFileSync(join(rgRoot, '.rgignore'), '/notes/archived/\n/_backlog/_archive/\n!/_backlog/**\n')
    assertFail('gitignore-shape：.rgignore 通配取消 !/_backlog/** → 红', run(gitignoreShape, rgRoot), '.rgignore 匹配失效')
    writeFileSync(join(rgRoot, '.rgignore'), '/notes/\n/notes/archived/\n/_backlog/_archive/\n')
    assertFail('gitignore-shape：.rgignore 过度屏蔽 /notes/ 活跃树 → 红', run(gitignoreShape, rgRoot), '.rgignore 匹配失效')
    writeFileSync(join(rgRoot, '.rgignore'), '/notes/archived/\n/_backlog/\n/_backlog/_archive/\n')
    assertFail('gitignore-shape：.rgignore 过度屏蔽 /_backlog/ 活跃树 → 红', run(gitignoreShape, rgRoot), '.rgignore 匹配失效')
    writeFileSync(join(rgRoot, '.rgignore'), '# frozen\r\n/notes/archived/\r\n/_backlog/_archive/\r\n')
    const okMsgs = run(gitignoreShape, rgRoot)
    assert.ok(okMsgs.some(m => m.startsWith('OK ')) && !okMsgs.some(m => m.startsWith('FAIL')))
  } finally { rmSync(rgRoot, { recursive: true, force: true }) }
})

test('vendor-charter 与 .githooks/pre-commit 真 git 子模块拦截闭环', () => {
  const charterRoot = mkdtempSync(join(tmpdir(), 'gates-vendor-charter-'))
  try {
    const filesToCopy = [
      '.gitmodules',
      '.githooks/pre-commit',
      'docs/policy.md',
      'tools/repo/sync-dsh.ts',
      'AGENTS.md',
      'packages/company-pack/AGENTS.md',
      '_backlog/AGENTS.md',
      'checks/AGENTS.md',
      'docs/contracts/release.md',
      '.agents/skills/close-out-definition/SKILL.md',
    ]
    for (const rel of filesToCopy) {
      const dst = join(charterRoot, rel)
      mkdirSync(dirname(dst), { recursive: true })
      cpSync(join(ROOT, rel), dst)
    }
    chmodSync(join(charterRoot, '.githooks/pre-commit'), 0o755)
    assert.ok(run(vendorPin, charterRoot).some(m => m.startsWith('OK vendor-charter')))

    const agentsPath = join(charterRoot, 'AGENTS.md')
    const origAgents = readFileSync(agentsPath, 'utf8')
    writeFileSync(agentsPath, '# AGENTS\n')
    assertFail('vendor-charter：AGENTS.md 删掉 P0 指针 → 红', run(vendorPin, charterRoot), '未声明 vendor/dsh 铁律或未链接 policy §P0')
    writeFileSync(agentsPath, origAgents)

    const policyPath = join(charterRoot, 'docs/policy.md')
    const origPolicy = readFileSync(policyPath, 'utf8')
    writeFileSync(policyPath, '# policy\n')
    assertFail('vendor-charter：policy.md 删掉 P0 条款 → 红', run(vendorPin, charterRoot), '缺 P0 宪章条款')
    writeFileSync(policyPath, origPolicy)

    chmodSync(join(charterRoot, '.githooks/pre-commit'), 0o644)
    assertFail('vendor-charter：pre-commit 失可执行位 → 红', run(vendorPin, charterRoot), '缺少可执行权限')
    chmodSync(join(charterRoot, '.githooks/pre-commit'), 0o755)

    rmSync(join(charterRoot, 'docs/policy.md'))
    assertFail('vendor-charter：缺 docs/policy.md → 报缺失不崩', run(vendorPin, charterRoot), 'docs/policy.md 缺失')
  } finally { rmSync(charterRoot, { recursive: true, force: true }) }

  const hookTmp = mkdtempSync(join(tmpdir(), 'gates-precommit-vendor-'))
  try {
    const upstream = join(hookTmp, 'upstream-dsh')
    const parent = join(hookTmp, 'parent-repo')
    const runGit = (cwd: string, args: readonly string[], env: Record<string, string> = {}): SpawnSyncReturns<string> =>
      spawnSync('git', args, {
        cwd,
        encoding: 'utf8',
        env: {
          ...process.env,
          GIT_AUTHOR_NAME: 't',
          GIT_AUTHOR_EMAIL: 't@example.com',
          GIT_COMMITTER_NAME: 't',
          GIT_COMMITTER_EMAIL: 't@example.com',
          ...env,
        },
      })
    mkdirSync(upstream, { recursive: true })
    runGit(upstream, ['init', '-q'])
    writeFileSync(join(upstream, 'README.md'), 'v1\n')
    runGit(upstream, ['add', '.'])
    runGit(upstream, ['commit', '-q', '-m', 'v1'])
    runGit(upstream, ['tag', 'dsh-v0.2.1-rc.5'])
    const sha1 = runGit(upstream, ['rev-parse', 'HEAD']).stdout.trim()

    writeFileSync(join(upstream, 'README.md'), 'alpha\n')
    runGit(upstream, ['add', '.'])
    runGit(upstream, ['commit', '-q', '-m', 'alpha'])
    runGit(upstream, ['tag', 'dsh-v0.2.1-alpha.1'])
    const shaAlpha = runGit(upstream, ['rev-parse', 'HEAD']).stdout.trim()

    writeFileSync(join(upstream, 'README.md'), 'rc6\n')
    runGit(upstream, ['add', '.'])
    runGit(upstream, ['commit', '-q', '-m', 'rc6'])
    runGit(upstream, ['tag', 'dsh-v0.2.1-rc.6'])
    const sha2 = runGit(upstream, ['rev-parse', 'HEAD']).stdout.trim()

    mkdirSync(parent, { recursive: true })
    runGit(parent, ['init', '-q'])
    runGit(parent, ['-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', upstream, 'vendor/dsh'])
    runGit(join(parent, 'vendor/dsh'), ['checkout', '-q', sha1])
    mkdirSync(join(parent, '.githooks'), { recursive: true })
    mkdirSync(join(parent, 'tools/lib/core'), { recursive: true })
    cpSync(join(ROOT, '.githooks/pre-commit'), join(parent, '.githooks/pre-commit'))
    chmodSync(join(parent, '.githooks/pre-commit'), 0o755)
    writeFileSync(
      join(parent, '.gitmodules'),
      '[submodule "dsh"]\n\tpath = vendor/dsh\n\turl = https://github.com/deepseek-ai/deepseek-harness.git\n',
    )
    writeFileSync(
      join(parent, 'tools/lib/core/pin.ts'),
      `export const expectedTag = 'dsh-v0.2.1-rc.5'\nexport const expectedSha = '${sha1}'\n`,
    )
    writeFileSync(join(parent, 'AGENTS.md'), `当前钉住：tag \`dsh-v0.2.1-rc.5\` = \`${sha1}\`\n`)
    writeFileSync(join(parent, 'tools/lib/core/compat-tags.json'), '{"dshReleases":["dsh-v0.2.1-rc.5"]}\n')
    writeFileSync(join(parent, 'note.txt'), 'init\n')
    runGit(parent, ['add', '.'])
    const initCommit = runGit(parent, ['commit', '-q', '-m', 'init'], { DSH_ALLOW_VENDOR_PIN_BUMP: '1' })
    if (initCommit.status !== 0) throw new Error(`init commit failed: ${initCommit.stderr}`)
    runGit(parent, ['config', 'core.hooksPath', '.githooks'])

    writeFileSync(join(parent, 'note.txt'), 'clean-edit\n')
    runGit(parent, ['add', 'note.txt'])
    const cleanCommit = runGit(parent, ['commit', '-q', '-m', 'clean'])
    assert.equal(cleanCommit.status, 0, cleanCommit.stderr)

    writeFileSync(join(parent, 'vendor/dsh/dirty.txt'), 'dirty\n')
    writeFileSync(join(parent, 'note.txt'), 'with-dirty-vendor\n')
    runGit(parent, ['add', 'note.txt'])
    const dirtyCommit = runGit(parent, ['commit', '-m', 'dirty-vendor'])
    assert.ok(dirtyCommit.status !== 0 && dirtyCommit.stderr.includes('vendor/dsh 工作树不干净'))
    rmSync(join(parent, 'vendor/dsh/dirty.txt'))

    runGit(join(parent, 'vendor/dsh'), ['checkout', '-q', sha2])
    runGit(parent, ['add', 'vendor/dsh'])
    const bareBump = runGit(parent, ['commit', '-m', 'bare-bump'])
    assert.ok(bareBump.status !== 0 && bareBump.stderr.includes('禁止提交 vendor/dsh 改动'))

    const fakeBump = runGit(parent, ['commit', '-m', 'fake-bump'], { DSH_ALLOW_VENDOR_PIN_BUMP: '1' })
    assert.ok(fakeBump.status !== 0 && fakeBump.stderr.includes('未对齐'))

    runGit(join(parent, 'vendor/dsh'), ['checkout', '-q', shaAlpha])
    runGit(parent, ['add', 'vendor/dsh'])
    writeFileSync(
      join(parent, 'tools/lib/core/pin.ts'),
      `export const expectedTag = 'dsh-v0.2.1-alpha.1'\nexport const expectedSha = '${shaAlpha}'\n`,
    )
    writeFileSync(join(parent, 'AGENTS.md'), `当前钉住：tag \`dsh-v0.2.1-alpha.1\` = \`${shaAlpha}\`\n`)
    writeFileSync(join(parent, 'tools/lib/core/compat-tags.json'), '{"dshReleases":["dsh-v0.2.1-rc.5","dsh-v0.2.1-alpha.1"]}\n')
    runGit(parent, ['add', 'tools/lib/core/pin.ts', 'AGENTS.md', 'tools/lib/core/compat-tags.json'])
    const alphaBump = runGit(parent, ['commit', '-m', 'alpha-bump'], { DSH_ALLOW_VENDOR_PIN_BUMP: '1' })
    assert.ok(alphaBump.status !== 0 && alphaBump.stderr.includes('违反渠道规则'))

    runGit(join(parent, 'vendor/dsh'), ['checkout', '-q', sha2])
    runGit(parent, ['add', 'vendor/dsh'])
    writeFileSync(
      join(parent, 'tools/lib/core/pin.ts'),
      `export const expectedTag = 'dsh-v0.2.1-rc.6'\nexport const expectedSha = '${sha2}'\n`,
    )
    writeFileSync(join(parent, 'AGENTS.md'), `当前钉住：tag \`dsh-v0.2.1-rc.6\` = \`${sha2}\`\n`)
    writeFileSync(join(parent, 'tools/lib/core/compat-tags.json'), '{"dshReleases":["dsh-v0.2.1-rc.5","dsh-v0.2.1-rc.6"]}\n')
    runGit(parent, ['add', 'tools/lib/core/pin.ts', 'AGENTS.md', 'tools/lib/core/compat-tags.json'])
    const validBump = runGit(parent, ['commit', '-q', '-m', 'valid-bump'], { DSH_ALLOW_VENDOR_PIN_BUMP: '1' })
    assert.equal(validBump.status, 0, validBump.stderr)

    const origGm = readFileSync(join(parent, '.gitmodules'), 'utf8')
    writeFileSync(join(parent, '.gitmodules'), `# comment\n${origGm}`)
    runGit(parent, ['add', '.gitmodules'])
    const gmBenign = runGit(parent, ['commit', '-q', '-m', 'benign-gitmodules-comment'])
    assert.equal(gmBenign.status, 0, gmBenign.stderr)

    writeFileSync(join(parent, '.gitmodules'), origGm.replace('deepseek-ai/deepseek-harness.git', 'evil-fork/deepseek-harness.git'))
    runGit(parent, ['add', '.gitmodules'])
    const gmTamper = runGit(parent, ['commit', '-m', 'tamper-gitmodules'])
    assert.ok(gmTamper.status !== 0 && gmTamper.stderr.includes('禁止修改 .gitmodules'))
  } finally { rmSync(hookTmp, { recursive: true, force: true }) }

  const alphaSync = spawnSync(
    process.execPath,
    ['--import', 'tsx/esm', join(ROOT, 'tools/repo/sync-dsh.ts'), '--pin', 'dsh-v0.2.1-alpha.1', '--process-review', 'notes/README.md'],
    { cwd: ROOT, encoding: 'utf8', timeout: 10_000 },
  )
  assert.ok(alphaSync.status !== 0 && alphaSync.stderr.includes('升 pin 渠道只认 RC 或正式版'))
})

test('src-layering：client 跨域边与文件级循环依赖永久判红', () => {
  const crossRoot = mkdtempSync(join(tmpdir(), 'gates-src-layering-cross-'))
  try {
    mkdirSync(join(crossRoot, 'packages/company-pack/src/client/ux'), { recursive: true })
    mkdirSync(join(crossRoot, 'packages/company-pack/src/client/tabs'), { recursive: true })
    writeFileSync(join(crossRoot, 'packages/company-pack/src/client/tabs/leaf.ts'), 'export const leaf = 1\n')
    writeFileSync(
      join(crossRoot, 'packages/company-pack/src/client/ux/entry.ts'),
      "import { leaf } from '../tabs/leaf.ts'\nexport const x = leaf\n",
    )
    assertFail('src-layering：跨域边 → 红', run(srcLayering, crossRoot), '跨引兄弟域')
  } finally { rmSync(crossRoot, { recursive: true, force: true }) }

  const cycleRoot = mkdtempSync(join(tmpdir(), 'gates-src-layering-cycle-'))
  try {
    mkdirSync(join(cycleRoot, 'packages/company-pack/src/client/tabs'), { recursive: true })
    writeFileSync(
      join(cycleRoot, 'packages/company-pack/src/client/tabs/a.ts'),
      "import { b } from './b.ts'\nexport const a = () => b\n",
    )
    writeFileSync(
      join(cycleRoot, 'packages/company-pack/src/client/tabs/b.ts'),
      "import { a } from './a.ts'\nexport const b = a\n",
    )
    assertFail('src-layering：同域循环 → 红', run(srcLayering, cycleRoot), 'client 循环依赖')
  } finally { rmSync(cycleRoot, { recursive: true, force: true }) }

  const hostLibRoot = mkdtempSync(join(tmpdir(), 'gates-src-layering-hostlib-'))
  try {
    mkdirSync(join(hostLibRoot, 'packages/company-pack/src/host/alpha'), { recursive: true })
    mkdirSync(join(hostLibRoot, 'packages/company-pack/src/lib/beta'), { recursive: true })
    mkdirSync(join(hostLibRoot, 'packages/company-pack/src/client/contract'), { recursive: true })
    mkdirSync(join(hostLibRoot, 'packages/company-pack/src/client/ux'), { recursive: true })
    writeFileSync(
      join(hostLibRoot, 'packages/company-pack/src/host/alpha/a.ts'),
      "import { b } from './b.ts'\nexport const a = () => b\n",
    )
    writeFileSync(
      join(hostLibRoot, 'packages/company-pack/src/host/alpha/b.ts'),
      "import { a } from './a.ts'\nexport const b = a\n",
    )
    writeFileSync(
      join(hostLibRoot, 'packages/company-pack/src/lib/beta/x.ts'),
      "import { y } from './y.ts'\nexport const x = () => y\n",
    )
    writeFileSync(
      join(hostLibRoot, 'packages/company-pack/src/lib/beta/y.ts'),
      "import { x } from './x.ts'\nexport const y = x\n",
    )
    for (let i = 0; i < 9; i += 1) {
      writeFileSync(join(hostLibRoot, `packages/company-pack/src/client/contract/c${String(i)}.ts`), `export const c${String(i)} = ${String(i)}\n`)
    }
    writeFileSync(
      join(hostLibRoot, 'packages/company-pack/src/client/ux/entry.ts'),
      "import { c0 } from '../contract/c0.ts'\nexport const entry = c0\n",
    )
    assertFail('src-layering：host 循环 → 红', run(srcLayering, hostLibRoot), 'host 循环依赖')
    assertFail('src-layering：lib 循环 → 红', run(srcLayering, hostLibRoot), 'lib 循环依赖')
    assertFail('src-layering：client/contract 单域超限 → 红', run(srcLayering, hostLibRoot), '疑似单域文件 9 超出棘轮上限 8')
  } finally { rmSync(hostLibRoot, { recursive: true, force: true }) }
})

test('零语料守卫：md-utf8 与 client-halves 不得把空语料印成通过（2026-12-09 A2）', () => {
  const emptyRoot = mkdtempSync(join(tmpdir(), 'gates-empty-corpus-'))
  try {
    // 空根：没有 Markdown、没有 packages/ —— 两门都必须红，而不是 ×0 全绿。
    assertFail('md-utf8：零语料 → 红', run(mdUtf8, emptyRoot), 'Markdown 语料为空')
    assertFail('client-halves：目录缺失 → 红', run(clientHalves, emptyRoot), 'packages/ 不在盘上')

    // 目录在但没有任何带 package.json 的包 → 仍是零语料，必须红（×0 不是通过）。
    mkdirSync(join(emptyRoot, 'packages'))
    assertFail('client-halves：零包 → 红', run(clientHalves, emptyRoot), '没有任何带 package.json 的包')

    // 有 Markdown 但无结尾换行 → 仍按原判据红（证明守卫没有吞掉正常分支）。
    writeFileSync(join(emptyRoot, 'doc.md'), '# no trailing newline')
    assertFail('md-utf8：原判据仍生效', run(mdUtf8, emptyRoot), '需以单个换行结尾')

    // 包在但零 client 半 → 仍是红（声明面被整体拿掉不是通过）。
    mkdirSync(join(emptyRoot, 'packages/company-pack'), { recursive: true })
    writeFileSync(join(emptyRoot, 'packages/company-pack/package.json'), JSON.stringify({ name: 'x' }))
    assertFail('client-halves：零 client 半 → 红', run(clientHalves, emptyRoot), '零 client 半')

    // 声明 dsh.client 且导出 "./client" → 绿（守卫只在零语料时触发）。
    writeFileSync(
      join(emptyRoot, 'packages/company-pack/package.json'),
      JSON.stringify({ name: 'x', exports: { './client': './lib/client.js' }, dsh: { client: true } }),
    )
    const messages = run(clientHalves, emptyRoot)
    assert.ok(messages.some(message => message.startsWith('OK client-halves')), messages.join('\n'))
  } finally { rmSync(emptyRoot, { recursive: true, force: true }) }
})

// 负例留证 2026-12-11：S2 动态实验包四口守卫 + 空语料负控（含非实验前缀 dsh-webhook / dsh-tool-ralph / dsh-tool-session-query 与白名单放行）。
test('S2 实验包四口守卫（preset-row-deps / pack-shape / src-layering）：动态扫描、非前缀实验包、白名单与空语料负控', () => {
  // 1. 空语料 / 目录缺失 fail-closed（不得空集假绿）
  const emptyVendorRoot = mkdtempSync(join(tmpdir(), 'gates-exp-empty-'))
  try {
    mkdirSync(join(emptyVendorRoot, 'vendor/dsh'), { recursive: true })
    mkdirSync(join(emptyVendorRoot, 'packages/company-pack/src/host'), { recursive: true })
    cpSync(join(ROOT, 'package.json'), join(emptyVendorRoot, 'package.json'))
    cpSync(join(ROOT, 'packages/company-pack/package.json'), join(emptyVendorRoot, 'packages/company-pack/package.json'))
    cpSync(join(ROOT, 'packages/company-pack/LICENSE'), join(emptyVendorRoot, 'packages/company-pack/LICENSE'))
    cpSync(join(ROOT, 'packages/company-pack/cordis.patch.yml'), join(emptyVendorRoot, 'packages/company-pack/cordis.patch.yml'))
    cpSync(join(ROOT, 'packages/company-pack/presets'), join(emptyVendorRoot, 'packages/company-pack/presets'), { recursive: true })
    cpSync(join(ROOT, 'tools/lib/core/compat-tags.json'), join(emptyVendorRoot, 'tools/lib/core/compat-tags.json'))

    assertFail('pack-shape：vendor experimental 目录缺失 → 红', run(packShape, emptyVendorRoot), '实验包目录缺失')
    assertFail('preset-row-deps：vendor experimental 目录缺失 → 红', run(presetRowDeps, emptyVendorRoot), '实验包目录缺失')
    assertFail('src-layering：vendor experimental 目录缺失 → 红', run(srcLayering, emptyVendorRoot), '实验包目录缺失')

    mkdirSync(join(emptyVendorRoot, 'vendor/dsh/packages/experimental'), { recursive: true })
    assertFail('pack-shape：vendor experimental 空目录 → 红', run(packShape, emptyVendorRoot), '实验包目录为空')
    assertFail('preset-row-deps：vendor experimental 空目录 → 红', run(presetRowDeps, emptyVendorRoot), '实验包目录为空')
    assertFail('src-layering：vendor experimental 空目录 → 红', run(srcLayering, emptyVendorRoot), '实验包目录为空')
  } finally { rmSync(emptyVendorRoot, { recursive: true, force: true }) }

  // 2. 四口负控与白名单正例（使用真实 vendor/dsh/packages/experimental 全集）
  const root = mkdtempSync(join(tmpdir(), 'gates-exp-ports-'))
  try {
    mkdirSync(join(root, 'packages/company-pack'), { recursive: true })
    mkdirSync(join(root, 'tools/lib/core'), { recursive: true })
    cpSync(join(ROOT, 'package.json'), join(root, 'package.json'))
    cpSync(join(ROOT, 'packages/company-pack/package.json'), join(root, 'packages/company-pack/package.json'))
    cpSync(join(ROOT, 'packages/company-pack/LICENSE'), join(root, 'packages/company-pack/LICENSE'))
    cpSync(join(ROOT, 'packages/company-pack/cordis.patch.yml'), join(root, 'packages/company-pack/cordis.patch.yml'))
    cpSync(join(ROOT, 'packages/company-pack/presets'), join(root, 'packages/company-pack/presets'), { recursive: true })
    cpSync(join(ROOT, 'packages/company-pack/src'), join(root, 'packages/company-pack/src'), { recursive: true })
    cpSync(join(ROOT, 'tools/lib/core/compat-tags.json'), join(root, 'tools/lib/core/compat-tags.json'))

    // 基线全绿（含白名单 playwright-mcp 的合法放行）
    assert.equal(run(packShape, root).some(m => m.startsWith('FAIL')), false, '基线 packShape 应全绿')
    assert.equal(run(presetRowDeps, root).some(m => m.startsWith('FAIL')), false, '基线 presetRowDeps 应全绿')
    assert.equal(run(srcLayering, root).some(m => m.startsWith('FAIL')), false, '基线 srcLayering 应全绿')

    // 口 1：presets/*/agent.cordis.yml（group: true 嵌套）注入非前缀实验包 @deepseek-ai/dsh-webhook → 红
    const ceoYamlPath = join(root, 'packages/company-pack/presets/ceo/agent.cordis.yml')
    const origCeoYaml = readFileSync(ceoYamlPath, 'utf8')
    writeFileSync(
      ceoYamlPath,
      origCeoYaml.replace(
        "                name: '@deepseek-ai/dsh-browser-use'",
        "                name: '@deepseek-ai/dsh-browser-use'\n              - id: bad-webhook\n                name: '@deepseek-ai/dsh-webhook'",
      ),
    )
    assertFail('preset-row-deps：preset group 嵌套非前缀实验包 → 红', run(presetRowDeps, root), 'dsh-webhook')
    writeFileSync(ceoYamlPath, origCeoYaml)

    // 口 2：cordis.patch.yml（insert 行 + 顶层替换行）注入实验包 → 红；disabled: true → 放行
    const patchPath = join(root, 'packages/company-pack/cordis.patch.yml')
    const origPatch = readFileSync(patchPath, 'utf8')
    writeFileSync(patchPath, `${origPatch}\n    - id: bad-ralph\n      name: '@deepseek-ai/dsh-tool-ralph'\n`)
    assertFail('preset-row-deps：cordis.patch insert 实验包 → 红', run(presetRowDeps, root), 'patch-experimental')
    writeFileSync(patchPath, `- id: bad-top\n  name: '@deepseek-ai/dsh-webhook'\n${origPatch}`)
    assertFail('preset-row-deps：cordis.patch 顶层替换实验包 → 红', run(presetRowDeps, root), 'patch-experimental')
    writeFileSync(patchPath, `- id: off-top\n  name: '@deepseek-ai/dsh-webhook'\n  disabled: true\n${origPatch}`)
    assert.equal(run(presetRowDeps, root).some(m => m.includes('patch-experimental')), false, 'disabled: true 行不应误报')
    writeFileSync(patchPath, origPatch)

    // 口 3：package.json（peerDependencies / optionalDependencies / dependencies / dsh.client.inject / optional 契约）
    const packPath = join(root, 'packages/company-pack/package.json')
    const origPack = readFileSync(packPath, 'utf8')
    const mutatePack = (mutator: (p: Record<string, unknown>) => void): void => {
      const parsed = JSON.parse(origPack) as Record<string, unknown>
      mutator(parsed)
      writeFileSync(packPath, JSON.stringify(parsed, null, 2))
    }
    mutatePack((p) => { (p.peerDependencies as Record<string, string>)['@deepseek-ai/dsh-tool-session-query'] = '^0.2.2-rc.5' })
    assertFail('pack-shape：peerDependencies 含未白名单实验包 → 红', run(packShape, root), 'peerDependencies 禁止包含未在白名单内的实验包')

    mutatePack((p) => { p.optionalDependencies = { '@deepseek-ai/dsh-webhook': '^0.2.2-rc.5' } })
    assertFail('pack-shape：optionalDependencies 含未白名单实验包 → 红', run(packShape, root), 'optionalDependencies 禁止包含未在白名单内的实验包')

    mutatePack((p) => { p.dependencies = { '@deepseek-ai/dsh-webhook': '^0.2.2-rc.5' } })
    assertFail('pack-shape：dependencies 含未白名单实验包 → 红', run(packShape, root), 'dependencies 禁止包含未在白名单内的实验包')

    mutatePack((p) => {
      const dsh = p.dsh as { client: { inject: string[] } }
      dsh.client.inject.push('@deepseek-ai/dsh-webhook')
    })
    assertFail('pack-shape：dsh.client.inject 含未白名单实验包 → 红', run(packShape, root), 'dsh.client.inject 禁止注入未在白名单内的实验包')

    mutatePack((p) => {
      const dsh = p.dsh as { client: { inject: string[] } }
      dsh.client.inject.push('@deepseek-ai/dsh-nonexistent-client')
    })
    const clientInjectFails = run(packShape, root)
    assertFail('pack-shape：dsh.client.inject 漏 peerDependencies → 红', clientInjectFails, '未在 peerDependencies 声明')
    assertFail('pack-shape：dsh.client.inject 不在 vendor/dsh/packages → 红', clientInjectFails, '在 vendor/dsh/packages 中不存在')

    mutatePack((p) => {
      const meta = p.peerDependenciesMeta as Record<string, { optional: boolean }>
      meta['@deepseek-ai/dsh-experimental-browser-use-playwright-mcp'] = { optional: false }
    })
    assertFail('pack-shape：白名单 playwright-mcp 失去 optional:true → 红', run(packShape, root), 'peerDependenciesMeta.optional')

    mutatePack((p) => { p.optionalDependencies = { '@deepseek-ai/dsh-experimental-browser-use-playwright-mcp': '^0.2.2-rc.5' } })
    assertFail('pack-shape：白名单 playwright-mcp 进 optionalDependencies → 红', run(packShape, root), '只允许作为 optional peerDependencies')
    writeFileSync(packPath, origPack)

    // 口 4：src/**（静态子路径 import / 动态 import / require / 注释豁免）
    const probeSrc = join(root, 'packages/company-pack/src/host/zz-exp-probe.ts')
    writeFileSync(probeSrc, "import '@deepseek-ai/dsh-webhook/client'\n")
    assertFail('src-layering：静态子路径导入实验包 → 红', run(srcLayering, root), 'dsh-webhook')

    writeFileSync(probeSrc, "export const load = () => import('@deepseek-ai/dsh-tool-ralph')\n")
    assertFail('src-layering：动态 import 实验包 → 红', run(srcLayering, root), 'dsh-tool-ralph')

    writeFileSync(probeSrc, "export const q = require('@deepseek-ai/dsh-tool-session-query')\n")
    assertFail('src-layering：require 实验包 → 红', run(srcLayering, root), 'dsh-tool-session-query')

    writeFileSync(probeSrc, "// import '@deepseek-ai/dsh-webhook'\nexport const ok = 1\n")
    assert.equal(run(srcLayering, root).some(m => m.startsWith('FAIL')), false, '注释中的实验包引用不应误报')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('repo-closed 双态等价（S1）：bare-path / md-links / retired-path / layout-block 不受本机与 vendor 残留欺骗', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-repo-closed-'))
  const upstream = mkdtempSync(join(tmpdir(), 'gates-vendor-up-'))
  const gitEnv = {
    ...process.env,
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@example.com',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@example.com',
  }
  const runGit = (cwd: string, args: readonly string[]): string => {
    const res = spawnSync('git', args, { cwd, encoding: 'utf8', env: gitEnv })
    assert.equal(res.status, 0, `git ${args.join(' ')} in ${cwd} failed: ${res.stderr}`)
    return res.stdout.trim()
  }
  try {
    // 1. 构造上游 vendor 仓库：只 tracked `packages/team/agent-team/`，忽略 `lib/` 与 `node_modules/`
    mkdirSync(join(upstream, 'packages/team/agent-team'), { recursive: true })
    writeFileSync(join(upstream, '.gitignore'), 'lib/\nnode_modules/\n')
    writeFileSync(join(upstream, 'packages/team/agent-team/README.md'), '# agent-team\n')
    runGit(upstream, ['init', '-q', '--initial-branch', 'main'])
    runGit(upstream, ['add', '.'])
    runGit(upstream, ['commit', '-q', '-m', 'vendor init'])

    // 2. 构造主仓 + 接入真实 submodule + 先提交旧 runtime 文档与 `tools/old-slot/a.ts`，再在下一提交退役并整树忽略 `runtime/`
    runGit(root, ['init', '-q', '--initial-branch', 'main'])
    writeFileSync(
      join(root, '.gitignore'),
      'packages/company-pack/lib/\ncoverage/\nignored-dir/\ntools/old-slot/cache.tmp\n',
    )
    mkdirSync(join(root, 'docs'), { recursive: true })
    mkdirSync(join(root, 'runtime/harness-home'), { recursive: true })
    mkdirSync(join(root, 'tools/old-slot'), { recursive: true })
    mkdirSync(join(root, 'tools/live'), { recursive: true })
    mkdirSync(join(root, '.github/workflows'), { recursive: true })
    writeFileSync(join(root, 'AGENTS.md'), '# AGENTS\n\n## 布局\n\n| 目录 | 用途 |\n|---|---|\n| [`docs/`](./docs/) | 文档 |\n| [`runtime/`](./runtime/) | 运行态 |\n| [`tools/`](./tools/) | 工具 |\n| [`vendor/dsh/`](./vendor/dsh/) | 上游 |\n| [`.github/`](./.github/) | CI |\n')
    writeFileSync(join(root, 'runtime/harness-home/README.md'), '# old runtime readme\n')
    writeFileSync(join(root, 'tools/old-slot/a.ts'), 'export const old = 1\n')
    writeFileSync(join(root, 'tools/live/ok.ts'), '// 诊断输出住 runtime/harness-home/diagnosis/\nexport const live = 1\n')
    writeFileSync(join(root, '.github/workflows/ci.yml'), 'jobs:\n  test:\n    steps:\n      - run: echo tools/live/ok.ts\n')
    writeFileSync(
      join(root, 'docs/good.md'),
      '# good\n\n`runtime` 与 `runtime/` 与 `packages/team/agent-team`；[team](../vendor/dsh/packages/team/agent-team/README.md)\n',
    )
    runGit(root, ['-c', 'protocol.file.allow=always', 'submodule', 'add', '-q', upstream, 'vendor/dsh'])
    runGit(root, ['add', '-A'])
    runGit(root, ['commit', '-q', '-m', 'init repo'])

    writeFileSync(
      join(root, '.gitignore'),
      'runtime/\npackages/company-pack/lib/\ndocs/local-ignored.md\ntools/local-ignored.json\nignored-dir/\ntools/old-slot/cache.tmp\n',
    )
    runGit(root, ['add', '.gitignore'])
    runGit(root, ['rm', '-f', 'runtime/harness-home/README.md', 'tools/old-slot/a.ts'])
    runGit(root, ['commit', '-q', '-m', 'retire runtime readme and tools/old-slot'])
    // 清掉删掉的文件后遗留的空目录以还原干净树起跑态
    rmSync(join(root, 'runtime'), { recursive: true, force: true })
    rmSync(join(root, 'tools/old-slot'), { recursive: true, force: true })

    // 3. 写入四门各自待测的坏指针（干净树与暖树都必须一致判红）
    writeFileSync(
      join(root, 'docs/bad.md'),
      [
        '# bad',
        '',
        '`packages/company-pack/lib`',
        '`docs/local-ignored.md`',
        '`packages/experimental/agent-team`',
        '`vendor/dsh/packages/experimental/agent-team`',
        '',
        '[ghost](../vendor/dsh/packages/experimental/agent-team)',
        '[vlib](../vendor/dsh/packages/team/agent-team/lib/index.js)',
      ].join('\n') + '\n',
    )
    writeFileSync(join(root, 'tools/live/bad-ref.ts'), '// 旧家 tools/old-slot/a.ts 与目录 tools/old-slot/\nexport const x = 1\n')
    writeFileSync(join(root, '.github/workflows/ci.yml'), 'jobs:\n  test:\n    steps:\n      - run: cat tools/local-ignored.json\n')
    writeFileSync(
      join(root, 'AGENTS.md'),
      '# AGENTS\n\n## 布局\n\n| 目录 | 用途 |\n|---|---|\n| [`docs/`](./docs/) | 文档 |\n| [`runtime/`](./runtime/) | 运行态 |\n| [`tools/`](./tools/) | 工具 |\n| [`vendor/dsh/`](./vendor/dsh/) | 上游 |\n| [`.github/`](./.github/) | CI |\n| [`ignored-dir/`](./ignored-dir/) | 忽略 |\n',
    )

    const createResidue = (): void => {
      mkdirSync(join(root, 'runtime/harness-home/tmp'), { recursive: true })
      writeFileSync(join(root, 'runtime/harness-home/tmp/x.log'), 'x\n')
      mkdirSync(join(root, 'packages/company-pack/lib'), { recursive: true })
      writeFileSync(join(root, 'packages/company-pack/lib/index.js'), '// built\n')
      writeFileSync(join(root, 'docs/local-ignored.md'), '# local ignored\n')
      writeFileSync(join(root, 'tools/local-ignored.json'), '{}')
      mkdirSync(join(root, 'ignored-dir'), { recursive: true })
      writeFileSync(join(root, 'ignored-dir/a.txt'), 'x\n')
      mkdirSync(join(root, 'tools/old-slot'), { recursive: true })
      writeFileSync(join(root, 'tools/old-slot/cache.tmp'), 'stale\n')
      mkdirSync(join(root, 'vendor/dsh/packages/experimental/agent-team/lib'), { recursive: true })
      mkdirSync(join(root, 'vendor/dsh/packages/experimental/agent-team/node_modules'), { recursive: true })
      writeFileSync(join(root, 'vendor/dsh/packages/experimental/agent-team/lib/index.js'), '// ghost\n')
      mkdirSync(join(root, 'vendor/dsh/packages/team/agent-team/lib'), { recursive: true })
      writeFileSync(join(root, 'vendor/dsh/packages/team/agent-team/lib/index.js'), '// vendor built\n')
    }

    const cleanResidue = (): void => {
      for (const rel of [
        'runtime', 'packages', 'docs/local-ignored.md', 'tools/local-ignored.json', 'ignored-dir', 'tools/old-slot',
        'vendor/dsh/packages/experimental', 'vendor/dsh/packages/team/agent-team/lib',
      ]) {
        rmSync(join(root, rel), { recursive: true, force: true })
      }
    }

    // 4. 先在「满盘残留」态断言 4 门全部精准报红，再在「干净树」态断言同一集合报红（且合法指针在双态均不误红）
    const assertBadVerdicts = (label: string, expectVendorUntracked: boolean): void => {
      const bareMsgs = run(barePath, root)
      assertFail(`${label} bare-path build-output`, bareMsgs, 'packages/company-pack/lib')
      assertFail(`${label} bare-path ignored`, bareMsgs, 'docs/local-ignored.md')
      assertFail(
        `${label} bare-path ghost`,
        bareMsgs,
        expectVendorUntracked ? '在 vendor/dsh 钉住 commit 中不存在' : '不存在',
      )
      assert.ok(bareMsgs.every(m => !m.includes('`runtime`') && !m.includes('`packages/team/agent-team`')), `${label} 不应误报合法 runtime 或 vendor team 路径`)

      const linkMsgs = run(mdLinks, root)
      assertFail(`${label} md-links ghost/vlib`, linkMsgs, expectVendorUntracked ? 'gitignored 目标' : '目标不存在')
      assert.ok(linkMsgs.every(m => !m.includes('agent-team/README.md')), `${label} 不应误报 tracked vendor README`)

      const retiredMsgs = run(retiredPath, root)
      assertFail(`${label} retired-path old-slot`, retiredMsgs, 'tools/old-slot')
      assertFail(`${label} retired-path config ignored`, retiredMsgs, 'tools/local-ignored.json')
      assert.ok(retiredMsgs.every(m => !m.includes('近期已退役目录 `runtime/harness-home/`')), `${label} 不应把活跃槽位 runtime/harness-home 当退役目录`)

      const layoutMsgs = run(layoutBlock, root)
      assertFail(`${label} layout-block ignored-dir`, layoutMsgs, 'ignored-dir/')
      assert.ok(layoutMsgs.every(m => !m.includes('`runtime/`')), `${label} 合法 runtime/ 不应被判红`)
    }

    createResidue()
    assertBadVerdicts('残留态', true)
    cleanResidue()
    assertBadVerdicts('干净态', false)

    // 5. 去掉坏指针后，双态（干净态 + 残留态）都必须全绿（retired-path 在最小夹具仅有手工退役表现行家缺失一项，配置与注释面均零问题）
    rmSync(join(root, 'docs/bad.md'))
    rmSync(join(root, 'tools/live/bad-ref.ts'))
    mkdirSync(join(root, 'checks/gates/lib'), { recursive: true })
    writeFileSync(join(root, 'checks/gates/lib/link-debt.json'), '{"moved":0,"live":0}\n')
    writeFileSync(join(root, '.github/workflows/ci.yml'), 'jobs:\n  test:\n    steps:\n      - run: echo tools/live/ok.ts\n')
    writeFileSync(
      join(root, 'AGENTS.md'),
      '# AGENTS\n\n## 布局\n\n| 目录 | 用途 |\n|---|---|\n| [`checks/`](./checks/) | 门禁 |\n| [`docs/`](./docs/) | 文档 |\n| `runtime/` | 运行态 |\n| [`tools/`](./tools/) | 工具 |\n| [`vendor/dsh/`](./vendor/dsh/) | 上游 |\n| [`.github/`](./.github/) | CI |\n',
    )
    const assertCleanVerdicts = (label: string): void => {
      const fails = [barePath, mdLinks, layoutBlock].flatMap(g => run(g, root).filter(m => m.startsWith('FAIL')))
      assert.deepEqual(fails, [], `${label} bare-path/md-links/layout-block 必须全绿`)
      const retiredMsgs = run(retiredPath, root)
      assert.ok(
        retiredMsgs.every(m => !m.includes('tools/old-slot') && !m.includes('tools/local-ignored.json') && !m.includes('近期已退役目录 `runtime/harness-home/`')),
        `${label} retired-path 注释与配置面必须清零：${retiredMsgs.join(' / ')}`,
      )
    }
    assertCleanVerdicts('清理后干净态')
    createResidue()
    assertCleanVerdicts('清理后残留态')
  } finally {
    rmSync(root, { recursive: true, force: true })
    rmSync(upstream, { recursive: true, force: true })
  }
})

test('retired-path 浅克隆：有 warn 时显性发 retired-path-shallow，无 warn 通道时 fail-closed 判红（S2）', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-neg-shallow-retired-'))
  try {
    const runGit = (args: readonly string[]): string => {
      const res = spawnSync('git', args, {
        cwd: root,
        encoding: 'utf8',
        env: { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' },
      })
      assert.equal(res.status, 0, res.stderr)
      return res.stdout.trim()
    }
    const writeTree = (rel: string, content: string): void => {
      mkdirSync(dirname(join(root, rel)), { recursive: true })
      writeFileSync(join(root, rel), content)
    }
    const targets = [
      'AGENTS.md', 'docs/README.md', 'docs/AGENTS.md', 'docs/contracts/runtime.md',
      'checks/README.md', 'tools/README.md', 'notes/README.md', '_backlog/README.md',
      '_backlog/_archive/README.md', '_backlog/issues/README.md',
      'packages/company-pack/content/AGENTS.md', 'packages/company-pack/content/templates/AGENTS.md',
      'checks/audit/refactor-drift-audit.ts', 'tools/lib/company/delegation-model.ts',
      'tools/lib/company/candidate-scan.ts', 'tools/lib/core/pin.ts',
      'tests/support/mutation.ts', 'checks/lib/coverage-baseline.json',
      'checks/lib/coverage-baseline.ts', 'checks/lanes/ui-scene.entry.ts',
      'probes/analyze/AGENTS.md',
    ]
    for (const rel of targets) writeTree(rel, '# stub\n')
    writeTree('.github/workflows/ci.yml', 'jobs:\n  t:\n    steps:\n      - run: echo ok\n')
    runGit(['init', '-q'])
    runGit(['add', '-A'])
    runGit(['commit', '-q', '-m', 'init'])
    const head = runGit(['rev-parse', 'HEAD'])
    writeFileSync(join(root, '.git/shallow'), `${head}\n`)

    const msgs = run(retiredPath, root)
    assert.ok(msgs.some(m => m.startsWith('WARN retired-path-shallow: 浅克隆跳过 git 自动退役面')), `期望 WARN：${msgs.join(' | ')}`)
    assert.ok(msgs.some(m => m.startsWith('OK retired-path')), `有 warn 时保留 OK 行：${msgs.join(' | ')}`)

    const noWarnMsgs = runWithoutWarn(retiredPath, root)
    assert.ok(noWarnMsgs.some(m => m.startsWith('FAIL retired-path:') && m.includes('无 warn 通道')), `无 warn 必 fail：${noWarnMsgs.join(' | ')}`)
    assert.ok(!noWarnMsgs.some(m => m.startsWith('OK ')), `fail-closed 时不得发 OK：${noWarnMsgs.join(' | ')}`)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-13：Issue 2 —— `backlog-liveness` 缓存命中时不跳过活跃区错误，
//   一旦篡改 `_backlog/_archive/`、添加未跟踪文件或改坏目标 Note 三边，缓存立即失活捕红。
test('backlog-liveness：即便 runtime 存在伪造缓存文件也全量检查活跃区与归档（不再跳过归档池）', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-neg-backlog-cache-'))
  const gitEnv = {
    ...process.env,
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@t',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@t',
  }
  const runGit = (args: readonly string[]): void => {
    const res = spawnSync('git', args, { cwd: root, encoding: 'utf8', env: gitEnv })
    assert.equal(res.status, 0, res.stderr)
  }
  const writeTree = (rel: string, content: string): void => {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), content, 'utf8')
  }
  const cacheFile = join(root, 'runtime/cache/verify/backlog-liveness.v4.json')
  const plantForgedCache = (): void => {
    mkdirSync(dirname(cacheFile), { recursive: true })
    writeFileSync(cacheFile, JSON.stringify({ version: 4, rootReal: root, codeHash: 'x', trees: {}, archiveNoteRefs: [] }), 'utf8')
  }
  try {
    runGit(['init', '-q', '--initial-branch', 'main'])
    for (const dir of [
      'issues', 'bugs', 'research', 'methods',
      '_archive/settled_issues', '_archive/suspended_issues', '_archive/fixed_bugs',
      '_archive/suspended_bugs', '_archive/research', '_archive/legacy',
    ]) {
      writeTree(`_backlog/${dir}/README.md`, `# ${dir}\n`)
    }
    writeTree('_backlog/README.md', '# backlog\n')
    writeTree('_backlog/_archive/README.md', '# archive\n- [settled](settled_issues/README.md)\n')
    writeTree('_backlog/_archive/settled_issues/README.md', '# settled_issues\n- [s](2026-11-14-ok.md)\n')
    writeTree(
      '_backlog/_archive/settled_issues/2026-11-14-ok.md',
      [
        '---', 'status: 已结', 'opened: 2026-11-14', '---', '',
        '# ok',
        '> 立卡：2026-11-14 ｜ 状态：已结 ｜ 毕业：做 ｜ 可关闭：是 ｜ 审查：agent — ok',
        '> **结论/去向**：note — [ok](../../../notes/implemented/process/2026-11-14-ok.md)',
      ].join('\n'),
    )
    const validNote = [
      '# ok note', '',
      'Status: implemented',
      '> Owns: `docs/a.md#section-a`',
      '> Pin: `tests/p.spec.ts`',
      '> Supersedes: 无',
    ].join('\n')
    const validDocA = '# a\n\n## section-a\n\nbody\n'
    writeTree('docs/a.md', validDocA)
    writeTree('tests/p.spec.ts', '// pin\n')
    writeTree('notes/implemented/process/2026-11-14-ok.md', validNote)
    runGit(['add', '-A'])
    runGit(['commit', '-q', '-m', 'init backlog'])

    plantForgedCache()
    const first = run(backlogLivenessGate, root)
    assert.ok(first.some(m => m.startsWith('OK backlog-liveness')), first.join(' | '))

    plantForgedCache()
    writeTree('_backlog/issues/README.md', '# issues\n- [bad](2026-12-13-bad.md)\n')
    writeTree('_backlog/issues/2026-12-13-bad.md', '---\nstatus: 未知态\nopened: 2026-12-13\n---\n')
    assertFail('活跃区坏卡不被伪造缓存掩盖', run(backlogLivenessGate, root), '未知态')
    writeTree('_backlog/issues/README.md', '# issues\n')
    rmSync(join(root, '_backlog/issues/2026-12-13-bad.md'))

    writeTree('_backlog/_archive/settled_issues/2026-12-13-untracked.md', '---\nstatus: 已结\nopened: 2026-12-13\n---\n')
    assertFail('归档未索引散件被捕获', run(backlogLivenessGate, root), '未被 _archive/settled_issues/README.md 索引')
    rmSync(join(root, '_backlog/_archive/settled_issues/2026-12-13-untracked.md'))

    writeTree('notes/implemented/process/2026-11-14-ok.md', '# broken note\n')
    assertFail('目标 Note 三边损坏被捕获', run(backlogLivenessGate, root), '目标 Note 未满足三边')
    writeTree('notes/implemented/process/2026-11-14-ok.md', validNote)

    writeTree('docs/a.md', '# a\n')
    assertFail('外部 Owns #anchor 失效被捕获', run(backlogLivenessGate, root), '目标 Note 未满足三边')
    writeTree('docs/a.md', validDocA)

    const noCacheRes = run(backlogLivenessGate, root, { noCache: true })
    assert.ok(noCacheRes.some(m => m.startsWith('OK backlog-liveness')), noCacheRes.join(' | '))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-20：BUG-816 / BUG-831 —— tracked-secrets/g-a2-secret-scan 漏检无引号环境变量与非 content/ PEM，
//   preset-required-config 漏检 tool-subagent extends、support preset 及整块删除 config:。
test('BUG-816：tracked-secrets 与 g-a2-secret-scan 拦截无引号 .env、非 content/ PEM 与带前缀环境变量', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-neg-816-'))
  try {
    const gitInit = spawnSync('git', ['init', '-q'], { cwd: root })
    assert.equal(gitInit.status, 0)
    const hex = ['01234567', '89abcdef', 'fedcba98', '76543210'].join('')
    const pem = ['-----BEGIN ', 'RSA PRIVATE KEY-----'].join('')
    writeFileSync(join(root, 'sample.env'), `DSH_HUB_TOKEN_CEO=${hex}\n${pem}\n`)
    const msgs = run(trackedSecretsGate, root)
    assertFail('tracked-secrets 无引号 env', msgs, 'key=DSH_HUB_TOKEN_CEO')
    assertFail('tracked-secrets 非 content PEM', msgs, 'key=private-key')

    const a2Cases: readonly [string, string, string][] = [
      ['hub.env', `DSH_HUB_ADMIN_TOKEN=${hex}\n`, 'DSH_HUB_ADMIN_TOKEN'],
      ['special-unquoted.env', `DB_PASSWORD=!@#${hex}\n`, 'DB_PASSWORD'],
      ['special-quoted.env', `DSH_HUB_ADMIN_TOKEN="Abc!123@${hex}"\n`, 'DSH_HUB_ADMIN_TOKEN'],
      ['cfg.json', `{"DSH_HUB_ADMIN_TOKEN": "${hex}"}\n`, 'DSH_HUB_ADMIN_TOKEN'],
      ['camel.ts', `const hubTokenProd = "${hex}"\nconst hubToken_prod = "${hex}"\n`, 'hubTokenProd'],
      ['camel-snake.ts', `const hubToken_prod = "${hex}"\n`, 'hubToken_prod'],
      ['camel-multi.ts', `const hubToken_foo_bar = "${hex}"\n`, 'hubToken_foo_bar'],
      ['camel-prefix.ts', `const my_hubToken = "${hex}"\n`, 'my_hubToken'],
      ['sk.txt', `${['sk-proj-', 'a1B2c3D4e5F6g7H8i9J0k1L2'].join('')}\n`, 'OPENAI-STYLE-KEY'],
    ]
    for (const [name, content, needle] of a2Cases) {
      const subDir = join(root, `a2-${name}`)
      mkdirSync(subDir, { recursive: true })
      writeFileSync(join(subDir, name), content)
      const a2Run = spawnSync(
        process.execPath,
        [join(ROOT, 'checks/lib/ci-security-gates/g-a2-secret-scan.ts'), `--target=${subDir}`],
        { encoding: 'utf8' },
      )
      assert.equal(a2Run.status, 2, `${name}: expected g-a2 exit 2, got ${String(a2Run.status)}\n${a2Run.stdout}\n${a2Run.stderr}`)
      assert.ok(a2Run.stdout.includes(needle), `${name}: expected ${needle} in ${a2Run.stdout}`)
    }
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('BUG-831：preset-required-config 捕获 tool-subagent extends、support preset、整块缺失 config 与缺文件', () => {
  const root = makeRoot()
  try {
    symlinkSync(join(ROOT, 'vendor'), join(root, 'vendor'), 'dir')
    const patchPath = join(root, 'packages/company-pack/cordis.patch.yml')
    writeFileSync(patchPath, readFileSync(join(ROOT, 'packages/company-pack/cordis.patch.yml'), 'utf8'))

    const okMsgs = run(presetRequiredConfigGate, root)
    assert.ok(okMsgs.some(m => m.startsWith('OK preset-required-config')), okMsgs.join(' | '))

    // 1. 删除 vp-eng 的 tool-subagent provider:（Config extends PresetSelectionConfig）
    const vpEngFile = join(root, 'packages/company-pack/presets/vp-eng/agent.cordis.yml')
    const vpEngOrig = readFileSync(vpEngFile, 'utf8')
    mutateOrFail('删 tool-subagent provider', vpEngFile, text => text.replace('                  provider: spawn\n', ''))
    assertFail('tool-subagent 缺 provider', run(presetRequiredConfigGate, root), 'vp-eng: tool-subagent')
    writeFileSync(vpEngFile, vpEngOrig)

    // 2. 删除 support preset（worker）必填项
    const workerFile = join(root, 'packages/company-pack/presets/worker/agent.cordis.yml')
    const workerOrig = readFileSync(workerFile, 'utf8')
    mutateOrFail('删 worker sampleOverCapGlobResults', workerFile, text => text.replace(/^\s*sampleOverCapGlobResults:.*\n/m, ''))
    assertFail('support preset 缺必填项', run(presetRequiredConfigGate, root), 'worker:')
    writeFileSync(workerFile, workerOrig)

    // 3. 整块删除必填插件 config:
    const orchFile = join(root, 'packages/company-pack/presets/worker-orchestrator/agent.cordis.yml')
    const orchOrig = readFileSync(orchFile, 'utf8')
    mutateOrFail('删 worker-orchestrator tool-subagent config 块', orchFile, text =>
      text.replace(/(\s*- id: tool-subagent\n\s*name: '@deepseek-ai\/dsh-tool-subagent'\n)\s*config:\n(?:\s{14}.*\n)+/u, '$1'))
    assertFail('整块缺 config', run(presetRequiredConfigGate, root), 'worker-orchestrator: tool-subagent')
    writeFileSync(orchFile, orchOrig)

    // 4. 删除 preset 文件应报缺失而非抛异常中断 runner
    rmSync(workerFile)
    assertFail('缺 preset 文件不崩', run(presetRequiredConfigGate, root), '缺失')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-21：BUG-849 —— export type Config 别名、static Config 与 patch 顶层替换行都曾绕过必填校验。
test('BUG-849：preset-required-config 覆盖 type alias/static Config、动态 preset 与 cordis.patch 顶层替换行', () => {
  const root = makeRoot()
  try {
    symlinkSync(join(ROOT, 'vendor'), join(root, 'vendor'), 'dir')
    const patchPath = join(root, 'packages/company-pack/cordis.patch.yml')
    writeFileSync(patchPath, readFileSync(join(ROOT, 'packages/company-pack/cordis.patch.yml'), 'utf8'))
    assert.ok(run(presetRequiredConfigGate, root).some(m => m.startsWith('OK preset-required-config')))

    const ceoFile = join(root, 'packages/company-pack/presets/ceo/agent.cordis.yml')
    const ceoOrig = readFileSync(ceoFile, 'utf8')
    mutateOrFail('删 agent-preset 必填 id', ceoFile, text => text.replace(/^        id: ceo\n/m, ''))
    assertFail('type alias 的 id 必填', run(presetRequiredConfigGate, root), 'ceo: preset-ceo')
    writeFileSync(ceoFile, ceoOrig)

    const extra = join(root, 'packages/company-pack/presets/extra-849')
    mkdirSync(extra, { recursive: true })
    writeFileSync(join(extra, 'agent.cordis.yml'), "- insert:\n    - id: extra-subagent\n      name: '@deepseek-ai/dsh-tool-subagent'\n")
    assertFail('动态发现的 preset 也要检查', run(presetRequiredConfigGate, root), 'extra-849:')
    rmSync(extra, { recursive: true, force: true })

    const patchOrig = readFileSync(patchPath, 'utf8')
    writeFileSync(patchPath, `${patchOrig}\n- id: top-level-849\n  name: '@deepseek-ai/dsh-tool-subagent'\n`)
    assertFail('patch 顶层替换行', run(presetRequiredConfigGate, root), 'cordis.patch.yml: top-level-849')
    writeFileSync(patchPath, patchOrig)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})


// 负例留证 2026-12-21：BUG-867 —— vendor-pin 不校验父仓 gitlink SHA，.gitmodules 只做无锚 includes。
test('BUG-867：vendor-pin 校验父仓 HEAD/索引 gitlink 与 .gitmodules 精确 URL', () => {
  const root = mkdtempSync(join(tmpdir(), 'gates-vendor-gitlink-'))
  try {
    spawnSync('git', ['init', '-q'], { cwd: root })
    spawnSync('git', ['config', 'user.email', 't@t'], { cwd: root })
    spawnSync('git', ['config', 'user.name', 't'], { cwd: root })
    const gm = '[submodule "dsh"]\n\tpath = vendor/dsh\n\turl = https://github.com/deepseek-ai/deepseek-harness.git\n'
    writeFileSync(join(root, '.gitmodules'), gm)
    spawnSync('git', ['update-index', '--add', '--cacheinfo', `160000,${expectedSha},vendor/dsh`], { cwd: root })
    spawnSync('git', ['add', '.gitmodules'], { cwd: root })
    spawnSync('git', ['commit', '-q', '-m', 'pin'], { cwd: root })
    const good = run(vendorPin, root)
    assert.ok(good.some(m => m.startsWith('OK vendor-pin-gitlink')), good.join('\n'))

    const other = '1'.repeat(40)
    spawnSync('git', ['update-index', '--cacheinfo', `160000,${other},vendor/dsh`], { cwd: root })
    assertFail('索引 gitlink 被篡改', run(vendorPin, root), '父仓索引 gitlink')

    writeFileSync(join(root, '.gitmodules'), gm.replace('https://github.com/deepseek-ai/deepseek-harness.git', 'https://evil.example/deepseek-ai/deepseek-harness.git'))
    assertFail('.gitmodules 恶意 URL', run(vendorPin, root), 'URL 精确指向')

    // 负例留证 2026-12-23：BUG-1062 —— 重复 [submodule] 段/同段重复 url 时仅检首段首值，恶意尾值绕过。
    const dupGm = `${gm}\n[submodule "dsh-override"]\n\tpath = vendor/dsh\n\turl = https://evil.example/hijack.git\n`
    writeFileSync(join(root, '.gitmodules'), dupGm)
    assertFail('.gitmodules 重复段恶意末段 URL', run(vendorPin, root), 'URL 精确指向')
    writeFileSync(join(root, '.gitmodules'), `${gm}\turl = https://evil.example/hijack.git\n`)
    assertFail('.gitmodules 同段重复 url 恶意末值', run(vendorPin, root), 'URL 精确指向')
    writeFileSync(join(root, '.gitmodules'), `${gm}\n[SUBMODULE "evil"]\n\tpath = vendor/dsh/\n\turl = https://evil.example/hijack.git\n`)
    assertFail('.gitmodules 大写段头与尾斜杠', run(vendorPin, root), 'URL 精确指向')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-21：BUG-910 —— spec-duplicates 只扫 .spec.ts（.test.ts / .spec.tsx 复制不红）。
test('BUG-910：spec-duplicates 的扫描全集包含 .test.ts 与 .spec.tsx', () => {
  const root = mkdtempSync(join(tmpdir(), 'bug910-'))
  try {
    mkdirSync(join(root, 'tests'), { recursive: true })
    const body = "import { it, expect } from 'vitest'\nit('x', () => { expect(1).toBe(1) })\n"
    writeFileSync(join(root, 'tests', 'a.spec.ts'), body)
    writeFileSync(join(root, 'tests', 'b.test.ts'), body)
    writeFileSync(join(root, 'tests', 'c.spec.tsx'), body)
    const msgs: string[] = []
    specDuplicates.run({ root, ok: (m: string) => msgs.push(m), fail: (_n: string, m: string) => msgs.push(`FAIL ${m}`), skip: () => {} })
    assert.equal(msgs.some(m => m.startsWith('FAIL')), true)
    assert.match(msgs.join('\n'), /b\.test\.ts|c\.spec\.tsx/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

// 负例留证 2026-12-21：BUG-923 —— dist-freshness 缺 manualSha256 时跳过手册校验并印「manual sha 一致」假绿。
test('BUG-923：artifact.manual 有而 manualSha256 缺 → 不得 PASS', () => {
  const root = mkdtempSync(join(tmpdir(), 'bug923-'))
  try {
    mkdirSync(join(root, 'packages/company-pack'), { recursive: true })
    mkdirSync(join(root, '_dist'), { recursive: true })
    mkdirSync(join(root, 'tmp/package'), { recursive: true })
    const fakePack = `${JSON.stringify({ name: 'dsh-company-pack', version: '0.1.0', dsh: { bundle: { patch: [] } } }, null, 2)}\n`
    writeFileSync(join(root, 'packages/company-pack/package.json'), fakePack)
    writeFileSync(join(root, 'tmp/package/package.json'), fakePack)
    const tgzPath = join(root, '_dist/dsh-company-pack-0.1.0.tgz')
    const tarRes = spawnSync('tar', ['-czf', tgzPath, '-C', join(root, 'tmp'), 'package'], { encoding: 'utf8' })
    if (tarRes.status !== 0) throw new Error(`tar 建夹具失败：${tarRes.stderr}`)
    const tgzSha = createHash('sha256').update(readFileSync(tgzPath)).digest('hex')
    writeFileSync(join(root, '_dist/release-manifest.json'), `${JSON.stringify({
      schema: 1,
      version: '0.1.0',
      sourceFingerprint: sourceFingerprint(join(root, 'packages/company-pack')),
      pipelineFingerprint: releasePipelineFingerprint(root),
      artifact: { file: 'dsh-company-pack-0.1.0.tgz', sha256: tgzSha, manual: '安装手册.md' },
    }, null, 2)}\n`)
    const msgs = run(distFreshness, root)
    assert.equal(msgs.some(msg => msg.startsWith('FAIL')), true)
    assert.match(msgs.join('\n'), /manualSha256/)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

// 负例留证 2026-12-23：BUG-1053 —— runTokenUrls 强制 utf8 读 UTF-16LE 文件漏检 token URL。
test('BUG-1053：tracked-token 检出 UTF-16LE BOM 文件中的 token URL', () => {
  const root = mkdtempSync(join(tmpdir(), 'bug1053-'))
  try {
    spawnSync('git', ['init', '-q'], { cwd: root })
    const tok = 'a'.repeat(16) + 'b'.repeat(16)
    const body = `http://127.0.0.1:8080/?token=${tok}\n`
    const bom = Buffer.from([0xff, 0xfe])
    writeFileSync(join(root, 'u16.txt'), Buffer.concat([bom, Buffer.from(body, 'utf16le')]))
    writeFileSync(join(root, 'odd-be.bin'), Buffer.from([0xfe, 0xff, 0x00]))
    spawnSync('git', ['add', 'u16.txt', 'odd-be.bin'], { cwd: root })
    const msgs = run(trackedSecretsGate, root)
    assert.equal(msgs.some(m => m.startsWith('FAIL tracked-token')), true, msgs.join('\n'))
  } finally { rmSync(root, { recursive: true, force: true }) }
})

// 负例留证 2026-12-23：BUG-1056 —— 非平衡正则在首个嵌套 z.object 截断，漏报后续必填字段并误标父字段 defaulted。
test('BUG-1056：preset-required-config 平衡解析嵌套 z.object', () => {
  const src = [
    'export const Config = z.object({',
    '  nested: z.object({',
    "    inner: z.string().default('x'),",
    '  }),',
    '  afterNested: z.string().required(),',
    '  optionalNested: z.object({ a: z.string() }).default({ a: "1" }),',
    '})',
  ].join('\n')
  const req = presetRequiredConfigGate.requiredFieldsFromSchemaSource(src)
  assert.deepEqual(req, ['afterNested'])
  const root = mkdtempSync(join(tmpdir(), 'bug1056-'))
  try {
    const file = join(root, 'schema.ts')
    writeFileSync(file, src)
    const defaults = presetRequiredConfigGate.defaultedFieldsFromSource(file)
    assert.equal(defaults.has('nested'), false)
    assert.equal(defaults.has('optionalNested'), true)
  } finally { rmSync(root, { recursive: true, force: true }) }
})

// 负例留证 2026-12-24：伪造 backlog-liveness.v4.json 令盲审硬闸失效 → BUG-1133 修复前假绿、修复后红；
//   从 GATE_MODULES 摘掉 cordis-health 仍报零静默哑弹 → BUG-1135 修复前绿、修复后红。
test('BUG-1133：伪造 backlog-liveness 归档缓存不得跳过归档池（P0 已修卡缺盲审记录必须红）', () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'r8-1133-')))
  try {
    const writeTree = (rel: string, content: string): void => {
      mkdirSync(dirname(join(root, rel)), { recursive: true })
      writeFileSync(join(root, rel), content, 'utf8')
    }
    for (const dir of [
      'issues', 'bugs', 'research', 'methods',
      '_archive/settled_issues', '_archive/suspended_issues', '_archive/fixed_bugs',
      '_archive/suspended_bugs', '_archive/research', '_archive/legacy',
    ]) {
      writeTree(`_backlog/${dir}/README.md`, `# ${dir}\n`)
    }
    writeTree('_backlog/README.md', '# backlog\n')
    writeTree('_backlog/_archive/README.md', '# archive\n')
    writeTree('notes/placeholder.md', 'placeholder\n')
    const badCard = [
      '---', 'status: 已修', 'severity: P0', 'opened: 2026-12-24', '---', '',
      '# BUG-0720：zz-probe 无审查记录', '',
      '> 严重级别：P0｜发现：2026-12-24｜状态：已修', '',
      '## 症状', 'probe', '',
      '## 复现', '```sh', 'echo probe', '```', '',
    ].join('\n')
    writeTree('_backlog/_archive/fixed_bugs/BUG-0720-zz-probe.md', badCard)
    writeTree('_backlog/_archive/fixed_bugs/README.md', '# fixed\n\n- [BUG-0720](BUG-0720-zz-probe.md)\n')
    execFileSync('git', ['init', '-q'], { cwd: root })
    execFileSync('git', ['add', '-A'], { cwd: root })
    execFileSync('git', ['-c', 'user.email=t@t', '-c', 'user.name=t', 'commit', '-qm', 'plant'], { cwd: root })

    // 冷跑（不走缓存）必须报盲审缺失
    const coldFails: string[] = []
    backlogLivenessGate.run({
      root, noCache: true,
      ok: () => {}, fail: (_n: string, d: string) => { coldFails.push(d) }, warn: () => {},
    })
    assert.ok(coldFails.some(d => d.includes('审查')), `冷跑必须报缺审查记录：${coldFails.join(' | ')}`)

    // 伪造运行时缓存（gitignored）
    const realRoot = process.cwd()
    const codeFiles = [
      'checks/gates/backlog-liveness.ts', 'checks/lib/backlog-liveness.ts',
      'tools/lib/repo/backlog-ledger.ts', 'tools/lib/core/agent-note-edges.ts', 'tools/lib/core/agent-note-tree.ts',
      'tools/lib/core/markdown-links.ts', 'tools/lib/core/repo-markdown.ts', 'tools/lib/core/repository-layout.ts',
      'tools/lib/core/window-contract.ts',
    ].map(rel => join(realRoot, rel)).sort()
    const hash = createHash('sha256')
    for (const file of codeFiles) hash.update(`${file}\0${existsSync(file) ? readFileSync(file, 'utf8') : ''}\0`)
    const tree = (rel: string): string => execFileSync('git', ['rev-parse', `HEAD:${rel}`], { cwd: root, encoding: 'utf8' }).trim()
    mkdirSync(join(root, 'runtime/cache/verify'), { recursive: true })
    writeFileSync(join(root, 'runtime/cache/verify/backlog-liveness.v4.json'), JSON.stringify({
      version: 4,
      rootReal: root,
      codeHash: hash.digest('hex'),
      trees: { '_backlog/_archive': tree('_backlog/_archive'), notes: tree('notes') },
      archiveNoteRefs: [],
    }, null, 2))

    const out = run(backlogLivenessGate, root)
    assert.ok(
      out.some(m => m.startsWith('FAIL backlog-liveness:') && m.includes('审查')),
      `伪造缓存不得让违规归档卡 PASS，实际：${out.join(' | ')}`,
    )
  } finally { rmSync(root, { recursive: true, force: true }) }
})

test('BUG-1135：gate-wiring 必须核对 GATE_LOADERS 调用表与真实绑定而非只看 import 字面量', () => {
  const root = mkdtempSync(join(tmpdir(), 'r8-1135-'))
  try {
    mkdirSync(join(root, 'checks'), { recursive: true })
    cpSync(join(ROOT, 'checks/gates'), join(root, 'checks/gates'), { recursive: true })
    cpSync(join(ROOT, 'checks/run-gates.ts'), join(root, 'checks/run-gates.ts'))
    const runnerPath = join(root, 'checks/run-gates.ts')
    const orig = readFileSync(runnerPath, 'utf8')
    const baselineOut = run(gateWiring, root)
    assert.ok(baselineOut.every(m => m.startsWith('OK')), '基线 gate-wiring 应绿：' + baselineOut.join(' | '))

    // 1. 调用表删掉 cordis-health → 门禁永不执行但 gate-wiring 必须红
    const removed = orig.replace(/^\s*\['cordis-health',\s*\(\)\s*=>\s*import\('\.\/gates\/cordis-health\.ts'\)\],\n/m, '')
    assert.notEqual(removed, orig)
    writeFileSync(runnerPath, removed, 'utf8')
    assertFail('从 GATE_LOADERS 删掉 cordis-health', run(gateWiring, root), 'GATE_LOADERS')

    // 2. id 绑到别的模块 → 必须红
    const wrongBinding = orig.replace(
      "['cordis-health', () => import('./gates/cordis-health.ts')]",
      "['cordis-health', () => import('./gates/security-scan.ts')]",
    )
    writeFileSync(runnerPath, wrongBinding, 'utf8')
    assertFail('GATE_LOADERS id 绑错模块', run(gateWiring, root), 'GATE_LOADERS')

    // 3. 重复 id 行 → 必须红
    const dup = orig.replace(
      "['md-utf8', () => import('./gates/md-utf8.ts')],",
      "['md-utf8', () => import('./gates/md-utf8.ts')],\n    ['md-utf8', () => import('./gates/md-utf8.ts')],",
    )
    writeFileSync(runnerPath, dup, 'utf8')
    assertFail('GATE_LOADERS 重复 id', run(gateWiring, root), 'GATE_LOADERS')
  } finally { rmSync(root, { recursive: true, force: true }) }
})

// 负例留证 2026-12-24：注释里放正确旧名册、真实 COMPANY_ROLES 数组删角色 → BUG-1136 修复前正则取首处匹配假绿，修复后 AST 读真实声明必红。
test('BUG-1136：roster-consistency 用 AST 读真实变量声明，不被注释/字符串同名数组遮蔽', async () => {
  const { run: runRoster } = await import('../../checks/gates/roster-consistency.ts')
  const root = mkdtempSync(join(tmpdir(), 'r8-1136-'))
  try {
    const files = [
      'packages/company-pack/src/host/run-bundle/bootstrap.ts',
      'packages/company-pack/src/lib/presence/presence-status.ts',
      'tools/lib/company/company-roles.ts',
      'tools/lib/company/delegation-model.ts',
      'checks/gates/company-skeleton.ts',
      'tools/lib/core/rehearsal.ts',
      'checks/lanes/channel-matrix.entry.ts',
      'packages/company-pack/src/client/wiring/delegation-keys.ts',
    ]
    for (const rel of files) {
      mkdirSync(join(root, dirname(rel)), { recursive: true })
      cpSync(join(ROOT, rel), join(root, rel))
    }
    const cap = (): string[] => {
      const msgs: string[] = []
      runRoster({ root, ok: (m: string) => msgs.push(`OK ${m}`), fail: (n: string, d: string) => msgs.push(`FAIL ${n}: ${d}`) })
      return msgs
    }
    assert.ok(cap().some(m => m.startsWith('OK roster-consistency')), cap().join(' | '))

    const bootPath = join(root, 'packages/company-pack/src/host/run-bundle/bootstrap.ts')
    const orig = readFileSync(bootPath, 'utf8')
    const m = /COMPANY_ROLES\s*=\s*\[([^\]]+)\]/.exec(orig)
    assert.ok(m)
    // 注释持有旧正确清单，真实数组删掉 'cmo'
    const shadowed = orig.replace(
      /export const COMPANY_ROLES\s*=\s*\[[^\]]+\]/,
      `// 历史说明：COMPANY_ROLES = [${m[1]}]\nexport const COMPANY_ROLES = [${m[1]!.replace(", 'cmo'", '')}] as const`,
    )
    assert.ok(shadowed.includes("COMPANY_ROLES = ['ceo'") && !/export const COMPANY_ROLES[^\n]*'cmo'/.test(shadowed), shadowed.slice(0, 300))
    writeFileSync(bootPath, shadowed, 'utf8')
    const after = cap()
    assert.ok(after.some(x => x.startsWith('FAIL roster-consistency')), `真实数组少了 cmo 时不得假绿，实际：${after.join(' | ')}`)
  } finally { rmSync(root, { recursive: true, force: true }) }
})
