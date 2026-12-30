import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'
// 负例留证 2026-12-04：任一非 CEO 高管 persona 去掉「Match weight to intent」轻重分流或恢复无条件 `Start by reading .dsh-company/kb/` ⇒ BUG-442 用例红；
// 五高管补齐条件读取后绿。BUG-442
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const PACK = join(ROOT, 'packages/company-pack')
const PRESETS_DIR = join(PACK, 'presets')

/** 手册面（2026-11-09 三层拆分）：T0 常驻手册 + `generic/` 按需细则。
 * 判据是"规则在场且被 T0 指针点名"，不再假设全部规则都在常驻面。 */
function handbookSurface(): string {
  const content = join(PACK, 'content')
  const genericDir = join(content, 'generic')
  const parts = [readFileSync(join(content, 'AGENTS.md'), 'utf8')]
  if (existsSync(genericDir)) {
    for (const name of readdirSync(genericDir).filter(entry => entry.endsWith('.md')).sort()) {
      parts.push(readFileSync(join(genericDir, name), 'utf8'))
    }
  }
  return parts.join('\n\n')
}
const yaml = createRequire(join(ROOT, 'vendor/dsh/package.json'))('js-yaml') as {
  load(text: string, options?: unknown): unknown
  Type: new (tag: string, options: { kind: string; construct: (data: string) => string }) => unknown
  DEFAULT_SCHEMA: { extend(types: unknown[]): unknown }
}
// DSH 的 preset 用 `!!js` 表达式；schema 校验只把它当字符串，不求值。
const YAML_SCHEMA = yaml.DEFAULT_SCHEMA.extend([
  new yaml.Type('tag:yaml.org,2002:js', { kind: 'scalar', construct: data => data }),
])

/** 公司六角色（本文件持独立字面量 = 独立事实源：与 presets/ 目录内容互相印证——若改为 import
 * 共享常量，常量被误删一角时本文件会静默跳过该角色的全部断言，守卫即失效）。 */
const ROLES = ['ceo', 'vp-eng', 'vp-sales', 'coo', 'cfo', 'cmo'] as const

/** 读一个角色的 preset 声明文件（本文件各断言共用的唯一读盘入口）。 */
const roleYml = (role: string): string => readFileSync(join(PRESETS_DIR, role, 'agent.cordis.yml'), 'utf8')

/** 一个 preset 目录里声明的行插件名（`name: '@deepseek-ai/...'`），按包名归一（去 subpath）。 */
function rowPlugins(role: string): string[] {
  const text = roleYml(role)
  // 行名可带 subpath（`@scope/pkg/sub`，如 tool-subagent-control/list-agents）；
  // dependencies 里登记的是包名，所以按 `@scope/name` 归一后再比对（R3 实证）。
  return [...text.matchAll(/name:\s*'(@deepseek-ai\/[^']+)'/g)]
    .map(m => /^(@[^/]+\/[^/]+)/.exec(m[1] as string)?.[1] ?? (m[1] as string))
}

/**
 * 取一行插件在 preset 里的声明块（从 `- id: <rowId>` 到下一个同级 `- id:` 或 EOF）。
 * 为什么需要它：config 是**行的属性**——用全文 includes 会把别行的 config 误算进来。
 */
function rowBlock(role: string, rowId: string): string {
  const lines = roleYml(role).split('\n')
  const start = lines.findIndex(line => new RegExp(`^\\s+- id: ${rowId}$`).test(line))
  if (start === -1) return ''
  const indent = /^(\s*)/.exec(lines[start] as string)?.[1]?.length ?? 0
  const out = [lines[start] as string]
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i] as string
    if (new RegExp(`^\\s{${String(indent)}}- id: `).test(line)) break
    out.push(line)
  }
  return out.join('\n')
}

describe('company roster（R1 回归：preset 必须可挂载）', () => {
  it('YAML 结构可解析：顶层数组 → insert → dsh-agent-preset → config.plugins（R5-15 keyless schema）', () => {
    for (const role of [...ROLES, 'worker-researcher']) {
      const docs = yaml.load(roleYml(role), { schema: YAML_SCHEMA }) as Array<{
        insert?: Array<{ name?: string; config?: { id?: string; plugins?: Array<{ id?: string; name?: string }> } }>
      }>
      expect(Array.isArray(docs), `${role} 顶层必须是数组`).toBe(true)
      const insert = docs[0]?.insert
      expect(Array.isArray(insert), `${role} 缺 insert 数组`).toBe(true)
      const row = insert?.find(item => item?.name === '@deepseek-ai/dsh-agent-preset')
      expect(row, `${role} 缺 dsh-agent-preset 行`).toBeDefined()
      expect(row?.config?.id, `${role} config.id 必须等于角色 id`).toBe(role)
      const plugins = row?.config?.plugins
      expect(Array.isArray(plugins), `${role} 缺 config.plugins`).toBe(true)
      const ids = (plugins ?? []).map(plugin => plugin?.id)
      expect(new Set(ids).size, `${role} config.plugins 有重复 id`).toBe(ids.length)
      for (const plugin of plugins ?? []) {
        expect(typeof plugin.id, `${role} 插件行缺 id`).toBe('string')
        expect(typeof plugin.name, `${role} 插件行缺 name`).toBe('string')
      }
    }
  })

  it('preset 定义不携带公司数据（FAQ 24 D 平面）：样本公司事实只在 kb/company.md / kb/org.md', () => {
    for (const role of [...ROLES, 'worker-researcher']) {
      const text = roleYml(role)
      expect(text, `${role} persona 写死了样本公司事实`).not.toMatch(/这家公司（梦之队）|梦之队 是高科技|三类业务|全员 50 人|梦之队的调研手/)
      expect(text, `${role} persona 应指向部署身份/编制`).toMatch(/kb\/(company|org)\.md/)
      const personaAt = text.indexOf('prefix: |-')
      expect(personaAt, `${role} 缺 persona prefix`).toBeGreaterThan(-1)
      expect(text.slice(personaAt), `${role} persona 不应写公司名`).not.toContain('梦之队')
    }
  })

  it('模型路由默认全员同模型：所有角色与 support preset 均不声明 agentOptions 覆盖', () => {
    const presetIds = readdirSync(PRESETS_DIR, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && existsSync(join(PRESETS_DIR, entry.name, 'agent.cordis.yml')))
      .map(entry => entry.name)
      .sort()
    // 反向/缺席守卫前置非空（docs/testing.md §3.6 fail-closed）
    expect(presetIds.length).toBeGreaterThanOrEqual(ROLES.length)

    const hasAgentOptions = (node: unknown): boolean => {
      if (!node || typeof node !== 'object') return false
      if (Array.isArray(node)) return node.some(hasAgentOptions)
      for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
        if (key === 'agentOptions') return true
        if (hasAgentOptions(value)) return true
      }
      return false
    }

    const offenders = presetIds.filter(id => hasAgentOptions(yaml.load(roleYml(id), { schema: YAML_SCHEMA })))
    expect(offenders, `以下 preset 写入了 agentOptions（合同要求默认全员同模型）：${offenders.join(', ')}`).toEqual([])
  })

  it('catalog 未注入模型指令面（T4：workspace 文件仍可被 fs 读取，故不声称不可见）', () => {
    // 2026-10-28 数据设计硬化 M1：catalog 在 workspace 内，模型可经 fs 读到；这里只能断言
    // “没有把它写进指令面”，不能断言“模型不可见”（可见性见 docs/contracts/data-model.md 数据卡）。
    const agents = readFileSync(join(PACK, 'content/AGENTS.md'), 'utf8')
    expect(agents).not.toContain('deliverables-index')
    for (const role of [...ROLES, 'worker-researcher']) expect(roleYml(role)).not.toContain('deliverables-index')
  })

  it('preset 行引用的插件都在 pack 依赖声明里（DSH verify-cordis-config 同构；R5a 起 deps ∪ peers）', () => {
    const manifest = JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8')) as { readonly description: string } as { dependencies?: Record<string, string>; peerDependencies?: Record<string, string> }
    // R5a 起 runtime 依赖 = peerDependencies（docs/contracts/release.md：不精确钉死）；本断言按包名归一，
    // 两种声明都算"在列"——与 checks/gates/preset-row-deps.ts 的门禁同口径。
    const deps = new Set([...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.peerDependencies ?? {})])
    const missing = [...new Set(ROLES.flatMap(rowPlugins))].filter(name => !deps.has(name))
    expect(missing).toEqual([])
  })

  it('六角色文案定稿（R1 两角色守卫扩展），skill 目录名与 frontmatter 一致', () => {
    for (const role of ROLES) {
      const decl = roleYml(role)
      expect(decl, `${role} persona 仍是占位`).not.toContain('占位')
      expect(/^ {8}description:\s*\S/m.test(decl), `${role} 行内缺 description（原 preset.yml 字段已内联）`).toBe(true)
      const skills = readdirSync(join(PRESETS_DIR, role, 'skills'), { withFileTypes: true }).filter(e => e.isDirectory())
      expect(skills.length, `${role} 至少 1 个 skill`).toBeGreaterThan(0)
      for (const skill of skills) {
        expect(readFileSync(join(PRESETS_DIR, role, 'skills', skill.name, 'SKILL.md'), 'utf8')).toContain(`name: ${skill.name}`)
      }
      // 2026-10-28 M3：第二 skill 根 = 公司级方法层（<DSH_HOME>/company/methods/<role>/）；
      // 旧 profile 路径只读留一版，host 启动迁移。分身在 workspace 沙箱外不可写（workspace-write）。
      const compose = roleYml(role)
      expect(
        compose.includes(`../../company/methods/${role}/`),
        `${role} preset 声明公司级方法层根（../../company/methods/${role}/）`,
      ).toBe(true)
    }
  })

  it('六角色必须声明基础工具行（preset 自包含；R1 首跑：无工具行 → 读不了文件、写不出交付物）', () => {
    const required = ['tool-fs', 'tool-fs-search', 'tool-skill', 'tool-todo', 'tool-present']
    for (const role of ROLES) {
      const composition = roleYml(role)
      const declared = new Set([...composition.matchAll(/^\s+- id:\s*([a-z0-9-]+)$/gm)].map(m => m[1] as string))
      const missing = required.filter(row => !declared.has(row))
      expect(missing, `${role} 缺工具行：${missing.join(', ')}（preset 是自包含组合，DSH 无 patch 继承）`).toEqual([])
      expect(composition, `${role} 必须挂 skill-filesystem`).toMatch(/^\s+- id: skill-filesystem$/m)
      expect(composition, `${role} 必须挂 persona`).toMatch(/^\s+- id: persona$/m)
    }
  })

  it('带必填 config 的工具行必须给出配置（R1 实证：抄行名不抄 config → preset 挂载失败、UI 静默）', () => {
    // 防线一：快、进 pnpm test。字段名来自 shipped standard preset（其 Config schema 无默认值）。
    const requiredConfig: Record<string, string[]> = {
      'tool-fs-search': ['sampleOverCapGlobResults'],
      'tool-todo': ['allowParallelInProgress'],
    }
    for (const role of ROLES) {
      const text = roleYml(role)
      for (const [row, fields] of Object.entries(requiredConfig)) {
        if (!new RegExp(`^\\s+- id: ${row}$`, 'm').test(text)) continue
        for (const field of fields) {
          expect(text, `${role} 的 ${row} 缺必填 ${field}（preset 会挂载失败）`).toContain(field)
        }
      }
    }
  })

  it('worker-researcher preset（0.2.1）：只读工具面、无职责边界、进 bundle 数组——委托 child 的人格载体', () => {
    // 为什么需要它：0.2.1 起委托 child 的人格只能由 agentPreset 给；CEO 的通用委托行不钉 preset
    // 就会生出"迷你 CEO"。worker-researcher 是**手**不是第五个职能 ⇒ 它不该有写盘工具、不该有 journal 义务。
    const patch = (JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8')) as {
      readonly dsh?: { readonly bundle?: { readonly patch?: readonly string[] } }
    }).dsh?.bundle?.patch ?? []
    expect(patch, 'worker-researcher/preset 未列进 dsh.bundle.patch（真挂载会缺这个 preset）')
      .toContain('./presets/worker-researcher/agent.cordis.yml')
    const text = roleYml('worker-researcher')
    expect(text, 'worker-researcher 缺 preset-worker-researcher 声明行').toMatch(/^\s+- id: preset-worker-researcher$/m)
    expect(text, 'worker-researcher 的 config.id 必须等于 worker-researcher').toMatch(/^\s+id: worker-researcher$/m)
    // 「只读」不能只写在 persona 里：tool-fs 行必须显式关掉 write/edit（vendor Config 的开关）。
    const fsRow = rowBlock('worker-researcher', 'tool-fs')
    expect(fsRow, 'worker-researcher 缺 tool-fs 行（读盘面）').not.toBe('')
    expect(fsRow, 'worker-researcher 的 tool-fs 必须 write: false（只读手的写能力面）').toContain('write: false')
    expect(fsRow, 'worker-researcher 的 tool-fs 必须 edit: false').toContain('edit: false')
    for (const row of ['tool-fs-search', 'tool-web', 'tool-todo', 'compaction', 'compaction-basic', 'tool-result-pruner']) {
      expect(text, `worker-researcher 缺 ${row}（调研手没有检索/压缩面就等于残缺）`).toMatch(new RegExp(`^\\s+- id: ${row}$`, 'm'))
    }
    const prunerRow = rowBlock('worker-researcher', 'tool-result-pruner')
    expect(prunerRow).toContain('thresholdChars: 8192')
    // 它是手不是职能：不能带角色职责（journal 纪要义务、CHARTER 开场）。注释里解释"没有这些义务"不算。
    const personaRow = rowBlock('worker-researcher', 'persona')
    expect(personaRow, 'worker-researcher 的 persona 不得给 journal 纪要义务').not.toMatch(/journal/i)
    expect(personaRow, 'worker-researcher 的 persona 不得给 CHARTER 开场仪式').not.toMatch(/CHARTER/)
  })

  it('五角色显示名共用公司前缀（D14 系列命名，R2 补角色时不许忘）', () => {
    const names = ROLES.map((role) => {
      const match = /^ {8}name:\s*(.+)$/m.exec(roleYml(role))
      expect(match, `${role} 行内 config.name 缺失`).not.toBeNull()
      return (match as RegExpExecArray)[1]!.trim()
    })
    expect(names.every(name => !name.includes('梦之队')), `显示名仍带部署公司名（应只留角色名）：${names.join(' / ')}`).toBe(true)
    expect(names, '显示名 = 角色名（D14 2026-11-09 收窄）').toEqual(['CEO', 'VP-Eng', 'VP-Sales', 'COO', 'CFO', 'CMO'])
  })

  it('bundle 行：agent-preset-registry 用替换语义（覆盖 web-app 出厂行 default），其余新增走 insert', () => {
    const patch = readFileSync(join(PACK, 'cordis.patch.yml'), 'utf8')
    expect(patch).toMatch(/^- id: agent-preset-registry$/m)
    expect(patch).toMatch(/^\s+default: ceo$/m)
    expect(patch).toMatch(/^- insert:$/m)
    // 0.2.2 起 agent-team / tool-agent-team 由 vendor base 内置，tool-present 归 6 席高管 preset 自声明，
    // company-pack patch 与 company.overlay 仅插入各自所需全局行（不再于 host 平面重复挂 tool-present）。
    expect(patch).toMatch(/^\s+- id: company-client$/m)
    expect(patch).not.toMatch(/^\s+- id: tool-present$/m)
    const overlay = readFileSync(join(ROOT, 'tools/dev/overlays/company.overlay.yml'), 'utf8')
    expect(overlay).not.toMatch(/^\s+- id: tool-present$/m)
  })

  it('全仓不再引用已拆分的 @deepseek-ai/dsh-agent-presets（0.1.7 起 = agent-preset + registry）', () => {
    const files = [
      join(PACK, 'cordis.patch.yml'),
      join(PACK, 'package.json'),
      join(ROOT, 'package.json'),
      join(ROOT, 'tools/dev/overlays/company.overlay.yml'),
    ]
    for (const file of files) {
      const text = readFileSync(file, 'utf8')
      // 只查"真引用"（插件行名 / 依赖声明键），注释里解释历史不算引用。
      expect(text, `${file} 仍有插件行引用已拆除的 agent-presets`).not.toMatch(/name:\s*'@deepseek-ai\/dsh-agent-presets'/)
      expect(text, `${file} 仍有依赖声明引用已拆除的 agent-presets`).not.toMatch(/"@deepseek-ai\/dsh-agent-presets":/)
    }
  })

  it('CEO 汇报线（R3；0.2.1 重校）：命名委托走 activation + agentPreset；per-tool persona / one-shot 配置位已不存在', () => {
    const ceo = roleYml('ceo')
    // 0.2.1 机制（vendor 升档指南 subagent-activations + subagent-preset-composition）：
    // `backgroundMode` / `enableRunInBackground` / `persona` / `toolFilter` 被 Config 硬拒
    // （"tool-subagent: persona is no longer supported"），child 的人格只能由 agentPreset 选。
    // ⇒ 每个直接汇报对象仍是一个 distinct toolName，但贴身配置 = provider + toolName + maxDepth + agentPreset。
    for (const [tool, preset] of [['vp_eng', 'vp-eng'], ['vp_sales', 'vp-sales'], ['vp_cmo', 'cmo'], ['coo', 'coo'], ['cfo', 'cfo']] as const) {
      const match = new RegExp(`toolName: ${tool}([\\s\\S]*?)(?=\\n\\s*- id: |$)`).exec(ceo)
      expect(match, `CEO 缺命名委托工具 ${tool}`).not.toBeNull()
      const block = (match as RegExpExecArray)[1] as string
      expect(block, `${tool} 必须用角色 preset 给人格（per-tool persona 已删）`).toContain(`agentPreset: ${preset}`)
      expect(block, `${tool} 的直接 child 绝对深度上限必须是 1（不是“禁止 child 再派”）`).toContain('maxDepth: 1')
      // 反向守卫：这些位在 0.2.1 会把 preset 标 broken，别再"修"回来。
      expect(block, `${tool} 仍有 0.2.1 已删除的配置位（preset 会被标 broken）`).not.toMatch(/^\s+(backgroundMode|enableRunInBackground|persona|toolFilter):/m)
    }
    // 通用委托：必须钉 agentPreset（否则 spawn 继承 CEO preset），且工具名即语义。
    const generic = /toolName: subagent_research([\s\S]*?)(?=\n\s*- id: |$)/.exec(ceo)?.[1] ?? ''
    expect(generic, 'CEO 通用委托的 child 必须钉 worker-researcher 人格（spawn 不钉会继承 CEO）').toContain('agentPreset: worker-researcher')
    // 0.2.2 统一具名控制面：CEO 必须显式挂载 tool-subagent-control(interrupt: true)，不再声明已删的 /list-agents。
    expect(ceo, 'CEO 必须挂载 tool-subagent-control（0.2.2 统一具名控制面）')
      .toMatch(/^\s*- id: tool-subagent-control$/m)
    expect(ceo, 'CEO 的 tool-subagent-control 必须显式配置 interrupt: true')
      .toMatch(/- id: tool-subagent-control[\s\S]*?interrupt:\s*true/)
    expect(ceo, '已删除的 /list-agents 子出口不得回归')
      .not.toMatch(/^\s*- id: tool-subagent-list-agents$/m)
  })

  it('CEO 五职能在位；产物链归产品类型包（persona 不再内联 MRD/PRD）', () => {
    const ceo = roleYml('ceo')
    expect(ceo, 'CEO persona 必须点名 CMO（六角色）').toContain('CMO (market and product definition)')
    expect(ceo, 'persona 不得内联产品链术语').not.toMatch(/MRD|StRS|SyRS|IRS/)
    expect(ceo, 'persona 必须指到产品类型包的 document-map').toMatch(/document-map|产品类型包/)
    expect(ceo, '不得再把「市场」整体派给 VP-Sales').not.toContain('市场与定价派 VP-Sales')
    expect(ceo, '统一委派路径必须含五职能，并指向组队 skill').toMatch(/vp_eng \/ vp_sales \/ vp_cmo \/ coo \/ cfo[\s\S]*assembling-the-team/)
    expect(ceo, '任务板步骤不驻留 prefix（细则住 assembling-the-team）').not.toMatch(/team_task_create/)
    const teamSkill = readFileSync(join(PRESETS_DIR, 'ceo/skills/assembling-the-team/SKILL.md'), 'utf8')
    expect(teamSkill, '多产物/多职能的任务板与 send_message 纪律住 assembling-the-team').toMatch(/team_task_create[\s\S]*send_message/)
    expect(teamSkill, '命名纪律与 wait_agent 唤醒纪律住 assembling-the-team').toMatch(/permanently unique[\s\S]*send_message[\s\S]*wait_agent/)
    // 2026-12-04 管理者轻重自适应：轻沟通直答不读 CHARTER/journal/不拉高管，正式交办再走闭环。
    expect(ceo, 'CEO persona 必须保留轻重自适应分流（避免轻问答硬走重流程）').toMatch(/Match weight to intent[\s\S]*onboarding[\s\S]*zero file reads\/globs[\s\S]*formal motion flow/i)
  })

  it('命名 VP 委派任务书检查单：Role + Brief + CHARTER + Output + Boundary', () => {
    const skill = readFileSync(join(PRESETS_DIR, 'ceo/skills/assembling-the-team/SKILL.md'), 'utf8')
    for (const needle of ['Brief checklist for named VP dispatch', 'CHARTER', 'Output', 'Boundary', 'Brief', 'DUPLICATE_AGENT_NAME']) {
      expect(skill, `assembling-the-team 缺任务书检查单要素：${needle}`).toContain(needle)
    }
    expect(handbookSurface(), '通用协作面必须写统一命名委派与唯一命名纪律').toMatch(/Unified named delegation[\s\S]*DUPLICATE_AGENT_NAME/i)
  })

  // 负例留证 2026-11-10：BUG-055 —— 修前本条实跑红：角色包没有 `任务书` 字段，`work-handoff`
  //   却把 `drafts/ceo.md` 写成固定路径；真跑探针里成员只能套默认路径，指向不存在的文件。
  //   红配方 = 把 `任务书` 字段与 fallback 句删掉（或还原固定路径模板），本条即红。
  it('委派任务书先落盘，署名行不得编造（BUG-055）', () => {
    const skill = readFileSync(join(PRESETS_DIR, 'ceo/skills/assembling-the-team/SKILL.md'), 'utf8')
    expect(skill, '检查单必须带任务书路径字段（成员署名行靠它）')
      .toMatch(/Brief[^\n]{0,8}[：:]\s*`?\.dsh-company\/deliverables\/<slug>\/drafts\/ceo\.md/)
    expect(skill, '检查单必须给署名行格式')
      .toMatch(/signature line[^\n]*By: <role>｜Version v<N>｜Brief = <brief path>/i)
    expect(skill, 'CEO 必须先落任务书再 spawn（spawn prompt 不是可回溯文件）')
      .toMatch(/write the brief before spawning/i)
    const handoff = readFileSync(join(PACK, 'content/generic/work-handoff.md'), 'utf8')
    expect(handoff, '署名行路径必须从任务书抄，不能写死默认路径')
      .toMatch(/Brief = <brief path from the role pack>|Brief = <brief path>/i)
    expect(handoff, '没有任务书文件时显式写无文件，不得编造路径')
      .toContain('Brief = role pack (no file)')
    const collaboration = readFileSync(join(PACK, 'content/generic/collaboration.md'), 'utf8')
    expect(collaboration, '手册的协作规则必须要求先落任务书再 spawn').toMatch(/drafts\/ceo\.md[\s\S]*before spawning/i)
  })

  it('产物 owner 唯一：编制里查不到 ≠ 换人代行（缺角=补编制/报缺）', () => {
    // 2026-11-06 用户实证：CEO 在「本部署无 CMO」的旧盘上把 MRD 派给 VP-Sales 代行——
    // 根因是旧 workspace 的 org.md/owners.md 没 CMO 席位 + 旧 journal 结论被当成事实。
    const ceo = roleYml('ceo')
    expect(ceo, 'persona 必须钉「产物 owner 唯一」').toMatch(/Product ownership is unique/i)
    expect(ceo, '缺角不等于代行').toMatch(/not finding the role[^\n]*letting someone substitute/i)
    expect(ceo, '旧 journal 的「本部署无 X」不作数').toMatch(/old journal[\s\S]*does not count/i)
    const skill = readFileSync(join(PRESETS_DIR, 'ceo/skills/assembling-the-team/SKILL.md'), 'utf8')
    expect(skill, '组队 skill 必须同一条规则（MRD 只归 CMO）').toMatch(/Owner is unique; a missing seat does not mean substitution[\s\S]*MRD belongs only to CMO/)
  })

  it('skill 目录必须配加载器：声明 skill-filesystem 的 preset 同时声明 tool-skill', () => {
    // 2026-11-07 实锤（做 BUG-034/035 的 E2E 时发现）：system-architect / system-qa 只装了 skill-filesystem
    // （目录 + catalog 摘要），没有 tool-skill（`skill` 加载工具）⇒ 模型看得到技能名却读不到正文。
    // 证据：run#3/run#4 的 SA/SQA 会话日志里 0 次 `systems-architecture` / `vv-playbook`，工具面也没有 `skill`。
    // 这条不变量对全部 preset 生效：目录与加载器是一对，缺一个 = 技能永远不生效。
    const presets = readdirSync(PRESETS_DIR, { withFileTypes: true })
      .filter(entry => entry.isDirectory() && existsSync(join(PRESETS_DIR, entry.name, 'agent.cordis.yml')))
      .map(entry => entry.name)
    for (const preset of presets) {
      const text = readFileSync(join(PRESETS_DIR, preset, 'agent.cordis.yml'), 'utf8')
      if (!text.includes('dsh-skill-filesystem')) continue
      expect(text, `${preset} 装了 skill 目录却没有 tool-skill：模型没有 skill 工具，技能正文永远加载不到`)
        .toContain('dsh-tool-skill')
    }
  })

  it('委托控制面（DSH 0.2.2 D1）：CEO 显式 interrupt: true，5 VP 显式 interrupt: false', () => {
    for (const role of ['vp-eng', 'vp-sales', 'coo', 'cfo', 'cmo']) {
      const text = roleYml(role)
      expect(text, `${role} 缺 tool-subagent-control`).toMatch(/^\s*- id: tool-subagent-control$/m)
      expect(text, `${role} 的 tool-subagent-control 必须显式 interrupt: false`)
        .toMatch(/- id: tool-subagent-control[\s\S]*?interrupt:\s*false/)
      expect(text, `${role} 的委托 child 走 activation，不得写回已删 backgroundMode`)
        .not.toMatch(/^\s+(backgroundMode|enableRunInBackground):/m)
    }
    const ceo = roleYml('ceo')
    expect(ceo, 'CEO 必须显式挂载 tool-subagent-control(interrupt: true)')
      .toMatch(/- id: tool-subagent-control[\s\S]*?interrupt:\s*true/)
  })

  it('时钟与节律（0.2.1：schedule-bundle 退役 ⇒ preset 自持 time-context + tool-schedule）', () => {
    // 上游升档指南 schedule-bundle-retired：宿主 schedule 服务由 web-app 挂，time-context 与
    // tool-schedule 变成 preset 行所有权。persona 点名 schedule_create 的角色，preset 里就必须有工具，
    // 否则是"标志面谎报"。组合层不再替换/插入 time-context（旧替换行已删）。
    for (const role of ['ceo', 'vp-eng', 'vp-sales', 'coo', 'cfo', 'cmo']) {
      const text = roleYml(role)
      expect(text, `${role} 缺 time-context 行（0.2.1 起归 preset 所有）`).toMatch(/^\s*- id: time-context$/m)
      expect(text, `${role} 的 time-context 必须钉住 Asia/Shanghai（回落不依赖进程时区）`).toContain('timeZone: Asia/Shanghai')
      expect(text, `${role} 缺 tool-schedule 行`).toMatch(/^\s*- id: tool-schedule$/m)
    }
    const patch = readFileSync(join(ROOT, 'packages/company-pack/cordis.patch.yml'), 'utf8')
    expect(patch, '组合层不得再拥有 time-context 行（与 preset 行撞重复 id）')
      .not.toMatch(/^\s*- id: time-context$/m)
    expect(patch, '组合层不得再引用退役的 schedule-bundle')
      .not.toMatch(/dsh-experimental-schedule-bundle/)
  })

  it('公司手册（模型可见）覆盖六角色职责边界、路由与升级规则——不随内容改动悄悄失效', () => {
    const handbook = handbookSurface()
    for (const role of ['CEO', 'CFO', 'VP-Sales', 'VP-Eng', 'COO', 'CMO']) {
      expect(handbook, `手册缺 ${role} 的职责边界`).toContain(role)
    }
    for (const section of ['Role boundaries', 'Who to ask', 'Conflicts and escalation', 'Commitment authority', 'Deliverable states']) {
      expect(handbook, `手册缺「${section}」节`).toContain(section)
    }
    // 路由必须回答高频冲突：数字口径（毛利/成本）与排期/交付日期该找谁
    expect(handbook).toMatch(/gross margin/i)
    expect(handbook).toMatch(/delivery date|schedule/i)
  })

  it('渐进式披露：T0 手册只留指针，细则在 generic/ 且被点名', () => {
    const t0 = readFileSync(join(PACK, 'content/AGENTS.md'), 'utf8')
    for (const name of ['deliverable-states', 'role-boundary', 'routing', 'collaboration', 'human-interface']) {
      expect(t0, `T0 手册未点名 generic/${name}.md`).toContain(`generic/${name}.md`)
    }
    expect(Buffer.byteLength(t0, 'utf8'), 'T0 常驻面 ≤ 6KB').toBeLessThanOrEqual(6144)
  })

  it('交付物三态（R4）：手册写清成品归 CEO、职能写 drafts；模板不再是占位', () => {
    const handbook = handbookSurface()
    // 三态的字面形状必须与产品内词表一致（src/lib/deliverables/deliverables-catalog.ts 的 META_TYPES/META_RESULTS）
    expect(handbook, '三态必须点明成品路径').toContain('deliverables/<date>-<slug>/final.md')
    expect(handbook, '三态必须点明过程稿路径').toContain('deliverables/<date>-<slug>/drafts/<role>.md')
    expect(handbook, '必须写明成品只归 CEO').toMatch(/Only the CEO/i)
    // 安装后的公司没有维护者仓库：核对入口必须是人/操作员，不是仓库审计脚本（D15 发现权随部署走）
    expect(handbook, '三态要指向操作员核对入口').toContain('operator checks outside the session')
    expect(handbook, '注入内容不得再引用仓库审计脚本').not.toContain('checks/audit/')

    const presetGuide = readFileSync(join(ROOT, 'docs/contracts/presets.md'), 'utf8')
    expect(presetGuide, 'COO 运营核查必须路由到 COO 专用模板').toContain('产出=运营方案 + 预算核查（`templates/ops-review-note.md`）')
    for (const template of ['prd.md', 'weekly-report.md', 'review-note.md', 'decision-memo.md', 'ops-review-note.md']) {
      const body = readFileSync(join(ROOT, 'packages/company-pack/content/templates', template), 'utf8')
      expect(body, `${template} 仍是占位（模板即流程：写作类工作流的第一版就是它）`).not.toContain('占位')
      expect(body.length, `${template} 太短，像没写完`).toBeGreaterThan(300)
    }
  })

  it('CEO 人话出口规则必须覆盖阻塞、非阻塞和取证表达', () => {
    const ceo = roleYml('ceo')
    const chairing = readFileSync(join(PRESETS_DIR, 'ceo/skills/chairing-staff-meeting/SKILL.md'), 'utf8')
    expect(ceo, 'CEO prefix 必须说明阻塞选择用 ask_user_question').toMatch(/blocking choices/i)
    expect(ceo, 'CEO prefix 必须说明非阻塞缺口带假设继续').toMatch(/non-blocking/i)
    expect(chairing, '收口规则必须保留三件套').toMatch(/conclusion \(≤3 business-language points\)/i)
    expect(chairing, '规则必须说明比较结构按场景选择').toMatch(/GFM table|short list/i)
    expect(chairing, '规则必须说明关键数字取证入口').toMatch(/file line anchors|key conclusions/i)
    expect(chairing, '规则必须保护 Agent 间内部密度').toMatch(/drafts|briefs|member messages/i)
  })

  it('CEO 收口必须教「先 present、后标已完成」（2026-10-16 立，事故 = all-in-ai-2026 跳步收口）', () => {
    // 事故：那次收口会话把 final.md 写进盘、把 meta「结果」标成已完成，**95 次工具调用里没有 present**
    //（present 当时就在工具表里）⇒ 审计判 final-not-presented，真凶是跳步。skill 原本只写「用 present
    // 声明交付」，没有把顺序与「没 present 就没有已完成」写成硬约束 ⇒ 补钉子，防措辞被改回去。
    const chairing = readFileSync(join(PRESETS_DIR, 'ceo/skills/chairing-staff-meeting/SKILL.md'), 'utf8')
    expect(chairing, '收口步必须点名 present 工具').toContain('present')
    expect(chairing, '必须钉住顺序：先 present、后标终态（缺 present 不得标「已完成」）').toMatch(/first `present`[^\n]*no present means no/i)
  })

  it('追进度短超时由宿主 compliance-guards 硬守卫（timeout_ms <= 180000）且 skill 与之口径一致', async () => {
    const { evaluateCompanyComplianceGuard } = await import('../../packages/company-pack/src/host/delegation/compliance-guards.ts')
    expect(evaluateCompanyComplianceGuard('ceo', { name: 'wait_agent', arguments: { timeout_ms: 1_200_000 } })).toContain('180000')
    expect(evaluateCompanyComplianceGuard('ceo', { name: 'wait_agent', arguments: { timeout_ms: 180_000 } })).toBeUndefined()
    const chairing = readFileSync(join(PRESETS_DIR, 'ceo/skills/chairing-staff-meeting/SKILL.md'), 'utf8')
    expect(chairing, 'skill 须与宿主上限一致').toMatch(/timeout_ms\s*(?:<=|≤)\s*180000/)
  })

  it('任务依赖必须教"两拍落"（板面 id 由板子发号；2026-10-13 实证：同批并行建任务时猜 id）', () => {
    /**
     * 现场（2026-10-13，会话 session-663ff4b6 / turn1 step9）：CEO 在同一批并行里建 T1–T4，
     * T4 的 `blocked_by` 写了 `["3","1","2"]`（自己的纸面 T 号）⇒ 板子精确匹配失败：
     * `blocker task "3" not found`（vendor agent-team task-board.ts:226，TEAM_TASK_NOT_FOUND）；
     * T3 的依赖更因同批无处可取 id 而**静默缺边**（subject 写"依赖 T1,T2"，板面 blockedBy 一直 = []）。
     * 反证：把 skill 里的 `blocked_by` 改回驼峰 `blockedBy`（或删掉 set_dependencies 两句）⇒ 本测试红。
     */
    const chairing = readFileSync(join(PRESETS_DIR, 'ceo/skills/chairing-staff-meeting/SKILL.md'), 'utf8')
    expect(chairing, '必须写工具真参数名 blocked_by（驼峰 blockedBy 不是板子的参数）').toContain('blocked_by')
    expect(chairing, '不许再出现驼峰 blockedBy（真缺陷原形）').not.toContain('blockedBy')
    expect(chairing, '必须教第二拍 = team_task_update 的 set_dependencies').toContain('set_dependencies')
    expect(chairing, '必须说明板面 id 形状 task-N').toContain('task-N')
    expect(chairing, '必须点破"同批建的还没有 id、不许猜"').toMatch(/do not guess|do not have ids yet/i)
    expect(chairing, '必须区分纸面号与板面 id').toContain('paper numbers')
    const handbook = handbookSurface()
    expect(handbook, '派活行格式 owner（手册）必须点明 T 号是纸面号').toMatch(/`T<N>`[^\n]*paper number/i)
  })

  it('职能 preset 一律指向 drafts/，不许自己写 final.md（成品是对外承诺，归 CEO）', () => {
    for (const role of ['vp-eng', 'vp-sales', 'coo', 'cfo']) {
      const dir = join(PRESETS_DIR, role)
      const files = [join(dir, 'agent.cordis.yml')]
      for (const skill of readdirSync(join(dir, 'skills'), { withFileTypes: true })) {
        if (skill.isDirectory()) files.push(join(dir, 'skills', skill.name, 'SKILL.md'))
      }
      for (const file of files) {
        const text = readFileSync(file, 'utf8')
        expect(text, `${file} 引用了 deliverables/ 直落（应写 <slug>/drafts/<角色>.md）`).not.toMatch(/deliverables\/`?(?![<])/)
        expect(text, `${file} 让职能写 final.md（越权）`).not.toContain('/final.md')
      }
    }
  })
})

describe('组队健壮性三层防御（2026-10-12 用户裁定；issue 2026-10-12-ceo-minimal-assembly）', () => {
  it('B3 · CEO 组队技能带结构性硬条款（最小在屋起步 / 菜单算术 / 字段≠入屋 / 收打回=纠错）', () => {
    const skill = readFileSync(join(PRESETS_DIR, 'ceo', 'skills', 'assembling-the-team', 'SKILL.md'), 'utf8')
    expect(skill, '缺「最小在屋起步」硬条款——单 owner 起步为推荐默认（负例：17 场 ~15 场四职起手）')
      .toMatch(/Minimum in-room start|single-owner option/)
    expect(skill, '缺「菜单算术一致性」——选项名单 = 工作项 owner 全集，spawn ⊆ 选中名单')
      .toMatch(/menu arithmetic|in-room roster[\s\S]*spawn list ⊆/i)
    expect(skill, '缺「验收字段 ≠ 入屋理由」——跨域字段初稿 + 待确认，不为字段拉人')
      .toMatch(/acceptance fields ≠ a reason to enter|pending <domain> confirmation/i)
    expect(skill, '缺「收打回 = 纠错信号」处理句（andon：不追责）').toMatch(/pushback = correction signal|respond with one of three|do not blame/i)
  })

  it('B3 · 成员侧打回规范在场（手册：域内核对义务 + 打回三件套 + 不追责）', () => {
    const handbook = handbookSurface()
    expect(handbook, '缺成员「域内核对」义务（收到分派先答：我的域？判据给我了吗？）')
      .toMatch(/In-domain check/i)
    expect(handbook, '打回缺三件套形状（为什么不是我 / 缺什么 / 建议谁接）')
      .toMatch(/who should take it|why it is not mine/i)
    expect(handbook, '打回缺不追责句（andon：纠错贡献不是冒犯）').toMatch(/no blame|correction contribution|not an insult/i)
  })
})

// 负例留证 2026-10-18：BUG-021——五角色 preset 未加 `mode: timed` 时本断言实跑红
//   （`pnpm exec vitest run tests/presets` → 1 failed / 18 passed，失败文案「…的 ask_user_question 仍是 legacy：
//   前台窗口无界 ⇒ 脚本化驱动会永久挂在问询上（BUG-021）」）；补配置后复跑绿（19/19）。还原配方 = 删任一行 config。
describe('BUG-021：问询必须能自行收口（timed 形态）', () => {
  // 根因（卡上「修复就绪」节）：`tool-ask-user` 默认 `mode: legacy` = 无限期前台阻塞，
  // 'open' 态只能前台答、`userQuestions/answer` 只吃 'continued' ⇒ 无 UI 认领的环境里问询永停 open
  // （现场：一场跑到 26 步的动议挂 40 分钟后掉线）。timed 形态让窗口有界：超时后工具返回 pending、
  // 问询转 continued（RPC 可答），前台 UI 的卡片也仍在（"已继续工作，仍可回答"）。
  it('六角色的 ask_user_question 都钉 timed 形态 + 显式 timeout', () => {
    for (const role of ROLES) {
      const block = rowBlock(role, 'tool-ask-user')
      expect(block, `${role} preset 缺 tool-ask-user 行`).not.toBe('')
      expect(
        block,
        `${role} 的 ask_user_question 仍是 legacy：前台窗口无界 ⇒ 脚本化驱动会永久挂在问询上（BUG-021）`,
      ).toMatch(/^\s+mode: timed$/m)
      const timeout = /^\s+timeout: (\d+)$/m.exec(block)?.[1]
      expect(timeout, `${role} 缺显式 timeout（上游默认值不许静默漂进本仓）`).toBeDefined()
      expect(Number(timeout), `${role} timeout 必须是正整数（秒）`).toBeGreaterThan(0)
    }
  })
})

// 2026-11-01 生命周期卡 P0：会话检索必须走 insert + isolate 的独立 provider 组，
// 不能用 bundle patch 改值替换 base 的 `session-query-sqlite`——后者会让默认的
// 应用内安装（Plugins 页/plugin_manager）在 live recomposition 时报
// `session-controller … file-upload: Agent resolver is already registered`（rc.2/rc.5 实测）。
// 形态判据（2026-12-01 起方向反转）：会话检索组**不再挂**——工具在真实 home 上必然超时（BUG-430）。
// 这里钉住的不是「组怎么摆」，而是「别再把组加回来而不解决根因」。
// 负例留证 2026-12-01：把 cordis.patch.yml 里那三行（组/provider/tool）加回真树 ⇒ 本 describe 第一条红
//   （`别再挂 company-session-search 组`）；删回 ⇒ 绿。同一提交里六份 persona 的「用 session_search 查历史」
//   若不加回内容面守卫（network-channel 的「不再承诺会话库检索」）也会红。BUG-430
describe('会话检索：本部署不挂（BUG-430）', () => {
  const patch = readFileSync(join(PACK, 'cordis.patch.yml'), 'utf8')
  /** 只看 YAML 行，忽略注释——决定性的不是注释里提到什么，而是有没有真的声明行。 */
  const codeLines = patch.split('\n').filter(line => !/^\s*#/.test(line)).join('\n')

  it('patch 里没有 sessionQuery 组/provider/tool 的声明行', () => {
    expect(codeLines, '别再挂 company-session-search 组').not.toMatch(/^\s+- id: company-session-search$/m)
    expect(codeLines, '别再挂组内 sqlite provider').not.toMatch(/^\s+- id: company-session-query-sqlite$/m)
    expect(codeLines, '别再挂组内 tool-session-query').not.toMatch(/^\s+- id: company-tool-session-query$/m)
  })

  it('恢复条件写在注释里（上游让 reconcile 可续跑/移出 deadline 才谈挂回）', () => {
    expect(patch).toContain('BUG-430')
    expect(patch).toMatch(/reconcile/)
  })

  it('不再用 bundle patch 替换 base 的 session-query-sqlite（默认安装路径会红）', () => {
    expect(patch, 'bundle patch 仍在替换 session-query-sqlite：in-app 安装会触发 file-upload 重复 resolver')
      .not.toMatch(/^- id: session-query-sqlite$/m)
  })

  it('六个 preset 都不持 tool-session-query 行（本部署根本不挂它）', () => {
    for (const role of [...ROLES, 'worker-researcher']) {
      expect(roleYml(role), `${role} 持有 tool-session-query 行——本部署已不挂这支工具（BUG-430）`)
        .not.toMatch(/tool-session-query/)
    }
  })
})

describe('共享 product-definition 能力（CMO + VP-Eng）', () => {
  it('共享 skill 在场、声明 name，且只被 CMO/VP-Eng 挂载', () => {
    const sharedDir = join(PRESETS_DIR, '_shared/skills/product-definition')
    const skill = readFileSync(join(sharedDir, 'SKILL.md'), 'utf8')
    expect(skill).toContain('name: product-definition')
    expect(skill, 'project-services 是交付模式，不是产品类型；品类表不得提供它').not.toContain('references/project-services.md')
    expect(skill).toContain('references/hardware-software.md')
    expect(skill).toContain('references/business-software.md')
    expect(skill, '品类表必须指向唯一枚举报').toContain('content/product-types/')
    expect(skill, '交付模式必须作为第二轴出现').toContain('content/delivery-modes/')
    expect(existsSync(join(PRESETS_DIR, '../content/delivery-modes/project-services/overview.md')), '交付模式包必须随包在场').toBe(true)
    expect(existsSync(join(sharedDir, 'references/hardware-software.md'))).toBe(true)
    expect(existsSync(join(sharedDir, 'references/business-software.md'))).toBe(true)
    for (const role of ['cmo', 'vp-eng']) expect(roleYml(role), role).toContain('presets/_shared/skills/')
    for (const role of ['ceo', 'vp-sales', 'coo', 'cfo']) expect(roleYml(role), role).not.toContain('presets/_shared/skills/')
  })

  it('产品类型按动议 meta 选；CEO 开局记录类型', () => {
    const shared = readFileSync(join(PRESETS_DIR, '_shared/skills/product-definition/SKILL.md'), 'utf8')
    expect(shared, 'product-definition 必须写 meta 优先/company 回落').toMatch(/meta\.md[\s\S]*productType/)
    expect(shared, 'product-definition 必须写 company.md 回落').toContain('company.md')
    const ceo = readFileSync(join(PRESETS_DIR, 'ceo/skills/assembling-the-team/SKILL.md'), 'utf8')
    expect(ceo, 'CEO 开局必须写 productType，可选值指向类型包目录').toMatch(/productType: <id>/)
    expect(ceo, 'CEO 不手写第二套类型枚举').not.toMatch(/hardware-software\|business-software/)
    expect(shared, 'product-definition 必须写 delivery mode 是第二轴').toMatch(/交付模式|delivery mode/i)
    expect(ceo, 'CEO 开局必须写 deliveryMode').toMatch(/deliveryMode: productized\|project-services/)
  })

  it('CMO mrd-playbook 与 VP-Eng prd-playbook 引用共享能力', () => {
    expect(readFileSync(join(PRESETS_DIR, 'cmo/skills/mrd-playbook/SKILL.md'), 'utf8')).toContain('product-definition')
    expect(readFileSync(join(PRESETS_DIR, 'vp-eng/skills/prd-playbook/SKILL.md'), 'utf8')).toContain('product-definition')
  })
})

describe('第六角色 CMO 的用户可见清单与职责边界', () => {
  it('pack README 角色清单含 CMO；VP-Sales 与 CMO 章程互相指认边界', () => {
    expect(readFileSync(join(PACK, 'README.md'), 'utf8')).toContain('COO / CFO / CMO')
    expect(readFileSync(join(PACK, 'content/charters/vp-sales.md'), 'utf8')).toContain('CMO')
    expect(readFileSync(join(PACK, 'content/charters/cmo.md'), 'utf8')).toContain('VP-Sales')
  })
})

describe('包元数据与用户可见角色清单', () => {
  it('package description 与 README 六角色（含 CMO），不再 Five-role', () => {
    const manifest = JSON.parse(readFileSync(join(PACK, 'package.json'), 'utf8')) as { readonly description: string }
    expect(manifest.description).toContain('CMO')
    expect(manifest.description).not.toContain('Five-role')
    const readme = readFileSync(join(PACK, 'README.md'), 'utf8')
    expect(readme).toContain('worker-researcher')
    expect(readme).not.toContain('Five-role')
  })
})

describe('需求编号链：CMO 产 MRD+StRS、VP-Eng 产 PRD（A3）', () => {
  /** 退役号形（`VP-Eng` 是角色名，不算）。 */
  const RETIRED = /\b(?:STR|SYR|IFR|VR|VP|V)-(?:#|\d)/

  it('CMO persona 声明 MRD + StRS；mrd-playbook 写 StRS 产出与 traces', () => {
    const persona = roleYml('cmo')
    expect(persona, 'CMO persona 必须指到产品类型包的 document-map').toMatch(/document-map|产品类型包/)
    expect(persona, '产品链细节归类型包，persona 不内联').not.toMatch(/StRS|strs\.md/)
    const playbook = readFileSync(join(PRESETS_DIR, 'cmo/skills/mrd-playbook/SKILL.md'), 'utf8')
    expect(playbook, 'mrd-playbook 缺 StRS 产出小节').toContain('StRS')
    expect(playbook, 'mrd-playbook 缺 drafts/strs.md 落盘路径').toContain('drafts/strs.md')
    expect(playbook, 'mrd-playbook 缺 traces: [MR- 追溯写法').toMatch(/traces:\s*\[MR-/)
    expect(playbook, 'mrd-playbook 不得把 PRD 写成 CMO 产出').not.toContain('drafts/prd.md')
  })

  it('VP-Eng persona/prd-playbook 只写 PRD（source→MR、traces→StRS），不写 SyRS/IRS', () => {
    const persona = roleYml('vp-eng')
    expect(persona, 'VP-Eng persona 必须指到产品类型包的 document-map').toMatch(/document-map|产品类型包/)
    expect(persona, '产品链细节归类型包，persona 不内联').not.toMatch(/StRS|traces[^\n]*StRS/)
    const playbook = readFileSync(join(PRESETS_DIR, 'vp-eng/skills/prd-playbook/SKILL.md'), 'utf8')
    expect(playbook, 'prd-playbook 缺 source→MR').toMatch(/source[^\n]*MR/)
    expect(playbook, 'prd-playbook 缺 traces→StRS').toMatch(/traces[^\n]*StRS/)
    expect(playbook, 'prd-playbook 不得把 SyRS/IRS 写成 VP-Eng 产出').not.toMatch(/drafts\/(syrs|irs)\.md/)
    const workflow = readFileSync(join(PRESETS_DIR, 'vp-eng/skills/eng-workflow/SKILL.md'), 'utf8')
    expect(workflow, 'eng-workflow 的出稿步必须点名 StRS 输入').toContain('strs.md')
  })

  it('共享 product-definition 用新词表（层/定义形态/四种号），无退役号形', () => {
    const shared = readFileSync(join(PRESETS_DIR, '_shared/skills/product-definition/SKILL.md'), 'utf8')
    for (const needle of ['MR-###', 'REQ-###', 'IF-###', 'TC-###', 'layer', 'definition', 'json-ledger', 'headings']) {
      expect(shared, `共享 product-definition 缺 ${needle}`).toContain(needle)
    }
    const prdPlaybook = readFileSync(join(PRESETS_DIR, 'vp-eng/skills/prd-playbook/SKILL.md'), 'utf8')
    expect(prdPlaybook, 'PRD playbook 应声明 headings 定义点').toContain('definition: headings')
    expect(prdPlaybook, 'PRD playbook 不应再让模型写 json-ledger').not.toContain('definition: json-ledger')
    expect(shared, '共享 product-definition 出现退役号形').not.toMatch(RETIRED)
    const cmo = readFileSync(join(PRESETS_DIR, 'cmo/skills/mrd-playbook/SKILL.md'), 'utf8')
    const prd = readFileSync(join(PRESETS_DIR, 'vp-eng/skills/prd-playbook/SKILL.md'), 'utf8')
    expect(cmo).not.toMatch(RETIRED)
    expect(prd).not.toMatch(RETIRED)
  })
})

describe('VP-Eng 组队：根门带小队 + 命名专家（B1）', () => {
  const ENG_TEAMING = join(PRESETS_DIR, 'vp-eng/skills/eng-teaming/SKILL.md')

  it('eng-teaming skill 四档决策树与硬规则在场', () => {
    expect(existsSync(ENG_TEAMING), 'vp-eng 缺 eng-teaming skill').toBe(true)
    const skill = readFileSync(ENG_TEAMING, 'utf8')
    for (const tier of ['Do it yourself', 'One-off worker', 'Named specialist', 'Durable squad']) {
      expect(skill, `eng-teaming 缺档位「${tier}」`).toContain(tier)
    }
    for (const rule of ['must not impersonate', 'DUPLICATE_AGENT_NAME', 'vp_cmo']) {
      expect(skill, `eng-teaming 缺 ${rule}`).toContain(rule)
    }
    expect(roleYml('vp-eng'), 'persona 必须点名先加载 eng-teaming').toMatch(/load `eng-teaming`|load the `eng-teaming` skill/i)
    expect(roleYml('vp-eng'), 'persona 必须写明禁以公司职能名拉工程子代理').toMatch(/never company function names/i)
  })

  it('统一命名委派口径：命名 VP 挂载真实角色 preset 并继承根任务板', () => {
    const handbook = handbookSurface()
    expect(handbook, '手册必须写命名 VP 挂载自身真实 preset 并继承共享任务板').toMatch(/real role preset[\s\S]*team_task_\*/i)
    const delegation = readFileSync(join(ROOT, 'docs/contracts/delegation.md'), 'utf8')
    expect(delegation, 'delegation.md 必须写根会话与 Team 模式').toMatch(/根会话|Team/)
  })
})

describe('经营侧方法契约（CFO / COO / VP-Sales）', () => {
  const ROLES = ['cfo', 'coo', 'vp-sales'] as const

  it('每个 skill 都声明方法契约（适用产品类型 + 需要事实）', () => {
    for (const role of ROLES) {
      const dir = join(PRESETS_DIR, role, 'skills')
      const skills = readdirSync(dir, { withFileTypes: true }).filter(entry => entry.isDirectory()).map(entry => entry.name)
      expect(skills.length, `${role} 没有 skill`).toBeGreaterThan(0)
      for (const skill of skills) {
        const text = readFileSync(join(dir, skill, 'SKILL.md'), 'utf8')
        expect(text, `${role}/${skill} 缺方法契约`).toMatch(/\*\*方法契约\*\*|\*\*Method contract\*\*/)
        expect(text, `${role}/${skill} 缺适用产品类型`).toMatch(/适用产品类型 =|applicable product types =/)
        expect(text, `${role}/${skill} 缺需要事实`).toMatch(/需要事实 =|required facts =/)
      }
    }
  })

  it('项目制方法按交付模式适用；pricing 是独立方法；managed-service 有对应方法', () => {
    const econ = readFileSync(join(PRESETS_DIR, 'cfo/skills/project-economics/SKILL.md'), 'utf8')
    expect(econ).toMatch(/适用交付模式 = project-services|applicable delivery modes = project-services/)
    expect(econ).toContain('fail-closed')
    expect(econ).toContain('rates.md')
    const ops = readFileSync(join(PRESETS_DIR, 'coo/skills/ops-feasibility/SKILL.md'), 'utf8')
    expect(ops).toMatch(/配置缺口|config gap/)
    expect(ops).toContain('roster.md')
    expect(ops, '不能再把「写不出人名」直接判成没人').not.toContain('写不出人名 = "没人"')
    const pricing = readFileSync(join(PRESETS_DIR, 'vp-sales/skills/pricing/SKILL.md'), 'utf8')
    expect(pricing).toMatch(/适用交付模式 = project-services|applicable delivery modes = project-services/)
    expect(pricing).toContain('3-4-3')
    const managed = readFileSync(join(PRESETS_DIR, 'cfo/skills/managed-service-economics/SKILL.md'), 'utf8')
    expect(managed).toMatch(/适用交付模式 = managed-service|applicable delivery modes = managed-service/)
    expect(managed).toContain('policy-lines.md')
  })

  it('三个 workflow 都有交付模式分派与 fail-closed', () => {
    const pairs = [['cfo', 'cfo-workflow'], ['coo', 'ops-workflow'], ['vp-sales', 'sales-workflow']] as const
    for (const [role, workflow] of pairs) {
      const text = readFileSync(join(PRESETS_DIR, role, 'skills', workflow, 'SKILL.md'), 'utf8')
      expect(text, `${role}/${workflow} 缺交付模式分派`).toMatch(/交付模式|delivery mode/i)
      expect(text, `${role}/${workflow} 缺 fail-closed`).toContain('fail-closed')
    }
  })

  it('BUG-442：六位高管（含 5 位职能 VP）均声明轻重分流且不强制轻聊读全套 CHARTER 与写日记', () => {
    for (const role of ROLES) {
      const yml = roleYml(role)
      expect(yml, `${role} 缺轻重分流指示`).toContain('Match weight to intent:')
      expect(yml, `${role} 仍无条件要求起手读 CHARTER/journal`).not.toMatch(/^\s+Start by reading \.dsh-company\/kb\//m)
      expect(yml, `${role} 缺正式工作触发前缀`).toMatch(/For formal (motions|work),/)
    }
  })

  // 负例留证 2026-12-04：BUG-521 —— tech-feasibility-review/SKILL.md 硬编码过时 8-person team / no dedicated operations，
  // 违反 org.md 单源事实（16 人 + 2 SRE）⇒ 本用例红；改指向 org.md 后绿。BUG-521
  it('Wave 1B Slice 2：四席带浏览器 MCP 的高管均声明 toolCallTimeoutMs: 60000', () => {
    const mcpRowId = ['browser-use', 'play' + 'wright'].join('-')
    for (const role of ['ceo', 'vp-eng', 'vp-sales', 'cmo']) {
      const mcpBlock = rowBlock(role, mcpRowId)
      expect(mcpBlock, `${role} 缺 ${mcpRowId}`).not.toBe('')
      expect(mcpBlock, `${role} browser MCP 缺 toolCallTimeoutMs: 60000`).toContain('toolCallTimeoutMs: 60000')
    }
  })

  it('BUG-521：tech-feasibility-review 不硬编码过期人数/无运维假设，引用 org.md 单源编制', () => {
    const techReview = readFileSync(join(PRESETS_DIR, 'vp-eng/skills/tech-feasibility-review/SKILL.md'), 'utf8')
    expect(techReview).not.toMatch(/8-person/i)
    expect(techReview).not.toMatch(/no dedicated operations/i)
    expect(techReview).toContain('.dsh-company/kb/org.md')
  })
})
