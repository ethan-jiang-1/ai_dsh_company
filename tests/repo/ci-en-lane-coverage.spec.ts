/**
 * CI 的 EN 门禁必须吃到 HQ 覆盖（BUG-646）。
 *
 * 背景：BUG-641 把「EN 清洁度」从 2 个页签扩到 6 个视图（种盘子检查实测抓 HQ 四空间），
 * 但 `hqTabTexts` 只有 `--audit-layout` 才抓；CI 若仍跑 `--seeded --lang en`，覆盖只有 6 视图。
 * 三档组合（`--seeded --audit-layout --lang en`）实测 10 视图全绿——CI 应跑这一档。
 *
 * 行为面：本地已实跑该组合 ALL PASS；本 spec 只钉 CI 形状，避免在单测里拉真 Chromium。
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { repositoryRoot as ROOT } from '../../tools/lib/core/repository-layout.ts'

const WORKFLOWS = ['ci.yml', 'fresh-clone.yml'] as const

describe('CI 的 EN ui-scene 门禁覆盖（BUG-646）', () => {
  // 负例留证 2026-12-09：BUG-646。把 CI 的 EN 档改回 `--seeded --lang en` ⇒ 本用例红：
  // 该档不跑布局审计，`hqTabTexts` 为空，EN 清洁度只覆盖 2 个页签（HQ 四空间不进判据）。
  it('BUG-646：CI 跑三档组合（--seeded --audit-layout --lang en），EN 覆盖含 HQ', () => {
    for (const file of WORKFLOWS) {
      const text = readFileSync(join(ROOT, '.github/workflows', file), 'utf8')
      expect(text, `${file} 缺少三档 EN 组合`).toContain('ui-scene.entry.ts --isolated --seeded --audit-layout --lang en')
    }
  })
})
