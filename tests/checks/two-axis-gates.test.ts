// 状态：常驻
// 何时跑：改 `checks/gates/{product-type,delivery-mode}-sources.mjs`、对应的 content 枚举/包形状后；
//   发布前。跑法 = `pnpm exec vitest run --config vitest.checks.config.ts tests/checks/two-axis-gates.test.ts`（keyless，秒级，不进 pnpm test）。
//
// 为什么在 checks 而在 tests/repo 外：这两个门禁读的是根驱动面（checks/gates），tests/*.spec.ts 的 layering 守卫
//   禁止 import checks 驱动；负例需要真复制 content/presets 再跑门禁，属于入口级检查。
//
// 判据：① 真副本双双 OK；② 品类表加无类型包的行 → product-type-sources 红；
//   ③ 删 managed-service 的 SLA 模板 → delivery-mode-sources 红；④ 删 meta 的 deliveryMode 字段 → 红。
// 负例 mutation 必须真的改到字节（mutateFile 守卫）：输入改名/改形时先报「mutation 没命中」，
//   不把夹具过期误报成「gate 没红」（2026-11-13 的两次空转事故）。
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { test } from 'vitest'
import * as productGate from '../../checks/gates/product-type-sources.mjs'
import * as deliveryGate from '../../checks/gates/delivery-mode-sources.mjs'
import { mutateFile } from '../support/mutation.ts'

const ROOT = fileURLToPath(new URL('../../', import.meta.url))

interface GateModule {
  readonly run: (ctx: {
    root: string
    ok: (msg: string) => void
    fail: (name: string, msg: string) => void
  }) => void
}

function makeRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'two-axis-gates-'))
  cpSync(join(ROOT, 'packages/company-pack/content'), join(root, 'packages/company-pack/content'), { recursive: true })
  cpSync(join(ROOT, 'packages/company-pack/presets'), join(root, 'packages/company-pack/presets'), { recursive: true })
  cpSync(join(ROOT, 'docs/guides/product-definition.md'), join(root, 'docs/guides/product-definition.md'))
  return root
}

function run(gate: GateModule, root: string): string[] {
  const messages: string[] = []
  gate.run({
    root,
    ok: (msg: string) => messages.push(`OK ${msg}`),
    fail: (name: string, msg: string) => messages.push(`FAIL ${name}: ${msg}`),
  })
  return messages
}

function mutateOrFail(label: string, path: string, transform: (content: string) => string): void {
  assert.ok(mutateFile(path, transform), `${label}（mutation 没命中：输入已改名/改形，先更新夹具）`)
}

test('真副本：product-type-sources 与 delivery-mode-sources 双双 OK', () => {
  const root = makeRoot()
  try {
    assert.ok(run(productGate, root).some(m => m.startsWith('OK')))
    assert.ok(run(deliveryGate, root).some(m => m.startsWith('OK')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('品类表加无类型包的行 → product-type-sources 红', () => {
  const root = makeRoot()
  try {
    const skill = join(root, 'packages/company-pack/presets/_shared/skills/product-definition/SKILL.md')
    mutateOrFail('品类表加无类型包的行', skill, text => text.replace(
      '| Hardware-software product |',
      '| zz-no-such-type | `references/zz-no-such-type.md` | SOW/UAT |\n| Hardware-software product |',
    ))
    assert.ok(run(productGate, root).some(m => m.includes('宣告了不可执行的类型')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('删 managed-service SLA 模板 → delivery-mode-sources 红', () => {
  const root = makeRoot()
  try {
    const sla = join(root, 'packages/company-pack/content/delivery-modes/managed-service/templates/sla.md')
    assert.ok(existsSync(sla), '删 managed-service SLA 模板（fixture 缺失：先更新夹具）')
    rmSync(sla)
    const messages = run(deliveryGate, root)
    assert.ok(messages.some(
      m => m.startsWith('FAIL delivery-mode-sources:') && m.includes('documents.SLA.template 不在 content：templates/sla.md'),
    ))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('删 meta deliveryMode 字段 → delivery-mode-sources 红', () => {
  const root = makeRoot()
  try {
    const meta = join(root, 'packages/company-pack/content/templates/meta.md')
    mutateOrFail('删 meta deliveryMode 字段', meta, text => text.replace(/^deliveryMode:.*$/m, ''))
    assert.ok(run(deliveryGate, root).some(m => m.includes('缺「deliveryMode:」字段')))
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
