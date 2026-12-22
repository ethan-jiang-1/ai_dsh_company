import { describe, expect, it } from 'vitest'
import { planPrePush } from '../../../tools/lib/core/asset-lanes.ts'

// 覆盖率补测 2026-12-22：tools/dev 入口的属主单测路由（BUG-831 之后的剩余分支）。
describe('pre-push 计划：tools/dev 入口的属主单测路由', () => {
  it('tools/dev/hub-backup.ts 命中 hub-backup 单测并带 typecheck', () => {
    const plan = planPrePush(['tools/dev/hub-backup.ts'])
    expect(plan.steps).toContain('typecheck')
    expect(plan.targetedSpecs).toContain('tests/tools/hub-backup.spec.ts')
  })

  it('tools/dev/window.ts 与 tools/dev/company.ts 命中 dev-instance 单测', () => {
    for (const path of ['tools/dev/window.ts', 'tools/dev/company.ts']) {
      const plan = planPrePush([path])
      expect(plan.steps, path).toContain('typecheck')
      expect(plan.targetedSpecs, path).toContain('tests/tools/dev-instance.spec.ts')
    }
  })
})
