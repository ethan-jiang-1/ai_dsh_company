// 负例留证 2026-12-14：BUG-685 —— 子目录会话不锚回盘根 ⇒ 本组 `check` 缺文档 error 断言红。
// 负例留证 2026-11-13：去掉 resolveDeliverablePath 的 ensureCompanyRoot ⇒「.dsh-company symlink」用例 success（BUG-134）；加回即绿。
/**
 * `/prd check` 命令：解析 + 文件读取 + 回执（结构校验本身 = prd-check.spec）。
 *
 * 负例留证 2026-11-10：slug 校验缺席时 `check ../zz-outside` 会读到 deliverables 根外并调用
 *   validateProductDocs ⇒「越界 slug」用例红（BUG-057）；加校验后绿。
 */
// 负例留证 2026-11-10：把 `if (options.dataBlocked) return blocked` 放回 handler ⇒「dataBlocked + 会话 cwd 有效」用例红（BUG-060）；移除即绿。

// 负例留证 2026-11-10：去掉 blockedReason / 改回旧「无 workspace/身份/lease 问题」文案 ⇒「回执点名真实原因（BUG-058）」用例红；还原即绿。

// 负例留证 2026-11-10：删掉 slug 校验 ⇒「越界 slug」用例红（读根外 + 调用 checker；BUG-057）；还原即绿。
import { afterEach, describe, expect, it } from 'vitest'
import { resolveDeliverablePath } from '../../../packages/company-pack/src/host/commands/deliverable-path.ts'
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import { parsePrdCheck, registerPrdCommand } from '../../../packages/company-pack/src/host/commands/prd-command.ts'

const disposers: Array<() => Promise<void>> = []
afterEach(async () => {
  while (disposers.length > 0) await disposers.pop()!()
})

const doc = (json: string) => `# 文档\n\n\`\`\`json\n${json}\n\`\`\`\n`
const mrdJson = JSON.stringify({
  mrd: { version: '0.1', status: 'draft', opportunities: [{
    id: 'MR-001', title: '机会', segment: '细分', pain: '痛点',
    evidence: [{ kind: 'fact', source: '访谈' }], recommendation: 'go',
  }] },
})
const PRD_HEAD = '---\nlayer: PRD\ndefinition: headings\n---\n'
const prdText = ({ source = '[MR-001]' } = {}): string => `${PRD_HEAD}
# PRD

## Slices

| slice | Goal | Requirements (explicit ids) | Exit condition |
|---|---|---|---|
| S1 | 闭环 | REQ-001 | ok |

## Requirements (definition point)

### REQ-001 需求

- userStory: 作为用户我要它
- acceptance:
  - AC-001-1
    - given: g
    - when: w
    - then: t
- source: ${source}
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

function mount(workspace = '/w', options = {}) {
  type Def = {
    handler: (
      input: { readonly rawInput: string; readonly agent?: { session?: { header?: { cwd?: string } } } },
    ) => Promise<{ readonly kind: string; readonly text: string }>
  }
  let definition: Def | undefined
  const ctx = new Context()
  disposers.push(() => ctx.fiber.dispose())
  ctx.provide('commands', { register: (def: Def) => { definition = def; return () => {} } } as never)
  registerPrdCommand(ctx, { dataBlocked: false, workspace, ...options })
  return definition as Def
}

function fixture(): { workspace: string; cleanup: () => void } {
  const workspace = mkdtempSync(join(tmpdir(), 'prd-command-'))
  mkdirSync(join(workspace, '.dsh-company', 'kb'), { recursive: true })
  const dir = join(workspace, '.dsh-company/deliverables/2026-11-05-demo/drafts')
  mkdirSync(dir, { recursive: true })
  return { workspace, cleanup: () =>{  rmSync(workspace, { recursive: true, force: true }) } }
}

describe('parsePrdCheck', () => {
  it('check <slug>；其余 → 用法', () => {
    expect(parsePrdCheck('check 2026-11-05-demo')).toEqual({ ok: true, slug: '2026-11-05-demo' })
    expect(parsePrdCheck('check').ok).toBe(false)
    expect(parsePrdCheck('check a b').ok).toBe(false)
    expect(parsePrdCheck('nope a').ok).toBe(false)
  })
})

describe('registerPrdCommand', () => {
  it('BUG-685：子目录会话锚回公司盘根读 PRD', async () => {
    const { workspace, cleanup } = fixture()
    const dir = join(workspace, '.dsh-company/deliverables/2026-11-05-demo/drafts')
    writeFileSync(join(dir, 'mrd.md'), doc(mrdJson))
    writeFileSync(join(dir, 'prd.md'), prdText())
    const sub = join(workspace, 'packages', 'app')
    mkdirSync(sub, { recursive: true })
    try {
      const definition = mount(workspace)
      const result = await definition.handler({
        rawInput: 'check 2026-11-05-demo',
        agent: { session: { header: { cwd: sub } } },
      })
      expect(result.kind).toBe('success')
    } finally { cleanup() }
  })

  it('无 workspace + dataBlocked → 错误，不读盘；回执点名真实原因（BUG-058）', async () => {
    const definition = mount('', { dataBlocked: true, blockedReason: '未指定 workspace（测试）' })
    const result = await definition.handler({ rawInput: 'check demo' })
    expect(result.kind).toBe('error')
    expect(result.text).toContain('公司数据已停写')
    expect(result.text).toContain('原因：未指定 workspace（测试）')
    expect(result.text).not.toContain('无 workspace/身份/lease 问题')
  })

  it('越界 slug（BUG-057）→ 错误，且不读根外 drafts / 不调用 checker', async () => {
    const workspace = mkdtempSync(join(tmpdir(), 'prd-command-outside-'))
    const outside = join(workspace, '.dsh-company/zz-outside/drafts')
    mkdirSync(outside, { recursive: true })
    writeFileSync(join(outside, 'mrd.md'), doc(mrdJson))
    writeFileSync(join(outside, 'prd.md'), prdText())
    let called = false
    const definition = mount(workspace, {
      check: () => { called = true; return { ok: false, errors: ['should not run'] } },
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

  it('dataBlocked + 会话 cwd 有效 → 只读命令仍可跑（BUG-060）', async () => {
    const { workspace, cleanup } = fixture()
    try {
      const dir = join(workspace, '.dsh-company/deliverables/2026-11-05-demo/drafts')
      writeFileSync(join(dir, 'mrd.md'), doc(mrdJson))
      writeFileSync(join(dir, 'prd.md'), prdText())
      const definition = mount('', { dataBlocked: true, blockedReason: 'writer lease 被占用：另一个 writer' })
      const result = await definition.handler({
        rawInput: 'check 2026-11-05-demo',
        agent: { session: { header: { cwd: workspace } } },
      })
      expect(result.kind).toBe('success')
      expect(result.text).toContain('PRD 校验通过')
    } finally {
      cleanup()
    }
  })

  it('缺 MRD / PRD → 点名路径', async () => {
    const { workspace, cleanup } = fixture()
    try {
      const definition = mount(workspace)
      const noMrd = await definition.handler({ rawInput: 'check 2026-11-05-demo' })
      expect(noMrd.kind).toBe('error')
      expect(noMrd.text).toContain('缺 MRD')
      const dir = join(workspace, '.dsh-company/deliverables/2026-11-05-demo/drafts')
      writeFileSync(join(dir, 'mrd.md'), doc(mrdJson))
      const noPrd = await definition.handler({ rawInput: 'check 2026-11-05-demo' })
      expect(noPrd.text).toContain('缺 PRD')
    } finally { cleanup() }
  })

  it('合法 → 成功回执带计数；非法 → 校验失败带条目', async () => {
    const { workspace, cleanup } = fixture()
    try {
      const dir = join(workspace, '.dsh-company/deliverables/2026-11-05-demo/drafts')
      writeFileSync(join(dir, 'mrd.md'), doc(mrdJson))
      writeFileSync(join(dir, 'prd.md'), prdText())
      const definition = mount(workspace)
      const ok = await definition.handler({ rawInput: 'check 2026-11-05-demo' })
      expect(ok.kind).toBe('success')
      expect(ok.text).toContain('1 个机会 / 1 条需求 / 1 条验收')

      writeFileSync(join(dir, 'prd.md'), prdText({ source: '[MR-999]' }))
      const failed = await definition.handler({ rawInput: 'check 2026-11-05-demo' })
      expect(failed.kind).toBe('error')
      expect(failed.text).toContain('PRD 校验失败')
      expect(failed.text).toContain('MR-999')
    } finally { cleanup() }
  })

  it('drafts 文档是 symlink（指向 workspace 外）→ 拒绝，不读外部内容', async () => {
    const { workspace, cleanup } = fixture()
    const outside = mkdtempSync(join(tmpdir(), 'prd-outside-'))
    try {
      writeFileSync(join(outside, 'mrd.md'), doc(mrdJson))
      writeFileSync(join(outside, 'prd.md'), prdText())
      const dir = join(workspace, '.dsh-company/deliverables/2026-11-05-demo/drafts')
      symlinkSync(join(outside, 'mrd.md'), join(dir, 'mrd.md'))
      symlinkSync(join(outside, 'prd.md'), join(dir, 'prd.md'))
      const result = await mount(workspace).handler({ rawInput: 'check 2026-11-05-demo' })
      expect(result.kind).toBe('error')
      expect(result.text).toContain('普通文件')
    } finally {
      cleanup()
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('交付物目录本身是 symlink → 拒绝', async () => {
    const { workspace, cleanup } = fixture()
    const outside = mkdtempSync(join(tmpdir(), 'prd-outside-root-'))
    try {
      const target = join(workspace, '.dsh-company/deliverables/2026-11-05-demo')
      rmSync(target, { recursive: true, force: true })
      mkdirSync(join(outside, 'drafts'), { recursive: true })
      symlinkSync(outside, target)
      const result = await mount(workspace).handler({ rawInput: 'check 2026-11-05-demo' })
      expect(result.kind).toBe('error')
      expect(result.text).toContain('symlink')
    } finally {
      cleanup()
      rmSync(outside, { recursive: true, force: true })
    }
  })

  it('.dsh-company 是 symlink → 命令拒绝，不读外部交付物（BUG-134）', async () => {
    const workspace = mkdtempSync(join(tmpdir(), 'prd-root-link-'))
    const outside = mkdtempSync(join(tmpdir(), 'prd-root-outside-'))
    try {
      const dir = join(outside, 'deliverables/2026-11-05-demo/drafts')
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, 'mrd.md'), doc(mrdJson))
      writeFileSync(join(dir, 'prd.md'), prdText())
      symlinkSync(outside, join(workspace, '.dsh-company'))
      const result = await mount(workspace).handler({ rawInput: 'check 2026-11-05-demo' })
      expect(result.kind).toBe('error')
      expect(result.text).toContain('symlink')
    } finally {
      rmSync(workspace, { recursive: true, force: true })
      rmSync(outside, { recursive: true, force: true })
    }
  })
})

// 负例留证 2026-11-24：给 resolveDeliverablePath 去 text 参数 ⇒ 本用例红（英文分支回到中文）。BUG-338
describe('deliverable-path 语言分支（BUG-338）', () => {
  const text = (zh: string, en: string) => en
  it('en：非法 slug / symlink / 非目录的错误句都是英文', () => {
    const invalid = resolveDeliverablePath('/tmp/none', '../out', text)
    expect(invalid.ok).toBe(false)
    if (invalid.ok) throw new Error('unreachable')
    expect(invalid.text).toContain('Invalid deliverables directory')
    expect(invalid.text).not.toMatch(/[\u3400-\u9fff]/u)

    const root = mkdtempSync(join(tmpdir(), 'deliverable-path-'))
    try {
      const companyRoot = join(root, '.dsh-company')
      mkdirSync(join(companyRoot, 'deliverables'), { recursive: true })
      expect(resolveDeliverablePath(root, 'demo', text).ok).toBe(true)
      symlinkSync(join(root, 'elsewhere'), join(companyRoot, 'deliverables', 'linked'))
      const linked = resolveDeliverablePath(root, 'linked', text)
      expect(linked.ok).toBe(false)
      if (!linked.ok) expect(linked.text).toContain('symlink')
      writeFileSync(join(companyRoot, 'deliverables', 'plain'), 'x')
      const plain = resolveDeliverablePath(root, 'plain', text)
      expect(plain.ok).toBe(false)
      if (!plain.ok) expect(plain.text).toContain('not a directory')
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
