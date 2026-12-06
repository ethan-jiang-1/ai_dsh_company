// 状态：常驻
// 何时跑：改 `checks/gates/` 的判据、或发布前；keyless，秒级。
// 跑法：`node tests/checks/gates-negative.test.mjs`
//
// 为什么在 smoke 而不在 tests/：门禁读的是根驱动面（checks/gates），tests/ 的 layering 守卫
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
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import * as baseClean from '../../checks/gates/base-clean.mjs'
import * as contentManifest from '../../checks/gates/content-manifest.mjs'
import * as contentSingleHome from '../../checks/gates/content-single-home.mjs'
import * as methodContract from '../../checks/gates/method-contract.mjs'
import * as packContentPaths from '../../checks/gates/pack-content-paths.mjs'
import * as navCountClaims from '../../checks/gates/nav-count-claims.mjs'
import * as mdLinks from '../../checks/gates/md-links.mjs'
import * as docTaxonomy from '../../checks/gates/doc-taxonomy.mjs'
import * as docBudget from '../../checks/gates/doc-budget.mjs'
import * as layoutBlock from '../../checks/gates/layout-block.mjs'
import * as commandRefs from '../../checks/gates/command-refs.mjs'
import * as scriptIndex from '../../checks/gates/script-index.mjs'
import * as devProductParity from '../../checks/gates/dev-product-parity.mjs'
import * as packShape from '../../checks/gates/pack-shape.mjs'
import * as presetRowDeps from '../../checks/gates/preset-row-deps.mjs'
import * as handbookBudget from '../../checks/gates/handbook-budget.mjs'
import * as releaseReady from '../../checks/gates/release-ready.mjs'
import * as gateWiring from '../../checks/gates/gate-wiring.mjs'
import * as distFreshness from '../../checks/gates/dist-freshness.mjs'
import * as gitignoreShape from '../../checks/gates/gitignore-shape.mjs'
import * as vendorPin from '../../checks/gates/vendor-pin.mjs'
import { verifyPreflightProblems } from '../../checks/run-gates.mjs'
import { sourceFingerprint } from '../../tools/lib/core/pack-source.mjs'
import { mutateFile } from '../support/mutation.mjs'

const ROOT = new URL('../../', import.meta.url).pathname

function makeRoot() {
  const root = mkdtempSync(join(tmpdir(), 'gates-negative-'))
  cpSync(join(ROOT, 'packages/company-pack/content'), join(root, 'packages/company-pack/content'), { recursive: true })
  cpSync(join(ROOT, 'packages/company-pack/presets'), join(root, 'packages/company-pack/presets'), { recursive: true })
  return root
}

function run(gate, root) {
  const messages = []
  gate.run({
    root,
    ok: (msg) => messages.push(`OK ${msg}`),
    fail: (name, msg) => messages.push(`FAIL ${name}: ${msg}`),
  })
  return messages
}

let failures = 0
const report = (label, messages, needle) => {
  const passed = messages.some(msg => msg.startsWith('FAIL') && msg.includes(needle))
  if (!passed) failures += 1
  console.log(`${passed ? 'PASS' : 'FAIL'} ${label}`)
  for (const message of messages.slice(0, 2)) console.log(`  ${message}`)
}
const mutateOrFail = (label, path, transform) => {
  if (mutateFile(path, transform)) return true
  failures += 1
  console.log(`FAIL ${label}（mutation 没命中：输入已改名/改形，先更新夹具）`)
  return false
}

{
  const root = makeRoot()
  try {
    const path = join(root, 'packages/company-pack/presets/cfo/skills/project-economics/SKILL.md')
    if (mutateOrFail('method-contract：未知交付模式', path, text => text.replace('applicable delivery modes = project-services', 'applicable delivery modes = nope'))) {
      report('method-contract：未知交付模式 → 红', run(methodContract, root), '没有交付模式包')
    }
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  const root = makeRoot()
  try {
    const path = join(root, 'packages/company-pack/content/AGENTS.md')
    writeFileSync(path, `${readFileSync(path, 'utf8')}\n死指针：\`content/nope.md\`\n`)
    report('pack-content-paths：content/nope.md → 红', run(packContentPaths, root), '死指针')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  const root = makeRoot()
  try {
    const path = join(root, 'packages/company-pack/content/company/policy-lines.md')
    if (mutateOrFail('content-single-home：删 Service credit', path, text => text.replace(/^- \*\*Service credit\*\*.*$/m, ''))) {
      report('content-single-home：删 Service credit → 红', run(contentSingleHome, root), '缺政策线「Service credit」')
    }
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  const root = makeRoot()
  try {
    const path = join(root, 'packages/company-pack/content/zz-note-leak.md')
    writeFileSync(path, '# leak\n\nnotes/implemented/process/2026-11-30-x.md\n')
    report('content-single-home：content 写 notes/ 指针 → 红', run(contentSingleHome, root), '维护指针出现在模型可见面')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  const root = makeRoot()
  try {
    const path = join(root, 'packages/company-pack/presets/cfo/skills/project-economics/SKILL.md')
    writeFileSync(path, `${readFileSync(path, 'utf8')}\nAgent Note: x\n`)
    report('content-single-home：SKILL.md 写 Agent Note → 红', run(contentSingleHome, root), '维护指针出现在模型可见面')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  const root = makeRoot()
  try {
    const dir = join(root, 'packages/company-pack/presets/zz-test')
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
    report('content-single-home：persona prefix 写 notes/ → 红', run(contentSingleHome, root), '维护指针出现在模型可见面')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  const root = makeRoot()
  try {
    const dir = join(root, 'packages/company-pack/presets/zz-test')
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
    const out = run(contentSingleHome, root)
    if (out.includes('维护指针出现在模型可见面')) throw new Error('YAML 注释被误判为泄漏')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  const root = makeRoot()
  try {
    writeFileSync(join(root, 'packages/company-pack/content/company/zz-unlisted.md'), '# 未登记\n')
    report('content-manifest：未登记文件 → 红', run(contentManifest, root), '未登记的 content 文件')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  // BUG-266：symlink 文件此前 entry.isFile() 为 false，整条被静默跳过 → gate 绿。
  const root = makeRoot()
  try {
    symlinkSync(join(root, 'packages/company-pack/content/AGENTS.md'), join(root, 'packages/company-pack/content/company/zz-link.md'))
    report('content-manifest：symlink 文件 → 红', run(contentManifest, root), '出现 symlink')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  // BUG-274：gate 用 Set 收敛重复项（不判重复），checker 判 —— 同一清单两门结论相反。
  const root = makeRoot()
  try {
    const path = join(root, 'packages/company-pack/content/manifest.json')
    const manifest = JSON.parse(readFileSync(path, 'utf8'))
    manifest.inventory = [...manifest.inventory, manifest.inventory[0]]
    writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`)
    report('content-manifest：inventory 重复项 → 红', run(contentManifest, root), 'inventory 重复')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  // BUG-273：必需目录此前只用于「未登记 .md」扫描，目录缺失走 continue → gate 绿。
  const root = makeRoot()
  try {
    rmSync(join(root, 'packages/company-pack/content/templates'), { recursive: true, force: true })
    report('content-manifest：删必需目录 → 红', run(contentManifest, root), '必需目录缺内容')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  const root = makeRoot()
  try {
    const path = join(root, 'packages/company-pack/content/charters/cfo.md')
    if (mutateOrFail('base-clean：部署个案语言', path, text => text.replace('## Historical minutes', '- 公司财务 agent 案（date-pending）。\n\n## Historical minutes'))) {
      report('base-clean：部署个案语言 → 红', run(baseClean, root), '含部署个案语言')
    }
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  // nav-count-claims 文档篇数类（2026-11-16 扩）：红方向 = 括号裸篇数库存注解（真实病灶形状）；
  // 豁免方向 = 本篇/一篇/四篇/历史叙事（篇后散文）仍绿。门属导航面中风险，conformance 住本 smoke；
  // 分支级定向 mutation 套件（gate-mutation.test.mjs）scope 仍是七个高风险门，不含本门。
  const root = makeRoot()
  try {
    mkdirSync(join(root, 'docs/guides'), { recursive: true })
    const path = join(root, 'docs/guides/zz-doc-count.md')
    writeFileSync(path, '# x\n\n- `notes/`（332 篇）与 `_backlog/`（597 篇）是决策记忆。\n')
    report('nav-count-claims：括号裸篇数（分支①）→ 红', run(navCountClaims, root), '文档篇数计数声明')
    // 盲审 S1：分支②（库存目录相邻裸篇数）独立红夹具——只坏分支②而①仍在时也必须红。
    writeFileSync(path, '# x\n\nnotes/ 现有 335 篇，持续增长。\n')
    report('nav-count-claims：库存目录相邻裸篇数（分支②）→ 红', run(navCountClaims, root), '文档篇数计数声明')
    // 2026-11-25：preset 计数类（第 12 个 preset 进仓当天即过期）。
    writeFileSync(path, '# x\n\n## 名册\n\n公司有 6 个 preset，六公司角色各一行。\n')
    report('nav-count-claims：preset 计数（6 个 preset）→ 红', run(navCountClaims, root), 'preset 计数声明')
    // 盲审 S2：豁免夹具补齐注释清单（长篇/八篇/两篇），与真盘 13 行绿双兜。
    writeFileSync(path, '# x\n\n本篇管环境。各追加一篇。四篇理由 Note。八篇制度。两篇 PDF。长篇失控。（46 篇 journal 已于昔日迁移）。\n')
    const msgs = run(navCountClaims, root)
    const green = !msgs.some(m => m.startsWith('FAIL'))
    if (!green) failures += 1
    console.log(`${green ? 'PASS' : 'FAIL'} nav-count-claims：本篇/一篇/四篇/历史叙事 → 豁免绿`)
    for (const m of msgs.slice(0, 2)) console.log(`  ${m}`)
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  // md-links repo-closed 判据（2026-11-25 立）：clean-clone 等价。三类夹具，三个方向都跑。
  const root = mkdtempSync(join(tmpdir(), 'gates-mdlinks-'))
  try {
    mkdirSync(join(root, 'docs'), { recursive: true })
    mkdirSync(join(root, 'lib'), { recursive: true })
    writeFileSync(join(root, '.gitignore'), 'lib/\n')
    writeFileSync(join(root, 'lib/out.js'), 'x\n')
    spawnSync('git', ['init', '-q'], { cwd: root })
    writeFileSync(join(root, 'docs/ok.md'), '# ok\n\n[内链](./also.md)\n')
    writeFileSync(join(root, 'docs/also.md'), '# also\n')
    writeFileSync(join(root, 'docs/outside.md'), '# x\n\n[外链](../../outside.md)\n')
    writeFileSync(join(root, 'docs/ignored.md'), '# x\n\n[产物](../lib/out.js)\n')
    report('md-links：相对链接逃出仓库根 → 红', run(mdLinks, root), 'repo 外目标')
    report('md-links：gitignored 产物目标 → 红', run(mdLinks, root), 'gitignored 目标')
    rmSync(join(root, 'docs/outside.md'))
    rmSync(join(root, 'docs/ignored.md'))
    const green = run(mdLinks, root)
    const clean = !green.some(m => m.startsWith('FAIL'))
    if (!clean) failures += 1
    console.log(`${clean ? 'PASS' : 'FAIL'} md-links：仓库内链接 → 绿`)
    for (const m of green.slice(0, 2)) console.log(`  ${m}`)
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  // doc-taxonomy（2026-11-27）：三分区（contracts/guides/reference）、最大深度 2、分区禁子 README.md、禁 docs/ 链 _backlog/。
  const root = mkdtempSync(join(tmpdir(), 'gates-taxonomy-'))
  try {
    mkdirSync(join(root, 'docs/contracts'), { recursive: true })
    mkdirSync(join(root, '_backlog'), { recursive: true })
    writeFileSync(join(root, '_backlog/README.md'), '# backlog\n')
    writeFileSync(join(root, 'docs/AGENTS.md'), '# AGENTS\n\n| 层 | 目录 | Job | **不属于这层** |\n|---|---|---|---|')
    writeFileSync(join(root, 'docs/README.md'), '# docs\n\n[AGENTS](./AGENTS.md)\n[contracts/](./contracts/)\n\n纯说明可用 `_backlog/` 反引号。\n')
    writeFileSync(join(root, 'docs/contracts/host-and-lib.md'), '# host\n')
    const green = run(docTaxonomy, root)
    const okClean = !green.some(m => m.startsWith('FAIL'))
    if (!okClean) failures += 1
    console.log(`${okClean ? 'PASS' : 'FAIL'} doc-taxonomy：三分区 + 反引号 _backlog → 绿`)
    for (const m of green.slice(0, 2)) console.log(`  ${m}`)

    writeFileSync(join(root, 'docs/contracts/bad-link.md'), '# bad\n\n[探索](../../_backlog/README.md)\n')
    report('doc-taxonomy：docs/ 出现 _backlog Markdown 链接 → 红', run(docTaxonomy, root), '禁止 docs/ 链接 _backlog/')
    rmSync(join(root, 'docs/contracts/bad-link.md'))

    mkdirSync(join(root, 'docs/contracts/sub'), { recursive: true })
    writeFileSync(join(root, 'docs/contracts/sub/deep.md'), '# deep\n')
    report('doc-taxonomy：分区下超深（深度 >2）→ 红', run(docTaxonomy, root), '超过最大深度 2')
    rmSync(join(root, 'docs/contracts/sub'), { recursive: true, force: true })

    writeFileSync(join(root, 'docs/contracts/README.md'), '# sub readme\n')
    report('doc-taxonomy：分区内建子 README.md → 红', run(docTaxonomy, root), '分区目录禁止子 README.md')
    rmSync(join(root, 'docs/contracts/README.md'))

    mkdirSync(join(root, 'docs/zz-tier'), { recursive: true })
    writeFileSync(join(root, 'docs/zz-tier/zz.md'), '# stray\n')
    report('doc-taxonomy：未知 tier 目录 → 红', run(docTaxonomy, root), '不在 tier 目录')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  // doc-budget（2026-11-27）：UTF-8 字节预算 + 反向棘轮 + 反单行正文墙（豁免代码块与表格行）。
  const root = mkdtempSync(join(tmpdir(), 'gates-docbudget-'))
  try {
    mkdirSync(join(root, 'docs'), { recursive: true })
    writeFileSync(join(root, 'docs/ok.md'), `${'a'.repeat(85)}\n`)
    const okMsgs = []
    docBudget.run({ root, budgets: [['docs/ok.md', 100]], ok: m => okMsgs.push(`OK ${m}`), fail: (n, m) => okMsgs.push(`FAIL ${n}: ${m}`) })
    const okPass = okMsgs.every(m => !m.startsWith('FAIL'))
    if (!okPass) failures += 1
    console.log(`${okPass ? 'PASS' : 'FAIL'} doc-budget：合法字节窗口 → 绿`)

    const overMsgs = []
    docBudget.run({ root, budgets: [['docs/ok.md', 80]], ok: m => overMsgs.push(`OK ${m}`), fail: (n, m) => overMsgs.push(`FAIL ${n}: ${m}`) })
    report('doc-budget：字节超上限 → 红', overMsgs, '超上限')

    const slackMsgs = []
    docBudget.run({ root, budgets: [['docs/ok.md', 200]], ok: m => slackMsgs.push(`OK ${m}`), fail: (n, m) => slackMsgs.push(`FAIL ${n}: ${m}`) })
    report('doc-budget：反向棘轮空置 >20% → 红', slackMsgs, '空置 >20%')

    const missingMsgs = []
    docBudget.run({ root, budgets: [['docs/zz-missing.md', 100]], ok: m => missingMsgs.push(`OK ${m}`), fail: (n, m) => missingMsgs.push(`FAIL ${n}: ${m}`) })
    report('doc-budget：缺失文件报缺失不崩 → 红', missingMsgs, '不在盘上')

    writeFileSync(join(root, 'docs/wall.md'), `${'字'.repeat(360)}\n`)
    const wallMsgs = []
    docBudget.run({ root, budgets: [['docs/wall.md', 2000]], ok: m => wallMsgs.push(`OK ${m}`), fail: (n, m) => wallMsgs.push(`FAIL ${n}: ${m}`) })
    report('doc-budget：单行正文 >350 字符压缩墙 → 红', wallMsgs, '单行正文 360 字符超上限')

    writeFileSync(join(root, 'docs/table.md'), `| c |\n|---|\n| ${'字'.repeat(380)} |\n\`\`\`txt\n${'x'.repeat(380)}\n\`\`\`\n`)
    const tblBytes = Buffer.byteLength(readFileSync(join(root, 'docs/table.md'), 'utf8'), 'utf8')
    const tblMsgs = []
    docBudget.run({ root, budgets: [['docs/table.md', Math.ceil(tblBytes / 0.88)]], ok: m => tblMsgs.push(`OK ${m}`), fail: (n, m) => tblMsgs.push(`FAIL ${n}: ${m}`) })
    const tblOk = tblMsgs.every(m => !m.startsWith('FAIL'))
    if (!tblOk) failures += 1
    console.log(`${tblOk ? 'PASS' : 'FAIL'} doc-budget：表格与代码块超宽不误伤 → 绿`)

    // 开发 skill 字节上限（2026-12-07）：合法绿、超上限红、目录缺失/空目录 fail-closed。
    const missingSkillMsgs = []
    docBudget.run({ root, budgets: [], checkSkills: true, skillCap: 200, ok: m => missingSkillMsgs.push(`OK ${m}`), fail: (n, m) => missingSkillMsgs.push(`FAIL ${n}: ${m}`) })
    report('doc-budget：缺 .agents/skills 报缺失不崩 → 红', missingSkillMsgs, '.agents/skills 不在盘上')

    mkdirSync(join(root, '.agents/skills'), { recursive: true })
    const emptySkillMsgs = []
    docBudget.run({ root, budgets: [], checkSkills: true, skillCap: 200, ok: m => emptySkillMsgs.push(`OK ${m}`), fail: (n, m) => emptySkillMsgs.push(`FAIL ${n}: ${m}`) })
    report('doc-budget：空 .agents/skills 不假绿 → 红', emptySkillMsgs, '未扫到任何 SKILL.md')

    mkdirSync(join(root, '.agents/skills/demo'), { recursive: true })
    writeFileSync(join(root, '.agents/skills/demo/SKILL.md'), 'a'.repeat(120))
    const okSkillMsgs = []
    docBudget.run({ root, budgets: [], checkSkills: true, skillCap: 200, ok: m => okSkillMsgs.push(`OK ${m}`), fail: (n, m) => okSkillMsgs.push(`FAIL ${n}: ${m}`) })
    const okSkillPass = okSkillMsgs.some(m => m.startsWith('OK doc-budget .agents/skills')) && okSkillMsgs.every(m => !m.startsWith('FAIL'))
    if (!okSkillPass) failures += 1
    console.log(`${okSkillPass ? 'PASS' : 'FAIL'} doc-budget：开发 skill 在上限内 → 绿`)

    writeFileSync(join(root, '.agents/skills/demo/SKILL.md'), 'a'.repeat(250))
    const overSkillMsgs = []
    docBudget.run({ root, budgets: [], checkSkills: true, skillCap: 200, ok: m => overSkillMsgs.push(`OK ${m}`), fail: (n, m) => overSkillMsgs.push(`FAIL ${n}: ${m}`) })
    report('doc-budget：开发 skill 超上限 → 红', overSkillMsgs, '超开发 skill 上限')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  // layout-block（2026-11-29）：布局路径存在性与 ×0 防空转守卫（已移除无需的 Claude 兼容软链强制项）。
  const root = mkdtempSync(join(tmpdir(), 'gates-layout-'))
  try {
    mkdirSync(join(root, 'docs'), { recursive: true })
    mkdirSync(join(root, '.agents/skills'), { recursive: true })
    writeFileSync(join(root, 'AGENTS.md'), '# AGENTS\n\n## 布局\n\n| 目录 | 用途 |\n|---|---|\n| [`docs/`](./docs/) | 文档 |\n')
    const okMsgs = run(layoutBlock, root)
    const okClean = okMsgs.every(m => !m.startsWith('FAIL'))
    if (!okClean) failures += 1
    console.log(`${okClean ? 'PASS' : 'FAIL'} layout-block：表格布局存在性 → 绿`)

    writeFileSync(join(root, 'AGENTS.md'), '# AGENTS\n\n## 布局\n\n| 目录 | 用途 |\n|---|---|\n| [`docs/no-such-file.md`](./docs/no-such-file.md) | 死路径 |\n')
    report('layout-block：布局表死路径 → 红', run(layoutBlock, root), '不存在')

    writeFileSync(join(root, 'AGENTS.md'), '# AGENTS\n\n## 命令表\n\n```sh\ntools/dev/setup.mjs\n```\n')
    report('layout-block：无 ## 布局节（×0 防空转）→ 红', run(layoutBlock, root), '未解析到任何布局路径')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  // dev-product-parity（2026-11-27）：退役词扫描目标缺失必须 fail-closed 报红，禁止 existsSync 静默跳过。
  const root = mkdtempSync(join(tmpdir(), 'gates-parity-'))
  try {
    mkdirSync(join(root, 'docs/guides'), { recursive: true })
    mkdirSync(join(root, 'docs/reference'), { recursive: true })
    mkdirSync(join(root, 'tools/dev'), { recursive: true })
    mkdirSync(join(root, 'tools/lib/core'), { recursive: true })
    mkdirSync(join(root, 'packages/company-pack'), { recursive: true })
    mkdirSync(join(root, '_dist'), { recursive: true })
    cpSync(join(ROOT, 'docs/guides/run-ops.md'), join(root, 'docs/guides/run-ops.md'))
    cpSync(join(ROOT, 'tools/dev/company.mjs'), join(root, 'tools/dev/company.mjs'))
    cpSync(join(ROOT, 'tools/lib/core/dev-install.mjs'), join(root, 'tools/lib/core/dev-install.mjs'))
    cpSync(join(ROOT, 'docs/guides/dev-product-parity.md'), join(root, 'docs/guides/dev-product-parity.md'))
    cpSync(join(ROOT, 'docs/guides/bootstrap.md'), join(root, 'docs/guides/bootstrap.md'))
    cpSync(join(ROOT, 'README.md'), join(root, 'README.md'))
    cpSync(join(ROOT, 'packages/company-pack/README.md'), join(root, 'packages/company-pack/README.md'))
    cpSync(join(ROOT, '_dist/安装手册.md'), join(root, '_dist/安装手册.md'))
    cpSync(join(ROOT, 'docs/reference/external.md'), join(root, 'docs/reference/external.md'))
    // 故意缺失 docs/guides/orient.md
    report('dev-product-parity：退役词目标 docs/guides/orient.md 缺失 → fail-closed 红', run(devProductParity, root), '退役词校验目标缺失：docs/guides/orient.md')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  // command-refs（2026-11-27）：package.json scripts ↔ docs/reference/commands.md 双向对齐。
  const root = mkdtempSync(join(tmpdir(), 'gates-cmdrefs-'))
  try {
    mkdirSync(join(root, 'docs/reference'), { recursive: true })
    writeFileSync(join(root, 'package.json'), JSON.stringify({ scripts: { verify: 'echo ok', test: 'echo ok' } }))
    writeFileSync(join(root, 'docs/reference/commands.md'), '# 命令\n\n| 命令 | 用途 |\n|---|---|\n| `pnpm verify` | 门禁 |\n| `pnpm test` | 测试 |\n')
    const okMsgs = run(commandRefs, root)
    const okClean = okMsgs.every(m => !m.startsWith('FAIL'))
    if (!okClean) failures += 1
    console.log(`${okClean ? 'PASS' : 'FAIL'} command-refs：双向对齐 → 绿`)

    writeFileSync(join(root, 'docs/reference/commands.md'), '# 命令\n\n| 命令 | 用途 |\n|---|---|\n| `pnpm verify` | 门禁 |\n')
    report('command-refs：commands.md 漏记 package.json 脚本 → 红', run(commandRefs, root), '未登记在 docs/reference/commands.md：test')

    writeFileSync(join(root, 'docs/reference/commands.md'), '# 命令\n\n| 命令 | 用途 |\n|---|---|\n| `pnpm verify` | 门禁 |\n| `pnpm test` | 测试 |\n| `pnpm ghost-cmd` | 幽灵 |\n')
    report('command-refs：commands.md 引用不存在的脚本 → 红', run(commandRefs, root), 'pnpm ghost-cmd 不是本仓脚本')

    writeFileSync(join(root, 'docs/reference/commands.md'), '# 命令\n\n| 命令 | 用途 |\n|---|---|\n| `pnpm verify` | 门禁 |\n| `pnpm test` | 测试 |\n| `pnpm build` | 非本仓上游脚本 |\n| `pnpm pack` | pnpm 内建 |\n')
    report('command-refs：commands.md 表格误登内建/上游脚本（绕过反向白名单）→ 红', run(commandRefs, root), '表格登记了非本仓 package.json 脚本：pnpm build')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  // script-index（2026-11-27）：docs/reference/package-catalog.generated.md 过期/缺失报红。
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
    report('script-index：package-catalog.generated.md 过期 → 红', run(scriptIndex, root), 'package-catalog.generated.md 与 packages/company-pack 源码不一致')
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  // Wave 4：pack-shape 禁 lib/types/** 整树打包与缺 prepublishOnly；preset-row-deps 三向依赖对账。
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
    const badPack = JSON.parse(origPackManifest)
    badPack.files.push('lib/types/**/*.d.ts')
    writeFileSync(packManifestPath, JSON.stringify(badPack, null, 2))
    report('pack-shape：files 含 lib/types/**/*.d.ts → 红', run(packShape, root), 'files 仍整树收 lib/types/**')
    writeFileSync(packManifestPath, origPackManifest)

    const rootManifestPath = join(root, 'package.json')
    const origRootManifest = readFileSync(rootManifestPath, 'utf8')
    const badRoot = JSON.parse(origRootManifest)
    delete badRoot.devDependencies['@deepseek-ai/dsh-tool-fs']
    writeFileSync(rootManifestPath, JSON.stringify(badRoot, null, 2))
    report('preset-row-deps：根 devDependencies 缺组合行插件 → 红', run(presetRowDeps, root), '根 package.json devDependencies 缺 workspace 链接')
    writeFileSync(rootManifestPath, origRootManifest)
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  // Wave 4：prepack-check --publish 无 DSH_SANITIZED_PUBLISH=1 硬拒；tools/dev/env.sh 在 bash 与 zsh 下均落仓内 runtime/harness-home。
  const pubBlocked = spawnSync(process.execPath, [join(ROOT, 'packages/company-pack/scripts/prepack-check.mjs'), '--publish'], {
    cwd: ROOT,
    env: { ...process.env, DSH_SANITIZED_PUBLISH: '' },
    encoding: 'utf8',
  })
  const blockedOk = pubBlocked.status !== 0 && (pubBlocked.stderr ?? '').includes('禁止在源码包目录直接')
  if (!blockedOk) failures += 1
  console.log(`${blockedOk ? 'PASS' : 'FAIL'} prepack-check：裸 publish 硬拒 → 红`)

  const rawPackWarn = spawnSync(process.execPath, [join(ROOT, 'packages/company-pack/scripts/prepack-check.mjs')], {
    cwd: ROOT,
    env: { ...process.env, DSH_SANITIZED_PACK: '' },
    encoding: 'utf8',
  })
  const rawPackWarnOk = rawPackWarn.status === 0 && (rawPackWarn.stderr ?? '').includes('未清洗原始包')
  if (!rawPackWarnOk) failures += 1
  console.log(`${rawPackWarnOk ? 'PASS' : 'FAIL'} prepack-check：裸 pack 显式告警 → stderr 提示`)

  const sanitizedPackQuiet = spawnSync(process.execPath, [join(ROOT, 'packages/company-pack/scripts/prepack-check.mjs')], {
    cwd: ROOT,
    env: { ...process.env, DSH_SANITIZED_PACK: '1' },
    encoding: 'utf8',
  })
  const sanitizedPackQuietOk = sanitizedPackQuiet.status === 0 && (sanitizedPackQuiet.stderr ?? '').trim() === ''
  if (!sanitizedPackQuietOk) failures += 1
  console.log(`${sanitizedPackQuietOk ? 'PASS' : 'FAIL'} prepack-check：DSH_SANITIZED_PACK=1 静默放行 → 绿`)

    const expectedHome = `${ROOT.replace(/\/$/, '')}/runtime/harness-home`
    for (const shell of ['bash', 'zsh']) {
      const res = spawnSync(shell, ['-c', 'source tools/dev/env.sh >/dev/null 2>&1 && printf "%s" "$DSH_HOME"'], {
        cwd: ROOT,
        env: { ...process.env, DSH_HOME: '', DSH_SKIP_SANDBOX_PROBE: '1' },
        encoding: 'utf8',
      })
      const shellOk = res.status === 0 && res.stdout === expectedHome
      if (!shellOk) failures += 1
      console.log(`${shellOk ? 'PASS' : 'FAIL'} tools/dev/env.sh（${shell}）→ DSH_HOME=${res.stdout}`)
    }
  }

{
  // Wave 5：handbook-budget 角色合成总常驻字节棘轮 + 合同缺失报错；tools/dev/env.sh Seatbelt 失败时默认不导出 danger-full-access。
  const root = mkdtempSync(join(tmpdir(), 'gates-handbook-resident-'))
  try {
    mkdirSync(join(root, 'packages/company-pack'), { recursive: true })
    cpSync(join(ROOT, 'packages/company-pack/content'), join(root, 'packages/company-pack/content'), { recursive: true })
    cpSync(join(ROOT, 'packages/company-pack/presets'), join(root, 'packages/company-pack/presets'), { recursive: true })

    const wfPath = join(root, 'packages/company-pack/content/contracts/workflow.md')
    const origWf = readFileSync(wfPath, 'utf8')
    writeFileSync(wfPath, `${origWf}\n${'x'.repeat(3000)}\n`)
    report('handbook-budget：角色合成总常驻超 23296B → 红', run(handbookBudget, root), 'vp-eng')
    rmSync(wfPath, { force: true })
    report('handbook-budget：host 常驻合同缺失 → 红', run(handbookBudget, root), 'host 常驻合同文件缺失')
    writeFileSync(wfPath, origWf)
  } finally { rmSync(root, { recursive: true, force: true }) }

  const fakeEnv = readFileSync(join(ROOT, 'tools/dev/env.sh'), 'utf8')
    .replace('/usr/bin/sandbox-exec -p \'(version 1)(allow default)\' /usr/bin/true', 'false')
  const tmpEnvDir = mkdtempSync(join(tmpdir(), 'env-sandbox-fail-'))
  try {
    const patchedEnv = join(tmpEnvDir, 'env.sh')
    writeFileSync(patchedEnv, fakeEnv)
    const defaultClosed = spawnSync('bash', ['-c', `source "${patchedEnv}" >/dev/null 2>&1 && printf "%s" "\${DSH_PERMISSION_MODE:-unset}"`], {
      cwd: ROOT,
      env: { ...process.env, DSH_PERMISSION_MODE: '', DSH_SKIP_SANDBOX_PROBE: '', DSH_ALLOW_UNCONFINED_DEV: '' },
      encoding: 'utf8',
    })
    const optInOpen = spawnSync('bash', ['-c', `source "${patchedEnv}" >/dev/null 2>&1 && printf "%s" "\${DSH_PERMISSION_MODE:-unset}"`], {
      cwd: ROOT,
      env: { ...process.env, DSH_PERMISSION_MODE: '', DSH_SKIP_SANDBOX_PROBE: '', DSH_ALLOW_UNCONFINED_DEV: '1' },
      encoding: 'utf8',
    })
    const sandboxOk = defaultClosed.stdout === 'unset' && optInOpen.stdout === 'danger-full-access'
    if (!sandboxOk) failures += 1
    console.log(`${sandboxOk ? 'PASS' : 'FAIL'} tools/dev/env.sh Seatbelt 失败默认保持 fail-closed（opt-in 才切 danger-full-access）`)
  } finally { rmSync(tmpEnvDir, { recursive: true, force: true }) }
}

{
  // 2026-11-29 M1 负例：command-refs 拦截被 pnpm 内建遮蔽的裸 `pnpm setup`；release-ready 拦截 README engines.dsh 漂移与禁用 ui-plugin-manager 后的旧 Plugins 页验装文案。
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
    report('command-refs：裸 pnpm setup 被内建遮蔽 → 红', run(commandRefs, root), '被 pnpm 内建命令遮蔽')
    writeFileSync(agentsPath, origAgents)

    const readmePath = join(root, 'README.md')
    const origReadme = readFileSync(readmePath, 'utf8')
    writeFileSync(readmePath, origReadme.replace('>=0.2.2-rc.5 <0.3.0', '>=0.2.2-rc.5 <0.4.0'))
    report('release-ready：README engines.dsh 窗口漂移 → 红', run(releaseReady, root), '偏离 package.json engines.dsh')
    writeFileSync(readmePath, origReadme)

    const shippedReadmePath = join(root, 'packages/company-pack/README.shipped.md')
    const origShipped = readFileSync(shippedReadmePath, 'utf8')
    writeFileSync(shippedReadmePath, `${origShipped}\n- The Plugins page shows the bundle and all eleven preset rows without a broken marker.\n`)
    report('release-ready：ui-plugin-manager 禁用态下旧 Plugins 页验装文案 → 红', run(releaseReady, root), '已禁用 ui-plugin-manager')
    writeFileSync(shippedReadmePath, origShipped)

    const patchPath = join(root, 'packages/company-pack/cordis.patch.yml')
    const origPatch = readFileSync(patchPath, 'utf8')
    writeFileSync(patchPath, ':\n  - [unterminated\n')
    report('release-ready：cordis.patch.yml 损坏时 fail-closed → 红', run(releaseReady, root), '不可解析')
    writeFileSync(patchPath, origPatch)
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  // 2026-11-30 M4 负例：gate-wiring 门禁总数封顶棘轮（动态读 gateWiring.MAX_GATES）+ 孤儿门禁拦截。
  const root = mkdtempSync(join(tmpdir(), 'gates-m4-wiring-'))
  try {
    mkdirSync(join(root, 'checks'), { recursive: true })
    cpSync(join(ROOT, 'checks/gates'), join(root, 'checks/gates'), { recursive: true })
    cpSync(join(ROOT, 'checks/run-gates.mjs'), join(root, 'checks/run-gates.mjs'))
    writeFileSync(join(root, 'checks/gates/zz-extra-gate.mjs'), 'export function run() {}\n')
    report('gate-wiring：孤儿门禁 → 红', run(gateWiring, root), '未在 run-gates.mjs 接线')
    const runnerPath = join(root, 'checks/run-gates.mjs')
    let runner = `${readFileSync(runnerPath, 'utf8')}\nimport * as zzExtraGate from './gates/zz-extra-gate.mjs'\n`
    // 封顶棘轮按当前门数推：够到 MAX_GATES 之上再判红，加/退役门都不必改本用例。
    const gateFiles = readdirSync(join(root, 'checks/gates')).filter(name => name.endsWith('.mjs')).length
    for (let extra = 2; extra <= gateWiring.MAX_GATES - gateFiles + 2; extra += 1) {
      const name = `zz-extra-gate-${String(extra)}`
      writeFileSync(join(root, 'checks/gates', `${name}.mjs`), 'export function run() {}\n')
      runner += `import * as ${name.replaceAll('-', '_')} from './gates/${name}.mjs'\n`
    }
    writeFileSync(runnerPath, runner)
    report(`gate-wiring：门禁总数超 MAX_GATES=${String(gateWiring.MAX_GATES)} → 红`, run(gateWiring, root), `超过封顶 ${String(gateWiring.MAX_GATES)}`)
  } finally { rmSync(root, { recursive: true, force: true }) }
}

{
  // 2026-12-03：冷启动前置检查 + dist-freshness stale sourceFingerprint 警示。
  const emptyRoot = mkdtempSync(join(tmpdir(), 'gates-preflight-empty-'))
  try {
    const problems = verifyPreflightProblems(emptyRoot).map(msg => `FAIL preflight: ${msg}`)
    report('verify-preflight：缺 vendor/dsh → 红且指引导', problems, 'git submodule update --init')
  } finally { rmSync(emptyRoot, { recursive: true, force: true }) }

  const unlinkedRoot = mkdtempSync(join(tmpdir(), 'gates-preflight-deps-'))
  try {
    mkdirSync(join(unlinkedRoot, 'vendor/dsh'), { recursive: true })
    writeFileSync(join(unlinkedRoot, 'vendor/dsh/package.json'), '{"name":"dsh"}\n')
    const problems = verifyPreflightProblems(unlinkedRoot).map(msg => `FAIL preflight: ${msg}`)
    report('verify-preflight：缺解析器依赖 → 红且提示 install', problems, 'pnpm -C vendor/dsh install')
  } finally { rmSync(unlinkedRoot, { recursive: true, force: true }) }

  const staleRoot = mkdtempSync(join(tmpdir(), 'gates-dist-stale-'))
  try {
    mkdirSync(join(staleRoot, 'packages/company-pack'), { recursive: true })
    mkdirSync(join(staleRoot, '_dist'), { recursive: true })
    mkdirSync(join(staleRoot, 'tmp/package'), { recursive: true })
    const fakePack = JSON.stringify({ name: 'dsh-company-pack', version: '0.1.0', dsh: { bundle: { patch: [] } } }, null, 2) + '\n'
    writeFileSync(join(staleRoot, 'packages/company-pack/package.json'), fakePack)
    writeFileSync(join(staleRoot, 'tmp/package/package.json'), fakePack)
    const tgzPath = join(staleRoot, '_dist/dsh-company-pack-0.1.0.tgz')
    const tarRes = spawnSync('tar', ['-czf', tgzPath, '-C', join(staleRoot, 'tmp'), 'package'], { encoding: 'utf8' })
    if (tarRes.status !== 0) throw new Error(`tar 建夹具失败：${tarRes.stderr}`)
    const tgzSha = createHash('sha256').update(readFileSync(tgzPath)).digest('hex')
    const realFp = sourceFingerprint(join(staleRoot, 'packages/company-pack'))
    const baseManifest = { schema: 1, version: '0.1.0', sourceFingerprint: realFp, artifact: { file: 'dsh-company-pack-0.1.0.tgz', sha256: tgzSha } }
    writeFileSync(join(staleRoot, '_dist/release-manifest.json'), `${JSON.stringify(baseManifest, null, 2)}\n`)
    const cleanMsgs = run(distFreshness, staleRoot)
    const cleanOk = cleanMsgs.some(msg => msg.startsWith('OK ') && !msg.includes('⚠ sourceFingerprint'))
    if (!cleanOk) failures += 1
    console.log(`${cleanOk ? 'PASS' : 'FAIL'} dist-freshness：源码指纹匹配时不报 ⚠`)

    const staleManifest = { ...baseManifest, sourceFingerprint: '0000000000000000000000000000000000000000000000000000000000000000' }
    writeFileSync(join(staleRoot, '_dist/release-manifest.json'), `${JSON.stringify(staleManifest, null, 2)}\n`)
    const staleMsgs = run(distFreshness, staleRoot)
    const staleOk = staleMsgs.some(msg => msg.startsWith('OK ') && msg.includes('⚠ sourceFingerprint'))
    if (!staleOk) failures += 1
    console.log(`${staleOk ? 'PASS' : 'FAIL'} dist-freshness：源码指纹落后时在 PASS 行标 ⚠ sourceFingerprint`)
    for (const m of staleMsgs.slice(0, 2)) console.log(`  ${m}`)
  } finally { rmSync(staleRoot, { recursive: true, force: true }) }
}

{
  // 2026-12-04：gitignore-shape 同步守卫仓根 `.rgignore` 屏蔽 `/notes/archived/`。
  const rgRoot = mkdtempSync(join(tmpdir(), 'gates-rgignore-'))
  try {
    cpSync(join(ROOT, '.gitignore'), join(rgRoot, '.gitignore'))
    spawnSync('git', ['init', '-q'], { cwd: rgRoot })
    report('gitignore-shape：缺 .rgignore → 红', run(gitignoreShape, rgRoot), '.rgignore 不在盘上')
    writeFileSync(join(rgRoot, '.rgignore'), '# empty\n')
    report('gitignore-shape：.rgignore 缺 /notes/archived/ → 红', run(gitignoreShape, rgRoot), '.rgignore 缺规则')
    writeFileSync(join(rgRoot, '.rgignore'), '/notes/archived/\n!/notes/archived/\n')
    report('gitignore-shape：.rgignore 含 ! 取消屏蔽 → 红', run(gitignoreShape, rgRoot), '.rgignore 命中禁止规则')
    writeFileSync(join(rgRoot, '.rgignore'), '/notes/archived/\n!/notes/**\n')
    report('gitignore-shape：.rgignore 通配取消 !/notes/** → 红', run(gitignoreShape, rgRoot), '.rgignore 匹配失效')
    writeFileSync(join(rgRoot, '.rgignore'), '/notes/\n/notes/archived/\n')
    report('gitignore-shape：.rgignore 过度屏蔽 /notes/ 活跃树 → 红', run(gitignoreShape, rgRoot), '.rgignore 匹配失效')
    writeFileSync(join(rgRoot, '.rgignore'), '# frozen\r\n/notes/archived/\r\n')
    const okMsgs = run(gitignoreShape, rgRoot)
    const okClean = okMsgs.some(m => m.startsWith('OK ')) && !okMsgs.some(m => m.startsWith('FAIL'))
    if (!okClean) failures += 1
    console.log(`${okClean ? 'PASS' : 'FAIL'} gitignore-shape：.gitignore + .rgignore 齐全（含 CRLF 兼容）→ 绿`)
  } finally { rmSync(rgRoot, { recursive: true, force: true }) }
}

{
  // 2026-12-05：vendor-charter 守卫与 .githooks/pre-commit 真 git 子模块拦截闭环。
  const charterRoot = mkdtempSync(join(tmpdir(), 'gates-vendor-charter-'))
  try {
    const filesToCopy = [
      '.gitmodules',
      '.githooks/pre-commit',
      'docs/policy.md',
      'tools/repo/sync-dsh.mjs',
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
    const okMsgs = run(vendorPin, charterRoot)
    const hasCharterOk = okMsgs.some(m => m.startsWith('OK vendor-charter'))
    if (!hasCharterOk) failures += 1
    console.log(`${hasCharterOk ? 'PASS' : 'FAIL'} vendor-charter：完整宪章与入口 → 绿`)

    const agentsPath = join(charterRoot, 'AGENTS.md')
    const origAgents = readFileSync(agentsPath, 'utf8')
    writeFileSync(agentsPath, '# AGENTS\n')
    report('vendor-charter：AGENTS.md 删掉 P0 指针 → 红', run(vendorPin, charterRoot), '未声明 vendor/dsh 铁律或未链接 policy §P0')
    writeFileSync(agentsPath, origAgents)

    const policyPath = join(charterRoot, 'docs/policy.md')
    const origPolicy = readFileSync(policyPath, 'utf8')
    writeFileSync(policyPath, '# policy\n')
    report('vendor-charter：policy.md 删掉 P0 条款 → 红', run(vendorPin, charterRoot), '缺 P0 宪章条款')
    writeFileSync(policyPath, origPolicy)

    chmodSync(join(charterRoot, '.githooks/pre-commit'), 0o644)
    report('vendor-charter：pre-commit 失可执行位 → 红', run(vendorPin, charterRoot), '缺少可执行权限')
    chmodSync(join(charterRoot, '.githooks/pre-commit'), 0o755)

    rmSync(join(charterRoot, 'docs/policy.md'))
    report('vendor-charter：缺 docs/policy.md → 报缺失不崩', run(vendorPin, charterRoot), 'docs/policy.md 缺失')
  } finally { rmSync(charterRoot, { recursive: true, force: true }) }

  const hookTmp = mkdtempSync(join(tmpdir(), 'gates-precommit-vendor-'))
  try {
    const upstream = join(hookTmp, 'upstream-dsh')
    const parent = join(hookTmp, 'parent-repo')
    const runGit = (cwd, args, env = {}) => spawnSync('git', args, {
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
    writeFileSync(join(parent, '.gitmodules'), '[submodule "dsh"]\n\tpath = vendor/dsh\n\turl = https://github.com/deepseek-ai/deepseek-harness.git\n')
    writeFileSync(join(parent, 'tools/lib/core/pin.mjs'), `export const expectedTag = 'dsh-v0.2.1-rc.5'\nexport const expectedSha = '${sha1}'\n`)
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
    const cleanPassed = cleanCommit.status === 0
    if (!cleanPassed) failures += 1
    console.log(`${cleanPassed ? 'PASS' : 'FAIL'} pre-commit：普通提交（vendor/dsh 干净）→ 绿`)

    writeFileSync(join(parent, 'vendor/dsh/dirty.txt'), 'dirty\n')
    writeFileSync(join(parent, 'note.txt'), 'with-dirty-vendor\n')
    runGit(parent, ['add', 'note.txt'])
    const dirtyCommit = runGit(parent, ['commit', '-m', 'dirty-vendor'])
    const dirtyBlocked = dirtyCommit.status !== 0 && dirtyCommit.stderr.includes('vendor/dsh 工作树不干净')
    if (!dirtyBlocked) failures += 1
    console.log(`${dirtyBlocked ? 'PASS' : 'FAIL'} pre-commit：vendor/dsh 工作树有脏文件 → 红`)
    rmSync(join(parent, 'vendor/dsh/dirty.txt'))

    runGit(join(parent, 'vendor/dsh'), ['checkout', '-q', sha2])
    runGit(parent, ['add', 'vendor/dsh'])
    const bareBump = runGit(parent, ['commit', '-m', 'bare-bump'])
    const bareBlocked = bareBump.status !== 0 && bareBump.stderr.includes('禁止提交 vendor/dsh 改动')
    if (!bareBlocked) failures += 1
    console.log(`${bareBlocked ? 'PASS' : 'FAIL'} pre-commit：未设逃生阀直接改 vendor/dsh 指针 → 红`)

    const fakeBump = runGit(parent, ['commit', '-m', 'fake-bump'], { DSH_ALLOW_VENDOR_PIN_BUMP: '1' })
    const fakeBlocked = fakeBump.status !== 0 && fakeBump.stderr.includes('未对齐')
    if (!fakeBlocked) failures += 1
    console.log(`${fakeBlocked ? 'PASS' : 'FAIL'} pre-commit：仅传 DSH_ALLOW_VENDOR_PIN_BUMP=1 未对齐 pin.mjs → 红`)

    runGit(join(parent, 'vendor/dsh'), ['checkout', '-q', shaAlpha])
    runGit(parent, ['add', 'vendor/dsh'])
    writeFileSync(join(parent, 'tools/lib/core/pin.mjs'), `export const expectedTag = 'dsh-v0.2.1-alpha.1'\nexport const expectedSha = '${shaAlpha}'\n`)
    writeFileSync(join(parent, 'AGENTS.md'), `当前钉住：tag \`dsh-v0.2.1-alpha.1\` = \`${shaAlpha}\`\n`)
    writeFileSync(join(parent, 'tools/lib/core/compat-tags.json'), '{"dshReleases":["dsh-v0.2.1-rc.5","dsh-v0.2.1-alpha.1"]}\n')
    runGit(parent, ['add', 'tools/lib/core/pin.mjs', 'AGENTS.md', 'tools/lib/core/compat-tags.json'])
    const alphaBump = runGit(parent, ['commit', '-m', 'alpha-bump'], { DSH_ALLOW_VENDOR_PIN_BUMP: '1' })
    const alphaBlocked = alphaBump.status !== 0 && alphaBump.stderr.includes('违反渠道规则')
    if (!alphaBlocked) failures += 1
    console.log(`${alphaBlocked ? 'PASS' : 'FAIL'} pre-commit：alpha 非法渠道 tag 升 pin → 红`)

    runGit(join(parent, 'vendor/dsh'), ['checkout', '-q', sha2])
    runGit(parent, ['add', 'vendor/dsh'])
    writeFileSync(join(parent, 'tools/lib/core/pin.mjs'), `export const expectedTag = 'dsh-v0.2.1-rc.6'\nexport const expectedSha = '${sha2}'\n`)
    writeFileSync(join(parent, 'AGENTS.md'), `当前钉住：tag \`dsh-v0.2.1-rc.6\` = \`${sha2}\`\n`)
    writeFileSync(join(parent, 'tools/lib/core/compat-tags.json'), '{"dshReleases":["dsh-v0.2.1-rc.5","dsh-v0.2.1-rc.6"]}\n')
    runGit(parent, ['add', 'tools/lib/core/pin.mjs', 'AGENTS.md', 'tools/lib/core/compat-tags.json'])
    const validBump = runGit(parent, ['commit', '-q', '-m', 'valid-bump'], { DSH_ALLOW_VENDOR_PIN_BUMP: '1' })
    const validPassed = validBump.status === 0
    if (!validPassed) failures += 1
    console.log(`${validPassed ? 'PASS' : 'FAIL'} pre-commit：合法 RC 渠道 + 四处对齐 + DSH_ALLOW_VENDOR_PIN_BUMP=1 → 绿`)

    const origGm = readFileSync(join(parent, '.gitmodules'), 'utf8')
    writeFileSync(join(parent, '.gitmodules'), `# comment\n${origGm}`)
    runGit(parent, ['add', '.gitmodules'])
    const gmBenign = runGit(parent, ['commit', '-q', '-m', 'benign-gitmodules-comment'])
    const gmBenignOk = gmBenign.status === 0
    if (!gmBenignOk) failures += 1
    console.log(`${gmBenignOk ? 'PASS' : 'FAIL'} pre-commit：合法 [submodule "dsh"] .gitmodules 注释改动 → 绿`)

    writeFileSync(join(parent, '.gitmodules'), origGm.replace('deepseek-ai/deepseek-harness.git', 'evil-fork/deepseek-harness.git'))
    runGit(parent, ['add', '.gitmodules'])
    const gmTamper = runGit(parent, ['commit', '-m', 'tamper-gitmodules'])
    const gmBlocked = gmTamper.status !== 0 && gmTamper.stderr.includes('禁止修改 .gitmodules')
    if (!gmBlocked) failures += 1
    console.log(`${gmBlocked ? 'PASS' : 'FAIL'} pre-commit：篡改 [submodule "dsh"] .gitmodules url → 红`)
  } finally { rmSync(hookTmp, { recursive: true, force: true }) }

  const alphaSync = spawnSync(
    process.execPath,
    [join(ROOT, 'tools/repo/sync-dsh.mjs'), '--pin', 'dsh-v0.2.1-alpha.1', '--process-review', 'notes/README.md'],
    { cwd: ROOT, encoding: 'utf8', timeout: 10_000 },
  )
  const alphaSyncBlocked = alphaSync.status !== 0 && alphaSync.stderr.includes('升 pin 渠道只认 RC 或正式版')
  if (!alphaSyncBlocked) failures += 1
  console.log(`${alphaSyncBlocked ? 'PASS' : 'FAIL'} sync-dsh：alpha 非法渠道真进程拒止 → 红`)
}

console.log(failures === 0 ? 'gates-negative-smoke: ALL PASS' : `gates-negative-smoke: ${failures} FAILURE(S)`)

process.exitCode = failures === 0 ? 0 : 1
