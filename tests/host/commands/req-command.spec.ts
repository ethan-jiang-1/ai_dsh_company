// 负例留证 2026-12-14：BUG-685 —— 子目录会话不锚回盘根 ⇒ 本组 `check` 缺文档 error 断言红。
/**
 * `/req check <slug>` 命令（A6）：解析、dataBlocked、缺文档、skipped（旧动议豁免）、
 * 成功回执（计数 + 层 + 索引规模）、失败回执（判红条目）与注册面。
 *
 * 病根：编号校验是操作员命令（R10 强制点）——角色在会话里自查自证不算数；命令随 pack 发布，
 * 用户部署里也能跑。本 spec 钉住命令的**形状**，判据本身 = requirements-check.spec（A5）。
 *
 * 红配方：删掉命令注册 / 改坏 usage / 让 skipped 也报红 → 转红。
 * 负例留证 2026-11-07：命令未实现时本 spec 首跑 7 failed（模块不存在）；实现后全绿。
 * 负例留证 2026-11-10：slug 校验缺席时 `check ../zz-outside` 会读到 deliverables 根外并调用 checker
 *   ⇒「越界 slug」用例红（BUG-057）；加校验后绿。
 */
// 负例留证 2026-11-10：把 `if (options.dataBlocked) return blocked` 放回 handler ⇒「dataBlocked + 会话 cwd 有效」用例红（BUG-060）；移除即绿。

// 负例留证 2026-11-10：去掉 blockedReason / 改回旧「无 workspace/身份/lease 问题」文案 ⇒「回执点名真实原因（BUG-058）」用例红；还原即绿。

// 负例留证 2026-11-10：删掉 slug 校验 ⇒「越界 slug」用例红（读根外 + 调用 checker；BUG-057）；还原即绿。
// 负例留证 2026-11-23：deliveryMode 校验改回 existsSync(join(..., deliveryMode)) ⇒ BUG-343（`..` 与 `../product-types/business-software` 绕过）红；
// 还原即绿。BUG-343
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it } from 'vitest'
import { parseReqCheck, registerReqCommand } from '../../../packages/company-pack/src/host/commands/req-command.ts'
import { repositoryRoot as ROOT } from '../../../tools/lib/core/repository-layout.ts'

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

const CONTENT_DIR = join(ROOT, 'packages/company-pack/content')

const MRD = '---\nlayer: MRD\ndefinition: json-ledger\n---\n\n```json\n{"mrd":{"version":"0.1","status":"draft","opportunities":[{"id":"MR-001","title":"机会","recommendation":"go"}]}}\n```\n'
const STRS = '---\nlayer: StRS\ndefinition: headings\n---\n\n### REQ-001 涉众诉求\n\n- status: 草案\n- traces: [MR-001]\n'
const PRD = `---
layer: PRD
definition: headings
---

## Slices

| slice | Goal | Requirements (explicit ids) | Exit condition |
|---|---|---|---|
| S1 | 闭环 | REQ-002 | ok |

### REQ-002 需求

- userStory: 作为用户我要它
- acceptance:
  - AC-002-1
    - given: g
    - when: w
    - then: t
- source: [MR-001]
- traces: [REQ-001]
- slice: S1
- type: functional
- priority: P0
- status: draft
- verification: test
- dependsOn: []
- openQuestions: []
- changeLog: []
`
const META = 'slug: demo\nkickoff: 2026-11-07\nnumbering: identity\n'
const META_DELIVERY = `${META}deliveryMode: project-services\n`
const META_MANAGED = `${META}deliveryMode: managed-service\n`
const META_LEGACY = 'slug: old-demo\nkickoff: 2026-01-01\n'

type Definition = {
  name: string
  handler: (
    input: { readonly rawInput: string; readonly agent?: { session?: { header?: { cwd?: string } } } },
  ) => Promise<{ readonly kind: string; readonly text: string }>
}

function mount(workspace = '/w', options: Record<string, unknown> = {}): Definition {
  let definition: Definition | undefined
  const ctx = new Context()
  disposers.push(() => ctx.fiber.dispose())
  ctx.provide('commands', { register: (def: Definition) => { definition = def; return () => {} } } as never)
  registerReqCommand(ctx, { dataBlocked: false, workspace, ...options })
  return definition as Definition
}

function fixture(withDocs: readonly string[] = ['mrd.md', 'strs.md', 'prd.md'], withMeta = META): { workspace: string; dir: string; cleanup: () => void } {
  const workspace = mkdtempSync(join(tmpdir(), 'req-command-'))
  mkdirSync(join(workspace, '.dsh-company', 'kb'), { recursive: true })
  const root = join(workspace, '.dsh-company/deliverables/2026-11-07-demo')
  const dir = join(root, 'drafts')
  mkdirSync(dir, { recursive: true })
  if (withMeta !== '') writeFileSync(join(root, 'meta.md'), withMeta)
  const texts: Record<string, string> = { 'mrd.md': MRD, 'strs.md': STRS, 'prd.md': PRD }
  for (const name of withDocs) writeFileSync(join(dir, name), texts[name] ?? '')
  return { workspace, dir, cleanup: () =>{  rmSync(workspace, { recursive: true, force: true }) } }
}

/** 临时产品类型包：hardware-software 只到 MRD，business-software 到 PRD（便于断言 meta 优先）。 */
function typeContentDir(): string {
  const contentDir = mkdtempSync(join(tmpdir(), 'req-command-content-'))
  const write = (id: string, layers: readonly string[]): void => {
    const files: Record<string, string> = {}
    for (const layer of layers) files[layer] = layer === 'MRD' ? 'mrd.md' : layer === 'StRS' ? 'strs.md' : 'prd.md'
    mkdirSync(join(contentDir, 'product-types', id), { recursive: true })
    writeFileSync(join(contentDir, 'product-types', id, 'check-rules.json'), JSON.stringify({
      productType: id,
      layers,
      defaultLayers: layers,
      files,
      retiredPrefixes: [],
    }))
  }
  write('hardware-software', ['MRD'])
  write('business-software', ['MRD', 'StRS', 'PRD'])
  return contentDir
}

describe('parseReqCheck', () => {
  it('check <slug>；其余 → 用法', () => {
    expect(parseReqCheck('check 2026-11-07-demo')).toEqual({ ok: true, slug: '2026-11-07-demo' })
    expect(parseReqCheck('check').ok).toBe(false)
    expect(parseReqCheck('check a b').ok).toBe(false)
    expect(parseReqCheck('foo a').ok).toBe(false)
  })
})

describe('registerReqCommand', () => {
  it('BUG-685：子目录会话锚回公司盘根读需求文档', async () => {
    const { workspace, cleanup } = fixture()
    const sub = join(workspace, 'packages', 'app')
    mkdirSync(sub, { recursive: true })
    try {
      const result = await mount(workspace).handler({
        rawInput: 'check 2026-11-07-demo',
        agent: { session: { header: { cwd: sub } } },
      })
      expect(result.kind).toBe('success')
    } finally { cleanup() }
  })

  it('注册名 = req', () => {
    expect(mount().name).toBe('req')
  })

  it('无 workspace + dataBlocked → 错误，不读盘；回执点名真实原因（BUG-058）', async () => {
    const definition = mount('', { dataBlocked: true, blockedReason: 'writer lease 被占用：另一个 writer' })
    const result = await definition.handler({ rawInput: 'check demo' })
    expect(result.kind).toBe('error')
    expect(result.text).toContain('公司数据已停写')
    expect(result.text).toContain('原因：writer lease 被占用：另一个 writer')
    expect(result.text).not.toContain('无 workspace/身份/lease 问题')
    expect(result.text).toContain('重启宿主')
  })

  it('dataBlocked + 会话 cwd 有效 → 只读命令仍可跑（BUG-060）', async () => {
    const { workspace, cleanup } = fixture()
    try {
      const definition = mount('', { dataBlocked: true, blockedReason: 'writer lease 被占用：另一个 writer' })
      const result = await definition.handler({
        rawInput: 'check 2026-11-07-demo',
        agent: { session: { header: { cwd: workspace } } },
      })
      expect(result.kind).toBe('success')
      expect(result.text).toContain('编号校验通过')
    } finally {
      cleanup()
    }
  })

  it('越界 slug（BUG-057）→ 错误，且不读根外 drafts / 不调用 checker', async () => {
    const workspace = mkdtempSync(join(tmpdir(), 'req-command-outside-'))
    const outside = join(workspace, '.dsh-company/zz-outside/drafts')
    mkdirSync(outside, { recursive: true })
    writeFileSync(join(outside, 'mrd.md'), MRD)
    writeFileSync(join(outside, 'strs.md'), STRS)
    writeFileSync(join(outside, 'prd.md'), PRD)
    let called = false
    const definition = mount(workspace, {
      check: () => { called = true; return { skipped: false, ok: false, errors: ['should not run'] } },
    })
    try {
      for (const slug of ['../zz-outside', '.', '..', 'a/b']) {
        const result = await definition.handler({ rawInput: `check ${slug}` })
        expect(result.kind).toBe('error')
        expect(result.text).toContain('非法 deliverables 目录名')
      }
      expect(called).toBe(false)
    } finally {
      rmSync(workspace, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-09：BUG-661。缺需求文档时回执拼绝对 drafts 路径 ⇒ 本用例红（回执含 workspace 绝对路径）；改为 `.dsh-company/deliverables/<slug>/drafts` 后绿。
  it('BUG-661：无需求文档 → 点名相对 drafts，不泄漏绝对路径', async () => {
    const { workspace, cleanup } = fixture([])
    try {
      const result = await mount(workspace).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('error')
      expect(result.text).toContain('缺需求文档：.dsh-company/deliverables/2026-11-07-demo/drafts')
      expect(result.text).not.toContain(workspace)
    } finally { cleanup() }
  })

  it('通过 → 回执带计数/层/索引；判红 → 回执带条目', async () => {
    const { workspace, dir, cleanup } = fixture()
    try {
      const definition = mount(workspace)
      const ok = await definition.handler({ rawInput: 'check 2026-11-07-demo' })
      expect(ok.kind).toBe('success')
      expect(ok.text).toContain('编号校验通过（2026-11-07-demo）')
      expect(ok.text).toContain('MR 1 / REQ 2 / IF 0 / TC 0 / AC 1')
      expect(ok.text).toContain('MRD/StRS/PRD')

      writeFileSync(join(dir, 'strs.md'), STRS.replace('[MR-001]', '[MR-999]'))
      const failed = await definition.handler({ rawInput: 'check 2026-11-07-demo' })
      expect(failed.kind).toBe('error')
      expect(failed.text).toContain('编号校验失败')
      expect(failed.text).toContain('MR-999')
    } finally { cleanup() }
  })

  it('meta 交付模式 project-services → 回执点名模式与交付文档', async () => {
    const { workspace, cleanup } = fixture(['mrd.md', 'strs.md', 'prd.md'], META_DELIVERY)
    try {
      const result = await mount(workspace, { contentDir: CONTENT_DIR }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('success')
      expect(result.text).toContain('交付模式 = project-services')
      expect(result.text).toContain('content/delivery-modes/project-services/')
    } finally { cleanup() }
  })

  it('meta 交付模式 managed-service → 回执点名模式与交付文档', async () => {
    const { workspace, cleanup } = fixture(['mrd.md', 'strs.md', 'prd.md'], META_MANAGED)
    try {
      const result = await mount(workspace, { contentDir: CONTENT_DIR }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('success')
      expect(result.text).toContain('交付模式 = managed-service')
      expect(result.text).toContain('content/delivery-modes/managed-service/')
    } finally { cleanup() }
  })

  it('交付模式未知 → error，列可用模式（productized + 包）', async () => {
    const { workspace, cleanup } = fixture(['mrd.md', 'strs.md', 'prd.md'], `${META}deliveryMode: nope\n`)
    try {
      const result = await mount(workspace, { contentDir: CONTENT_DIR }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('error')
      expect(result.text).toContain('未知交付模式「nope」')
      expect(result.text).toContain('project-services')
      expect(result.text).toContain('managed-service')
    } finally { cleanup() }
  })

  it('BUG-343：deliveryMode 含路径穿越（.. / ../product-types/business-software / 斜杠）→ error 拒绝', async () => {
    for (const badMode of ['..', '.', '../product-types/business-software', 'project-services/sub']) {
      const { workspace, cleanup } = fixture(['mrd.md', 'strs.md', 'prd.md'], `${META}deliveryMode: ${badMode}\n`)
      try {
        const result = await mount(workspace, { contentDir: CONTENT_DIR }).handler({ rawInput: 'check 2026-11-07-demo' })
        expect(result.kind, badMode).toBe('error')
        expect(result.text, badMode).toContain(`未知交付模式「${badMode}」`)
        expect(result.text, badMode).toContain('project-services')
      } finally { cleanup() }
    }
  })

  it('交付模式 productized（显式）→ success，回执点名', async () => {
    const { workspace, cleanup } = fixture(['mrd.md', 'strs.md', 'prd.md'], `${META}deliveryMode: productized\n`)
    try {
      const result = await mount(workspace, { contentDir: CONTENT_DIR }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('success')
      expect(result.text).toContain('交付模式 = productized')
    } finally { cleanup() }
  })

  it('交付模式缺省 → success，回执点名 productized（默认）', async () => {
    const { workspace, cleanup } = fixture()
    try {
      const result = await mount(workspace, { contentDir: CONTENT_DIR }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('success')
      expect(result.text).toContain('交付模式 = productized（默认）')
    } finally { cleanup() }
  })

  it('旧动议（无 编号体系 标记）→ skipped 回执，不判红', async () => {
    const { workspace, cleanup } = fixture(['mrd.md', 'strs.md', 'prd.md'], META_LEGACY)
    try {
      const result = await mount(workspace).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('success')
      expect(result.text).toContain('只读豁免')
      expect(result.text).toContain('skipped')
    } finally { cleanup() }
  })

  it('错 slug / 不存在目录 → 错误', async () => {
    const { workspace, cleanup } = fixture()
    try {
      const result = await mount(workspace).handler({ rawInput: 'check nope' })
      expect(result.kind).toBe('error')
      expect(result.text).toContain('缺需求文档')
    } finally { cleanup() }
  })

  it('handler 对 rawInput 前导空白容错（vendor dispatch 形状）', async () => {
    const { workspace, cleanup } = fixture()
    try {
      const result = await mount(workspace).handler({ rawInput: '  check 2026-11-07-demo' })
      expect(result.kind).toBe('success')
    } finally { cleanup() }
  })

  it('产品类型包（business-software）：MRD/StRS/PRD 三层走五层 checker', async () => {
    const { workspace, cleanup } = fixture()
    const contentDir = mkdtempSync(join(tmpdir(), 'req-command-content-'))
    try {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/company.md'), '---\nproductType: business-software\n---\n')
      mkdirSync(join(contentDir, 'product-types/business-software'), { recursive: true })
      writeFileSync(join(contentDir, 'product-types/business-software/check-rules.json'), JSON.stringify({
        productType: 'business-software',
        layers: ['MRD', 'StRS', 'PRD'],
        defaultLayers: ['MRD', 'StRS', 'PRD'],
        files: { MRD: 'mrd.md', StRS: 'strs.md', PRD: 'prd.md' },
        retiredPrefixes: [],
      }))
      const result = await mount(workspace, { contentDir }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('success')
      expect(result.text).toContain('编号校验通过')
      expect(result.text).toContain('MRD/StRS/PRD')
    } finally {
      cleanup()
      rmSync(contentDir, { recursive: true, force: true })
    }
  })

  it('meta 的产品类型优先于 company.md', async () => {
    const { workspace, cleanup } = fixture(undefined, `${META}productType: business-software\n`)
    const contentDir = typeContentDir()
    try {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/company.md'), '---\nproductType: hardware-software\n---\n')
      const result = await mount(workspace, { contentDir }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('success')
      expect(result.text).toContain('层 = MRD/StRS/PRD')
      expect(result.text).toContain('动议类型 = business-software（meta.md）')
    } finally {
      cleanup()
      rmSync(contentDir, { recursive: true, force: true })
    }
  })

  it('meta 缺产品类型时回落 company.md，且回执点名来源', async () => {
    const { workspace, cleanup } = fixture()
    const contentDir = typeContentDir()
    try {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/company.md'), '---\nproductType: hardware-software\n---\n')
      const result = await mount(workspace, { contentDir }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('success')
      expect(result.text).toContain('层 = MRD')
      expect(result.text, '回落必须点名来源，不再静默').toContain('动议类型 = hardware-software（company.md 默认，未在 meta 声明）')
    } finally {
      cleanup()
      rmSync(contentDir, { recursive: true, force: true })
    }
  })

  it('company.md 的 YAML 引号/行尾注释不误判类型', async () => {
    const { workspace, cleanup } = fixture()
    const contentDir = typeContentDir()
    try {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/company.md'), '---\nproductType: "business-software" # 默认\n---\n')
      const result = await mount(workspace, { contentDir }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('success')
      expect(result.text).toContain('动议类型 = business-software（company.md 默认')
    } finally {
      cleanup()
      rmSync(contentDir, { recursive: true, force: true })
    }
  })

  it('未知产品类型 → 报错并列可用类型', async () => {
    const { workspace, cleanup } = fixture(undefined, `${META}productType: nope\n`)
    const contentDir = typeContentDir()
    try {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/company.md'), '---\nproductType: hardware-software\n---\n')
      const result = await mount(workspace, { contentDir }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('error')
      expect(result.text).toContain('未知产品类型')
      expect(result.text).toContain('business-software')
    } finally {
      cleanup()
      rmSync(contentDir, { recursive: true, force: true })
    }
  })

  it('旧中文 `产品类型:` 不再解析（canonical = productType）', async () => {
    const { workspace, cleanup } = fixture(undefined, `${META}产品类型: nope\n`)
    const contentDir = typeContentDir()
    try {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/company.md'), '---\nproductType: hardware-software\n---\n')
      const result = await mount(workspace, { contentDir }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('success')
      expect(result.text).toContain('动议类型 = hardware-software（company.md 默认')
    } finally {
      cleanup()
      rmSync(contentDir, { recursive: true, force: true })
    }
  })

  it('meta 的模板占位 <...> 视为未声明', async () => {
    const { workspace, cleanup } = fixture(undefined, `${META}productType: <hardware-software|business-software>\n`)
    const contentDir = typeContentDir()
    try {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/company.md'), '---\nproductType: hardware-software\n---\n')
      const result = await mount(workspace, { contentDir }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('success')
      expect(result.text).toContain('层 = MRD')
    } finally {
      cleanup()
      rmSync(contentDir, { recursive: true, force: true })
    }
  })

  it('产品类型包（custom）：不走五层编号体系，返回说明而不是判红', async () => {
    const workspace = mkdtempSync(join(tmpdir(), 'req-command-type-'))
    const contentDir = mkdtempSync(join(tmpdir(), 'req-command-content-'))
    try {
      mkdirSync(join(workspace, '.dsh-company/kb'), { recursive: true })
      writeFileSync(join(workspace, '.dsh-company/kb/company.md'), '---\nproductType: custom\n---\n')
      mkdirSync(join(contentDir, 'product-types/custom'), { recursive: true })
      writeFileSync(join(contentDir, 'product-types/custom/check-rules.json'), JSON.stringify({
        productType: 'custom',
        layers: ['ROADMAP', 'US', 'RELEASE'],
        defaultLayers: ['ROADMAP', 'US'],
        files: { ROADMAP: 'roadmap.md', US: 'user-story.md', RELEASE: 'release.md' },
        retiredPrefixes: [],
      }))
      const drafts = join(workspace, '.dsh-company/deliverables/2026-11-07-demo/drafts')
      mkdirSync(drafts, { recursive: true })
      writeFileSync(join(drafts, 'mrd.md'), MRD)
      const result = await mount(workspace, { contentDir }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('success')
      expect(result.text).toContain('不走五层编号体系')
    } finally {
      rmSync(workspace, { recursive: true, force: true })
      rmSync(contentDir, { recursive: true, force: true })
    }
  })
})

describe('规则 id 信任边界', () => {
  it('productType 路径穿越 → 未知类型，不读 content 外自造 check-rules', async () => {
    const { workspace, cleanup } = fixture(['mrd.md', 'strs.md', 'prd.md'], `${META}productType: ../../evil-type\n`)
    const base = mkdtempSync(join(tmpdir(), 'req-command-traversal-'))
    const contentDir = join(base, 'content')
    try {
      mkdirSync(join(contentDir, 'product-types'), { recursive: true })
      mkdirSync(join(base, 'evil-type'), { recursive: true })
      writeFileSync(join(base, 'evil-type', 'check-rules.json'), JSON.stringify({
        productType: 'evil', layers: [], defaultLayers: [], files: {}, retiredPrefixes: [],
      }))
      const result = await mount(workspace, { contentDir }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('error')
      expect(result.text).toContain('未知产品类型')
      expect(result.text).not.toContain('不走五层')
    } finally {
      cleanup()
      rmSync(base, { recursive: true, force: true })
    }
  })

  it('productType 绝对路径同样拒绝', async () => {
    const { workspace, cleanup } = fixture(['mrd.md', 'strs.md', 'prd.md'], `${META}productType: /etc\n`)
    try {
      const result = await mount(workspace, { contentDir: CONTENT_DIR }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind).toBe('error')
      expect(result.text).toContain('未知产品类型')
    } finally { cleanup() }
  })
})

// 负例留证 2026-11-24：让 productType/deliveryMode/layers 退回裸正则 ⇒ 本组红（围栏示例胜出/方括号层丢失）。BUG-374/375
describe('meta 字段结构感知与列表口径（BUG-374/375）', () => {
  it('围栏里的 productType/deliveryMode 示例不盖过真值', async () => {
    const meta = `${META}\`\`\`\nproductType: ghost\n\`\`\`\nproductType: business-software\n`
    const { workspace, cleanup } = fixture(undefined, meta)
    const contentDir = typeContentDir()
    try {
      const result = await mount(workspace, { contentDir }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(result.kind, result.text).toBe('success')
      expect(result.text).toContain('动议类型 = business-software（meta.md）')
      expect(result.text).not.toContain('ghost')
    } finally {
      cleanup()
      rmSync(contentDir, { recursive: true, force: true })
    }
  })

  it('layers 的 YAML 序列/引号写法触发不支持层提醒', async () => {
    for (const layers of ['[MRD, SyRS]', '"MRD, SyRS"', 'MRD SyRS', 'MRD;SyRS']) {
      const { workspace, cleanup } = fixture(undefined, `${META}productType: business-software\nlayers: ${layers}\n`)
      const contentDir = typeContentDir()
      try {
        const result = await mount(workspace, { contentDir }).handler({ rawInput: 'check 2026-11-07-demo' })
        expect(result.kind, layers).toBe('error')
        expect(result.text, layers).toContain('SyRS')
      } finally {
        cleanup()
        rmSync(contentDir, { recursive: true, force: true })
      }
    }
  })

  it('deliveryMode 缺失 contentDir 或 rules 损坏时安全回落提醒清单，无 workspace 返回 error', async () => {
    const emptyWs = mount('')
    expect((await emptyWs.handler({ rawInput: 'check 2026-11-07-demo' })).kind).toBe('error')

    const { workspace, cleanup } = fixture(['mrd.md', 'strs.md', 'prd.md'], `${META}deliveryMode: project-services\n`)
    const badRules = mkdtempSync(join(tmpdir(), 'req-bad-rules-'))
    mkdirSync(join(badRules, 'delivery-modes/project-services'), { recursive: true })
    writeFileSync(join(badRules, 'delivery-modes/project-services/delivery-rules.json'), '{bad-json')
    try {
      const noDirRes = await mount(workspace, {}).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(noDirRes.kind).toBe('success')
      expect(noDirRes.text).toContain('sow.md')
      const badRes = await mount(workspace, { contentDir: badRules }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(badRes.kind).toBe('success')
      expect(badRes.text).toContain('sow.md')

      // 非对象 JSON（数组）回退内置默认提醒
      writeFileSync(join(badRules, 'delivery-modes/project-services/delivery-rules.json'), '[]')
      const arrRes = await mount(workspace, { contentDir: badRules }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(arrRes.kind).toBe('success')
      expect(arrRes.text).toContain('sow.md')

      // 缺 v1Reminder 且含非 record doc 项时回退 documents 键并过滤坏项
      writeFileSync(join(badRules, 'delivery-modes/project-services/delivery-rules.json'), JSON.stringify({
        documents: { good: { file: 'drafts/sow.md' }, bad: null },
      }))
      const fallbackKeysRes = await mount(workspace, { contentDir: badRules }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(fallbackKeysRes.kind).toBe('success')
      expect(fallbackKeysRes.text).toContain('sow.md')
    } finally {
      cleanup()
      rmSync(badRules, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-11-28：req-command.ts no-go 豁免说明仅拼英文 '; no-go exempted' ⇒ zh 断言红；按 tr(...) 中英分流后绿。BUG-420
  it('BUG-420：no-go 豁免说明在 zh/en 回执中分别按当前语言格式输出', async () => {
    const mrdNoGo = '---\nlayer: MRD\ndefinition: json-ledger\n---\n\n```json\n{"mrd":{"version":"0.1","status":"draft","opportunities":[{"id":"MR-001","title":"Go","recommendation":"go"},{"id":"MR-002","title":"Skip","recommendation":"no-go"}]}}\n```\n'
    const { workspace, dir, cleanup } = fixture(['strs.md', 'prd.md'], META)
    writeFileSync(join(dir, 'mrd.md'), mrdNoGo)
    try {
      const zhRes = await mount(workspace, { contentDir: CONTENT_DIR }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(zhRes.kind).toBe('success')
      expect(zhRes.text).toContain('；no-go 豁免：MR-002')
      expect(zhRes.text).not.toContain('; no-go exempted')

      const enLang = { get: () => 'en', subscribe: () => () => {}, text: (_z: string, en: string) => en }
      const enRes = await mount(workspace, { contentDir: CONTENT_DIR, language: enLang }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(enRes.kind).toBe('success')
      expect(enRes.text).toContain('; no-go exempted: MR-002')
      expect(enRes.text).not.toMatch(/[\u4e00-\u9fff]/)
    } finally {
      cleanup()
    }
  })

  // 负例留证 2026-12-04：BUG-513 —— /req check 用 readTextInside 静默忽略 symlink meta.md / drafts/*.md 且 ensureCompanyRoot 不传 lang ⇒ 以下两用例红；
  // 三态报错 + 透传 lang 后绿。
  it('BUG-513：drafts/*.md 或 meta.md 是 symlink 时 fail-loud 拒绝而非静默跳过', async () => {
    const { workspace, dir, cleanup } = fixture(['mrd.md', 'strs.md', 'prd.md'], META)
    const outside = mkdtempSync(join(tmpdir(), 'req-outside-'))
    try {
      writeFileSync(join(outside, 'strs.md'), STRS)
      rmSync(join(dir, 'strs.md'))
      symlinkSync(join(outside, 'strs.md'), join(dir, 'strs.md'))
      const draftRes = await mount(workspace, { contentDir: CONTENT_DIR }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(draftRes.kind).toBe('error')
      expect(draftRes.text).toMatch(/symlink|不安全/)

      const metaWs = fixture(['mrd.md', 'strs.md', 'prd.md'], META)
      try {
        const metaRoot = dirname(metaWs.dir)
        writeFileSync(join(outside, 'meta.md'), META)
        rmSync(join(metaRoot, 'meta.md'))
        symlinkSync(join(outside, 'meta.md'), join(metaRoot, 'meta.md'))
        const metaRes = await mount(metaWs.workspace, { contentDir: CONTENT_DIR }).handler({ rawInput: 'check 2026-11-07-demo' })
        expect(metaRes.kind).toBe('error')
        expect(metaRes.text).toMatch(/symlink|不安全/)
      } finally {
        metaWs.cleanup()
      }
    } finally {
      cleanup()
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('BUG-513：en 模式下 .dsh-company 为 symlink 时错误零中文', async () => {
    const ws = mkdtempSync(join(tmpdir(), 'req-sym-root-'))
    const outside = mkdtempSync(join(tmpdir(), 'req-sym-target-'))
    symlinkSync(outside, join(ws, '.dsh-company'))
    const enLang = { current: () => 'en' as const, subscribe: () => () => {}, text: (_z: string, en: string) => en }
    try {
      const res = await mount(ws, { contentDir: CONTENT_DIR, language: enLang }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(res.kind).toBe('error')
      expect(res.text).not.toMatch(/[\u4e00-\u9fff]/)
    } finally {
      rmSync(ws, { recursive: true, force: true })
      rmSync(outside, { recursive: true, force: true })
    }
  })

  // 负例留证 2026-12-05：BUG-543 —— json-ledger 为 `null` 时 /req check 直接抛未捕获 TypeError ⇒ 本用例红；补 isRecord 守卫与 try/catch 后返回可读 error。BUG-543
  it('BUG-543：json-ledger 含 null 时 /req check 返回结构化 error 而不抛出未捕获 TypeError', async () => {
    const { workspace, cleanup } = fixture(['mrd.md'], 'slug: demo\nnumbering: identity\ndeliveryMode: project-services\n')
    try {
      writeFileSync(join(workspace, '.dsh-company/deliverables/2026-11-07-demo/drafts/mrd.md'), '---\nlayer: MRD\ndefinition: json-ledger\n---\n\n```json\nnull\n```\n')
      const res = await mount(workspace, { contentDir: CONTENT_DIR }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(res.kind).toBe('error')
    } finally {
      cleanup()
    }
  })

  it('managed-service 通过 contentDir delivery-rules 提醒缺失的 SLA 文档', async () => {
    const { workspace, cleanup } = fixture(['mrd.md', 'strs.md', 'prd.md'], 'slug: demo\nnumbering: identity\ndeliveryMode: managed-service\n')
    try {
      const res = await mount(workspace, { contentDir: CONTENT_DIR }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(res.kind).toBe('success')
      expect(res.text).toContain('交付模式 = managed-service')
      expect(res.text).toContain('交付提醒：')
    } finally {
      cleanup()
    }
  })
})


// 负例留证 2026-12-22：BUG-930 —— meta 的 deliveryMode / productType 坏引号被折成未声明 → /req check 假绿或静默回落默认。
describe('BUG-930：meta 标量坏引号不静默回落', () => {
  it('BUG-930：deliveryMode 坏引号让 /req check 报 error', async () => {
    const { workspace, cleanup } = fixture(['mrd.md', 'strs.md', 'prd.md'], `${META}deliveryMode: "project-services\n`)
    try {
      const res = await mount(workspace, { contentDir: CONTENT_DIR }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(res.kind).toBe('error')
      expect(res.text).toContain('deliveryMode')
    } finally { cleanup() }
  })

  it('BUG-930：productType 坏引号让 /req check 报 error（不回落 company 默认）', async () => {
    const { workspace, cleanup } = fixture(['mrd.md', 'strs.md', 'prd.md'], `${META}productType: "hardware-software\n`)
    try {
      const res = await mount(workspace, { contentDir: CONTENT_DIR }).handler({ rawInput: 'check 2026-11-07-demo' })
      expect(res.kind).toBe('error')
      expect(res.text).toContain('productType')
    } finally { cleanup() }
  })
})

describe('resolveProductTypeFromTexts 严格校验 check-rules.json（W1-S1）', () => {
  it('check-rules.json 为 JSON null 或 layers 非字符串数组时返回结构化 error 而非透传坏对象', async () => {
    const { resolveProductTypeFromTexts } = await import('../../../packages/company-pack/src/host/commands/req-command.ts')
    for (const badJson of ['null', '{"layers":"bad"}', '{"layers":[123]}', '{"productType":42}']) {
      const contentDir = mkdtempSync(join(tmpdir(), 'req-rules-bad-'))
      try {
        mkdirSync(join(contentDir, 'product-types', 'custom-type'), { recursive: true })
        writeFileSync(join(contentDir, 'product-types', 'custom-type', 'check-rules.json'), badJson, 'utf8')
        const res = resolveProductTypeFromTexts(contentDir, 'productType: custom-type\n', undefined)
        expect(res.rules, badJson).toBeNull()
        expect(res.error, badJson).not.toBeNull()
      } finally {
        rmSync(contentDir, { recursive: true, force: true })
      }
    }
  })
})
